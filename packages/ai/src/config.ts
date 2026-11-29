// AI configuration from environment variables (.env.example). Never log the key.
export interface AiConfig {
  readonly enabled: boolean;
  readonly baseUrl: string;
  readonly apiKey: string;
  readonly model: string;
  readonly fallbackModels: readonly string[];
  readonly decisionModel: string;
}

export function aiConfigFromEnv(env: Record<string, string | undefined>): AiConfig {
  const apiKey = (env.CROSSBOARD_AI_API_KEY ?? '').trim();
  const model = (env.CROSSBOARD_AI_MODEL ?? 'google/gemini-2.5-flash-lite').trim();
  return {
    enabled: env.CROSSBOARD_AI_ENABLED !== '0' && apiKey.length > 0,
    baseUrl: (env.CROSSBOARD_AI_BASE_URL ?? 'https://openrouter.ai/api/v1').trim().replace(/\/+$/, ''),
    apiKey,
    model,
    fallbackModels: (env.CROSSBOARD_AI_FALLBACK_MODELS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
    decisionModel: (env.CROSSBOARD_AI_DECISION_MODEL ?? model).trim(),
  };
}

export const isOpenRouter = (c: AiConfig) => /openrouter\.ai/.test(c.baseUrl);
