# Instruções para agentes ao usar o Maestro

Quando o usuário mencionar o **Maestro** para planejar um projeto (ex.: *"planeje esse projeto com o Maestro"*):

1. Classifique o **perfil de entrega** do projeto (`android`, `web`, `dados`, `cli` — pode combinar, ex.: `android,web,dados`) e estruture o plano em etapas concretas (com `Objetivo`, `Entrega verificável`, `Depende de`, `Tipo de trabalho`, `Dificuldade`, `Onde roda` e `IA sugerida`).
   - Se for **`android`**, inclua já no início uma etapa de assinatura fixa (`ANDROID_KEYSTORE_*`, sem `assembleDebug` em release, sem `.jks` no repo).
   - Se guardar **`dados`** do usuário, preveja backup/exportação JSON e versionamento de schema.
   - Se for **`web`** ou **`android`**, inclua (quando aplicável) a etapa final de cadastro/atualização no HubIA (`www/apps.json` + `PROJETOS.md`), sem inventar APK/site que não exista.
2. Rode **`node cli.mjs --plano - --perfil "<tipos>" --salvar <pasta-do-projeto>/PLANO_MAESTRO.md`** (ou a ferramenta MCP `maestro_avaliar_plano` com `perfil` e `salvarEm`) **uma única vez**.
   - O próprio comando já grava o `PLANO_MAESTRO.md` (com as premissas iniciais) **e** adiciona automaticamente os blocos curtos `## Acompanhamento do Maestro` e `## Premissas do projeto` no `AGENTS.md` da pasta do projeto (sem apagar regras existentes).
   - Se o usuário disser que está sem algum modelo ou com cota diferente hoje, passe `--sem "<modelo>"` / `--cota "<modelo=nivel>"`.
3. **Escopo estrito:** nunca altere arquivos de outros projetos (ex.: `hub-ia` ou outro app) a partir deste projeto — registre a pendência ou entregue um prompt pronto para o usuário colar na conversa do outro projeto.
4. **Entrega pronta (merge direto):** ao concluir e validar com testes, já integre na `main` (commit, push e merge sem pedir confirmação de PR/merge). Só peça confirmação antes de ações destrutivas/irreversíveis.
5. Mostre o resumo das etapas, alertas de premissas/cotas e modelos recomendados ao usuário. Nunca recomende nível de raciocínio (`Low`/`Medium`/`High`) como se viesse de benchmark (o esforço nos placares é só o que cada fonte mediu), e lembre que quem troca o modelo no menu é o usuário.
6. Depois de salvo, não rode o `cli.mjs` em mensagens comuns: siga o acompanhamento do `AGENTS.md` do projeto (marcar `[x]` no `PLANO_MAESTRO.md` ao concluir etapa e exibir o rodapé curto com a próxima etapa e modelo sugerido).

