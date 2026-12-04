import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  StatusBar,
  StyleSheet,
  useColorScheme,
} from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { useFonts } from 'expo-font';
import * as Notifications from 'expo-notifications';

// Component import
import { RootNavigator } from '@/navigation';
import { pruneShareVideos } from '@/features/share/video/shareVideo';
import ShareVideoLab from '@/features/share/screen/ShareVideoLab';
import {
  CACHE_BUSTER,
  PERSIST_MAX_AGE,
  queryClient,
  queryPersister,
} from '@/services/queryClient';

const navigationTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: '#020905',
    card: '#020905',
  },
};

const splashImage = require('./assets/papolona_splash.png');
// How long the splash shows before it fades into the app, and how long the fade takes.
const SPLASH_MS = 4000;
const SPLASH_FADE_MS = 800;
// The native launch screen is the splash's plain background colour (iOS renders launch-screen images at a low
// resolution, so the art would flash blurry); the art fades in over it once it has loaded.
const SPLASH_ART_FADE_IN_MS = 350;

// Clue strings are set in Doto, a dot matrix face, for their quantum origin (see CLUE_FONT); screen titles such
// as "Question 1" in Montserrat Alternates (see TITLE_FONT), and the question beneath in Josefin
// Sans (see THIN_TEXT_FONT).
// Development only: EXPO_PUBLIC_SHARE_VIDEO_LAB=1 opens the share video lab instead of the app.
const SHARE_VIDEO_LAB = __DEV__ && process.env.EXPO_PUBLIC_SHARE_VIDEO_LAB === '1';

const FONTS = {
  Doto: require('./assets/fonts/Doto-ExtraBold.ttf'),
  JosefinSansLight: require('./assets/fonts/JosefinSans-Light.ttf'),
  JosefinSansRegular: require('./assets/fonts/JosefinSans-Regular.ttf'),
  MontserratAlternatesLight: require('./assets/fonts/MontserratAlternates-Light.ttf'),
  MontserratAlternatesRegular: require('./assets/fonts/MontserratAlternates-Regular.ttf'),
  MontserratAlternatesMedium: require('./assets/fonts/MontserratAlternates-Medium.ttf'),
};

function App() {
  const isDarkMode = useColorScheme() === 'dark';
  // Loads while the splash shows; until then clue strings use the system font.
  useFonts(FONTS);
  // Opened by tapping a notification: straight to the screen it points to, no splash in the way.
  const [showSplash, setShowSplash] = useState(
    () => !Notifications.getLastNotificationResponse(),
  );
  const splashOpacity = useRef(new Animated.Value(1)).current;
  const splashArtOpacity = useRef(new Animated.Value(0)).current;
  const showSplashArt = () =>
    Animated.timing(splashArtOpacity, {
      toValue: 1,
      duration: SPLASH_ART_FADE_IN_MS,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();

  // The splash shows for SPLASH_MS, then fades into the app (the app loads behind it meanwhile).
  // A notification tapped while it shows closes it at once.
  useEffect(() => {
    if (!showSplash) return undefined;
    const timer = setTimeout(() => {
      Animated.timing(splashOpacity, {
        toValue: 0,
        duration: SPLASH_FADE_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) setShowSplash(false);
      });
    }, SPLASH_MS);
    return () => {
      clearTimeout(timer);
      splashOpacity.stopAnimation();
    };
    // Runs once, at launch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Share videos made with an older template are no longer wanted.
  useEffect(() => {
    try {
      pruneShareVideos();
    } catch {
      // A cache clean-up; never worth failing launch over.
    }
  }, []);
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener(() =>
      setShowSplash(false),
    );
    return () => sub.remove();
  }, []);

  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister: queryPersister,
        maxAge: PERSIST_MAX_AGE,
        buster: CACHE_BUSTER,
      }}
    >
      <SafeAreaProvider style={styles.container}>
        <StatusBar
          barStyle={showSplash || isDarkMode ? 'light-content' : 'dark-content'}
          hidden={showSplash}
        />
        {SHARE_VIDEO_LAB ? (
          <ShareVideoLab />
        ) : (
          <NavigationContainer theme={navigationTheme}>
            <RootNavigator />
          </NavigationContainer>
        )}
        {showSplash && !SHARE_VIDEO_LAB && (
          <Animated.View
            accessible
            accessibilityLabel="Papolona"
            style={[styles.splash, { opacity: splashOpacity }]}
          >
            <Animated.Image
              source={splashImage}
              resizeMode="cover"
              fadeDuration={0}
              onLoad={showSplashArt}
              style={[styles.splashImage, { opacity: splashArtOpacity }]}
            />
          </Animated.View>
        )}
      </SafeAreaProvider>
    </PersistQueryClientProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#020905',
  },
  splash: {
    ...StyleSheet.absoluteFill,
    zIndex: 1,
    backgroundColor: '#17200C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  splashImage: {
    width: '100%',
    height: '100%',
  },
});

export default App;
