import EdgeFade from '@/components/EdgeFade';
import { COLORS } from '@/theme/colors';
import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Image,
  ImageSourcePropType,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';

const { height: SCREEN_HEIGHT } = Dimensions.get('window');
const SHEET_PADDING_BOTTOM = 30;
const SHEET_PADDING_TOP = 12;
const HANDLE_HEIGHT = 4;
const HANDLE_GAP = 20;
// With faded edges the content scrolls up under the handle, so the handle's zone is padding inside it.
const HANDLE_ZONE = SHEET_PADDING_TOP + HANDLE_HEIGHT + HANDLE_GAP;
// How far the content scrolls before the top fade is fully in.
const TOP_FADE_RAMP = 40;

interface AppBottomModalProps {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
  // Artwork laid behind the sheet's content, under a veil that keeps text readable.
  background?: ImageSourcePropType;
  // For long reading: the content runs to the sheet's bottom edge and dissolves into the dark
  // there, and, once scrolled, dissolves under the handle at the top, instead of being cut off
  // at a line at either edge.
  fadeEdges?: boolean;
}

/**
 * Height of the on-screen keyboard. With edge-to-edge Android the window no
 * longer resizes for the keyboard, so the sheet lifts itself by this amount.
 */
const useKeyboardHeight = () => {
  const [height, setHeight] = useState(0);

  useEffect(() => {
    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, event =>
      setHeight(event.endCoordinates.height),
    );
    const hide = Keyboard.addListener(hideEvent, () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  return height;
};

const AppBottomModal: React.FC<AppBottomModalProps> = ({
  visible,
  onClose,
  children,
  background,
  fadeEdges = false,
}) => {
  const keyboardHeight = useKeyboardHeight();
  // The top fade shows only once the content is scrolled, so it never dims the first lines at rest.
  const scrollY = useRef(new Animated.Value(0)).current;
  const topFadeOpacity = scrollY.interpolate({
    inputRange: [0, TOP_FADE_RAMP],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        {/* Backdrop */}
        <Pressable style={styles.backdrop} onPress={onClose} />

        {/* Bottom Modal */}
        <View
          style={[
            styles.modalContainer,
            fadeEdges && styles.flushTop,
            {
              paddingBottom:
                (fadeEdges ? 0 : SHEET_PADDING_BOTTOM) + keyboardHeight,
            },
          ]}
        >
          {background ? (
            <>
              <Image
                source={background}
                resizeMode="cover"
                style={styles.artwork}
              />
              <View style={styles.veil} />
            </>
          ) : null}

          {/* Drag indicator (drawn over the content instead when the content scrolls up under it) */}
          {fadeEdges ? null : <View style={styles.handle} />}

          {/* Scrolls when the content does not fit above the keyboard */}
          <View style={[styles.content, fadeEdges && styles.bleed]}>
            <Animated.ScrollView
              style={styles.content}
              contentContainerStyle={fadeEdges && styles.fadedContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              onScroll={
                fadeEdges
                  ? Animated.event(
                      [{ nativeEvent: { contentOffset: { y: scrollY } } }],
                      { useNativeDriver: true },
                    )
                  : undefined
              }
              scrollEventThrottle={16}
            >
              {children}
            </Animated.ScrollView>
            {fadeEdges ? (
              <>
                <Animated.View
                  pointerEvents="none"
                  style={[styles.topFade, { opacity: topFadeOpacity }]}
                >
                  <EdgeFade
                    edge="top"
                    height={HANDLE_ZONE + TOP_FADE_RAMP}
                    // Text passing under the handle stays hidden; it clears below the handle.
                    hold={HANDLE_ZONE - 8}
                  />
                </Animated.View>
                <EdgeFade edge="bottom" height={72} />
              </>
            ) : null}
          </View>
          {fadeEdges ? (
            <View
              pointerEvents="none"
              style={[styles.handle, styles.handleOver]}
            />
          ) : null}
        </View>
      </View>
    </Modal>
  );
};

export default AppBottomModal;

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },

  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },

  modalContainer: {
    minHeight: SCREEN_HEIGHT * 0.3,
    maxHeight: '94%',
    backgroundColor: COLORS.bottomBg,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: SHEET_PADDING_TOP,
    // Clips the artwork to the rounded top corners.
    overflow: 'hidden',
  },

  // The content reaches the sheet's top edge, under the handle.
  flushTop: { paddingTop: 0 },

  // Sized to the sheet, which is as tall as its content.
  artwork: {
    ...StyleSheet.absoluteFill,
    width: undefined,
    height: undefined,
  },

  veil: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(7, 13, 10, 0.66)',
  },

  // Shrinks to fit the sheet's maxHeight, so content taller than that scrolls rather than being cut off.
  content: {
    flexGrow: 0,
    flexShrink: 1,
  },

  // Room to scroll the last line clear of the fade.
  fadedContent: {
    paddingTop: HANDLE_ZONE,
    paddingHorizontal: 20,
    paddingBottom: SHEET_PADDING_BOTTOM + 28,
  },

  topFade: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: HANDLE_ZONE + TOP_FADE_RAMP,
  },

  // Spans the whole sheet, past its side padding, so the fade at the bottom has no visible sides.
  bleed: { marginHorizontal: -20 },

  handle: {
    width: 45,
    height: HANDLE_HEIGHT,
    borderRadius: 4,
    backgroundColor: '#666666',
    alignSelf: 'center',
    marginBottom: HANDLE_GAP,
  },

  // Centred by the handle's own alignSelf, since it sets no left or right.
  handleOver: {
    position: 'absolute',
    top: SHEET_PADDING_TOP,
  },
});
