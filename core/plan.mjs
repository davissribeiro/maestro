// Avaliação de plano completo do projeto (v1 do fluxo de Etapa 1 do Maestro).
// Lê etapas em Markdown ou JSON, valida dependências/ciclos, roda recommendPlan + scarceUse
// com os benchmarks reais e gera:
// - saída enxuta para economizar tokens (compactText)
// - arquivo pronto PLANO_MAESTRO.md com checkboxes e tabela de modelos
// - resumo de acompanhamento (próxima etapa desbloqueada + modelo sugerido)
// - regra curta para colar no AGENTS.md do projeto (funciona no PC e na nuvem)
import fs from 'node:fs';
import path from 'node:path';
import {
  CATEGORY_NAMES,
  COMPLEXITY,
  STATUS_LABEL,
  SURFACES,
  recommendPlan,
  scarceUse,
  surfaceFromText,
} from './recommend.js';
import {
  REASONING_LIMIT_NOTE,
  applyModelOverrides,
  formatCellCompact,
  loadEvidence,
} from './advisor.mjs';

const norm = s =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

const categoryFrom = t => {
  const k = norm(t).replace(/[.;]+$/, '');
  if (!k) return '';
  return (
    CATEGORY_NAMES.find(n => norm(n) === k) ||
    CATEGORY_NAMES.find(n => norm(n).startsWith(k) || k.startsWith(norm(n))) ||
    ''
  );
};

const complexityFrom = t => {
  const k = norm(t);
  return (
    Object.entries(COMPLEXITY).find(([, v]) => k.startsWith(norm(v)))?.[0] ||
    (/compl|dific/.test(k) ? 'complex' : /simpl|leve|facil/.test(k) ? 'simple' : /interm|medi/.test(k) ? 'medium' : '')
  );
};

const stateFrom = t => {
  const k = norm(t);
  if (/^(concluid|feita|pronta|done|\[x\])/.test(k)) return 'Concluída';
  if (/^(em andamento|andamento|fazendo|in[_ ]progress)/.test(k)) return 'Em andamento';
  if (/^(bloquead|blocked)/.test(k)) return 'Bloqueada';
  return 'Pendente';
};

export function scheduleSteps(steps) {
  const ids = new Set(steps.map(s => s.id));
  const errors = [];
  for (const s of steps) {
    for (const d of s.deps || []) {
      if (d === s.id) errors.push(`A etapa "${s.title}" não pode depender de si mesma.`);
      else if (!ids.has(d)) errors.push(`A etapa "${s.title}" depende de uma etapa inexistente.`);
    }
  }
  const indeg = new Map(steps.map(s => [s.id, 0]));
  const next = new Map(steps.map(s => [s.id, []]));
  if (!errors.length) {
    for (const s of steps) {
      for (const d of new Set(s.deps || [])) {
        indeg.set(s.id, indeg.get(s.id) + 1);
        next.get(d).push(s.id);
      }
    }
  }
  const phase = new Map();
  const queue = steps.filter(s => !indeg.get(s.id)).map(s => s.id);
  queue.forEach(id => phase.set(id, 1));
  let done = 0;
  while (queue.length && !errors.length) {
    const id = queue.shift();
    done++;
    for (const n of next.get(id)) {
      phase.set(n, Math.max(phase.get(n) || 1, phase.get(id) + 1));
      indeg.set(n, indeg.get(n) - 1);
      if (!indeg.get(n)) queue.push(n);
    }
  }
  if (!errors.length && done < steps.length) errors.push('Há dependência circular entre as etapas.');
  if (errors.length) steps.forEach((s, i) => phase.set(s.id, i + 1));
  const index = new Map(steps.map((s, i) => [s.id, i]));
  const order = [...steps]
    .sort((a, b) => phase.get(a.id) - phase.get(b.id) || index.get(a.id) - index.get(b.id))
    .map(s => s.id);
  const phases = [];
  for (const id of order) (phases[phase.get(id) - 1] ||= []).push(id);
  return {ok: !errors.length, errors, order, phase: Object.fromEntries(phase), phases: phases.filter(Boolean)};
}

export const HUBIA_INTEGRATION_URL =
  'https://raw.githubusercontent.com/davissribeiro/hub-ia/main/INTEGRACAO_HUBIA.md';

