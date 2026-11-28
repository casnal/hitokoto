// Calls to Claude. The API key lives only in this browser; requests go straight to the Claude API.
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";

// The page forbids eval-style code (Content-Security-Policy), so tell zod not to try it.
z.config({ jitless: true });

// Prices are USD per million tokens, used only for the rough spend estimate in Settings.
export type ModelKey = "haiku" | "opus";
export const MODELS: Record<ModelKey, { id: string; label: string; inUsd: number; outUsd: number }> = {
  haiku: { id: "claude-haiku-5-5", label: "Haiku 5.5（速い・安い）", inUsd: 0.1, outUsd: 0.5 },
  opus: { id: "claude-opus-5-5", label: "Opus 5.5（ていねい）", inUsd: 4, outUsd: 20 },
};

export const CATS = ["言えなかった", "語順", "時制", "動詞の形", "冠詞・複数形", "前置詞", "単語えらび", "不自然な言い方", "発音"];

const Hint = z.object({ en: z.string(), ja: z.string() });
export const ChatSchema = z.object({
  scene_ja: z.string(),
  goal_ja: z.string(),
  partner_name: z.string(),
  partner_ja: z.string(),
  reply_en: z.string(),
  reply_ja: z.string(),
  hints: z.array(Hint),
  goal_done: z.boolean(),
});
export const ReviewSchema = z.object({
  summary_ja: z.string(),
  good_ja: z.array(z.string()),
  mistakes: z.array(z.object({
    said: z.string(),
    correct: z.string(),
    ja: z.string(),
    reason_ja: z.string(),
    category: z.enum(CATS),
  })),
  new_facts_ja: z.array(z.string()),
  recap_ja: z.string(),
  partner_memory_en: z.array(z.string()),
  retries: z.array(z.object({ index: z.number(), status: z.enum(["ok", "again", "not_used"]) })),
  stories: z.array(z.object({ index: z.number(), status: z.enum(["told", "partly", "not_told"]) })),
});
export const PlanSchema = z.object({
  course: z.array(z.object({ title_ja: z.string(), goal_ja: z.string(), situation_en: z.string() })),
  sentences: z.array(z.object({ en: z.string(), ja: z.string(), step: z.number() })),
});
export const ScenePrepSchema = z.object({
  title_ja: z.string(),
  goal_ja: z.string(),
  situation_en: z.string(),
  sentences: z.array(z.object({ en: z.string(), ja: z.string() })),
});
export const FixSchema = z.object({ en: z.string(), ja: z.string(), fact_ja: z.string() });
export const CEFR = ["A1未満", "A1", "A2", "B1", "B2以上"] as const;
export const CheckSchema = z.object({
  convey: z.number(), grammar: z.number(), vocab: z.number(),
  cefr: z.enum(CEFR),
  can_ja: z.array(z.string()), next_ja: z.array(z.string()),
  summary_ja: z.string(), notes_ja: z.array(z.string()),
});
export const SoundSchema = z.object({
  sounds: z.array(z.object({ label_ja: z.string(), examples: z.array(z.string()), tip_ja: z.string(), drill: z.array(z.object({ en: z.string(), ja: z.string() })) })),
});
export const EpisodeSchema = z.object({
  title_ja: z.string(),
  tags: z.array(z.enum(["自己紹介", "仕事", "雑談", "旅行", "趣味", "家族・くらし"])),
  one_line: z.object({ en: z.string(), ja: z.string() }),
  story: z.array(z.object({ en: z.string(), ja: z.string() })),
  keywords: z.array(z.string()),
  questions: z.array(z.object({ q_en: z.string(), q_ja: z.string(), a_en: z.string(), a_ja: z.string() })),
  facts_ja: z.array(z.string()),
});
export const RetellSchema = z.object({ conveyed: z.boolean(), got_ja: z.array(z.string()), missing_ja: z.array(z.string()), note_ja: z.string() });
export const QuizSchema = z.object({ ok: z.boolean(), note_ja: z.string() });
export const PingSchema = z.object({ ok: z.boolean() });

