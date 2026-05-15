'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';

type Kind = 'image' | 'video';
type Provider = 'higgsfield' | 'fal';

type Caps = {
  date: string;
  image: { used: number; cap: number; remaining: number };
  video: { used: number; cap: number; remaining: number };
};

type ProviderStatus = {
  configured: boolean;
  defaultImageModel?: string | null;
  defaultVideoModel?: string | null;
};

type Providers = {
  higgsfield?: ProviderStatus;
  fal?: ProviderStatus;
};

type MediaPreview = {
  images: string[];
  videos: string[];
};

type BalanceSummary = {
  credits?: number;
  plan?: string;
  error?: string;
  requestId?: string;
};

const PROMPT_PLACEHOLDER_IMAGE =
  'Single still. Black lacquer interior. June light through closed curtains. Wine glass on a low table. Grain.';
const PROMPT_PLACEHOLDER_VIDEO =
  '8 seconds. Candle flickers. Hand reaches for the glass. Hold on the lacquer. No cuts.';

const CAMERA_MAP = {
  'Modular 8K Digital': 'clean digital cinema look, ultra-detailed, polished capture',
  'Full-Frame Cine Digital': 'full-frame cinematic look, smooth falloff, rich dynamic range',
  'Grand Format 70mm Film': 'grand-format film look, epic scale, luxurious texture',
  'Studio Digital S35': 'super-35 studio look, controlled contrast, precise detail',
  'Classic 16mm Film': '16mm film texture, grainy, raw, intimate motion-picture feel',
  'Premium Large Format Digital': 'large-format digital look, premium depth, highly refined image',
} as const;

const LENS_MAP = {
  'Creative Tilt Lens': 'miniature-plane focus, selective tilt blur',
  'Compact Anamorphic': 'compact anamorphic rendering, subtle horizontal stretch, cinematic falloff',
  'Extreme Macro': 'extreme macro detail, hyper-close texture emphasis',
  '70s Cinema Prime': '1970s cinema character, gentle bloom, vintage contrast',
  'Classic Anamorphic': 'classic anamorphic rendering, cinematic width, oval bokeh feel',
  'Premium Modern Prime': 'modern prime clarity, crisp edges, premium separation',
  'Warm Cinema Prime': 'warm prime rendering, soft halation, rich skin-tone warmth',
  'Swirl Bokeh Portrait': 'swirling portrait bokeh, stylized background separation',
  'Vintage Prime': 'vintage prime softness, elegant flare, slightly imperfect focus rolloff',
  'Halation Diffusion': 'diffusion bloom, glowing highlights, softened edges',
  'Clinical Sharp Prime': 'clinical sharpness, hard detail, ultra-clean focus',
} as const;

const FOCAL_PERSPECTIVE = {
  8: 'ultra-wide perspective',
  14: 'wide-angle perspective',
  24: 'wide-angle dynamic perspective',
  35: 'natural cinematic perspective',
  50: 'standard portrait perspective',
  85: 'classic portrait perspective',
} as const;

const APERTURE_EFFECT = {
  'f/1.4': 'shallow depth of field, creamy bokeh',
  'f/4': 'balanced depth of field',
  'f/11': 'deep focus clarity, sharp foreground to background',
} as const;

const LIGHTING_MAP = {
  'Cinematic Neutral': 'cinematic lighting, natural color science',
  'Golden Hour': 'warm golden-hour lighting, soft sunlight beams',
  'Blue Hour Neon': 'cool twilight lighting, neon edge glow',
  'Hard Flash': 'hard flash lighting, forensic contrast',
  'Soft Studio': 'soft studio lighting, controlled highlights',
  'Volumetric Haze': 'volumetric light rays, atmospheric haze',
} as const;

const CAMERAS = Object.keys(CAMERA_MAP);
const LENSES = Object.keys(LENS_MAP);
const FOCAL_LENGTHS = Object.keys(FOCAL_PERSPECTIVE).map((k) => Number(k));
const APERTURES = Object.keys(APERTURE_EFFECT);
const LIGHTING_OPTIONS = Object.keys(LIGHTING_MAP);

function looksLikeUrl(value: string) {
  return /^https?:\/\//i.test(value);
}

function classifyUrl(url: string, contentType?: string | null) {
  const lowerUrl = url.toLowerCase();
  const lowerType = (contentType || '').toLowerCase();
  if (lowerType.startsWith('image/')) return 'image';
  if (lowerType.startsWith('video/')) return 'video';
  if (/(\.png|\.jpe?g|\.webp|\.gif)(\?|$)/i.test(lowerUrl)) return 'image';
  if (/(\.mp4|\.mov|\.webm|\.m3u8)(\?|$)/i.test(lowerUrl)) return 'video';
  return null;
}

