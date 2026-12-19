// AI 호출은 이 파일 한곳에만 둔다. 제공자를 바꿀 때는 여기(와 환경 변수 RECEIPT_AI)만 본다.
//   local  : 사내 LLM (OpenAI 호환 /chat/completions, qwen3.5:27b). 사내 Wi-Fi에서만 접속되므로
//            Supabase(클라우드)가 아니라 현장 노트북의 scripts/recognize-server.ts 에서 부른다.
//   claude : Anthropic Messages API (개발 기본값, Supabase edge function)
//   openai : OpenAI /chat/completions (예비)
// RECEIPT_AI=local,claude,openai 처럼 여러 개를 적으면 앞에서 실패할 때 다음 AI로 자동 전환한다.
import { buildRequest, parseJsonText, RECEIPT_MODEL, RECEIPT_SCHEMA, scaleBbox, SYSTEM_PROMPT, type ImageInput } from './extract.ts';

export type Box = [number, number, number, number];

/** AI 한 번의 응답. provider는 실제로 답한 AI(예: claude:claude-opus-5-5), bbox는 그 AI의 좌표를 원본 픽셀로 바꾼다. */
export interface Reply {
  text: string;
  provider: string;
  bbox(b: Box, img: ImageInput): Box;
  usage?: { input: number; output: number }; // 토큰 사용량 (비용 추정용)
}

export interface Caller {
  name: string;
  /** 이미지 한 장을 읽고 {"receipts":[...]} JSON 문자열을 돌려준다. feedback이 있으면 재질의. */
  call(img: ImageInput, feedback?: string): Promise<Reply>;
}

/** Anthropic SDK 클라이언트(런타임마다 import 방식이 달라 주입받는다). */
export interface AnthropicLike {
  beta: {
    messages: {
      create(req: never): Promise<{
        content: Array<{ type: string; text?: string }>;
        stop_reason?: string | null;
        usage?: { input_tokens: number; output_tokens: number };
      }>;
    };
  };
}

export function claudeCaller(client: AnthropicLike, model = RECEIPT_MODEL): Caller {
  const name = `claude:${model}`;
  return {
    name,
    async call(img, feedback) {
      const res = await client.beta.messages.create({ ...buildRequest(img, feedback), model } as never);
      if (res.stop_reason === 'refusal') throw new Error('모델이 요청을 거절했습니다');
      const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
      const usage = res.usage && { input: res.usage.input_tokens, output: res.usage.output_tokens };
      return { text, provider: name, usage, bbox: (b, i) => (i.width && i.height ? scaleBbox(b, i.width, i.height) : b) };
    },
  };
}

// ponytail: OpenAI 호환 모델은 원본 픽셀로 준다고 가정하고 이미지 안으로 자르기만 한다. 좌표계가 다르면 여기서 변환.
function clampBox(b: Box, img: ImageInput): Box {
  const W = img.width ?? Infinity;
  const H = img.height ?? Infinity;
  const x = Math.max(0, Math.min(b[0], W));
  const y = Math.max(0, Math.min(b[1], H));
  return [x, y, Math.max(0, Math.min(b[2], W - x)), Math.max(0, Math.min(b[3], H - y))];
}

export interface OpenAiCompatOptions {
  baseUrl: string; // 예: http://192.168.51.238/llm/v1
  apiKey: string;
  model: string; // 예: qwen3.5:27b
  name?: string; // 표시용 (local / openai)
  reasoningEffort?: string; // 사내 LLM은 'none'(생각 끄기). OpenAI는 생략
  timeoutMs?: number;
  serial?: boolean; // 사내 서버처럼 한 번에 1건만 받는 곳
}

