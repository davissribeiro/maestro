// Camada do Maestro sobre o motor real de benchmarks (core/recommend.js + data/evidence.json).
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {recommend, STATUS_LABEL, COMPLEXITY, CATEGORY_NAMES, SURFACES} from './recommend.js';
import {variantKey} from './evidence.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EVIDENCE_PATH = path.join(ROOT, 'data', 'evidence.json');

let evidenceCache = null;

export function loadEvidence() {
  if (!evidenceCache) {
    evidenceCache = JSON.parse(fs.readFileSync(EVIDENCE_PATH, 'utf8'));
  }
  return evidenceCache;
}

const fold = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Detecta comandos simples de ligar/desligar ou consulta pontual no texto do usuário (sem gastar cota de IA).
export function detectIntent(rawText) {
  const t = fold(rawText).replace(/\s+/g, ' ').trim();
  if (!t) return {kind: 'none'};

  const hasMaestro = /\bmaestro\b/.test(t);
  if (!hasMaestro) return {kind: 'none'};

  // Desligar modo automático
  if (
    /\b(nao quero mais|parar de usar|para de usar|desativ\w*|deslig\w*|sem (o )?conselho|chega de|remover|tirar)\b/.test(t) &&
    !/\bmodo pausa\b/.test(t)
  ) {
    return {kind: 'disable', scope: /\b(todas as conversas|sempre|global)\b/.test(t) ? 'global' : 'conversation'};
  }

  // Modo pausa (interromper antes da IA responder quando divergir do recomendado)
  if (/\bmodo pausa\b/.test(t) || /\bpausar antes\b/.test(t)) {
    if (/\b(desativ\w*|deslig\w*|parar|nao quero|so avisar|apenas avisar)\b/.test(t)) {
      return {kind: 'pause_off', scope: /\b(todas as conversas|global)\b/.test(t) ? 'global' : 'conversation'};
    }
    return {kind: 'pause_on', scope: /\b(todas as conversas|global)\b/.test(t) ? 'global' : 'conversation'};
  }

  // Ligar modo automático
  if (
    /\b(a partir de agora|todo pedido|todos os pedidos|toda mensagem|sempre pass\w*|sempre consult\w*|ativ\w*|lig\w*|habilit\w*|quero (o )?conselho)\b/.test(t) &&
    /\b(maestro|conselho)\b/.test(t)
  ) {
    return {kind: 'enable', scope: /\b(todas as conversas|global)\b/.test(t) ? 'global' : 'conversation'};
  }

  // Consulta pontual explícita
  if (/\b(qual (ia|modelo)|recomenda\w*|sugere\w*|avalia\w*|consult\w*|escolh\w*|devo usar)\b/.test(t)) {
    return {kind: 'ask'};
  }

  return {kind: 'none'};
}

// Compara o nome informado pelo hook (modelName) com o nome de variante do catálogo.
const MODEL_ALIASES = [
  ['gemini4neon', /neon/],
  ['gemini4carbon', /carbon/],
  ['geminihelium', /helium/],
  ['gemini4hydrogen', /hydrogen/],
  ['claudeopus5.5', /opus[\s_-]*5[._-]*5|\bopus\b/],
  ['claudesonnet5.5', /sonnet[\s_-]*5[._-]*5|\bsonnet\b/],
];

export function matchCurrentModel(modelName, variantName) {
  const raw = fold(modelName).trim();
  if (!raw || raw === 'auto' || raw === 'default') return {known: false, same: null, label: modelName || 'não informado'};
  if (/orchestrator/.test(raw)) return {known: true, same: null, orchestrator: true, label: modelName};

  const targetKey = variantKey(variantName);
  const entry = MODEL_ALIASES.find(([k]) => k === targetKey);
  if (entry) {
    return {known: true, same: entry[1].test(raw), label: modelName};
  }
  return {known: true, same: variantKey(raw).includes(targetKey), label: modelName};
}

export const REASONING_LIMIT_NOTE =
  'Nível de raciocínio (Low/Medium/High): não há dados de benchmark suficientes para recomendar um nível específico; os placares abaixo mostram o esforço que cada fonte mediu.';

