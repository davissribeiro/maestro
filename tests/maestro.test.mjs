import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {advise, detectIntent, loadEvidence, matchCurrentModel} from '../core/advisor.mjs';
import {loadDefaultModels} from '../core/store.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOOK = path.join(ROOT, 'hooks', 'pre-invocation.mjs');
const MCP = path.join(ROOT, 'mcp', 'server.mjs');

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

test('base de evidências e 6 modelos do Antigravity carregam corretamente', () => {
  const ev = loadEvidence();
  const models = loadDefaultModels();
  assert.ok(ev.measurements.length >= 400);
  assert.equal(models.length, 6);
  assert.deepEqual(
    models.map(m => m.name),
    [
      'Gemini 4 Neon',
      'Gemini 4 Carbon',
      'Gemini Helium',
      'Gemini 4 Hydrogen',
      'Claude Opus 5.5',
      'Claude Sonnet 5.5',
    ]
  );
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

test('advise usa os benchmarks reais dentro do Antigravity', () => {
  const models = loadDefaultModels();
  const res = advise({
    text: 'Preciso arquitetar o motor principal e depurar um bug de segurança no código.',
    models,
    currentModel: 'gemini-helium-high',
  });
  assert.ok(res.recommendedModel, 'Deve sugerir um modelo');
  assert.ok(res.cellsCount >= 2, 'Deve comparar pelo menos 2 benchmarks reais do Antigravity');
  assert.equal(res.complexity.level, 'complex');
  assert.equal(res.current.same, res.recommendedModel === 'Gemini Helium');
  assert.match(res.summaryMarkdown, /Placares comparados:/);
});

test('matchCurrentModel reconhece Orchestrator sem falso alarme', () => {
  const res = matchCurrentModel('orchestrator-neon-high', 'Gemini 4 Neon');
  assert.equal(res.orchestrator, true);
  assert.equal(res.same, null);
});

test('hook PreInvocation: desligado -> ligar -> aconselhar -> pausa -> desligar', () => {
  const dir = makeTempDir();
  try {
    // 1. Desligado por padrão
    const off = runHook({conversationId: 'c1', invocationNum: 0, lastUserInput: 'Preciso arquitetar o backend e banco de dados'}, dir);
    assert.deepEqual(off, {});

    // 2. Ligar na conversa c1
    const on = runHook({conversationId: 'c1', invocationNum: 0, lastUserInput: 'A partir de agora todo pedido meu deve passar pelo conselho do Maestro'}, dir);
    assertStrictPreInvocationSchema(on);
    assert.match(on.injectSteps[0].systemMessage.metadata.user_markdown, /Maestro ativado/);

    // 3. Pedido em c1 recebe cartão visual sem poluir o modelo
    const advice = runHook({conversationId: 'c1', invocationNum: 0, modelName: 'gemini-helium-high', lastUserInput: 'Quero arquitetar a segurança e refatorar o motor de cálculo'}, dir);
    assertStrictPreInvocationSchema(advice);
    assert.equal(advice.injectSteps[0].systemMessage.systemMessage, '');
    assert.match(advice.injectSteps[0].systemMessage.metadata.user_markdown, /Maestro/);

    // 4. invocationNum != 0 não repete
    const mid = runHook({conversationId: 'c1', invocationNum: 2, modelName: 'gemini-helium-high', lastUserInput: 'Quero arquitetar a segurança e refatorar o motor de cálculo'}, dir);
    assert.deepEqual(mid, {});

    // 5. Mensagem curta não incomoda
    const shortMsg = runHook({conversationId: 'c1', invocationNum: 0, modelName: 'gemini-helium-high', lastUserInput: 'ok'}, dir);
    assert.deepEqual(shortMsg, {});

    // 6. Conversa c2 continua desligada (escopo por conversa)
    const c2 = runHook({conversationId: 'c2', invocationNum: 0, lastUserInput: 'Quero arquitetar a segurança e refatorar o motor de cálculo'}, dir);
    assert.deepEqual(c2, {});

    // 7. Ativar modo pausa em c1 e verificar bloqueio antes de gastar cota quando divergir
    const pauseOn = runHook({conversationId: 'c1', invocationNum: 0, lastUserInput: 'Ativar modo pausa do Maestro'}, dir);
    assertStrictPreInvocationSchema(pauseOn);

    const paused = runHook({conversationId: 'c1', invocationNum: 0, modelName: 'gemini-helium-high', lastUserInput: 'Preciso arquitetar o algoritmo principal e corrigir vulnerabilidades de segurança'}, dir);
    assertStrictPreInvocationSchema(paused);
    assert.equal(paused.terminationBehavior, 'terminate');
    assert.match(paused.injectSteps[0].errorMessage.userMessage, /pausou esta resposta/);

    // 8. Desligar em c1
    const disable = runHook({conversationId: 'c1', invocationNum: 0, lastUserInput: 'A partir de agora não quero mais conselho do Maestro'}, dir);
    assertStrictPreInvocationSchema(disable);
    const afterOff = runHook({conversationId: 'c1', invocationNum: 0, lastUserInput: 'Quero arquitetar a segurança e refatorar o motor de cálculo'}, dir);
    assert.deepEqual(afterOff, {});
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('servidor MCP stdio responde initialize, tools/list e todas as 5 ferramentas', () => {
  const dir = makeTempDir();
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
    ];
    const res = spawnSync(process.execPath, [MCP], {
      input: requests.map(r => JSON.stringify(r)).join('\n') + '\n',
      encoding: 'utf8',
      env: {...process.env, MAESTRO_DATA_DIR: dir},
    });
    assert.equal(res.status, 0, res.stderr);
    const lines = res.stdout.trim().split('\n').map(l => JSON.parse(l));
    assert.equal(lines.length, 7); // notificação não gera resposta
    assert.equal(lines[0].result.serverInfo.name, 'maestro');
    assert.equal(lines[1].result.tools.length, 5);
    assert.match(lines[2].result.content[0].text, /Status do Maestro/);
    assert.match(lines[3].result.content[0].text, /ligado/);
    assert.match(lines[4].result.content[0].text, /Escassa/);
    assert.match(lines[5].result.content[0].text, /Experiência registrada/);
    assert.match(lines[6].result.content[0].text, /RECOMENDADO:/);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});

test('cli.mjs devolve saída ultra-enxuta com todas as evidências e confere --sugerido', () => {
  const dir = makeTempDir();
  const CLI = path.join(ROOT, 'cli.mjs');
  try {
    const res = spawnSync(
      process.execPath,
      [
        CLI,
        'arquitetar a segurança e refatorar o motor de cálculo do backend',
        '--atual',
        'gemini-helium-high',
        '--sugerido',
        'Gemini 4 Neon',
      ],
      {encoding: 'utf8', env: {...process.env, MAESTRO_DATA_DIR: dir}}
    );
    assert.equal(res.status, 0, res.stderr);
    const lines = res.stdout.trim().split('\n');
    assert.ok(lines.length <= 8, `Esperava saída enxuta (<= 8 linhas), veio ${lines.length}`);
    assert.match(res.stdout, /^RECOMENDADO:/m);
    assert.match(res.stdout, /^CLASSE:/m);
    assert.match(res.stdout, /^MOTIVO:/m);
    assert.match(res.stdout, /^SUGERIDO \(Gemini 4 Neon\):/m);
    assert.match(res.stdout, /^PLACARES:/m);

    const resJson = spawnSync(process.execPath, [CLI, '--json', 'organizar checklist do README'], {
      encoding: 'utf8',
      env: {...process.env, MAESTRO_DATA_DIR: dir},
    });
    assert.equal(resJson.status, 0, resJson.stderr);
    const parsed = JSON.parse(resJson.stdout);
    assert.ok(parsed.recommendedModel);
    assert.ok(Array.isArray(parsed.cells));
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
});
