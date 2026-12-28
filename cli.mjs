#!/usr/bin/env node
// CLI ultra-econômica do Maestro para uso rápido (inclusive por agentes na nuvem).
// Uso:
//   node cli.mjs "descrição da tarefa"
//   node cli.mjs "arquitetar backend" --atual gemini-helium-high --dificuldade complex --sugerido "Claude Opus 5.5"
//   node cli.mjs --json "descrição da tarefa"
import {advise} from './core/advisor.mjs';
import {loadProfile} from './core/store.mjs';

function parseArgs(argv) {
  const opts = {
    text: [],
    currentModel: '',
    category: '',
    complexity: '',
    surface: 'repo',
    plannerAi: '',
    json: false,
    markdown: false,
    help: false,
  };
  const take = (i, flag) => {
    if (i + 1 >= argv.length) throw new Error(`Faltou o valor após ${flag}`);
    return argv[i + 1];
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') opts.help = true;
    else if (a === '--json') opts.json = true;
    else if (a === '--md' || a === '--markdown') opts.markdown = true;
    else if (a === '--atual' || a === '--current') opts.currentModel = take(i++, a);
    else if (a === '--categoria' || a === '--category') opts.category = take(i++, a);
    else if (a === '--dificuldade' || a === '--complexity') opts.complexity = take(i++, a);
    else if (a === '--onde' || a === '--surface') opts.surface = take(i++, a);
    else if (a === '--sugerido' || a === '--planner') opts.plannerAi = take(i++, a);
    else opts.text.push(a);
  }
  return {...opts, pedido: opts.text.join(' ').trim()};
}

function usage() {
  return [
    'Uso: node cli.mjs "<descrição da tarefa>" [opções]',
    'Opções:',
    '  --atual <modelo>         Modelo selecionado atualmente (ex.: gemini-helium-high)',
    '  --dificuldade <nivel>    simple | medium | complex',
    '  --categoria "<nome>"     Tipo de trabalho exato do catálogo',
    '  --onde <superficie>      repo (padrão) | chat | web | files',
    '  --sugerido "<modelo>"    Opinião da IA planejadora para conferir com os placares',
    '  --md                     Saída em Markdown',
    '  --json                   Saída em JSON enxuto',
  ].join('\n');
}

try {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || !opts.pedido) {
    process.stdout.write(usage() + '\n');
    process.exit(opts.help ? 0 : 1);
  }

  const profile = loadProfile();
  const res = advise({
    text: opts.pedido,
    models: profile.models,
    experiences: profile.experiences,
    category: opts.category,
    complexity: opts.complexity,
    surface: opts.surface,
    currentModel: opts.currentModel,
    plannerAi: opts.plannerAi,
  });

  if (opts.json) {
    const slim = {
      recommendedModel: res.recommendedModel,
      recommendedEffort: res.recommendedEffortPt || res.recommendedEffort,
      status: res.statusLabel,
      categories: res.categories.map(c => c.name),
      complexity: res.complexity.level,
      strongest: res.strongest,
      alternatives: res.alternatives,
      plannerOpinion: res.plannerOpinion,
      cells: res.cells.slice(0, 4),
      unmeasured: res.unmeasured,
    };
    process.stdout.write(JSON.stringify(slim) + '\n');
  } else if (opts.markdown) {
    process.stdout.write(res.summaryMarkdown + '\n');
  } else {
    process.stdout.write(res.compactText + '\n');
  }
} catch (err) {
  process.stderr.write(`Erro: ${err?.message || err}\n`);
  process.exit(1);
}
