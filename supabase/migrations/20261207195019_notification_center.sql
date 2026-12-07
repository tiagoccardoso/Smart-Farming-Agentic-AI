begin;

create table if not exists public.notification_settings (
  event_type text primary key,
  enabled boolean not null default true,
  email_enabled boolean not null default false,
  whatsapp_enabled boolean not null default false,
  reminder_hours integer[] not null default '{}'::integer[],
  max_reminders integer not null default 3,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  constraint notification_settings_event_type_check check (event_type in (
    'new_quote', 'new_appointment', 'new_technical_opinion', 'human_review_requested',
    'client_message', 'appointment_confirmed', 'appointment_cancelled',
    'appointment_upcoming', 'request_unattended', 'request_overdue', 'delivery_failed'
  )),
  constraint notification_settings_max_reminders_check check (max_reminders between 0 and 10),
  constraint notification_settings_reminder_hours_check check (
    array_position(reminder_hours, null) is null and 0 <= all(reminder_hours) and 720 >= all(reminder_hours)
  )
);

insert into public.notification_settings (event_type)
values
  ('new_quote'), ('new_appointment'), ('new_technical_opinion'), ('human_review_requested'),
  ('client_message'), ('appointment_confirmed'), ('appointment_cancelled'),
  ('appointment_upcoming'), ('request_unattended'), ('request_overdue'), ('delivery_failed')
on conflict (event_type) do nothing;

update public.notification_settings set reminder_hours = array[1], max_reminders = 1
where event_type = 'request_unattended' and cardinality(reminder_hours) = 0;
update public.notification_settings set reminder_hours = array[24, 48], max_reminders = 2
where event_type = 'request_overdue' and cardinality(reminder_hours) = 0;
update public.notification_settings set reminder_hours = array[24, 1], max_reminders = 2
where event_type = 'appointment_upcoming' and cardinality(reminder_hours) = 0;

create table if not exists public.notification_recipients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  display_name text,
  email text,
  whatsapp text,
  active boolean not null default true,
  event_types text[] not null default array[
    'new_quote', 'new_appointment', 'new_technical_opinion', 'human_review_requested',
    'client_message', 'appointment_confirmed', 'appointment_cancelled',
    'appointment_upcoming', 'request_unattended', 'request_overdue'
  ]::text[],
  channels text[] not null default '{}'::text[],
  quiet_start time,
  quiet_end time,
  timezone text not null default 'America/Sao_Paulo',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint notification_recipients_event_types_check check (
    event_types <@ array[
      'new_quote', 'new_appointment', 'new_technical_opinion', 'human_review_requested',
      'client_message', 'appointment_confirmed', 'appointment_cancelled',
      'appointment_upcoming', 'request_unattended', 'request_overdue', 'delivery_failed'
    ]::text[]
  ),
  constraint notification_recipients_channels_check check (channels <@ array['email', 'whatsapp']::text[]),
  constraint notification_recipients_timezone_check check (timezone = 'America/Sao_Paulo')
);

insert into public.notification_recipients (user_id, display_name)
select p.id, p.full_name
from public.profiles p
where p.role in ('admin', 'specialist') and coalesce(p.status, 'active') = 'active'
on conflict (user_id) do nothing;

create table if not exists public.notification_events (
  id uuid primary key default gen_random_uuid(),
  event_key text not null unique,
  event_type text not null,
  source_type text not null,
  source_id uuid not null,
  priority text not null default 'high',
  title text not null,
  summary text not null,
  status text not null default 'pending',
  attempts integer not null default 0,
  available_at timestamptz not null default now(),
  locked_until timestamptz,
  processed_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  constraint notification_events_event_type_check check (event_type in (
    'new_quote', 'new_appointment', 'new_technical_opinion', 'human_review_requested',
    'client_message', 'appointment_confirmed', 'appointment_cancelled',
    'appointment_upcoming', 'request_unattended', 'request_overdue', 'delivery_failed'
  )),
  constraint notification_events_source_type_check check (source_type in (
    'request', 'case', 'opinion', 'opinion_message', 'delivery'
  )),
  constraint notification_events_priority_check check (priority in ('normal', 'high', 'administrative')),
  constraint notification_events_status_check check (status in ('pending', 'processing', 'retry', 'processed', 'failed'))
);

