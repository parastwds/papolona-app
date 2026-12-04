import {
  FilterMode,
  MipmapMode,
  PaintStyle,
  Skia,
  TileMode,
  type SkCanvas,
  type SkFont,
  type SkImage,
} from '@shopify/react-native-skia';

import { TIMING, VIDEO, type ShareTimeline } from './timeline';

/**
 * Paints one frame of the share video at second `t`. Everything is arithmetic on `t`, so a frame is
 * always the same picture. These functions are worklets: the encoder calls them on its own thread.
 */

export type ShareVideoAssets = {
  // Butterfly images by key (see artworks.ts).
  butterflies: Record<string, SkImage>;
  wordmark: SkImage;
  titleFont: SkFont;
  subtitleFont: SkFont;
  factFont: SkFont;
  endFont: SkFont;
};

const BACKGROUND = '#050B07';
const GOLD_FRAME = '#D9C77E';
const GOLD_TEXT = '#E8D58A';
const CREAM = '#F1EEE0';
const END_LINE = 'Read your own butterflies';

// A fixed field of faint stars (a seeded generator, so every video has the same sky).
const STARS = (() => {
  let seed = 7;
  const next = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  return Array.from({ length: 70 }, () => ({
    x: next() * VIDEO.width,
    y: next() * VIDEO.height,
    r: 1 + next() * 2.2,
    phase: next(),
    speed: 0.3 + next() * 0.5,
  }));
})();

const clamp01 = (v: number) => {
  'worklet';
  return Math.min(1, Math.max(0, v));
};
const progress = (t: number, start: number, end: number) => {
  'worklet';
  return clamp01((t - start) / (end - start));
};
const easeOutCubic = (p: number) => {
  'worklet';
  return 1 - Math.pow(1 - p, 3);
};
const easeOutBack = (p: number) => {
  'worklet';
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
};
const easeInOutSine = (p: number) => {
  'worklet';
  return -(Math.cos(Math.PI * p) - 1) / 2;
};

const paintOf = (color: string, alpha = 1) => {
  'worklet';
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setColor(Skia.Color(color));
  paint.setAlphaf(clamp01(alpha));
  return paint;
};

const drawCentredText = (
  canvas: SkCanvas,
  text: string,
  font: SkFont,
  y: number,
  color: string,
  alpha: number,
) => {
  'worklet';
  if (alpha <= 0) return;
  const width = font.measureText(text).width;
  canvas.drawText(
    text,
    (VIDEO.width - width) / 2,
    y,
    paintOf(color, alpha),
    font,
  );
};

const drawImageIn = (
  canvas: SkCanvas,
  image: SkImage,
  x: number,
  y: number,
  width: number,
  height: number,
  alpha: number,
) => {
  'worklet';
  canvas.drawImageRectOptions(
    image,
    Skia.XYWHRect(0, 0, image.width(), image.height()),
    Skia.XYWHRect(x, y, width, height),
    FilterMode.Linear,
    MipmapMode.Linear,
    paintOf('#FFFFFF', alpha),
  );
};

const drawBackground = (
  canvas: SkCanvas,
  timeline: ShareTimeline,
  t: number,
) => {
  'worklet';
  canvas.drawColor(Skia.Color(BACKGROUND));
  const glow = Skia.Paint();
  glow.setShader(
    Skia.Shader.MakeRadialGradient(
      Skia.Point(timeline.center.x, timeline.center.y),
      1100,
      [
        Skia.Color('rgba(217, 199, 126, 0.16)'),
        Skia.Color('rgba(217, 199, 126, 0)'),
      ],
      null,
      TileMode.Clamp,
    ),
  );
  canvas.drawRect(Skia.XYWHRect(0, 0, VIDEO.width, VIDEO.height), glow);
  for (const star of STARS) {
    const twinkle =
      0.5 + 0.5 * Math.sin(2 * Math.PI * (t * star.speed + star.phase));
    canvas.drawCircle(
      star.x,
      star.y,
      star.r,
      paintOf(CREAM, 0.08 + 0.22 * twinkle),
    );
  }
};

