/**
 * Manikcure N°001 — live asset-backed tracklist.
 */
export type Track = {
  num: number;
  slug: string;
  title: string;
  duration_seconds: number;
  lyrics?: string[];
};

export const TRACKLIST: Track[] = [
  { num: 1, slug: '01-mania-intro', title: 'MANIA [INTRO]', duration_seconds: 84 },
  { num: 2, slug: '02-pvmnt', title: 'PVMNT', duration_seconds: 105 },
  { num: 3, slug: '03-selective', title: 'SELECTIVE', duration_seconds: 162 },
  { num: 4, slug: '04-p-star', title: 'P STAR', duration_seconds: 134 },
  { num: 5, slug: '05-villain-arc', title: 'VILLAIN ARC', duration_seconds: 179 },
  { num: 6, slug: '06-tmpr', title: 'TMPR', duration_seconds: 181 },
  { num: 7, slug: '07-kt-wierdoz-ots', title: 'KT WIERDoZ OTS', duration_seconds: 156 },
];

export function formatDuration(s: number): string {
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return `${m}:${r.toString().padStart(2, '0')}`;
}
