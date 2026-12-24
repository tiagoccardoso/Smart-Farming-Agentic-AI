-- Restringe o que o próprio usuário pode gravar em profiles.
--
-- A política "Users can update own profile" trava apenas id e role. Com o
-- privilégio padrão em todas as colunas, qualquer pessoa logada podia mudar
-- unlimited_access e status do próprio perfil pela API.
--
-- O cadastro faz upsert de id, full_name, phone e role com o token do usuário,
-- por isso essas quatro colunas continuam graváveis (id e role são conferidos
-- pelas políticas). Status e acesso ilimitado passam a ser exclusivos do
-- servidor (service role).

begin;

revoke insert, update, delete, truncate, references, trigger
  on public.profiles from public, anon, authenticated;

grant insert (id, full_name, phone, role) on public.profiles to authenticated;
grant update (id, full_name, phone, role) on public.profiles to authenticated;

commit;
