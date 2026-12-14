import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';

import { savePushToken } from './session';

/**
 * Push notifications (expo-notifications, sent by the backend through Expo's push service).
 *
 * - Shown while the app is open too, as a banner.
 * - Android channels, one per category the user can turn off in Notifications settings.
 * - The device's Expo push token is saved for the signed-in session (signing out removes it on the
 *   server). Getting one needs the EAS project id (app.json extra.eas.projectId, from `eas init`);
 *   without it, push stays off and `registerForPush` says why.
 * - Each push carries { screen, params } in its data: tapping it opens that screen (see openFromPush).
 */

export type PushCategory = 'readings' | 'messages' | 'market' | 'membership';

export type PushData = {
  screen?: string;
  params?: Record<string, unknown>;
  category?: PushCategory;
};

const CHANNELS: { id: PushCategory; name: string; description: string }[] = [
  { id: 'readings', name: 'Readings', description: 'Your daily reading, the last 15 minutes of a reading and your reminders.' },
  { id: 'messages', name: 'Messages', description: 'Messages, message requests and requests to see your profile.' },
  { id: 'market', name: 'Marketplace', description: 'Offers, bids, auctions and sales.' },
  { id: 'membership', name: 'Membership', description: 'Staying active and your membership.' },
];

// Whether the app has asked for permission on its own (it asks once, after the first reading).
const ASKED_KEY = 'papolona.pushAsked';

// Foreground: show it as a banner and in the list, with sound.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/** Android needs a channel before it shows the permission prompt (Android 13+) or any notification. */
async function ensureChannels() {
  if (Platform.OS !== 'android') return;
  await Promise.all(
    CHANNELS.map(c =>
      Notifications.setNotificationChannelAsync(c.id, {
        name: c.name,
        description: c.description,
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#D9C77E',
      }),
    ),
  );
}

export const projectId = (): string | undefined =>
  Constants?.expoConfig?.extra?.eas?.projectId ?? Constants?.easConfig?.projectId ?? undefined;

export type PushStatus =
  // Allowed, and the token is saved: pushes arrive.
  | 'on'
  // Not asked yet.
  | 'undetermined'
  // Turned off in the phone's settings: only there can it be turned back on.
  | 'denied'
  // Allowed, but the app has no EAS project id yet, so no push token.
  | 'unconfigured'
  // Allowed, but the token could not be fetched or saved (offline, say): tried again later.
  | 'error';

/** Whether pushes can reach this device, without asking anything. */
export async function pushPermission(): Promise<'granted' | 'denied' | 'undetermined'> {
  const { status } = await Notifications.getPermissionsAsync();
  return status === 'granted' ? 'granted' : status === 'denied' ? 'denied' : 'undetermined';
}

let savedToken: string | null = null;

/** Fetches this device's Expo push token and saves it for the signed-in session. */
async function saveToken(): Promise<PushStatus> {
  const id = projectId();
  if (!id) return 'unconfigured';
  try {
    const token = (await Notifications.getExpoPushTokenAsync({ projectId: id })).data;
    if (token !== savedToken) {
      await savePushToken(token, Platform.OS);
      savedToken = token;
    }
    return 'on';
  } catch {
    return 'error';
  }
}

/**
 * Turns push on for this device: asks for permission when `ask` and it was never asked, then saves the
 * token. Resolves to where push stands.
 */
export async function registerForPush({ ask = false } = {}): Promise<PushStatus> {
  await ensureChannels();
  let status = await pushPermission();
  if (status === 'undetermined' && ask) {
    status = (await Notifications.requestPermissionsAsync()).status === 'granted' ? 'granted' : 'denied';
    await SecureStore.setItemAsync(ASKED_KEY, '1').catch(() => undefined);
  }
  if (status !== 'granted') return status;
  return saveToken();
}

/**
 * Asks once, at a moment the user sees why (after their first reading), never again on its own: the
 * Notifications settings screen can still turn push on.
 */
export async function askForPushOnce(): Promise<void> {
  const asked = await SecureStore.getItemAsync(ASKED_KEY).catch(() => null);
  if (asked) return;
  if ((await pushPermission()) !== 'undetermined') return;
  await registerForPush({ ask: true });
}

/** Expo can rotate a device's token: the new one is saved. Returns the subscription to remove. */
export const watchTokenChanges = () =>
  Notifications.addPushTokenListener(() => {
    savedToken = null;
    saveToken().catch(() => undefined);
  });

/** The { screen, params } a tapped notification carries. */
export const pushDataOf = (response: Notifications.NotificationResponse | null): PushData | null => {
  if (!response) return null;
  const data = response.notification.request.content.data as
    | (PushData & { body?: unknown })
    | undefined;
  if (!data || typeof data !== 'object') return null;
  // Expo's service puts our data under `body`; a tap that starts the app can hand over the whole
  // payload, with it still nested there.
  if (!data.screen && data.body && typeof data.body === 'object') return data.body as PushData;
  return data;
};
