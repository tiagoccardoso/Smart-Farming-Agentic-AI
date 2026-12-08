alter table public.notification_events
  drop constraint if exists notification_events_event_type_check;

alter table public.notification_events
  add constraint notification_events_event_type_check check (event_type in (
    'new_quote', 'new_appointment', 'new_technical_opinion', 'human_review_requested',
    'client_message', 'appointment_confirmed', 'appointment_cancelled',
    'appointment_upcoming', 'request_unattended', 'request_overdue', 'delivery_failed',
    'client_case_update', 'client_opinion_response'
  ));

drop policy if exists notification_events_client_read on public.notification_events;
create policy notification_events_client_read on public.notification_events for select to authenticated
using (
  event_type in ('client_case_update', 'client_opinion_response')
  and exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'client' and coalesce(p.status, 'active') = 'active'
  )
  and exists (
    select 1 from public.notifications n
    where n.event_id = notification_events.id and n.recipient_user_id = auth.uid()
  )
  and (
    (
      event_type = 'client_case_update'
      and source_type = 'case'
      and exists (select 1 from public.agronomic_cases c where c.id = notification_events.source_id and c.user_id = auth.uid())
    )
    or
    (
      event_type = 'client_opinion_response'
      and source_type = 'opinion'
      and exists (select 1 from public.technical_opinions o where o.id = notification_events.source_id and o.user_id = auth.uid())
    )
  )
);

drop policy if exists notifications_recipient_read on public.notifications;
create policy notifications_recipient_read on public.notifications for select to authenticated
using (
  recipient_user_id = auth.uid()
  and exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.role in ('admin', 'specialist', 'client')
      and coalesce(p.status, 'active') = 'active'
  )
);

