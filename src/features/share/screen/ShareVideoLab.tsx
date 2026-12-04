import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { VideoView, useVideoPlayer } from 'expo-video';
import { File } from 'expo-file-system';

import type { NftSeries } from '@/services/session';
import NftDetailSheet from '@/features/collect/component/NftDetailSheet';
import { getShareVideo } from '../video/shareVideo';
import { shareCaption, shareVideoFile } from '../shareNft';

/**
 * Development only (EXPO_PUBLIC_SHARE_VIDEO_LAB=1): renders the share video for a sample series of
 * each level, times it and plays it, without signing in. Not reachable in a release build.
 */

const LEVELS = [
  {
    length: 3,
    rarity: 'common',
    artworkKey: 'butterfly_01',
    reference: 'CR1-00041',
  },
  {
    length: 6,
    rarity: 'epic',
    artworkKey: 'butterfly_04',
    reference: 'CR2-00043',
  },
  {
    length: 12,
    rarity: 'mythic',
    artworkKey: 'butterfly_07',
    reference: 'CR3-00042',
  },
  {
    length: 24,
    rarity: 'legendary',
    artworkKey: 'butterfly_10',
    reference: 'CR4-00007',
  },
] as const;

// A shuffled reveal order, fixed per level so every run is the same.
const revealOrder = (length: number) => {
  const tiles = Array.from({ length }, (_, i) => i);
  let seed = length * 97;
  for (let i = tiles.length - 1; i > 0; i -= 1) {
    seed = (seed * 16807) % 2147483647;
    const j = seed % (i + 1);
    [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
  }
  return tiles;
};

const sampleSeries = (level: (typeof LEVELS)[number]) => ({
  id: `lab-${level.length}`,
  status: 'completed' as const,
  length: level.length,
  rarity: level.rarity as NftSeries['rarity'],
  artworkKey: level.artworkKey,
  revealedTiles: revealOrder(level.length),
  reference: level.reference,
});

// A full NFT as the Gallery has it, to open the real NFT sheet.
const sampleNft = (level: (typeof LEVELS)[number]): NftSeries => ({
  ...sampleSeries(level),
  label: level.length === 12 ? 'Dozen' : 'Series',
  rows: level.length / 3,
  cols: 3,
  revealedCount: level.length,
  startedAt: '2026-11-01T10:00:00.000Z',
  lastReadingAt: '2026-11-20T10:00:00.000Z',
  deadlineAt: null,
  completedAt: '2026-11-20T10:00:00.000Z',
  nftEligible: true,
  publishedAt: null,
  mintChoice: 'mint',
  convertedAt: '2026-11-21T10:00:00.000Z',
});

const Player = ({ uri }: { uri: string }) => {
  const player = useVideoPlayer(uri, p => {
    p.loop = true;
    p.play();
  });
  return <VideoView player={player} style={styles.video} nativeControls />;
};

const ShareVideoLab = () => {
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [video, setVideo] = useState<{ file: File; length: number } | null>(
    null,
  );
  const [sheet, setSheet] = useState<NftSeries | null>(null);

  const add = (line: string) => {
    console.log(`[ShareVideoLab] ${line}`);
    setLog(l => [line, ...l].slice(0, 20));
  };

  const make = async (level: (typeof LEVELS)[number]) => {
    const series = sampleSeries(level);
    setBusy(`Level ${LEVELS.indexOf(level) + 1}: 0%`);
    const started = Date.now();
    try {
      const file = await getShareVideo(series, p =>
        setBusy(`Level ${LEVELS.indexOf(level) + 1}: ${Math.round(p * 100)}%`),
      );
      const seconds = ((Date.now() - started) / 1000).toFixed(1);
      add(
        `${level.length} readings: ${seconds}s, ${(
          (new File(file.uri).size ?? 0) / 1e6
        ).toFixed(1)} MB → ${file.name}`,
      );
      setVideo({ file, length: level.length });
    } catch (error) {
      add(`${level.length} readings FAILED: ${(error as Error).message}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Share video lab</Text>
        <View style={styles.row}>
          {LEVELS.map((level, i) => (
            <Pressable
              key={level.length}
              accessibilityRole="button"
              disabled={!!busy}
              onPress={() => make(level)}
              style={[styles.button, busy && styles.disabled]}
            >
              <Text style={styles.buttonText}>{`Level ${i + 1}`}</Text>
            </Pressable>
          ))}
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => setSheet(sampleNft(LEVELS[2]))}
          style={styles.button}
        >
          <Text style={styles.buttonText}>Open the Gallery NFT sheet</Text>
        </Pressable>
        {busy ? <Text style={styles.busy}>{busy}</Text> : null}
        {video ? (
          <>
            <Player key={video.file.uri} uri={video.file.uri} />
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                const level = LEVELS.find(l => l.length === video.length)!;
                shareVideoFile(
                  video.file,
                  shareCaption(sampleSeries(level)),
                ).catch(e => add(`Share failed: ${(e as Error).message}`));
              }}
              style={styles.button}
            >
              <Text style={styles.buttonText}>Share</Text>
            </Pressable>
          </>
        ) : null}
        {log.map((line, i) => (
          <Text key={`${i}-${line}`} style={styles.log}>
            {line}
          </Text>
        ))}
      </ScrollView>
      <NftDetailSheet
        detail={sheet ? { kind: 'own', series: sheet } : null}
        onClose={() => setSheet(null)}
        onOpen={() => setSheet(null)}
      />
    </SafeAreaView>
  );
};

export default ShareVideoLab;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#020905' },
  content: { padding: 16, gap: 12 },
  title: { color: '#F1EEE0', fontSize: 22 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D9C77E',
    alignSelf: 'flex-start',
  },
  disabled: { opacity: 0.4 },
  buttonText: { color: '#E8D58A', fontSize: 15 },
  busy: { color: '#E8D58A' },
  video: { width: '100%', aspectRatio: 9 / 16, backgroundColor: '#000' },
  log: { color: '#B4B8AB', fontSize: 12 },
});
