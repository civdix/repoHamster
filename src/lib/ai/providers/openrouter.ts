import { BaseAIProvider } from './base';
import type { IAIProvider, AIProviderType, AIRequestOptions, AIResponse } from '../types';
import { parseEnvOpenRouterFreeModels } from '../openrouter-models';

export class OpenRouterProvider extends BaseAIProvider implements IAIProvider {
  readonly providerType: AIProviderType = 'openrouter';
  readonly defaultModel: string;
  private apiKey: string;
  private endpoint = 'https://openrouter.ai/api/v1/chat/completions';

  constructor(apiKey?: string, model?: string) {
    super();
    this.apiKey = apiKey || process.env.OPENROUTER_API_KEY || '';
    const envPinned = parseEnvOpenRouterFreeModels();
    this.defaultModel =
      model ||
      process.env.OPENROUTER_MODEL ||
      envPinned[0] ||
      'openrouter/free';
  }

  get isConfigured(): boolean {
    return Boolean(this.apiKey && this.apiKey.trim().length > 0);
  }

  async generateSocraticHint(options: AIRequestOptions): Promise<AIResponse> {
    if (!this.isConfigured) {
      throw new Error('OpenRouterProvider: OPENROUTER_API_KEY is not configured.');
    }

    const systemPrompt = this.buildSystemPrompt(options);
    const messages = [
      { role: 'system', content: systemPrompt },
      ...(options.history || []).map((h) => ({ role: h.role, content: h.content })),
      { role: 'user', content: options.userMessage },
    ];

    const maxTokens =
      options.maxOutputTokens ||
      parseInt(process.env.DEFAULT_AI_MAX_OUTPUT_TOKENS || '600', 10);
    const temperature = options.temperature ?? 0.6;
    const selectedModel = options.model?.trim() || this.defaultModel;

    const response = await fetch(this.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
        'HTTP-Referer': process.env.NEXTAUTH_URL || 'https://repohamster.com',
        'X-Title': 'RepoHamster',
      },
      body: JSON.stringify({
        model: selectedModel,
        messages,
        max_tokens: maxTokens,
        temperature,
      }),
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      const err: any = new Error(
        `OpenRouter API error (${response.status}): ${errBody || response.statusText}`
      );
      err.status = response.status;
      err.statusCode = response.status;
      throw err;
    }

    const data = await response.json();
    const reply = (data.choices?.[0]?.message?.content || '').trim();
    if (!reply) {
      throw new Error(`OpenRouterProvider: Model "${selectedModel}" returned an empty response.`);
    }
    const promptTokens =
      data.usage?.prompt_tokens ?? this.estimateTokens(options.userMessage);
    const completionTokens =
      data.usage?.completion_tokens ?? this.estimateTokens(reply);
    const totalTokens =
      data.usage?.total_tokens ?? promptTokens + completionTokens;

    return {
      reply,
      promptTokens,
      completionTokens,
      totalTokens,
      modelName: data.model || selectedModel,
      provider: 'openrouter',
    };
  }
}
