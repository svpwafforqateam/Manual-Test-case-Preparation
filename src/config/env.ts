import dotenv from "dotenv";

dotenv.config();

export type LLMProvider = "gemini" | "openai" | "anthropic";

export interface RuntimeEnv {
  provider: LLMProvider;
  geminiApiKey: string;
  geminiModel: string;
  geminiVisionModel: string;
  openaiApiKey: string;
  openaiModel: string;
  openaiVisionModel: string;
  anthropicApiKey: string;
  anthropicModel: string;
  anthropicVisionModel: string;
  temperature: number;
  maxConcurrency: number;
  maxRepairAttempts: number;
}

export function loadRuntimeEnv(overrides?: Partial<{ provider: LLMProvider }>): RuntimeEnv {
  const rawProvider = (overrides?.provider ?? process.env.LLM_PROVIDER ?? "gemini").toLowerCase();
  const provider: LLMProvider =
    rawProvider === "openai" || rawProvider === "anthropic" ? rawProvider : "gemini";

  return {
    provider,
    geminiApiKey: process.env.GEMINI_API_KEY ?? "",
    geminiModel: process.env.GEMINI_MODEL ?? "gemini-2.5-flash",
    geminiVisionModel: process.env.GEMINI_VISION_MODEL ?? process.env.GEMINI_MODEL ?? "gemini-2.5-flash",
    openaiApiKey: process.env.OPENAI_API_KEY ?? "",
    openaiModel: process.env.OPENAI_MODEL ?? "gpt-4o",
    openaiVisionModel: process.env.OPENAI_VISION_MODEL ?? process.env.OPENAI_MODEL ?? "gpt-4o",
    anthropicApiKey: process.env.ANTHROPIC_API_KEY ?? "",
    anthropicModel: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-20250514",
    anthropicVisionModel:
      process.env.ANTHROPIC_VISION_MODEL ?? process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-20250514",
    temperature: Number(process.env.PIPELINE_TEMPERATURE ?? "0.1"),
    maxConcurrency: Math.max(1, Number(process.env.PIPELINE_MAX_CONCURRENCY ?? "3")),
    maxRepairAttempts: Math.max(0, Number(process.env.PIPELINE_MAX_REPAIR_ATTEMPTS ?? "2")),
  };
}

export function hasProviderCredentials(env: RuntimeEnv): boolean {
  switch (env.provider) {
    case "gemini":
      return env.geminiApiKey.trim().length > 0;
    case "openai":
      return env.openaiApiKey.trim().length > 0;
    case "anthropic":
      return env.anthropicApiKey.trim().length > 0;
  }
}

export function getActiveModelName(env: RuntimeEnv, vision = false): string {
  switch (env.provider) {
    case "gemini":
      return vision ? env.geminiVisionModel : env.geminiModel;
    case "openai":
      return vision ? env.openaiVisionModel : env.openaiModel;
    case "anthropic":
      return vision ? env.anthropicVisionModel : env.anthropicModel;
  }
}
