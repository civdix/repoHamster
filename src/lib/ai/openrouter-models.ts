import prisma from '@/lib/db';
import type { AIProviderType } from './types';

export interface SelectableAIModel {
  id: string;
  name: string;
  provider: AIProviderType;
  isFree: boolean;
  isPinnedFromEnv?: boolean;
  isConfigured: boolean;
  contextLength?: number;
  description?: string;
}

export interface OpenRouterDiscoveryResult {
  models: SelectableAIModel[];
  envPinnedIds: string[];
  liveFreeCount: number;
  lastSyncedAt: string;
  source: 'live' | 'cache' | 'db-snapshot' | 'env-fallback';
}

const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes continuous refresh window
const SNAPSHOT_SETTINGS_KEY = 'openrouter_free_models_cache';

let cachedDiscovery: OpenRouterDiscoveryResult | null = null;
let cachedAtMs = 0;
let inflightRefresh: Promise<OpenRouterDiscoveryResult> | null = null;

/**
 * Parses model IDs from `Openrouter-free-models` or `OPENROUTER_FREE_MODELS`.
 * Supports JSON arrays (e.g. '["recursive/flint-latest"]') or comma/newline lists.
 */
export function parseEnvOpenRouterFreeModels(rawOverride?: string): string[] {
  const raw =
    rawOverride ??
    process.env['Openrouter-free-models'] ??
    process.env.OPENROUTER_FREE_MODELS ??
    '';

  const trimmed = raw.trim();
  if (!trimmed) return [];

  let items: unknown[] = [];
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        items = parsed;
      }
    } catch {
      items = trimmed.replace(/^\[|\]$/g, '').split(/[,\r\n]+/);
    }
  } else {
    items = trimmed.split(/[,\r\n]+/);
  }

  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of items) {
    let clean = String(item ?? '')
      .trim()
      .replace(/^["']+|["']+$/g, '')
      .replace(/:+$/, '')
      .trim();

    if (clean === 'recursive/flint-latest:free') {
      clean = '~recursive/flint-latest:free';
    }

    if (clean && !seen.has(clean)) {
      seen.add(clean);
      result.push(clean);
    }
  }

  return result;
}

function isFreeOpenRouterEntry(entry: any): boolean {
  if (!entry || typeof entry.id !== 'string') return false;
  if (entry.id === 'scaledown/toolcall:free' || entry.id.includes('/toolcall')) return false;
  if (entry.id === 'openrouter/free' || entry.id.endsWith(':free')) return true;

  const promptPrice = Number(entry.pricing?.prompt);
  const completionPrice = Number(entry.pricing?.completion);
  return (
    entry.pricing != null &&
    Number.isFinite(promptPrice) &&
    Number.isFinite(completionPrice) &&
    promptPrice === 0 &&
    completionPrice === 0
  );
}

/**
 * Pure merge helper used by live discovery and unit tests.
 */
export function mergeOpenRouterFreeModels(
  liveCatalog: any[],
  envPinnedIds: string[],
  isOpenRouterConfigured: boolean
): { models: SelectableAIModel[]; liveFreeCount: number } {
  const byId = new Map<string, SelectableAIModel>();

  // 1. Pin env-configured free models first
  for (const envId of envPinnedIds) {
    byId.set(envId, {
      id: envId,
      name: `${envId} (Env Free)`,
      provider: 'openrouter',
      isFree: true,
      isPinnedFromEnv: true,
      isConfigured: isOpenRouterConfigured,
      description: 'Pinned via Openrouter-free-models environment variable',
    });
  }

  // 2. Always include OpenRouter's auto free router if not already present
  if (!byId.has('openrouter/free')) {
    byId.set('openrouter/free', {
      id: 'openrouter/free',
      name: 'OpenRouter Free Auto-Router',
      provider: 'openrouter',
      isFree: true,
      isPinnedFromEnv: false,
      isConfigured: isOpenRouterConfigured,
      description: 'Automatically routes across currently available free OpenRouter models',
    });
  }

  // 3. Add all live free models returned by OpenRouter /api/v1/models
  let liveFreeCount = 0;
  for (const entry of liveCatalog) {
    if (!isFreeOpenRouterEntry(entry)) continue;
    liveFreeCount += 1;

    const existing = byId.get(entry.id);
    const contextLength = typeof entry.context_length === 'number' ? entry.context_length : undefined;
    byId.set(entry.id, {
      id: entry.id,
      name: entry.name || entry.id,
      provider: 'openrouter',
      isFree: true,
      isPinnedFromEnv: existing?.isPinnedFromEnv ?? false,
      isConfigured: isOpenRouterConfigured,
      contextLength,
      description: existing?.isPinnedFromEnv
        ? 'Pinned via Openrouter-free-models (Verified on OpenRouter)'
        : 'Live Free OpenRouter Model',
    });
  }

  const models = Array.from(byId.values()).sort((a, b) => {
    if (a.isPinnedFromEnv && !b.isPinnedFromEnv) return -1;
    if (!a.isPinnedFromEnv && b.isPinnedFromEnv) return 1;
    if (a.id === 'openrouter/free') return -1;
    if (b.id === 'openrouter/free') return 1;
    return a.name.localeCompare(b.name);
  });

  return { models, liveFreeCount };
}

async function performLiveOpenRouterFetch(isOpenRouterConfigured: boolean): Promise<OpenRouterDiscoveryResult> {
  const envPinnedIds = parseEnvOpenRouterFreeModels();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (process.env.OPENROUTER_API_KEY?.trim()) {
      headers.Authorization = `Bearer ${process.env.OPENROUTER_API_KEY.trim()}`;
    }

    const res = await fetch('https://openrouter.ai/api/v1/models', {
      method: 'GET',
      headers,
      signal: controller.signal,
      cache: 'no-store',
    });

    if (!res.ok) {
      throw new Error(`OpenRouter models API HTTP ${res.status}`);
    }

    const json = await res.json();
    const rawList = Array.isArray(json?.data) ? json.data : [];
    const { models, liveFreeCount } = mergeOpenRouterFreeModels(
      rawList,
      envPinnedIds,
      isOpenRouterConfigured
    );

    const result: OpenRouterDiscoveryResult = {
      models,
      envPinnedIds,
      liveFreeCount,
      lastSyncedAt: new Date().toISOString(),
      source: 'live',
    };

    cachedDiscovery = result;
    cachedAtMs = Date.now();

    // Persist compact snapshot in AdminSettings for offline/restart resilience
    prisma.adminSettings
      .upsert({
        where: { key: SNAPSHOT_SETTINGS_KEY },
        update: { value: JSON.stringify(result) },
        create: {
          key: SNAPSHOT_SETTINGS_KEY,
          value: JSON.stringify(result),
          description: 'Cached live OpenRouter free models catalog',
        },
      })
      .catch(() => {});

    return result;
  } catch (err) {
    // Fallback 1: stale memory cache
    if (cachedDiscovery) {
      return {
        ...cachedDiscovery,
        models: cachedDiscovery.models.map((m) => ({
          ...m,
          isConfigured: isOpenRouterConfigured,
        })),
        source: 'cache',
      };
    }

    // Fallback 2: DB snapshot
    try {
      const row = await prisma.adminSettings.findUnique({
        where: { key: SNAPSHOT_SETTINGS_KEY },
      });
      if (row?.value) {
        const parsed = JSON.parse(row.value) as OpenRouterDiscoveryResult;
        if (Array.isArray(parsed.models) && parsed.models.length > 0) {
          const merged = mergeOpenRouterFreeModels([], envPinnedIds, isOpenRouterConfigured);
          const mergedMap = new Map(merged.models.map((m) => [m.id, m]));
          for (const m of parsed.models) {
            if (!mergedMap.has(m.id)) {
              mergedMap.set(m.id, { ...m, isConfigured: isOpenRouterConfigured });
            }
          }
          return {
            models: Array.from(mergedMap.values()),
            envPinnedIds,
            liveFreeCount: parsed.liveFreeCount || 0,
            lastSyncedAt: parsed.lastSyncedAt || new Date().toISOString(),
            source: 'db-snapshot',
          };
        }
      }
    } catch {}

    // Fallback 3: env-pinned + openrouter/free
    const fallback = mergeOpenRouterFreeModels([], envPinnedIds, isOpenRouterConfigured);
    return {
      models: fallback.models,
      envPinnedIds,
      liveFreeCount: 0,
      lastSyncedAt: new Date().toISOString(),
      source: 'env-fallback',
    };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Continuously discovers free models from OpenRouter with 15-minute
 * stale-while-revalidate caching and env-pinned merging.
 */
export async function discoverOpenRouterFreeModels(options?: {
  forceRefresh?: boolean;
  customOpenRouterKey?: string;
}): Promise<OpenRouterDiscoveryResult> {
  const isOpenRouterConfigured = Boolean(
    (options?.customOpenRouterKey || process.env.OPENROUTER_API_KEY || '').trim()
  );
  const now = Date.now();
  const isFresh = cachedDiscovery && now - cachedAtMs < CACHE_TTL_MS;

  if (!options?.forceRefresh && isFresh && cachedDiscovery) {
    return {
      ...cachedDiscovery,
      models: cachedDiscovery.models.map((m) => ({
        ...m,
        isConfigured: isOpenRouterConfigured,
      })),
      source: 'cache',
    };
  }

  // Stale-while-revalidate: serve stale immediately while refreshing in background
  if (!options?.forceRefresh && cachedDiscovery) {
    if (!inflightRefresh) {
      inflightRefresh = performLiveOpenRouterFetch(isOpenRouterConfigured).finally(() => {
        inflightRefresh = null;
      });
    }
    return {
      ...cachedDiscovery,
      models: cachedDiscovery.models.map((m) => ({
        ...m,
        isConfigured: isOpenRouterConfigured,
      })),
      source: 'cache',
    };
  }

  if (!inflightRefresh) {
    inflightRefresh = performLiveOpenRouterFetch(isOpenRouterConfigured).finally(() => {
      inflightRefresh = null;
    });
  }

  return inflightRefresh;
}

/**
 * Returns the full catalog of selectable AI models across OpenRouter (live free + env),
 * Google Gemini (GEMINI_API_KEY), Groq (GROQ_API_KEY), OpenAI, and local Mock fallback.
 */
export async function getAllSelectableAIModels(options?: {
  forceRefresh?: boolean;
  customOpenRouterKey?: string;
  customGeminiKey?: string;
  customGroqKey?: string;
}): Promise<{
  models: SelectableAIModel[];
  openRouterDiscovery: OpenRouterDiscoveryResult;
}> {
  const openRouterDiscovery = await discoverOpenRouterFreeModels({
    forceRefresh: options?.forceRefresh,
    customOpenRouterKey: options?.customOpenRouterKey,
  });

  const geminiConfigured = Boolean(
    (options?.customGeminiKey || process.env.GEMINI_API_KEY || '').trim()
  );
  const groqConfigured = Boolean(
    (options?.customGroqKey || process.env.GROQ_API_KEY || '').trim()
  );
  const openaiConfigured = Boolean((process.env.OPENAI_API_KEY || '').trim());

  const geminiDefault = (process.env.GEMINI_MODEL || '').trim();
  const geminiModelsList = Array.from(
    new Set([
      ...(geminiDefault ? [geminiDefault] : []),
      'gemini-3.8-flash',
      'gemini-3.5-flash-lite',
      'gemini-flash-lite-latest',
      'gemini-flash-latest',
      'gemini-3-flash-preview',
      'gemini-3.1-flash-lite-preview',
      'gemma-4-31b-it',
    ])
  );

  const geminiModels: SelectableAIModel[] = geminiModelsList.map((id) => ({
    id,
    name: `Google ${id}`,
    provider: 'gemini',
    isFree: true,
    isConfigured: geminiConfigured,
    description: 'Google Gemini API (Free Tier via GEMINI_API_KEY)',
  }));

  const groqDefault = (process.env.GROQ_MODEL || 'openai/gpt-oss-20b').trim();
  const groqModelsList = Array.from(new Set([groqDefault, 'openai/gpt-oss-20b']));

  const groqModels: SelectableAIModel[] = groqModelsList.map((id) => ({
    id,
    name: `Groq ${id}`,
    provider: 'groq',
    isFree: true,
    isConfigured: groqConfigured,
    description: 'Groq LPU Inference (Free Tier via GROQ_API_KEY)',
  }));

  const openaiModels: SelectableAIModel[] = openaiConfigured
    ? [
        {
          id: (process.env.OPENAI_MODEL || 'gpt-4o-mini').trim(),
          name: `OpenAI ${(process.env.OPENAI_MODEL || 'gpt-4o-mini').trim()}`,
          provider: 'openai',
          isFree: false,
          isConfigured: true,
          description: 'OpenAI API',
        },
      ]
    : [];

  const mockModels: SelectableAIModel[] = [
    {
      id: 'socratic-hamster-rule-engine-v1',
      name: 'Hamster Offline Rule Engine',
      provider: 'mock',
      isFree: true,
      isConfigured: true,
      description: 'Zero-dependency local Socratic fallback',
    },
  ];

  return {
    models: [
      ...openRouterDiscovery.models,
      ...geminiModels,
      ...groqModels,
      ...openaiModels,
      ...mockModels,
    ],
    openRouterDiscovery,
  };
}
