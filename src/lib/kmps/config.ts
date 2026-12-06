import prisma from '@/lib/db';
import { parseEnvOpenRouterFreeModels } from '@/lib/ai/openrouter-models';
import { KMPS_MASTER_KNOWLEDGE_BASE } from './knowledge-base';

export type KmpsProvider = 'gemini' | 'openrouter' | 'groq';

export interface KmpsConfig {
  provider: KmpsProvider;
  apiKey: string;
  useEnvFallback: boolean;
  model: string;
  autoRotateFree: boolean;
  allowStudentModelSwitch: boolean;
  knowledgeBase: string;
  welcomeMessage: string;
  dailyLimit: number;
}

export interface KmpsPublicConfig {
  provider: KmpsProvider;
  hasApiKey: boolean;
  maskedApiKey: string;
  hasEnvKeyForProvider: boolean;
  envKeysAvailable: Record<KmpsProvider, boolean>;
  useEnvFallback: boolean;
  model: string;
  autoRotateFree: boolean;
  allowStudentModelSwitch: boolean;
  knowledgeBase: string;
  welcomeMessage: string;
  dailyLimit: number;
}

const KMPS_SETTING_KEYS = [
  'kmps_provider',
  'kmps_api_key',
  'kmps_use_env_key',
  'kmps_model',
  'kmps_auto_rotate_free',
  'kmps_allow_student_model_switch',
  'kmps_knowledge_base',
  'kmps_welcome_message',
  'kmps_daily_limit',
] as const;

export const DEFAULT_KMPS_KNOWLEDGE_BASE = KMPS_MASTER_KNOWLEDGE_BASE;

export const DEFAULT_KMPS_WELCOME =
  'Welcome to the **KMPS Vrindavan — Class 6th AI Study & Info Desk**! Ask me anything about **KMPS Class 6th** (timetables, teachers, uniform rules, fees, events, or NCERT Class 6 syllabus).';

export function maskSecretKey(key: string): string {
  const clean = key.trim();
  if (!clean) return '';
  if (clean.length <= 8) return '••••••••';
  return `${clean.slice(0, 4)}••••••${clean.slice(-4)}`;
}

export function getDefaultModelForProvider(provider: KmpsProvider): string {
  if (provider === 'openrouter') {
    const pinned = parseEnvOpenRouterFreeModels();
    return pinned[0] || process.env.OPENROUTER_MODEL || 'openrouter/free';
  }
  if (provider === 'groq') {
    return process.env.GROQ_MODEL || 'openai/gpt-oss-20b';
  }
  return process.env.GEMINI_MODEL || 'gemini-3.8-flash';
}

export function getEnvApiKeyForProvider(provider: KmpsProvider): string {
  if (provider === 'openrouter') return (process.env.OPENROUTER_API_KEY || '').trim();
  if (provider === 'groq') return (process.env.GROQ_API_KEY || '').trim();
  return (process.env.GEMINI_API_KEY || '').trim();
}

export async function getKmpsConfig(): Promise<KmpsConfig> {
  const rows = await prisma.adminSettings
    .findMany({
      where: { key: { in: [...KMPS_SETTING_KEYS] } },
    })
    .catch(() => []);

  const map = new Map<string, string>(rows.map((r) => [r.key, r.value]));

  const rawProvider = (map.get('kmps_provider') || 'gemini').toLowerCase();
  const provider: KmpsProvider =
    rawProvider === 'openrouter' || rawProvider === 'groq' ? rawProvider : 'gemini';

  const storedKey = (map.get('kmps_api_key') || '').trim();
  const useEnvFallback = map.get('kmps_use_env_key') !== 'false';
  const effectiveKey = storedKey || (useEnvFallback ? getEnvApiKeyForProvider(provider) : '');

  const model = (map.get('kmps_model') || '').trim() || getDefaultModelForProvider(provider);
  const autoRotateFree = map.get('kmps_auto_rotate_free') !== 'false';
  const allowStudentModelSwitch = map.get('kmps_allow_student_model_switch') === 'true';
  const rawKb = (map.get('kmps_knowledge_base') || '').trim();
  const isOldPlaceholder =
    !rawKb || rawKb.includes('Replace or expand this Knowledge Base in /admin/kmps');
  const knowledgeBase = isOldPlaceholder ? DEFAULT_KMPS_KNOWLEDGE_BASE : rawKb;
  const welcomeMessage =
    (map.get('kmps_welcome_message') || '').trim() || DEFAULT_KMPS_WELCOME;
  const parsedLimit = parseInt(map.get('kmps_daily_limit') || '30', 10);
  const dailyLimit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : 30;

  return {
    provider,
    apiKey: effectiveKey,
    useEnvFallback,
    model,
    autoRotateFree,
    allowStudentModelSwitch,
    knowledgeBase,
    welcomeMessage,
    dailyLimit,
  };
}

