import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {advise, detectIntent, loadEvidence, matchCurrentModel} from '../core/advisor.mjs';
import {evaluatePlan, nextStepFromPlan} from '../core/plan.mjs';
import {loadDefaultModels} from '../core/store.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOOK = path.join(ROOT, 'hooks', 'pre-invocation.mjs');
const MCP = path.join(ROOT, 'mcp', 'server.mjs');
const CLI = path.join(ROOT, 'cli.mjs');

const SAMPLE_PLAN = `# App Saúde

## Etapa 1: Definir arquitetura e modelo de dados
- Objetivo: Arquitetar a estrutura de dados, sincronização e segurança do app
- Entrega verificável: Documento de arquitetura e esquema de dados aprovados
- Depende de: nenhuma etapa
- Tipo de trabalho: Programação e engenharia de software
- Dificuldade: Complexa
- Onde roda: Agente no repositório
- IA sugerida: Gemini 4 Neon

## Etapa 2: Criar estrutura inicial e banco local
- Objetivo: Configurar o projeto, pastas e persistência inicial
- Entrega verificável: Projeto rodando com testes básicos passando
- Depende de: etapa 1
- Tipo de trabalho: Programação e engenharia de software
- Dificuldade: Simples
- Onde roda: Agente no repositório
- IA sugerida: Gemini Helium

## Etapa 3: Construir telas de registro diário
- Objetivo: Criar telas e layout responsivo para peso, sono, alimentação e exercício
- Entrega verificável: Interface navegável em PC e celular
- Depende de: etapa 2
- Tipo de trabalho: Interfaces, design e web
- Dificuldade: Intermediária
- Onde roda: Agente no repositório
- IA sugerida: Gemini 4 Carbon
`;

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'maestro-test-'));
}

function runHook(payload, dataDir) {
  const res = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify(payload),
    encoding: 'utf8',
    env: {...process.env, MAESTRO_DATA_DIR: dataDir},
  });
  assert.equal(res.status, 0, res.stderr);
  return JSON.parse(res.stdout);
}

function assertStrictPreInvocationSchema(out) {
  const allowed = new Set(['injectSteps', 'terminationBehavior']);
  for (const key of Object.keys(out)) {
    assert.ok(allowed.has(key), `Chave não permitida no PreInvocation: ${key}`);
  }
}

test('base de evidências e 4 modelos Gemini disponíveis no Antigravity (sem Opus e Sonnet)', () => {
  const ev = loadEvidence();
  const models = loadDefaultModels();
  assert.ok(ev.measurements.length >= 400);
  assert.equal(models.length, 4);
  assert.deepEqual(
    models.map(m => [m.name, m.quota]),
    [
      ['Gemini 4 Neon', 'Normal'],
      ['Gemini 4 Carbon', 'Normal'],
      ['Gemini Helium', 'Normal'],
      ['Gemini 4 Hydrogen', 'Normal'],
    ]
  );
  assert.equal(models.some(m => /opus|sonnet/i.test(m.name)), false);
});

test('detectIntent reconhece ligar, desligar, modo pausa e consulta pontual', () => {
  assert.equal(detectIntent('a partir de agora todo pedido meu deve passar pelo conselho do maestro').kind, 'enable');
  assert.equal(detectIntent('Ativar o Maestro em todas as conversas').scope, 'global');
  assert.equal(detectIntent('a partir de agora não quero mais conselho do maestro').kind, 'disable');
  assert.equal(detectIntent('ativar modo pausa do Maestro').kind, 'pause_on');
  assert.equal(detectIntent('desativar modo pausa do Maestro').kind, 'pause_off');
  assert.equal(detectIntent('Maestro, qual modelo devo usar para revisar esse texto?').kind, 'ask');
  assert.equal(detectIntent('corrigir bug no formulário de login').kind, 'none');
});