function extractMediaPreviews(result: unknown): MediaPreview {
  const images = new Set<string>();
  const videos = new Set<string>();
  const seen = new Set<unknown>();

  function addCandidate(url: string, hintedType?: string | null, forcedKind?: 'image' | 'video' | null) {
    if (!looksLikeUrl(url)) return;
    const lower = url.toLowerCase();
    if (
      lower.includes('/assets/') ||
      lower.includes('/preset') ||
      lower.includes('/defaults/') ||
      lower.includes('/example') ||
      lower.includes('/demo')
    ) {
      return;
    }
    const kind = forcedKind || classifyUrl(url, hintedType);
    if (kind === 'image') images.add(url);
    if (kind === 'video') videos.add(url);
  }

  function collectFromResultItem(item: unknown) {
    if (!item || typeof item !== 'object') return;
    const record = item as Record<string, unknown>;
    const typeHint = typeof record.type === 'string' ? record.type.toLowerCase() : '';
    const status = typeof record.status === 'string' ? record.status.toLowerCase() : '';

    if (status && !['completed', 'success', 'ready'].includes(status)) return;

    if (typeof record.image_url === 'string') addCandidate(record.image_url, 'image/unknown', 'image');
    if (typeof record.video_url === 'string') addCandidate(record.video_url, 'video/unknown', 'video');
    if (typeof record.url === 'string') {
      addCandidate(
        record.url,
        typeof record.content_type === 'string' ? record.content_type : null,
        typeHint === 'image' ? 'image' : typeHint === 'video' ? 'video' : null,
      );
    }
    if (typeof record.src === 'string') {
      addCandidate(
        record.src,
        typeof record.content_type === 'string' ? record.content_type : null,
        typeHint === 'image' ? 'image' : typeHint === 'video' ? 'video' : null,
      );
    }

    if (Array.isArray(record.images)) {
      for (const value of record.images) {
        if (typeof value === 'string') addCandidate(value, 'image/unknown', 'image');
        else collectFromResultItem(value);
      }
    }
    if (Array.isArray(record.videos)) {
      for (const value of record.videos) {
        if (typeof value === 'string') addCandidate(value, 'video/unknown', 'video');
        else collectFromResultItem(value);
      }
    }
  }

  function fallbackVisit(value: unknown, hintedType?: string | null, parentKey?: string) {
    if (value == null) return;
    if (typeof value === 'string') {
      const forcedKind =
        parentKey === 'images' || parentKey === 'image_url' || parentKey === 'output_url'
          ? 'image'
          : parentKey === 'videos' || parentKey === 'video_url'
            ? 'video'
            : null;
      addCandidate(value, hintedType, forcedKind);
      return;
    }
    if (typeof value !== 'object') return;
    if (seen.has(value)) return;
    seen.add(value);

    if (Array.isArray(value)) {
      for (const item of value) fallbackVisit(item, hintedType, parentKey);
      return;
    }

    const record = value as Record<string, unknown>;
    const contentType = typeof record.content_type === 'string' ? record.content_type : hintedType;
    const typeHint = typeof record.type === 'string' ? record.type.toLowerCase() : '';

    if (typeof record.url === 'string') {
      addCandidate(
        record.url,
        contentType,
        typeHint === 'image' ? 'image' : typeHint === 'video' ? 'video' : null,
      );
    }
    if (typeof record.src === 'string') {
      addCandidate(
        record.src,
        contentType,
        typeHint === 'image' ? 'image' : typeHint === 'video' ? 'video' : null,
      );
    }
    if (typeof record.image_url === 'string') addCandidate(record.image_url, 'image/unknown', 'image');
    if (typeof record.video_url === 'string') addCandidate(record.video_url, 'video/unknown', 'video');
    if (typeof record.output_url === 'string') addCandidate(record.output_url, 'image/unknown', 'image');
    if (typeof record.file_url === 'string') addCandidate(record.file_url, contentType, null);
    if (typeof record.download_url === 'string') addCandidate(record.download_url, contentType, null);

    for (const [key, nested] of Object.entries(record)) {
      if (!['structuredContent', 'content', 'results', 'result', 'generation', 'generations', 'data', 'images', 'videos', 'output', 'outputs', 'media', 'items'].includes(key)) continue;
      fallbackVisit(nested, contentType, key);
    }
  }

  const root = result as any;
  const preferredResults =
    Array.isArray(root?.structuredContent?.results)
      ? root.structuredContent.results
      : Array.isArray(root?.results)
        ? root.results
        : Array.isArray(root?.structuredContent?.generation?.results)
          ? root.structuredContent.generation.results
          : [];

  for (const item of preferredResults) collectFromResultItem(item);

  if (images.size === 0 && videos.size === 0) {
    fallbackVisit(result);
  }

  if (images.size === 0 && videos.size === 0) {
    const raw = JSON.stringify(result);
    const matches = raw.match(/https?:\/\/[^"\s]+/g) || [];
    for (const encoded of matches) {
      const url = encoded.replace(/\\u0026/g, '&').replace(/\\\//g, '/');
      addCandidate(url, null, null);
    }
  }

  return {
    images: Array.from(images).slice(0, 8),
    videos: Array.from(videos).slice(0, 4),
  };
}

function parseBalanceSummary(value: unknown): BalanceSummary {
  if (!value || typeof value !== 'object') return {};
  const record = value as Record<string, unknown>;
  const structured =
    record.structuredContent && typeof record.structuredContent === 'object'
      ? (record.structuredContent as Record<string, unknown>)
      : null;

  return {
    credits:
      typeof structured?.credits === 'number'
        ? structured.credits
        : typeof record.credits === 'number'
          ? record.credits
          : undefined,
    plan:
      typeof structured?.subscription_plan_type === 'string'
        ? structured.subscription_plan_type
        : typeof record.subscription_plan_type === 'string'
          ? record.subscription_plan_type
          : undefined,
    error:
      typeof structured?.error === 'string'
        ? structured.error
        : typeof record.error === 'string'
          ? record.error
          : undefined,
    requestId:
      typeof structured?.request_id === 'string'
        ? structured.request_id
        : typeof record.request_id === 'string'
          ? record.request_id
          : undefined,
  };
}

function mergeJsonObject(source: string, patch: Record<string, unknown>) {
  const parsed = JSON.parse(source || '{}');
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return JSON.stringify(patch, null, 2);
  }
  return JSON.stringify({ ...parsed, ...patch }, null, 2);
}

function formatProviderLabel(provider: Provider) {
  return provider === 'higgsfield' ? 'Higgsfield MCP' : 'FAL Queue';
}

function formatKindLabel(kind: Kind) {
  return kind === 'image' ? 'Image / Frame' : 'Video / Clip';
}

function buildCinematicPrompt(
  basePrompt: string,
  cinema: { camera: string; lens: string; focal: number; aperture: string; lighting: string },
) {
  const cameraDesc = CAMERA_MAP[cinema.camera as keyof typeof CAMERA_MAP] || cinema.camera;
  const lensDesc = LENS_MAP[cinema.lens as keyof typeof LENS_MAP] || cinema.lens;
  const perspective = FOCAL_PERSPECTIVE[cinema.focal as keyof typeof FOCAL_PERSPECTIVE] || '';
  const depthEffect = APERTURE_EFFECT[cinema.aperture as keyof typeof APERTURE_EFFECT] || '';
  const lightingDesc = LIGHTING_MAP[cinema.lighting as keyof typeof LIGHTING_MAP] || cinema.lighting;

  return [
    basePrompt.trim(),
    cameraDesc,
    `${cinema.focal}mm framing${perspective ? `, ${perspective}` : ''}`,
    `${cinema.aperture} depth behavior`,
    lensDesc,
    depthEffect,
    lightingDesc,
    'high dynamic range',
    'professional cinematic image language',
  ]
    .filter(Boolean)
    .join(', ');
}

export default function StagingConsole() {
  const [password, setPassword] = useState('');
  const [authed, setAuthed] = useState(false);
  const [caps, setCaps] = useState<Caps | null>(null);
  const [hfBalance, setHfBalance] = useState<unknown>(null);
  const [providers, setProviders] = useState<Providers | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [provider, setProvider] = useState<Provider>('higgsfield');
  const [kind, setKind] = useState<Kind>('image');
  const [prompt, setPrompt] = useState('');
  const [endpointOverride, setEndpointOverride] = useState('');
  const [extraJSON, setExtraJSON] = useState('{}');
  const [pendingConfirm, setPendingConfirm] = useState(false);
  const [genResult, setGenResult] = useState<unknown>(null);
  const [serverMediaPreview, setServerMediaPreview] = useState<MediaPreview | null>(null);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [cinema, setCinema] = useState({
    camera: CAMERAS[0],
    lens: LENSES[0],
    focal: 35,
    aperture: 'f/1.4',
    lighting: LIGHTING_OPTIONS[0],
  });

  useEffect(() => {
    try {
      const cached = sessionStorage.getItem('mnkc.staging.pw');
      if (cached) setPassword(cached);
    } catch {}
  }, []);

  const authHeader = useMemo(
    () => ({
      'Content-Type': 'application/json',
      'X-MNKC-Operator': password,
    }),
    [password],
  );

  const parsedMediaPreview = useMemo(() => extractMediaPreviews(genResult), [genResult]);
  const mediaPreview = useMemo(() => {
    if (serverMediaPreview && (serverMediaPreview.images.length > 0 || serverMediaPreview.videos.length > 0)) {
      return serverMediaPreview;
    }
    return parsedMediaPreview;
  }, [parsedMediaPreview, serverMediaPreview]);
  const balanceSummary = useMemo(() => parseBalanceSummary(hfBalance), [hfBalance]);
  const effectivePrompt = useMemo(() => buildCinematicPrompt(prompt, cinema), [prompt, cinema]);
  const promptLength = prompt.trim().length;
  const historyPreview = [...history].reverse().slice(0, 6);

  function applyParamPatch(patch: Record<string, unknown>) {
    try {
      setExtraJSON((current) => mergeJsonObject(current, patch));
      setError(null);
    } catch {
      setError('Advanced parameters must be valid JSON before applying a preset.');
    }
  }

  async function copyRawResult() {
    if (!genResult) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(genResult, null, 2));
      setCopyState('copied');
      setTimeout(() => setCopyState('idle'), 1600);
    } catch {
      setCopyState('failed');
      setTimeout(() => setCopyState('idle'), 1600);
    }
  }

  async function tryUnlock() {
    setError(null);
    setBusy(true);
    try {
      const r = await fetch('/api/staging/balance', { headers: authHeader });
      if (r.status === 401) {
        setError('Bad operator password.');
        setAuthed(false);
        return;
      }
      if (r.status === 503) {
        setError('Operator gate or provider configuration missing on the server.');
        setAuthed(false);
        return;
      }
      if (!r.ok) {
        setError(`HTTP ${r.status}`);
        return;
      }
      const data = await r.json();
      setCaps(data.local_caps);
      setHfBalance(data.higgsfield_balance);
      setProviders(data.providers ?? null);
      setAuthed(true);
      try {
        sessionStorage.setItem('mnkc.staging.pw', password);
      } catch {}
      await refreshHistory();
    } catch (e: any) {
      setError(`network: ${e?.message ?? e}`);
    } finally {
      setBusy(false);
    }
  }

  async function refreshAll() {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch('/api/staging/balance', { headers: authHeader });
      if (r.ok) {
        const data = await r.json();
        setCaps(data.local_caps);
        setHfBalance(data.higgsfield_balance);
        setProviders(data.providers ?? null);
      }
      await refreshHistory();
    } finally {
      setBusy(false);
    }
  }

  async function refreshHistory() {
    const r = await fetch('/api/staging/history?n=10', { headers: authHeader });
    if (r.ok) {
      const data = await r.json();
      setHistory(data.entries ?? []);
    }
  }

  function openConfirm() {
    setGenResult(null);
    setServerMediaPreview(null);
    setError(null);
    if (prompt.trim().length < 3) {
      setError('Prompt is too short.');
      return;
    }
    try {
      JSON.parse(extraJSON || '{}');
    } catch {
      setError('Extra params must be valid JSON (object).');
      return;
    }
    setPendingConfirm(true);
  }

  async function confirmIssue() {
    setBusy(true);
    setError(null);
    setPendingConfirm(false);
    try {
      const params = JSON.parse(extraJSON || '{}');
      const endpoint = provider === 'fal' ? endpointOverride.trim() : '';
      const issuedPrompt = buildCinematicPrompt(prompt, cinema);
      const r = await fetch('/api/staging/generate', {
        method: 'POST',
        headers: authHeader,
        body: JSON.stringify({ provider, kind, prompt: issuedPrompt, params, endpoint, confirm: true }),
      });
      const data = await r.json();
      if (!r.ok || !data.ok) {
        setServerMediaPreview(null);
        setError(data?.error || `HTTP ${r.status}`);
      } else {
        setServerMediaPreview(data.mediaPreview ?? null);
        setGenResult(data.result);
      }
      await refreshAll();
    } catch (e: any) {
      setError(`network: ${e?.message ?? e}`);
    } finally {
      setBusy(false);
    }
  }

  if (!authed) {
    return (
      <main className="min-h-screen flex items-center justify-center px-6 py-10 text-[color:var(--ink)] bg-[radial-gradient(circle_at_top,rgba(114,255,114,0.12),transparent_30%),linear-gradient(180deg,#050505_0%,#08080a_100%)]">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            tryUnlock();
          }}
          className="w-full max-w-md rounded-[28px] border border-[color:var(--line)] bg-[color:var(--bg-1)]/95 backdrop-blur-xl shadow-[0_30px_100px_rgba(0,0,0,0.45)] p-8 space-y-6"
        >
          <div className="space-y-3">
            <p className="meta-eyebrow">MANIKCURE / STAGING STUDIO</p>
            <h1 className="font-grotesk text-4xl tracking-tight">Operator gate.</h1>
            <p className="text-[13px] leading-relaxed text-[color:var(--muted)]">
              Cleared operatives only. Password stays in this browser session and is sent only to local staging API routes.
            </p>
          </div>
          <div className="rounded-2xl border border-[color:var(--line-soft)] bg-[color:var(--bg-2)] p-4 space-y-2">
            <div className="flex items-center justify-between font-mono text-[10px] tracked text-[color:var(--muted)]">
              <span>ACCESS LEVEL</span>
              <span className="text-[color:var(--accent)]">BUILD-MODE</span>
            </div>
            <div className="flex items-center justify-between font-mono text-[10px] tracked text-[color:var(--muted)]">
              <span>OUTPUT ROUTE</span>
              <span>STAGING ONLY</span>
            </div>
          </div>
          <input
            type="password"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Operator password"
            className="w-full rounded-2xl border border-[color:var(--line)] bg-transparent px-4 py-4 font-mono text-sm focus:outline-none focus:border-[color:var(--accent)]"
          />
          <button
            type="submit"
            disabled={busy || password.length === 0}
            className="w-full rounded-2xl border border-[color:var(--accent)] bg-[color:var(--accent-soft)] px-4 py-4 font-mono text-[11px] tracked text-[color:var(--accent)] transition-all hover:brightness-110 disabled:opacity-50"
          >
            {busy ? 'CHECKING…' : '▶ ENTER STUDIO'}
          </button>
          {error && <p className="font-mono text-[10px] tracked text-[color:var(--danger)]">{error}</p>}
        </form>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top_left,rgba(114,255,114,0.08),transparent_30%),radial-gradient(circle_at_top_right,rgba(255,255,255,0.05),transparent_20%),linear-gradient(180deg,#040404_0%,#09090b_100%)] text-[color:var(--ink)]">
      <div className="mx-auto max-w-[1680px] px-4 md:px-6 py-4 md:py-6 space-y-4">
        <div className="rounded-[24px] border border-[color:var(--line)] bg-[rgba(8,8,8,0.72)] backdrop-blur-xl px-4 md:px-5 py-3 shadow-[0_18px_50px_rgba(0,0,0,0.25)] flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <BrandMark />
            <div className="min-w-0">
              <div className="font-mono text-[10px] tracked text-[color:var(--muted)]">MANIKCURE / OPERATOR SURFACE</div>
              <div className="font-grotesk text-xl tracking-tight truncate">Staging Studio — visual command shell</div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <TopTab active>Studio</TopTab>
            <TopTab>Outputs</TopTab>
            <TopTab>History</TopTab>
            <TopTab>Inspector</TopTab>
            <MiniBadge accent>{balanceSummary.credits != null ? `${balanceSummary.credits.toFixed(2)} CR` : '— CR'}</MiniBadge>
          </div>
        </div>

        <header className="rounded-[28px] border border-[color:var(--line)] bg-[rgba(10,10,10,0.82)] backdrop-blur-xl px-5 md:px-7 py-5 shadow-[0_24px_80px_rgba(0,0,0,0.35)]">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] tracked text-[color:var(--muted)]">
                <span className="rounded-full border border-[color:var(--line)] px-3 py-1.5">MANIKCURE / STAGING STUDIO</span>
                <span className="rounded-full border border-[color:var(--accent)] bg-[color:var(--accent-soft)] px-3 py-1.5 text-[color:var(--accent)]">{formatProviderLabel(provider)}</span>
                <span className="rounded-full border border-[color:var(--line)] px-3 py-1.5">{formatKindLabel(kind).toUpperCase()}</span>
              </div>
              <div>
                <h1 className="font-grotesk text-3xl md:text-5xl tracking-tight">Build-mode generation studio.</h1>
                <p className="mt-2 max-w-3xl text-[13px] md:text-[14px] leading-relaxed text-[color:var(--muted)]">
                  Visual-first staging surface for frames, clips, and provider inspection. Every issue is logged. Nothing publishes live unless you explicitly promote it later.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 min-w-0 xl:min-w-[560px]">
              <StatPill label="Session" value="Operator" accent />
              <StatPill label="Caps Day" value={caps?.date ?? '—'} />
              <StatPill label="Frames Left" value={caps ? `${caps.image.remaining}/${caps.image.cap}` : '—'} accent />
              <StatPill label="Clips Left" value={caps ? `${caps.video.remaining}/${caps.video.cap}` : '—'} />
            </div>
          </div>
        </header>

        <section className="grid gap-4 xl:grid-cols-[220px_minmax(0,1fr)_340px]">
          <aside className="rounded-[28px] border border-[color:var(--line)] bg-[rgba(10,10,10,0.82)] backdrop-blur-xl p-4 md:p-5 space-y-5 shadow-[0_20px_60px_rgba(0,0,0,0.28)]">
            <SidebarGroup title="Studio">
              <SidebarItem label="Render Surface" value="Active" accent />
              <SidebarItem label="Prompt Length" value={promptLength.toString().padStart(3, '0')} />
              <SidebarItem label="Result Cache" value={genResult ? 'Loaded' : 'Idle'} />
            </SidebarGroup>

            <SidebarGroup title="Mode">
              <SegmentedButton active={kind === 'image'} onClick={() => setKind('image')}>Image</SegmentedButton>
              <SegmentedButton active={kind === 'video'} onClick={() => setKind('video')}>Video</SegmentedButton>
            </SidebarGroup>

            <SidebarGroup title="Provider">
              <SegmentedButton active={provider === 'higgsfield'} onClick={() => setProvider('higgsfield')}>Higgsfield</SegmentedButton>
              <SegmentedButton active={provider === 'fal'} onClick={() => setProvider('fal')}>FAL</SegmentedButton>
            </SidebarGroup>

            <SidebarGroup title="Quick Presets">
              {kind === 'image' ? (
                <>
                  <PresetChip onClick={() => applyParamPatch({ aspect_ratio: '3:4' })}>Portrait 3:4</PresetChip>
                  <PresetChip onClick={() => applyParamPatch({ aspect_ratio: '1:1' })}>Square 1:1</PresetChip>
                  <PresetChip onClick={() => applyParamPatch({ aspect_ratio: '16:9' })}>Wide 16:9</PresetChip>
                  <PresetChip onClick={() => applyParamPatch({ model: provider === 'higgsfield' ? 'soul_2' : 'fal-ai/flux/schnell' })}>Default Model</PresetChip>
                </>
              ) : (
                <>
                  <PresetChip onClick={() => applyParamPatch({ aspect_ratio: '9:16' })}>Vertical 9:16</PresetChip>
                  <PresetChip onClick={() => applyParamPatch({ duration: 8 })}>Duration 8s</PresetChip>
                  <PresetChip onClick={() => applyParamPatch({ duration: 12 })}>Duration 12s</PresetChip>
                  <PresetChip onClick={() => applyParamPatch({ model: provider === 'higgsfield' ? 'seedance_2_0' : 'fal-ai/minimax/video-01-live' })}>Default Model</PresetChip>
                </>
              )}
            </SidebarGroup>

            <button
              onClick={refreshAll}
              disabled={busy}
              className="w-full rounded-2xl border border-[color:var(--line)] px-4 py-3 font-mono text-[10px] tracked text-[color:var(--muted)] hover:border-[color:var(--accent)] hover:text-[color:var(--accent)] transition-colors disabled:opacity-50"
            >
              ↻ REFRESH STUDIO
            </button>
          </aside>

          <div className="space-y-4 min-w-0">
            <ShellCard className="overflow-hidden">
              <div className="flex items-center justify-between gap-3 px-5 md:px-6 py-4 border-b border-[color:var(--line-soft)]">
                <div>
                  <p className="meta-eyebrow">Preview Deck</p>
                  <h2 className="font-grotesk text-2xl tracking-tight mt-1">Central output canvas</h2>
                </div>
                <div className="flex items-center gap-2">
                  <MiniBadge accent={Boolean(mediaPreview.images.length || mediaPreview.videos.length)}>
                    {mediaPreview.images.length || mediaPreview.videos.length ? 'Loaded' : 'Standby'}
                  </MiniBadge>
                  <MiniBadge>{formatProviderLabel(provider)}</MiniBadge>
                </div>
              </div>

              <div className="p-4 md:p-5">
                <div className="rounded-[24px] border border-[color:var(--line)] bg-[linear-gradient(180deg,rgba(255,255,255,0.04),rgba(255,255,255,0.01))] min-h-[420px] md:min-h-[520px] overflow-hidden relative">
                  <div className="absolute top-4 left-4 right-4 z-10 flex flex-wrap items-center justify-between gap-3 pointer-events-none">
                    <div className="flex items-center gap-2 pointer-events-auto">
                      <CanvasChip active>Canvas</CanvasChip>
                      <CanvasChip>{mediaPreview.images.length + mediaPreview.videos.length} Outputs</CanvasChip>
                      <CanvasChip>{historyPreview.length} Recent</CanvasChip>
                    </div>
                    <div className="pointer-events-auto">
                      <MiniBadge accent={busy}>{busy ? 'Rendering…' : 'Operator Live'}</MiniBadge>
                    </div>
                  </div>
                  {mediaPreview.videos[0] ? (
                    <video controls playsInline preload="metadata" className="h-full w-full object-cover bg-black" src={mediaPreview.videos[0]} />
                  ) : mediaPreview.images[0] ? (
                    <img src={mediaPreview.images[0]} alt="Latest staged output" className="h-full w-full object-cover" />
                  ) : (
                    <div className="absolute inset-0 flex flex-col items-center justify-center px-8 text-center">
                      <div className="w-28 h-28 rounded-[28px] border border-[color:var(--line)] bg-[radial-gradient(circle_at_center,rgba(114,255,114,0.18),transparent_65%)] mb-6" />
                      <p className="font-grotesk text-3xl tracking-tight">No staged output yet.</p>
                      <p className="mt-3 max-w-lg text-[13px] leading-relaxed text-[color:var(--muted)]">
                        Compose a prompt, confirm the issue, and the first frame or clip will land here as the primary canvas.
                      </p>
                    </div>
                  )}

                  <div className="absolute left-4 right-4 bottom-4 flex flex-wrap items-end justify-between gap-3 pointer-events-none">
                    <div className="rounded-2xl border border-[color:var(--line)] bg-[rgba(5,5,5,0.72)] backdrop-blur-md px-4 py-3 pointer-events-auto max-w-[520px]">
                      <p className="font-mono text-[9px] tracked text-[color:var(--muted)]">CURRENT ISSUE</p>
                      <p className="mt-2 text-[12px] leading-relaxed text-[color:var(--ink)] opacity-90 whitespace-pre-wrap break-words">
                        {prompt.trim() || 'Prompt preview will appear here before you issue.'}
                      </p>
                      <p className="mt-2 font-mono text-[9px] tracked text-[color:var(--muted)] opacity-80">
                        {cinema.camera} · {cinema.lens} · {cinema.focal}mm · {cinema.aperture} · {cinema.lighting}
                      </p>
                    </div>
                    {genResult && (
                      <button
                        onClick={copyRawResult}
                        className="rounded-2xl border border-[color:var(--line)] bg-[rgba(5,5,5,0.72)] px-4 py-3 font-mono text-[10px] tracked text-[color:var(--muted)] hover:border-[color:var(--accent)] hover:text-[color:var(--accent)] transition-colors pointer-events-auto"
                      >
                        {copyState === 'copied' ? 'COPIED' : copyState === 'failed' ? 'COPY FAILED' : 'COPY RAW JSON'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </ShellCard>

            <div className="grid gap-4 2xl:grid-cols-[minmax(0,1fr)_320px]">
              <ShellCard>
                <div className="px-5 md:px-6 py-4 border-b border-[color:var(--line-soft)] flex items-center justify-between gap-3">
                  <div>
                    <p className="meta-eyebrow">Composer</p>
                    <h3 className="font-grotesk text-2xl tracking-tight mt-1">Issue control</h3>
                  </div>
                  <MiniBadge accent>{formatKindLabel(kind)}</MiniBadge>
                </div>

                <div className="p-5 md:p-6 space-y-4">
                  {provider === 'fal' && (
                    <div>
                      <label className="block mb-2 font-mono text-[10px] tracked text-[color:var(--muted)]">MODEL / ENDPOINT OVERRIDE</label>
                      <input
                        value={endpointOverride}
                        onChange={(e) => setEndpointOverride(e.target.value)}
                        placeholder={kind === 'image' ? 'fal-ai/flux/schnell' : 'fal-ai/<video-model>'}
                        className="block w-full rounded-2xl border border-[color:var(--line)] bg-[color:var(--bg-1)] px-4 py-3 font-mono text-[12px] text-[color:var(--ink)] focus:outline-none focus:border-[color:var(--accent)]"
                      />
                    </div>
                  )}

                  <textarea
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    rows={6}
                    placeholder={kind === 'image' ? PROMPT_PLACEHOLDER_IMAGE : PROMPT_PLACEHOLDER_VIDEO}
                    className="block w-full rounded-[24px] border border-[color:var(--line)] bg-[color:var(--bg-1)] p-5 font-mono text-[13px] leading-relaxed text-[color:var(--ink)] focus:outline-none focus:border-[color:var(--accent)]"
                  />

                  <div className="flex flex-wrap gap-2">
                    <MiniBadge accent>PROMPT {promptLength.toString().padStart(3, '0')}</MiniBadge>
                    <MiniBadge>{provider === 'higgsfield' ? 'Native MCP Route' : 'Fallback Queue Route'}</MiniBadge>
                    <MiniBadge>{kind === 'image' ? 'Single Frame' : 'Motion Clip'}</MiniBadge>
                    <MiniBadge>{cinema.focal}mm</MiniBadge>
                    <MiniBadge>{cinema.aperture}</MiniBadge>
                  </div>

                  <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                    <SelectField label="Camera" value={cinema.camera} onChange={(value) => setCinema((prev) => ({ ...prev, camera: value }))} options={CAMERAS} />
                    <SelectField label="Lens" value={cinema.lens} onChange={(value) => setCinema((prev) => ({ ...prev, lens: value }))} options={LENSES} />
                    <SelectField label="Lighting" value={cinema.lighting} onChange={(value) => setCinema((prev) => ({ ...prev, lighting: value }))} options={LIGHTING_OPTIONS} />
                    <SelectField label="Focal Length" value={String(cinema.focal)} onChange={(value) => setCinema((prev) => ({ ...prev, focal: Number(value) }))} options={FOCAL_LENGTHS.map(String)} />
                    <SelectField label="Aperture" value={cinema.aperture} onChange={(value) => setCinema((prev) => ({ ...prev, aperture: value }))} options={APERTURES} />
                    <div className="rounded-2xl border border-[color:var(--line)] bg-[color:var(--bg-1)] px-4 py-3">
                      <div className="font-mono text-[9px] tracked text-[color:var(--muted)]">Cinema Stack</div>
                      <div className="mt-2 text-[12px] leading-relaxed text-[color:var(--ink)] opacity-80">
                        {cinema.camera}<br />{cinema.lens}<br />{cinema.lighting}
                      </div>
                    </div>
                  </div>

                  {error && <div className="rounded-2xl border border-[color:var(--danger)]/40 bg-[rgba(179,32,32,0.08)] px-4 py-3 font-mono text-[10px] tracked text-[color:var(--danger)]">{error}</div>}

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      onClick={openConfirm}
                      disabled={busy}
                      className="rounded-2xl border border-[color:var(--accent)] bg-[color:var(--accent-soft)] px-6 py-4 font-mono text-[11px] tracked text-[color:var(--accent)] transition-all hover:brightness-110 disabled:opacity-50"
                    >
                      ▶ {kind === 'image' ? 'ISSUE FRAME' : 'STAGE CLIP'}
                    </button>
                    <span className="font-mono text-[10px] tracked text-[color:var(--muted)]">{busy ? 'WORKING…' : 'TWO-CLICK ISSUE RULE ACTIVE'}</span>
                  </div>
                </div>
              </ShellCard>

              <ShellCard>
                <div className="px-5 py-4 border-b border-[color:var(--line-soft)]">
                  <p className="meta-eyebrow">Inspector</p>
                  <h3 className="font-grotesk text-2xl tracking-tight mt-1">Provider telemetry</h3>
                </div>
                <div className="p-5 space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <StatPill label="Higgsfield" value={providers?.higgsfield?.configured ? 'Ready' : 'Offline'} accent={providers?.higgsfield?.configured} />
                    <StatPill label="FAL" value={providers?.fal?.configured ? 'Ready' : 'Offline'} accent={providers?.fal?.configured} />
                  </div>

                  <div className="rounded-2xl border border-[color:var(--line)] bg-[color:var(--bg-2)] p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] tracked text-[color:var(--muted)]">BALANCE</span>
                      <span className="font-mono text-[10px] tracked text-[color:var(--accent)]">{balanceSummary.plan ?? '—'}</span>
                    </div>
                    <p className="font-grotesk text-4xl tracking-tight">{balanceSummary.credits != null ? balanceSummary.credits.toFixed(2) : '—'}</p>
                    {balanceSummary.requestId && <p className="font-mono text-[9px] tracked text-[color:var(--muted)]">REQ {balanceSummary.requestId}</p>}
                    {balanceSummary.error && <p className="font-mono text-[10px] tracked text-[color:var(--danger)]">{balanceSummary.error}</p>}
                  </div>

                  <details>
                    <summary className="cursor-pointer font-mono text-[10px] tracked text-[color:var(--muted)] hover:text-[color:var(--ink)]">▸ ADVANCED PARAMETERS (json)</summary>
                    <textarea
                      value={extraJSON}
                      onChange={(e) => setExtraJSON(e.target.value)}
                      rows={8}
                      className="mt-3 block w-full rounded-2xl border border-[color:var(--line)] bg-[color:var(--bg-1)] p-4 font-mono text-[11px] text-[color:var(--ink)] focus:outline-none focus:border-[color:var(--accent)]"
                    />
                    <p className="mt-2 font-mono text-[9px] tracked text-[color:var(--muted)]">
                      {provider === 'higgsfield' ? 'Example: {"aspect_ratio":"3:4","model":"soul_2"}' : 'Example: {"image_size":"portrait_4_3","num_inference_steps":4}'}
                    </p>
                  </details>

                  <details>
                    <summary className="cursor-pointer font-mono text-[10px] tracked text-[color:var(--muted)] hover:text-[color:var(--ink)]">▸ RAW PROVIDER PAYLOAD</summary>
                    <pre className="mt-3 max-h-[260px] overflow-auto rounded-2xl border border-[color:var(--line)] bg-[color:var(--bg-1)] p-4 font-mono text-[10px] leading-relaxed text-[color:var(--ink)] opacity-80">{JSON.stringify({ providers, higgsfieldBalance: hfBalance }, null, 2)}</pre>
                  </details>
                </div>
              </ShellCard>
            </div>

            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
              <ShellCard>
                <div className="px-5 md:px-6 py-4 border-b border-[color:var(--line-soft)] flex items-center justify-between gap-3">
                  <div>
                    <p className="meta-eyebrow">Output Strip</p>
                    <h3 className="font-grotesk text-2xl tracking-tight mt-1">Generated media</h3>
                  </div>
                  <MiniBadge>{mediaPreview.images.length + mediaPreview.videos.length} assets</MiniBadge>
                </div>

                <div className="p-5 md:p-6 space-y-5">
                  {mediaPreview.images.length > 0 && (
                    <div>
                      <p className="font-mono text-[10px] tracked text-[color:var(--muted)] mb-3">IMAGE OUTPUTS</p>
                      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                        {mediaPreview.images.map((url, i) => (
                          <a key={`${url}-${i}`} href={url} target="_blank" rel="noreferrer" className="group overflow-hidden rounded-[22px] border border-[color:var(--line)] bg-[color:var(--bg-1)] hover:border-[color:var(--accent)] transition-colors">
                            <div className="aspect-[4/5] overflow-hidden">
                              <img src={url} alt={`Generated frame ${i + 1}`} className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
                            </div>
                            <div className="flex items-center justify-between px-4 py-3 font-mono text-[10px] tracked text-[color:var(--muted)]">
                              <span>FRAME {String(i + 1).padStart(2, '0')}</span>
                              <span className="text-[color:var(--accent)]">OPEN ↗</span>
                            </div>
                          </a>
                        ))}
                      </div>
                    </div>
                  )}

                  {mediaPreview.videos.length > 0 && (
                    <div>
                      <p className="font-mono text-[10px] tracked text-[color:var(--muted)] mb-3">VIDEO OUTPUTS</p>
                      <div className="grid gap-4 xl:grid-cols-2">
                        {mediaPreview.videos.map((url, i) => (
                          <div key={`${url}-${i}`} className="overflow-hidden rounded-[22px] border border-[color:var(--line)] bg-[color:var(--bg-1)] p-3">
                            <video controls playsInline preload="metadata" className="w-full rounded-[16px] bg-black" src={url} />
                            <div className="mt-3 flex items-center justify-between font-mono text-[10px] tracked text-[color:var(--muted)]">
                              <span>CLIP {String(i + 1).padStart(2, '0')}</span>
                              <a href={url} target="_blank" rel="noreferrer" className="text-[color:var(--accent)] hover:underline">OPEN ↗</a>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {!mediaPreview.images.length && !mediaPreview.videos.length && (
                    <div className="rounded-[22px] border border-dashed border-[color:var(--line)] bg-[color:var(--bg-1)] px-5 py-10 text-center">
                      <p className="font-grotesk text-2xl tracking-tight">Awaiting first output.</p>
                      <p className="mt-2 text-[13px] text-[color:var(--muted)]">Once a generation lands, thumbnails and playable cards will render here.</p>
                    </div>
                  )}

                  <details>
                    <summary className="cursor-pointer font-mono text-[10px] tracked text-[color:var(--muted)] hover:text-[color:var(--ink)]">▸ RAW RESPONSE</summary>
                    <pre className="mt-3 max-h-[320px] overflow-auto rounded-2xl border border-[color:var(--line)] bg-[color:var(--bg-1)] p-4 font-mono text-[10px] leading-relaxed text-[color:var(--ink)] opacity-80">{JSON.stringify(genResult, null, 2)}</pre>
                  </details>
                </div>
              </ShellCard>

              <ShellCard>
                <div className="px-5 py-4 border-b border-[color:var(--line-soft)]">
                  <p className="meta-eyebrow">Recent Activity</p>
                  <h3 className="font-grotesk text-2xl tracking-tight mt-1">Issue history</h3>
                </div>
                <div className="p-5 space-y-3 max-h-[740px] overflow-auto">
                  {historyPreview.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-[color:var(--line)] px-4 py-8 text-center font-mono text-[10px] tracked text-[color:var(--muted)]">— no history yet —</div>
                  ) : (
                    historyPreview.map((entry: any, i: number) => (
                      <div key={`${entry.ts || 'entry'}-${i}`} className="rounded-[24px] border border-[color:var(--line)] bg-[linear-gradient(180deg,rgba(255,255,255,0.03),rgba(255,255,255,0.01))] p-3">
                        <div className="grid grid-cols-[84px_minmax(0,1fr)] gap-3 items-start">
                          <div className="aspect-[4/5] rounded-[18px] border border-[color:var(--line)] bg-[radial-gradient(circle_at_top,rgba(114,255,114,0.16),transparent_55%),linear-gradient(180deg,#101010,#0a0a0a)] flex flex-col justify-between p-3">
                            <span className="font-mono text-[9px] tracked text-[color:var(--muted)]">{(entry.kind || '—').toUpperCase()}</span>
                            <span className="font-mono text-[9px] tracked text-[color:var(--accent)]">#{String(i + 1).padStart(2, '0')}</span>
                          </div>
                          <div className="space-y-2 min-w-0">
                            <div className="flex items-center justify-between gap-3 font-mono text-[10px] tracked">
                              <span className="text-[color:var(--muted)]">{(entry.ts || '').slice(11, 19) || '—:—:—'}</span>
                              <span className="text-[color:var(--accent)]">{entry.event}</span>
                            </div>
                            <div className="font-mono text-[10px] tracked text-[color:var(--ink)] opacity-80">{entry.provider || '—'} / {entry.kind || '—'}</div>
                            {entry.prompt_preview && <div className="text-[12px] leading-relaxed text-[color:var(--ink)] opacity-70 break-words">{entry.prompt_preview}</div>}
                            <div className="flex flex-wrap gap-2">
                              {entry.endpoint && <MiniBadge>[{entry.endpoint}]</MiniBadge>}
                              <MiniBadge>{entry.kind === 'video' ? 'Motion Pass' : 'Still Pass'}</MiniBadge>
                            </div>
                            {entry.reason && <div className="font-mono text-[10px] tracked text-[color:var(--danger)]">{entry.reason}</div>}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </ShellCard>
            </div>
          </div>

          <aside className="rounded-[28px] border border-[color:var(--line)] bg-[rgba(10,10,10,0.82)] backdrop-blur-xl p-4 md:p-5 space-y-5 shadow-[0_20px_60px_rgba(0,0,0,0.28)]">
            <SidebarGroup title="Provider State">
              <SidebarItem label="Higgsfield" value={providers?.higgsfield?.configured ? 'Connected' : 'Missing'} accent={providers?.higgsfield?.configured} />
              <SidebarItem label="FAL" value={providers?.fal?.configured ? 'Connected' : 'Missing'} accent={providers?.fal?.configured} />
              <SidebarItem label="Plan" value={balanceSummary.plan ?? '—'} />
              <SidebarItem label="Credits" value={balanceSummary.credits != null ? balanceSummary.credits.toFixed(2) : '—'} accent />
            </SidebarGroup>

            <SidebarGroup title="Shot Profile">
              <SidebarItem label="Mood" value={kind === 'image' ? 'Forensic still' : 'Slow-burn motion'} />
              <SidebarItem label="Route" value={provider === 'higgsfield' ? 'Native cinematic path' : 'Fallback rapid path'} />
              <SidebarItem label="Output Mix" value={`${mediaPreview.images.length} still / ${mediaPreview.videos.length} motion`} />
            </SidebarGroup>

            <SidebarGroup title="Cinema Controls">
              <SidebarItem label="Camera" value={cinema.camera} accent />
              <SidebarItem label="Lens" value={cinema.lens} />
              <SidebarItem label="Focal" value={`${cinema.focal}mm`} />
              <SidebarItem label="Aperture" value={cinema.aperture} />
              <SidebarItem label="Lighting" value={cinema.lighting} />
            </SidebarGroup>

            <SidebarGroup title="Quick Actions">
              <QuickAction title="Portrait pass" subtitle="3:4 / close crop" onClick={() => { setKind('image'); applyParamPatch({ aspect_ratio: '3:4' }); }} />
              <QuickAction title="Vertical teaser" subtitle="9:16 / short clip" onClick={() => { setKind('video'); applyParamPatch({ aspect_ratio: '9:16', duration: 8 }); }} />
              <QuickAction title="Reset params" subtitle="Clear JSON overrides" onClick={() => setExtraJSON('{}')} />
            </SidebarGroup>

            <SidebarGroup title="Notes">
              <div className="rounded-2xl border border-[color:var(--line)] bg-[color:var(--bg-1)] px-4 py-4 text-[12px] leading-relaxed text-[color:var(--muted)]">
                This surface is now intentionally more studio-like: visual canvas first, controls second, telemetry third.
              </div>
            </SidebarGroup>
          </aside>
        </section>

        {pendingConfirm && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/70 backdrop-blur-sm"
            onClick={(e) => {
              if (e.target === e.currentTarget) setPendingConfirm(false);
            }}
          >
            <div className="w-full max-w-lg rounded-[28px] border border-[color:var(--accent)] bg-[color:var(--bg-1)] p-6 shadow-[0_30px_100px_rgba(0,0,0,0.45)]">
              <p className="meta-eyebrow text-[color:var(--accent)]">CONFIRM ISSUE</p>
              <h2 className="font-grotesk text-3xl tracking-tight mt-2 mb-4">{kind === 'image' ? 'Issue a frame?' : 'Stage a clip?'}</h2>
              <div className="space-y-3 font-mono text-[11px] tracked">
                <ConfirmRow label="Provider" value={provider.toUpperCase()} />
                <ConfirmRow label="Kind" value={provider === 'higgsfield' ? (kind === 'image' ? 'IMAGE / generate_image' : 'VIDEO / generate_video') : (kind === 'image' ? 'IMAGE / fal queue' : 'VIDEO / fal queue')} />
                <div>
                  <span className="text-[color:var(--muted)]">PROMPT</span>
                  <pre className="mt-1 whitespace-pre-wrap rounded-2xl border border-[color:var(--line)] bg-[color:var(--bg-2)] p-4 text-[color:var(--ink)] opacity-90">{effectivePrompt}</pre>
                </div>
                <ConfirmRow label="Camera" value={cinema.camera} />
                <ConfirmRow label="Lens" value={`${cinema.lens} · ${cinema.focal}mm · ${cinema.aperture}`} />
                <ConfirmRow label="Lighting" value={cinema.lighting} />
                {provider === 'fal' && endpointOverride.trim() && <ConfirmRow label="Endpoint" value={endpointOverride.trim()} multiline />}
                {extraJSON && extraJSON.trim() !== '{}' && <ConfirmRow label="Params" value={extraJSON} multiline />}
                <div className="pt-2 text-[color:var(--muted)]">
                  Remaining today: <span className="text-[color:var(--accent)]">{kind === 'image' ? caps?.image.remaining : caps?.video.remaining}</span> / {kind === 'image' ? caps?.image.cap : caps?.video.cap}
                </div>
              </div>
              <div className="mt-6 flex gap-3 justify-end">
                <button onClick={() => setPendingConfirm(false)} className="rounded-2xl border border-[color:var(--line)] px-5 py-3 font-mono text-[11px] tracked hover:border-[color:var(--ink)]/40">CANCEL</button>
                <button onClick={confirmIssue} className="rounded-2xl border border-[color:var(--accent)] bg-[color:var(--accent-soft)] px-5 py-3 font-mono text-[11px] tracked text-[color:var(--accent)] hover:brightness-110">▶ CONFIRM ISSUE</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

function ShellCard({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-[28px] border border-[color:var(--line)] bg-[rgba(10,10,10,0.82)] backdrop-blur-xl shadow-[0_20px_60px_rgba(0,0,0,0.28)] ring-1 ring-white/[0.02] ${className}`}>{children}</section>;
}

function BrandMark() {
  return (
    <div className="grid place-items-center h-11 w-11 rounded-2xl border border-[color:var(--line)] bg-[linear-gradient(180deg,rgba(114,255,114,0.16),rgba(114,255,114,0.04))] text-[color:var(--accent)] shadow-[0_0_30px_rgba(114,255,114,0.12)]">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3 4 7v10l8 4 8-4V7l-8-4Z" />
        <path d="m8 10 4 2 4-2" />
        <path d="M12 12v7" />
      </svg>
    </div>
  );
}

function TopTab({ children, active = false }: { children: ReactNode; active?: boolean }) {
  return <span className={`rounded-full border px-3 py-1.5 font-mono text-[10px] tracked ${active ? 'border-[color:var(--accent)] bg-[color:var(--accent-soft)] text-[color:var(--accent)]' : 'border-[color:var(--line)] text-[color:var(--muted)]'}`}>{children}</span>;
}

function CanvasChip({ children, active = false }: { children: ReactNode; active?: boolean }) {
  return <span className={`rounded-full border px-3 py-1.5 font-mono text-[10px] tracked ${active ? 'border-[color:var(--accent)] bg-[rgba(5,5,5,0.88)] text-[color:var(--accent)]' : 'border-[color:var(--line)] bg-[rgba(5,5,5,0.72)] text-[color:var(--muted)]'}`}>{children}</span>;
}

function SidebarGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-3">
      <p className="meta-eyebrow">{title}</p>
      <div className="space-y-2">{children}</div>
    </div>
  );
}

function SidebarItem({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded-2xl border border-[color:var(--line)] bg-[color:var(--bg-1)] px-4 py-3">
      <div className="font-mono text-[9px] tracked text-[color:var(--muted)]">{label}</div>
      <div className={`mt-2 font-mono text-[11px] tracked-tight ${accent ? 'text-[color:var(--accent)]' : 'text-[color:var(--ink)]'}`}>{value}</div>
    </div>
  );
}

function StatPill({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded-2xl border border-[color:var(--line)] bg-[color:var(--bg-1)] px-4 py-4">
      <div className="font-mono text-[9px] tracked text-[color:var(--muted)]">{label}</div>
      <div className={`mt-2 font-mono text-[12px] tracked-tight tabular-nums ${accent ? 'text-[color:var(--accent)]' : 'text-[color:var(--ink)]'}`}>{value}</div>
    </div>
  );
}

function SegmentedButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={[
        'w-full rounded-2xl border px-4 py-3 text-left font-mono text-[11px] tracked transition-colors',
        active
          ? 'border-[color:var(--accent)] bg-[color:var(--accent-soft)] text-[color:var(--accent)]'
          : 'border-[color:var(--line)] text-[color:var(--muted)] hover:border-[color:var(--accent)] hover:text-[color:var(--ink)]',
      ].join(' ')}
    >
      {children}
    </button>
  );
}

function PresetChip({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button onClick={onClick} className="w-full rounded-2xl border border-[color:var(--line)] px-4 py-3 text-left font-mono text-[10px] tracked text-[color:var(--muted)] hover:border-[color:var(--accent)] hover:text-[color:var(--accent)] transition-colors">
      {children}
    </button>
  );
}

function MiniBadge({ children, accent = false }: { children: ReactNode; accent?: boolean }) {
  return <span className={`rounded-full border px-3 py-1.5 font-mono text-[10px] tracked ${accent ? 'border-[color:var(--accent)] bg-[color:var(--accent-soft)] text-[color:var(--accent)]' : 'border-[color:var(--line)] text-[color:var(--muted)]'}`}>{children}</span>;
}

function QuickAction({ title, subtitle, onClick }: { title: string; subtitle: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="w-full rounded-2xl border border-[color:var(--line)] bg-[color:var(--bg-1)] px-4 py-4 text-left hover:border-[color:var(--accent)] transition-colors">
      <div className="font-mono text-[10px] tracked text-[color:var(--ink)]">{title}</div>
      <div className="mt-1 font-mono text-[9px] tracked text-[color:var(--muted)]">{subtitle}</div>
    </button>
  );
}

function ConfirmRow({ label, value, multiline = false }: { label: string; value: string; multiline?: boolean }) {
  return (
    <div>
      <span className="text-[color:var(--muted)]">{label.toUpperCase()}</span>
      {multiline ? (
        <pre className="mt-1 whitespace-pre-wrap rounded-2xl border border-[color:var(--line)] bg-[color:var(--bg-2)] p-4 text-[color:var(--ink)] opacity-90">{value}</pre>
      ) : (
        <div className="mt-1 text-[color:var(--ink)]">{value}</div>
      )}
    </div>
  );
}

function SelectField({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: string[] }) {
  return (
    <label className="block rounded-2xl border border-[color:var(--line)] bg-[color:var(--bg-1)] px-4 py-3">
      <div className="font-mono text-[9px] tracked text-[color:var(--muted)]">{label}</div>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-2 w-full bg-transparent font-mono text-[11px] tracked-tight text-[color:var(--ink)] focus:outline-none"
      >
        {options.map((option) => (
          <option key={option} value={option} className="bg-black text-white">
            {option}
          </option>
        ))}
      </select>
    </label>
  );
}
