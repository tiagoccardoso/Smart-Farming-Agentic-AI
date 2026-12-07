# Central de Notificações do PlantaSa

- **Data:** 07/12/2026
- **Público inicial:** equipe interna (administradores e especialistas).
Estado: as migrations `20261207195019_notification_center` e `20261207195446_notification_trigger_function_permissions` foram aplicadas no Supabase de produção em 07/12/2026. As sete tabelas estão com RLS; as funções de trigger não são executáveis por `anon` ou `authenticated`. O código aguarda merge/deploy; email e WhatsApp seguem desativados e sem credenciais de provedor.

## Componentes

- `/notificacoes`: fila interna de pedidos, análises humanas, pareceres e mensagens que aguardam ação.
- Sino e resumo após login: usam os registros pessoais de notificação e uma consulta de resumo a cada 60 segundos enquanto a aba está visível.
- `/notificacoes/configuracoes` e `/notificacoes/historico`: administração de eventos, destinatários, lembretes e tentativas externas.
- `notification_events` é a outbox transacional. Triggers criam o evento na mesma transação do registro de origem. O worker obtém lotes com `FOR UPDATE SKIP LOCKED`, grava tentativas por destinatário/canal e aplica retentativas limitadas.
- A mesma solicitação continua em `specialist_visit_requests`; a Central não cria cópia comercial. Ler/arquivar notificação não altera o status da solicitação.
- Clientes não têm acesso nesta primeira versão. As APIs e a interface exigem perfil ativo de administrador ou especialista; a configuração global é somente de administrador.

## Preparação e ativação

1. Para novos ambientes, aplique em ordem `supabase/migrations/20261207195019_notification_center.sql` e `supabase/migrations/20261207195446_notification_trigger_function_permissions.sql`; em produção, ambas foram aplicadas em 07/12/2026 antes do deploy do código.
2. Confirme que o Root Directory do projeto Vercel é `frontend`, para que ele leia `frontend/vercel.json` e as rotas Next.js.
3. Configure as variáveis descritas abaixo no ambiente de **preview**, inicialmente com `NOTIFICATIONS_ENABLED=false`, `NOTIFICATIONS_EMAIL_ENABLED=false` e `NOTIFICATIONS_WHATSAPP_ENABLED=false`.
4. Na Meta, cadastre um número remetente habilitado para a Cloud API, configure o webhook em `/api/webhooks/whatsapp`, assine os eventos de status, e aprove um template de utilidade em português com três variáveis de corpo: título, resumo genérico e link autenticado. `WHATSAPP_PHONE_NUMBER_ID` é o ID do remetente da API; ele não substitui o número público de contato do PlantaSa.
5. No Resend, verifique o domínio remetente e publique SPF/DKIM/DMARC. Configure o webhook `/api/webhooks/resend` para eventos de entrega, rejeição e falha. Use a chave de assinatura do webhook em `RESEND_WEBHOOK_SECRET`.
6. Cadastre o contato de um administrador em Configurações, sem ativar canais; habilite o provedor no ambiente de teste, envie o teste para esse membro da equipe e confira o webhook e o histórico. Os testes administrativos não aceitam destinatários fora da lista de equipe.
7. Só depois de aprovar os testes no preview, configure a produção e ative os canais e eventos com os responsáveis. Não copie credenciais de preview para produção sem validação do proprietário.

Os disparos externos permanecem desabilitados por padrão. Preview deployments não executam Vercel Cron; o cron configurado roda na implantação de produção. A rota aceita GET (Vercel Cron) e POST (execução operacional) e exige `CRON_SECRET` em ambos os casos. O worker também verifica credenciais/canais e destinatários ativos antes de qualquer envio.

## Variáveis de ambiente

Não grave valores reais neste arquivo ou no `.env.example`.

| Variável | Uso |
| --- | --- |
| `NOTIFICATIONS_ENABLED` | Chave mestra dos canais externos. Manter `false` até validar o provedor. |
| `NOTIFICATIONS_EMAIL_ENABLED` | Habilita o envio pelo Resend quando a chave mestra também está ativa. |
| `RESEND_API_KEY` | Chave privada do Resend, somente no servidor. |
| `NOTIFICATION_EMAIL_FROM` | Remetente no domínio verificado, por exemplo `PlantaSa <avisos@dominio-verificado>`. |
| `RESEND_WEBHOOK_SECRET` | Assinatura Svix/Resend para validar os status de entrega. |
| `NOTIFICATIONS_WHATSAPP_ENABLED` | Habilita WhatsApp quando a chave mestra também está ativa. |
| `WHATSAPP_ACCESS_TOKEN` | Token privado da Cloud API, somente no servidor. |
| `WHATSAPP_PHONE_NUMBER_ID` | ID do número remetente da Cloud API. |
| `WHATSAPP_BUSINESS_ACCOUNT_ID` | ID da conta que recebe o webhook. |
| `WHATSAPP_API_VERSION` | Versão Graph API; padrão `v27.0` (versão mais recente consultada em 07/12/2026). |
| `WHATSAPP_NOTIFICATION_TEMPLATE` | Nome do template Meta aprovado, com três parâmetros de texto no corpo. |
| `WHATSAPP_NOTIFICATION_TEMPLATE_LANGUAGE` | Idioma do template; padrão `pt_BR`. |
| `WHATSAPP_WEBHOOK_VERIFY_TOKEN` | Segredo usado no handshake GET do webhook. |
| `WHATSAPP_APP_SECRET` | Segredo do app Meta usado para validar `X-Hub-Signature-256`. |
| `CRON_SECRET` | Segredo aleatório, compartilhado com o Vercel Cron e a rota do worker. |
| `NEXT_PUBLIC_APP_URL` | Base pública para links autenticados; se ausente, o servidor usa `NEXT_PUBLIC_SITE_URL` ou `APP_URL`. |

