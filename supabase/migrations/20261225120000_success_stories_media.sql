-- Casos de sucesso com fotos e áudio.
--
-- Aditiva: colunas novas, texto passa a ser opcional quando há áudio e um
-- bucket PRIVADO. Nenhuma policy de storage é criada: anon e authenticated não
-- listam, leem, gravam nem apagam. O servidor grava com a service role e gera
-- URLs assinadas de curta duração.
--
-- ATENÇÃO: aplicar ANTES de publicar o código que usa as colunas novas.

begin;

alter table public.success_stories
  add column if not exists photos jsonb not null default '[]'::jsonb,
  add column if not exists audio jsonb;

alter table public.success_stories alter column body drop not null;

alter table public.success_stories
  add constraint success_stories_photos_check
    check (case when jsonb_typeof(photos) = 'array' then jsonb_array_length(photos) <= 4 else false end),
  add constraint success_stories_audio_check
    check (audio is null or jsonb_typeof(audio) = 'object'),
  -- Relato retirado ou recusado perde os arquivos, por isso fica fora da exigência.
  add constraint success_stories_content_check
    check (body is not null or audio is not null or status in ('withdrawn', 'rejected'));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'success-story-media',
  'success-story-media',
  false,
  2621440,
  array['image/jpeg', 'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

commit;
