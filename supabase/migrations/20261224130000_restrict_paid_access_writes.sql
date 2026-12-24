-- Fecha caminhos de escrita direta que dispensavam pagamento.
--
-- 1. agronomic_cases: o INSERT conferia só o dono, então dava para criar um caso
--    já na fila de parecer humano.
-- 2. one_time_orders: o usuário podia inserir um pedido marcado como pago.
-- 3. subscriptions: as migrations antigas criam políticas de escrita para o
--    usuário. Elas não existem em produção, mas voltariam num banco recriado.
--
-- Pedidos e assinaturas são gravados somente pelo servidor (service role).

begin;

drop policy if exists "Users can insert own cases" on public.agronomic_cases;
create policy "Users can insert own cases"
  on public.agronomic_cases for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and status in ('draft', 'submitted')
    and human_review_requested = false
    and human_review_status = 'not_requested'
    and (
      farm_id is null
      or exists (
        select 1 from public.farms f
        where f.id = agronomic_cases.farm_id and f.user_id = auth.uid()
      )
    )
  );

drop policy if exists "Users can insert own subscriptions" on public.subscriptions;
drop policy if exists "Users can update own subscriptions" on public.subscriptions;
drop policy if exists "Users can insert own one-time orders" on public.one_time_orders;
drop policy if exists "Users can update own one-time orders" on public.one_time_orders;

revoke insert, update, delete, truncate, references, trigger
  on public.subscriptions, public.one_time_orders from public, anon, authenticated;

commit;
