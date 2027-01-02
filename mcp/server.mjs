// Servidor MCP stdio do Maestro em Node.js puro (zero dependências externas).
// Expõe ferramentas para avaliar planos completos, consultar próxima etapa, recomendar
// modelos pontualmente, ligar/desligar o conselho, ajustar cotas e registrar experiências.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import {advise} from '../core/advisor.mjs';
import {ensureProjectRule, evaluatePlan, nextStepFromPlan} from '../core/plan.mjs';
import {
  getConversationMode,
  getDataDir,
  loadProfile,
  loadState,
  saveProfile,
  setMode,
} from '../core/store.mjs';
import {CATEGORY_NAMES, COMPLEXITY, QUOTAS, SURFACES} from '../core/recommend.js';

const SERVER_INFO = {name: 'maestro', version: '0.2.0'};
const SUPPORTED_PROTOCOL = '2024-11-05';

const TOOLS = [
  {
    name: 'maestro_avaliar_plano',
    description:
      'Avalia todas as etapas de um plano de projeto em uma única chamada usando os benchmarks reais do Maestro. Confere as sugestões da IA planejadora, alerta se alguma cota escassa aparecer demais e opcionalmente salva PLANO_MAESTRO.md.',
    inputSchema: {
      type: 'object',
      properties: {
        plano: {
          type: 'string',
          description:
            'Texto do plano em Markdown (## Etapa 1: Título com Objetivo, Depende de, Tipo de trabalho, Dificuldade, Onde roda, IA sugerida) ou JSON.',
        },
        salvarEm: {
          type: 'string',
          description: 'Caminho opcional para salvar o PLANO_MAESTRO.md pronto (ex.: /caminho/do/projeto/PLANO_MAESTRO.md).',
        },
        sem: {
          type: 'array',
          items: {type: 'string'},
          description: 'Modelos para desconsiderar apenas nesta avaliação (ex.: ["Carbon"]).',
        },
        cotas: {
          type: 'array',
          items: {type: 'string'},
          description: 'Sobrescritas temporárias de cota (ex.: ["Neon=Escassa", "Helium=Folgada"]).',
        },
        perfil: {
          type: 'string',
          description: 'Perfis de entrega separados por vírgula para gerar premissas iniciais enxutas: android, web, dados, cli (ex.: "android,web,dados").',
        },
        incluirRegraProjeto: {
          type: 'boolean',
          description: 'Se true, inclui também o bloco curto pronto para colar no AGENTS.md do projeto.',
        },
      },
      required: ['plano'],
    },
  },
  {
    name: 'maestro_proxima_etapa',
    description:
      'Lê um PLANO_MAESTRO.md (texto ou caminho de arquivo) e devolve o rodapé curto de 2-3 linhas com o progresso atual, a próxima etapa desbloqueada e o modelo sugerido.',
    inputSchema: {
      type: 'object',
      properties: {
        caminho: {type: 'string', description: 'Caminho do arquivo PLANO_MAESTRO.md.'},
        plano: {type: 'string', description: 'Conteúdo do PLANO_MAESTRO.md (se não passar caminho).'},
      },
    },
  },
  {
    name: 'maestro_recomendar',
    description:
      'Consulta pontual: analisa um pedido ou tarefa usando os benchmarks reais (evidence.json) e recomenda o melhor modelo entre os acessos configurados.',
    inputSchema: {
      type: 'object',
      properties: {
        pedido: {type: 'string', description: 'Descrição da tarefa ou pedido do usuário.'},
        categoria: {
          type: 'string',
          description: `Categoria opcional. Valores aceitos: ${CATEGORY_NAMES.join('; ')}`,
        },
        dificuldade: {
          type: 'string',
          enum: Object.keys(COMPLEXITY),
          description: 'Dificuldade opcional: simple, medium ou complex.',
        },
        ondeRoda: {
          type: 'string',
          enum: Object.keys(SURFACES),
          description: 'Superfície opcional: repo (padrão no Antigravity), chat, web ou files.',
        },
        modeloAtual: {
          type: 'string',
          description: 'Nome do modelo selecionado atualmente (opcional, para comparar).',
        },
        sugerido: {
          type: 'string',
          description: 'Modelo sugerido pela IA planejadora para conferir com os placares (opcional).',
        },
        sem: {
          type: 'array',
          items: {type: 'string'},
          description: 'Modelos para desconsiderar só nesta consulta (ex.: ["Carbon"]).',
        },
        cotas: {
          type: 'array',
          items: {type: 'string'},
          description: 'Ajustes temporários de cota só nesta consulta (ex.: ["Neon=Escassa"]).',
        },
      },
      required: ['pedido'],
    },
  },
  {
    name: 'maestro_status',
    description:
      'Mostra se o conselho automático do Maestro está ligado ou desligado, se o modo pausa está ativo e lista os modelos configurados com disponibilidade, cota e raciocínio.',
    inputSchema: {
      type: 'object',
      properties: {
        conversationId: {type: 'string', description: 'ID opcional da conversa.'},
      },
    },
  },
  {
    name: 'maestro_configurar_modo',
    description:
      'Liga ou desliga o conselho automático do Maestro (por conversa ou global) e opcionalmente ativa/desativa o modo pausa (parar antes de responder quando o modelo divergir).',
    inputSchema: {
      type: 'object',
      properties: {
        ativo: {type: 'boolean', description: 'true para ligar o conselho automático; false para desligar.'},
        modoPausa: {
          type: 'boolean',
          description: 'true para pausar antes da IA responder quando divergir; false para só avisar.',
        },
        escopo: {
          type: 'string',
          enum: ['conversation', 'global'],
          description: 'conversation (padrão) ou global (todas as conversas).',
        },
        conversationId: {type: 'string', description: 'ID opcional da conversa.'},
      },
    },
  },
  {
    name: 'maestro_atualizar_acesso',
    description:
      'Atualiza disponibilidade, cota ou nível de raciocínio de um modelo cadastrado do usuário (ex.: marcar Cota esgotada, Cota baixa, Escassa ou Folgada).',
    inputSchema: {
      type: 'object',
      properties: {
        modelo: {type: 'string', description: 'ID ou nome do modelo (ex.: ag-neon, Gemini 4 Neon, Gemini Helium).'},
        disponibilidade: {
          type: 'string',
          enum: ['Disponível', 'Cota baixa', 'Desconhecida', 'Cota esgotada', 'Sem acesso'],
        },
        cota: {type: 'string', enum: QUOTAS},
        raciocinio: {
          type: 'string',
          description: 'Nível de raciocínio (ex.: low, medium, high, xhigh).',
        },
      },
      required: ['modelo'],
    },
  },
  {
    name: 'maestro_registrar_experiencia',
    description:
      'Registra se um modelo entregou bem uma tarefa (Sim, Parcial ou Não). Entregas com "Sim" ajudam a desempatar recomendações futuras.',
    inputSchema: {
      type: 'object',
      properties: {
        modelo: {type: 'string', description: 'Nome exato do modelo usado (ex.: Gemini Helium).'},
        tarefa: {type: 'string', description: 'Resumo curto da tarefa realizada.'},
        entregou: {type: 'string', enum: ['Sim', 'Parcial', 'Não']},
        observacao: {type: 'string', description: 'Observação opcional.'},
      },
      required: ['modelo', 'tarefa', 'entregou'],
    },
  },
];

