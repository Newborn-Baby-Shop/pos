-- Run once in the Supabase SQL Editor for an existing cloud POS.
alter table public.pos_staff drop constraint if exists pos_staff_role_check;
alter table public.pos_staff add constraint pos_staff_role_check check (role in ('Admin','Manager','Cashier','Salesman'));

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