create index if not exists notification_events_queue_idx
  on public.notification_events (available_at, created_at) where status in ('pending', 'retry');
create index if not exists notification_events_source_idx
  on public.notification_events (source_type, source_id, created_at desc);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.notification_events(id) on delete cascade,
  recipient_user_id uuid not null references public.profiles(id) on delete cascade,
  read_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  unique (event_id, recipient_user_id)
);

create index if not exists notifications_recipient_unread_idx
  on public.notifications (recipient_user_id, created_at desc) where read_at is null and archived_at is null;

create table if not exists public.notification_work_items (
  id uuid primary key default gen_random_uuid(),
  source_type text not null,
  source_id uuid not null,
  assigned_to uuid references public.profiles(id) on delete set null,
  status text not null default 'new',
  internal_notes text not null default '',
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source_type, source_id),
  constraint notification_work_items_source_type_check check (source_type in ('request', 'case', 'opinion')),
  constraint notification_work_items_status_check check (status in ('new', 'in_progress', 'waiting_customer', 'resolved', 'cancelled')),
  constraint notification_work_items_notes_check check (char_length(internal_notes) <= 4000)
);

create table if not exists public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.notification_events(id) on delete cascade,
  recipient_user_id uuid not null references public.profiles(id) on delete cascade,
  channel text not null,
  status text not null default 'pending',
  attempts integer not null default 0,
  available_at timestamptz not null default now(),
  locked_until timestamptz,
  idempotency_key text not null unique,
  provider_message_id text,
  last_error text,
  last_attempt_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  unique (event_id, recipient_user_id, channel),
  constraint notification_deliveries_channel_check check (channel in ('email', 'whatsapp')),
  constraint notification_deliveries_status_check check (status in ('pending', 'processing', 'sent', 'delivered', 'failed', 'unknown', 'blocked'))
);

create index if not exists notification_deliveries_retry_idx
  on public.notification_deliveries (available_at, created_at) where status in ('pending', 'failed');
create index if not exists notification_deliveries_provider_idx
  on public.notification_deliveries (provider_message_id) where provider_message_id is not null;

create table if not exists public.notification_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  target_type text not null,
  target_id text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.notification_settings enable row level security;
alter table public.notification_recipients enable row level security;
alter table public.notification_events enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_work_items enable row level security;
alter table public.notification_deliveries enable row level security;
alter table public.notification_audit_log enable row level security;

drop policy if exists notification_events_staff_read on public.notification_events;
create policy notification_events_staff_read on public.notification_events for select to authenticated
using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('admin', 'specialist') and coalesce(p.status, 'active') = 'active'));

drop policy if exists notifications_recipient_read on public.notifications;
create policy notifications_recipient_read on public.notifications for select to authenticated
using (recipient_user_id = auth.uid() and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('admin', 'specialist') and coalesce(p.status, 'active') = 'active'));

drop policy if exists notification_work_items_staff_read on public.notification_work_items;
create policy notification_work_items_staff_read on public.notification_work_items for select to authenticated
using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('admin', 'specialist') and coalesce(p.status, 'active') = 'active'));

drop policy if exists notification_admin_settings on public.notification_settings;
create policy notification_admin_settings on public.notification_settings for all to authenticated
using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin' and coalesce(p.status, 'active') = 'active'))
with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin' and coalesce(p.status, 'active') = 'active'));

drop policy if exists notification_admin_recipients on public.notification_recipients;
create policy notification_admin_recipients on public.notification_recipients for all to authenticated
using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin' and coalesce(p.status, 'active') = 'active'))
with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin' and coalesce(p.status, 'active') = 'active'));

drop policy if exists notification_admin_deliveries on public.notification_deliveries;
create policy notification_admin_deliveries on public.notification_deliveries for select to authenticated
using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin' and coalesce(p.status, 'active') = 'active'));

drop policy if exists notification_admin_audit on public.notification_audit_log;
create policy notification_admin_audit on public.notification_audit_log for select to authenticated
using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin' and coalesce(p.status, 'active') = 'active'));

