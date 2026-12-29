---
name: maestro
description: >-
  Use esta skill quando o usuário quiser planejar um projeto com o Maestro (definindo etapas e
  batendo sugestões de modelos com os benchmarks reais), ver a próxima etapa do PLANO_MAESTRO.md,
  pedir uma recomendação pontual de modelo, ativar/desativar o conselho local, atualizar cotas ou
  registrar experiências de entrega.
---

# Maestro — Planejamento e Conselheiro de Modelos por Benchmark

O Maestro ajuda o usuário a escolher qual modelo selecionar no menu do Antigravity usando a base real de benchmarks (`data/evidence.json`), sem custos extras de API.

## Fluxo principal (Mensagem 1 — Planejamento de projeto)

1. Leia toda a ideia do usuário, classifique o **perfil de entrega** (`android`, `web`, `dados`, `cli` — combináveis, ex.: `android,web,dados`) e proponha as etapas concretas no formato Markdown:
   ```markdown
   # Nome do Projeto
   - Perfil: android, web, dados

   ## Etapa 1: Título curto
   - Objetivo: o que fazer nesta etapa
   - Entrega verificável: como saber que terminou
   - Depende de: nenhuma etapa
   - Tipo de trabalho: (um dos tipos do catálogo, ex.: Programação e engenharia de software; Interfaces, design e web; Documentos, arquivos e trabalho de conhecimento; Dados e pesquisa; Revisão e escrita de texto)
   - Dificuldade: Simples | Intermediária | Complexa
   - Onde roda: Agente no repositório | Chat | Pesquisa na web | Arquivos ou documentos longos
   - IA sugerida: (seu palpite entre os modelos disponíveis do usuário)
   ```
   Premissas automáticas por perfil:
   - **Sempre:** escopo estrito (nunca alterar outros projetos/repositórios — gerar pendência ou prompt pronto para o projeto certo), entrega pronta (após validar com testes, fazer commit, push e merge na `main` sem pedir confirmação) e compatibilidade com o HubIA (sem criar APK/site falso só para preencher botão).
   - **`android`:** incluir logo no início a configuração de assinatura fixa (`ANDROID_KEYSTORE_*`, 1 keystore dedicada por app; entregar o `.jks` ao usuário para backup fora da VM e não apagar antes da confirmação, sem `assembleDebug` em release, sem `.jks` no repo, tag semver limpa `vX.Y.Z`, 1 único `.apk` universal e check de `SHA-256`).
   - **`web`:** URL `https://`, layout mobile-first e caminhos relativos.
   - **`dados`:** backup/exportação e importação em JSON + versionamento de schema (`schemaVersion`).
   - **`cli` (sem web/android):** no HubIA, usar `githubRepo: ""`, `repoUrl` e `note` curta.
2. Chame **`maestro_avaliar_plano`** uma única vez com todo o plano e `perfil` (ou, em sessões remotas sem MCP, execute `node cli.mjs --plano <arquivo|-> --perfil "<tipos>" --salvar PLANO_MAESTRO.md`). Se o usuário avisou que está sem algum modelo ou com cota diferente hoje, passe `sem` / `cotas` (ou `--sem` / `--cota`).
3. Ao fechar o plano inicial com o usuário:
   - Salve `PLANO_MAESTRO.md` na raiz do projeto.
   - Adicione o bloco curto retornado por `incluirRegraProjeto: true` (ou `node cli.mjs --regra-projeto --perfil "<tipos>"`) ao `AGENTS.md` da raiz do projeto, para que qualquer conversa futura (no PC ou na nuvem) marque as etapas concluídas, siga as premissas do perfil e mostre o rodapé curto de 2 linhas com a próxima etapa e o modelo sugerido.
4. Durante a execução das etapas, **não rode o Maestro em toda mensagem**. Só consulte novamente quando o plano mudar (reavaliação) ou se o usuário pedir uma consulta pontual.

## Ferramentas disponíveis (servidor MCP `maestro`)

1. **`maestro_avaliar_plano`**: avalia um plano inteiro de uma vez, confere os palpites da IA com os benchmarks, avisa sobre cota escassa usada demais e pode salvar `PLANO_MAESTRO.md`.
2. **`maestro_proxima_etapa`**: lê `PLANO_MAESTRO.md` e devolve o rodapé curto de 2–3 linhas com o progresso atual e a próxima etapa desbloqueada.
3. **`maestro_recomendar`**: consulta pontual para 1 tarefa (suporta `sem` e `cotas` temporários).
4. **`maestro_status`**: mostra modo local ligado/desligado, modo pausa e lista de modelos/cotas cadastrados.
5. **`maestro_configurar_modo`**: liga ou desliga o conselho automático local e/ou o modo pausa.
6. **`maestro_atualizar_acesso`**: atualiza disponibilidade, cota (`Folgada`, `Normal`, `Escassa`) ou raciocínio de um modelo salvo localmente.
7. **`maestro_registrar_experiencia`**: registra se um modelo entregou bem (`Sim`, `Parcial`, `Não`).

## Como responder ao usuário

1. Use português simples e direto.
2. Destaque primeiro o **modelo recomendado** (nunca recomende nível de raciocínio `Low`/`Medium`/`High` como se houvesse benchmark para isso — explique que o esforço entre parênteses nos placares é apenas o que cada fonte publicou).
3. Mostre os placares reais e seja transparente sobre modelos sem medição dentro do Antigravity (como Claude Opus 5.5 e Sonnet 5.5 na base atual).
4. Lembre que quem troca o modelo no seletor do Antigravity é o próprio usuário.
