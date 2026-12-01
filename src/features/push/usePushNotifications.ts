import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useNavigation } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';

import { BOTTOMTABSCREN, SCREENS } from '@/constants/screens';
import { queryKeys } from '@/services/queryKeys';
import { useClueStatus, useUserSettings } from '@/services/queries';
import { syncReadingWarning } from '@/services/readingWarning';
import { pushDataOf, registerForPush, watchTokenChanges, type PushData } from '@/services/push';

// The tabs a push can open; any other screen name is a stack screen.
const TABS = new Set<string>(Object.values(BOTTOMTABSCREN));

// What a push's arrival makes stale, so the screen it opens shows it.
const STALE: Record<string, readonly (readonly unknown[])[]> = {
  messages: [queryKeys.dmsAll, queryKeys.profileAccessRequests],
  market: [queryKeys.offers, queryKeys.adoptionAll, queryKeys.marketAll, queryKeys.seriesAll, queryKeys.penniesAll, queryKeys.artAll],
  membership: [queryKeys.membership],
  readings: [],
};

/**
 * For a signed-in user: saves this device's push token when push is already allowed (it never asks
 * here), keeps it saved when Expo rotates it, refreshes what a push is about as it arrives, and opens the
 * screen a tapped push points to, also when the tap started the app.
 */
export function usePushNotifications() {
  // The latest reading: its last-hour warning is scheduled on the phone (see readingWarning), and kept
  // in step as it is drawn, judged or expires, or readings notifications are turned off.
  const lastClue = useClueStatus().data?.lastClue ?? null;
  const readingsOn = useUserSettings().data?.push?.readings !== false;
  useEffect(() => {
    const sync = () => syncReadingWarning(lastClue, readingsOn).catch(() => undefined);
    sync();
    // Back in the app (permission just granted in Settings, say): checked again.
    const sub = AppState.addEventListener('change', state => state === 'active' && sync());
    return () => sub.remove();
  }, [lastClue, readingsOn]);

  // The tabs' own navigation: navigating to a stack screen bubbles up to the root stack.
  const navigation = useNavigation<{ navigate: (...args: unknown[]) => void }>();
  const queryClient = useQueryClient();
  const handled = useRef<string | null>(null);

  useEffect(() => {
    registerForPush().catch(() => undefined);
    const tokenSub = watchTokenChanges();

    const refresh = (data: PushData | null) => {
      for (const key of STALE[data?.category ?? ''] ?? []) {
        queryClient.invalidateQueries({ queryKey: key });
      }
    };

    const open = (response: Notifications.NotificationResponse | null) => {
      const data = pushDataOf(response);
      if (!response || !data?.screen) return;
      // A response is delivered once, but the cold-start one may also come through the listener.
      const id = response.notification.request.identifier;
      if (handled.current === id) return;
      handled.current = id;
      refresh(data);
      if (TABS.has(data.screen)) {
        navigation.navigate(SCREENS.mainTabs, { screen: data.screen });
      } else {
        navigation.navigate(data.screen, data.params ?? {});
      }
      Notifications.clearLastNotificationResponse();
    };

    // Tapped while the app was closed: the tap that started it.
    open(Notifications.getLastNotificationResponse());
    const receivedSub = Notifications.addNotificationReceivedListener(n =>
      refresh((n.request.content.data ?? null) as PushData | null),
    );
    const responseSub = Notifications.addNotificationResponseReceivedListener(open);
    return () => {
      tokenSub.remove();
      receivedSub.remove();
      responseSub.remove();
    };
  }, [navigation, queryClient]);
}
