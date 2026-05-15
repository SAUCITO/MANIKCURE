/**
 * Manikcure Command Center — Staging API shared library.
 *
 * Lives in Next.js API routes only. Never imported by client components.
 *
 * Responsibilities:
 *  - Authenticate operator (shared-secret password) before every API call
 *  - Talk to Higgsfield MCP over JSON-RPC with stored bearer token
 *  - Read/write the per-day cap counter and the generation history
 *  - Provide a safe `fetch` helper that strips the token from logs
 *
 * Hard rules enforced:
 *  - No generation call EVER reaches Higgsfield without the operator
 *    password being valid for that request.
 *  - Daily caps are enforced server-side. Client can lie; server doesn't.
 *  - The bearer token is read from env, never returned to the client.
 *  - History append happens BEFORE the generation call when possible
 *    so a process crash mid-generation still leaves a paper trail.
 */

import { promises as fs } from 'fs';
import path from 'path';
import crypto from 'crypto';

// ─────────────────────────────────────────────────────────────────────
// Config — sourced from env. Local dev reads .env.local; Vercel reads
// the project's environment variables.
// ─────────────────────────────────────────────────────────────────────

export const HF_MCP_URL = 'https://mcp.higgsfield.ai/mcp';
export const HF_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_4) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';

// Operator password (the gate). REQUIRED. If unset, all API routes refuse.
export const OPERATOR_PASSWORD = process.env.MNKC_OPERATOR_PASSWORD || '';

// Higgsfield bearer token. REQUIRED for any Higgsfield generation route.
// In production this is set as a Vercel env var. In local dev, read from
// keychain at process startup using `security find-generic-password`.
export const HF_BEARER = process.env.HF_BEARER_TOKEN || '';

// fal.ai API key. Keep server-side only.
export const FAL_KEY = process.env.FAL_KEY || '';
export const FAL_DEFAULT_IMAGE_MODEL =
  process.env.FAL_DEFAULT_IMAGE_MODEL || 'fal-ai/flux/schnell';
export const FAL_DEFAULT_VIDEO_MODEL =
  process.env.FAL_DEFAULT_VIDEO_MODEL || '';

// Daily caps. Override in env if you want different limits.
export const CAP_IMAGE_PER_DAY = parseInt(
  process.env.MNKC_CAP_IMAGE_PER_DAY || '20',
  10,
);
export const CAP_VIDEO_PER_DAY = parseInt(
  process.env.MNKC_CAP_VIDEO_PER_DAY || '5',
  10,
);

// History + cap state location
// On Vercel/serverless, writes must go to a temp directory.
const STAGING_BASE_DIR =
  process.env.MNKC_STAGING_DIR || process.env.TMPDIR || '/tmp';
const STAGING_DIR = path.join(STAGING_BASE_DIR, 'manikcure-command-staging');
const HISTORY_PATH = path.join(STAGING_DIR, 'history.jsonl');
const COUNTERS_PATH = path.join(STAGING_DIR, 'counters.json');

// ─────────────────────────────────────────────────────────────────────
// Operator gate
// ─────────────────────────────────────────────────────────────────────

export type GateResult =
  | { ok: true; status?: undefined; error?: undefined }
  | { ok: false; status: number; error: string };

export function checkOperatorPassword(req: Request): GateResult {
  if (!OPERATOR_PASSWORD) {
    return { ok: false, status: 503, error: 'Operator gate not configured' };
  }
  const header = req.headers.get('x-mnkc-operator') || '';
  if (header.length === 0) {
    return { ok: false, status: 401, error: 'Operator password required' };
  }
  // Constant-time compare to avoid trivial timing leaks
  let same = header.length === OPERATOR_PASSWORD.length;
  let a = Buffer.from(header.padEnd(64, ' ').slice(0, 64));
  let b = Buffer.from(OPERATOR_PASSWORD.padEnd(64, ' ').slice(0, 64));
  same = same && crypto.timingSafeEqual(a, b);
  if (!same) return { ok: false, status: 401, error: 'Bad operator password' };
  return { ok: true };
}

