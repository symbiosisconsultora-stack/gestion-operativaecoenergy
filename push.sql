-- =====================================================================
-- Notificaciones push — ejecutar DESPUÉS de schema.sql y de publicar la
-- función "notificar" (ver GUIA.md, paso 5).
-- Antes de ejecutar, reemplazá las DOS líneas marcadas con <<< CAMBIAR
-- =====================================================================

-- 1) Suscripciones de cada dispositivo
create table if not exists public.push_subs (
  endpoint   text primary key,
  user_id    uuid not null default auth.uid(),
  sub        jsonb not null,
  ua         text,
  created_at timestamptz not null default now()
);
alter table public.push_subs enable row level security;
drop policy if exists push_own on public.push_subs;
create policy push_own on public.push_subs for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 2) Disparador: cada cambio relevante llama a la función "notificar"
create extension if not exists pg_net;

create or replace function public.docs_notificar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform net.http_post(
    url     := 'https://TU-PROYECTO.supabase.co/functions/v1/notificar',   -- <<< CAMBIAR (tu Project URL)
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'x-webhook-secret', 'TU-SECRETO-LARGO'),                   -- <<< CAMBIAR (el mismo WEBHOOK_SECRET)
    body    := jsonb_build_object(
                 'type', TG_OP,
                 'record', to_jsonb(NEW),
                 'old_record', case when TG_OP = 'UPDATE' then to_jsonb(OLD) else null end),
    timeout_milliseconds := 5000
  );
  return NEW;
end $$;

drop trigger if exists docs_notificar on public.docs;
create trigger docs_notificar
  after insert or update on public.docs
  for each row
  when (NEW.col in ('visitas','comentarios','pendientes','solicitudes'))
  execute function public.docs_notificar();
