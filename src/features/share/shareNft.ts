import { Linking, Platform } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import Share, { Social } from 'react-native-share';
import type { File } from 'expo-file-system';

import { STORE_LINKS } from '@/constants/storeLinks';
import type { NftSeries } from '@/services/session';
import { readingLevelOf, tierOf } from '@/features/series/artworks';
import type { Brand } from './component/BrandIcon';

/**
 * The post's caption: separate text, never drawn into the video. Most apps drop text shared
 * alongside a file, so it is copied to the clipboard as well, ready to paste.
 */
export function shareCaption(
  series: Pick<NftSeries, 'rarity' | 'length' | 'reference'>,
) {
  const level = readingLevelOf(series.rarity);
  const tier = tierOf(series).label;
  const what = level ? `My ${level.name}` : `My ${tier} reading`;
  return [
    `${what} on Papolona 🦋 ${tier}${
      series.reference ? ` · ${series.reference}` : ''
    }`,
    '',
    'Get Papolona:',
    `App Store: ${STORE_LINKS.appStore}`,
    `Google Play: ${STORE_LINKS.googlePlay}`,
  ].join('\n');
}

export type ShareTarget = Brand | 'more';

// The apps react-native-share can open with a file (stories need a Facebook app id: not used).
type DirectSocial = Exclude<
  Social,
  Social.InstagramStories | Social.FacebookStories
>;

type TargetInfo = {
  label: string;
  // How to tell it is installed: the URL scheme on iOS, the package on Android (both declared in
  // app.json's react-native-share plugin, or the check always says no).
  scheme?: string;
  androidPackage?: string;
  // Opens the app itself with the video, where the platform allows it; otherwise the share sheet.
  direct?: { ios?: DirectSocial; android?: DirectSocial };
};

// iOS can hand a video straight to Instagram and WhatsApp only (X takes text, Facebook needs its
// SDK); Android can hand it to any of them by package. TikTok has no direct route on either.
export const SHARE_TARGETS: Record<ShareTarget, TargetInfo> = {
  instagram: {
    label: 'Instagram',
    scheme: 'instagram://',
    androidPackage: 'com.instagram.android',
    direct: { ios: Social.Instagram, android: Social.Instagram },
  },
  tiktok: {
    label: 'TikTok',
    scheme: 'tiktok://',
    androidPackage: 'com.zhiliaoapp.musically',
  },
  whatsapp: {
    label: 'WhatsApp',
    scheme: 'whatsapp://',
    androidPackage: 'com.whatsapp',
    direct: { ios: Social.Whatsapp, android: Social.Whatsapp },
  },
  x: {
    label: 'X',
    scheme: 'twitter://',
    androidPackage: 'com.twitter.android',
    direct: { android: Social.Twitter },
  },
  facebook: {
    label: 'Facebook',
    scheme: 'fb://',
    androidPackage: 'com.facebook.katana',
    direct: { android: Social.Facebook },
  },
  more: { label: 'More' },
};

async function isInstalled(target: TargetInfo) {
  try {
    if (Platform.OS === 'android') {
      return target.androidPackage
        ? (await Share.isPackageInstalled(target.androidPackage)).isInstalled
        : false;
    }
    return target.scheme ? await Linking.canOpenURL(target.scheme) : false;
  } catch {
    return false;
  }
}

/** The system share sheet with the video (every app that takes a video is listed). */
async function openShareSheet(file: File) {
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Sharing is not available on this device.');
  }
  await Sharing.shareAsync(file.uri, {
    mimeType: 'video/mp4',
    UTI: 'public.mpeg-4',
    dialogTitle: 'Share your butterflies',
  });
}

const cancelled = (error: unknown) =>
  /did not share|cancel/i.test(String((error as Error)?.message ?? error));

/**
 * Shares the video to one app. Copies the caption first, then opens the app with the video where
 * the platform allows it, or the share sheet (the member picks the app there). Returns a line for
 * the member: what to do next.
 */
export async function shareVideoTo(
  target: ShareTarget,
  file: File,
  caption: string,
  // Hears the hint to show while the share sheet is open ("Choose TikTok in the list").
  onSheetHint?: (hint: string) => void,
): Promise<string> {
  await Clipboard.setStringAsync(caption);
  const info = SHARE_TARGETS[target];
  const social =
    Platform.OS === 'ios' ? info.direct?.ios : info.direct?.android;

  if (target !== 'more' && social && (await isInstalled(info))) {
    try {
      await Share.shareSingle({
        social,
        url: file.uri,
        type: 'video/mp4',
        filename: file.name,
        // Apps that take text with a video (WhatsApp on Android) post it as the caption.
        message: caption,
      });
      return 'Caption copied: paste it in your post.';
    } catch (error) {
      if (cancelled(error)) return '';
      // The app refused the file: the share sheet still works.
    }
  }
  if (target !== 'more') onSheetHint?.(`Choose ${info.label} in the list.`);
  await openShareSheet(file);
  return 'Caption copied: paste it in your post.';
}

/** Copies the caption, then opens the share sheet with the video. */
export async function shareVideoFile(file: File, caption: string) {
  await Clipboard.setStringAsync(caption);
  await openShareSheet(file);
}

/** Saves the video to the photo library. Returns false when the member declines access. */
export async function saveVideoToPhotos(file: File) {
  const { granted } = await MediaLibrary.requestPermissionsAsync(true);
  if (!granted) return false;
  await MediaLibrary.Asset.create(file.uri);
  return true;
}
