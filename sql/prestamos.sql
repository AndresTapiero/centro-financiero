-- Préstamos ("Por cobrar"): plata que prestas y luego cobras.
-- Ejecutar una sola vez en Supabase → SQL Editor. Es seguro repetirlo.
--
-- La deuda se lleva en la moneda en que prestaste (moneda/monto). Cada cobro queda en `abonos`
-- (jsonb): [{mov_id, acc, recibido, aplicado, fecha}] — `recibido` es lo que llegó a tu cuenta
-- y `aplicado` cuánto de la deuda cancela (pueden ser monedas distintas). `mov_id` enlaza con
-- el movimiento en fin_movimientos, igual que `mov_id` del préstamo con el movimiento del desembolso.

create table if not exists public.fin_prestamos (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  persona    text not null,
  moneda     text not null check (moneda in ('COP','USD')),
  monto      numeric not null check (monto > 0),
  fecha      date not null default current_date,
  nota       text,
  mov_id     text,
  abonos     jsonb not null default '[]'::jsonb,
  saldado    boolean not null default false,
  created_at timestamptz not null default now()
);

-- Plan de cuotas (opcional): {n, cada:'mes'|'15', primera, base}. Cuáles están pagadas sale de `abonos`.
alter table public.fin_prestamos add column if not exists plan jsonb;

alter table public.fin_prestamos enable row level security;

drop policy if exists "fin_prestamos: solo el dueño" on public.fin_prestamos;
create policy "fin_prestamos: solo el dueño" on public.fin_prestamos
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Permisos del Data API: en proyectos nuevos las tablas creadas por SQL no se exponen solas.
-- Solo para usuarios con sesión (nunca anon); RLS sigue limitando cada fila a su dueño.
grant select, insert, update, delete on public.fin_prestamos to authenticated;
notify pgrst, 'reload schema';
