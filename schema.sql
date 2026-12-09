-- =====================================================================
-- Agenda técnica EcoEnergy — esquema de Supabase
-- Ejecutar completo en: Supabase > SQL Editor > New query > Run
-- =====================================================================

-- 1) Tabla única de documentos (cada registro de la app es un documento JSON)
create table if not exists public.docs (
  path        text primary key,              -- ej: visitas/abc123
  col         text not null,                 -- colección: visitas, horas, miembros...
  data        jsonb not null default '{}'::jsonb,
  updated_by  uuid default auth.uid(),
  updated_at  timestamptz not null default now()
);
create index if not exists docs_col_idx on public.docs (col);

create or replace function public.docs_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); new.col := regexp_replace(new.path, '/[^/]+$', ''); return new; end $$;
drop trigger if exists docs_touch on public.docs;
create trigger docs_touch before insert or update on public.docs for each row execute function public.docs_touch();

-- 2) Funciones de rol (miembro activo / administración)
create or replace function public.is_member() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.docs d
                 where d.path = 'miembros/' || auth.uid()::text
                   and coalesce(d.data->>'estado','activo') <> 'inactivo');
$$;
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.docs d
                 where d.path = 'miembros/' || auth.uid()::text
                   and d.data->>'rol' = 'admin'
                   and coalesce(d.data->>'estado','activo') <> 'inactivo');
$$;
-- primer segmento de la ruta (colección raíz)
create or replace function public.root_of(p text) returns text language sql immutable as $$ select split_part(p,'/',1) $$;

-- 3) Seguridad por filas (RLS)
alter table public.docs enable row level security;
drop policy if exists docs_read  on public.docs;
drop policy if exists docs_ins   on public.docs;
drop policy if exists docs_upd   on public.docs;
drop policy if exists docs_del   on public.docs;

-- Lectura
create policy docs_read on public.docs for select to authenticated using (
  case
    when path like 'data/users/%'                    then path like 'data/users/' || auth.uid()::text || '/%'
    when root_of(path) in ('tarifas','liquidaciones') then is_admin()
    when root_of(path) = 'solicitudes'                then is_admin() or path = 'solicitudes/' || auth.uid()::text
    when root_of(path) = 'miembros'                   then is_member() or path = 'miembros/' || auth.uid()::text
    else is_member()
  end
);

-- Escritura (alta, cambio y baja con las mismas reglas)
create or replace function public.can_write(p text) returns boolean language sql stable security definer set search_path = public as $$
  select case
    when p like 'data/users/%' then p like 'data/users/' || auth.uid()::text || '/%'
    when root_of(p) in ('tarifas','liquidaciones','validaciones','miembros','config') then is_admin()
    when root_of(p) = 'solicitudes' then is_admin() or p = 'solicitudes/' || auth.uid()::text
    else is_member()
  end;
$$;
create policy docs_ins on public.docs for insert to authenticated with check (can_write(path));
create policy docs_upd on public.docs for update to authenticated using (can_write(path)) with check (can_write(path));
create policy docs_del on public.docs for delete to authenticated using (can_write(path));

-- 4) Tiempo real (avisos y actualización en vivo)
alter table public.docs replica identity full;
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when duplicate_object then null; end $$;

-- 5) Almacenamiento de fotos y firmas
insert into storage.buckets (id, name, public) values ('fotos','fotos', true)
  on conflict (id) do nothing;
drop policy if exists fotos_subir on storage.objects;
create policy fotos_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and public.is_member());
drop policy if exists fotos_leer on storage.objects;
create policy fotos_leer on storage.objects for select using (bucket_id = 'fotos');

-- =====================================================================
-- 6) PRIMER ADMINISTRADOR (ejecutar DESPUÉS de crear tu cuenta en la app)
--    Cambiá el email y el nombre, y ejecutá solo este bloque:
-- =====================================================================
-- insert into public.docs (path, col, data)
-- select 'miembros/' || id, 'miembros',
--        jsonb_build_object('nombre','Antonella','rol','admin','estado','activo','telefono','',
--          'permisos', jsonb_build_object('agendar',true,'asignar',true,'tomar',false,'validar',true,'liquidar',true,'config',true),
--          'alta', (extract(epoch from now())*1000)::bigint)
-- from auth.users where email = 'TU-EMAIL@ejemplo.com'
-- on conflict (path) do update set data = excluded.data;
