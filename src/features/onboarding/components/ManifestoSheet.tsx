import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { X } from 'lucide-react-native';

import AppBottomModal from '@/components/AppBottomModal';
import { MANIFESTO, MANIFESTO_TITLE } from '../manifesto';

// The welcome screen's butterfly, behind the text (the sheet veils it so the text stays readable).
const BUTTERFLY = require('@assets/welcome_butterfly_bg.webp');

type Props = { visible: boolean; onClose: () => void };

/** The Papolona Manifesto in full, in a sheet over the welcome screen: optional reading before joining. */
const ManifestoSheet = ({ visible, onClose }: Props) => (
  <AppBottomModal
    visible={visible}
    onClose={onClose}
    background={BUTTERFLY}
    fadeEdges
  >
    <View style={styles.header}>
      <Text accessibilityRole="header" style={styles.title}>
        {MANIFESTO_TITLE}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close the manifesto"
        hitSlop={10}
        onPress={onClose}
        style={({ pressed }) => [styles.close, pressed && styles.pressed]}
      >
        <X size={18} color="#F1EEE0" strokeWidth={1.8} />
      </Pressable>
    </View>
    <View style={styles.divider} />
    {MANIFESTO.map((paragraph, index) => (
      <Text
        key={index}
        // A one-line paragraph, if the text has one, reads as a statement.
        style={[styles.paragraph, paragraph.length < 60 && styles.statement]}
      >
        {paragraph}
      </Text>
    ))}
    <Pressable
      accessibilityRole="button"
      onPress={onClose}
      style={({ pressed }) => [styles.done, pressed && styles.pressed]}
    >
      <Text style={styles.doneText}>Close</Text>
    </Pressable>
  </AppBottomModal>
);

export default ManifestoSheet;

const GOLD = '#E8D58A';

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { flex: 1, color: GOLD, fontFamily: 'serif', fontSize: 24 },
  close: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(232, 213, 138, 0.4)',
    borderRadius: 18,
  },
  pressed: { opacity: 0.7 },
  divider: {
    width: 72,
    height: 1,
    marginTop: 12,
    marginBottom: 4,
    backgroundColor: 'rgba(232, 213, 138, 0.6)',
  },
  paragraph: {
    marginTop: 14,
    color: '#DCE0D6',
    fontSize: 15,
    lineHeight: 23,
  },
  statement: { color: GOLD, fontFamily: 'serif', fontSize: 18, lineHeight: 25 },
  done: {
    height: 48,
    marginTop: 24,
    marginBottom: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: '#70864D',
    backgroundColor: 'rgba(54, 75, 43, 0.84)',
  },
  doneText: { color: '#E8D99F', fontSize: 15, fontWeight: '600' },
});
