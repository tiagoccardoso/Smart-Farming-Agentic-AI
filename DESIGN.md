---
name: PlantaSa
description: Consultoria agronômica especializada, com acompanhamento de casos e orientação inicial por IA.
colors:
  forest-ink: "#203D33"
  leaf: "#56764B"
  paper: "#F3EFE5"
  paper-raised: "#FBF9F3"
  paper-white: "#FFFEFA"
  line: "#DED8CB"
  ink-soft: "#42564B"
  muted: "#65736A"
  clay: "#A06B49"
  pollen: "#D9C98E"
  success: "#255B39"
  warning: "#72530C"
  danger: "#963E35"
typography:
  display:
    fontFamily: "Newsreader Variable, Newsreader, Georgia, serif"
    fontSize: "3.75rem"
    fontWeight: 560
    lineHeight: 1.02
    letterSpacing: "-0.025em"
  body:
    fontFamily: "DM Sans Variable, DM Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "DM Sans Variable, DM Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 700
    letterSpacing: "0.12em"
    lineHeight: 1.4
rounded:
  xl: "12px"
  2xl: "14px"
  3xl: "16px"
spacing:
  sm: "0.75rem"
  md: "1rem"
  lg: "1.5rem"
  xl: "2rem"
  2xl: "3rem"
components:
  button-primary:
    backgroundColor: "{colors.forest-ink}"
    textColor: "{colors.paper-white}"
    rounded: "{rounded.xl}"
    padding: "12px 20px"
    height: "48px"
  field:
    backgroundColor: "{colors.paper-white}"
    textColor: "{colors.forest-ink}"
    rounded: "{rounded.xl}"
    padding: "12px 16px"
    height: "48px"
  card:
    backgroundColor: "{colors.paper-raised}"
    textColor: "{colors.forest-ink}"
    rounded: "{rounded.2xl}"
    padding: "24px"
---

# Design System: PlantaSa

## Visão geral

**Creative North Star: "Caderno de Campo Digital"**

Cada preocupação com a saúde vegetal aparece como um registro de campo: primeiro as observações, depois a leitura inicial por IA e, em seguida, um próximo passo prático. O caderno de campo digital usa papel quente, tinta botânica e acentos de solo para dar ao produto um caráter agronômico sem deixar todas as superfícies verdes.

Newsreader dá peso editorial aos títulos. DM Sans mantém a navegação, os formulários e as instruções longas familiares e legíveis. Fotos editoriais são identificadas como ilustrativas e não sugerem um caso real ou diagnóstico.

**Características principais:**
- Composição de caderno de campo com espaçamento generoso e legível.
- Separação clara entre orientação preliminar por IA e avaliação agronômica profissional.
- Uma ação principal em cada ponto de decisão, preservando as rotas de cada papel de conta.
- Tipografia local e navegação adaptada a telas pequenas.

**Regra do Verde como Acento.** Reserve o verde para identidade, foco e ações principais; mantenha grandes superfícies neutras.

## Cores

Neutros quentes formam a maioria das superfícies; o verde botânico profundo marca a identidade e as ações principais, enquanto folha, argila e pólen dão ênfase com moderação.

