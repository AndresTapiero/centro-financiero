-- Lo que antes venía escrito en la app y ahora es de cada usuario.
-- Ejecutar una sola vez en Supabase → SQL Editor. Es seguro repetirlo. No cambia datos.
--
-- rol de una cuenta: 'gasto' (se puede gastar), 'ahorro' o 'emergencia'. Las tarjetas usan
-- account_type='credito' y guardan cupo, día límite de pago y deuda más alta.
-- dia_corte: día en que empieza tu mes (el día que te pagan). Vacío = mes calendario.

alter table public.fin_accounts
  add column if not exists rol text not null default 'gasto',
  add column if not exists cupo numeric,
  add column if not exists dia_pago integer,
  add column if not exists deuda_pico numeric,
  add column if not exists color text,
  add column if not exists saldo_minimo numeric,
  add column if not exists orden integer;

alter table public.fin_configuracion
  add column if not exists dia_corte integer,
  add column if not exists meta_emergencia numeric,
  add column if not exists usa_reembolsos boolean not null default false,
  add column if not exists etiqueta_reembolso text;
alter table public.fin_configuracion alter column vehiculos set default array[]::text[];

alter table public.fin_recurrentes alter column user_id set default auth.uid();
-- La app ahora lee y edita los pagos fijos: el rol de usuarios necesita permiso (RLS sigue filtrando por usuario)
grant select, insert, update, delete on public.fin_recurrentes to authenticated;
