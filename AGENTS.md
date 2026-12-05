# Instruções do projeto PlantaSa

Antes de mudar páginas, componentes ou estilos, leia [PRODUCT.md](PRODUCT.md) e [DESIGN.md](DESIGN.md). Preserve a identidade “Arquivo de Campo” e as hipóteses marcadas nesses documentos; atualize o contexto visual quando uma decisão de produto mudar.

## Fluxos de caso

- Uma leitura inicial por IA é orientativa e não equivale a diagnóstico ou parecer agronômico.
- Para iniciar um caso na consultoria com IA, use `/enviar-caso?destino=consultoria-ia`. Preserve a query no retorno da autenticação. Use o fluxo sem essa query somente em ações que solicitam explicitamente um parecer humano.
- A homepage pode receber seu CTA pelo CMS. Use `lib/homepage-primary-action.ts` para manter links antigos de `/enviar-caso` no fluxo inicial por IA.
- Mantenha explícita a diferença entre orientação por IA e avaliação profissional, sobretudo perto das ações de envio e dos resultados.

## Interface

- Prefira rótulos visíveis, estados de foco claros, navegação por teclado e alvos interativos de pelo menos 44px.
- Verifique telas estreitas, desktop e janelas desktop baixas; evite overflow horizontal e preserve o contexto ao abrir menus ou conteúdo expansível.
- Identifique imagens editoriais como ilustrativas; não use imagens como evidência diagnóstica.

## Validação

- Para mudanças em `frontend/`, rode `npm test`, `npm run typecheck` e `npm run lint` em `frontend/`.
- O E2E de casos está documentado em `frontend/tests/e2e/README.md` e usa serviços falsos locais. Não substitua esses fakes por credenciais, contas ou dados reais.