export const PROFILE_LABELS = {
  android: 'Android (APK)',
  web: 'Web',
  dados: 'Dados do usuário',
  cli: 'CLI / Plugin / Script',
};

export function normalizeProfiles(input) {
  const tokens = (Array.isArray(input) ? input : [input])
    .flatMap(v => String(v ?? '').split(/[,;+/|]+|\s+e\s+/i))
    .map(v => norm(v))
    .filter(Boolean);
  const found = new Set();
  for (const t of tokens) {
    if (/(android|apk|mobile|app)/.test(t)) found.add('android');
    if (/(web|site|pwa|pages|frontend|front)/.test(t)) found.add('web');
    if (/(dados|data|banco|db|local|storage|sqlite|backup|persist|sync)/.test(t)) found.add('dados');
    if (/(cli|plugin|script|python|estudo|lib|bot)/.test(t)) found.add('cli');
  }
  // Ordem estável para saída determinística.
  return ['android', 'web', 'dados', 'cli'].filter(p => found.has(p));
}

export function projectPremisesLines(profiles = []) {
  const list = normalizeProfiles(profiles);
  const has = p => list.includes(p);
  const lines = [
    '- **Escopo estrito:** altere apenas arquivos deste repositório/projeto. Se algo precisar mudar em outro projeto (ex.: `hub-ia`, outro app), não edite lá — registre a pendência ou entregue um prompt pronto para o usuário colar na conversa daquele projeto.',
    '- **Entrega pronta (merge direto):** quando concluir e validar com testes, já deixe salvo na branch principal (`main`) — faça commit, push e merge sem parar perguntando se pode fazer merge. Só peça confirmação antes de ações destrutivas/irreversíveis (ex.: apagar dados ou remover secrets sem backup).',
    '- **HubIA (se aplicável):** mantenha compatibilidade com o catálogo (`www/apps.json`), ícone `512×512` e resumo curto, **sem** criar APK ou site falso só para preencher botão. Referência técnica: `' + HUBIA_INTEGRATION_URL + '`.',
  ];
  if (has('android')) {
    lines.push(
      '- **Android (desde a 1ª release):** assinatura fixa via GitHub Actions Secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`) — 1 keystore dedicada por app (facilita eventual publicação/venda na Google Play); entregar o `.jks` ao usuário para backup fora da VM (Drive privado ou download) e não apagar da VM antes da confirmação; nunca `assembleDebug` em release nem `.jks`/senha no repo. `.gitignore` com `*.apk`, `*.aab`, `*.jks`, `*.keystore`; `applicationId` fixo; `versionCode` crescente; `versionName` = tag semver limpa (`vX.Y.Z`, sem `-buildN`); `android:exported="true"` com `MAIN/LAUNCHER`; 1 único `.apk` universal assinado por Release pública; conferir `SHA-256` com `keytool -printcert -jarfile`.'
    );
  }
  if (has('web')) {
    lines.push(
      '- **Web (mobile-first):** URL pública `https://`, layout responsivo para celular (~360–412px), caminhos relativos (compatível com subcaminho do GitHub Pages) e contraste legível em tema claro/escuro.'
    );
  }
  if (has('dados')) {
    lines.push(
      '- **Dados do usuário:** prever backup/exportação e importação em JSON e versionamento de schema (`schemaVersion` / migração) desde cedo; avisar antes de qualquer mudança que exija desinstalar app antigo.'
    );
  }
  if (has('cli') && !has('android') && !has('web')) {
    lines.push(
      '- **CLI / Plugin / Script:** sem APK/site forçado; no HubIA usar `githubRepo: ""`, `repoUrl` do repositório e `note` curta de instalação/uso.'
    );
  }
  return lines;
}

function premisesWarnings(profiles, steps) {
  const list = normalizeProfiles(profiles);
  if (!list.length) return [];
  const hay = norm(steps.map(s => `${s.title} ${s.description} ${s.deliverable}`).join(' '));
  const warnings = [];
  if (list.includes('android') && !/(keystore|assinatura|signing|android_keystore)/.test(hay)) {
    warnings.push('Perfil Android sem etapa explícita de assinatura fixa (ANDROID_KEYSTORE_*) antes da 1ª release.');
  }
  if (list.includes('dados') && !/(backup|exporta|importa|schema|migrac)/.test(hay)) {
    warnings.push('Perfil com dados do usuário sem etapa explícita de backup/exportação JSON ou versionamento de schema.');
  }
  if ((list.includes('android') || list.includes('web')) && !/(hubia|hub-ia|apps\.json)/.test(hay)) {
    warnings.push('Nenhuma etapa prevê cadastro/atualização no HubIA (lembre de planejar se o projeto for publicado lá).');
  }
  return warnings;
}

