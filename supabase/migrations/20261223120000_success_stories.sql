-- Casos de sucesso: relatos de clientes, publicados somente após aprovação do
-- administrador.
--
-- Não destrutiva: cria uma tabela nova. Todo acesso passa pelo servidor
-- (service role), que confere o papel da pessoa. anon e authenticated não têm
-- nenhum privilégio: sem isso o cliente poderia aprovar o próprio relato.

begin;

create table public.success_stories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 80),
  city text check (char_length(city) <= 80),
  state text check (char_length(state) = 2),
  crop text not null check (char_length(crop) between 2 and 80),
  title text not null check (char_length(title) between 5 and 120),
  body text not null check (char_length(body) between 40 and 2000),
  consent_at timestamptz not null,
  -- Versão do texto de autorização aceito pelo cliente.
  consent_version text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  rejection_reason text check (char_length(rejection_reason) <= 500),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists success_stories_status_idx on public.success_stories(status, reviewed_at desc);
create index if not exists success_stories_user_idx on public.success_stories(user_id, created_at desc);

alter table public.success_stories enable row level security;

revoke all on public.success_stories from anon, authenticated;
grant all on public.success_stories to service_role;

commit;
