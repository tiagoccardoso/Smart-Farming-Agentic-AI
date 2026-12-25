-- Anexos de casos passam a ser gravados somente pelo servidor.
--
-- Com as políticas anteriores, o usuário enviava imagem direto pela API
-- (Storage, case_images ou mensagem com file_url) e a IA a analisava sem que o
-- plano fosse conferido. O servidor grava com a service role, depois de conferir
-- plano e propriedade do caso.
--
-- ATENÇÃO: aplicar só depois que o código que grava com a service role estiver
-- publicado; o código anterior para de enviar anexos.
--
-- Leitura e exclusão continuam como antes.

begin;

drop policy if exists "Users can upload own agronomic case files" on storage.objects;
drop policy if exists "Users can update own agronomic case files" on storage.objects;

drop policy if exists "Users can insert own case images" on public.case_images;
drop policy if exists "Users can update own case images" on public.case_images;
revoke insert, update on public.case_images from public, anon, authenticated;

revoke update on public.case_chat_messages from public, anon, authenticated;

drop policy if exists "Users can insert own case chat messages" on public.case_chat_messages;
create policy "Users can insert own case chat messages"
  on public.case_chat_messages for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and file_url is null
    and message_type in ('text', 'transcription')
    and exists (
      select 1 from public.agronomic_cases c
      where c.id = case_chat_messages.case_id and c.user_id = auth.uid()
    )
  );

commit;
