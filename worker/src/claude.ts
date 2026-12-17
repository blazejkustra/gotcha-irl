import Anthropic from '@anthropic-ai/sdk';
import {
  FALLBACK_RATING,
  RatingSchema,
  parseModelText,
  type ModelOutput,
  type RateRequest,
  type RateResponse,
} from '../../shared/rating';
import { upstreamError } from './http';
import { MODEL_OUTPUT_JSON_SCHEMA } from './outputSchema';
import { CORRECTION_INSTRUCTION, SYSTEM_PROMPT, USER_INSTRUCTION } from './prompt';

type MessageParam = Anthropic.Beta.BetaMessageParam;
type Message = Anthropic.Beta.BetaMessage;
type Frame = RateRequest['frames'][number];

export const MODEL = 'claude-sonnet-5-5';
const MAX_TOKENS = 4096;
const REQUEST_TIMEOUT_MS = 60_000;

export interface RaterOptions {
  apiKey: string;
  fetch: typeof fetch;
}

export async function rateFrames(frames: Frame[], options: RaterOptions): Promise<RateResponse> {
  const client = new Anthropic({
    apiKey: options.apiKey,
    fetch: options.fetch,
    maxRetries: 1,
    timeout: REQUEST_TIMEOUT_MS,
  });
  const messages: MessageParam[] = [{ role: 'user', content: [...frames.map(imageBlock), { type: 'text', text: USER_INSTRUCTION }] }];

  const first = await requestRating(client, messages);
  if (first.stop_reason === 'refusal') return toRateResponse(null);
  const firstOutput = readModelOutput(first);
  if (firstOutput) return toRateResponse(firstOutput);

  messages.push({ role: 'assistant', content: first.content }, { role: 'user', content: CORRECTION_INSTRUCTION });
  const second = await requestRating(client, messages);
  return toRateResponse(second.stop_reason === 'refusal' ? null : readModelOutput(second));
}

function imageBlock(frame: Frame): Anthropic.Beta.BetaImageBlockParam {
  return { type: 'image', source: { type: 'base64', media_type: frame.mediaType, data: frame.data } };
}

async function requestRating(client: Anthropic, messages: MessageParam[]): Promise<Message> {
  try {
    const message = await client.beta.messages.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
      output_config: { effort: 'low', format: { type: 'json_schema', schema: MODEL_OUTPUT_JSON_SCHEMA } },
      messages,
    });
    logUsage(message);
    return message;
  } catch (error) {
    if (error instanceof Anthropic.APIError) {
      console.error('anthropic request failed', { status: error.status ?? 'network', requestId: error.requestID });
      throw upstreamError('The rating service is unavailable. Try again shortly.');
    }
    throw error;
  }
}

function logUsage({ model, stop_reason, usage }: Message): void {
  console.log('anthropic usage', {
    model,
    stopReason: stop_reason,
    input: usage.input_tokens,
    output: usage.output_tokens,
    cacheRead: usage.cache_read_input_tokens,
    cacheWrite: usage.cache_creation_input_tokens,
  });
}

export function readModelOutput(message: Pick<Message, 'content'>): ModelOutput | null {
  const text = message.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('');
  const output = parseModelText(text);
  if (output?.subject !== 'object') return output;
  const cleaned = RatingSchema.safeParse({ ...output.rating, flavorText: withoutDashes(output.rating.flavorText) });
  return cleaned.success ? { subject: 'object', rating: cleaned.data } : null;
}

function withoutDashes(text: string): string {
  return text.replace(/\s*\u2014\s*/g, ', ');
}

export function toRateResponse(output: ModelOutput | null): RateResponse {
  if (output?.subject === 'object') return { status: 'rated', rating: output.rating };
  if (output?.subject === 'person') return { status: 'person' };
  return { status: 'fallback', rating: FALLBACK_RATING };
}
