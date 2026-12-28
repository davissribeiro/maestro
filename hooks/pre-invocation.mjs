// Hook PreInvocation do Maestro para Google Antigravity.
// Roda localmente antes de a IA começar a responder (sem gastar cota de IA).
// Contrato estrito protojson: somente chaves "injectSteps" e "terminationBehavior".
import fs from 'node:fs';
import path from 'node:path';
import {advise, detectIntent} from '../core/advisor.mjs';
import {getConversationMode, getDataDir, loadProfile, loadState, setMode} from '../core/store.mjs';

function readStdin() {
  return new Promise(resolve => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', chunk => { data += chunk; });
    process.stdin.on('end', () => resolve(data));
    process.stdin.on('error', () => resolve(''));
  });
}

function emit(obj) {
  process.stdout.write(JSON.stringify(obj));
}

function noticeMarkdown(md, systemMessage = '') {
  return {
    injectSteps: [
      {
        systemMessage: {
          systemMessage,
          metadata: {user_markdown: md},
        },
      },
    ],
    terminationBehavior: '',
  };
}

function isTooShort(text) {
  const clean = String(text ?? '').trim();
  if (clean.length < 12) return true;
  if (/^(ok|sim|nao|não|pode|segue|continua|diga|valeu|obrigado|beleza|isso|certo)[.!?\s]*$/i.test(clean)) return true;
  return false;
}

async function main() {
  const raw = await readStdin();
  if (!raw.trim()) return emit({});

  const payload = JSON.parse(raw);
  // Roda apenas uma vez por mensagem do usuário (não repete a cada chamada de ferramenta).
  if (typeof payload.invocationNum === 'number' && payload.invocationNum !== 0) {
    return emit({});
  }

  const text = String(payload.lastUserInput ?? '').trim();
  const conversationId = String(payload.conversationId ?? '');
  const modelName = String(payload.modelName ?? '');
  const intent = detectIntent(text);

  if (intent.kind === 'enable') {
    const mode = setMode({conversationId, enabled: true, scope: intent.scope});
    const scopeText = mode.scope === 'global' ? 'em todas as conversas' : 'nesta conversa';
    const md = `**Maestro ativado** (${scopeText}).\nA partir de agora vou avaliar cada pedido seu usando os benchmarks reais antes de a IA responder.`;
    return emit(noticeMarkdown(md, `Maestro ativado ${scopeText}. Confirme brevemente ao usuário em português simples.`));
  }

  if (intent.kind === 'disable') {
    const mode = setMode({conversationId, enabled: false, scope: intent.scope});
    const scopeText = mode.scope === 'global' ? 'em todas as conversas' : 'nesta conversa';
    const md = `**Maestro desativado** (${scopeText}).\nNão vou mais analisar seus pedidos automaticamente. Você ainda pode me chamar quando quiser.`;
    return emit(noticeMarkdown(md, `Maestro desativado ${scopeText}. Confirme brevemente ao usuário em português simples.`));
  }

  if (intent.kind === 'pause_on') {
    setMode({conversationId, enabled: true, pauseOnMismatch: true, scope: intent.scope});
    const md = `**Maestro: modo pausa ativado.**\nQuando o modelo recomendado for diferente do atual, vou parar antes da IA rodar para você trocar no menu e economizar cota.`;
    return emit(noticeMarkdown(md, 'Modo pausa do Maestro ativado. Confirme brevemente ao usuário em português simples.'));
  }

  if (intent.kind === 'pause_off') {
    setMode({conversationId, pauseOnMismatch: false, scope: intent.scope});
    const md = `**Maestro: modo pausa desativado.**\nVou continuar apenas mostrando a recomendação sem interromper a resposta.`;
    return emit(noticeMarkdown(md, 'Modo pausa do Maestro desativado. Confirme brevemente ao usuário em português simples.'));
  }

  const state = loadState();
  const mode = getConversationMode(state, conversationId);
  const shouldAdvise = intent.kind === 'ask' || mode.enabled;

  if (!shouldAdvise || isTooShort(text)) {
    return emit({});
  }

  const profile = loadProfile();
  const result = advise({
    text,
    models: profile.models,
    experiences: profile.experiences,
    surface: 'repo',
    currentModel: modelName,
  });

  // Modo pausa: interrompe antes da chamada do modelo quando a recomendação divergir do modelo selecionado.
  if (mode.enabled && mode.pauseOnMismatch && intent.kind !== 'ask' && result.recommendedModel && result.current.same === false) {
    const effort = result.recommendedEffortPt ? ` (esforço: ${result.recommendedEffortPt})` : '';
    const msg =
      `Maestro pausou esta resposta antes de gastar cota.\n\n` +
      `Modelo recomendado: ${result.recommendedModel}${effort}\n` +
      `Modelo atual: ${result.current.label}\n` +
      `Motivo: ${result.headline}\n\n` +
      `Troque o modelo no menu acima e envie novamente, ou diga "desativar modo pausa do Maestro" / "não quero mais conselho do Maestro".`;
    return emit({
      injectSteps: [{errorMessage: {userMessage: msg}}],
      terminationBehavior: 'terminate',
    });
  }

  // Modo normal: exibe o cartão só para o usuário (sem consumir contexto da IA).
  return emit(noticeMarkdown(result.summaryMarkdown, ''));
}

main().catch(err => {
  try {
    const dir = getDataDir();
    fs.mkdirSync(dir, {recursive: true});
    fs.appendFileSync(path.join(dir, 'hook-error.log'), `[${new Date().toISOString()}] ${err?.stack || err}\n`);
  } catch {
    // ignore log failure
  }
  emit({});
});
