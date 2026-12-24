-- Impede que o dono do caso se coloque como "parecer solicitado" pela API.
--
-- A política de update do dono aceita human_review_status 'pending', e o gatilho
-- notify_human_review_request avisa a equipe nesse estado. O pedido legítimo de
-- parecer passa pelo servidor (request_case_human_opinion / service role), e a
-- especialista continua atualizando o andamento com o próprio token.
--
-- O dono ainda pode cancelar, desde que limpe os dois campos juntos.

begin;

create or replace function public.block_owner_review_requests()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  -- Sem SECURITY DEFINER de propósito: current_user precisa ser quem gravou.
  if current_user in ('anon', 'authenticated')
     and not public.is_specialist_or_admin()
     and (new.human_review_requested is distinct from old.human_review_requested
          or new.human_review_status is distinct from old.human_review_status)
     and not (new.human_review_requested = false and new.human_review_status = 'not_requested') then
    raise exception 'A solicitação de parecer é registrada pelo servidor.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists block_owner_review_requests on public.agronomic_cases;
create trigger block_owner_review_requests
  before update of human_review_requested, human_review_status on public.agronomic_cases
  for each row execute function public.block_owner_review_requests();

commit;
