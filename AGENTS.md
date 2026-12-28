# Instruções para agentes ao usar o Maestro

Quando o usuário mencionar o **Maestro** para planejar um projeto (ex.: *"planeje esse projeto com o Maestro"*):

1. Estruture o plano em etapas concretas (com `Objetivo`, `Entrega verificável`, `Depende de`, `Tipo de trabalho`, `Dificuldade`, `Onde roda` e `IA sugerida`).
2. Rode **`node cli.mjs --plano - --salvar <pasta-do-projeto>/PLANO_MAESTRO.md`** (ou a ferramenta MCP `maestro_avaliar_plano` com `salvarEm`) **uma única vez**.
   - O próprio comando já grava o `PLANO_MAESTRO.md` **e** adiciona automaticamente o bloco curto `## Acompanhamento do Maestro` no `AGENTS.md` da pasta do projeto (sem apagar regras existentes).
   - Se o usuário disser que está sem algum modelo ou com cota diferente hoje, passe `--sem "<modelo>"` / `--cota "<modelo=nivel>"`.
3. Mostre o resumo das etapas e modelos recomendados ao usuário. Nunca recomende nível de raciocínio (`Low`/`Medium`/`High`) como se viesse de benchmark (o esforço nos placares é só o que cada fonte mediu), e lembre que quem troca o modelo no menu é o usuário.
4. Depois de salvo, não rode o `cli.mjs` em mensagens comuns: siga o acompanhamento do `AGENTS.md` do projeto (marcar `[x]` no `PLANO_MAESTRO.md` ao concluir etapa e exibir o rodapé curto com a próxima etapa e modelo sugerido).
