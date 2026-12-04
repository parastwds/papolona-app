import {
  TIMING,
  VIDEO,
  buildTimeline,
  canMakeShareVideo,
  shareVideoFileName,
  TEMPLATE_VERSION,
} from '../src/features/share/video/timeline';

const series = (length: number, overrides = {}) => ({
  id: 's1',
  status: 'completed' as const,
  length,
  rarity:
    ({ 3: 'common', 6: 'epic', 12: 'mythic', 24: 'legendary' } as const)[
      length as 3 | 6 | 12 | 24
    ] ?? ('common' as const),
  artworkKey: 'butterfly_03',
  revealedTiles: Array.from({ length }, (_, i) => length - 1 - i),
  reference: 'CR3-00042',
  ...overrides,
});

describe('canMakeShareVideo', () => {
  it.each([3, 6, 12, 24])(
    'allows a completed series of %i readings',
    length => {
      expect(canMakeShareVideo(series(length))).toBe(true);
    },
  );

  it.each([1, 2])('refuses practice series of %i readings', length => {
    expect(canMakeShareVideo(series(length))).toBe(false);
  });

  it.each(['active', 'failed', 'abandoned'] as const)(
    'refuses a %s series',
    status => {
      expect(canMakeShareVideo(series(6, { status }))).toBe(false);
    },
  );

  it('refuses a series with emblems missing', () => {
    expect(canMakeShareVideo(series(6, { revealedTiles: [0, 1, 2] }))).toBe(
      false,
    );
  });
});

describe('buildTimeline', () => {
  it('reveals the butterflies in the order the readings revealed them', () => {
    const t = buildTimeline(series(6, { revealedTiles: [4, 0, 5, 1, 3, 2] }));
    const order = [...t.butterflies].sort((a, b) => a.appearAt - b.appearAt);
    // Tile 4 is row 1, column 1; tile 0 is the top left.
    expect(order[0].x).toBeGreaterThan(order[1].x);
    expect(order[0].y).toBeGreaterThan(order[1].y);
    expect(order[0].appearAt).toBe(TIMING.revealStart);
  });

  it.each([
    [3, 1],
    [6, 2],
    [12, 4],
    [24, 8],
  ])(
    'lays %i readings out three wide in %i rows, inside the video',
    (length, rows) => {
      const t = buildTimeline(series(length));
      const xs = new Set(t.butterflies.map(b => b.x));
      const ys = new Set(t.butterflies.map(b => b.y));
      expect(xs.size).toBe(3);
      expect(ys.size).toBe(rows);
      expect(t.frame.x).toBeGreaterThan(0);
      expect(t.frame.x + t.frame.width).toBeLessThan(VIDEO.width);
      expect(t.frame.y + t.frame.height).toBeLessThan(VIDEO.height - 200);
    },
  );

  it.each([3, 6, 12, 24])(
    'keeps a %i-reading video between 8 and 13 seconds, in whole frames',
    length => {
      const { duration } = buildTimeline(series(length));
      expect(duration).toBeGreaterThan(8);
      expect(duration).toBeLessThan(13);
      expect(
        Math.abs(
          duration * VIDEO.frameRate - Math.round(duration * VIDEO.frameRate),
        ),
      ).toBeLessThan(1e-9);
    },
  );

  it('names the level and tier', () => {
    const t = buildTimeline(series(12));
    expect(t.title).toBe('Level three reading');
    expect(t.subtitle).toBe('Dozen · 12 readings');
    expect(t.reference).toBe('CR3-00042');
  });

  it('gives the same script every time', () => {
    expect(buildTimeline(series(24))).toEqual(buildTimeline(series(24)));
  });

  it('versions the cached file name', () => {
    expect(shareVideoFileName('abc')).toBe(
      `share-abc-v${TEMPLATE_VERSION}.mp4`,
    );
  });
});
