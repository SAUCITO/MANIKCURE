'use client';

import { useEffect, useRef, useState } from 'react';
import Visualizer from './visualizer';
import { TRACKLIST, formatDuration, type Track } from './tracklist-data';

/**
 * Audio player.
 *
 * Real <audio> element under the hood (so dropping in real files later
 * "just works"). When the file is missing, the player runs a phantom
 * timer so the seek bar still moves, the elapsed counter still ticks,
 * and the visualizer still animates. The UX is identical with or
 * without audio — only sound changes.
 */
export default function AudioPlayer() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const acRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const phantomRef = useRef<{ start: number | null; offset: number }>({
    start: null,
    offset: 0,
  });
  const tickRef = useRef<number | null>(null);

  const [trackIdx, setTrackIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [position, setPosition] = useState(0); // seconds
  const [hasRealAudio, setHasRealAudio] = useState(false);
  const [isMuted, setIsMuted] = useState(false);

  const track: Track = TRACKLIST[trackIdx];

  // When the chosen track changes, reset state and probe for a real file
  useEffect(() => {
    setPosition(0);
    setIsPlaying(false);
    phantomRef.current = { start: null, offset: 0 };
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = `/audio/${track.slug}.mp3`;
      audioRef.current.load();
    }
  }, [trackIdx, track.slug]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.muted = isMuted;
  }, [isMuted]);

  // Phantom timer drives the seek bar when there's no audio file
  useEffect(() => {
    const step = () => {
      const a = audioRef.current;
      if (a && hasRealAudio && !a.paused) {
        setPosition(a.currentTime);
      } else if (isPlaying) {
        const now = performance.now();
        const start = phantomRef.current.start ?? now;
        const elapsed = (now - start) / 1000 + phantomRef.current.offset;
        if (elapsed >= track.duration_seconds) {
          // Phantom track "ended" — advance
          phantomRef.current = { start: null, offset: 0 };
          setPosition(0);
          setTrackIdx((i) => (i + 1) % TRACKLIST.length);
          return;
        }
        setPosition(elapsed);
      }
      tickRef.current = requestAnimationFrame(step);
    };
    tickRef.current = requestAnimationFrame(step);
    return () => {
      if (tickRef.current) cancelAnimationFrame(tickRef.current);
    };
  }, [isPlaying, hasRealAudio, track.duration_seconds]);

  // Web Audio analyser graph (only meaningful when real audio plays;
  // visualizer falls back to idle waveform otherwise)
  const ensureAudioGraph = () => {
    if (acRef.current || !audioRef.current) return;
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const AC: typeof AudioContext = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (!AC) return;
      const ac = new AC();
      const src = ac.createMediaElementSource(audioRef.current);
      const an = ac.createAnalyser();
      an.fftSize = 128;
      src.connect(an);
      an.connect(ac.destination);
      acRef.current = ac;
      analyserRef.current = an;
    } catch {
      // ignore — visualizer will use idle animation
    }
  };

  const handlePlayPause = async () => {
    const a = audioRef.current;
    if (!a) return;
    ensureAudioGraph();
    if (isPlaying) {
      a.pause();
      // freeze phantom offset
      const now = performance.now();
      const start = phantomRef.current.start ?? now;
      phantomRef.current = {
        start: null,
        offset: phantomRef.current.offset + (now - start) / 1000,
      };
      setIsPlaying(false);
    } else {
      try {
        await a.play();
        setHasRealAudio(true);
      } catch {
        // No file or autoplay denied — fall back to phantom
        setHasRealAudio(false);
      }
      phantomRef.current.start = performance.now();
      setIsPlaying(true);
    }
  };

  const seek = (pct: number) => {
    const t = pct * track.duration_seconds;
    setPosition(t);
    phantomRef.current = { start: performance.now(), offset: t };
    if (audioRef.current && hasRealAudio) audioRef.current.currentTime = t;
  };

  const progress = position / track.duration_seconds;

  return (
    <section
      id="player"
      className="px-6 md:px-10 py-12 border-b border-[color:var(--line-soft)]"
    >
      <div className="flex items-baseline justify-between mb-8 gap-4 flex-wrap">
        <div>
          <p className="meta-eyebrow mb-1">03 — PLAYER / N°001</p>
          <h2 className="font-grotesk text-2xl md:text-3xl font-medium tracking-tight">
            MANIKURE: full tracklist.
          </h2>
        </div>
        <p className="text-[11px] font-mono tracked text-[color:var(--muted)] max-w-xs">
          Seven tracks from the TRACKS folder. Audio is now wired to the staged files in <span className="text-[color:var(--ink)] opacity-80">/audio/</span>.
        </p>
      </div>

      {/* Now playing block */}
      <div className="border border-[color:var(--line)] rounded-md p-5 md:p-6 mb-6">
        <div className="flex items-baseline justify-between gap-4 flex-wrap mb-4">
          <div>
            <p className="font-mono text-[10px] tracked text-[color:var(--muted)]">
              NOW PLAYING — N°{track.num.toString().padStart(2, '0')}
            </p>
            <p className="font-grotesk text-xl md:text-2xl mt-1 tracking-tight">
              {track.title}
            </p>
          </div>
          <div className="font-mono text-[11px] tracked text-[color:var(--muted)] tabular-nums">
            <span className="text-[color:var(--ink)] opacity-80">
              {formatDuration(position)}
            </span>{' '}
            / {formatDuration(track.duration_seconds)}
          </div>
        </div>

        <Visualizer isPlaying={isPlaying} analyser={analyserRef.current} />

        {/* Seek bar */}
        <div className="mt-5">
          <button
            aria-label="Seek"
            className="block w-full h-[6px] bg-[color:var(--line)] rounded-full overflow-hidden relative cursor-pointer"
            onClick={(e) => {
              const r = (e.currentTarget as HTMLButtonElement).getBoundingClientRect();
              const x = (e as React.MouseEvent).clientX - r.left;
              seek(Math.max(0, Math.min(1, x / r.width)));
            }}
          >
            <span
              style={{ width: `${(progress * 100).toFixed(2)}%` }}
              className="absolute inset-y-0 left-0 bg-[color:var(--accent)]"
            />
          </button>
        </div>

        {/* Transport controls */}
        <div className="flex items-center gap-3 mt-5 flex-wrap">
          <button
            onClick={() => setTrackIdx((i) => (i - 1 + TRACKLIST.length) % TRACKLIST.length)}
            className="px-4 py-2 border border-[color:var(--line)] rounded-md font-mono text-[11px] tracked glow-on-hover"
            aria-label="Previous track"
          >
            ‹‹ PREV
          </button>
          <button
            onClick={handlePlayPause}
            className="px-6 py-2 border border-[color:var(--accent)] text-[color:var(--accent)] rounded-md font-mono text-[11px] tracked transition-all duration-300 hover:bg-[color:var(--accent-soft)]"
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? '■ PAUSE' : '▶ PLAY'}
          </button>
          <button
            onClick={() => setTrackIdx((i) => (i + 1) % TRACKLIST.length)}
            className="px-4 py-2 border border-[color:var(--line)] rounded-md font-mono text-[11px] tracked glow-on-hover"
            aria-label="Next track"
          >
            NEXT ››
          </button>
          <button
            onClick={() => setIsMuted((m) => !m)}
            disabled={!hasRealAudio}
            className="px-4 py-2 border border-[color:var(--line)] rounded-md font-mono text-[11px] tracked glow-on-hover disabled:opacity-40 disabled:cursor-not-allowed"
            aria-label={isMuted ? 'Unmute' : 'Mute'}
          >
            {isMuted ? 'UNMUTE' : 'MUTE'}
          </button>
          {!hasRealAudio && (
            <span className="ml-auto font-mono text-[9px] tracked text-[color:var(--muted)]">
              AUDIO STAGING — file not yet present
            </span>
          )}
        </div>

        {/* Lyrics */}
        {track.lyrics && track.lyrics.length > 0 && (
          <div className="mt-8 pt-5 border-t border-[color:var(--line-soft)]">
            <p className="font-mono text-[10px] tracked text-[color:var(--muted)] mb-3">
              LYRIC / EVIDENCE
            </p>
            <div className="space-y-2 font-grotesk text-[15px] md:text-[17px] leading-relaxed text-[color:var(--ink)] opacity-80 max-w-2xl">
              {track.lyrics.map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Tracklist */}
      <ol className="border border-[color:var(--line)] rounded-md divide-y divide-[color:var(--line-soft)]">
        {TRACKLIST.map((t, i) => {
          const active = i === trackIdx;
          return (
            <li key={t.slug}>
              <button
                onClick={() => setTrackIdx(i)}
                aria-current={active}
                className={[
                  'w-full flex items-center gap-4 px-4 md:px-5 py-3 text-left transition-colors',
                  active
                    ? 'bg-[color:var(--accent-soft)]'
                    : 'hover:bg-[color:var(--line-soft)]',
                ].join(' ')}
              >
                <span className="font-mono text-[10px] tracked text-[color:var(--muted)] w-8 tabular-nums">
                  N°{t.num.toString().padStart(2, '0')}
                </span>
                <span className={[
                  'font-grotesk text-[15px] tracking-tight flex-1',
                  active ? 'text-[color:var(--accent)]' : 'text-[color:var(--ink)] opacity-90',
                ].join(' ')}>
                  {t.title}
                </span>
                <span className="font-mono text-[10px] tracked text-[color:var(--muted)] tabular-nums">
                  {formatDuration(t.duration_seconds)}
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      {/* Hidden audio element */}
      <audio
        ref={audioRef}
        preload="none"
        crossOrigin="anonymous"
        className="hidden"
        onCanPlay={() => setHasRealAudio(true)}
        onLoadedData={() => setHasRealAudio(true)}
        onError={() => setHasRealAudio(false)}
      />
    </section>
  );
}