export function applyModelOverrides(models, {exclude = [], quotas = []} = {}) {
  const list = (models || []).map(m => ({...m}));
  const matches = (m, query) => {
    const q = fold(query).trim();
    if (!q) return false;
    return fold(m.id) === q || fold(m.name) === q || fold(m.accessLabel) === q || fold(m.name).includes(q);
  };

  for (const item of exclude || []) {
    for (const part of String(item ?? '').split(/[,;]+/).map(s => s.trim()).filter(Boolean)) {
      for (const m of list) {
        if (matches(m, part)) m.availability = 'Cota esgotada';
      }
    }
  }

  const normQuota = q => {
    const k = fold(q).trim();
    if (k.startsWith('folgad')) return 'Folgada';
    if (k.startsWith('escass')) return 'Escassa';
    if (k.startsWith('norm')) return 'Normal';
    return '';
  };

  for (const item of quotas || []) {
    for (const part of String(item ?? '').split(/[,;]+/).map(s => s.trim()).filter(Boolean)) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      const target = part.slice(0, idx).trim();
      const quota = normQuota(part.slice(idx + 1));
      if (!quota) continue;
      for (const m of list) {
        if (matches(m, target)) m.quota = quota;
      }
    }
  }

  return list;
}

export function formatCellCompact(c) {
  const ver = c.version && !/^n[ãa]o\b/i.test(c.version) && !c.name.includes(c.version) ? ' ' + c.version : '';
  const top = c.ranked
    .slice(0, 3)
    .map(r => `${r.variant} ${r.score}${r.effort && !r.effort.startsWith('não') ? ` (${r.effort})` : ''}`)
    .join(', ');
  return `${c.name}${ver}: ${top}`;
}

