#!/usr/bin/env node
// CLI ultra-econômica do Maestro para uso na nuvem (Agentes Remotos) ou terminal local.
//
// Exemplos:
//   1) Avaliar um plano inteiro (Etapa 1 / escopo):
//      node cli.mjs --plano rascunho.md --salvar PLANO_MAESTRO.md
//      cat rascunho.md | node cli.mjs --plano - --sem "Carbon"
//
//   2) Ver ponto atual e próxima etapa de um PLANO_MAESTRO.md:
//      node cli.mjs --proximo PLANO_MAESTRO.md
//
//   3) Imprimir a regra curta para o AGENTS.md do projeto:
//      node cli.mjs --regra-projeto
//
//   4) Consulta pontual de uma tarefa:
//      node cli.mjs "arquitetar o banco de dados" --atual gemini-helium-high --sem "Carbon"
import fs from 'node:fs';
import path from 'node:path';
import {advise} from './core/advisor.mjs';
import {ensureProjectRule, evaluatePlan, nextStepFromPlan, projectRuleSnippet} from './core/plan.mjs';
import {loadProfile} from './core/store.mjs';

function parseArgs(argv) {
  const opts = {
    text: [],
    currentModel: '',
    category: '',
    complexity: '',
    surface: 'repo',
    plannerAi: '',
    exclude: [],
    quotas: [],
    profiles: [],
    planSource: '',
    savePlanTo: '',
    skipRule: false,
    nextPlanPath: '',
    projectRule: false,
    planFileName: 'PLANO_MAESTRO.md',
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
    else if (a === '--sem' || a === '--exclude') opts.exclude.push(take(i++, a));
    else if (a === '--cota' || a === '--quota') opts.quotas.push(take(i++, a));
    else if (a === '--perfil' || a === '--profile') opts.profiles.push(take(i++, a));
    else if (a === '--plano' || a === '--plan') opts.planSource = take(i++, a);
    else if (a === '--salvar' || a === '--save') opts.savePlanTo = take(i++, a);
    else if (a === '--sem-regra' || a === '--no-rule') opts.skipRule = true;
    else if (a === '--proximo' || a === '--next') opts.nextPlanPath = take(i++, a);
    else if (a === '--regra-projeto' || a === '--project-rule') opts.projectRule = true;
    else opts.text.push(a);
  }
  return {...opts, pedido: opts.text.join(' ').trim()};
}

function readInput(source) {
  if (source === '-') return fs.readFileSync(0, 'utf8');
  return fs.readFileSync(source, 'utf8');
}

function usage() {
  return [
    'Maestro CLI — recomendação por benchmarks reais (econômico para nuvem e local)',
    '',
    'Uso:',
    '  node cli.mjs --plano <arquivo.md|-> [opções]      Avalia um plano completo em 1 chamada',
    '  node cli.mjs --proximo <PLANO_MAESTRO.md>         Mostra etapa atual e próxima etapa',
    '  node cli.mjs --regra-projeto [--perfil ...]       Imprime o bloco curto para AGENTS.md',
    '  node cli.mjs "<descrição da tarefa>" [opções]     Consulta pontual de 1 tarefa',
    '',
    'Opções:',
    '  --salvar <arquivo.md>    Salva PLANO_MAESTRO.md e já garante a regra em AGENTS.md',
    '  --perfil "<tipos>"       Premissas iniciais: android, web, dados, cli (ex.: android,web,dados)',
    '  --sem-regra              Usado com --salvar para não tocar no AGENTS.md',
    '  --sem "<modelo>"         Exclui modelo(s) só nesta consulta (ex.: --sem "Carbon,Hydrogen")',
    '  --cota "<modelo=nivel>"  Ajusta cota só nesta consulta (ex.: --cota "Neon=Escassa")',
    '  --atual <modelo>         Modelo selecionado atualmente (consulta pontual)',
    '  --dificuldade <nivel>    simple | medium | complex (consulta pontual)',
    '  --categoria "<nome>"     Tipo de trabalho exato do catálogo (consulta pontual)',
    '  --onde <superficie>      repo (padrão) | chat | web | files (consulta pontual)',
    '  --sugerido "<modelo>"    Palpite da IA para conferir com os placares (consulta pontual)',
    '  --md                     Saída em Markdown completo',
    '  --json                   Saída em JSON enxuto',
  ].join('\n');
}

try {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    process.stdout.write(usage() + '\n');
    process.exit(0);
  }

  if (opts.projectRule) {
    process.stdout.write(projectRuleSnippet(opts.pedido || opts.planFileName, opts.profiles) + '\n');
    process.exit(0);
  }

  if (opts.nextPlanPath) {
    const raw = readInput(opts.nextPlanPath);
    const res = nextStepFromPlan(raw);
    if (res.error) {
      process.stderr.write(`Erro: ${res.error}\n`);
      process.exit(1);
    }
    process.stdout.write((opts.json ? JSON.stringify(res) : res.footerMarkdown) + '\n');
    process.exit(0);
  }

  if (opts.planSource) {
    const raw = readInput(opts.planSource);
    const profile = loadProfile();
    const res = evaluatePlan({
      rawPlan: raw,
      models: profile.models,
      experiences: profile.experiences,
      exclude: opts.exclude,
      quotas: opts.quotas,
      profiles: opts.profiles,
      planFile: opts.savePlanTo ? path.basename(opts.savePlanTo) : 'PLANO_MAESTRO.md',
    });
    if (res.error) {
      process.stderr.write(`Erro: ${res.error}\n`);
      process.exit(1);
    }
    let ruleResult = null;
    if (opts.savePlanTo) {
      fs.mkdirSync(path.dirname(path.resolve(opts.savePlanTo)), {recursive: true});
      fs.writeFileSync(opts.savePlanTo, res.planMarkdown, 'utf8');
      if (!opts.skipRule) ruleResult = ensureProjectRule(opts.savePlanTo, res.profiles);
    }
    if (opts.json) {
      process.stdout.write(
        JSON.stringify({
          project: res.project,
          profiles: res.profiles,
          steps: res.steps,
          scarceWarnings: res.scarceWarnings,
          premiseWarnings: res.premiseWarnings,
          warnings: res.warnings,
          savedTo: opts.savePlanTo || null,
          projectRule: ruleResult,
        }) + '\n'
      );
    } else if (opts.markdown) {
      process.stdout.write(res.planMarkdown);
    } else {
      const extra = [];
      if (opts.savePlanTo) {
        extra.push(`SALVO EM: ${opts.savePlanTo}`);
        if (ruleResult) extra.push(`REGRA AGENTS.md: ${ruleResult.path} (${ruleResult.status})`);
      } else {
        extra.push('DICA: ao fechar o plano, rode com --salvar <pasta-do-projeto>/PLANO_MAESTRO.md para salvar o plano e gravar a regra de acompanhamento em AGENTS.md automaticamente.');
      }
      process.stdout.write(res.compactText + '\n' + extra.join('\n') + '\n');
    }
    process.exit(0);
  }

  if (!opts.pedido) {
    process.stdout.write(usage() + '\n');
    process.exit(1);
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
    exclude: opts.exclude,
    quotas: opts.quotas,
  });

  if (opts.json) {
    const slim = {
      recommendedModel: res.recommendedModel,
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