As chaves ficam apenas nas variáveis protegidas da Vercel. A interface mostra somente se há configuração, não os valores. O WhatsApp atual de contato público continua independente dos números cadastrados como destinatários.

## Agendamento e custos

`frontend/vercel.json` chama o worker a cada minuto. O worker gera lembretes configuráveis e processa até cinco eventos por execução. A precisão de um minuto exige Vercel Pro ou Enterprise; o Hobby executa cron no máximo uma vez ao dia e não atende aos lembretes imediatos. Vercel Cron roda apenas na implantação de produção. O custo fixo de referência do Pro é US$ 20/mês, sujeito à conta e impostos.

Não há Redis nem nova assinatura de fila. Supabase Cron não é exigido; a fila e os jobs de lembrete rodam no Postgres existente e o worker usa funções Vercel existentes. Supabase Pro parte de US$ 25/mês, mas é custo já existente se o projeto estiver nesse plano.

Referências consultadas em 07/12/2026:

- [Resend — planos](https://resend.com/pricing): Free até 3.000 e-mails/mês (limite de 100/dia); Pro US$ 20/mês para 50.000, com adicional de US$ 0,90 por 1.000. O custo adicional pode ser zero se a cota gratuita atender o volume e a política do domínio.
- [Vercel — planos e uso](https://vercel.com/pricing): Pro custa US$ 20/mês, com crédito de uso incluído. [Cron Jobs](https://vercel.com/docs/project-configuration/vercel-json) são invocados por HTTP e podem ser definidos no `vercel.json`; a frequência de um minuto é suportada no Pro/Enterprise, enquanto Hobby tem precisão horária e uma execução diária.
- [Supabase — preços](https://supabase.com/pricing): Pro parte de US$ 25/mês. A função da Central usa o banco existente; não foi criada uma nova instância.
- [Meta — preço da WhatsApp Business Platform](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing): cobrança por mensagem entregue, variável por categoria e país do destinatário. O número de mensagens internas depende dos eventos/recebedores ativados; consulte a tarifa BRL atual na conta antes de ativar. O benefício mensal de 1.000 mensagens grátis se aplica à categoria *service*, não se deve presumir que um template de notificação de saída esteja nessa categoria.
- [Meta — versão Graph API](https://developers.facebook.com/docs/graph-api/guides/versioning): versão v27.0 foi a mais recente consultada nesta data.

Estimativa incremental: se a conta já mantém Vercel Pro, Supabase e uma cota Resend suficiente, infraestrutura fixa adicional é US$ 0/mês; WhatsApp é variável. Caso não haja Vercel Pro, a frequência de um minuto requer elevar o plano (referência de US$ 20/mês) ou substituir o agendamento por uma chamada Supabase Cron configurada e validada separadamente. Valores não incluem impostos, câmbio, aumento de volume ou tarifa Meta.

## Segurança, privacidade e retenção

- O banco ativa RLS; a área interna é restrita e notificações pessoais só aparecem para seu destinatário. Configurações, testes e histórico de entregas são administradores apenas.
- E-mail e WhatsApp recebem mensagens genéricas e um link interno autenticado. Não há anexos, diagnóstico agronômico, nome/localidade do cliente ou dados fiscais nos canais externos.
- Ações de atribuição, notas e configurações administrativas ficam auditadas. O WhatsApp usa template aprovado; o e-mail usa texto simples e HTML escapado.
- Eventos e tentativas de entrega não têm expurgo automático nesta versão. Notificações podem ser arquivadas manualmente; arquivar preserva o registro original e as entregas. Política operacional definida: manter os registros de notificação e entrega para rastreabilidade e revisar a necessidade de retenção anualmente com o responsável pelo tratamento antes de estabelecer um prazo de exclusão. Registros de solicitações, casos e pareceres nunca são apagados por esta rotina.
- Não envie payloads, credenciais ou dados de cliente a logs externos. O histórico armazena códigos de erro do provedor, não corpos de resposta nem segredos.

## Operação e recuperação

- A fila reclama leases vencidos e usa idempotência por evento, destinatário e canal. O Resend recebe chave de idempotência; respostas ambíguas de rede no WhatsApp ficam como `unknown` para evitar reenvio automático duplicado.
- E-mail transitório e erros 429/5xx são retentados com backoff, até cinco tentativas. Erros permanentes e rejeições entram em `blocked`; falha de entrega do provedor é registrada no histórico administrativo. Eventos de falha não geram recursão de novos eventos de falha.
- Reprocessamento exige canal e evento ativos, provedor pronto, destinatário ativo e contato cadastrado. Não reprocessa resultado ambíguo do WhatsApp.
- Acompanhe execuções do Vercel Cron e a aba Histórico. Se não houver novos eventos, confira primeiro `CRON_SECRET`, plano/horário do Cron e a migration. Não remova a fila para corrigir falhas.
- Para desligar envios, defina `NOTIFICATIONS_ENABLED=false`. As notificações internas na plataforma continuam disponíveis.

## Validação

Os testes locais são simulados e não enviam e-mail ou WhatsApp real. A migration deve ser validada primeiro em Supabase de teste; a autorização para aplicar em produção não está incluída nesta implementação. E2E autenticado contra um banco de teste depende de credenciais de teste e de um ambiente apropriado; nunca use contas de clientes.