const fold = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function textResult(text, isError = false) {
  return {content: [{type: 'text', text}], isError};
}

function handleToolCall(name, args = {}) {
  if (name === 'maestro_avaliar_plano') {
    const profile = loadProfile();
    const res = evaluatePlan({
      rawPlan: args.plano || '',
      models: profile.models,
      experiences: profile.experiences,
      exclude: Array.isArray(args.sem) ? args.sem : [],
      quotas: Array.isArray(args.cotas) ? args.cotas : [],
      profiles: args.perfil ? [args.perfil] : [],
      planFile: args.salvarEm ? path.basename(args.salvarEm) : 'PLANO_MAESTRO.md',
    });
    if (res.error) return textResult(`Erro ao avaliar plano: ${res.error}`, true);
    if (args.salvarEm) {
      fs.mkdirSync(path.dirname(path.resolve(args.salvarEm)), {recursive: true});
      fs.writeFileSync(args.salvarEm, res.planMarkdown, 'utf8');
    }
    const ruleResult = args.salvarEm && args.aplicarRegraProjeto !== false ? ensureProjectRule(args.salvarEm, res.profiles) : null;
    const parts = [res.compactText];
    if (args.salvarEm) parts.push(`SALVO EM: ${args.salvarEm}`);
    if (ruleResult) parts.push(`REGRA AGENTS.md: ${ruleResult.path} (${ruleResult.status})`);
    if (args.incluirRegraProjeto) parts.push('', '--- REGRA PARA AGENTS.md ---', res.projectRule);
    return textResult(parts.join('\n'));
  }

  if (name === 'maestro_proxima_etapa') {
    let raw = String(args.plano || '');
    if (!raw && args.caminho) {
      try {
        raw = fs.readFileSync(args.caminho, 'utf8');
      } catch (err) {
        return textResult(`Não foi possível ler "${args.caminho}": ${err.message}`, true);
      }
    }
    const res = nextStepFromPlan(raw);
    if (res.error) return textResult(`Erro ao ler plano: ${res.error}`, true);
    return textResult(res.footerMarkdown);
  }

  if (name === 'maestro_recomendar') {
    const profile = loadProfile();
    const res = advise({
      text: args.pedido || '',
      models: profile.models,
      experiences: profile.experiences,
      category: args.categoria || '',
      complexity: args.dificuldade || '',
      surface: args.ondeRoda || 'repo',
      currentModel: args.modeloAtual || '',
      plannerAi: args.sugerido || '',
      exclude: Array.isArray(args.sem) ? args.sem : [],
      quotas: Array.isArray(args.cotas) ? args.cotas : [],
    });
    return textResult(res.compactText);
  }

  if (name === 'maestro_status') {
    const state = loadState();
    const mode = getConversationMode(state, args.conversationId || '');
    const profile = loadProfile();
    const rows = profile.models.map(
      m => `- **${m.name}** (\`${m.id}\`): ${m.availability} · cota: ${m.quota || 'não informada'} · raciocínio: ${m.reasoning || 'não informado'}`
    );
    const md = [
      `**Status do Maestro**`,
      `- Conselho automático: **${mode.enabled ? 'ligado' : 'desligado'}** (${mode.scope === 'global' ? 'global' : 'nesta conversa'})`,
      `- Modo pausa: **${mode.pauseOnMismatch ? 'ativo' : 'inativo'}**`,
      `- Pasta de dados: \`${getDataDir()}\``,
      `- Experiências registradas: ${profile.experiences.length}`,
      '',
      '**Modelos configurados:**',
      ...rows,
    ].join('\n');
    return textResult(md);
  }

  if (name === 'maestro_configurar_modo') {
    const mode = setMode({
      conversationId: args.conversationId || '',
      enabled: typeof args.ativo === 'boolean' ? args.ativo : undefined,
      pauseOnMismatch: typeof args.modoPausa === 'boolean' ? args.modoPausa : undefined,
      scope: args.escopo || (args.conversationId ? 'conversation' : 'global'),
    });
    return textResult(
      `Modo atualizado (${mode.scope === 'global' ? 'todas as conversas' : 'nesta conversa'}): conselho automático **${mode.enabled ? 'ligado' : 'desligado'}**, modo pausa **${mode.pauseOnMismatch ? 'ativo' : 'inativo'}**.`
    );
  }

  if (name === 'maestro_atualizar_acesso') {
    const profile = loadProfile();
    const q = fold(args.modelo);
    const model = profile.models.find(
      m => fold(m.id) === q || fold(m.name) === q || fold(m.accessLabel) === q || fold(m.name).includes(q)
    );
    if (!model) {
      return textResult(`Modelo não encontrado: "${args.modelo}". Use maestro_status para ver os nomes disponíveis.`, true);
    }
    if (args.disponibilidade) model.availability = args.disponibilidade;
    if (args.cota) model.quota = args.cota;
    if (typeof args.raciocinio === 'string') model.reasoning = args.raciocinio;
    saveProfile(profile);
    return textResult(
      `Acesso atualizado: **${model.name}** — ${model.availability}, cota: ${model.quota || 'não informada'}, raciocínio: ${model.reasoning || 'não informado'}.`
    );
  }

  if (name === 'maestro_registrar_experiencia') {
    const profile = loadProfile();
    const entry = {
      id: `exp-${Date.now()}`,
      at: new Date().toISOString(),
      model: String(args.modelo || '').trim(),
      task: String(args.tarefa || '').trim(),
      delivery: args.entregou,
      notes: String(args.observacao || '').trim(),
    };
    profile.experiences.push(entry);
    saveProfile(profile);
    return textResult(`Experiência registrada: **${entry.model}** — entregou: **${entry.delivery}** (${entry.task}).`);
  }

  return textResult(`Ferramenta desconhecida: ${name}`, true);
}

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

