-- Legacy Supabase Auth schema draft. Do not run for the PIN-only cloud setup.
-- Use cloud-schema.sql for the Vercel server-mediated PIN login and shared POS state.
create extension if not exists pgcrypto;
create table if not exists public.stores(id uuid primary key default gen_random_uuid(),name text not null,created_at timestamptz default now());
create table if not exists public.profiles(id uuid primary key references auth.users(id) on delete cascade,store_id uuid references public.stores(id),full_name text,role text not null default 'cashier' check(role in ('admin','manager','cashier')));
create table if not exists public.products(id uuid primary key default gen_random_uuid(),store_id uuid not null references public.stores(id),name text not null,sku text,barcode text,category text,price numeric(12,2) not null default 0,cost numeric(12,2) not null default 0,stock numeric(12,3) not null default 0,min_stock numeric(12,3) not null default 0,unit text default 'pcs',updated_at timestamptz default now(),unique(store_id,sku));
create table if not exists public.sales(id uuid primary key,store_id uuid not null references public.stores(id),invoice text not null,created_at timestamptz not null,cashier_id uuid references auth.users(id),cashier_name text,subtotal numeric(12,2),discount numeric(12,2),total numeric(12,2),payment_method text,customer_id uuid,unique(store_id,invoice));
create table if not exists public.sale_items(id uuid primary key default gen_random_uuid(),sale_id uuid not null references public.sales(id) on delete cascade,product_id uuid references public.products(id),product_name text,sku text,qty numeric(12,3),unit_price numeric(12,2),unit_cost numeric(12,2));
create table if not exists public.customers(id uuid primary key default gen_random_uuid(),store_id uuid not null references public.stores(id),name text not null,phone text,address text);
create table if not exists public.suppliers(id uuid primary key default gen_random_uuid(),store_id uuid not null references public.stores(id),name text not null,phone text,address text);
create table if not exists public.stock_movements(id uuid primary key default gen_random_uuid(),store_id uuid not null references public.stores(id),product_id uuid references public.products(id),qty_change numeric(12,3) not null,reason text,created_at timestamptz default now(),created_by uuid references auth.users(id));
create table if not exists public.expenses(id uuid primary key default gen_random_uuid(),store_id uuid not null references public.stores(id),description text,amount numeric(12,2),created_at timestamptz default now(),created_by uuid references auth.users(id));
alter table public.profiles enable row level security;
alter table public.products enable row level security; alter table public.sales enable row level security;
alter table public.sale_items enable row level security; alter table public.customers enable row level security;
alter table public.suppliers enable row level security; alter table public.stock_movements enable row level security; alter table public.expenses enable row level security;
-- SECURITY NOTE: policies are intentionally not auto-created. Configure store-scoped RLS policies
-- after deciding how users are assigned to stores. Never expose a service_role key in a browser.
