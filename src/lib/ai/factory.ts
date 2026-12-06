import type { IAIProvider, AIProviderType, AIRequestOptions, AIResponse } from './types';
import { GroqProvider } from './providers/groq';
import { GeminiProvider } from './providers/gemini';
import { OpenRouterProvider } from './providers/openrouter';
import { OpenAIProvider } from './providers/openai';
import { MockSocraticProvider } from './providers/mock';
import { parseEnvOpenRouterFreeModels } from './openrouter-models';

export function isPlatformQuotaError(err: any): boolean {
  if (!err) return false;
  const msg = (err.message || '').toLowerCase();
  const status = err.status || err.statusCode;
  return (
    status === 429 ||
    status === '429' ||
    msg.includes('rate_limit') ||
    msg.includes('rate limit') ||
    msg.includes('quota') ||
    msg.includes('resource_exhausted') ||
    msg.includes('too many requests') ||
    msg.includes('insufficient_quota') ||
    msg.includes('tokens per minute') ||
    msg.includes('tpm') ||
    msg.includes('rpm') ||
    msg.includes('429')
  );
}

export class AIFactory {
  private static providerInstances = new Map<AIProviderType, IAIProvider>();

  /**
   * Instantiates or retrieves a singleton instance of an AI provider by type.
   */
  public static createProvider(type: AIProviderType): IAIProvider {
    if (this.providerInstances.has(type)) {
      return this.providerInstances.get(type)!;
    }

    let provider: IAIProvider;
    switch (type) {
      case 'groq':
        provider = new GroqProvider();
        break;
      case 'gemini':
        provider = new GeminiProvider();
        break;
      case 'openrouter':
        provider = new OpenRouterProvider();
        break;
      case 'openai':
        provider = new OpenAIProvider();
        break;
      case 'mock':
      default:
        provider = new MockSocraticProvider();
        break;
    }

    this.providerInstances.set(type, provider);
    return provider;
  }

  /**
   * Resolves the best available AI provider based on preference and environment configuration.
   * Priority:
   * 1. Explicit preferred type (if configured)
   * 2. AI_PROVIDER env setting
   * 3. Automatic detection of API keys (OPENROUTER -> GEMINI -> GROQ -> OPENAI)
   * 4. Reliable MockSocraticProvider fallback
   */
  public static resolveProvider(preferredType?: string): IAIProvider {
    const requested = (preferredType || process.env.AI_PROVIDER || '').toLowerCase() as AIProviderType;

    // 1. If explicit provider is requested and configured, use it
    if (requested && ['groq', 'gemini', 'openrouter', 'openai', 'mock'].includes(requested)) {
      const candidate = this.createProvider(requested);
      if (candidate.isConfigured || requested === 'mock') {
        return candidate;
      }
      console.warn(`[AI FACTORY] Requested provider "${requested}" is missing its API key. Falling back.`);
    }

    // 2. Auto-detect configured API keys
    if (process.env.OPENROUTER_API_KEY && process.env.OPENROUTER_API_KEY.trim().length > 0) {
      return this.createProvider('openrouter');
    }

    if (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0) {
      return this.createProvider('gemini');
    }

    if (process.env.GROQ_API_KEY && process.env.GROQ_API_KEY.trim().length > 0) {
      return this.createProvider('groq');
    }

    if (process.env.OPENAI_API_KEY && process.env.OPENAI_API_KEY.trim().length > 0) {
      return this.createProvider('openai');
    }

    // 3. Fallback to zero-dependency Mock Socratic Tutor
    return this.createProvider('mock');
  }

  /**
   * Executes a Socratic debugging query with automatic runtime resilience.
   * If a free OpenRouter model hits a rate limit or transient error, rotates through
   * other free OpenRouter models / Gemini before falling back to MockSocraticProvider.
   */
  public static async generateSocraticHint(
    options: AIRequestOptions,
    preferredType?: string
  ): Promise<AIResponse> {
    const primaryProvider = this.resolveProvider(preferredType);

    try {
      return await primaryProvider.generateSocraticHint(options);
    } catch (err: any) {
      console.error(`[AI FACTORY] Primary provider "${primaryProvider.providerType}" failed:`, err.message);

      // If OpenRouter model failed, try fallback free OpenRouter models (env-pinned / openrouter/free) or Gemini
      if (primaryProvider.providerType === 'openrouter') {
        const triedModels = new Set<string>([options.model?.trim() || primaryProvider.defaultModel]);
        const fallbackOrModels = [
          ...parseEnvOpenRouterFreeModels(),
          'openrouter/free',
        ].filter((m) => !triedModels.has(m));

        for (const altModel of fallbackOrModels.slice(0, 2)) {
          try {
            return await primaryProvider.generateSocraticHint({ ...options, model: altModel });
          } catch {}
        }

        const gemini = this.createProvider('gemini');
        if (gemini.isConfigured) {
          try {
            const res = await gemini.generateSocraticHint({ ...options, model: undefined });
            return { ...res, fallbackUsed: true };
          } catch {}
        }
      }

      // Check if upstream AI provider hit platform quota / rate limit
      if (primaryProvider.providerType !== 'mock' && isPlatformQuotaError(err)) {
        console.warn(`[AI FACTORY] Platform AI API quota hit on provider "${primaryProvider.providerType}".`);
        return {
          reply: `🐹💨 **Hamster Wheel Overheated! (Platform Quota Hit)**\n\nWhoa there! Our server hamster spun the **${primaryProvider.providerType.toUpperCase()}** inference wheel so furiously that the bearings caught fire and we hit our platform AI quota! 🔥\n\n*Rest easy: your personal daily quota is completely safe.* Our DevOps hamsters are currently refilling the token pantry and cooling the GPUs. Please give our overheated hamster a couple of minutes to catch its breath and try again!`,
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
          modelName: options.model?.trim() || primaryProvider.defaultModel,
          provider: primaryProvider.providerType,
          isPlatformQuotaExceeded: true,
          quotaImage: '/images/platform-quota-exceeded.png',
          error: `Platform quota hit: ${err.message}`,
        };
      }

      // If primary wasn't already mock, fall back to mock
      if (primaryProvider.providerType !== 'mock') {
        console.warn('[AI FACTORY] Switching to MockSocraticProvider fallback to preserve candidate flow.');
        const fallbackProvider = this.createProvider('mock');
        const fallbackResponse = await fallbackProvider.generateSocraticHint(options);
        return {
          ...fallbackResponse,
          fallbackUsed: true,
          error: `Primary provider (${primaryProvider.providerType}) failed: ${err.message}`,
        };
      }

      throw err;
    }
  }

  /**
   * Returns a diagnostic list of all supported providers and their configuration status.
   */
  public static getAvailableProviders(): Array<{
    type: AIProviderType;
    name: string;
    isConfigured: boolean;
    defaultModel: string;
  }> {
    const types: AIProviderType[] = ['openrouter', 'gemini', 'groq', 'openai', 'mock'];
    const names: Record<AIProviderType, string> = {
      openrouter: 'OpenRouter (Live Free Models + Env Array)',
      gemini: 'Google Gemini (Flash & Pro)',
      groq: 'Groq (Ultra-Fast LPU Inference)',
      openai: 'OpenAI (GPT-4o Mini)',
      mock: 'RepoHamster Socratic Rule Engine (Local Offline)',
    };

    return types.map((type) => {
      const p = this.createProvider(type);
      return {
        type,
        name: names[type],
        isConfigured: p.isConfigured,
        defaultModel: p.defaultModel,
      };
    });
  }
}
