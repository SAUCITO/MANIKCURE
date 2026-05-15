'use client';

import { useMemo, useState } from 'react';

const VIDEOS = [
  { num: 1, slug: 'billboard-teaser.mov', title: 'MANIKCURE BILLBOARD TEASER', duration: '—', note: 'short form' },
  { num: 2, slug: 'pvmnt-portrait.mov', title: 'PVMNT MV / PORTRAIT', duration: '—', note: 'mv clip' },
  { num: 3, slug: 'savemysoul-unlisted.mov', title: 'SAVEMYSOUL MV', duration: '—', note: 'unlisted clip' },
  { num: 4, slug: 'tmpr-short-form.mov', title: 'TMPR MV / SHORT FORM', duration: '—', note: 'mv clip' },
] as const;

export default function VideoGallery() {
  const [activeVideo, setActiveVideo] = useState<(typeof VIDEOS)[number] | null>(null);
  const activeSrc = useMemo(() => (activeVideo ? `/video/${activeVideo.slug}` : null), [activeVideo]);

  return (
    <>
      <section id="video-archive" className="px-6 md:px-10 py-12 border-b border-[color:var(--line-soft)]">
        <div className="flex items-baseline justify-between mb-8 gap-4 flex-wrap">
          <div>
            <p className="meta-eyebrow mb-1">05 — VIDEO ARCHIVE</p>
            <h2 className="font-grotesk text-2xl md:text-3xl font-medium tracking-tight">Footage register.</h2>
          </div>
          <p className="text-[11px] font-mono tracked text-[color:var(--muted)] max-w-xs">
            Current build is using the smaller staged clips. The heavy full-MV files should live in the G Cloud version.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {VIDEOS.map((v) => (
            <button key={v.slug} type="button" onClick={() => setActiveVideo(v)} className="border border-[color:var(--line)] rounded-md overflow-hidden bg-[color:var(--bg-1)] group text-left">
              <div className="relative aspect-video bg-black">
                <video className="absolute inset-0 w-full h-full object-cover opacity-70" src={`/video/${v.slug}`} muted playsInline preload="metadata" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-black/20" />
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="w-14 h-14 rounded-full border border-[color:var(--accent)]/40 flex items-center justify-center bg-black/30 group-hover:border-[color:var(--accent)] transition-colors">
                    <span className="text-[color:var(--accent)] text-xl translate-x-[1px]">▶</span>
                  </div>
                </div>
                <div className="absolute top-3 left-3 right-3 flex items-start justify-between font-mono text-[9px] tracked text-white/70">
                  <span>CLIP N°{v.num.toString().padStart(2, '0')}</span>
                  <span>{v.note.toUpperCase()}</span>
                </div>
                <div className="absolute bottom-3 left-3 right-3 font-mono text-[10px] tracked text-white/85">{v.title}</div>
              </div>
              <div className="px-4 py-3 flex items-center justify-between font-mono text-[10px] tracked text-[color:var(--muted)] border-t border-[color:var(--line-soft)]">
                <span>{v.slug}</span>
                <span className="text-[color:var(--accent)] opacity-70 group-hover:opacity-100 transition-opacity">OPEN →</span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {activeVideo && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm p-6 flex items-center justify-center" onClick={(e) => { if (e.target === e.currentTarget) setActiveVideo(null); }}>
          <div className="w-full max-w-6xl rounded-md overflow-hidden border border-[color:var(--line)] bg-[color:var(--bg-1)]">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[color:var(--line-soft)]">
              <div>
                <p className="meta-eyebrow">CLIP N°{activeVideo.num.toString().padStart(2, '0')}</p>
                <h3 className="font-grotesk text-2xl tracking-tight">{activeVideo.title}</h3>
              </div>
              <button type="button" onClick={() => setActiveVideo(null)} className="px-4 py-2 border border-[color:var(--line)] rounded-md font-mono text-[11px] tracked">CLOSE</button>
            </div>
            <div className="aspect-video bg-black grid place-items-center">
              <video key={activeSrc || 'placeholder'} controls playsInline preload="metadata" className="w-full h-full" src={activeSrc || undefined} />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