create or replace function public.enqueue_client_notification_event(
  p_event_key text,
  p_event_type text,
  p_source_type text,
  p_source_id uuid,
  p_recipient_user_id uuid
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_owner_id uuid;
  v_event_id uuid;
  v_title text;
  v_summary text;
begin
  if p_event_type = 'client_case_update' and p_source_type = 'case' then
    select c.user_id into v_owner_id from public.agronomic_cases c where c.id = p_source_id;
    v_title := 'Atualização no seu caso';
    v_summary := 'O andamento de um dos seus casos mudou. Acesse sua área para ver os detalhes.';
  elsif p_event_type = 'client_opinion_response' and p_source_type = 'opinion' then
    select o.user_id into v_owner_id from public.technical_opinions o where o.id = p_source_id;
    v_title := 'Resposta da equipe técnica';
    v_summary := 'A equipe técnica respondeu a um dos seus pareceres. Acesse seus relatórios para ver os detalhes.';
  else
    raise exception 'Unsupported client notification source';
  end if;

  if v_owner_id is distinct from p_recipient_user_id
    or not exists (
      select 1 from public.profiles p
      where p.id = p_recipient_user_id and p.role = 'client' and coalesce(p.status, 'active') = 'active'
    ) then
    return null;
  end if;

  insert into public.notification_events (
    event_key, event_type, source_type, source_id, priority, title, summary, status, processed_at
  )
  values (
    p_event_key, p_event_type, p_source_type, p_source_id, 'normal', v_title, v_summary, 'processed', now()
  )
  on conflict (event_key) do nothing
  returning id into v_event_id;

  if v_event_id is null then
    return null;
  end if;

  insert into public.notifications (event_id, recipient_user_id)
  values (v_event_id, p_recipient_user_id)
  on conflict (event_id, recipient_user_id) do nothing;

  return v_event_id;
end;
$$;

revoke all on function public.enqueue_client_notification_event(text, text, text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.enqueue_client_notification_event(text, text, text, uuid, uuid) to service_role;

create or replace function public.notify_client_case_update()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.user_id is null or new.user_id is distinct from old.user_id then
    return new;
  end if;

  if (
    old.status is distinct from new.status
    and new.status in ('ai_analyzed', 'waiting_payment_human_review', 'waiting_human_review', 'human_reviewed', 'completed', 'cancelled')
  ) or (
    old.human_review_status is distinct from new.human_review_status
    and new.human_review_status in ('waiting_review', 'waiting_soil_review', 'waiting_technical_report', 'in_review', 'reviewed', 'completed', 'cancelled', 'rejected')
  ) then
    perform public.enqueue_client_notification_event(
      'client-case-update:' || new.id::text || ':' || gen_random_uuid()::text,
      'client_case_update',
      'case',
      new.id,
      new.user_id
    );
  end if;

  return new;
end;
$$;

drop trigger if exists notification_client_case_update on public.agronomic_cases;
create trigger notification_client_case_update
after update of status, human_review_status on public.agronomic_cases
for each row execute function public.notify_client_case_update();

create or replace function public.notify_client_opinion_response()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid;
begin
  if new.author_role not in ('specialist', 'admin') then
    return new;
  end if;

  select o.user_id into v_user_id
  from public.technical_opinions o
  where o.id = new.opinion_id;

  if v_user_id is not null then
    perform public.enqueue_client_notification_event(
      'client-opinion-response:' || new.id::text,
      'client_opinion_response',
      'opinion',
      new.opinion_id,
      v_user_id
    );
  end if;

  return new;
end;
$$;

drop trigger if exists notification_opinion_client_response on public.technical_opinion_messages;
create trigger notification_opinion_client_response
after insert on public.technical_opinion_messages
for each row execute function public.notify_client_opinion_response();

revoke all on function public.notify_client_case_update() from public, anon, authenticated;
revoke all on function public.notify_client_opinion_response() from public, anon, authenticated;

create or replace function public.get_client_notification_summary(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_unread_count integer;
  v_items jsonb;
begin
  if not exists (
    select 1 from public.profiles p
    where p.id = p_user_id and p.role = 'client' and coalesce(p.status, 'active') = 'active'
  ) then
    raise exception 'Active client profile required' using errcode = '42501';
  end if;

  select count(*)::integer into v_unread_count
  from public.notifications n
  join public.notification_events e on e.id = n.event_id
  where n.recipient_user_id = p_user_id
    and n.read_at is null
    and n.archived_at is null
    and (
      (
        e.event_type = 'client_case_update' and e.source_type = 'case'
        and exists (select 1 from public.agronomic_cases c where c.id = e.source_id and c.user_id = p_user_id)
      )
      or
      (
        e.event_type = 'client_opinion_response' and e.source_type = 'opinion'
        and exists (select 1 from public.technical_opinions o where o.id = e.source_id and o.user_id = p_user_id)
      )
    );

  select coalesce(jsonb_agg(item.payload order by item.created_at desc), '[]'::jsonb)
  into v_items
  from (
    select
      n.created_at,
      jsonb_build_object(
        'id', n.id,
        'title', case e.event_type
          when 'client_case_update' then 'Atualização no seu caso'
          else 'Resposta da equipe técnica'
        end,
        'summary', case e.event_type
          when 'client_case_update' then 'O andamento de um dos seus casos mudou. Acesse sua área para ver os detalhes.'
          else 'A equipe técnica respondeu a um dos seus pareceres. Acesse seus relatórios para ver os detalhes.'
        end,
        'eventType', e.event_type,
        'category', case e.event_type
          when 'client_case_update' then 'Atualização de caso'
          else 'Resposta da equipe técnica'
        end,
        'priority', 'normal',
        'sourceType', e.source_type,
        'sourceId', e.source_id,
        'createdAt', n.created_at,
        'readAt', n.read_at,
        'archivedAt', n.archived_at,
        'elapsedMinutes', greatest(0, floor(extract(epoch from (now() - n.created_at)) / 60)::integer),
        'customerName', null,
        'location', null,
        'service', null,
        'businessStatus', null,
        'workItem', null,
        'href', case e.source_type when 'case' then '/consultoria-ia' else '/meus-relatorios' end
      ) as payload
    from public.notifications n
    join public.notification_events e on e.id = n.event_id
    where n.recipient_user_id = p_user_id
      and n.archived_at is null
      and (
        (
          e.event_type = 'client_case_update' and e.source_type = 'case'
          and exists (select 1 from public.agronomic_cases c where c.id = e.source_id and c.user_id = p_user_id)
        )
        or
        (
          e.event_type = 'client_opinion_response' and e.source_type = 'opinion'
          and exists (select 1 from public.technical_opinions o where o.id = e.source_id and o.user_id = p_user_id)
        )
      )
    order by n.created_at desc
    limit 5
  ) item;

  return jsonb_build_object(
    'unreadCount', coalesce(v_unread_count, 0),
    'pendingCount', coalesce(v_unread_count, 0),
    'resolvedCount', 0,
    'categories', jsonb_build_object(
      'newQuotes', 0,
      'newAppointments', 0,
      'technicalOpinions', 0,
      'clientMessages', 0,
      'overdue', 0,
      'upcoming', 0
    ),
    'items', coalesce(v_items, '[]'::jsonb)
  );
end;
$$;

revoke all on function public.get_client_notification_summary(uuid) from public, anon, authenticated;
grant execute on function public.get_client_notification_summary(uuid) to service_role;
