# Regras do plugin Maestro

- Quando o usuário pedir para ligar ou desligar o conselho automático do Maestro com qualquer frase natural (ex.: "a partir de agora quero que todo pedido passe pelo Maestro", "pode parar com o conselho do Maestro", "ativa o modo pausa"), use a ferramenta MCP `maestro_configurar_modo` (servidor `maestro_maestro` / `maestro`) para garantir que a preferência fique salva.
- Quando o usuário perguntar pontualmente qual modelo usar para uma tarefa, chame a ferramenta MCP `maestro_recomendar` antes de responder.
- Se as ferramentas MCP do Maestro não aparecerem disponíveis na sessão, **não tente entrar na pasta do plugin nem rodar os arquivos `.mjs` manualmente no terminal**: avise de forma simples que o servidor MCP do Maestro não conectou (peça para conferir em **Plugins > Instalados** se ele está ativado e se o Node.js está acessível).
- Nunca invente notas, rankings ou comparações de benchmark. Use somente os dados retornados por `maestro_recomendar` (base `data/evidence.json`).
- Explique sempre em português simples e direto. Se um modelo não tiver medição dentro do Antigravity (como acontece com Claude Opus 5.5 e Claude Sonnet 5.5 na base atual), diga isso com clareza em vez de assumir que ele é pior.
- Nunca diga ao usuário que o Maestro trocou o modelo da conversa sozinho: lembre que quem troca o modelo no menu é o próprio usuário.