let queue: Promise<unknown> = Promise.resolve();
/** 사내 서버는 한 번에 1건만 처리한다: 요청을 줄 세워 하나씩 보낸다. */
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function openAiCompatCaller(o: OpenAiCompatOptions): Caller {
  const url = o.baseUrl.replace(/\/$/, '') + '/chat/completions';
  async function post(body: unknown): Promise<Response> {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), o.timeoutMs ?? 180_000);
    try {
      return await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${o.apiKey}` },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
    } finally {
      clearTimeout(t);
    }
  }
  const name = `${o.name ?? 'openai-compat'}:${o.model}`;
  return {
    name,
    call: (img, feedback) =>
      (o.serial ? serial : (fn: () => Promise<Reply>) => fn())(async () => {
        const text = `${img.width && img.height ? `이미지 크기: ${img.width}x${img.height} 픽셀. ` : ''}이 이미지의 영수증을 모두 찾아 JSON으로만 답하세요.` + (feedback ? `\n\n${feedback}` : '');
        const body = {
          model: o.model,
          ...(o.reasoningEffort ? { reasoning_effort: o.reasoningEffort } : {}),
          response_format: { type: 'json_schema', json_schema: { name: 'receipts', strict: true, schema: RECEIPT_SCHEMA } },
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            {
              role: 'user',
              content: [
                { type: 'image_url', image_url: { url: `data:${img.mediaType};base64,${img.base64}` } },
                { type: 'text', text },
              ],
            },
          ],
        };
        let res = await post(body);
        if (res.status === 400) {
          // 서버가 json_schema를 받지 않으면 형식 지정 없이 다시 보낸다 (프롬프트로 JSON 요청).
          res = await post({ ...body, response_format: undefined });
        }
        if (res.status >= 500 || res.status === 429) {
          await sleep(4000); // 바로 재전송하지 않고 기다린다 (안내문 4항)
          res = await post(body);
        }
        if (!res.ok) throw new Error(`${o.name ?? 'LLM'} 오류 ${res.status}: ${(await res.text()).slice(0, 200)}`);
        const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }>; usage?: { prompt_tokens: number; completion_tokens: number } };
        const usage = json.usage && { input: json.usage.prompt_tokens, output: json.usage.completion_tokens };
        return { text: json.choices?.[0]?.message?.content ?? '', provider: name, usage, bbox: clampBox };
      }),
  };
}

/** 앞의 AI가 실패하면(접속 불가·시간 초과·오류 응답·JSON 형식 오류) 다음 AI로 넘어간다. */
export function fallbackCaller(callers: Caller[]): Caller {
  return {
    name: callers.map((c) => c.name).join('>'),
    async call(img, feedback) {
      const errors: string[] = [];
      for (const c of callers) {
        try {
          const reply = await c.call(img, feedback);
          const json = parseJsonText(reply.text) as { receipts?: unknown };
          if (!Array.isArray(json.receipts)) throw new Error('receipts 배열이 없는 JSON');
          return reply;
        } catch (e) {
          errors.push(`${c.name}: ${(e as Error).message}`);
        }
      }
      throw new Error(`모든 AI 호출 실패 — ${errors.join(' / ')}`);
    },
  };
}

/**
 * 환경 변수로 제공자를 고른다. RECEIPT_AI 순서대로 시도한다 (기본 "claude").
 *   local  → LLM_KEY, LLM_BASE_URL (기본 http://192.168.51.238/llm/v1), LLM_MODEL (기본 qwen3.5:27b)
 *   claude → ANTHROPIC_API_KEY, RECEIPT_MODEL (기본 claude-opus-5-5)
 *   openai → OPENAI_API_KEY, OPENAI_MODEL (기본 gpt-5.1), OPENAI_BASE_URL
 * 키가 없는 제공자는 목록에서 빠진다.
 */
export function callerFromEnv(env: Record<string, string | undefined>, makeAnthropic: () => AnthropicLike): Caller {
  const order = (env.RECEIPT_AI ?? 'claude').split(',').map((s) => s.trim()).filter(Boolean);
  const callers: Caller[] = [];
  for (const p of order) {
    if (p === 'local' && env.LLM_KEY) {
      callers.push(openAiCompatCaller({ name: 'local', baseUrl: env.LLM_BASE_URL || 'http://192.168.51.238/llm/v1', apiKey: env.LLM_KEY, model: env.LLM_MODEL || 'qwen3.5:27b', reasoningEffort: 'none', serial: true }));
    } else if (p === 'claude' && env.ANTHROPIC_API_KEY) {
      callers.push(claudeCaller(makeAnthropic(), env.RECEIPT_MODEL || RECEIPT_MODEL));
    } else if (p === 'openai' && env.OPENAI_API_KEY) {
      callers.push(openAiCompatCaller({ name: 'openai', baseUrl: env.OPENAI_BASE_URL || 'https://api.openai.com/v1', apiKey: env.OPENAI_API_KEY, model: env.OPENAI_MODEL || 'gpt-5.1' }));
    }
  }
  if (!callers.length) throw new Error(`사용할 수 있는 AI가 없습니다. RECEIPT_AI=${order.join(',')} 에 맞는 키(LLM_KEY / ANTHROPIC_API_KEY / OPENAI_API_KEY)를 넣어 주세요.`)
  return fallbackCaller(callers);
}
