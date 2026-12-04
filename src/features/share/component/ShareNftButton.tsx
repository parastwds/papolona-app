import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Copy, Download, MoreHorizontal } from 'lucide-react-native';
import * as Clipboard from 'expo-clipboard';

import type { NftSeries } from '@/services/session';
import { font, hp } from '@/utils/responsive';
import {
  SHARE_TARGETS,
  saveVideoToPhotos,
  shareCaption,
  shareVideoTo,
  type ShareTarget,
} from '../shareNft';
import { getShareVideo } from '../video/shareVideo';
import { canMakeShareVideo } from '../video/timeline';
import BrandIcon from './BrandIcon';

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

type Action = ShareTarget | 'save';

type State =
  | { kind: 'idle' }
  | { kind: 'making'; progress: number }
  | { kind: 'note'; message: string; error?: boolean };

// Each app's round button, in its brand colour.
const TARGETS: { target: ShareTarget; background: string; border?: string }[] =
  [
    { target: 'instagram', background: '#FF0069' },
    {
      target: 'tiktok',
      background: '#000000',
      border: 'rgba(241, 238, 224, 0.35)',
    },
    { target: 'whatsapp', background: '#25D366' },
    { target: 'x', background: '#000000', border: 'rgba(241, 238, 224, 0.35)' },
    { target: 'facebook', background: '#0866FF' },
    { target: 'more', background: 'rgba(241, 238, 224, 0.12)' },
  ];

const isAbort = (error: unknown) => (error as Error)?.name === 'AbortError';

/**
 * "Share your butterflies": Instagram, TikTok, WhatsApp, X, Facebook, More, and Save to Photos, for
 * a completed Level 1–4 series. The video is made on the phone the first time (a few seconds, with
 * progress) and reused after that. Renders nothing for any other series.
 */
const ShareNftButton = ({ series }: { series: Series }) => {
  const [state, setState] = useState<State>({ kind: 'idle' });
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  if (!canMakeShareVideo(series)) return null;

  const caption = shareCaption(series);
  const note = (message: string, error = false) =>
    setState(message ? { kind: 'note', message, error } : { kind: 'idle' });

  const run = async (action: Action) => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setState({ kind: 'making', progress: 0 });
    try {
      const file = await getShareVideo(
        series,
        progress =>
          setState(s =>
            s.kind === 'making' ? { kind: 'making', progress } : s,
          ),
        controller.signal,
      );
      if (action === 'save') {
        const saved = await saveVideoToPhotos(file);
        note(
          saved
            ? 'Saved to your photos.'
            : 'Allow Papolona to add to your photos in Settings.',
          !saved,
        );
        return;
      }
      setState({ kind: 'idle' });
      note(await shareVideoTo(action, file, caption, hint => note(hint)));
    } catch (error) {
      if (isAbort(error)) return setState({ kind: 'idle' });
      note("Couldn't share the video. Try again.", true);
    } finally {
      if (abort.current === controller) abort.current = null;
    }
  };

  if (state.kind === 'making') {
    const percent = Math.round(state.progress * 100);
    return (
      <View style={styles.wrap} accessibilityLiveRegion="polite">
        <Text style={styles.heading}>{`Making your video… ${percent}%`}</Text>
        <View style={styles.track}>
          <View style={[styles.bar, { width: `${Math.max(3, percent)}%` }]} />
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => abort.current?.abort()}
          hitSlop={10}
        >
          <Text style={styles.link}>Cancel</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.heading}>Share your butterflies</Text>
      <View style={styles.row}>
        {TARGETS.map(({ target, background, border }) => {
          const { label } = SHARE_TARGETS[target];
          return (
            <Pressable
              key={target}
              accessibilityRole="button"
              accessibilityLabel={
                target === 'more' ? 'More ways to share' : `Share to ${label}`
              }
              onPress={() => run(target)}
              style={({ pressed }) => [
                styles.target,
                pressed && styles.pressed,
              ]}
            >
              <View
                style={[
                  styles.circle,
                  { backgroundColor: background },
                  border ? [styles.outlined, { borderColor: border }] : null,
                ]}
              >
                {target === 'more' ? (
                  <MoreHorizontal size={22} color={CREAM} strokeWidth={2} />
                ) : (
                  <BrandIcon brand={target} size={22} />
                )}
              </View>
              <Text
                style={styles.label}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={() => run('save')}
        style={styles.save}
        hitSlop={8}
      >
        <Download size={16} color={MUTED} strokeWidth={1.8} />
        <Text style={styles.link}>Save video to Photos</Text>
      </Pressable>
      {/* The caption that goes with the video, as its own text (it is copied on every share). */}
      <View style={styles.caption}>
        <Text style={styles.captionText} selectable>
          {caption}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Copy the caption"
          onPress={async () => {
            await Clipboard.setStringAsync(caption);
            note('Caption copied.');
          }}
          style={styles.copy}
          hitSlop={8}
        >
          <Copy size={14} color={GOLD} strokeWidth={1.8} />
          <Text style={styles.copyText}>Copy caption</Text>
        </Pressable>
      </View>
      {state.kind === 'note' ? (
        <Text style={[styles.note, state.error && styles.error]}>
          {state.message}
        </Text>
      ) : null}
    </View>
  );
};

export default ShareNftButton;

const CREAM = '#F1EEE0';
const GOLD = '#E8D58A';
const MUTED = '#B4B8AB';

const styles = StyleSheet.create({
  wrap: { marginTop: hp(16), gap: hp(12), alignItems: 'center' },
  heading: { color: GOLD, fontSize: font(15), alignSelf: 'flex-start' },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignSelf: 'stretch',
  },
  target: { alignItems: 'center', gap: 6, width: 58 },
  pressed: { opacity: 0.7 },
  circle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // TikTok and X are black: a faint ring keeps them visible on the dark sheet.
  outlined: { borderWidth: 1 },
  label: { color: MUTED, fontSize: font(11) },
  save: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  link: { color: MUTED, fontSize: font(14) },
  caption: {
    alignSelf: 'stretch',
    padding: 12,
    gap: 8,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(161, 190, 148, 0.35)',
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
  },
  captionText: { color: CREAM, fontSize: font(12), lineHeight: font(17) },
  copy: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-end',
  },
  copyText: { color: GOLD, fontSize: font(13) },
  note: { color: MUTED, fontSize: font(13), textAlign: 'center' },
  error: { color: '#E0574D' },
  track: {
    alignSelf: 'stretch',
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(217, 199, 126, 0.2)',
    overflow: 'hidden',
  },
  bar: { height: 4, backgroundColor: GOLD },
});
