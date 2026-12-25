-- Reglas de acceso de las tablas de la app: cada usuario ve y escribe solo lo suyo.
-- Refleja lo verificado en Supabase el 2026-12-25. Es seguro repetirlo. No crea tablas.
-- En UPDATE sin `with check`, Postgres aplica la condición de `using` también a la fila nueva.

alter table public.fin_accounts enable row level security;
drop policy if exists "select propio" on public.fin_accounts;
create policy "select propio" on public.fin_accounts for select using (auth.uid() = user_id);
drop policy if exists "insert propio" on public.fin_accounts;
create policy "insert propio" on public.fin_accounts for insert with check (auth.uid() = user_id);
drop policy if exists "update propio" on public.fin_accounts;
create policy "update propio" on public.fin_accounts for update using (auth.uid() = user_id);
drop policy if exists "delete propio" on public.fin_accounts;
create policy "delete propio" on public.fin_accounts for delete using (auth.uid() = user_id);

alter table public.fin_movimientos enable row level security;
drop policy if exists "select propio" on public.fin_movimientos;
create policy "select propio" on public.fin_movimientos for select using (auth.uid() = user_id);
drop policy if exists "insert propio" on public.fin_movimientos;
create policy "insert propio" on public.fin_movimientos for insert with check (auth.uid() = user_id);
drop policy if exists "update propio" on public.fin_movimientos;
create policy "update propio" on public.fin_movimientos for update using (auth.uid() = user_id);
drop policy if exists "delete propio" on public.fin_movimientos;
create policy "delete propio" on public.fin_movimientos for delete using (auth.uid() = user_id);

alter table public.fin_pendientes enable row level security;
drop policy if exists "select propio" on public.fin_pendientes;
create policy "select propio" on public.fin_pendientes for select using (auth.uid() = user_id);
drop policy if exists "insert propio" on public.fin_pendientes;
create policy "insert propio" on public.fin_pendientes for insert with check (auth.uid() = user_id);
drop policy if exists "update propio" on public.fin_pendientes;
create policy "update propio" on public.fin_pendientes for update using (auth.uid() = user_id);
drop policy if exists "delete propio" on public.fin_pendientes;
create policy "delete propio" on public.fin_pendientes for delete using (auth.uid() = user_id);

alter table public.fin_metas enable row level security;
drop policy if exists "select propio" on public.fin_metas;
create policy "select propio" on public.fin_metas for select using (auth.uid() = user_id);
drop policy if exists "insert propio" on public.fin_metas;
create policy "insert propio" on public.fin_metas for insert with check (auth.uid() = user_id);
drop policy if exists "update propio" on public.fin_metas;
create policy "update propio" on public.fin_metas for update using (auth.uid() = user_id);
drop policy if exists "delete propio" on public.fin_metas;
create policy "delete propio" on public.fin_metas for delete using (auth.uid() = user_id);

alter table public.fin_presupuesto_topes enable row level security;
drop policy if exists "select propio" on public.fin_presupuesto_topes;
create policy "select propio" on public.fin_presupuesto_topes for select using (auth.uid() = user_id);
drop policy if exists "insert propio" on public.fin_presupuesto_topes;
create policy "insert propio" on public.fin_presupuesto_topes for insert with check (auth.uid() = user_id);
drop policy if exists "update propio" on public.fin_presupuesto_topes;
create policy "update propio" on public.fin_presupuesto_topes for update using (auth.uid() = user_id);
drop policy if exists "delete propio" on public.fin_presupuesto_topes;
create policy "delete propio" on public.fin_presupuesto_topes for delete using (auth.uid() = user_id);

alter table public.fin_configuracion enable row level security;
drop policy if exists "select propio" on public.fin_configuracion;
create policy "select propio" on public.fin_configuracion for select using (auth.uid() = user_id);
drop policy if exists "insert propio" on public.fin_configuracion;
create policy "insert propio" on public.fin_configuracion for insert with check (auth.uid() = user_id);
drop policy if exists "update propio" on public.fin_configuracion;
create policy "update propio" on public.fin_configuracion for update using (auth.uid() = user_id);
drop policy if exists "delete propio" on public.fin_configuracion;
create policy "delete propio" on public.fin_configuracion for delete using (auth.uid() = user_id);

alter table public.fin_recurrentes enable row level security;
drop policy if exists "Usuarios gestionan sus propios recurrentes" on public.fin_recurrentes;
create policy "Usuarios gestionan sus propios recurrentes" on public.fin_recurrentes for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- fin_prestamos: sus reglas están en prestamos.sql
