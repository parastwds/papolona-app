import * as Notifications from 'expo-notifications';

import type { Reading } from './session';

/**
 * The "less than an hour left" warning for an open reading, scheduled on the phone itself: it fires at
 * the reading's deadline minus an hour even with the app closed, offline, and without push being set up
 * on the server. One warning at a time, for the latest reading; it is cancelled once the reading is done
 * (passed, out of attempts or expired), when the user signs out, or when they turn readings off.
 */

const WARN_BEFORE_MS = 60 * 60 * 1000;
const PREFIX = 'reading-warning-';

const idFor = (readingId: string) => `${PREFIX}${readingId}`;

/** A reading still to be completed: not passed, not expired, with a try left. */
export const isOpenReading = (r: Reading | null | undefined): r is Reading =>
  !!r &&
  !r.expired &&
  !!r.deadlineAt &&
  r.interpretation?.verdict !== 'pass' &&
  (!r.interpretation || (r.attemptsLeft ?? 0) > 0);

/** Cancels every scheduled reading warning (all but `keepId`). */
export async function cancelReadingWarnings(keepId?: string) {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter(n => n.identifier.startsWith(PREFIX) && n.identifier !== keepId)
      .map(n => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
}

/**
 * Makes the scheduled warning match the latest reading: scheduled once for an open one (when
 * notifications are allowed and `enabled`), cancelled otherwise. Safe to call as often as the reading
 * changes. Never asks for permission.
 */
export async function syncReadingWarning(reading: Reading | null | undefined, enabled = true) {
  const { status } = await Notifications.getPermissionsAsync();
  const open = isOpenReading(reading);
  const warnAt = open ? new Date(reading.deadlineAt!).getTime() - WARN_BEFORE_MS : 0;
  if (!open || !enabled || status !== 'granted' || warnAt <= Date.now()) {
    await cancelReadingWarnings();
    return;
  }
  const id = idFor(reading.id);
  await cancelReadingWarnings(id);
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  if (scheduled.some(n => n.identifier === id)) return;
  await Notifications.scheduleNotificationAsync({
    identifier: id,
    content: {
      title: `Less than an hour left for ${reading.clue}`,
      body: 'Complete your reading in the Journal before its time is up.',
      data: { screen: 'Journal', category: 'readings' },
      sound: 'default',
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: new Date(warnAt),
      channelId: 'readings',
    },
  });
}
