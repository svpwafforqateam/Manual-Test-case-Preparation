import { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { ChatOpenAI } from "@langchain/openai";
import { ChatAnthropic } from "@langchain/anthropic";
import { RuntimeEnv, hasProviderCredentials } from "./env.js";

export interface LLMClientBundle {
  textModel: BaseChatModel;
  visionModel: BaseChatModel;
  provider: string;
  modelName: string;
  visionModelName: string;
}

/**
 * Creates configured LangChain chat models for the active provider (Gemini, OpenAI, Anthropic).
 * Throws a clear actionable error when API credentials are missing in --mode api.
 */
export function createLLMClients(env: RuntimeEnv): LLMClientBundle {
  if (!hasProviderCredentials(env)) {
    const keyVar =
      env.provider === "gemini"
        ? "GEMINI_API_KEY"
        : env.provider === "openai"
          ? "OPENAI_API_KEY"
          : "ANTHROPIC_API_KEY";
    throw new Error(
      `Missing API key for provider "${env.provider}". Set ${keyVar} in .env, or run with --mode agent (zero API keys required).`,
    );
  }

  switch (env.provider) {
    case "gemini": {
      const textModel = new ChatGoogleGenerativeAI({
        apiKey: env.geminiApiKey,
        model: env.geminiModel,
        temperature: env.temperature,
      });
      const visionModel = new ChatGoogleGenerativeAI({
        apiKey: env.geminiApiKey,
        model: env.geminiVisionModel,
        temperature: 0,
      });
      return {
        textModel,
        visionModel,
        provider: "gemini",
        modelName: env.geminiModel,
        visionModelName: env.geminiVisionModel,
      };
    }

    case "openai": {
      const textModel = new ChatOpenAI({
        apiKey: env.openaiApiKey,
        model: env.openaiModel,
        temperature: env.temperature,
      });
      const visionModel = new ChatOpenAI({
        apiKey: env.openaiApiKey,
        model: env.openaiVisionModel,
        temperature: 0,
      });
      return {
        textModel,
        visionModel,
        provider: "openai",
        modelName: env.openaiModel,
        visionModelName: env.openaiVisionModel,
      };
    }

    case "anthropic": {
      const textModel = new ChatAnthropic({
        apiKey: env.anthropicApiKey,
        model: env.anthropicModel,
        temperature: env.temperature,
      });
      const visionModel = new ChatAnthropic({
        apiKey: env.anthropicApiKey,
        model: env.anthropicVisionModel,
        temperature: 0,
      });
      return {
        textModel,
        visionModel,
        provider: "anthropic",
        modelName: env.anthropicModel,
        visionModelName: env.anthropicVisionModel,
      };
    }
  }
}
