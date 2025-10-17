
create extension if not exists pgcrypto;

create table clients (
id uuid primary key default gen_random_uuid(),
auth_uid uuid references auth.users(id) on delete cascade,
full_name text not null,
email text not null,
phone text,
created_at timestamptz default now()
);

create table products (
id uuid primary key default gen_random_uuid(),
sku text unique not null,
name text not null,
description text,
price numeric(10,2) not null check (price >= 0),
stock integer not null default 0,
metadata jsonb,
created_at timestamptz default now(),
updated_at timestamptz default now()
);

create type order_status as enum
('pending','paid','processing','shipped','completed','cancelled');

create table orders (
id uuid primary key default gen_random_uuid(),
client_id uuid references clients(id) on delete set null,
status order_status default 'pending',
total numeric(12,2) default 0,
currency text default 'BRL',
notes text,
created_at timestamptz default now(),
updated_at timestamptz default now()
);


create table order_items (
id uuid primary key default gen_random_uuid(),
order_id uuid references orders(id) on delete cascade,
product_id uuid references products(id) on delete restrict,
quantity integer not null check (quantity > 0),
unit_price numeric(10,2) not null,
total_price numeric(12,2) not null
);

create table payments (
id uuid primary key default gen_random_uuid(),
order_id uuid references orders(id) on delete cascade,
paid_at timestamptz,
amount numeric(12,2),
provider text,
metadata jsonb
);

--RLS
alter table clients enable row level security;
alter table orders enable row level security;
alter table order_items enable row level security;

create policy "clients_is_owner_or_admin" on clients
for all
using (
auth.uid() is not null and (auth.uid() = auth_uid or exists (select 1
from auth.users where id = auth.uid() and (auth.role() = 'supabase_admin' or
auth.role() = 'admin')))
);

create policy "orders_owner_or_admin" on orders
for all
using (
auth.uid() is not null and (
client_id in (select id from clients where auth_uid = auth.uid())
or (exists (select 1 from auth.users where id = auth.uid() and
(auth.role() = 'supabase_admin' or auth.role() = 'admin')))
)
);


create policy "order_items_follow_orders" on order_items
for all
using (
order_id in (select id from orders where client_id in (select id from
clients where auth_uid = auth.uid()))
);

escrita apenas para admins
alter table products enable row level security;
create policy "products_public_read" on products
for select
using (true);
create policy "products_admin_write" on products
for insert, update, delete
using (exists (select 1 from auth.users where id = auth.uid() and
(auth.role() = 'supabase_admin' or auth.role() = 'admin')));

--Funções

create or replace function calculate_order_total(p_order_id uuid) returns numeric as $$
declare
    v_total numeric := 0;
begin
    select coalesce(sum(total_price), 0) into v_total
    from order_items
    where order_id = p_order_id;

    update orders
    set total = v_total, updated_at = now()
    where id = p_order_id;

    return v_total;
end;
$$ language plpgsql security definer;


create or replace function update_order_status(p_order_id uuid, p_status order_status) returns void as $$
begin
    update orders set status = p_status, updated_at = now() where id = p_order_id;
end;
$$ language plpgsql;

CREATE OR REPLACE FUNCTION acionar_calculo_total_pedido()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        PERFORM calculate_order_total(OLD.order_id);
    ELSE
        PERFORM calculate_order_total(NEW.order_id);
    END IF;

    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_order_items_after
AFTER INSERT OR UPDATE OR DELETE ON order_items
FOR EACH ROW
EXECUTE FUNCTION acionar_calculo_total_pedido();

--views


create view orders_summary as
select o.id as order_id, o.client_id, c.full_name, o.status, o.total,
o.created_at
from orders o
left join clients c on c.id = o.client_id;

create view products_low_stock as
select id, sku, name, stock from products where stock <= 5 order by stock
asc;