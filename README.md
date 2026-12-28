# Maestro

Protótipo de plugin **gratuito e local** para o **Google Antigravity** que analisa seus pedidos usando a base real de benchmarks (`data/evidence.json`) do projeto original [Orquestrador](https://github.com/davissribeiro/orquestrador) e recomenda qual modelo escolher no menu — **sem API paga e sem gastos extras**.

> O repositório antigo `orquestrador` continua intacto para uso em chats individuais (como o Copilot institucional).

---

## O que o Maestro faz

- **Conselho sob demanda (liga e desliga por conversa ou global):**
  - Para ligar: escreva algo como *"a partir de agora todo pedido meu deve passar pelo conselho do Maestro"* (ou *"ativar o Maestro em todas as conversas"*).
  - Para desligar: *"a partir de agora não quero mais conselho do Maestro"* (ou *"desativar o Maestro"*).
- **Consulta pontual:** mesmo desligado, você pode perguntar *"Maestro, qual modelo uso para revisar esse texto?"* ou *"qual modelo é melhor para arquitetar esse sistema?"*.
- **Modo pausa (opcional, para economizar cota):** diga *"ativar modo pausa do Maestro"*. Quando o modelo recomendado for diferente do atual, o Maestro para antes de a IA rodar para você trocar no menu. Para voltar a só avisar, diga *"desativar modo pausa do Maestro"*.
- **Base real de benchmarks:** reaproveita o motor `core/recommend.js` e as 412 medições reais de `data/evidence.json` (11 fontes, 91 benchmarks, 58 variantes).
- **Cotas e experiências:** você pode dizer *"marca a cota do Neon como escassa"*, *"meu Opus acabou"* ou *"registra que o Helium entregou bem essa tarefa"* — e o Maestro salva isso no seu computador para usar nas próximas recomendações.

## Modelos pré-configurados

- **Gemini 4 Neon** (`medium`)
- **Gemini 4 Carbon** (`medium`)
- **Gemini Helium** (`high`)
- **Gemini 4 Hydrogen** (`medium`)
- **Claude Opus 5.5** (`medium`)
- **Claude Sonnet 5.5** (`medium`)

*(Nota honesta da base atual: `Claude Opus 5.5` e `Claude Sonnet 5.5` têm medições gerais e no Claude Code, mas ainda não têm medição específica dentro do Antigravity. O Maestro avisa isso em vez de inventar nota.)*

## Limitações conhecidas

- O plugin **não troca o seletor de modelos da conversa por você** — ele recomenda (e, no modo pausa, interrompe antes de gastar cota) para você trocar no menu.
- A detecção automática de *tipo de tarefa* e *dificuldade* no aviso antes da resposta usa regras locais gratuitas (palavras-chave), sem chamar IA. Em pedidos muito vagos, ela pode sugerir uma dificuldade aproximada.
- Quando você está usando o **Orchestrator** nativo do Antigravity, o Maestro avisa que o Orchestrator já combina um planejador forte com um executor rápido (normalmente o Gemini Helium).

## Como instalar no seu computador (grátis)

Requisito: ter o **Node.js 20+** instalado (não precisa rodar `npm install` — zero dependências externas!).

1. Baixe ou clone este repositório na pasta global de plugins do Antigravity:
   - Linux/macOS: `~/.gemini/config/plugins/maestro`
   - Windows: `%USERPROFILE%\.gemini\config\plugins\maestro`
   - *(Ou dentro de um único projeto, em `<seu-projeto>/.agents/plugins/maestro`.)*
2. Reinicie o Antigravity (ou ative em **Plugins > Instalados**).
3. Teste em uma conversa:
   - *"A partir de agora todo pedido meu deve passar pelo conselho do Maestro"*
   - *"Preciso arquitetar o banco de dados e a segurança desse aplicativo"*
   - *"Qual o status do Maestro?"*

## Onde ficam seus dados

Os seus ajustes de cota, experiências e estado ligado/desligado ficam apenas no seu computador, em JSON:
- Na pasta `PLUGIN_DATA` gerenciada pelo Antigravity (ou em `~/.maestro-antigravity` se rodar fora dele).

## Uso econômico na nuvem (Agentes Remotos) ou terminal

Em conversas na nuvem (onde o plugin local não carrega), basta anexar este repositório ao projeto e chamar o comando enxuto `cli.mjs`. Ele devolve em 5 a 7 linhas todas as informações que sustentam a decisão (modelo, esforço medido, tipo/dificuldade, motivo, alternativas, placares e avisos), gastando o mínimo de tokens:

```bash
node cli.mjs "arquitetar o banco de dados e a segurança" --atual gemini-helium-high
node cli.mjs "revisar textos da documentação" --dificuldade simple --sugerido "Gemini Helium"
```

Opções disponíveis: `--atual`, `--dificuldade` (`simple|medium|complex`), `--categoria`, `--onde` (`repo|chat|web|files`), `--sugerido`, `--md` e `--json`.

## Testes

```bash
npm test
```

*(Ou diretamente `node --test tests/maestro.test.mjs`.)*

## Estrutura do projeto

- `cli.mjs` — consulta direta ultra-econômica (ideal para sessões na nuvem/terminal)
- `plugin.json` — identificação do plugin no Antigravity
- `hooks.json` + `hooks/pre-invocation.mjs` — roda antes da resposta no modo local (sem gastar cota)
- `mcp_config.json` + `mcp/server.mjs` — ferramentas que a IA pode chamar para recomendar, ligar/desligar, atualizar cotas e registrar experiências
- `rules/AGENTS.md` + `skills/maestro/SKILL.md` — instruções para a IA do Antigravity
- `core/` — motor de recomendação reaproveitado do Orquestrador (`recommend.js`, `evidence.js`, `tools-list.js`) + `advisor.mjs` e `store.mjs`
- `data/` — `evidence.json` (benchmarks reais) e `default-models.json` (seus 6 modelos do Antigravity)
- `tests/maestro.test.mjs` — testes automatizados do CLI, do hook, do servidor MCP e da lógica
