import type { NftSeries } from '@/services/session';
import {
  EMBLEM_COLUMNS,
  emblemKeyFor,
  gridFor,
  hasEmblems,
  readingLevelOf,
  tierOf,
} from '@/features/series/artworks';

/**
 * The share video's script: what appears where, and when. Pure data, no drawing, so the same series
 * always gives the same video. drawFrame.ts paints it.
 *
 * Raise TEMPLATE_VERSION whenever the look or timing changes: cached videos carry the version in their
 * file name, so old ones are made again in the new style.
 */
export const TEMPLATE_VERSION = 2;

// Vertical, the shape Reels, Stories and TikTok expect.
export const VIDEO = {
  width: 1080,
  height: 1920,
  frameRate: 30,
  bitRate: 8_000_000,
} as const;

// Only a completed Level 1–4 series gets a video: 3, 6, 12 or 24 readings.
export const SHARE_VIDEO_LENGTHS = [3, 6, 12, 24] as const;

export const canMakeShareVideo = (
  series: Pick<NftSeries, 'status' | 'length' | 'revealedTiles' | 'artworkKey'>,
) =>
  series.status === 'completed' &&
  (SHARE_VIDEO_LENGTHS as readonly number[]).includes(series.length) &&
  series.revealedTiles.length === series.length &&
  hasEmblems(series);

// Seconds between one butterfly appearing and the next: shorter for longer series, so the reveal
// takes 2–5 seconds at every level.
const STEP_BY_LENGTH: Record<number, number> = {
  3: 0.8,
  6: 0.5,
  12: 0.3,
  24: 0.18,
};

export const TIMING = {
  // The title, gold frame and wordmark are there from the first frame: apps use the first frame
  // as the video's cover, so it must never be black. The first butterfly appears here.
  revealStart: 0.6,
  // Each butterfly pops in over this long, then flutters for flutter seconds.
  pop: 0.45,
  flutter: 0.9,
  // After the last flutter: the whole set holds, zooming in slowly, with its facts.
  hold: 2.5,
  // The end card crossfades in over endFade, then stays for endStay.
  endFade: 0.6,
  endStay: 2.4,
} as const;

// Where the set may sit: centred in this box, three butterflies wide.
const GRID_BOX = { top: 470, height: 1120, maxWidth: 900 };
// The gold frame's margin around the set.
const FRAME_PADDING = 28;

export type Rect = { x: number; y: number; width: number; height: number };

export type TimelineButterfly = {
  // The bundled butterfly image (a key of ARTWORKS in artworks.ts).
  key: string;
  // Its square cell.
  x: number;
  y: number;
  size: number;
  appearAt: number;
  // 0–1: where its gentle idle breathing starts, so the set doesn't breathe in lockstep.
  phase: number;
};

export type ShareTimeline = {
  version: number;
  // Seconds, a whole number of frames.
  duration: number;
  title: string;
  subtitle: string;
  reference: string | null;
  tierColor: string;
  frame: Rect;
  // The centre the set zooms in on during the hold.
  center: { x: number; y: number };
  butterflies: TimelineButterfly[];
  revealEnd: number;
  endStart: number;
};

const plural = (n: number) => `${n} ${n === 1 ? 'reading' : 'readings'}`;

/** The full script of one series' share video. Call only when canMakeShareVideo(series). */
export function buildTimeline(
  series: Pick<
    NftSeries,
    'length' | 'rarity' | 'artworkKey' | 'revealedTiles' | 'reference'
  >,
): ShareTimeline {
  const { rows } = gridFor(series.length);
  const cell = Math.min(
    GRID_BOX.maxWidth / EMBLEM_COLUMNS,
    GRID_BOX.height / rows,
  );
  const gridWidth = cell * EMBLEM_COLUMNS;
  const gridHeight = cell * rows;
  const gridX = (VIDEO.width - gridWidth) / 2;
  const gridY = GRID_BOX.top + (GRID_BOX.height - gridHeight) / 2;

  const step = STEP_BY_LENGTH[series.length] ?? 0.3;
  // revealedTiles is in the order the readings revealed them (the server appends each new tile).
  const butterflies = series.revealedTiles.map((tile, i) => ({
    key: emblemKeyFor(series.artworkKey, tile),
    x: gridX + (tile % EMBLEM_COLUMNS) * cell,
    y: gridY + Math.floor(tile / EMBLEM_COLUMNS) * cell,
    size: cell,
    appearAt: TIMING.revealStart + i * step,
    phase: (tile * 0.37) % 1,
  }));

  const lastAppear = butterflies.length
    ? butterflies[butterflies.length - 1].appearAt
    : TIMING.revealStart;
  const revealEnd = lastAppear + TIMING.flutter;
  const endStart = revealEnd + TIMING.hold;
  const rawDuration = endStart + TIMING.endFade + TIMING.endStay;
  const duration = Math.ceil(rawDuration * VIDEO.frameRate) / VIDEO.frameRate;

  const tier = tierOf(series);
  const level = readingLevelOf(series.rarity);
  return {
    version: TEMPLATE_VERSION,
    duration,
    title: level?.name ?? `${tier.label} reading`,
    subtitle: `${tier.label} · ${plural(series.length)}`,
    reference: series.reference ?? null,
    tierColor: tier.color,
    frame: {
      x: gridX - FRAME_PADDING,
      y: gridY - FRAME_PADDING,
      width: gridWidth + FRAME_PADDING * 2,
      height: gridHeight + FRAME_PADDING * 2,
    },
    center: { x: gridX + gridWidth / 2, y: gridY + gridHeight / 2 },
    butterflies,
    revealEnd,
    endStart,
  };
}

/** The cached video's file name: a new template version means a new file. */
export const shareVideoFileName = (seriesId: string) =>
  `share-${seriesId}-v${TEMPLATE_VERSION}.mp4`;
