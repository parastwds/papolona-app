import { Directory, File, Paths } from 'expo-file-system';
import { exportVideoComposition } from '@azzapp/react-native-skia-video';

import type { NftSeries } from '@/services/session';
import { loadShareVideoAssets } from './assets';
import { drawShareFrame } from './drawFrame';
import {
  TEMPLATE_VERSION,
  VIDEO,
  buildTimeline,
  canMakeShareVideo,
  shareVideoFileName,
} from './timeline';

/**
 * Share videos are made on the phone, from code, and kept as plain files in the app's cache folder.
 * A series' video never changes for a given template version, so once made it is reused; if the
 * system clears the cache, the next share makes it again, identical.
 */
const videoDir = () => new Directory(Paths.cache, 'share-videos');

// The encoder wants a plain path, not a file:// URL.
const pathOf = (file: File) =>
  decodeURIComponent(file.uri.replace(/^file:\/\//, ''));

export type ShareVideoProgress = (fraction: number) => void;

type Series = Pick<
  NftSeries,
  | 'id'
  | 'status'
  | 'length'
  | 'rarity'
  | 'artworkKey'
  | 'revealedTiles'
  | 'reference'
>;

/** The video's file, if it was made before (no rendering). */
export function cachedShareVideo(series: Pick<NftSeries, 'id'>): File | null {
  const file = new File(videoDir(), shareVideoFileName(series.id));
  return file.exists && (file.size ?? 0) > 0 ? file : null;
}

// One render per series even if Share is tapped twice; every caller hears the progress.
const renders = new Map<
  string,
  {
    promise: Promise<File>;
    listeners: Set<ShareVideoProgress>;
    abort: AbortController;
  }
>();

async function render(
  series: Series,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
) {
  const dir = videoDir();
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const target = new File(dir, shareVideoFileName(series.id));
  // Written under a temporary name and renamed when complete, so a half-made file is never reused.
  const partial = new File(dir, `${shareVideoFileName(series.id)}.part.mp4`);
  if (partial.exists) partial.delete();

  const timeline = buildTimeline(series);
  const assets = await loadShareVideoAssets(timeline);
  try {
    await exportVideoComposition({
      // No source videos: every frame is drawn.
      videoComposition: { duration: timeline.duration, items: [] },
      drawFrame: ({ canvas, currentTime }) => {
        'worklet';
        drawShareFrame(canvas, timeline, assets, currentTime);
      },
      outPath: pathOf(partial),
      width: VIDEO.width,
      height: VIDEO.height,
      frameRate: VIDEO.frameRate,
      bitRate: VIDEO.bitRate,
      abortSignal: signal,
      onProgress: ({ framesCompleted, nbFrames }) =>
        onProgress(nbFrames ? framesCompleted / nbFrames : 0),
    });
  } catch (error) {
    if (partial.exists) partial.delete();
    throw error;
  }
  if (target.exists) target.delete();
  partial.move(target);
  return target;
}

/**
 * The share video of a completed Level 1–4 series: from the cache when it was made before, otherwise
 * made now (seconds; onProgress hears 0–1). Pass a signal to stop waiting; the render stops when no
 * one is waiting for it any more.
 */
export async function getShareVideo(
  series: Series,
  onProgress?: ShareVideoProgress,
  signal?: AbortSignal,
): Promise<File> {
  if (!canMakeShareVideo(series)) {
    throw new Error('Only a completed Level 1–4 reading has a video.');
  }
  const cached = cachedShareVideo(series);
  if (cached) return cached;

  let job = renders.get(series.id);
  if (!job) {
    const listeners = new Set<ShareVideoProgress>();
    const abort = new AbortController();
    const promise = render(
      series,
      f => listeners.forEach(l => l(f)),
      abort.signal,
    ).finally(() => renders.delete(series.id));
    job = { promise, listeners, abort };
    renders.set(series.id, job);
  }
  const current = job;
  if (onProgress) current.listeners.add(onProgress);
  const stopListening = () => {
    if (onProgress) current.listeners.delete(onProgress);
  };

  if (!signal) return current.promise.finally(stopListening);
  return new Promise<File>((resolve, reject) => {
    const onAbort = () => {
      stopListening();
      if (current.listeners.size === 0) current.abort.abort();
      const error = new Error('Cancelled');
      error.name = 'AbortError';
      reject(error);
    };
    if (signal.aborted) return onAbort();
    signal.addEventListener('abort', onAbort);
    current.promise.then(resolve, reject).finally(() => {
      signal.removeEventListener('abort', onAbort);
      stopListening();
    });
  });
}

/** Deletes videos made with an older template version, and leftovers of interrupted renders. */
export function pruneShareVideos() {
  const dir = videoDir();
  if (!dir.exists || renders.size > 0) return;
  const current = `-v${TEMPLATE_VERSION}.mp4`;
  for (const entry of dir.list()) {
    if (entry instanceof File && !entry.name.endsWith(current)) entry.delete();
  }
}