test('advise usa benchmarks reais, não recomenda nível de raciocínio no título e respeita --sem', () => {
  const models = loadDefaultModels();
  const res = advise({
    text: 'Preciso arquitetar o motor principal e depurar um bug de segurança no código.',
    models,
    currentModel: 'gemini-helium-high',
  });
  assert.ok(res.recommendedModel);
  assert.ok(res.cellsCount >= 2);
  assert.equal(res.complexity.level, 'complex');
  assert.doesNotMatch(res.compactText.split('\n')[0], /esforço/i);
  assert.doesNotMatch(res.summaryMarkdown.split('\n')[0], /esforço/i);
  assert.match(res.compactText, /PLACARES:/);

  const withoutNeon = advise({
    text: 'Preciso arquitetar o motor principal e depurar um bug de segurança no código.',
    models,
    exclude: ['Neon'],
  });
  assert.notEqual(withoutNeon.recommendedModel, 'Gemini 4 Neon');
});

test('matchCurrentModel reconhece Orchestrator sem falso alarme', () => {
  const res = matchCurrentModel('orchestrator-neon-high', 'Gemini 4 Neon');
  assert.equal(res.orchestrator, true);
  assert.equal(res.same, null);
});

test('evaluatePlan avalia plano completo, detecta ciclo e gera PLANO_MAESTRO.md + próxima etapa', () => {
  const models = loadDefaultModels();
  const res = evaluatePlan({rawPlan: SAMPLE_PLAN, models});
  assert.equal(res.error, undefined);
  assert.equal(res.project, 'App Saúde');
  assert.equal(res.steps.length, 3);
  assert.equal(res.steps[0].phase, 1);
  assert.equal(res.steps[1].phase, 2);
  assert.equal(res.steps[2].phase, 3);
  assert.ok(res.steps.every(s => s.recommendedModel));
  assert.match(res.compactText, /PLANO: App Saúde \(3 etapas\)/);
  assert.match(res.compactText, /Nível de raciocínio/);
  assert.match(res.planMarkdown, /# Plano Maestro: App Saúde/);
  assert.match(res.planMarkdown, /## \[ \] Etapa 1:/);

  // Simular Etapa 1 concluída no PLANO_MAESTRO.md e verificar próxima etapa
  const afterStep1 = res.planMarkdown
    .replace('## [ ] Etapa 1:', '## [x] Etapa 1:')
    .replace('- Situação: Não iniciada', '- Situação: Concluída');
  const next = nextStepFromPlan(afterStep1);
  assert.equal(next.doneCount, 1);
  assert.equal(next.totalCount, 3);
  assert.equal(next.next.number, 2);
  assert.ok(next.next.recommendedModel);
  assert.match(next.footerMarkdown, /1\/3 concluídas/);
  assert.match(next.footerMarkdown, /Próxima:\*\* Etapa 2/);

  // Ciclo deve retornar erro
  const cyclic = evaluatePlan({
    rawPlan: `## Etapa 1: A\n- Depende de: etapa 2\n## Etapa 2: B\n- Depende de: etapa 1\n`,
    models,
  });
  assert.match(cyclic.error, /circular/i);
});

test('hook PreInvocation: desligado -> ligar -> aconselhar -> pausa -> desligar', () => {
  const dir = makeTempDir();
  try {
    const off = runHook({conversationId: 'c1', invocationNum: 0, lastUserInput: 'Preciso arquitetar o backend e banco de dados'}, dir);
    assert.deepEqual(off, {});

    const on = runHook({conversationId: 'c1', invocationNum: 0, lastUserInput: 'A partir de agora todo pedido meu deve passar pelo conselho do Maestro'}, dir);
    assertStrictPreInvocationSchema(on);
    assert.match(on.injectSteps[0].systemMessage.metadata.user_markdown, /Maestro ativado/);

    const advice = runHook({conversationId: 'c1', invocationNum: 0, modelName: 'gemini-helium-high', lastUserInput: 'Quero arquitetar a segurança e refatorar o motor de cálculo'}, dir);
    assertStrictPreInvocationSchema(advice);
    assert.equal(advice.injectSteps[0].systemMessage.systemMessage, '');
    assert.match(advice.injectSteps[0].systemMessage.metadata.user_markdown, /Maestro/);

    const mid = runHook({conversationId: 'c1', invocationNum: 2, modelName: 'gemini-helium-high', lastUserInput: 'Quero arquitetar a segurança e refatorar o motor de cálculo'}, dir);
    assert.deepEqual(mid, {});

    const shortMsg = runHook({conversationId: 'c1', invocationNum: 0, modelName: 'gemini-helium-high', lastUserInput: 'ok'}, dir);
    assert.deepEqual(shortMsg, {});

    const c2 = runHook({conversationId: 'c2', invocationNum: 0, lastUserInput: 'Quero arquitetar a segurança e refatorar o motor de cálculo'}, dir);
    assert.deepEqual(c2, {});

    const pauseOn = runHook({conversationId: 'c1', invocationNum: 0, lastUserInput: 'Ativar modo pausa do Maestro'}, dir);
    assertStrictPreInvocationSchema(pauseOn);

    const paused = runHook({conversationId: 'c1', invocationNum: 0, modelName: 'gemini-helium-high', lastUserInput: 'Preciso arquitetar o algoritmo principal e corrigir vulnerabilidades de segurança'}, dir);
    assertStrictPreInvocationSchema(paused);
    assert.equal(paused.terminationBehavior, 'terminate');
    assert.match(paused.injectSteps[0].errorMessage.userMessage, /pausou esta resposta/);

    const disable = runHook({conversationId: 'c1', invocationNum: 0, lastUserInput: 'A partir de agora não quero mais conselho do Maestro'}, dir);
    assertStrictPreInvocationSchema(disable);
    const afterOff = runHook({conversationId: 'c1', invocationNum: 0, lastUserInput: 'Quero arquitetar a segurança e refatorar o motor de cálculo'}, dir);
    assert.deepEqual(afterOff, {});
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('servidor MCP stdio responde initialize, tools/list (7 ferramentas) e ferramentas de plano', () => {
  const dir = makeTempDir();
  const planPath = path.join(dir, 'PLANO_MAESTRO.md');
  try {
    const requests = [
      {jsonrpc: '2.0', id: 1, method: 'initialize', params: {protocolVersion: '2024-11-05'}},
      {jsonrpc: '2.0', method: 'notifications/initialized'},
      {jsonrpc: '2.0', id: 2, method: 'tools/list'},
      {jsonrpc: '2.0', id: 3, method: 'tools/call', params: {name: 'maestro_status', arguments: {}}},
      {jsonrpc: '2.0', id: 4, method: 'tools/call', params: {name: 'maestro_configurar_modo', arguments: {ativo: true, escopo: 'global'}}},
      {jsonrpc: '2.0', id: 5, method: 'tools/call', params: {name: 'maestro_atualizar_acesso', arguments: {modelo: 'ag-neon', cota: 'Escassa'}}},
      {jsonrpc: '2.0', id: 6, method: 'tools/call', params: {name: 'maestro_registrar_experiencia', arguments: {modelo: 'Gemini Helium', tarefa: 'ajuste de CSS', entregou: 'Sim'}}},
      {jsonrpc: '2.0', id: 7, method: 'tools/call', params: {name: 'maestro_recomendar', arguments: {pedido: 'documentar o README do projeto', modeloAtual: 'gemini-neon-medium'}}},
      {
        jsonrpc: '2.0',
        id: 8,
        method: 'tools/call',
        params: {
          name: 'maestro_avaliar_plano',
          arguments: {plano: SAMPLE_PLAN, salvarEm: planPath, incluirRegraProjeto: true},
        },
      },
      {
        jsonrpc: '2.0',
        id: 9,
        method: 'tools/call',
        params: {name: 'maestro_proxima_etapa', arguments: {caminho: planPath}},
      },
    ];
    const res = spawnSync(process.execPath, [MCP], {
      input: requests.map(r => JSON.stringify(r)).join('\n') + '\n',
      encoding: 'utf8',
      env: {...process.env, MAESTRO_DATA_DIR: dir},
    });
    assert.equal(res.status, 0, res.stderr);
    const lines = res.stdout.trim().split('\n').map(l => JSON.parse(l));
    assert.equal(lines.length, 9);
    assert.equal(lines[0].result.serverInfo.name, 'maestro');
    assert.equal(lines[1].result.tools.length, 7);
    assert.match(lines[2].result.content[0].text, /Status do Maestro/);
    assert.match(lines[3].result.content[0].text, /ligado/);
    assert.match(lines[4].result.content[0].text, /Escassa/);
    assert.match(lines[5].result.content[0].text, /Experiência registrada/);
    assert.match(lines[6].result.content[0].text, /RECOMENDADO:/);
    assert.match(lines[7].result.content[0].text, /PLANO: App Saúde/);
    assert.match(lines[7].result.content[0].text, /REGRA PARA AGENTS\.md/);
    assert.ok(fs.existsSync(planPath));
    assert.match(lines[8].result.content[0].text, /Próxima:\*\* Etapa 1/);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('cli.mjs cobre consulta pontual, --plano via stdin, --salvar, --proximo, --regra-projeto e --sem', () => {
  const dir = makeTempDir();
  const saved = path.join(dir, 'PLANO_MAESTRO.md');
  try {
    const single = spawnSync(
      process.execPath,
      [
        CLI,
        'arquitetar a segurança e refatorar o motor de cálculo do backend',
        '--atual',
        'gemini-helium-high',
        '--sugerido',
        'Gemini 4 Neon',
        '--sem',
        'Carbon',
      ],
      {encoding: 'utf8', env: {...process.env, MAESTRO_DATA_DIR: dir}}
    );
    assert.equal(single.status, 0, single.stderr);
    assert.match(single.stdout, /^RECOMENDADO:/m);
    assert.doesNotMatch(single.stdout.split('\n')[0], /Carbon/i);
    assert.doesNotMatch(single.stdout.split('\n')[0], /esforço/i);
    assert.match(single.stdout, /^SUGERIDO \(Gemini 4 Neon\):/m);

    const planRun = spawnSync(
      process.execPath,
      [CLI, '--plano', '-', '--salvar', saved, '--sem', 'Carbon', '--cota', 'Neon=Escassa'],
      {input: SAMPLE_PLAN, encoding: 'utf8', env: {...process.env, MAESTRO_DATA_DIR: dir}}
    );
    assert.equal(planRun.status, 0, planRun.stderr);
    assert.match(planRun.stdout, /PLANO: App Saúde \(3 etapas\)/);
    assert.match(planRun.stdout, /SALVO EM:/);
    assert.match(planRun.stdout, /REGRA AGENTS\.md:.*\(created\)/);
    assert.ok(fs.existsSync(saved));
    const agentsPath = path.join(dir, 'AGENTS.md');
    assert.ok(fs.existsSync(agentsPath));
    const firstAgents = fs.readFileSync(agentsPath, 'utf8');
    assert.match(firstAgents, /## Acompanhamento do Maestro/);

    // Rodar uma segunda vez não deve duplicar o bloco no AGENTS.md
    const secondRun = spawnSync(process.execPath, [CLI, '--plano', '-', '--salvar', saved], {
      input: SAMPLE_PLAN,
      encoding: 'utf8',
      env: {...process.env, MAESTRO_DATA_DIR: dir},
    });
    assert.equal(secondRun.status, 0, secondRun.stderr);
    assert.match(secondRun.stdout, /REGRA AGENTS\.md:.*\(already-present\)/);
    assert.equal(fs.readFileSync(agentsPath, 'utf8'), firstAgents);

    const nextRun = spawnSync(process.execPath, [CLI, '--proximo', saved], {
      encoding: 'utf8',
      env: {...process.env, MAESTRO_DATA_DIR: dir},
    });
    assert.equal(nextRun.status, 0, nextRun.stderr);
    assert.match(nextRun.stdout, /0\/3 etapas concluídas/);
    assert.match(nextRun.stdout, /Próxima:\*\* Etapa 1/);

    const ruleRun = spawnSync(process.execPath, [CLI, '--regra-projeto'], {
      encoding: 'utf8',
      env: {...process.env, MAESTRO_DATA_DIR: dir},
    });
    assert.equal(ruleRun.status, 0, ruleRun.stderr);
    assert.match(ruleRun.stdout, /## Acompanhamento do Maestro/);
    assert.match(ruleRun.stdout, /## Premissas do projeto/);
    assert.match(ruleRun.stdout, /Escopo estrito/);
    assert.match(ruleRun.stdout, /PLANO_MAESTRO\.md/);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('perfis e premissas iniciais funcionam via cabeçalho Markdown, CLI --perfil e MCP perfil', () => {
  const dir = makeTempDir();
  const saved = path.join(dir, 'PLANO_MAESTRO.md');
  try {
    const models = loadDefaultModels();
    const mdWithProfile = `# App Android Teste\n- Perfil: android, web, dados\n\n## Etapa 1: Arquitetura inicial\n- Objetivo: Definir telas e estrutura base\n- Depende de: nenhuma etapa\n- Tipo de trabalho: Programação e engenharia de software\n- Dificuldade: Intermediária\n- Onde roda: Agente no repositório\n`;
    const ev = evaluatePlan({rawPlan: mdWithProfile, models});
    assert.deepEqual(ev.profiles, ['android', 'web', 'dados']);
    assert.match(ev.compactText, /PERFIL: Android \(APK\), Web, Dados do usuário/);
    assert.match(ev.compactText, /AVISO PREMISSAS:/);
    assert.ok(ev.premiseWarnings.some(w => /assinatura fixa/i.test(w)));
    assert.ok(ev.premiseWarnings.some(w => /backup\/exportação/i.test(w)));
    assert.ok(ev.premiseWarnings.some(w => /HubIA/i.test(w)));
    assert.match(ev.planMarkdown, /## Premissas iniciais/);
    assert.match(ev.projectRule, /Escopo estrito/);
    assert.match(ev.projectRule, /ANDROID_KEYSTORE_BASE64/);
    assert.match(ev.projectRule, /mobile-first/i);
    assert.match(ev.projectRule, /schemaVersion/);

    // Perfil CLI não deve poluir com regras de Android/Web
    const cliRule = spawnSync(process.execPath, [CLI, '--regra-projeto', '--perfil', 'cli'], {
      encoding: 'utf8',
      env: {...process.env, MAESTRO_DATA_DIR: dir},
    });
    assert.equal(cliRule.status, 0, cliRule.stderr);
    assert.match(cliRule.stdout, /Escopo estrito/);
    assert.match(cliRule.stdout, /githubRepo: ""/);
    assert.doesNotMatch(cliRule.stdout, /ANDROID_KEYSTORE_BASE64/);

    // CLI --plano --perfil --salvar grava premissas no PLANO_MAESTRO.md e no AGENTS.md
    const cliSave = spawnSync(
      process.execPath,
      [CLI, '--plano', '-', '--perfil', 'android,dados', '--salvar', saved],
      {input: SAMPLE_PLAN, encoding: 'utf8', env: {...process.env, MAESTRO_DATA_DIR: dir}}
    );
    assert.equal(cliSave.status, 0, cliSave.stderr);
    assert.match(cliSave.stdout, /PERFIL: Android \(APK\), Dados do usuário/);
    assert.match(fs.readFileSync(saved, 'utf8'), /ANDROID_KEYSTORE_BASE64/);
    const agentsText = fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8');
    assert.match(agentsText, /## Premissas do projeto/);
    assert.match(agentsText, /Escopo estrito/);
    assert.match(agentsText, /ANDROID_KEYSTORE_BASE64/);
    assert.match(agentsText, /schemaVersion/);

    // MCP maestro_avaliar_plano aceita perfil
    const mcpReq = [
      {jsonrpc: '2.0', id: 1, method: 'initialize', params: {protocolVersion: '2024-11-05'}},
      {jsonrpc: '2.0', method: 'notifications/initialized'},
      {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'maestro_avaliar_plano',
          arguments: {plano: SAMPLE_PLAN, perfil: 'android,web', incluirRegraProjeto: true},
        },
      },
    ];
    const mcpRes = spawnSync(process.execPath, [MCP], {
      input: mcpReq.map(r => JSON.stringify(r)).join('\n') + '\n',
      encoding: 'utf8',
      env: {...process.env, MAESTRO_DATA_DIR: dir},
    });
    assert.equal(mcpRes.status, 0, mcpRes.stderr);
    const mcpLines = mcpRes.stdout.trim().split('\n').map(l => JSON.parse(l));
    assert.match(mcpLines[1].result.content[0].text, /PERFIL: Android \(APK\), Web/);
    assert.match(mcpLines[1].result.content[0].text, /ANDROID_KEYSTORE_BASE64/);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

