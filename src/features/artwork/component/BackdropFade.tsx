import React from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import {
  Canvas,
  Group,
  Image,
  LinearGradient,
  Paint,
  Rect,
  useImage,
  vec,
} from '@shopify/react-native-skia';

/**
 * How the screen dims its background picture: clear down to `from`, then darkening to `opacity`
 * black by `to` (shares of the screen's height). The moon, above `from`, keeps its full glow.
 */
export type BackdropDim = { from: number; to: number; opacity: number };

type Props = {
  // The same dimming the screen lays over the picture, so the strip matches what is behind it.
  dim?: BackdropDim;
  // The screen's own background picture (drawn full screen, cover).
  source: number;
  edge: 'top' | 'bottom';
  // Where this strip sits on the screen, from the top, and how tall it is.
  screenY: number;
  height: number;
};

/**
 * Dissolves the edge of a scrolling area into the picture behind it. A dark gradient would show as
 * a band on artwork, so this redraws the same piece of the background picture over the content,
 * solid at the edge and clear towards the middle: the content fades into the picture itself.
 */
const BackdropFade = ({ source, edge, screenY, height, dim }: Props) => {
  const { width, height: screenHeight } = useWindowDimensions();
  const image = useImage(source);
  if (!image) return null;

  // The picture as the screen draws it: scaled to cover, centred.
  const scale = Math.max(
    width / image.width(),
    screenHeight / image.height(),
  );
  const drawnWidth = image.width() * scale;
  const drawnHeight = image.height() * scale;
  // Solid for the last few points at the edge itself: a gradient that only just reaches solid
  // there lets a hairline of the content show where the strip meets the edge.
  const EDGE = 4;
  const [solid, clear] =
    edge === 'top' ? [EDGE, height] : [height - EDGE, 0];

  return (
    <Canvas
      pointerEvents="none"
      style={[styles.strip, edge === 'top' ? styles.top : styles.bottom, { height }]}
    >
      {/* One layer: the picture, its dimming, then a gradient that keeps only the edge side. */}
      <Group layer={<Paint />}>
        <Image
          image={image}
          fit="fill"
          x={(width - drawnWidth) / 2}
          y={(screenHeight - drawnHeight) / 2 - screenY}
          width={drawnWidth}
          height={drawnHeight}
        />
        {dim ? (
          <Rect x={0} y={0} width={width} height={height}>
            <LinearGradient
              start={vec(0, screenHeight * dim.from - screenY)}
              end={vec(0, screenHeight * dim.to - screenY)}
              colors={['rgba(0, 0, 0, 0)', `rgba(0, 0, 0, ${dim.opacity})`]}
            />
          </Rect>
        ) : null}
        <Rect x={0} y={0} width={width} height={height} blendMode="dstIn">
          <LinearGradient
            start={vec(0, solid)}
            end={vec(0, clear)}
            colors={['#000000', '#00000000']}
          />
        </Rect>
      </Group>
    </Canvas>
  );
};

export default BackdropFade;

const styles = StyleSheet.create({
  strip: { position: 'absolute', left: 0, right: 0 },
  top: { top: 0 },
  bottom: { bottom: 0 },
});
