/**
 * POST /api/staging/generate
 * Body: { kind: 'image' | 'video', prompt: string, params?: Record<string, unknown>, confirm: true }
 *
 * Hard rules:
 *  - Operator password required.
 *  - `confirm: true` MUST be present in body — two-click rule from the UI side.
 *  - Daily cap is reserved BEFORE the MCP call; refunded if the call fails.
 *  - Every call is appended to history regardless of outcome.
 */
import { NextResponse } from 'next/server';
import {
  checkOperatorPassword,
  reserveCap,
  refundCap,
  appendHistory,
  generateWithProvider,
  ProviderId,
} from '../_lib';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Body = {
  provider?: ProviderId;
  kind: 'image' | 'video';
  prompt: string;
  params?: Record<string, unknown>;
  endpoint?: string;
  confirm?: boolean;
};

type MediaPreview = { images: string[]; videos: string[] };

function extractUpstreamError(result: unknown): string | null {
  if (!result || typeof result !== 'object') return null;
  const record = result as Record<string, unknown>;
  if (record.isError !== true) return null;

  const structured =
    record.structuredContent && typeof record.structuredContent === 'object'
      ? (record.structuredContent as Record<string, unknown>)
      : null;
  if (typeof structured?.error === 'string' && structured.error.trim()) {
    return structured.error.trim();
  }

  const content = Array.isArray(record.content) ? record.content : [];
  for (const item of content) {
    if (!item || typeof item !== 'object') continue;
    const text = (item as Record<string, unknown>).text;
    if (typeof text === 'string' && text.trim()) return text.trim();
  }

  return 'Upstream generation failed';
}

function classifyUrl(url: string, contentType?: string | null) {
  const lowerUrl = url.toLowerCase();
  const lowerType = (contentType || '').toLowerCase();
  if (lowerType.startsWith('image/')) return 'image';
  if (lowerType.startsWith('video/')) return 'video';
  if (/\.(png|jpe?g|webp|gif)(\?|$)/i.test(lowerUrl)) return 'image';
  if (/\.(mp4|mov|webm|m3u8)(\?|$)/i.test(lowerUrl)) return 'video';
  return null;
}

function extractMediaPreview(result: unknown): MediaPreview {
  const images = new Set<string>();
  const videos = new Set<string>();
  const raw = JSON.stringify(result);
  const matches = raw.match(/https?:\/\/[^"\s]+/g) || [];

  for (const encoded of matches) {
    const url = encoded.replace(/\\u0026/g, '&').replace(/\\\//g, '/');
    const lower = url.toLowerCase();
    if (
      lower.includes('/assets/') ||
      lower.includes('/preset') ||
      lower.includes('/defaults/') ||
      lower.includes('/example') ||
      lower.includes('/demo')
    ) {
      continue;
    }
    const kind = classifyUrl(url, null);
    if (kind === 'image') images.add(url);
    if (kind === 'video') videos.add(url);
  }

  return {
    images: Array.from(images).slice(0, 8),
    videos: Array.from(videos).slice(0, 4),
  };
}

export async function POST(req: Request) {
  const gate = checkOperatorPassword(req);
  if (!gate.ok) {
    return NextResponse.json({ ok: false, error: gate.error }, { status: gate.status });
  }

  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ ok: false, error: 'bad json' }, { status: 400 });
  }

  const provider = body.provider === 'fal' ? 'fal' : 'higgsfield';

  if (!body.confirm) {
    return NextResponse.json(
      { ok: false, error: 'confirm:true required (two-click rule)' },
      { status: 400 },
    );
  }
  if (body.kind !== 'image' && body.kind !== 'video') {
    return NextResponse.json({ ok: false, error: 'kind must be image|video' }, { status: 400 });
  }
  if (!body.prompt || body.prompt.trim().length < 3) {
    return NextResponse.json({ ok: false, error: 'prompt too short' }, { status: 400 });
  }

  // Reserve a cap slot up front
  const reserve = await reserveCap(body.kind);
  if (!reserve.ok) {
    await appendHistory({
      event: 'generate_blocked_cap',
      kind: body.kind,
      prompt_chars: body.prompt.length,
      reason: reserve.reason,
    });
    return NextResponse.json({ ok: false, error: reserve.reason }, { status: 429 });
  }

  // Issue the generation
  const endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : '';
  const result = await generateWithProvider({
    provider,
    kind: body.kind,
    prompt: body.prompt,
    params: body.params ?? {},
    endpoint,
  });

  if (!result.ok) {
    await refundCap(body.kind);
    await appendHistory({
      event: 'generate_failed',
      provider,
      kind: body.kind,
      endpoint: endpoint || null,
      prompt_chars: body.prompt.length,
      error: result.error.slice(0, 400),
    });
    return NextResponse.json(
      { ok: false, error: result.error.slice(0, 800) },
      { status: 502 },
    );
  }

  const mediaPreview = extractMediaPreview(result.result);
  const resultRecord = result.result && typeof result.result === 'object'
    ? (result.result as Record<string, unknown>)
    : null;
  const upstreamError = extractUpstreamError(result.result);

  if (upstreamError) {
    await refundCap(body.kind);
    await appendHistory({
      event: 'generate_failed_upstream',
      provider,
      kind: body.kind,
      endpoint: endpoint || null,
      prompt_chars: body.prompt.length,
      prompt_preview: body.prompt.trim().slice(0, 80),
      error: upstreamError.slice(0, 400),
      media_preview: mediaPreview,
      result_top_level_keys: resultRecord ? Object.keys(resultRecord).slice(0, 20) : [],
    });
    return NextResponse.json(
      {
        ok: false,
        error: upstreamError.slice(0, 800),
        mediaPreview,
      },
      { status: 502 },
    );
  }

  await appendHistory({
    event: 'generate_issued',
    provider,
    kind: body.kind,
    endpoint: endpoint || null,
    prompt_chars: body.prompt.length,
    prompt_preview: body.prompt.trim().slice(0, 80),
    media_preview: mediaPreview,
    result_top_level_keys: resultRecord ? Object.keys(resultRecord).slice(0, 20) : [],
  });

  return NextResponse.json({
    ok: true,
    provider,
    kind: body.kind,
    endpoint: endpoint || null,
    mediaPreview,
    result: result.result,
  });
}