/** One butterfly: pops in, flutters its wings three times, then breathes gently. */
const drawButterfly = (
  canvas: SkCanvas,
  image: SkImage,
  b: ShareTimeline['butterflies'][number],
  t: number,
) => {
  'worklet';
  const u = t - b.appearAt;
  if (u < 0) return;
  const pop = progress(u, 0, TIMING.pop);
  const opacity = easeOutCubic(pop);
  const scale = 0.55 + 0.45 * easeOutBack(pop);
  // Flutter: the wings fold (the width squashes) three times, fading out.
  const f = progress(u, 0, TIMING.flutter);
  const flap = f < 1 ? 0.42 * (1 - f) * Math.abs(Math.sin(3 * Math.PI * f)) : 0;
  // Then a slow breath, phased per butterfly, easing in so it starts from still.
  const idleAmp = 0.05 * progress(u, TIMING.flutter, TIMING.flutter + 0.8);
  const breath =
    idleAmp * (0.5 - 0.5 * Math.cos(2 * Math.PI * (t * 0.5 + b.phase)));
  const scaleX = scale * (1 - flap - breath);

  const inset = b.size * 0.07;
  const side = b.size - inset * 2;
  const cx = b.x + b.size / 2;
  const cy = b.y + b.size / 2;
  canvas.save();
  canvas.translate(cx, cy);
  canvas.scale(scaleX, scale);
  drawImageIn(canvas, image, -side / 2, -side / 2, side, side, opacity);
  canvas.restore();
};

const drawEndCard = (canvas: SkCanvas, assets: ShareVideoAssets, e: number) => {
  'worklet';
  if (e <= 0) return;
  canvas.drawRect(
    Skia.XYWHRect(0, 0, VIDEO.width, VIDEO.height),
    paintOf(BACKGROUND, e),
  );
  const { wordmark } = assets;
  const width = 640;
  const height = (width * wordmark.height()) / wordmark.width();
  const rise = (1 - e) * 30;
  drawImageIn(
    canvas,
    wordmark,
    (VIDEO.width - width) / 2,
    820 - height / 2 + rise,
    width,
    height,
    e,
  );
  drawCentredText(
    canvas,
    END_LINE,
    assets.endFont,
    820 + height / 2 + 120 + rise,
    CREAM,
    e * 0.9,
  );
};

export const drawShareFrame = (
  canvas: SkCanvas,
  timeline: ShareTimeline,
  assets: ShareVideoAssets,
  t: number,
) => {
  'worklet';
  drawBackground(canvas, timeline, t);

  const titleIn = easeOutCubic(
    progress(t, TIMING.titleIn[0], TIMING.titleIn[1]),
  );
  const lift = (1 - titleIn) * 24;
  drawCentredText(
    canvas,
    timeline.title,
    assets.titleFont,
    250 + lift,
    timeline.tierColor,
    titleIn,
  );
  drawCentredText(
    canvas,
    timeline.subtitle,
    assets.subtitleFont,
    330 + lift,
    CREAM,
    titleIn * 0.85,
  );

  // The set: frame and butterflies, zooming in slowly once every butterfly has arrived.
  const zoom =
    1 +
    0.05 *
      easeInOutSine(
        progress(t, timeline.revealEnd, timeline.endStart + TIMING.endFade),
      );
  canvas.save();
  canvas.translate(timeline.center.x, timeline.center.y);
  canvas.scale(zoom, zoom);
  canvas.translate(-timeline.center.x, -timeline.center.y);

  const frameIn = easeOutCubic(
    progress(t, TIMING.frameIn[0], TIMING.frameIn[1]),
  );
  if (frameIn > 0) {
    const { x, y, width, height } = timeline.frame;
    const rrect = Skia.RRectXY(Skia.XYWHRect(x, y, width, height), 28, 28);
    canvas.drawRRect(rrect, paintOf('#000000', 0.85 * frameIn));
    const stroke = paintOf(GOLD_FRAME, frameIn);
    stroke.setStyle(PaintStyle.Stroke);
    stroke.setStrokeWidth(4);
    canvas.drawRRect(rrect, stroke);
  }
  for (const b of timeline.butterflies) {
    const image = assets.butterflies[b.key];
    if (image) drawButterfly(canvas, image, b, t);
  }
  canvas.restore();

  // Its facts, once the set is whole.
  const factsIn = easeOutCubic(
    progress(t, timeline.revealEnd, timeline.revealEnd + 0.8),
  );
  if (timeline.reference) {
    const y = timeline.frame.y + timeline.frame.height + 100;
    drawCentredText(
      canvas,
      timeline.reference,
      assets.factFont,
      y,
      GOLD_TEXT,
      factsIn,
    );
  }

  // The wordmark, small, at the foot of every frame.
  const { wordmark } = assets;
  const markWidth = 260;
  const markHeight = (markWidth * wordmark.height()) / wordmark.width();
  drawImageIn(
    canvas,
    wordmark,
    (VIDEO.width - markWidth) / 2,
    VIDEO.height - 90 - markHeight,
    markWidth,
    markHeight,
    0.75 * titleIn,
  );

  drawEndCard(
    canvas,
    assets,
    easeInOutSine(
      progress(t, timeline.endStart, timeline.endStart + TIMING.endFade),
    ),
  );
};
