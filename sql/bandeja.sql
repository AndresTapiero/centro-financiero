-- Bandeja «Por aprobar»: movimientos leídos de los correos del banco, que esperan tu visto bueno.
-- Ejecutar una sola vez en Supabase → SQL Editor. Es seguro repetirlo.
--
-- Cómo entra un correo: un script en tu cuenta de Google (tools/correo-a-bandeja.gs) llama a
-- fin_bandeja_recibir() con una clave personal. Esa clave SOLO sirve para agregar a tu bandeja:
-- no puede leer, cambiar ni borrar nada. Aquí se guarda su huella, no la clave.

create table if not exists public.fin_bandeja (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  origen     text not null check (origen in ('davivienda','rappicard','payoneer')),
  id_correo  text not null,
  recibido   timestamptz not null,
  asunto     text,
  cuerpo     text not null,
  estado     text not null default 'pendiente' check (estado in ('pendiente','aprobado','descartado')),
  created_at timestamptz not null default now(),
  unique (user_id, id_correo)
);

create table if not exists public.fin_bandeja_claves (
  hash       text primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.fin_bandeja enable row level security;
alter table public.fin_bandeja_claves enable row level security; -- sin políticas: nadie la lee desde la app

drop policy if exists "fin_bandeja: ver lo propio" on public.fin_bandeja;
create policy "fin_bandeja: ver lo propio" on public.fin_bandeja
  for select using (user_id = auth.uid());
drop policy if exists "fin_bandeja: resolver lo propio" on public.fin_bandeja;
create policy "fin_bandeja: resolver lo propio" on public.fin_bandeja
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.fin_bandeja from anon, authenticated;
revoke all on public.fin_bandeja_claves from anon, authenticated;
grant select on public.fin_bandeja to authenticated;
grant update (estado) on public.fin_bandeja to authenticated;

create or replace function public.fin_bandeja_recibir(
  p_clave text, p_origen text, p_id_correo text, p_recibido timestamptz, p_asunto text, p_cuerpo text
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
  v_filas int;
begin
  select user_id into v_user from public.fin_bandeja_claves
   where hash = encode(sha256(convert_to(p_clave, 'UTF8')), 'hex');
  if v_user is null then raise exception 'clave no válida'; end if;

  insert into public.fin_bandeja (user_id, origen, id_correo, recibido, asunto, cuerpo)
  values (v_user, p_origen, left(p_id_correo, 200), p_recibido, left(p_asunto, 200), left(p_cuerpo, 1500))
  on conflict (user_id, id_correo) do nothing;
  get diagnostics v_filas = row_count;
  return v_filas > 0;
end $$;

revoke all on function public.fin_bandeja_recibir(text,text,text,timestamptz,text,text) from public;
grant execute on function public.fin_bandeja_recibir(text,text,text,timestamptz,text,text) to anon, authenticated;
notify pgrst, 'reload schema';

-- ─── Tu clave ───────────────────────────────────────────────────────────────
-- Después de lo de arriba, corre ESTO aparte cambiando el correo por el de tu cuenta de la app.
-- Muestra la clave una sola vez: cópiala al script de Google y no la guardes en otro lado.
-- Volver a correrlo crea una clave nueva y deja sin efecto la anterior.
--
-- with u as (select id from auth.users where email = 'TU_CORREO'),
--      borrar as (delete from public.fin_bandeja_claves where user_id in (select id from u)),
--      k as materialized (select replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '') as clave),
--      crear as (insert into public.fin_bandeja_claves (hash, user_id)
--                select encode(sha256(convert_to(k.clave, 'UTF8')), 'hex'), u.id from k, u returning 1)
-- select k.clave from k, crear;