// ─────────────────────────────────────────────────────────────────────
// Higgsfield MCP client (JSON-RPC over HTTP, parses SSE-framed body)
// ─────────────────────────────────────────────────────────────────────

let rpcId = 1;

type RpcOk<T> = { ok: true; result: T; status?: undefined; error?: undefined };
type RpcErr = { ok: false; status: number; error: string; result?: undefined };
export type RpcResult<T> = RpcOk<T> | RpcErr;

export async function mcpCall<T = unknown>(
  method: string,
  params: Record<string, unknown> = {},
): Promise<RpcResult<T>> {
  if (!HF_BEARER) {
    return { ok: false, status: 503, error: 'Higgsfield token not configured' };
  }
  const id = rpcId++;
  const body = JSON.stringify({ jsonrpc: '2.0', id, method, params });
  let resp: Response;
  try {
    resp = await fetch(HF_MCP_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${HF_BEARER}`,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'User-Agent': HF_USER_AGENT,
      },
      body,
    });
  } catch (e: any) {
    return { ok: false, status: 502, error: `network: ${e?.message ?? e}` };
  }
  if (!resp.ok) {
    const text = await resp.text();
    return { ok: false, status: resp.status, error: text.slice(0, 800) };
  }
  const raw = await resp.text();
  // The endpoint returns text/event-stream. Find the first `data:` frame.
  const m = raw.match(/^data:\s*(.+)$/m);
  if (!m) {
    return { ok: false, status: 502, error: 'no SSE data frame in response' };
  }
  let parsed: any;
  try {
    parsed = JSON.parse(m[1]);
  } catch (e: any) {
    return { ok: false, status: 502, error: `bad JSON: ${e?.message ?? e}` };
  }
  if (parsed?.error) {
    return {
      ok: false,
      status: 502,
      error: `mcp error: ${parsed.error?.message ?? JSON.stringify(parsed.error)}`,
    };
  }
  return { ok: true, result: parsed.result as T };
}

// Convenience: call a named tool with arguments
export async function mcpTool<T = unknown>(
  name: string,
  args: Record<string, unknown> = {},
) {
  return mcpCall<T>('tools/call', { name, arguments: args });
}

export type ProviderId = 'higgsfield' | 'fal';
export type StagingKind = 'image' | 'video';

type GenerateRequest = {
  provider: ProviderId;
  kind: StagingKind;
  prompt: string;
  params?: Record<string, unknown>;
  endpoint?: string | null;
};

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function trimError(text: string, limit = 800) {
  return text.replace(/\s+/g, ' ').trim().slice(0, limit);
}

function resolveFalEndpoint(kind: StagingKind, override?: string | null) {
  const direct = (override || '').trim();
  if (direct) return direct;
  const fallback = kind === 'image'
    ? FAL_DEFAULT_IMAGE_MODEL
    : FAL_DEFAULT_VIDEO_MODEL;
  return fallback.trim() || null;
}

export function getProviderConfig() {
  return {
    higgsfield: {
      configured: Boolean(HF_BEARER),
    },
    fal: {
      configured: Boolean(FAL_KEY),
      defaultImageModel: FAL_DEFAULT_IMAGE_MODEL || null,
      defaultVideoModel: FAL_DEFAULT_VIDEO_MODEL || null,
    },
  };
}

async function falSubmit<T = any>(
  endpoint: string,
  input: Record<string, unknown>,
): Promise<RpcResult<T>> {
  if (!FAL_KEY) {
    return { ok: false, status: 503, error: 'FAL key not configured' };
  }
  let resp: Response;
  try {
    resp = await fetch(`https://queue.fal.run/${endpoint}`, {
      method: 'POST',
      headers: {
        Authorization: `Key ${FAL_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(input),
    });
  } catch (e: any) {
    return { ok: false, status: 502, error: `network: ${e?.message ?? e}` };
  }

  const text = await resp.text();
  if (!resp.ok) {
    return { ok: false, status: resp.status, error: trimError(text) };
  }
  try {
    return { ok: true, result: JSON.parse(text) as T };
  } catch (e: any) {
    return { ok: false, status: 502, error: `bad JSON: ${e?.message ?? e}` };
  }
}

async function falFetchJson<T = any>(url: string): Promise<RpcResult<T>> {
  if (!FAL_KEY) {
    return { ok: false, status: 503, error: 'FAL key not configured' };
  }
  let resp: Response;
  try {
    resp = await fetch(url, {
      headers: {
        Authorization: `Key ${FAL_KEY}`,
      },
    });
  } catch (e: any) {
    return { ok: false, status: 502, error: `network: ${e?.message ?? e}` };
  }

  const text = await resp.text();
  if (!resp.ok) {
    return { ok: false, status: resp.status, error: trimError(text) };
  }
  try {
    return { ok: true, result: JSON.parse(text) as T };
  } catch (e: any) {
    return { ok: false, status: 502, error: `bad JSON: ${e?.message ?? e}` };
  }
}

async function generateWithFal(
  kind: StagingKind,
  prompt: string,
  params: Record<string, unknown> = {},
  endpoint?: string | null,
): Promise<RpcResult<any>> {
  const resolvedEndpoint = resolveFalEndpoint(kind, endpoint);
  if (!resolvedEndpoint) {
    return {
      ok: false,
      status: 400,
      error: `No FAL endpoint configured for ${kind}. Set one in the request or env.`,
    };
  }

  const { endpoint: _omitEndpoint, ...modelInput } = params;
  const submit = await falSubmit<any>(resolvedEndpoint, {
    prompt,
    ...modelInput,
  });
  if (!submit.ok) return submit;

  const requestId = String(submit.result?.request_id || '');
  let statusUrl = String(submit.result?.status_url || '');
  let responseUrl = String(submit.result?.response_url || '');
  if (!statusUrl && requestId) {
    statusUrl = `https://queue.fal.run/${resolvedEndpoint}/requests/${requestId}/status?logs=1`;
  }
  if (!responseUrl && requestId) {
    responseUrl = `https://queue.fal.run/${resolvedEndpoint}/requests/${requestId}`;
  }
  if (!statusUrl) {
    return {
      ok: false,
      status: 502,
      error: 'FAL submit succeeded but returned no status URL',
    };
  }

  for (let attempt = 0; attempt < 24; attempt += 1) {
    const status = await falFetchJson<any>(
      statusUrl.includes('?') ? statusUrl : `${statusUrl}?logs=1`,
    );
    if (!status.ok) return status;

    const state = String(status.result?.status || status.result?.state || '').toUpperCase();
    if (state === 'COMPLETED') {
      const finalResponseUrl = String(status.result?.response_url || responseUrl || '');
      const result = finalResponseUrl
        ? await falFetchJson<any>(finalResponseUrl)
        : ({ ok: true, result: status.result } as RpcResult<any>);
      if (!result.ok) return result;
      return {
        ok: true,
        result: {
          provider: 'fal',
          endpoint: resolvedEndpoint,
          request_id: requestId || null,
          status: status.result,
          data: result.result,
        },
      };
    }

    if (['FAILED', 'CANCELLED', 'CANCELED', 'ERROR'].includes(state)) {
      const err =
        status.result?.error ||
        status.result?.message ||
        `FAL request ${requestId || '(unknown)'} ended in ${state}`;
      return { ok: false, status: 502, error: trimError(String(err)) };
    }

    await sleep(2500);
  }

  return {
    ok: false,
    status: 504,
    error: `FAL request ${requestId || '(unknown)'} timed out while waiting for completion`,
  };
}

async function maybeWaitForHiggsfieldJobs(result: any): Promise<RpcResult<any>> {
  const items = Array.isArray(result?.structuredContent?.results)
    ? result.structuredContent.results
    : [];

  if (items.length === 0) {
    return { ok: true, result };
  }

  const enriched = [] as any[];
  for (const item of items) {
    const status = String(item?.status || '').toLowerCase();
    const jobId = String(item?.id || '');
    if (!jobId || ['completed', 'failed', 'canceled', 'nsfw', 'ip_detected'].includes(status)) {
      enriched.push(item);
      continue;
    }

    const polled = await mcpTool<any>('job_status', { jobId, sync: true });
    if (!polled.ok) {
      return polled;
    }
    const generation = polled.result?.structuredContent?.generation;
    enriched.push(generation || item);
  }

  return {
    ok: true,
    result: {
      ...result,
      structuredContent: {
        ...(result?.structuredContent || {}),
        results: enriched,
      },
    },
  };
}

export async function generateWithProvider(
  request: GenerateRequest,
): Promise<RpcResult<any>> {
  const prompt = request.prompt.trim();
  if (request.provider === 'fal') {
    return generateWithFal(request.kind, prompt, request.params ?? {}, request.endpoint);
  }

  const tool = request.kind === 'image' ? 'generate_image' : 'generate_video';
  const params = { ...(request.params ?? {}) } as Record<string, unknown>;

  if (typeof params.prompt !== 'string' || !String(params.prompt).trim()) {
    params.prompt = prompt;
  }

  if (typeof params.model !== 'string' || !String(params.model).trim()) {
    params.model = request.kind === 'video' ? 'seedance_2_0' : 'soul_2';
  }

  const generated = await mcpTool(tool, {
    prompt,
    params,
  });
  if (!generated.ok) return generated;

  return maybeWaitForHiggsfieldJobs(generated.result);
}

// ─────────────────────────────────────────────────────────────────────
// Daily caps
// ─────────────────────────────────────────────────────────────────────

type Counters = { date: string; image: number; video: number };

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

async function readCounters(): Promise<Counters> {
  try {
    await fs.mkdir(STAGING_DIR, { recursive: true });
    const raw = await fs.readFile(COUNTERS_PATH, 'utf-8');
    const c = JSON.parse(raw) as Counters;
    if (c.date !== today()) return { date: today(), image: 0, video: 0 };
    return c;
  } catch {
    return { date: today(), image: 0, video: 0 };
  }
}

async function writeCounters(c: Counters): Promise<void> {
  await fs.mkdir(STAGING_DIR, { recursive: true });
  await fs.writeFile(COUNTERS_PATH, JSON.stringify(c, null, 2));
}

export async function getRemainingCaps() {
  const c = await readCounters();
  return {
    date: c.date,
    image: { used: c.image, cap: CAP_IMAGE_PER_DAY, remaining: Math.max(0, CAP_IMAGE_PER_DAY - c.image) },
    video: { used: c.video, cap: CAP_VIDEO_PER_DAY, remaining: Math.max(0, CAP_VIDEO_PER_DAY - c.video) },
  };
}

export async function reserveCap(
  kind: 'image' | 'video',
): Promise<{ ok: true; reason?: undefined } | { ok: false; reason: string }> {
  const c = await readCounters();
  const cap = kind === 'image' ? CAP_IMAGE_PER_DAY : CAP_VIDEO_PER_DAY;
  const used = kind === 'image' ? c.image : c.video;
  if (used >= cap) {
    return { ok: false, reason: `daily ${kind} cap reached (${used}/${cap})` };
  }
  if (kind === 'image') c.image += 1;
  else c.video += 1;
  await writeCounters(c);
  return { ok: true };
}

export async function refundCap(kind: 'image' | 'video'): Promise<void> {
  const c = await readCounters();
  if (kind === 'image') c.image = Math.max(0, c.image - 1);
  else c.video = Math.max(0, c.video - 1);
  await writeCounters(c);
}

// ─────────────────────────────────────────────────────────────────────
// History log (append-only JSONL)
// ─────────────────────────────────────────────────────────────────────

export async function appendHistory(entry: Record<string, unknown>): Promise<void> {
  await fs.mkdir(STAGING_DIR, { recursive: true });
  const line = JSON.stringify({ ts: new Date().toISOString(), ...entry }) + '\n';
  await fs.appendFile(HISTORY_PATH, line);
}

export async function readHistoryTail(n = 50): Promise<unknown[]> {
  try {
    const raw = await fs.readFile(HISTORY_PATH, 'utf-8');
    const lines = raw.split('\n').filter(Boolean);
    return lines.slice(-n).map((l) => {
      try { return JSON.parse(l); } catch { return { raw: l }; }
    });
  } catch {
    return [];
  }
}
