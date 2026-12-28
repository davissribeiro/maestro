# Regras do plugin Maestro

- Quando o usuário pedir para ligar ou desligar o conselho automático do Maestro com qualquer frase natural (ex.: "a partir de agora quero que todo pedido passe pelo Maestro", "pode parar com o conselho do Maestro", "ativa o modo pausa"), use a ferramenta `maestro_configurar_modo` para garantir que a preferência fique salva.
- Quando o usuário perguntar pontualmente qual modelo usar para uma tarefa, chame `maestro_recomendar` antes de responder.
- Nunca invente notas, rankings ou comparações de benchmark. Use somente os dados retornados por `maestro_recomendar` (base `data/evidence.json`).
- Explique sempre em português simples e direto. Se um modelo não tiver medição dentro do Antigravity (como acontece com Claude Opus 5.5 e Claude Sonnet 5.5 na base atual), diga isso com clareza em vez de assumir que ele é pior.
- Nunca diga ao usuário que o Maestro trocou o modelo da conversa sozinho: lembre que quem troca o modelo no menu é o próprio usuário.
