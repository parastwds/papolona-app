import React from 'react';
import {
  Image,
  ImageStyle,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
  useWindowDimensions,
} from 'react-native';

const BUTTERFLY = require('../../assets/onboarding_butterfly_bg.webp');

// The butterfly is drawn this share of the screen's height above where the picture has it, so the
// screens' Papolona wordmark falls on its lower wings (the client's layout). The picture is black
// below the butterfly, like the strip this leaves at the bottom.
const RAISE = 0.03;

interface ButterflyBackgroundProps {
  style?: StyleProp<ViewStyle>;
  imageStyle?: StyleProp<ImageStyle>;
  children?: React.ReactNode;
}

/**
 * The onboarding and auth background: the butterfly on plain dark, without swirls. A drop-in for
 * <ImageBackground source={butterfly} resizeMode="cover">.
 *
 * It used to swap between two frames so the antennae seemed to twitch. The client's cleaner
 * picture came as a single frame, so it is still for now: to bring the twitch back, add a second
 * frame of this same picture (antennae moved) and fade between the two.
 */
const ButterflyBackground = ({
  style,
  imageStyle,
  children,
}: ButterflyBackgroundProps) => {
  const { height } = useWindowDimensions();
  return (
    <View style={[style, styles.backdrop]}>
      <Image
        source={BUTTERFLY}
        resizeMode="cover"
        style={[
          StyleSheet.absoluteFill,
          styles.frame,
          { transform: [{ translateY: -height * RAISE }] },
          imageStyle,
        ]}
      />
      {children}
    </View>
  );
};

export default ButterflyBackground;

const styles = StyleSheet.create({
  frame: { width: '100%', height: '100%' },
  // The picture's own black, so the strip under the raised picture doesn't show.
  backdrop: { backgroundColor: '#000000' },
});
