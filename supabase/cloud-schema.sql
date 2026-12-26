-- PIN-only POS cloud backend for the Vercel API routes in /api.
-- Run this in the Supabase SQL Editor. Client apps must never call these tables directly.
create extension if not exists pgcrypto;

create table if not exists public.pos_staff (
  id text primary key,
  name text not null,
  role text not null check (role in ('Admin','Manager','Cashier','Salesman')),
  pin_hash text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.pos_login_limits (
  client_key text primary key,
  window_started_at timestamptz not null default now(),
  failures integer not null default 0,
  blocked_until timestamptz
);
create table if not exists public.pos_sessions (
  token_hash text primary key,
  staff_id text not null references public.pos_staff(id) on delete cascade,
  last_activity timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create table if not exists public.pos_cloud_state (
  id integer primary key check (id=1),
  initialized boolean not null default false,
  tables jsonb not null default '{"products":[],"batches":[],"sales":[],"customers":[],"suppliers":[],"settings":[]}'::jsonb,
  processed jsonb not null default '[]'::jsonb,
  conflicts jsonb not null default '[]'::jsonb,
  version bigint not null default 0,
  updated_at timestamptz not null default now()
);
insert into public.pos_cloud_state(id) values(1) on conflict do nothing;
insert into public.pos_staff(id,name,role,pin_hash)
values ('admin','Administrator','Admin',crypt('1234',gen_salt('bf',10)))
on conflict(id) do nothing;

alter table public.pos_staff enable row level security;
alter table public.pos_login_limits enable row level security;
alter table public.pos_sessions enable row level security;
alter table public.pos_cloud_state enable row level security;
revoke all on public.pos_staff,public.pos_login_limits,public.pos_sessions,public.pos_cloud_state from anon,authenticated;
grant usage on schema public to service_role;
grant select,insert,update,delete on public.pos_staff,public.pos_login_limits,public.pos_sessions,public.pos_cloud_state to service_role;

create or replace function public.pos_verify_pin(p_pin text,p_client_key text)
returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare lim public.pos_login_limits%rowtype; person public.pos_staff%rowtype;
begin
  insert into pos_login_limits(client_key) values(p_client_key) on conflict do nothing;
  select * into lim from pos_login_limits where client_key=p_client_key for update;
  if lim.blocked_until is not null and lim.blocked_until>now() then return null; end if;
  if lim.window_started_at < now()-interval '15 minutes' then
    update pos_login_limits set window_started_at=now(),failures=0,blocked_until=null where client_key=p_client_key;
  end if;
  select * into person from pos_staff where active and pin_hash=crypt(p_pin,pin_hash) limit 1;
  if person.id is null then
    update pos_login_limits set failures=failures+1,
      blocked_until=case when failures+1>=8 then now()+interval '15 minutes' else null end
      where client_key=p_client_key;
    return null;
  end if;
  update pos_login_limits set failures=0,blocked_until=null,window_started_at=now() where client_key=p_client_key;
  return jsonb_build_object('id',person.id,'name',person.name,'role',person.role,'active',person.active);
end $$;

create or replace function public.pos_create_session(p_token_hash text,p_staff_id text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare person public.pos_staff%rowtype;
begin
  delete from pos_sessions where last_activity<now()-interval '1 day';
  select * into person from pos_staff where id=p_staff_id and active;
  if person.id is null then return null; end if;
  insert into pos_sessions(token_hash,staff_id,last_activity) values(p_token_hash,person.id,now());
  return jsonb_build_object('id',person.id,'name',person.name,'role',person.role);
end $$;

create or replace function public.pos_touch_session(p_token_hash text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare result jsonb;
begin
  update pos_sessions s set last_activity=now()
  from pos_staff p
  where s.token_hash=p_token_hash and s.staff_id=p.id and p.active
    and s.last_activity>now()-interval '1 hour'
  returning jsonb_build_object('id',p.id,'name',p.name,'role',p.role) into result;
  if result is null then delete from pos_sessions where token_hash=p_token_hash; end if;
  return result;
end $$;

create or replace function public.pos_delete_session(p_token_hash text)
returns void language sql security definer set search_path=public as $$
  delete from pos_sessions where token_hash=p_token_hash;
$$;

create or replace function public.pos_commit_state(p_version bigint,p_initialized boolean,p_tables jsonb,p_processed jsonb,p_conflicts jsonb)
returns bigint language plpgsql security definer set search_path=public as $$
declare next_version bigint;
begin
  update pos_cloud_state set initialized=p_initialized,tables=p_tables,processed=p_processed,
    conflicts=p_conflicts,version=version+1,updated_at=now()
    where id=1 and version=p_version returning version into next_version;
  return next_version;
end $$;

create or replace function public.pos_manage_staff(p_action text,p_id text,p_name text,p_role text,p_pin text,p_active boolean)
returns jsonb language plpgsql security definer set search_path=public,extensions as $$
declare person public.pos_staff%rowtype;
begin
  if p_action='list' then
    return coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'role',role,'active',active) order by name) from pos_staff),'[]'::jsonb);
  elsif p_action='create' then
    if length(coalesce(p_pin,'')) not between 4 and 8 or p_pin !~ '^[0-9]+$' then raise exception 'PIN must contain 4 to 8 digits'; end if;
    if exists(select 1 from pos_staff where active and pin_hash=crypt(p_pin,pin_hash)) then raise exception 'PIN is already used by another staff member'; end if;
    insert into pos_staff(id,name,role,pin_hash,active) values(p_id,p_name,p_role,crypt(p_pin,gen_salt('bf',10)),true) returning * into person;
  elsif p_action='update' then
    if p_role not in ('Admin','Manager','Cashier','Salesman') then raise exception 'Invalid staff role'; end if;
    if exists(select 1 from pos_staff where id=p_id and role='Admin' and active)
       and (p_role<>'Admin' or not p_active)
       and (select count(*) from pos_staff where role='Admin' and active)<=1 then
      raise exception 'Keep at least one active administrator';
    end if;
    if p_pin is not null and p_pin<>'' then
      if length(p_pin) not between 4 and 8 or p_pin !~ '^[0-9]+$' then raise exception 'PIN must contain 4 to 8 digits'; end if;
      if exists(select 1 from pos_staff where id<>p_id and active and pin_hash=crypt(p_pin,pin_hash)) then raise exception 'PIN is already used by another staff member'; end if;
      update pos_staff set name=p_name,role=p_role,active=p_active,pin_hash=crypt(p_pin,gen_salt('bf',10)) where id=p_id returning * into person;
    else
      update pos_staff set name=p_name,role=p_role,active=p_active where id=p_id returning * into person;
    end if;
  else raise exception 'Invalid staff action';
  end if;
  return jsonb_build_object('id',person.id,'name',person.name,'role',person.role,'active',person.active);
end $$;

-- Only the Vercel backend, using the Supabase secret key, may invoke these RPCs.
revoke all on function public.pos_verify_pin(text,text),public.pos_create_session(text,text),
  public.pos_touch_session(text),public.pos_delete_session(text),
  public.pos_commit_state(bigint,boolean,jsonb,jsonb,jsonb),
  public.pos_manage_staff(text,text,text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.pos_verify_pin(text,text),public.pos_create_session(text,text),
  public.pos_touch_session(text),public.pos_delete_session(text),
  public.pos_commit_state(bigint,boolean,jsonb,jsonb,jsonb),
  public.pos_manage_staff(text,text,text,text,text,boolean) to service_role;

-- Change the starter PIN (1234) after the first deployment, using the staff admin screen.
