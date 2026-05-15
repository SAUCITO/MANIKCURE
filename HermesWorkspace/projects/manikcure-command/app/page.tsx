import Link from 'next/link';
import CommandHeader from './_components/command-header';
import ThemeSwitcher from './_components/theme-switcher';
import AudioPlayer from './_components/player/audio-player';
import PhotoGrid from './_components/archive/photo-grid';
import VideoGallery from './_components/archive/video-gallery';
import StatusBar from './_components/status-bar';

export default function Page() {
  return (
    <main className="min-h-screen flex flex-col">
      <CommandHeader />

      {/* HERO — welcome strip */}
      <section className="relative px-6 md:px-10 pt-14 pb-12 border-b border-[color:var(--line-soft)] overflow-hidden">
        <video
          className="absolute inset-0 w-full h-full object-cover opacity-25 pointer-events-none"
          src="/video/breathing-background.mp4"
          autoPlay
          muted
          loop
          playsInline
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-black/55 to-[color:var(--bg)]" />
        <div className="relative z-10">
          <p className="meta-eyebrow mb-4">01 — WELCOME</p>
          <h1 className="font-grotesk text-4xl md:text-6xl lg:text-7xl font-medium tracking-tight leading-[1.02] max-w-4xl">
            You are in the room now.
          </h1>
          <p className="mt-6 max-w-xl text-[15px] md:text-[16px] leading-relaxed text-[color:var(--ink)] opacity-80">
            The Command Center is the interior of Manikcure. The player runs the
            real tracklist for <span className="text-[color:var(--ink)] opacity-100">N°001 — MANIKCURE</span>.
            The archive holds the footage. The skin you wear is your choice.
            Treat this as evidence, not entertainment.
          </p>

          <div className="mt-10 flex flex-wrap gap-2 font-mono text-[10px] tracked text-[color:var(--muted)]">
            <a href="#ui-themes" className="px-3 py-1.5 border border-[color:var(--line)] rounded-full glow-on-hover">→ SKINS</a>
            <a href="#player" className="px-3 py-1.5 border border-[color:var(--line)] rounded-full glow-on-hover">→ PLAYER</a>
            <a href="#photo-archive" className="px-3 py-1.5 border border-[color:var(--line)] rounded-full glow-on-hover">→ PHOTO ARCHIVE</a>
            <a href="#video-archive" className="px-3 py-1.5 border border-[color:var(--line)] rounded-full glow-on-hover">→ VIDEO ARCHIVE</a>
            <Link href="/staging" className="px-3 py-1.5 border border-[color:var(--accent)] rounded-full text-[color:var(--accent)] bg-[color:var(--accent-soft)] glow-on-hover">
              → STAGING TERMINAL
            </Link>
          </div>
        </div>
      </section>

      <ThemeSwitcher />
      <AudioPlayer />
      <PhotoGrid />
      <VideoGallery />

      <StatusBar />
    </main>
  );
}
