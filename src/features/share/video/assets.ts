import { Image } from 'react-native';
import { Skia, type SkImage } from '@shopify/react-native-skia';

import { artworkFor } from '@/features/series/artworks';
import type { ShareVideoAssets } from './drawFrame';
import type { ShareTimeline } from './timeline';

const WORDMARK = require('@assets/papolona_wordmark_gold.webp');
const TITLE_FONT = require('@assets/fonts/MontserratAlternates-Light.ttf');
const TEXT_FONT = require('@assets/fonts/JosefinSans-Regular.ttf');

// Bundled files load from Metro in development and from the app bundle in a release build;
// resolveAssetSource gives the right address for both.
const dataOf = (module: number) =>
  Skia.Data.fromURI(Image.resolveAssetSource(module).uri);

const imageOf = async (module: number): Promise<SkImage> => {
  const image = Skia.Image.MakeImageFromEncoded(await dataOf(module));
  if (!image) throw new Error('Could not load an image for the video.');
  return image;
};

const typefaceOf = async (module: number) => {
  const typeface = Skia.Typeface.MakeFreeTypeFaceFromData(await dataOf(module));
  if (!typeface) throw new Error('Could not load a font for the video.');
  return typeface;
};

/** Everything one video draws: its butterflies, the wordmark and the fonts. */
export async function loadShareVideoAssets(
  timeline: ShareTimeline,
): Promise<ShareVideoAssets> {
  const keys = [...new Set(timeline.butterflies.map(b => b.key))];
  const [images, wordmark, title, text] = await Promise.all([
    Promise.all(keys.map(key => imageOf(artworkFor(key)))),
    imageOf(WORDMARK),
    typefaceOf(TITLE_FONT),
    typefaceOf(TEXT_FONT),
  ]);
  return {
    butterflies: Object.fromEntries(keys.map((key, i) => [key, images[i]])),
    wordmark,
    titleFont: Skia.Font(title, 66),
    subtitleFont: Skia.Font(text, 38),
    factFont: Skia.Font(text, 44),
    endFont: Skia.Font(text, 46),
  };
}