grant select on public.notification_events, public.notifications, public.notification_work_items to authenticated;
grant select on public.notification_settings, public.notification_recipients, public.notification_deliveries, public.notification_audit_log to authenticated;

create or replace function public.enqueue_notification_event(
  p_event_key text,
  p_event_type text,
  p_source_type text,
  p_source_id uuid,
  p_priority text,
  p_title text,
  p_summary text
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_event_id uuid;
begin
  insert into public.notification_events (event_key, event_type, source_type, source_id, priority, title, summary)
  values (p_event_key, p_event_type, p_source_type, p_source_id, p_priority, p_title, p_summary)
  on conflict (event_key) do nothing
  returning id into v_event_id;

  if v_event_id is null then
    return null;
  end if;

  if coalesce((select s.enabled from public.notification_settings s where s.event_type = p_event_type), true) then
    insert into public.notifications (event_id, recipient_user_id)
    select v_event_id, p.id
    from public.profiles p
    where p.role in ('admin', 'specialist') and coalesce(p.status, 'active') = 'active'
    on conflict (event_id, recipient_user_id) do nothing;

    if p_source_type in ('request', 'case', 'opinion') then
      insert into public.notification_work_items (source_type, source_id)
      values (p_source_type, p_source_id)
      on conflict (source_type, source_id) do nothing;
    end if;
  end if;

  return v_event_id;
end;
$$;

revoke all on function public.enqueue_notification_event(text, text, text, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.enqueue_notification_event(text, text, text, uuid, text, text, text) to service_role;

create or replace function public.claim_notification_events(p_limit integer default 20, p_lease_seconds integer default 60)
returns setof public.notification_events
language sql
security definer
set search_path = public, pg_temp
as $$
  with candidates as (
    select id
    from public.notification_events
    where (status in ('pending', 'retry') and available_at <= now())
       or (status = 'processing' and locked_until <= now())
    order by available_at, created_at
    for update skip locked
    limit greatest(1, least(coalesce(p_limit, 20), 50))
  )
  update public.notification_events e
     set status = 'processing',
         attempts = e.attempts + 1,
         locked_until = now() + make_interval(secs => greatest(15, least(coalesce(p_lease_seconds, 60), 300)))
    from candidates c
   where e.id = c.id
  returning e.*;
$$;

revoke all on function public.claim_notification_events(integer, integer) from public, anon, authenticated;
grant execute on function public.claim_notification_events(integer, integer) to service_role;

create or replace function public.enqueue_notification_reminders()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer := 0;
  v_item record;
  v_rule record;
  v_now timestamptz := now();
begin
  for v_rule in
    select event_type, unnest(reminder_hours) as reminder_hours, max_reminders
    from public.notification_settings
    where enabled and event_type in ('request_unattended', 'request_overdue') and max_reminders > 0
  loop
    for v_item in
      select r.id
      from public.specialist_visit_requests r
      where r.status in ('novo', 'em_contato')
        and r.source in ('agendamento', 'orcamento')
        and r.created_at <= v_now - make_interval(hours => v_rule.reminder_hours)
        and r.created_at > v_now - interval '720 hours'
        and (select count(*) from public.notification_events e
          where e.source_type = 'request' and e.source_id = r.id
            and e.event_type = v_rule.event_type) < v_rule.max_reminders
    loop
      if public.enqueue_notification_event(
        v_rule.event_type || ':' || v_rule.reminder_hours::text || 'h:' || v_item.id::text,
        v_rule.event_type, 'request', v_item.id, 'high',
        case when v_rule.event_type = 'request_unattended' then 'Solicitação sem atendimento'
          when v_rule.reminder_hours >= 48 then 'Solicitação prioritária' else 'Solicitação atrasada' end,
        'A solicitação está aguardando atendimento há ' || v_rule.reminder_hours::text || ' horas.'
      ) is not null then v_count := v_count + 1; end if;
    end loop;
  end loop;

  for v_rule in
    select unnest(reminder_hours) as reminder_hours, max_reminders
    from public.notification_settings
    where enabled and event_type = 'appointment_upcoming' and max_reminders > 0
  loop
    for v_item in
      select r.id,
        case when r.preferred_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
          (r.preferred_date::timestamp
            + (substring(r.preferred_time from 1 for 2)::integer * interval '1 hour')
            + (substring(r.preferred_time from 4 for 2)::integer * interval '1 minute')) at time zone 'America/Sao_Paulo'
        else (r.preferred_date::timestamp + interval '10 hours') at time zone 'America/Sao_Paulo' end as appointment_start
      from public.specialist_visit_requests r
      where r.source = 'agendamento' and r.status = 'confirmado' and r.preferred_date is not null
        and (select count(*) from public.notification_events e
          where e.source_type = 'request' and e.source_id = r.id and e.event_type = 'appointment_upcoming') < v_rule.max_reminders
    loop
      if v_item.appointment_start > v_now
         and v_item.appointment_start <= v_now + make_interval(hours => v_rule.reminder_hours) then
        if public.enqueue_notification_event(
          'appointment:' || v_rule.reminder_hours::text || 'h:' || v_item.id::text,
          'appointment_upcoming', 'request', v_item.id, 'high',
          case when v_rule.reminder_hours <= 1 then 'Agendamento na próxima hora' else 'Agendamento nas próximas 24 horas' end,
          'Um atendimento confirmado começa nas próximas ' || v_rule.reminder_hours::text || ' horas.'
        ) is not null then v_count := v_count + 1; end if;
      end if;
    end loop;
  end loop;

  return v_count;
end;
$$;

revoke all on function public.enqueue_notification_reminders() from public, anon, authenticated;
grant execute on function public.enqueue_notification_reminders() to service_role;

create or replace function public.get_pending_notification_client_messages()
returns table (opinion_id uuid, message_id uuid, created_at timestamptz)
language sql
security definer
set search_path = public, pg_temp
as $$
  select o.id, latest.id, latest.created_at
  from public.technical_opinions o
  join lateral (
    select m.id, m.author_role, m.created_at
    from public.technical_opinion_messages m
    where m.opinion_id = o.id
    order by m.created_at desc, m.id desc
    limit 1
  ) latest on true
  where o.status in ('aberto', 'em_analise', 'aguardando_informacoes')
    and latest.author_role = 'client'
    and exists (
      select 1 from public.technical_opinion_messages staff_message
      where staff_message.opinion_id = o.id
        and staff_message.author_role in ('specialist', 'admin')
        and (staff_message.created_at < latest.created_at
          or (staff_message.created_at = latest.created_at and staff_message.id < latest.id))
    );
$$;

revoke all on function public.get_pending_notification_client_messages() from public, anon, authenticated;
grant execute on function public.get_pending_notification_client_messages() to service_role;

create or replace function public.get_notification_summary(p_user_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with active_requests as (
    select r.* from public.specialist_visit_requests r where r.status in ('novo', 'em_contato')
  ),
  active_cases as (
    select c.* from public.agronomic_cases c
    where c.human_review_requested and c.human_review_status in ('waiting_review', 'pending', 'in_review')
      and c.deleted_at is null
  ),
  active_opinions as (
    select o.* from public.technical_opinions o where o.status in ('aberto', 'em_analise', 'aguardando_informacoes')
  ),
  upcoming_requests as (
    select r.id from public.specialist_visit_requests r
    where r.source = 'agendamento' and r.status = 'confirmado' and r.preferred_date is not null
      and (
        case when r.preferred_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
          (r.preferred_date::timestamp
            + (substring(r.preferred_time from 1 for 2)::integer * interval '1 hour')
            + (substring(r.preferred_time from 4 for 2)::integer * interval '1 minute')) at time zone 'America/Sao_Paulo'
        else (r.preferred_date::timestamp + interval '10 hours') at time zone 'America/Sao_Paulo' end
      ) > now()
      and (
        case when r.preferred_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
          (r.preferred_date::timestamp
            + (substring(r.preferred_time from 1 for 2)::integer * interval '1 hour')
            + (substring(r.preferred_time from 4 for 2)::integer * interval '1 minute')) at time zone 'America/Sao_Paulo'
        else (r.preferred_date::timestamp + interval '10 hours') at time zone 'America/Sao_Paulo' end
      ) <= now() + interval '24 hours'
  ),
  recent_items as (
    select jsonb_agg(item order by created_at desc) as items from (
      select jsonb_build_object(
        'id', n.id,
        'title', e.title,
        'summary', e.summary,
        'eventType', e.event_type,
        'category', case e.event_type
          when 'new_quote' then 'Novo orçamento'
          when 'new_appointment' then 'Novo pedido de agendamento'
          when 'new_technical_opinion' then 'Novo parecer técnico'
          when 'human_review_requested' then 'Análise por especialista'
          when 'client_message' then 'Mensagem do cliente'
          when 'appointment_confirmed' then 'Agendamento confirmado'
          when 'appointment_cancelled' then 'Agendamento cancelado'
          when 'appointment_upcoming' then 'Agendamento próximo'
          when 'request_unattended' then 'Sem atendimento'
          when 'request_overdue' then 'Solicitação atrasada'
          when 'delivery_failed' then 'Falha de entrega'
          else e.event_type end,
        'priority', e.priority,
        'sourceType', e.source_type,
        'sourceId', e.source_id,
        'createdAt', n.created_at,
        'readAt', n.read_at,
        'archivedAt', n.archived_at,
        'elapsedMinutes', greatest(0, floor(extract(epoch from (now() - coalesce(r.created_at, c.created_at, o.created_at, e.created_at))) / 60)::integer),
        'customerName', r.name,
        'location', case when r.city is not null then r.city || case when r.state is not null then '/' || r.state else '' end else null end,
        'service', coalesce(r.service_type, r.request_type),
        'businessStatus', coalesce(r.status, c.human_review_status, o.status),
        'workItem', (select jsonb_build_object('source_type', w.source_type, 'source_id', w.source_id, 'assigned_to', w.assigned_to, 'status', w.status, 'internal_notes', w.internal_notes)
          from public.notification_work_items w where w.source_type = e.source_type and w.source_id = e.source_id),
        'href', case
          when e.source_type = 'request' and r.source = 'orcamento' then '/admin/orcamentos?requestId=' || e.source_id::text
          when e.source_type = 'request' then '/admin/agendamentos?requestId=' || e.source_id::text
          when e.source_type = 'case' then '/painel-doutora?caso=' || e.source_id::text
          when e.source_type = 'opinion' then '/pareceres/' || e.source_id::text
          else '/notificacoes/historico' end
      ) as item,
      n.created_at
      from public.notifications n
      join public.notification_events e on e.id = n.event_id
      left join public.specialist_visit_requests r on e.source_type = 'request' and r.id = e.source_id
      left join public.agronomic_cases c on e.source_type = 'case' and c.id = e.source_id
      left join public.technical_opinions o on e.source_type = 'opinion' and o.id = e.source_id
      where n.recipient_user_id = p_user_id and n.archived_at is null
      order by n.created_at desc
      limit 8
    ) latest
  )
  select jsonb_build_object(
    'unreadCount', (select count(*) from public.notifications n where n.recipient_user_id = p_user_id and n.read_at is null and n.archived_at is null),
    'pendingCount', (select count(*) from active_requests) + (select count(*) from active_cases) + (select count(*) from active_opinions),
    'resolvedCount',
      (select count(*) from public.specialist_visit_requests where status in ('concluido', 'cancelado'))
      + (select count(*) from public.agronomic_cases where human_review_requested and human_review_status in ('completed', 'reviewed', 'rejected'))
      + (select count(*) from public.technical_opinions where status in ('respondido', 'concluido', 'cancelado')),
    'categories', jsonb_build_object(
      'newQuotes', (select count(*) from active_requests where source = 'orcamento' and status = 'novo'),
      'newAppointments', (select count(*) from active_requests where source <> 'orcamento' and status = 'novo'),
      'technicalOpinions', (select count(*) from active_opinions),
      'clientMessages', (select count(*) from public.get_pending_notification_client_messages()),
      'overdue', (select count(*) from active_requests where created_at <= now() - interval '24 hours'),
      'upcoming', (select count(*) from upcoming_requests)
    ),
    'items', coalesce((select items from recent_items), '[]'::jsonb)
  );
$$;

revoke all on function public.get_notification_summary(uuid) from public, anon, authenticated;
grant execute on function public.get_notification_summary(uuid) to service_role;

create or replace function public.notify_new_public_request()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.source = 'orcamento' then
    perform public.enqueue_notification_event(
      'request:new:' || new.id::text, 'new_quote', 'request', new.id,
      'high', 'Novo orçamento', 'Uma nova solicitação de orçamento aguarda triagem.'
    );
  else
    perform public.enqueue_notification_event(
      'request:new:' || new.id::text, 'new_appointment', 'request', new.id,
      'high', 'Novo pedido de agendamento', 'Uma nova solicitação de atendimento aguarda análise.'
    );
  end if;
  return new;
end;
$$;

drop trigger if exists notification_new_public_request on public.specialist_visit_requests;
create trigger notification_new_public_request after insert on public.specialist_visit_requests
for each row execute function public.notify_new_public_request();

create or replace function public.notify_public_request_status()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if old.status is distinct from new.status then
    if new.source = 'agendamento' and new.status = 'confirmado' then
      perform public.enqueue_notification_event(
        'request:confirmed:' || new.id::text || ':' || new.updated_at::text,
        'appointment_confirmed', 'request', new.id, 'normal', 'Agendamento confirmado',
        'O pedido de agendamento foi confirmado.'
      );
    elsif new.source = 'agendamento' and new.status = 'cancelado' then
      perform public.enqueue_notification_event(
        'request:cancelled:' || new.id::text || ':' || new.updated_at::text,
        'appointment_cancelled', 'request', new.id, 'normal', 'Agendamento cancelado',
        'O pedido de agendamento foi cancelado.'
      );
    end if;

    update public.notification_work_items
       set status = case
         when new.status = 'concluido' then 'resolved'
         when new.status = 'cancelado' then 'cancelled'
         when new.status in ('em_contato', 'confirmado') then 'in_progress'
         else status
       end,
       updated_at = now()
     where source_type = 'request' and source_id = new.id
       and new.status in ('em_contato', 'confirmado', 'concluido', 'cancelado');
  end if;
  return new;
end;
$$;

drop trigger if exists notification_public_request_status on public.specialist_visit_requests;
create trigger notification_public_request_status after update of status on public.specialist_visit_requests
for each row execute function public.notify_public_request_status();

create or replace function public.notify_human_review_request()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.human_review_requested
     and new.human_review_status in ('waiting_review', 'pending', 'in_review')
     and (tg_op = 'INSERT' or old.human_review_requested is distinct from new.human_review_requested
       or old.human_review_status not in ('waiting_review', 'pending', 'in_review')) then
    perform public.enqueue_notification_event(
      'human-review:' || new.id::text || ':' || new.updated_at::text,
      'human_review_requested', 'case', new.id, 'high', 'Análise por especialista solicitada',
      'Um caso está aguardando revisão profissional.'
    );
  end if;
  return new;
end;
$$;

drop trigger if exists notification_human_review_request on public.agronomic_cases;
create trigger notification_human_review_request after insert or update of human_review_requested, human_review_status on public.agronomic_cases
for each row execute function public.notify_human_review_request();

create or replace function public.sync_notification_case_work_item()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.notification_work_items
     set status = case
       when new.human_review_status in ('completed', 'reviewed') then 'resolved'
       when new.human_review_status in ('rejected', 'cancelled') then 'cancelled'
       when new.human_review_status = 'in_review' then 'in_progress'
       else status
     end,
     updated_at = now()
   where source_type = 'case' and source_id = new.id
     and new.human_review_status in ('completed', 'reviewed', 'rejected', 'cancelled', 'in_review');
  return new;
end;
$$;

drop trigger if exists notification_case_work_item_status on public.agronomic_cases;
create trigger notification_case_work_item_status after update of human_review_status on public.agronomic_cases
for each row execute function public.sync_notification_case_work_item();

create or replace function public.notify_new_technical_opinion()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.case_id is null then
    perform public.enqueue_notification_event(
      'technical-opinion:' || new.id::text, 'new_technical_opinion', 'opinion', new.id,
      'high', 'Novo parecer técnico', 'Uma nova demanda técnica aguarda atendimento.'
    );
  end if;
  return new;
end;
$$;

drop trigger if exists notification_new_technical_opinion on public.technical_opinions;
create trigger notification_new_technical_opinion after insert on public.technical_opinions
for each row execute function public.notify_new_technical_opinion();

create or replace function public.sync_notification_opinion_work_item()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.notification_work_items
     set status = case
       when new.status in ('respondido', 'concluido') then 'resolved'
       when new.status = 'cancelado' then 'cancelled'
       when new.status = 'em_analise' then 'in_progress'
       when new.status = 'aguardando_informacoes' then 'waiting_customer'
       else status
     end,
     updated_at = now()
   where source_type = 'opinion' and source_id = new.id
     and new.status in ('respondido', 'concluido', 'cancelado', 'em_analise', 'aguardando_informacoes');
  return new;
end;
$$;

drop trigger if exists notification_opinion_work_item_status on public.technical_opinions;
create trigger notification_opinion_work_item_status after update of status on public.technical_opinions
for each row execute function public.sync_notification_opinion_work_item();

create or replace function public.notify_client_opinion_message()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_opinion public.technical_opinions%rowtype;
begin
  if new.author_role <> 'client' then return new; end if;
  select * into v_opinion from public.technical_opinions where id = new.opinion_id;
  if not found or v_opinion.status in ('respondido', 'concluido', 'cancelado') then return new; end if;
  if exists (
    select 1 from public.technical_opinion_messages m
    where m.opinion_id = new.opinion_id and m.author_role in ('specialist', 'admin')
      and (m.created_at < new.created_at or (m.created_at = new.created_at and m.id < new.id))
  ) then
    perform public.enqueue_notification_event(
      'opinion-message:' || new.id::text, 'client_message', 'opinion', new.opinion_id,
      'high', 'Nova mensagem do cliente', 'Uma mensagem aguarda resposta da equipe.'
    );
  end if;
  return new;
end;
$$;

drop trigger if exists notification_client_opinion_message on public.technical_opinion_messages;
create trigger notification_client_opinion_message after insert on public.technical_opinion_messages
for each row execute function public.notify_client_opinion_message();

-- Materializa os registros atuais que ainda exigem atendimento para que a fila
-- comece completa sem duplicar os registros existentes.
do $$
declare
  v_item record;
begin
  for v_item in select id, source from public.specialist_visit_requests where status in ('novo', 'em_contato') loop
    perform public.enqueue_notification_event(
      'request:new:' || v_item.id::text,
      case when v_item.source = 'orcamento' then 'new_quote' else 'new_appointment' end,
      'request', v_item.id, 'high',
      case when v_item.source = 'orcamento' then 'Novo orçamento' else 'Novo pedido de agendamento' end,
      'Solicitação registrada antes da ativação da Central.'
    );
  end loop;

  for v_item in select id, updated_at from public.agronomic_cases
    where human_review_requested and human_review_status in ('waiting_review', 'pending', 'in_review') loop
    perform public.enqueue_notification_event(
      'human-review:' || v_item.id::text || ':' || v_item.updated_at::text,
      'human_review_requested', 'case', v_item.id, 'high',
      'Análise por especialista solicitada', 'Um caso está aguardando revisão profissional.'
    );
  end loop;

  for v_item in select id from public.technical_opinions
    where case_id is null and status in ('aberto', 'em_analise', 'aguardando_informacoes') loop
    perform public.enqueue_notification_event(
      'technical-opinion:' || v_item.id::text, 'new_technical_opinion', 'opinion', v_item.id,
      'high', 'Novo parecer técnico', 'Uma demanda técnica aguarda atendimento.'
    );
  end loop;

  for v_item in select opinion_id, message_id from public.get_pending_notification_client_messages() loop
    perform public.enqueue_notification_event(
      'opinion-message:' || v_item.message_id::text, 'client_message', 'opinion', v_item.opinion_id,
      'high', 'Nova mensagem do cliente', 'Uma mensagem aguarda resposta da equipe.'
    );
  end loop;
end;
$$;

commit;
