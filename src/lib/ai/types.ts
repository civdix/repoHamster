export type AIProviderType = 'groq' | 'gemini' | 'openrouter' | 'openai' | 'mock';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AIRequestOptions {
  assignmentTitle: string;
  language: string;
  framework: string;
  userMessage: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  maxOutputTokens?: number;
  temperature?: number;
  repoUrl?: string;
  baseBranch?: string;
  publicTestInfo?: string;
  model?: string;
}

export interface AIResponse {
  reply: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  modelName: string;
  provider: AIProviderType;
  fallbackUsed?: boolean;
  error?: string;
  isPlatformQuotaExceeded?: boolean;
  quotaImage?: string;
}

export interface IAIProvider {
  readonly providerType: AIProviderType;
  readonly isConfigured: boolean;
  readonly defaultModel: string;
  generateSocraticHint(options: AIRequestOptions): Promise<AIResponse>;
}