export function advise({
  text,
  models,
  experiences = [],
  category = '',
  complexity = '',
  surface = 'repo',
  currentModel = '',
  plannerAi = '',
  exclude = [],
  quotas = [],
}) {
  const ev = loadEvidence();
  const effectiveModels = exclude.length || quotas.length ? applyModelOverrides(models, {exclude, quotas}) : models;
  const safeText = String(text ?? '').trim();
  const validCategory = CATEGORY_NAMES.includes(category) ? category : '';
  const validComplexity = COMPLEXITY[complexity] ? complexity : '';
  const validSurface = SURFACES[surface] ? surface : 'repo';

  const step = {
    title: safeText.slice(0, 120),
    description: safeText,
    taskCategory: validCategory,
    complexity: validComplexity,
    surface: validSurface,
    plannerAi: String(plannerAi ?? '').trim(),
  };

  const rec = recommend({step, project: null, models: effectiveModels, ev, experiences});
  const leaderName = rec.leader?.variant || '';
  const current = leaderName ? matchCurrentModel(currentModel, leaderName) : {known: false, same: null, label: currentModel};

  const cellLines = (rec.cells || []).slice(0, 4).map(c => {
    const top = c.ranked.slice(0, 3).map(r => `${r.variant} (${r.score}${r.effort && !r.effort.startsWith('não') ? ', ' + r.effort : ''})`).join(' · ');
    const ver = c.version && !/^n[ãa]o\b/i.test(c.version) && !c.name.includes(c.version) ? ' ' + c.version : '';
    return `- **${c.name}**${ver}: ${top}`;
  });

  const extraWarnings = [];
  if (rec.unmeasured?.length) {
    extraWarnings.push(`Sem medição comparável aqui (não significa que seja ruim): ${rec.unmeasured.join(', ')}.`);
  }
  const notInAntigravity = (rec.skipped || []).filter(s => s.needsTool);
  if (notInAntigravity.length) {
    extraWarnings.push('Alguns placares de código não mediram todos os modelos dentro do Antigravity.');
  }

  const reasonText = rec.decidedWhy
    ? rec.decidedWhy
    : rec.fit?.reason
      ? `${rec.fit.reason}${rec.strongest && !rec.fit.sameAsStrongest ? ` (mais forte: ${rec.strongest.variant})` : ''}`
      : rec.headline;

  const lines = [];
  if (leaderName) {
    const modelTag = `**${leaderName}**`;
    if (current.orchestrator) {
      lines.push(`**Maestro recomenda:** ${modelTag} — você está usando o **Orchestrator** (${current.label}), que já combina planejador + executor.`);
    } else if (current.same === true) {
      lines.push(`**Maestro:** você já está com ${modelTag}.`);
    } else if (current.same === false) {
      lines.push(`**Maestro recomenda:** ${modelTag} *(atual: ${current.label})*`);
    } else {
      lines.push(`**Maestro recomenda:** ${modelTag}`);
    }
  } else {
    lines.push(`**Maestro:** ${rec.headline}`);
  }

  lines.push(
    `- Tipo lido: ${rec.categories.map(c => c.name).join(' / ')} · Dificuldade: **${COMPLEXITY[rec.complexity.level]}** · ${STATUS_LABEL[rec.status] || rec.status}`
  );
  if (reasonText) {
    lines.push(`- Motivo: ${reasonText}`);
  }
  if (rec.plannerOpinion) {
    lines.push(`- Opinião sugerida (${rec.plannerOpinion.text}): ${rec.plannerOpinion.verdict}`);
  }
  if (rec.alternatives?.length) {
    lines.push(`- Alternativas: ${rec.alternatives.slice(0, 3).map(a => a.variant).join(', ')}`);
  }
  if (cellLines.length) {
    lines.push('', '**Placares comparados:**', ...cellLines);
  }
  if (extraWarnings.length) {
    lines.push('', ...extraWarnings.map(w => `> ${w}`));
  }

  // Formato ultra-enxuto para economizar tokens em sessões remotas (mantendo todos os dados que baseiam a decisão).
  const compact = [];
  const headRight = current.orchestrator
    ? ` [atual: Orchestrator (${current.label})]`
    : current.same === true
      ? ' [já selecionado]'
      : current.same === false
        ? ` [atual: ${current.label}]`
        : '';
  compact.push(leaderName ? `RECOMENDADO: ${leaderName}${headRight}` : `RECOMENDADO: nenhum (${rec.headline})`);
  compact.push(
    `CLASSE: ${rec.categories.map(c => c.name).join(' / ')} | ${COMPLEXITY[rec.complexity.level]} | ${STATUS_LABEL[rec.status] || rec.status}`
  );
  if (reasonText) compact.push(`MOTIVO: ${reasonText}`);
  if (rec.plannerOpinion) compact.push(`SUGERIDO (${rec.plannerOpinion.text}): ${rec.plannerOpinion.verdict}`);
  if (rec.alternatives?.length) compact.push(`ALTERNATIVAS: ${rec.alternatives.slice(0, 3).map(a => a.variant).join(', ')}`);
  if (rec.cells?.length) compact.push(`PLACARES: ${rec.cells.slice(0, 4).map(formatCellCompact).join(' | ')}`);
  if (extraWarnings.length) compact.push(`AVISOS: ${extraWarnings.join(' ')}`);

  return {
    recommendedModel: leaderName,
    status: rec.status,
    statusLabel: STATUS_LABEL[rec.status] || rec.status,
    categories: rec.categories,
    complexity: rec.complexity,
    headline: rec.headline,
    reason: reasonText,
    current,
    plannerOpinion: rec.plannerOpinion || null,
    cellsCount: (rec.cells || []).length,
    cells: (rec.cells || []).map(c => ({
      name: c.name,
      version: c.version,
      source: c.source,
      ranked: c.ranked.map(r => ({variant: r.variant, score: r.score, effort: r.effort})),
    })),
    strongest: rec.strongest?.variant || (rec.status !== 'divergente' ? leaderName : ''),
    alternatives: (rec.alternatives || []).map(a => a.variant),
    unmeasured: rec.unmeasured || [],
    notes: [...(rec.notes || []), ...extraWarnings],
    summaryMarkdown: lines.join('\n'),
    compactText: compact.join('\n'),
  };
}