### Principal
- **Tinta de Mata** (#203D33): Títulos principais, marca e ações primárias.
- **Verde Folha** (#56764B): Acento botânico, tratamento de foco e estados selecionados.

### Acentos
- **Argila de Campo** (#A06B49): Detalhes editoriais pequenos e etapas numeradas.
- **Dourado Pólen** (#D9C98E): Seleção de texto e ênfase quente pontual.

### Neutros
- **Papel de Campo** (#F3EFE5): Fundo principal.
- **Papel Elevado** (#FBF9F3): Superfícies agrupadas e elevadas.
- **Branco Suave** (#FFFEFA): Campos e superfícies claras.
- **Fibra Marcada** (#DED8CB): Bordas e divisórias.
- **Tinta Suave** (#42564B): Texto de apoio.
- **Verde Névoa** (#65736A): Rótulos secundários e legendas.
- **Sucesso** (#255B39), **Atenção** (#72530C), **Erro** (#963E35): Cores semânticas de feedback.

## Tipografia

**Display Font:** Newsreader Variable (com fallback Newsreader e Georgia)  
**Body Font:** DM Sans Variable (com fallback DM Sans e sans-serif do sistema)  
**Label Font:** DM Sans Variable

**Caráter:** Os títulos serifados dão voz tranquila de guia de campo; a fonte sem serifa apresenta instruções e controles com clareza prática.

### Hierarquia
- **Display** (peso 560, 3.75rem em telas grandes, entrelinha 1.02): Frase principal; reduz em telas pequenas e médias.
- **Headline** (peso 560, 2.25rem no tamanho maior das seções, entrelinha compacta): Seções principais.
- **Title** (peso 560, 1.5rem, entrelinha compacta): Cards, etapas e títulos secundários.
- **Body** (peso 400, 1rem, entrelinha 1.5): Descrições e instruções; mantenha os parágrafos próximos de 65–70 caracteres por linha quando o layout permitir.
- **Label** (peso 700, 0.75rem, tracking 0.12em, caixa alta quando aplicado): Eyebrows e rótulos curtos.

## Composição

O conteúdo usa contêineres centralizados de até 80rem, com margens laterais de 1rem em telas estreitas, 1.5rem a partir do breakpoint pequeno e 2rem em telas desktop grandes. Formulários e conteúdo público usam contêineres de até 72rem ou 80rem conforme o caso.

Na página inicial, a leitura passa de uma coluna no celular para uma introdução em duas colunas no breakpoint grande. Em desktop com altura curta (cerca de 575px), reduza o respiro do hero para manter o CTA, a necessidade de conta e a ressalva sobre IA na primeira tela. As etapas e comparações se dividem em colunas a partir do breakpoint médio. A navegação desktop aparece em 1280px; abaixo disso, um botão de menu identificado e com 44px expõe as mesmas rotas conforme o papel da conta. Cards e controles ocupam a largura disponível em telas estreitas.

O ritmo de espaçamento segue as etapas Tailwind já utilizadas de 0.75rem, 1rem, 1.5rem, 2rem e 3rem. Texto e controles permanecem em HTML, com títulos e rótulos preservados como conteúdo semântico.

## Profundidade

A profundidade é principalmente tonal: o fundo de papel, as superfícies elevadas e os campos brancos criam hierarquia antes das sombras. Uma sombra suave tingida de verde separa menus e poucas superfícies elevadas. O hero usa uma transição sutil de papel quente; gradientes não carregam significado.

### Vocabulário de sombras
- **Superfície suave** (0 10px 26px rgba(32, 61, 51, 0.08)): Formulários e menus elevados.
- **Ênfase tátil** (0 12px 26px rgba(32, 61, 51, 0.12)): Superfícies interativas de maior destaque.
- **Papel interno** (inset 0 1px 0 rgba(255, 254, 250, 0.78)): Borda interna sutil onde aplicada.

## Formas

Controles usam cantos de 12px, cards agrupados usam 14px e superfícies de destaque usam 16px. As bordas são finas e discretas, sem efeitos de vidro. Formas circulares ficam reservadas a pequenos rótulos e marcadores de etapa.

## Componentes

### Botões
- **Forma:** Raio de 12px, altura mínima de 48px, rótulo centralizado e seta opcional.
- **Primário:** Fundo Tinta de Mata, texto Branco Suave e padding de 12px por 20px.
- **Secundário:** Superfície de papel com borda fina e texto Tinta de Mata.
- **Hover / Foco:** Escureça o verde primário no hover; use o contorno global de foco visível de 3px.
- Mantenha uma ação principal clara em cada ponto de decisão.

### Etiquetas
- **Estilo:** Pequena etiqueta com fundo de papel translúcido, cantos discretos e rótulo de 12px.
- **Estado:** Use texto e forma além da cor para comunicar o significado.

### Cartões e contêineres
- **Cantos:** 14px para cards agrupados; 12px para painéis de formulário e controles.
- **Fundo:** Papel Elevado ou Branco Suave sobre o Papel de Campo.
- **Sombras:** Prefira camadas tonais; use sombra suave apenas em painéis e menus elevados.
- **Borda:** Fibra Marcada.
- **Padding interno:** 20–40px conforme a tela e a densidade do conteúdo.

### Campos de formulário
- **Estilo:** Superfície Branco Suave, borda de 1px Fibra Marcada, raio de 12px, padding de 12px por 16px e altura mínima de 48px.
- **Foco:** Borda verde com contorno visível de 3px e offset.
- **Erro / Desabilitado:** Mantenha a mensagem junto ao campo e use a cor semântica com texto claro.

### Navegação
- **Estilo:** Links compactos e identificados, com uma única ação de maior ênfase. O cabeçalho desktop é fixo e usa Papel; no celular, os links abrem em um painel rolável que fecha com Escape ou ao trocar de rota.
- Os links da conta permanecem filtrados pelo papel do usuário.

### Registro de campo
- Cada caso mantém juntos seu contexto, fotos, leitura preliminar por IA e próximo passo. Imagens de referência são identificadas como ilustrativas e a avaliação profissional permanece como caminho distinto.

## Central de Notificações

A Central atende primeiro administradores e especialistas que precisam perceber o que exige resposta, abrir a solicitação correta e acompanhar seu andamento. Use uma fila legível com contagem compacta, tempo de espera, status e responsável; o histórico fica disponível sem competir com o trabalho pendente. O sino e o resumo são discretos e aparecem apenas para os papéis autorizados.

Prefira grupos e linhas de lista a cartões repetidos. Use cor semântica com rótulo textual para prioridade e status, e mantenha “não lida” separado do estado de atendimento. Filtros ficam em linha em telas amplas e se empilham em telas estreitas. Evite excesso de cartões, cores, alertas e indicadores decorativos.

## Orientações

### Faça:
- Mantenha explícito o papel preliminar da IA junto à ação ou ao resultado.
- Use superfícies neutras quentes e reserve o verde para identidade, foco e ações principais.
- Mantenha rótulos visíveis, áreas de toque com pelo menos 44px e indicadores de foco claros.
- Preserve a navegação por papel de conta e os preços e limites reais do sistema.
- Identifique imagens editoriais de plantas como ilustrativas e não as associe ao caso de um usuário.

### Evite:
- Apresentar resultados da IA como diagnóstico agronômico definitivo.
- Inventar depoimentos, certificações, logotipos de clientes, métricas ou resultados de tratamento.
- Usar uma foto como único indicador de doença ou diagnóstico.
- Adicionar movimento que distraia da leitura, do envio de arquivos ou do acompanhamento de um caso.
- Rasterizar texto, controles, navegação ou disclosures.
