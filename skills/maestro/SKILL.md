---
name: maestro
description: >-
  Use esta skill quando o usuário quiser ativar, desativar ou configurar o conselho do Maestro,
  perguntar qual modelo de IA do Antigravity usar para uma tarefa específica, atualizar cota ou
  disponibilidade de um modelo, ou registrar a experiência de entrega de uma tarefa.
---

# Maestro — Conselheiro de Modelos por Benchmark

O Maestro ajuda o usuário a escolher qual modelo selecionar no menu do Antigravity usando a base real de benchmarks (`data/evidence.json`), sem custos extras de API.

## Ferramentas disponíveis (servidor MCP `maestro`)

1. **`maestro_recomendar`**: recebe o `pedido` (e opcionalmente `categoria`, `dificuldade`, `ondeRoda`, `modeloAtual`) e retorna a recomendação baseada em confronto direto entre os modelos configurados.
2. **`maestro_status`**: mostra se o conselho automático está ligado/desligado, se o modo pausa está ativo e a lista de modelos cadastrados.
3. **`maestro_configurar_modo`**: liga ou desliga o conselho automático (`ativo`) e/ou o modo pausa (`modoPausa`), por conversa (`conversation`) ou para todas (`global`).
4. **`maestro_atualizar_acesso`**: atualiza `disponibilidade` (`Disponível`, `Cota baixa`, `Desconhecida`, `Cota esgotada`, `Sem acesso`), `cota` (`Folgada`, `Normal`, `Escassa`) ou `raciocinio` (`low`, `medium`, `high`, `xhigh`) de um modelo.
5. **`maestro_registrar_experiencia`**: registra se um modelo entregou bem (`Sim`, `Parcial`, `Não`) em uma tarefa, ajudando a desempatar recomendações futuras.

## Como responder ao usuário

1. Use linguagem simples e direta em português.
2. Destaque primeiro o **modelo recomendado** (e o nível de esforço, quando houver medição).
3. Mostre **por que** ele foi recomendado usando os placares retornados pela ferramenta.
4. Deixe claros os avisos importantes (ex.: modelos sem medição dentro do Antigravity não são "piores", só não foram medidos ali).
5. Se o usuário quiser mudar o modelo, avise que ele precisa trocar no seletor de modelos do Antigravity.
