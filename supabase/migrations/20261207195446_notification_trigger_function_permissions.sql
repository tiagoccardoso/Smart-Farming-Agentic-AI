begin;

revoke all on function public.notify_new_public_request() from public, anon, authenticated;
revoke all on function public.notify_public_request_status() from public, anon, authenticated;
revoke all on function public.notify_human_review_request() from public, anon, authenticated;
revoke all on function public.sync_notification_case_work_item() from public, anon, authenticated;
revoke all on function public.notify_new_technical_opinion() from public, anon, authenticated;
revoke all on function public.sync_notification_opinion_work_item() from public, anon, authenticated;
revoke all on function public.notify_client_opinion_message() from public, anon, authenticated;

commit;
