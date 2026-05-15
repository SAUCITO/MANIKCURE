'use client';

import { useState } from 'react';

const SLOTS = [
  { num: 1, hash: 'PL01', label: 'UNIT 01 / PRODUCT PLACEMENT 01', src: '/images/manikcure/product-placement-01.jpg' },
  { num: 2, hash: 'PL02', label: 'UNIT 01 / PRODUCT PLACEMENT 02', src: '/images/manikcure/product-placement-02.jpg' },
  { num: 3, hash: 'PL03', label: 'UNIT 01 / PRODUCT PLACEMENT 03', src: '/images/manikcure/product-placement-03.jpg' },
  { num: 4, hash: 'PL04', label: 'UNIT 01 / PRODUCT PLACEMENT 04', src: '/images/manikcure/product-placement-04.jpg' },
  { num: 5, hash: 'SH01', label: 'UNIT 01 / PRODUCT SHOWCASE 01', src: '/images/manikcure/product-showcase-01.png' },
  { num: 6, hash: 'SH02', label: 'UNIT 01 / PRODUCT SHOWCASE 02', src: '/images/manikcure/product-showcase-02.png' },
  { num: 7, hash: 'SH03', label: 'UNIT 01 / PRODUCT SHOWCASE 03', src: '/images/manikcure/product-showcase-03.png' },
  { num: 8, hash: 'AE01', label: 'SAUCITO / PORTRAIT', src: '/images/manikcure/saucito-portrait.jpg' },
  { num: 9, hash: 'AE02', label: 'AESTHETIC / WORLD DETAIL', src: '/images/manikcure/aesthetic-01.jpg' },
  { num: 10, hash: 'AE03', label: 'AESTHETIC / WORLD DETAIL 02', src: '/images/manikcure/aesthetic-02.jpg' },
  { num: 11, hash: 'AE04', label: 'AESTHETIC / WORLD DETAIL 03', src: '/images/manikcure/aesthetic-03.jpg' },
  { num: 12, hash: 'AE05', label: 'AESTHETIC / WORLD DETAIL 04', src: '/images/manikcure/aesthetic-04.jpg' },
] as const;

export default function PhotoGrid() {
  const [activeSlot, setActiveSlot] = useState<(typeof SLOTS)[number] | null>(null);

  return (
    <>
      <section id="photo-archive" className="px-6 md:px-10 py-12 border-b border-[color:var(--line-soft)]">
        <div className="flex items-baseline justify-between mb-8 gap-4 flex-wrap">
          <div>
            <p className="meta-eyebrow mb-1">04 — PHOTO ARCHIVE</p>
            <h2 className="font-grotesk text-2xl md:text-3xl font-medium tracking-tight">Photo evidence — staging.</h2>
          </div>
          <p className="text-[11px] font-mono tracked text-[color:var(--muted)] max-w-xs">
            Product placement, showcase frames, and aesthetic world-building stills.
          </p>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          {SLOTS.map((s) => (
            <button key={s.num} type="button" onClick={() => setActiveSlot(s)} className="relative aspect-[4/3] border border-[color:var(--line)] rounded-md overflow-hidden bg-[color:var(--bg-1)] group text-left">
              <img src={s.src} alt={s.label} className="absolute inset-0 w-full h-full object-cover" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-black/20" />
              <div className="absolute top-3 left-3 right-3 flex items-start justify-between font-mono text-[9px] tracked text-white/70">
                <span>FRAME N°{s.num.toString().padStart(2, '0')}</span>
                <span>{s.hash}</span>
              </div>
              <div className="absolute bottom-3 left-3 right-3 font-mono text-[10px] tracked text-white/85">{s.label}</div>
              <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/35">
                <span className="font-mono text-[10px] tracked text-[color:var(--accent)]">EXPAND FRAME</span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {activeSlot && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm p-6 flex items-center justify-center" onClick={(e) => { if (e.target === e.currentTarget) setActiveSlot(null); }}>
          <div className="w-full max-w-6xl rounded-md overflow-hidden border border-[color:var(--line)] bg-[color:var(--bg-1)]">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[color:var(--line-soft)]">
              <div>
                <p className="meta-eyebrow">FRAME N°{activeSlot.num.toString().padStart(2, '0')}</p>
                <h3 className="font-grotesk text-2xl tracking-tight">{activeSlot.label}</h3>
              </div>
              <button type="button" onClick={() => setActiveSlot(null)} className="px-4 py-2 border border-[color:var(--line)] rounded-md font-mono text-[11px] tracked">CLOSE</button>
            </div>
            <div className="bg-black">
              <img src={activeSlot.src} alt={activeSlot.label} className="w-full h-auto max-h-[80vh] object-contain mx-auto" />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