export type AiErrorCode = "no_key" | "cancelled" | "auth" | "permission" | "rate" | "bad_request" | "network" | "server" | "api" | "refusal" | "truncated" | "bad_output";
export class AiError extends Error {
  code: AiErrorCode; detail: string;
  constructor(code: AiErrorCode, detail?: string) { super(code); this.code = code; this.detail = detail || ""; }
}
export type Message = { role: "user" | "assistant"; content: string | unknown[] };
export interface AskOpts<T extends z.ZodType> {
  apiKey: string; model: ModelKey; system: string; messages: Message[]; schema: T;
  effort?: "low" | "medium" | "high"; maxTokens?: number; signal?: AbortSignal;
  onUsage?: (model: ModelKey, inTok: number, outTok: number) => void;
}

let client: Anthropic | null = null, clientKey = "";
function getClient(apiKey: string): Anthropic {
  if (!client || clientKey !== apiKey) {
    // This is a personal app: the key is typed in by its owner and kept on their own device.
    client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
    clientKey = apiKey;
  }
  return client;
}

/**
 * One structured request. Returns { data, content } where `content` is the assistant
 * content to append to the conversation unchanged.
 */
export async function askJSON<T extends z.ZodType>({ apiKey, model, system, messages, schema, effort = "low", maxTokens = 4000, signal, onUsage }: AskOpts<T>): Promise<{ data: z.infer<T>; content: unknown[] }> {
  if (!apiKey) throw new AiError("no_key");
  const m = MODELS[model] || MODELS.haiku;
  const c = getClient(apiKey);
  let res: any;   // the two SDK calls return differently typed messages; only shared fields are read below
  const msgs = messages as any;
  try {
    if (model === "opus") {
      // Opus can decline a request on a safety check; let the API retry on its default fallback model.
      res = await c.beta.messages.parse({
        model: m.id, max_tokens: maxTokens, system, messages: msgs,
        output_config: { effort, format: betaZodOutputFormat(schema) },
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      }, { signal });
    } else {
      res = await c.messages.parse({
        model: m.id, max_tokens: maxTokens, system, messages: msgs,
        output_config: { effort, format: zodOutputFormat(schema) },
      }, { signal });
    }
  } catch (e: any) {
    if (e instanceof Anthropic.APIUserAbortError) throw new AiError("cancelled");
    if (e instanceof Anthropic.AuthenticationError) throw new AiError("auth");
    if (e instanceof Anthropic.PermissionDeniedError) throw new AiError("permission", e.message);
    if (e instanceof Anthropic.RateLimitError) throw new AiError("rate");
    if (e instanceof Anthropic.BadRequestError) throw new AiError("bad_request", e.message);
    if (e instanceof Anthropic.APIConnectionError) throw new AiError("network");
    if (e instanceof Anthropic.APIError) throw new AiError(e.status >= 500 ? "server" : "api", e.message);
    throw new AiError("bad_output", e && e.message);
  }
  if (onUsage && res.usage) {
    const u = res.usage;
    onUsage(model, (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0), u.output_tokens || 0);
  }
  if (res.stop_reason === "refusal") throw new AiError("refusal");
  if (res.stop_reason === "max_tokens") throw new AiError("truncated");
  if (res.parsed_output == null) throw new AiError("bad_output");
  return { data: res.parsed_output as z.infer<T>, content: (res.content as any[]).map(plainBlock) };
}

// The SDK attaches the parsed value to text blocks; send back only the fields the API defines.
function plainBlock(b: any): unknown {
  if (b.type === "text") return { type: "text", text: b.text };
  if (b.type === "thinking") return { type: "thinking", thinking: b.thinking, signature: b.signature };
  if (b.type === "redacted_thinking") return { type: "redacted_thinking", data: b.data };
  return b;
}

export type ChatReply = z.infer<typeof ChatSchema>;
export type ReviewReply = z.infer<typeof ReviewSchema>;