// Lê um plano em Markdown (tanto o formato de entrada da Etapa 1 quanto um PLANO_MAESTRO.md já salvo).
export function parsePlanText(raw) {
  const text = String(raw ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (!text) return {error: 'Plano vazio.'};

  // Aceita também JSON ({projeto?, perfil?, etapas: [...]}) para chamadas estruturadas.
  if (text.startsWith('{') || text.startsWith('[')) {
    try {
      const parsed = JSON.parse(text);
      const list = Array.isArray(parsed) ? parsed : parsed.etapas || parsed.steps || [];
      if (!Array.isArray(list) || !list.length) return {error: 'JSON sem etapas.'};
      const name = String(parsed.projeto || parsed.project || parsed.name || 'Projeto').trim();
      const profiles = Array.isArray(parsed)
        ? []
        : normalizeProfiles(parsed.perfil ?? parsed.perfis ?? parsed.profile ?? parsed.profiles ?? '');
      const rawSteps = list.map((item, idx) => ({
        number: Number(item.numero ?? item.number ?? idx + 1),
        title: String(item.titulo ?? item.title ?? `Etapa ${idx + 1}`).trim(),
        description: String(item.objetivo ?? item.description ?? '').trim(),
        deliverable: String(item.entrega ?? item.deliverable ?? '').trim(),
        depsRaw: Array.isArray(item.dependeDe ?? item.deps)
          ? (item.dependeDe ?? item.deps).map(n => `etapa ${n}`).join(', ')
          : String(item.dependeDe ?? item.deps ?? '').trim(),
        taskCategory: String(item.tipo ?? item.taskCategory ?? '').trim(),
        complexity: String(item.dificuldade ?? item.complexity ?? '').trim(),
        surface: String(item.ondeRoda ?? item.surface ?? 'repo').trim(),
        plannerAi: String(item.iaSugerida ?? item.plannerAi ?? '').trim(),
        state: String(item.situacao ?? item.state ?? 'Pendente').trim(),
        recommendedModel: String(item.modeloRecomendado ?? item.recommendedModel ?? '').trim(),
        alternativesText: String(item.alternativas ?? '').trim(),
        planStep: item.escopo || item.planStep ? 'sim' : '',
      }));
      return normalizeParsedSteps(name, rawSteps, profiles);
    } catch (err) {
      return {error: `JSON inválido: ${err.message}`};
    }
  }

  const lines = text.split('\n');
  let name = 'Projeto';
  let profiles = [];
  const rawSteps = [];
  let cur = null;

  const headingRe = /^#{2,3}\s+(?:\[([ xX])\]\s+)?Etapa\s+(\d+)\s*[:.\u2013\u2014-]\s*(.+?)\s*$/i;
  const fieldRe = /^\s*[-*]\s*(?:\*\*)?([^:\n]{2,45}?)(?:\*\*)?:\s*(.*)$/;

  for (const line of lines) {
    const top = line.match(/^#\s+(?:Plano(?:\s+Maestro)?\s*[:.\u2013\u2014-]\s*)?(.+)$/i);
    if (!cur && top) {
      name = top[1].trim();
      continue;
    }
    const h = line.match(headingRe);
    if (h) {
      const checked = h[1] && h[1].toLowerCase() === 'x';
      cur = {
        number: Number(h[2]),
        title: h[3].replace(/[*_`]/g, '').trim(),
        description: '',
        deliverable: '',
        depsRaw: '',
        taskCategory: '',
        complexity: '',
        surface: '',
        plannerAi: '',
        state: checked ? 'Concluída' : 'Pendente',
        recommendedModel: '',
        alternativesText: '',
        planStep: '',
      };
      rawSteps.push(cur);
      continue;
    }
    if (!cur) {
      const kvTop = line.match(fieldRe);
      if (kvTop) {
        const key = norm(kvTop[1]);
        if (key === 'perfil' || key === 'perfis' || key === 'tipo de entrega' || key === 'entrega do projeto') {
          profiles = normalizeProfiles([...profiles, kvTop[2].trim()]);
        }
      }
      continue;
    }

    // Checkbox solto dentro da etapa: "- [x] Concluída" ou "- [ ] Não iniciada"
    const cb = line.match(/^\s*[-*]\s*\[([ xX])\]\s*(.*)$/);
    if (cb && !fieldRe.test(line)) {
      if (cb[1].toLowerCase() === 'x') cur.state = 'Concluída';
      continue;
    }

    const kv = line.match(fieldRe);
    if (!kv) continue;
    const key = norm(kv[1]);
    const val = kv[2].trim();
    if (key === 'objetivo' || key === 'descricao') cur.description = val;
    else if (key === 'entrega' || key === 'entrega verificavel') cur.deliverable = val;
    else if (key === 'depende de' || key === 'dependencias') cur.depsRaw = val;
    else if (key === 'tipo' || key === 'tipo de trabalho') cur.taskCategory = val;
    else if (key === 'dificuldade' || key === 'complexidade') cur.complexity = val;
    else if (key === 'onde roda' || key === 'superficie') cur.surface = val;
    else if (key === 'ia sugerida' || key === 'palpite da ia' || key === 'modelo sugerido pela ia') cur.plannerAi = val;
    else if (key === 'modelo recomendado' || key === 'modelo maestro' || key === 'recomendado') cur.recommendedModel = val;
    else if (key === 'alternativas') cur.alternativesText = val;
    else if (key === 'situacao' || key === 'status') cur.state = val;
    else if (key === 'gera o plano' || key === 'escopo') cur.planStep = /^(sim|s|yes)/i.test(val) ? 'sim' : '';
  }

  if (!rawSteps.length) {
    return {error: 'Não encontrei etapas. Use títulos no formato "## Etapa 1: Título".'};
  }

  return normalizeParsedSteps(name, rawSteps, profiles);
}

function normalizeParsedSteps(name, rawSteps, profiles = []) {
  const warnings = [];
  const byNumber = new Map();
  rawSteps.forEach((s, i) => {
    const id = `etapa-${s.number}`;
    if (byNumber.has(s.number)) {
      warnings.push(`Há duas etapas com o número ${s.number}; usando a primeira nas dependências.`);
    } else {
      byNumber.set(s.number, {id, index: i});
    }
  });

  const steps = rawSteps.map((s, i) => {
    const id = byNumber.get(s.number)?.index === i ? byNumber.get(s.number).id : `etapa-${s.number}-${i + 1}`;
    const deps = [];
    if (s.depsRaw && !/^(nenhum|nenhuma|nao|não|-|\u2014)$/i.test(s.depsRaw.trim())) {
      for (const n of (s.depsRaw.match(/\d+/g) || []).map(Number)) {
        const target = byNumber.get(n);
        if (!target) warnings.push(`Etapa ${s.number}: depende da etapa ${n}, que não existe.`);
        else if (target.id !== id) deps.push(target.id);
      }
    }
    const surface = surfaceFromText(s.surface) || 'repo';
    return {
      id,
      number: s.number,
      title: s.title,
      description: s.description,
      deliverable: s.deliverable,
      deps: [...new Set(deps)],
      state: stateFrom(s.state),
      taskCategory: categoryFrom(s.taskCategory),
      complexity: complexityFrom(s.complexity),
      surface,
      plannerAi: /^(nenhum|nenhuma|-|\u2014)?$/i.test(s.plannerAi) ? '' : s.plannerAi,
      planStep: s.planStep,
      recommendedModel: s.recommendedModel,
      alternativesText: s.alternativesText,
      modelId: '',
      result: '',
    };
  });

  const sc = scheduleSteps(steps);
  if (!sc.ok) return {error: sc.errors[0], warnings};
  return {name, profiles: normalizeProfiles(profiles), steps, schedule: sc, warnings};
}

export function projectRuleSnippet(planFile = 'PLANO_MAESTRO.md', profiles = []) {
  const list = normalizeProfiles(profiles);
  const profileLine = list.length
    ? `- Perfil: ${list.map(p => PROFILE_LABELS[p] || p).join(', ')}.`
    : null;
  return [
    '## Acompanhamento do Maestro',
    `- O plano deste projeto e as recomendações de modelo estão em \`${planFile}\`.`,
    '- Ao concluir uma etapa do plano, marque a etapa como `[x]` em `' + planFile + '` (e atualize para `Concluída`).',
    '- Sempre que concluir uma etapa (ou quando o usuário perguntar em que ponto estamos), finalize a resposta com este rodapé curto de 2 linhas:',
    '  > **Maestro:** Etapa X concluída (*título*).',
    '  > **Próxima:** Etapa Y (*título*) — **Modelo sugerido:** <modelo de `' + planFile + '`> *(alternativas: ...)*.',
    '- Lembre que quem troca o modelo no menu do Antigravity é o usuário. Não rode o `cli.mjs` de novo em mensagens comuns; consulte novamente apenas se o plano mudar ou se o usuário pedir.',
    '',
    '## Premissas do projeto',
    ...(profileLine ? [profileLine] : []),
    ...projectPremisesLines(list),
  ].join('\n');
}

// Garante que o AGENTS.md na mesma pasta do PLANO_MAESTRO.md tenha o bloco curto de acompanhamento e premissas, sem duplicar nem apagar regras existentes.
export function ensureProjectRule(planFilePath, profiles = []) {
  const absPlan = path.resolve(planFilePath);
  const dir = path.dirname(absPlan);
  const agentsPath = path.join(dir, 'AGENTS.md');
  const snippet = projectRuleSnippet(path.basename(absPlan), profiles);

  fs.mkdirSync(dir, {recursive: true});
  if (fs.existsSync(agentsPath)) {
    const current = fs.readFileSync(agentsPath, 'utf8');
    if (/^##\s+Acompanhamento do Maestro\b/im.test(current)) {
      return {path: agentsPath, status: 'already-present'};
    }
    const sep = current.trimEnd() ? '\n\n' : '';
    fs.writeFileSync(agentsPath, current.trimEnd() + sep + snippet + '\n', 'utf8');
    return {path: agentsPath, status: 'appended'};
  }

  fs.writeFileSync(agentsPath, '# Regras do projeto\n\n' + snippet + '\n', 'utf8');
  return {path: agentsPath, status: 'created'};
}

export function evaluatePlan({
  rawPlan,
  models,
  experiences = [],
  exclude = [],
  quotas = [],
  profiles = [],
  planFile = 'PLANO_MAESTRO.md',
}) {
  const parsed = parsePlanText(rawPlan);
  if (parsed.error) return {error: parsed.error, warnings: parsed.warnings || []};

  const ev = loadEvidence();
  const effectiveModels = exclude.length || quotas.length ? applyModelOverrides(models, {exclude, quotas}) : models;
  const plan = {steps: parsed.steps};
  const rows = recommendPlan({
    plan,
    project: {name: parsed.name},
    models: effectiveModels,
    ev,
    order: parsed.schedule.order,
    experiences,
  });
  const effectiveProfiles = normalizeProfiles([...(parsed.profiles || []), ...(Array.isArray(profiles) ? profiles : [profiles])]);
  const premiseAlerts = premisesWarnings(effectiveProfiles, parsed.steps);
  const scarceWarnings = scarceUse(rows);
  const byId = new Map(parsed.steps.map(s => [s.id, s]));

  const evaluated = rows.map(({step, rec}, idx) => {
    const phase = parsed.schedule.phase[step.id] || idx + 1;
    const recommendedModel = rec.leader?.variant || '';
    const reason = rec.decidedWhy
      ? rec.decidedWhy
      : rec.fit?.reason
        ? `${rec.fit.reason}${rec.strongest && !rec.fit.sameAsStrongest ? ` (mais forte: ${rec.strongest.variant})` : ''}`
        : rec.headline;
    const alts = (rec.alternatives || []).slice(0, 3).map(a => a.variant);
    const cells = (rec.cells || []).slice(0, 3).map(formatCellCompact);
    const depNums = step.deps.map(d => byId.get(d)?.number).filter(Boolean);
    const warnings = [];
    if (rec.unmeasured?.length) warnings.push(`Sem medição comparável: ${rec.unmeasured.join(', ')}`);
    if ((rec.skipped || []).some(s => s.needsTool)) {
      warnings.push('Alguns placares de código não mediram todos os modelos dentro do Antigravity');
    }
    return {
      number: step.number,
      id: step.id,
      phase,
      title: step.title,
      description: step.description,
      deliverable: step.deliverable,
      deps: depNums,
      state: step.state,
      category: rec.categories.map(c => c.name).join(' / '),
      complexity: COMPLEXITY[rec.complexity.level],
      surface: SURFACES[step.surface] || step.surface,
      status: rec.status,
      statusLabel: STATUS_LABEL[rec.status] || rec.status,
      recommendedModel,
      strongest: rec.strongest?.variant || (rec.status !== 'divergente' ? recommendedModel : ''),
      reason,
      plannerAi: step.plannerAi,
      plannerOpinion: rec.plannerOpinion || null,
      alternatives: alts,
      cells,
      warnings,
    };
  });

  // 1. Saída ultra-enxuta para a IA na nuvem ler gastando o mínimo de tokens
  const compactLines = [`PLANO: ${parsed.name} (${evaluated.length} etapas)`];
  if (effectiveProfiles.length) {
    compactLines.push(`PERFIL: ${effectiveProfiles.map(p => PROFILE_LABELS[p] || p).join(', ')}`);
  }
  if (exclude.length) compactLines.push(`SEM: ${exclude.join(', ')}`);
  if (quotas.length) compactLines.push(`COTAS AJUSTADAS: ${quotas.join(', ')}`);
  for (const s of evaluated) {
    const depStr = s.deps.length ? ` [dep: ${s.deps.join(',')}]` : '';
    const opinionStr = s.plannerOpinion ? ` | Palpite (${s.plannerOpinion.text}): ${s.plannerOpinion.verdict}` : '';
    const altStr = s.alternatives.length ? ` | Alt: ${s.alternatives.join(', ')}` : '';
    compactLines.push(
      `E${s.number} (F${s.phase})${depStr}: ${s.title} -> ${s.recommendedModel || 'sem recomendação'} | ${s.category} / ${s.complexity} (${s.statusLabel}) | ${s.reason}${opinionStr}${altStr}`
    );
    if (s.cells.length) compactLines.push(`   Placares: ${s.cells.join(' | ')}`);
  }
  if (scarceWarnings.length) compactLines.push(`ALERTA COTA: ${scarceWarnings.join(' ')}`);
  if (premiseAlerts.length) compactLines.push(`AVISO PREMISSAS: ${premiseAlerts.join(' ')}`);
  if (parsed.warnings.length) compactLines.push(`AVISOS PLANO: ${parsed.warnings.join(' ')}`);
  compactLines.push(`NOTA: ${REASONING_LIMIT_NOTE}`);

  // 2. Documento PLANO_MAESTRO.md pronto para salvar no repositório do projeto
  const mdLines = [
    `# Plano Maestro: ${parsed.name}`,
    '',
    `> Gerado com base nos benchmarks reais do Maestro. ${REASONING_LIMIT_NOTE}`,
    ...(effectiveProfiles.length
      ? ['', `- Perfil: ${effectiveProfiles.map(p => PROFILE_LABELS[p] || p).join(', ')}`]
      : []),
    '',
    '## Premissas iniciais',
    '',
    ...projectPremisesLines(effectiveProfiles),
    ...(premiseAlerts.length
      ? ['', ...premiseAlerts.map(w => `> **Atenção de premissa:** ${w}`)]
      : []),
    '',
    '## Resumo das etapas',
    '',
    '| # | Fase | Status | Etapa | Dificuldade | Modelo recomendado | Alternativas |',
    '|---|---|---|---|---|---|---|',
  ];
  for (const s of evaluated) {
    const mark = s.state === 'Concluída' ? '[x]' : s.state === 'Em andamento' ? '[~]' : '[ ]';
    mdLines.push(
      `| ${s.number} | ${s.phase} | ${mark} | ${s.title} | ${s.complexity} | **${s.recommendedModel || 'A definir'}** | ${s.alternatives.join(', ') || '-'} |`
    );
  }
  if (scarceWarnings.length) {
    mdLines.push('', ...scarceWarnings.map(w => `> **Atenção de cota:** ${w}`));
  }
  mdLines.push('', '## Detalhamento');
  for (const s of evaluated) {
    const box = s.state === 'Concluída' ? '[x]' : '[ ]';
    mdLines.push(
      '',
      `## ${box} Etapa ${s.number}: ${s.title}`,
      `- Situação: ${s.state === 'Pendente' ? 'Não iniciada' : s.state}`,
      `- Depende de: ${s.deps.length ? s.deps.map(n => `etapa ${n}`).join(', ') : 'nenhuma etapa'}`,
      s.description ? `- Objetivo: ${s.description}` : null,
      s.deliverable ? `- Entrega verificável: ${s.deliverable}` : null,
      `- Tipo de trabalho: ${s.category}`,
      `- Dificuldade: ${s.complexity}`,
      `- Onde roda: ${s.surface}`,
      `- Modelo recomendado: ${s.recommendedModel || 'Sem evidência suficiente'}`,
      `- Motivo: ${s.reason} (${s.statusLabel})`,
      s.plannerOpinion ? `- Palpite da IA (${s.plannerOpinion.text}): ${s.plannerOpinion.verdict}` : null,
      s.alternatives.length ? `- Alternativas: ${s.alternatives.join(', ')}` : null,
      s.cells.length ? `- Placares: ${s.cells.join(' | ')}` : null,
      s.warnings.length ? `- Avisos: ${s.warnings.join('; ')}` : null
    );
  }

  return {
    project: parsed.name,
    profiles: effectiveProfiles,
    steps: evaluated,
    scarceWarnings,
    premiseWarnings: premiseAlerts,
    warnings: parsed.warnings,
    compactText: compactLines.join('\n'),
    planMarkdown: mdLines.filter(l => l !== null && l !== undefined).join('\n') + '\n',
    projectRule: projectRuleSnippet(planFile, effectiveProfiles),
  };
}

// Lê um PLANO_MAESTRO.md salvo e devolve o rodapé curto de 2-3 linhas com o ponto atual e a próxima etapa desbloqueada.
export function nextStepFromPlan(rawPlan) {
  const parsed = parsePlanText(rawPlan);
  if (parsed.error) return {error: parsed.error};

  const byId = new Map(parsed.steps.map(s => [s.id, s]));
  const ordered = parsed.schedule.order.map(id => byId.get(id));
  const done = ordered.filter(s => s.state === 'Concluída');
  const inProgress = ordered.filter(s => s.state === 'Em andamento');
  const doneIds = new Set(done.map(s => s.id));
  const unlocked = ordered.filter(s => s.state === 'Pendente' && s.deps.every(d => doneIds.has(d)));

  const lastDone = done.length ? done[done.length - 1] : null;
  const next = unlocked[0] || null;
  const total = ordered.length;

  const lines = [];
  if (done.length === total) {
    lines.push(`**Maestro:** Todas as ${total} etapas de *${parsed.name}* foram concluídas.`);
  } else {
    if (lastDone) {
      lines.push(`**Maestro:** ${done.length}/${total} concluídas (última: Etapa ${lastDone.number} — *${lastDone.title}*).`);
    } else {
      lines.push(`**Maestro:** 0/${total} etapas concluídas em *${parsed.name}*.`);
    }
    if (inProgress.length) {
      const cur = inProgress[0];
      lines.push(
        `**Em andamento:** Etapa ${cur.number} (*${cur.title}*)${cur.recommendedModel ? ` — **Modelo sugerido:** ${cur.recommendedModel}` : ''}.`
      );
    }
    if (next) {
      const alt = next.alternativesText ? ` *(alternativas: ${next.alternativesText})*` : '';
      lines.push(
        `**Próxima:** Etapa ${next.number} (*${next.title}*) — **Modelo sugerido:** ${next.recommendedModel || 'a definir'}${alt}.`
      );
    } else if (!inProgress.length) {
      lines.push('**Próxima:** nenhuma etapa desbloqueada (confira as dependências pendentes).');
    }
  }

  return {
    project: parsed.name,
    doneCount: done.length,
    totalCount: total,
    lastDone: lastDone ? {number: lastDone.number, title: lastDone.title} : null,
    inProgress: inProgress.map(s => ({number: s.number, title: s.title, recommendedModel: s.recommendedModel})),
    next: next
      ? {
          number: next.number,
          title: next.title,
          recommendedModel: next.recommendedModel,
          alternatives: next.alternativesText,
        }
      : null,
    footerMarkdown: lines.join('\n'),
  };
}
