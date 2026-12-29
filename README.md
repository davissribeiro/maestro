# Maestro

Plugin **gratuito e local** (e também CLI ultra-econômica para sessões na nuvem) para o **Google Antigravity** que usa a base real de benchmarks (`data/evidence.json`) do projeto original [Orquestrador](https://github.com/davissribeiro/orquestrador) para recomendar qual modelo escolher em cada etapa — **sem API paga e sem gastos extras**.

> O repositório antigo `orquestrador` continua intacto para uso em chats individuais (como o Copilot institucional).

---

## Fluxo principal: Planejamento na Mensagem 1

Em vez de gastar tokens ou te interromper em toda mensagem pequena, o uso mais forte do Maestro é **no planejamento do projeto**:

1. Você envia a ideia inteira do projeto na **Mensagem 1** (usando um modelo forte, como Neon) e só diz: **"Planeje esse projeto com o Maestro"**.
2. A IA organiza as etapas (objetivo, entrega, dependências, tipo de trabalho, dificuldade e palpite de modelo) e passa **o plano inteiro de uma vez** para o Maestro.
3. O próprio Maestro bate tudo com as **412 medições reais** de `data/evidence.json`, suas cotas e o **perfil de entrega** (`android`, `web`, `dados`, `cli`), salva **`PLANO_MAESTRO.md`** no projeto **e já grava automaticamente** os blocos curtos de acompanhamento e **premissas do projeto** no **`AGENTS.md`** (sem apagar regras que já existam).
4. A partir daí, sempre que uma etapa terminar, a IA marca `[x]` no plano e fecha a resposta com um rodapé simples:
   > **Maestro:** Etapa 2 concluída (*Banco de dados e API*).
   > **Próxima:** Etapa 3 (*Telas de registro*) — **Modelo sugerido:** Gemini Helium *(alternativas: Gemini 4 Neon)*.
5. Você decide se troca o modelo no menu do Antigravity e manda *"Vamos fazer a Etapa 3"*.

### Premissas iniciais aplicadas por perfil (`--perfil`)

Para manter tudo enxuto sem repetir um manual gigante em todo projeto, o Maestro injeta **apenas o que vale para o tipo de entrega**:

- **Sempre:** **escopo estrito** (nunca editar outros projetos/repositórios — registrar pendência ou prompt pronto para o projeto certo), **entrega pronta** (após testar, já fazer commit, push e merge na `main` sem pedir confirmação) e compatibilidade com o **HubIA** (sem forçar APK ou site que não exista; referência em `hub-ia/INTEGRACAO_HUBIA.md`).
- **`android`:** assinatura fixa desde a 1ª release (`ANDROID_KEYSTORE_*`, 1 keystore dedicada por app; entregar o `.jks` para backup fora da VM e não apagar antes da confirmação, sem `assembleDebug` em release, sem `.jks` no repo), `.gitignore`, `applicationId` fixo, `versionCode` crescente, tag semver limpa (`vX.Y.Z`), `android:exported="true"`, 1 único `.apk` universal e check de `SHA-256`.
- **`web`:** URL `https://`, layout mobile-first, caminhos relativos (GitHub Pages) e contraste em claro/escuro.
- **`dados`:** backup/exportação e importação em JSON + versionamento de schema (`schemaVersion`).
- **`cli` (sem web/android):** no HubIA, `githubRepo: ""`, `repoUrl` e `note` curta.

---

## Modelos e cotas pré-configurados (`data/default-models.json`)

| Modelo | Cota padrão |
|---|---|
| **Gemini 4 Neon** | Normal |
| **Gemini 4 Carbon** | Normal |
| **Gemini Helium** | Normal |
| **Gemini 4 Hydrogen** | Normal |
| **Claude Opus 5.5** | **Escassa** |
| **Claude Sonnet 5.5** | **Escassa** |

*(Os modelos marcados como **Escassa** ficam reservados para etapas complexas, evitando gastar limite pequeno em tarefas simples ou intermediárias.)*

### Limitações honestas (sem inventar dados)

- **Nível de raciocínio (`Low` / `Medium` / `High` / `Extra`):** hoje **não há dados de benchmark suficientes** para recomendar qual nível de raciocínio usar dentro de cada modelo (apenas 1 placar mediu vários níveis do mesmo modelo). Por isso o Maestro recomenda **qual modelo usar**, e mostra o esforço medido apenas ao lado das notas dos placares, por transparência.
- **Troca de modelo:** o plugin não troca o seletor do Antigravity sozinho — ele recomenda para você trocar no menu.
- **Claude dentro do Antigravity:** na base atual, `Claude Opus 5.5` e `Claude Sonnet 5.5` têm medições gerais e no Claude Code, mas ainda não têm medição específica dentro do Antigravity. O Maestro avisa isso em vez de assumir que são piores.
- **Cotas em tempo real:** o Antigravity não expõe a barra de cota restante para plugins. Quando alguma cota acabar no dia, basta avisar no chat (ou passar `--sem "Opus"` / `--cota "Neon=Escassa"`).

---

## Uso econômico na nuvem (Agentes Remotos) ou terminal

Em conversas na nuvem (onde plugins locais do seu PC não carregam), basta anexar este repositório ao projeto e usar `cli.mjs`:

```bash
# 1. Avaliar um plano inteiro em 1 chamada (com perfil) e salvar PLANO_MAESTRO.md
node cli.mjs --plano rascunho.md --perfil android,web,dados --salvar PLANO_MAESTRO.md

#    (também aceita via stdin e filtros temporários de cota)
cat rascunho.md | node cli.mjs --plano - --perfil web --sem "Opus" --cota "Neon=Escassa"

# 2. Ver ponto atual e próxima etapa de um plano salvo (rodapé de 2-3 linhas)
node cli.mjs --proximo PLANO_MAESTRO.md

# 3. Imprimir o bloco curto para colar no AGENTS.md do projeto
node cli.mjs --regra-projeto --perfil android,web

# 4. Consulta pontual de uma tarefa isolada (5 a 7 linhas enxutas)
node cli.mjs "arquitetar o banco de dados e a segurança" --atual gemini-helium-high --sem "Opus"
```

---

## Uso como plugin local no seu PC (opcional, grátis)

Requisito: **Node.js 20+** instalado (zero dependências externas — não precisa rodar `npm install`).

1. Baixe ou clone este repositório na pasta global de plugins do Antigravity:
   - Windows: `%USERPROFILE%\.gemini\config\plugins\maestro`
   - Linux/macOS: `~/.gemini/config/plugins/maestro`
2. Reinicie o Antigravity (ou ative em **Plugins > Instalados**).
3. Em conversas **Locais** no seu PC, você tem:
   - Todas as ferramentas MCP (`maestro_avaliar_plano`, `maestro_proxima_etapa`, `maestro_recomendar`, `maestro_status`, `maestro_configurar_modo`, `maestro_atualizar_acesso`, `maestro_registrar_experiencia`).
   - O hook automático opcional (`PreInvocation`) que você liga/desliga dizendo *"a partir de agora todo pedido meu deve passar pelo conselho do Maestro"* / *"não quero mais conselho do Maestro"* (e *"ativar modo pausa do Maestro"* se quiser pausar antes de gastar cota).

### Onde ficam seus dados locais

No modo local, seus ajustes de cota, experiências e estado ligado/desligado ficam em JSON no seu computador (`PLUGIN_DATA` gerenciado pelo Antigravity, ou `~/.maestro-antigravity`). Para mudanças fixas que valham também na nuvem, edite `data/default-models.json`.

---

## Testes

```bash
npm test
```

## Estrutura do projeto

- `cli.mjs` — CLI ultra-econômica (plano completo, próxima etapa, regra de projeto e consulta pontual)
- `core/plan.mjs` — parser/validador de planos, avaliação em lote (`recommendPlan` + `scarceUse`), gerador de `PLANO_MAESTRO.md` e leitor de próxima etapa
- `core/advisor.mjs` — motor de recomendação enxuta e filtros temporários (`--sem` / `--cota`)
- `core/recommend.js`, `core/evidence.js`, `core/tools-list.js` — motor puro reaproveitado do Orquestrador
- `core/store.mjs` — persistência local em JSON
- `data/evidence.json` — base real de benchmarks (11 fontes, 91 benchmarks, 412 medições)
- `data/default-models.json` — seus 6 modelos do Antigravity com cotas padrão
- `plugin.json`, `hooks.json`, `hooks/pre-invocation.mjs`, `mcp_config.json`, `mcp/server.mjs`, `rules/AGENTS.md`, `skills/maestro/SKILL.md` — pacote completo do plugin local
- `tests/maestro.test.mjs` — testes automatizados