export async function getKmpsPublicConfig(): Promise<KmpsPublicConfig> {
  const rows = await prisma.adminSettings
    .findMany({
      where: { key: { in: [...KMPS_SETTING_KEYS] } },
    })
    .catch(() => []);
  const map = new Map<string, string>(rows.map((r) => [r.key, r.value]));

  const full = await getKmpsConfig();
  const storedKey = (map.get('kmps_api_key') || '').trim();
  const envKey = getEnvApiKeyForProvider(full.provider);
  const envKeysAvailable: Record<KmpsProvider, boolean> = {
    openrouter: Boolean(getEnvApiKeyForProvider('openrouter')),
    gemini: Boolean(getEnvApiKeyForProvider('gemini')),
    groq: Boolean(getEnvApiKeyForProvider('groq')),
  };

  return {
    provider: full.provider,
    hasApiKey: Boolean(full.apiKey),
    maskedApiKey: storedKey ? maskSecretKey(storedKey) : '',
    hasEnvKeyForProvider: Boolean(envKey),
    envKeysAvailable,
    useEnvFallback: full.useEnvFallback,
    model: full.model,
    autoRotateFree: full.autoRotateFree,
    allowStudentModelSwitch: full.allowStudentModelSwitch,
    knowledgeBase: full.knowledgeBase,
    welcomeMessage: full.welcomeMessage,
    dailyLimit: full.dailyLimit,
  };
}

export async function saveKmpsConfig(input: Partial<{
  provider: KmpsProvider;
  apiKey: string;
  clearApiKey: boolean;
  useEnvFallback: boolean;
  model: string;
  autoRotateFree: boolean;
  allowStudentModelSwitch: boolean;
  knowledgeBase: string;
  welcomeMessage: string;
  dailyLimit: number;
}>): Promise<void> {
  const entries: Array<[string, string, string]> = [];

  if (input.provider && ['gemini', 'openrouter', 'groq'].includes(input.provider)) {
    entries.push(['kmps_provider', input.provider, 'KMPS AI provider']);
  }
  if (input.clearApiKey) {
    entries.push(['kmps_api_key', '', 'KMPS AI dedicated API key']);
  } else if (typeof input.apiKey === 'string' && input.apiKey.trim() && !input.apiKey.includes('••••')) {
    entries.push(['kmps_api_key', input.apiKey.trim(), 'KMPS AI dedicated API key']);
  }
  if (typeof input.useEnvFallback === 'boolean') {
    entries.push(['kmps_use_env_key', String(input.useEnvFallback), 'Use env API key fallback for KMPS']);
  }
  if (typeof input.model === 'string') {
    entries.push(['kmps_model', input.model.trim(), 'KMPS AI model identifier']);
  }
  if (typeof input.autoRotateFree === 'boolean') {
    entries.push(['kmps_auto_rotate_free', String(input.autoRotateFree), 'Auto-rotate free OpenRouter models on rate limit']);
  }
  if (typeof input.allowStudentModelSwitch === 'boolean') {
    entries.push(['kmps_allow_student_model_switch', String(input.allowStudentModelSwitch), 'Allow Class 6th students to switch free models']);
  }
  if (typeof input.knowledgeBase === 'string') {
    entries.push(['kmps_knowledge_base', input.knowledgeBase, 'KMPS & Class 6th curriculum knowledge base']);
  }
  if (typeof input.welcomeMessage === 'string') {
    entries.push(['kmps_welcome_message', input.welcomeMessage, 'KMPS student portal welcome message']);
  }
  if (typeof input.dailyLimit === 'number' && Number.isFinite(input.dailyLimit) && input.dailyLimit > 0) {
    entries.push(['kmps_daily_limit', String(Math.floor(input.dailyLimit)), 'Daily query limit per KMPS Unique ID']);
  }

  for (const [key, value, description] of entries) {
    await prisma.adminSettings.upsert({
      where: { key },
      update: { value },
      create: { key, value, description },
    });
  }
}