function handleMessage(msg) {
  const {id, method, params} = msg;
  if (id === undefined || id === null) return;

  try {
    if (method === 'initialize') {
      const clientVersion = params?.protocolVersion || SUPPORTED_PROTOCOL;
      return send({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: clientVersion,
          capabilities: {tools: {}},
          serverInfo: SERVER_INFO,
        },
      });
    }

    if (method === 'ping') {
      return send({jsonrpc: '2.0', id, result: {}});
    }

    if (method === 'tools/list') {
      return send({jsonrpc: '2.0', id, result: {tools: TOOLS}});
    }

    if (method === 'tools/call') {
      const result = handleToolCall(params?.name, params?.arguments);
      return send({jsonrpc: '2.0', id, result});
    }

    return send({
      jsonrpc: '2.0',
      id,
      error: {code: -32601, message: `Método não suportado: ${method}`},
    });
  } catch (err) {
    return send({
      jsonrpc: '2.0',
      id,
      error: {code: -32603, message: String(err?.message || err)},
    });
  }
}

const rl = readline.createInterface({input: process.stdin, crlfDelay: Infinity});
rl.on('line', line => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    handleMessage(JSON.parse(trimmed));
  } catch (err) {
    process.stderr.write(`[maestro-mcp] JSON inválido: ${err?.message || err}\n`);
  }
});
