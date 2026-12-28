// Persistência local em JSON (substitui o IndexedDB da PWA antiga).
// Salva em PLUGIN_DATA (fornecido pelo Antigravity) ou em ~/.maestro-antigravity.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_MODELS_PATH = path.join(ROOT, 'data', 'default-models.json');

export function getDataDir() {
  const envPluginData = process.env.PLUGIN_DATA && !process.env.PLUGIN_DATA.includes('${PLUGIN_DATA}') ? process.env.PLUGIN_DATA : '';
  const base = process.env.MAESTRO_DATA_DIR || envPluginData || path.join(os.homedir(), '.maestro-antigravity');
  return path.resolve(base);
}

function readJson(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(filePath, data) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, {recursive: true});
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, filePath);
}

export function loadDefaultModels() {
  return readJson(DEFAULT_MODELS_PATH, []);
}

export function getProfilePath() {
  return path.join(getDataDir(), 'profile.json');
}

export function getStatePath() {
  return path.join(getDataDir(), 'state.json');
}

export function loadProfile() {
  const fallback = {
    schema: 1,
    models: loadDefaultModels(),
    experiences: [],
    updatedAt: new Date().toISOString(),
  };
  const saved = readJson(getProfilePath(), null);
  if (!saved || !Array.isArray(saved.models)) return fallback;
  return {
    schema: 1,
    models: saved.models,
    experiences: Array.isArray(saved.experiences) ? saved.experiences : [],
    updatedAt: saved.updatedAt || new Date().toISOString(),
  };
}

export function saveProfile(profile) {
  const next = {
    schema: 1,
    models: Array.isArray(profile.models) ? profile.models : loadDefaultModels(),
    experiences: Array.isArray(profile.experiences) ? profile.experiences : [],
    updatedAt: new Date().toISOString(),
  };
  writeJsonAtomic(getProfilePath(), next);
  return next;
}

export function loadState() {
  const saved = readJson(getStatePath(), null);
  return {
    schema: 1,
    global: {
      enabled: Boolean(saved?.global?.enabled),
      pauseOnMismatch: Boolean(saved?.global?.pauseOnMismatch),
    },
    conversations: saved?.conversations && typeof saved.conversations === 'object' ? saved.conversations : {},
  };
}

export function saveState(state) {
  const next = {
    schema: 1,
    global: {
      enabled: Boolean(state?.global?.enabled),
      pauseOnMismatch: Boolean(state?.global?.pauseOnMismatch),
    },
    conversations: state?.conversations && typeof state.conversations === 'object' ? state.conversations : {},
  };
  writeJsonAtomic(getStatePath(), next);
  return next;
}

export function getConversationMode(state, conversationId) {
  if (conversationId && state.conversations[conversationId]) {
    const c = state.conversations[conversationId];
    return {
      enabled: Boolean(c.enabled),
      pauseOnMismatch: Boolean(c.pauseOnMismatch),
      scope: 'conversation',
      updatedAt: c.updatedAt || null,
    };
  }
  return {
    enabled: Boolean(state.global.enabled),
    pauseOnMismatch: Boolean(state.global.pauseOnMismatch),
    scope: 'global',
    updatedAt: null,
  };
}

export function setMode({conversationId = '', enabled, pauseOnMismatch, scope = 'conversation'}) {
  const state = loadState();
  const useGlobal = scope === 'global' || !conversationId;
  const target = useGlobal
    ? state.global
    : (state.conversations[conversationId] ||= {
        enabled: state.global.enabled,
        pauseOnMismatch: state.global.pauseOnMismatch,
      });

  if (typeof enabled === 'boolean') target.enabled = enabled;
  if (typeof pauseOnMismatch === 'boolean') target.pauseOnMismatch = pauseOnMismatch;
  target.updatedAt = new Date().toISOString();

  saveState(state);
  return getConversationMode(state, useGlobal ? '' : conversationId);
}
