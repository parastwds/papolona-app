import { File } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';

import { ApiRequestError, apiRequest } from './api';
import { getGoogleIdToken, signOutOfGoogle } from './googleSignIn';
import { clearQueryCache, queryClient } from './queryClient';
import { queryKeys } from './queryKeys';
import { cancelReadingWarnings } from './readingWarning';

const STORAGE_KEY = 'papolona.auth.tokens';
const QUESTIONNAIRE_SUBMISSION_KEY = 'papolona.onboarding.submissionId';

export type AuthTokens = {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
};

type AuthResponse = {
  user: { id: string; name: string; email: string };
  tokens: AuthTokens;
};

export type CurrentUser = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  status: string;
  // The membership chosen at graduation; null for apprentices and members who haven't chosen yet.
  membershipType?: MembershipTypeId | null;
  emailVerified?: boolean;
  profile: {
    avatarUrl: string | null;
    bio?: string;
    // ISO 3166 code, e.g. 'IN'.
    country?: string | null;
    // IANA zone, e.g. 'Asia/Kolkata': times reminder emails.
    timezone?: string | null;
  };
  createdAt?: string;
};

export type ChangeCodeSent = {
  message: string;
  sentTo: string;
  expiresInMinutes: number;
  resendAfterSeconds: number;
};

let refreshInFlight: Promise<AuthTokens> | null = null;

export async function login(email: string, password: string) {
  const result = await apiRequest<AuthResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  await clearQueryCache();
  await saveTokens(result.tokens);
  return result;
}

/**
 * Continue with Google. Logs in an existing account (linking Google to an
 * email account with the same address), or creates one with the mobile number
 * given. Returns null if the user closes the Google picker.
 *
 * With no number, a new Google user gets ApiRequestError code
 * ACCOUNT_NOT_FOUND: send them to sign-up for the number.
 */
/**
 * `phone` is only used when this creates the account (Google shares no number); without it
 * the backend answers PHONE_REQUIRED for a new user.
 */
export async function signInWithGoogle(
  questionnaireSubmissionId?: string,
  phone?: string,
) {
  const idToken = await getGoogleIdToken();
  if (!idToken) return null;

  let result: AuthResponse;
  try {
    result = await apiRequest<AuthResponse>('/auth/google', {
      method: 'POST',
      body: JSON.stringify({
        idToken,
        ...(questionnaireSubmissionId && { questionnaireSubmissionId }),
        ...(phone && { phone }),
      }),
    });
  } catch (error) {
    // Show the account picker again on the next try, e.g. to choose another account.
    await signOutOfGoogle();
    throw error;
  }
  await clearQueryCache();
  await saveTokens(result.tokens);
  if (questionnaireSubmissionId) await clearQuestionnaireSubmissionId();
  return result;
}

export type PasswordResetCodeSent = {
  message: string;
  resendAfterSeconds: number;
  expiresInMinutes: number;
};

/**
 * Forgot password, step 1: the backend emails a 6-digit code. It answers the
 * same way whether or not the email has an account.
 */
export function requestPasswordReset(email: string) {
  return apiRequest<PasswordResetCodeSent>('/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

/** Step 2: checks the code without using it up. */
export function verifyPasswordResetCode(email: string, code: string) {
  return apiRequest<{ valid: true }>('/auth/verify-reset-code', {
    method: 'POST',
    body: JSON.stringify({ email, code }),
  });
}

/** Step 3: sets the new password and signs the account out everywhere. */
export function resetPassword(
  email: string,
  code: string,
  newPassword: string,
) {
  return apiRequest<{ message: string }>('/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ email, code, newPassword }),
  });
}

export async function register(
  input: {
    name: string;
    email: string;
    password: string;
    // With country code, e.g. +919876543210: it places the user on the world map.
    phone: string;
  },
  submissionIdFromFlow?: string,
) {
  // The questionnaire is now answered after the Singles and Twins; one saved
  // from an earlier sign-up attempt is still sent.
  const questionnaireSubmissionId =
    submissionIdFromFlow || (await getQuestionnaireSubmissionId());

  const config = await apiRequest<{
    legal: { termsVersion: string; privacyVersion: string };
  }>('/app/config');
  if (!config.legal.termsVersion || !config.legal.privacyVersion) {
    throw new Error(
      'The current Terms and Privacy versions are not available. Please try again later.',
    );
  }

  const result = await apiRequest<AuthResponse>('/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      ...input,
      ...(questionnaireSubmissionId && { questionnaireSubmissionId }),
      acceptTerms: true,
      termsVersion: config.legal.termsVersion,
      privacyVersion: config.legal.privacyVersion,
    }),
  });

  await clearQueryCache();
  await saveTokens(result.tokens);
  await clearQuestionnaireSubmissionId();
  return result;
}

/**
 * The questionnaire answered after sign-up (once the Singles and Twins are
 * done): it sets the cohort that suggests a membership. Fails with
 * QUESTIONNAIRE_DONE or QUESTIONNAIRE_OUTDATED.
 */
export function submitQuestionnaireAsUser(body: {
  version: number;
  answers: { questionKey: string; optionKey?: string; optionKeys?: string[] }[];
}) {
  return authenticatedRequest<{ submissionId: string }>(
    '/onboarding/questionnaire/me',
    { method: 'POST', body: JSON.stringify(body) },
  );
}

export async function saveQuestionnaireSubmissionId(submissionId: string) {
  await SecureStore.setItemAsync(QUESTIONNAIRE_SUBMISSION_KEY, submissionId);
}

export async function getQuestionnaireSubmissionId() {
  return SecureStore.getItemAsync(QUESTIONNAIRE_SUBMISSION_KEY);
}

export async function clearQuestionnaireSubmissionId() {
  await SecureStore.deleteItemAsync(QUESTIONNAIRE_SUBMISSION_KEY);
}

export async function saveTokens(tokens: AuthTokens) {
  await SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(tokens));
}

/** Signs out locally. Cached responses belong to the old session, so they go too. */
export async function clearTokens() {
  await clearQueryCache();
  await SecureStore.deleteItemAsync(STORAGE_KEY);
}

/** Stores the latest user from a mutation so cached screens update at once. */
function cacheUser(user: CurrentUser) {
  queryClient.setQueryData(queryKeys.currentUser, user);
  return user;
}

async function authenticatedRequest<T>(
  path: string,
  options: RequestInit = {},
) {
  const stored = await SecureStore.getItemAsync(STORAGE_KEY);
  if (!stored)
    throw new Error('Your session has expired. Please log in again.');

  const tokens = JSON.parse(stored) as AuthTokens;
  try {
    return await apiRequest<T>(path, {
      ...options,
      headers: { Authorization: `Bearer ${tokens.accessToken}` },
    });
  } catch (error) {
    if (!(error instanceof ApiRequestError) || error.code !== 'TOKEN_EXPIRED') {
      if (error instanceof ApiRequestError && error.status === 401)
        await clearTokens();
      throw error;
    }
  }

  try {
    const refreshed = await refreshSession();
    return await apiRequest<T>(path, {
      ...options,
      headers: { Authorization: `Bearer ${refreshed.accessToken}` },
    });
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 401)
      await clearTokens();
    throw error;
  }
}

export async function fetchCurrentUser(): Promise<CurrentUser> {
  const result = await authenticatedRequest<{ user: CurrentUser }>('/users/me');
  return result.user;
}

// Notification choices and the daily reading reminder time (24-hour HH:mm).
export type UserSettings = {
  notifications: {
    readingReminders: boolean;
    sequenceDeadline: boolean;
    productUpdates: boolean;
    marketing: boolean;
  };
  // Push notifications by category (on unless turned off).
  push?: {
    readings: boolean;
    messages: boolean;
    market: boolean;
    membership: boolean;
  };
  reminderTime: string;
  language: string;
};

export type UserSettingsChanges = {
  notifications?: Partial<UserSettings['notifications']>;
  push?: Partial<NonNullable<UserSettings['push']>>;
  reminderTime?: string;
};

export async function fetchUserSettings() {
  const result = await authenticatedRequest<{ settings: UserSettings }>(
    '/users/me/settings',
  );
  return result.settings;
}

export async function updateUserSettings(changes: UserSettingsChanges) {
  const result = await authenticatedRequest<{ settings: UserSettings }>(
    '/users/me/settings',
    { method: 'PATCH', body: JSON.stringify(changes) },
  );
  return result.settings;
}

/** The phone's IANA time zone (e.g. 'Asia/Kolkata'); 'UTC' if it can't be read. */
export function deviceTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/** Saves the time zone that reminder emails are timed by. */
export async function updateTimeZone(timezone: string) {
  const result = await authenticatedRequest<{ user: CurrentUser }>(
    '/users/me',
    { method: 'PATCH', body: JSON.stringify({ timezone }) },
  );
  return result.user;
}

export type ReminderRepeat = 'none' | 'daily' | 'weekly' | 'monthly';

// A reminder the user set in the Journal; emailed at remindAt.
export type Reminder = {
  id: string;
  title: string;
  note: string;
  startsAt: string;
  // When it is next due.
  remindAt: string;
  repeat: ReminderRepeat;
  timeZone: string;
  // False once a one-off has been sent, or while paused.
  active: boolean;
  lastSentAt: string | null;
  createdAt: string;
};

export type ReminderInput = {
  title: string;
  note: string;
  remindAt: string;
  repeat: ReminderRepeat;
};

export async function fetchReminders() {
  const result = await authenticatedRequest<{ reminders: Reminder[] }>(
    '/reminders',
  );
  return result.reminders;
}

export async function createReminder(input: ReminderInput) {
  const result = await authenticatedRequest<{ reminder: Reminder }>(
    '/reminders',
    {
      method: 'POST',
      body: JSON.stringify({ ...input, timeZone: deviceTimeZone() }),
    },
  );
  return result.reminder;
}

export async function updateReminder(
  id: string,
  changes: Partial<ReminderInput> & { active?: boolean },
) {
  const body =
    changes.remindAt || changes.repeat
      ? { ...changes, timeZone: deviceTimeZone() }
      : changes;
  const result = await authenticatedRequest<{ reminder: Reminder }>(
    `/reminders/${encodeURIComponent(id)}`,
    { method: 'PATCH', body: JSON.stringify(body) },
  );
  return result.reminder;
}

export function deleteReminder(id: string) {
  return authenticatedRequest<{ id: string }>(
    `/reminders/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  );
}

// The apprenticeship: `singlesRequired` (10) Singles, then `twinsRequired` (10) Twins, ideally within
// `practiceDays` (28) of sign-up; then the questionnaire and one Level 1 series, after which they choose a
// membership. Each clue goes into the open Single, Twin or Level 1, or starts the next; a failed reading
// fails it, and it starts over. (A Creator then starts provisional; converting a Level 1 into an NFT
// makes them a full Creator.)
export type ApprenticeStage =
  | 'single'
  | 'twin'
  | 'questionnaire'
  | 'level1'
  | 'complete';

export type ProbationProgress = {
  status: string;
  stage: ApprenticeStage;
  singlesDone: number;
  singlesRequired: number;
  twinsDone: number;
  twinsRequired: number;
  // The Singles and Twins must be done within practiceDays (28) of
  // practiceStartedAt: past practiceEndsAt unfinished, they start again from
  // zero (restarted is true on the call that did it). practiceLate is always
  // false now.
  practiceDays: number;
  practiceStartedAt?: string;
  practiceEndsAt: string;
  practiceLate: boolean;
  restarted?: boolean;
  // Days since their last reading; after 60 they are advised to start again.
  inactiveDays?: number;
  restartAdvised?: boolean;
  questionnaireDone: boolean;
  // A Level 1 series completed: the apprenticeship's last step.
  level1Done?: boolean;
  // The Single, Twin or Level 1 in progress: how many of its readings have passed. null between them.
  current: {
    id: string;
    length: number;
    label: string;
    readingsDone: number;
  } | null;
  // Every reading the judge has passed so far.
  readingsDone: number;
  // Singles and Twins done (or already a member): the user can join and choose a membership.
  complete: boolean;
};

export function fetchProbation() {
  return authenticatedRequest<ProbationProgress>('/users/me/probation');
}

/** Starts the apprenticeship again from zero (advised after a long inactivity). */
export function restartProbation() {
  return authenticatedRequest<ProbationProgress>(
    '/users/me/probation/restart',
    {
      method: 'POST',
    },
  );
}

export type Price = { amountCents: number; currency: string };

export type MembershipTypeId = 'explorer' | 'creator' | 'collector';

// A membership chosen at graduation: its price per month (0 for Collector, who pays per transaction) and
// what it includes.
export type MembershipType = {
  id: MembershipTypeId;
  title: string;
  tagline: string;
  benefits: string[];
  priceCents: number;
  currency: string;
};

// Membership: once the apprenticeship is complete the user joins and chooses Explorer, Creator or
// Collector; it unlocks series.
export type Membership = {
  status: string;
  isMember: boolean;
  memberSince: string | null;
  // The chosen membership; null before joining, and for members from before the choice existed.
  membershipType?: MembershipTypeId | null;
  membershipTypes?: MembershipType[];
  // The series lengths this member may start (Explorers: 1, 2 and 6); empty before membership.
  allowedSeriesLengths?: number[];
  // False for Explorers: they cannot convert emblems into NFTs or sell.
  canProfit?: boolean;
  // True for everyone now: a Collector's readings are practice (Singles and
  // Twins, see allowedSeriesLengths).
  canRead?: boolean;
  // What a Creator or Collector must do each period to keep their membership.
  standing?: Standing;
  // Set once, when the member was just moved back to Explorer: the membership they lost.
  demotedFrom?: MembershipTypeId | null;
  // Set once, as the Collector terms say: an NFT just bought for them, or the
  // pennies they just forfeited with the membership.
  allocated?: {
    listingId: string;
    seriesId: string;
    priceCents: number;
  } | null;
  forfeitedCents?: number;
  // Lost Collector before: rejoining buys one NFT at once, at its starting price.
  collectorLapsed?: boolean;
  // Set once: a Collector who did not fund the minimum in time is an Explorer again.
  collectorUnfunded?: boolean;
  // A Collector still funding the minimum: until when, and the days left.
  collectorGrace?: { fundBy: string; daysLeft: number } | null;
  collectorFundGraceDays?: number;
  // A full Creator moved back to Explorer: a new Level 1 or higher series,
  // with the minimum balance, makes them a Creator again.
  creatorLapsed?: boolean;
  // The user's Papolona pennies (currency PNY).
  wallet?: { balanceCents: number; currency: string };
  // 'provisional' until a Creator's first Level 1 conversion, then 'full'; null otherwise.
  creatorStage?: 'provisional' | 'full' | null;
  // Creator now starts provisional and free until the first Level 1 NFT
  // (false for someone who was a full Creator before).
  creatorStartsFree?: boolean;
  // What Collector asks to hold in the wallet, at all times.
  collectorMinWalletCents?: number;
  // What Creator asks to hold in the wallet, at all times.
  creatorMinWalletCents?: number;
  // A Collector, invited now and then to start creating.
  creatorInvite?: boolean;
  // Offering their own art as editions: full Creators and Creative Investors.
  canOfferArt?: boolean;
  // Where the member stands on Creative Investor.
  creativeInvestor?: CreativeInvestorStatus;
  // The one the questionnaire's cohort suggests.
  suggestedType?: MembershipTypeId;
  probation: ProbationProgress;
  free: boolean;
  // Probation is complete and the user isn't a member yet.
  canJoin: boolean;
  demoPayments: boolean;
  active: ActiveStatus;
  stone: StoneInfo;
  // The package active membership asks for: the Sensitisation Package, bought once (stone.order).
  packages: Package[];
  // The Château de Puycharnaud retreat, by application.
  retreat?: RetreatInfo;
};

// Creative Investor: earned by giving thresholdCents (real money) to Papolona within 12 months, or by
// buying Mark Dolamore original art worth as much (granted by the team). For `months` it opens
// everything, with no fee or terms, and gives priority for collaborations. donatedCents: given in the
// last 12 months.
export type CreativeInvestorStatus = {
  active: boolean;
  until: string | null;
  thresholdCents: number;
  // Mark Dolamore original art worth this much makes one too (same amount).
  artThresholdCents?: number;
  // The pennies a Creative Investor keeps at all times.
  minWalletCents?: number;
  donatedCents: number;
  currency: string;
  months: number;
};

/**
 * Writes to the team about Creative Investor: interest (e.g. in original art), or, from a Creative
 * Investor, a priority collaboration proposal.
 */
export async function contactCreativeInvestor(body: {
  organisation: string;
  role?: string;
  message: string;
}) {
  await authenticatedRequest<{ sent: boolean }>(
    '/membership/creative-investor/contact',
    { method: 'POST', body: JSON.stringify(body) },
  );
}

// The retreat: a few days, a few places a year, by application. Nothing is charged when applying.
export type RetreatInfo = {
  days: number;
  priceFromCents: number;
  priceToCents: number;
  currency: string;
  application: RetreatApplication | null;
};

export type RetreatApplication = {
  id: string;
  motivation: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: string;
};

/** Applies for the retreat with a few words on why. Resolves to the updated membership. */
export async function applyForRetreat(motivation: string) {
  const result = await authenticatedRequest<{ membership: Membership }>(
    '/membership/retreat',
    { method: 'POST', body: JSON.stringify({ motivation }) },
  );
  return result.membership;
}

export type PackageId = 'stone_triptych' | 'retreat';

// A package: the Sensitisation Package (the stone, original Enigma Prism art, initiation materials and a
// first advanced reading sequence). 'retreat' is only on orders placed before the retreat became an
// application. Postage is added to the price.
export type Package = {
  id: PackageId;
  title: string;
  subtitle?: string;
  includes: string[];
  priceCents: number;
  postageCents: number;
  totalCents: number;
  currency: string;
};

// Active membership: a member who has ordered the meditation stone and converted an emblem into an NFT
// within the last windowDays. Each conversion opens a new window.
export type ActiveStatus = {
  isActive: boolean;
  stoneOrdered: boolean;
  lastConversionAt: string | null;
  // When the current window closes; null before the first conversion.
  activeUntil: string | null;
  windowDays: number;
  // Set while active as a Creative Investor (no package or conversion
  // needed): until when.
  creativeInvestorUntil?: string | null;
};

export type StoneAddress = {
  recipientName: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  postcode: string;
  country: string;
};

export type StoneOrder = Required<StoneAddress> & {
  id: string;
  createdAt: string;
  package: PackageId;
};

// The meditation stone active membership asks for: its price, postage, and the user's order if placed.
export type StoneInfo = {
  priceCents: number;
  postageCents: number;
  totalCents: number;
  currency: string;
  order: StoneOrder | null;
};

/** Orders a package (demo payment: price + postage). Resolves to the updated membership. */
export async function orderPackage(
  packageId: PackageId,
  address: StoneAddress,
) {
  const result = await authenticatedRequest<{ membership: Membership }>(
    '/membership/stone',
    {
      method: 'POST',
      body: JSON.stringify({ ...address, package: packageId }),
    },
  );
  return result.membership;
}

// Who pays: set once in the Profile tab, used for every payment and to fill the package's postal address.
export type BillingInfo = {
  fullName: string;
  email: string;
  phone: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  postcode: string;
  country: string;
};

export type BillingStatus = {
  // null until the user saves it.
  billing: (BillingInfo & { updatedAt: string }) | null;
  // The account's name, email and phone, to start the form with.
  suggested: Pick<BillingInfo, 'fullName' | 'email' | 'phone'>;
};

// One thing the user paid for: a membership, the package, an NFT conversion or an NFT bought on the
// marketplace (with its series, and who sold it).
export type Purchase = {
  id: string;
  purpose:
    | 'membership'
    | 'stone'
    | 'conversion'
    | 'nft_purchase'
    | 'publish'
    | 'wallet_deposit'
    | 'collector_fee'
    | 'donation'
    | 'penny_pack'
    | 'art_edition'
    | 'adoption';
  amountCents: number;
  currency: string;
  createdAt: string;
  packageId: PackageId | null;
  seller: string | null;
  series: {
    id: string;
    rarity: string;
    length: number;
    artworkKey: string;
  } | null;
};

/** The user's purchases, newest first. */
export async function fetchPurchases() {
  const result = await authenticatedRequest<{ purchases: Purchase[] }>(
    '/users/me/purchases',
  );
  return result.purchases;
}

export function fetchBilling() {
  return authenticatedRequest<BillingStatus>('/users/me/billing');
}

/** Saves the user's billing info. Resolves to it. */
export async function saveBilling(info: BillingInfo) {
  const result = await authenticatedRequest<{
    billing: BillingStatus['billing'];
  }>('/users/me/billing', { method: 'PUT', body: JSON.stringify(info) });
  return result.billing;
}

export function fetchMembership() {
  return authenticatedRequest<Membership>('/membership');
}

/**
 * Joins the collective once probation is complete, as the chosen membership (the first month of a paid
 * one is a demo payment). Fails with PROBATION_INCOMPLETE or ALREADY_MEMBER.
 */
export async function joinMembership(type: MembershipTypeId) {
  const result = await authenticatedRequest<{ membership: Membership }>(
    '/membership/join',
    { method: 'POST', body: JSON.stringify({ type }) },
  );
  return result.membership;
}

/** Chooses or changes a member's membership (first month of a paid one charged, demo). */
// Each membership keeps its terms within each period (30 days): an Explorer
// completes a Level 1, a Creator converts a series, a Collector buys an NFT.
// A Creator or Collector who misses it returns to Explorer.
export type Standing = {
  required: boolean;
  type: MembershipTypeId | null;
  met: boolean;
  // When the current period ends unless a new qualifying step is taken.
  dueBy: string | null;
  periodDays: number;
  // Days left, in the period's last 3 days; null before them.
  countdown?: number | null;
  // Explorer
  lastLevel1At?: string | null;
  // Collector who chose it without the minimum: until when they have to fund
  // it, the days left, and those days in the last 3 (else null).
  fundBy?: string | null;
  fundDaysLeft?: number | null;
  fundCountdown?: number | null;
  walletCents?: number;
  currency?: string;
  // Creator
  lastConversionAt?: string | null;
  depositCents?: number;
  // Collector: a member's NFT every month, and at least minWalletCents kept
  // (no spend may take them below it).
  lastPurchaseAt?: string | null;
  walletOk?: boolean;
  // Past the deadline with nothing in the Collectors' auction: it waits.
  awaitingListing?: boolean;
  minWalletCents?: number;
};

/**
 * A gift to Papolona from any signed-in user (demo). Resolves to { payment, creativeInvestor }:
 * creativeInvestor is true when this gift made the member a Creative Investor.
 */
export async function donate(amountCents: number) {
  return authenticatedRequest<{
    payment: { id: string };
    creativeInvestor?: boolean;
  }>('/membership/donation', {
    method: 'POST',
    body: JSON.stringify({ amountCents }),
  });
}

export async function chooseMembershipType(type: MembershipTypeId) {
  const result = await authenticatedRequest<{ membership: Membership }>(
    '/membership/type',
    { method: 'PUT', body: JSON.stringify({ type }) },
  );
  return result.membership;
}

/** "€10 / month", or "Free" for a membership with no monthly price. */
// Collector has no price but has terms to meet: "Terms", not "Free".
export const membershipPrice = (
  t: Pick<MembershipType, 'priceCents' | 'currency'> & { id?: string },
) =>
  t.priceCents === 0
    ? t.id === 'collector'
      ? 'Terms'
      : 'Free'
    : `${formatPrice({
        amountCents: t.priceCents,
        currency: t.currency,
      })} / month`;

// Papolona pennies: the app's own currency (1 penny = 1 cent). Every price in the
// app is in pennies; only penny packs are priced in real money.
export const PENNIES = 'PNY';

/** "9,000 pennies" (or "1 penny"). */
export const formatPennies = (pennies: number) =>
  `${pennies.toLocaleString('en')} ${pennies === 1 ? 'penny' : 'pennies'}`;

/** "9,000 pennies" for a price in pennies; "$10" or "$10.50" in a real currency (penny packs). */
export function formatPrice({ amountCents, currency }: Price) {
  if (currency === PENNIES) return formatPennies(amountCents);
  return new Intl.NumberFormat('en', {
    style: 'currency',
    currency,
    minimumFractionDigits: amountCents % 100 === 0 ? 0 : 2,
  }).format(amountCents / 100);
}

// The user's interpretation of a clue, as judged by the AI.
export type Interpretation = {
  text: string;
  source: JournalEntrySource;
  verdict: 'pass' | 'fail';
  // How the judge read the split: each part of the clue and its meaning.
  parts: { part: string; meaning: string }[];
  // Papolona's words on it. On a fail this is its advice, null until paid for
  // (see Reading.advice).
  feedback: string | null;
  judgedAt: string;
};

// How eerie (uncanny, synchronous) and how satisfying a reading felt, 1–10.
export type Rating = { eeriness: number; satisfaction: number };

// The user's own rating and the AI judge's; null until each has rated. The
// member now rates satisfaction alone, in stars, so their eeriness may be null.
export type ReadingRatings = {
  user: {
    eeriness: number | null;
    satisfaction: number;
    ratedAt: string;
  } | null;
  ai: Rating | null;
};

/** A 1–10 score as 1–5 stars (ratings are stored out of 10). */
export const starsOf = (score?: number | null) =>
  score == null ? null : Math.min(5, Math.max(1, Math.round(score / 2)));

// A reading: one clue drawn, the question it was drawn for, its judged
// interpretation (null until the user interprets it) and its ratings.
export type Reading = {
  id: string;
  clue: string;
  question: string;
  generatedAt: string;
  interpretation: Interpretation | null;
  // On a fail: Papolona's advice (why it failed, how to improve it), its price
  // in pennies and whether it has been paid for. null on a pass or before judging.
  advice?: { taken: boolean; price: number } | null;
  ratings: ReadingRatings | null;
  // The NFT series it was drawn in, and the tile its pass revealed.
  seriesId?: string | null;
  tileIndex?: number | null;
  // The splits the AI offered as a prompt (null if none was taken).
  prompt?: PromptOption[] | null;
  // Judged attempts so far (contests included) and how many are left in the
  // Journal: one judgement; a fail closes the reading. Missing from older backends.
  attempts?: number;
  attemptsLeft?: number;
  maxAttempts?: number;
  // When the split options open: five minutes after the draw.
  promptAvailableAt?: string;
  // It must be passed by deadlineAt (2 hours after the draw), or it fails:
  // expired is then true.
  deadlineAt?: string;
  expired?: boolean;
  // When it failed (kept if a contest then passed it), its contests (null if
  // it never failed), whether it can be contested now, and whether a contest
  // turned the fail into a pass.
  failedAt?: string | null;
  contest?: ReadingContest | null;
  canContest?: boolean;
  passedOnContest?: boolean;
};

// A failed reading may be contested: reworked and judged again by the AI, up
// to maxAttempts (2) times until `until` (2 hours after it failed). After that
// it has failed for good.
export type ReadingContest = {
  attempts: number;
  attemptsLeft: number;
  maxAttempts: number;
  until: string;
  lastAt: string | null;
};

// One way to split a clue, offered as a prompt: its parts in order, each with
// a short hint of what it could mean. The member picks the split they prefer.
export type PromptOption = { parts: { part: string; meaning: string }[] };

// Prompts this month: 90 a month while an apprentice, 30 once a member.
export type PromptAllowance = {
  stage: 'apprentice' | 'member';
  limit: number;
  used: number;
  remaining: number;
  resetsAt: string;
};

export type ClueString = Reading & {
  // The NFT series this reading joined, if one is active.
  series?: NftSeries | null;
};

// 3 common, 6 epic, 12 mythic, 24 legendary (singles and twins: common, no reward).
export type SeriesRarity = 'common' | 'epic' | 'mythic' | 'legendary';

export type MintChoice = 'keep' | 'mint' | 'mint_poc';

// A length a member can choose: its grid, rarity and reward.
export type SeriesOption = {
  length: 1 | 2 | 3 | 6 | 12 | 24;
  label: string;
  rows: number;
  cols: number;
  rarity: SeriesRarity;
  // Completing it earns a butterfly emblem with mint rights (3, 6, 12 and 24).
  nftEligible: boolean;
  minDays: number;
};

export type PublishInfo = { price: Price; demoPayments: boolean };

// A member's series: each passed reading reveals one tile of the grid.
export type NftSeries = {
  id: string;
  // e.g. "CR3-00042": the membership it was made under, its level, a running number.
  reference?: string | null;
  // Its latest marketplace sale, if it has changed hands.
  lastSale?: {
    priceCents: number;
    currency: string;
    soldAt: string;
    buyer: string | null;
    seller: string;
  } | null;
  length: number;
  label: string;
  rows: number;
  cols: number;
  rarity: SeriesRarity;
  // abandoned: a deadline was missed; failed: a reading failed all its attempts.
  status: 'active' | 'completed' | 'abandoned' | 'failed';
  // A placeholder artwork bundled in the app (see features/series/artworks).
  artworkKey: string;
  // Tile indexes (row by row from the top left) revealed so far, in order.
  revealedTiles: number[];
  revealedCount: number;
  startedAt: string;
  lastReadingAt: string | null;
  // The next clue must be drawn by then, or the series and its NFT are lost.
  // null once it is no longer active.
  deadlineAt: string | null;
  completedAt: string | null;
  // Completing it earns a butterfly emblem with mint rights (3, 6, 12 and 24).
  nftEligible: boolean;
  // On the collective artwork since then, or null.
  publishedAt: string | null;
  // What the member chose for a mint-eligible series, or null.
  mintChoice: MintChoice | null;
  // Converted into an NFT (then it can be sold), or null; and what converting costs (null for practice).
  convertedAt?: string | null;
  conversionPrice?: Price | null;
  // Papolona's recommended minimum resale price for the level (a suggestion).
  suggestedResalePrice?: Price | null;
  // Bought on the marketplace rather than made by its owner.
  acquired?: boolean;
  // Not converted yet: protected from adoption until then (null when it can't be adopted).
  protectedUntil?: string | null;
  // Adopted by its owner from its maker, for its conversion fee.
  adoptedAt?: string | null;
  // Its open marketplace listing, if any.
  listing?: {
    id: string;
    priceCents: number;
    currency: string;
    createdAt: string;
    // When its Collectors' auction closes; null for listings from before auctions.
    collectorsUntil?: string | null;
    // A Dutch auction: where its price started, and the floor it drops to.
    startPriceCents?: number | null;
    floorPriceCents?: number | null;
  } | null;
  // Selling it in a Dutch auction: the suggested starting price, and the floor.
  auctionPrices?: {
    suggestedStartCents: number;
    floorCents: number;
    currency: string;
  } | null;
};

export async function fetchSeriesOptions() {
  return authenticatedRequest<{
    options: SeriesOption[];
    publish: PublishInfo;
  }>('/series/options');
}

/** The member's active series, or null. */
export async function fetchActiveSeries() {
  const result = await authenticatedRequest<{ series: NftSeries | null }>(
    '/series/active',
  );
  return result.series;
}

/** Active and completed series, newest first (abandoned and failed ones are lost). */
export async function fetchSeriesList() {
  const result = await authenticatedRequest<{ series: NftSeries[] }>('/series');
  return result.series;
}

/**
 * Starts a series of `length` readings. Fails with MEMBERSHIP_REQUIRED or
 * SERIES_ACTIVE.
 */
export async function startSeries(length: SeriesOption['length']) {
  const result = await authenticatedRequest<{ series: NftSeries }>('/series', {
    method: 'POST',
    body: JSON.stringify({ length }),
  });
  return result.series;
}

/**
 * Makes a completed emblem series public: it joins the collective artwork in
 * Discover, free, without being for sale. Fails with SERIES_NOT_COMPLETED,
 * ALREADY_PUBLISHED or NOT_PUBLISHABLE.
 */
export async function publishSeries(id: string) {
  const result = await authenticatedRequest<{ series: NftSeries }>(
    `/series/${encodeURIComponent(id)}/publish`,
    { method: 'POST' },
  );
  return result.series;
}

/**
 * Makes a series private again: off the collective artwork. Fails with
 * LISTED_FOR_SALE: a series for sale stays public until it is withdrawn.
 */
export async function unpublishSeries(id: string) {
  const result = await authenticatedRequest<{ series: NftSeries }>(
    `/series/${encodeURIComponent(id)}/publish`,
    { method: 'DELETE' },
  );
  return result.series;
}

/**
 * Converts a completed emblem into an NFT for its conversion price (demo payment), optionally joining the
 * POC ecosystem. Keeps the member active.
 */
export async function convertSeries(id: string, poc: boolean) {
  const result = await authenticatedRequest<{
    series: NftSeries;
    // A provisional Creator's first Level 1 conversion made them a full Creator.
    creatorConfirmed?: boolean;
  }>(`/series/${encodeURIComponent(id)}/convert`, {
    method: 'POST',
    body: JSON.stringify({ poc }),
  });
  return result.series;
}

/** Saves this device's Expo push token for the signed-in session (signing out removes it). */
export function savePushToken(token: string, platform: string) {
  return authenticatedRequest<{ registered: boolean }>('/push/token', {
    method: 'PUT',
    body: JSON.stringify({ token, platform }),
  });
}

// ── Papolona pennies ──────────────────────────────────────────────────────────

export type PennyPack = {
  id: string;
  pennies: number;
  // Its price in real money (the one real-money purchase).
  priceCents: number;
  currency: string;
  bonusPercent: number;
};

export type Wallet = {
  balance: number;
  dailyBonus: { amount: number; available: boolean; nextAt: string | null };
  // What the everyday actions cost, in pennies.
  prices: { reading: number; cluePrompt: number; messageRequest: number };
  packs: PennyPack[];
  demoPayments: boolean;
};

export type PennyReason =
  | 'welcome'
  | 'daily_bonus'
  | 'pack'
  | 'reading'
  | 'clue_prompt'
  | 'message_request'
  | 'conversion'
  | 'membership'
  | 'collector_fee'
  | 'stone'
  | 'donation'
  | 'nft_purchase'
  | 'bid_hold'
  | 'bid_refund'
  | 'nft_sale'
  | 'refund'
  | 'migration'
  | 'offer_hold'
  | 'offer_refund'
  | 'art_edition'
  | 'art_sale'
  | 'adoption'
  | 'royalty';

export type PennyTransaction = {
  id: string;
  // + earned, − spent.
  amount: number;
  reason: PennyReason;
  balanceAfter: number;
  createdAt: string;
};

export function fetchWallet() {
  return authenticatedRequest<Wallet>('/pennies');
}

export function fetchPennyHistory(before?: string) {
  const query = before ? `?before=${encodeURIComponent(before)}` : '';
  return authenticatedRequest<{
    transactions: PennyTransaction[];
    nextBefore: string | null;
  }>(`/pennies/history${query}`);
}

/** Claims today's bonus pennies. Resolves to the updated wallet. */
export async function claimDailyBonus() {
  const result = await authenticatedRequest<{
    claimed: number;
    wallet: Wallet;
  }>('/pennies/daily-bonus', { method: 'POST' });
  return result.wallet;
}

/** Buys a penny pack with real money (demo). Resolves to the updated wallet. */
export async function buyPennyPack(packId: string) {
  const result = await authenticatedRequest<{ wallet: Wallet }>(
    '/pennies/packs',
    {
      method: 'POST',
      body: JSON.stringify({ packId }),
    },
  );
  return result.wallet;
}

// A marketplace listing: an NFT an active member sells. feeCents and sellerProceedsCents are only there
// for the seller.
export type Listing = {
  id: string;
  priceCents: number;
  currency: string;
  // parked: its Dutch auction ended without a buyer; the NFT stays its owner's.
  status: 'active' | 'sold' | 'cancelled' | 'parked';
  createdAt: string;
  soldAt: string | null;
  seller: { id: string; name: string };
  mine: boolean;
  feeCents?: number;
  sellerProceedsCents?: number;
  // Who bought it, once sold (seller only).
  buyer?: { id: string; name: string } | null;
  // Where it stands in its sale: first an auction for Collectors, then (without bids) open to all.
  auction?: ListingAuction;
  series: NftSeries;
};

export type ListingAuction = {
  // 'dutch': a Dutch auction (the price drops until a Collector buys); 'bids':
  // the ascending auctions of listings from before.
  kind?: 'dutch' | 'bids';
  // 'collectors': Collectors only until collectorsUntil; 'open': anyone can buy it at its price.
  phase: 'collectors' | 'open';
  collectorsUntil: string | null;
  // Dutch: where the price starts and the floor it drops to, its price now,
  // and the next drop (null once at the floor).
  startPriceCents?: number;
  floorPriceCents?: number | null;
  currentPriceCents?: number;
  nextDropAt?: string | null;
  nextPriceCents?: number | null;
  bidCount: number;
  highestBidCents?: number | null;
  // The least the next bid may be: the starting price, or 5% over the highest bid.
  minNextBidCents?: number;
  highestBidMine?: boolean;
  // Who leads the auction (seller only).
  highestBidder?: { id: string; name: string };
  canBid: boolean;
  canBuy: boolean;
};

export type ListingPage = {
  listings: Listing[];
  nextBefore: string | null;
  feePercent: number;
  auctionDays?: number;
};

/** A page of the marketplace, newest first. */
export function fetchListings(before?: string) {
  const query = before ? `?before=${encodeURIComponent(before)}` : '';
  return authenticatedRequest<ListingPage>(`/market/listings${query}`);
}

export async function fetchListing(id: string) {
  const result = await authenticatedRequest<{ listing: Listing }>(
    `/market/listings/${encodeURIComponent(id)}`,
  );
  return result.listing;
}

/** The user's own listings, open and closed. */
export function fetchMyListings() {
  return authenticatedRequest<{ listings: Listing[]; feePercent: number }>(
    '/market/mine',
  );
}

/** Puts one of the user's NFTs up for sale. Active members only. */
export async function createListing(seriesId: string, priceCents: number) {
  const result = await authenticatedRequest<{ listing: Listing }>(
    '/market/listings',
    { method: 'POST', body: JSON.stringify({ seriesId, priceCents }) },
  );
  return result.listing;
}

/** Takes the user's open listing off the marketplace. */
export async function cancelListing(id: string) {
  const result = await authenticatedRequest<{ listing: Listing }>(
    `/market/listings/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  );
  return result.listing;
}

/** A Collector's bid in a listing's Collectors' auction. Resolves to the listing as it now stands. */
export async function placeBid(id: string, amountCents: number) {
  const result = await authenticatedRequest<{ listing: Listing }>(
    `/market/listings/${encodeURIComponent(id)}/bids`,
    { method: 'POST', body: JSON.stringify({ amountCents }) },
  );
  return result.listing;
}

/** Buys a listing (demo payment) once its auction closed without bids: the NFT becomes the user's. */
export async function buyListing(id: string) {
  return authenticatedRequest<{ listing: Listing; series: NftSeries }>(
    `/market/listings/${encodeURIComponent(id)}/buy`,
    { method: 'POST' },
  );
}

/** Records the mint choice for a completed emblem; 'mint' and 'mint_poc' convert it (paid). */
export async function setMintChoice(id: string, choice: MintChoice) {
  const result = await authenticatedRequest<{ series: NftSeries }>(
    `/series/${encodeURIComponent(id)}/mint-choice`,
    { method: 'PUT', body: JSON.stringify({ choice }) },
  );
  return result.series;
}

// A published series on the collective artwork, with its owner's public name.
// A series on the collective artwork: who owns it now, and who completed it (the same until it is sold).
export type WallTile = NftSeries & {
  owner: { id: string; name: string };
  creator?: { id: string; name: string };
};

export type WallPage = {
  tiles: WallTile[];
  nextBefore: string | null;
  // How many tiles the whole artwork has.
  total?: number;
};

/** A page of the collective artwork, newest first. */
export function fetchWall(before?: string) {
  const query = before ? `?before=${encodeURIComponent(before)}` : '';
  return authenticatedRequest<WallPage>(`/artwork/wall${query}`);
}

// One tile opened: each of its readings in full.
export type WallReading = {
  id: string;
  clue: string;
  // What the reader asked (shown only when the readings are revealed).
  question?: string;
  interpretation: string | null;
  parts: { part: string; meaning: string }[];
  // What the AI judge said about the interpretation.
  feedback?: string | null;
  tileIndex: number | null;
  generatedAt: string;
};

// How a series' readings were judged, which everyone may know: all passed, some on contest.
export type SeriesJudgement = { passed: number; passedOnContest: number };

/**
 * One tile opened. readings is empty and readingsHidden true unless the viewer may read them: its owner
 * and maker, anyone while it is for sale, and a Collector its owner revealed them to.
 */
export function fetchWallTile(id: string) {
  return authenticatedRequest<{
    tile: WallTile;
    readings: WallReading[];
    readingsHidden?: boolean;
    judgement?: SeriesJudgement;
  }>(`/artwork/wall/${encodeURIComponent(id)}`);
}

export type MemberGallery = {
  member: { id: string; name: string; memberSince: string | null };
  tiles: WallTile[];
};

/** A member's published series. */
export function fetchMemberGallery(userId: string) {
  return authenticatedRequest<MemberGallery>(
    `/artwork/members/${encodeURIComponent(userId)}`,
  );
}

// The world map: users per country (of their mobile number), on probation or full members.
export type CommunityCountry = {
  code: string;
  registered: number;
  members: number;
};

export type CommunityMap = {
  // Totals, including users with no mobile number (who are in no country).
  registered: number;
  members: number;
  countries: CommunityCountry[];
};

// The Discover screen's figures for the whole collective.
export type CommunityStats = {
  // Readings drawn by everyone.
  sessions: number;
  // Series completed: each one an artwork.
  artworks: number;
  // Countries users come from, by mobile number.
  countries: number;
  members: number;
};

export function fetchCommunityStats() {
  return authenticatedRequest<CommunityStats>('/community/stats');
}

export function fetchCommunityMap() {
  return authenticatedRequest<CommunityMap>('/community/map');
}

export type ClueStatus = {
  // False while the latest clue waits for its interpretation.
  canGenerate: boolean;
  lastClue: Reading | null;
  // Missing from a backend older than prompts.
  prompts?: PromptAllowance;
  // At most `max` clues in any `periodHours`: when none remain, nextAt is when
  // the next one opens.
  limit?: {
    max: number;
    periodHours: number;
    used: number;
    remaining: number;
    nextAt: string | null;
  };
};

/** Whether a clue can be drawn now, and the latest clue. */
export function fetchClueStatus() {
  return authenticatedRequest<ClueStatus>('/clue-string');
}

/**
 * A fresh six-letter clue drawn from quantum random numbers for the user's
 * question. No limit, but the last clue must be interpreted first
 * (INTERPRET_FIRST).
 */
export function generateClueString(question: string) {
  return authenticatedRequest<ClueString>('/clue-string', {
    method: 'POST',
    body: JSON.stringify({ question }),
  });
}

/**
 * Sends the user's interpretation of their latest clue to the AI judge, once:
 * a fail closes the reading (and fails a member's series); it can then be
 * contested. Fails with NO_ATTEMPTS_LEFT, ALREADY_JUDGED or READING_CLOSED, or
 * AI_UNAVAILABLE (nothing saved).
 */
export function interpretReading(
  id: string,
  input: { text: string; source: JournalEntrySource },
) {
  return authenticatedRequest<{
    reading: Reading;
    probation: ProbationProgress;
    // The NFT series the reading was in (a pass reveals a tile), or null.
    series?: NftSeries | null;
  }>(`/clue-string/${encodeURIComponent(id)}/interpretation`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/**
 * A prompt: a few ways to split the latest clue, for the user to choose from.
 * They open five minutes after the draw (PROMPT_NOT_YET before). One prompt per
 * clue (asking again returns the same splits without using another); each
 * counts against the monthly allowance. Fails with NO_PROMPTS_LEFT,
 * NO_ATTEMPTS_LEFT, ALREADY_JUDGED, READING_CLOSED or AI_UNAVAILABLE.
 */
export function promptReading(id: string) {
  return authenticatedRequest<{ reading: Reading; prompts: PromptAllowance }>(
    `/clue-string/${encodeURIComponent(id)}/prompt`,
    { method: 'POST' },
  );
}

/**
 * The user's satisfaction with a reading, 1–5 stars (stored out of 10, like
 * the judge's); they can change it.
 */
export function rateReading(id: string, stars: number) {
  return authenticatedRequest<Reading>(
    `/clue-string/${encodeURIComponent(id)}/rating`,
    { method: 'PUT', body: JSON.stringify({ satisfaction: stars * 2 }) },
  );
}

/**
 * Contests a failed reading: a reworked interpretation, judged again by the AI
 * (twice at most, within 2 hours of failing; after that it has failed for
 * good). A pass makes it a passed reading: it counts toward the apprenticeship
 * and, in a series, earns its emblem. Fails with CANNOT_CONTEST or AI_UNAVAILABLE (nothing used).
 */
/**
 * Papolona's advice on a failed reading (why it failed, how to improve it), for
 * its price in pennies. Returns the reading with its feedback. Fails with
 * NOT_ENOUGH_PENNIES or NO_ADVICE.
 */
export function takeAdvice(id: string) {
  return authenticatedRequest<{ reading: Reading }>(
    `/clue-string/${encodeURIComponent(id)}/advice`,
    { method: 'POST' },
  );
}

export function contestReading(
  id: string,
  input: { text: string; source: JournalEntrySource },
) {
  return authenticatedRequest<{
    reading: Reading;
    probation: ProbationProgress;
    series?: NftSeries | null;
  }>(`/clue-string/${encodeURIComponent(id)}/contest`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export type StatsUnit = 'day' | 'month' | 'year';

// One bucket (a local day, month or year): activity and average ratings.
export type StatsBucket = {
  // Local start date, YYYY-MM-DD.
  start: string;
  readings: number;
  passed: number;
  failed: number;
  notes: number;
  userEeriness: number | null;
  userSatisfaction: number | null;
  aiEeriness: number | null;
  aiSatisfaction: number | null;
};

export type Stats = {
  unit: StatsUnit;
  from: string;
  to: string;
  today: string;
  firstActivity: string | null;
  series: StatsBucket[];
  totals: Omit<StatsBucket, 'start'>;
  streak: { current: number; best: number };
};

/**
 * Activity per day, month or year in the device's time zone. Without `from`
 * it starts at the first activity; without `to` it ends today.
 */
export function fetchStats(query: {
  unit: StatsUnit;
  from?: string;
  to?: string;
}) {
  const params = new URLSearchParams({
    unit: query.unit,
    tzOffset: String(-new Date().getTimezoneOffset()),
  });
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);
  return authenticatedRequest<Stats>(`/stats?${params.toString()}`);
}

export type ReadingsPage = { readings: Reading[]; nextCursor: string | null };

/** The user's readings, newest first; pass nextCursor as `before`. */
export function fetchReadings(before?: string) {
  return authenticatedRequest<ReadingsPage>(
    before
      ? `/clue-string/history?before=${encodeURIComponent(before)}`
      : '/clue-string/history',
  );
}

export type JournalEntrySource = 'text' | 'voice';

export type JournalEntry = {
  id: string;
  clientId: string;
  text: string;
  source: JournalEntrySource;
  createdAt: string;
  // The clue this entry belongs to; null until the next clue is drawn.
  clue: { clue: string; generatedAt: string } | null;
  photos: JournalPhoto[];
};

export type JournalPhoto = {
  publicId: string;
  url: string;
  width: number;
  height: number;
};

export type JournalPage = {
  entries: JournalEntry[];
  nextCursor: string | null;
};

/** One page of the journal, newest first; pass nextCursor as `before`. */
export function fetchJournalEntries(before?: string) {
  return authenticatedRequest<JournalPage>(
    before ? `/journal?before=${encodeURIComponent(before)}` : '/journal',
  );
}

/**
 * Saves an entry. Written while today's clue is current, it belongs to that
 * clue at once; otherwise it is sealed by the next clue drawn. Photos must be
 * uploaded first with uploadJournalPhoto.
 */
export async function createJournalEntry(input: {
  text: string;
  source: JournalEntrySource;
  clientId: string;
  photos?: Pick<JournalPhoto, 'publicId' | 'width' | 'height'>[];
}) {
  const result = await authenticatedRequest<{ entry: JournalEntry }>(
    '/journal',
    { method: 'POST', body: JSON.stringify(input) },
  );
  return result.entry;
}

/** Uploads one photo for an entry about to be saved. */
export async function uploadJournalPhoto(uri: string) {
  // A Blob-like File, as for the avatar: expo/fetch can't send { uri } parts.
  const formData = new FormData();
  formData.append('photo', new File(uri) as unknown as Blob);
  const result = await authenticatedRequest<{ photo: JournalPhoto }>(
    '/journal/photos',
    { method: 'POST', body: formData },
  );
  return result.photo;
}

/** When the user wrote and drew clues in [from, to), for the calendar. */
export type JournalCalendar = { entries: string[]; readings: string[] };

export function fetchJournalCalendar(from: string, to: string) {
  const query = new URLSearchParams({ from, to }).toString();
  return authenticatedRequest<JournalCalendar>(`/journal/calendar?${query}`);
}

/** One local day: its date, and its start and end as instants. */
export type JournalDayRange = { day: string; from: string; to: string };

export type JournalInsights = {
  day: string;
  // The day's entries rewritten as one reflection.
  refined: string;
  model: string;
  generatedAt: string;
  entryCount: number;
};

/**
 * The AI reading of a journal day. The first request for a day waits for the
 * model (several seconds); after that the saved reading comes back at once
 * until the day's entries change.
 */
export function fetchJournalInsights(range: JournalDayRange) {
  const query = new URLSearchParams(range).toString();
  return authenticatedRequest<JournalInsights>(`/journal/insights?${query}`);
}

/** Asks the AI again for a day, replacing the saved reading. */
export function regenerateJournalInsights(range: JournalDayRange) {
  return authenticatedRequest<JournalInsights>('/journal/insights', {
    method: 'POST',
    body: JSON.stringify(range),
  });
}

export function deleteJournalEntry(id: string) {
  return authenticatedRequest<{ id: string }>(
    `/journal/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  );
}

/** Deletes the entries not yet sealed by a clue. */
export function clearOpenJournalEntries() {
  return authenticatedRequest<{ deleted: number }>('/journal', {
    method: 'DELETE',
  });
}

export async function updateCurrentUserName(
  name: string,
): Promise<CurrentUser> {
  const result = await authenticatedRequest<{ user: CurrentUser }>(
    '/users/me',
    {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    },
  );
  return cacheUser(result.user);
}

export async function uploadCurrentUserAvatar(
  uri: string,
): Promise<CurrentUser> {
  // Expo replaces the global fetch with expo/fetch, which cannot encode React
  // Native's { uri, name, type } FormData parts; it needs a Blob-like File,
  // whose file name and MIME type are sent with the part.
  const formData = new FormData();
  formData.append('avatar', new File(uri) as unknown as Blob);
  const result = await authenticatedRequest<{ user: CurrentUser }>(
    '/users/me/avatar',
    { method: 'PUT', body: formData },
  );
  return cacheUser(result.user);
}

/** Email change, step 1: the backend emails a 6-digit code to the new address. */
export function requestEmailChange(email: string, currentPassword: string) {
  return authenticatedRequest<ChangeCodeSent>('/users/me/email', {
    method: 'POST',
    body: JSON.stringify({ email, currentPassword }),
  });
}

export async function confirmEmailChange(code: string): Promise<CurrentUser> {
  const result = await authenticatedRequest<{ user: CurrentUser }>(
    '/users/me/email/confirm',
    { method: 'POST', body: JSON.stringify({ code }) },
  );
  return cacheUser(result.user);
}

/** Phone change, step 1: the code goes to the account email. `null` removes the number. */
export function requestPhoneChange(phone: string | null) {
  return authenticatedRequest<ChangeCodeSent>('/users/me/phone', {
    method: 'POST',
    body: JSON.stringify({ phone }),
  });
}

export async function confirmPhoneChange(code: string): Promise<CurrentUser> {
  const result = await authenticatedRequest<{ user: CurrentUser }>(
    '/users/me/phone/confirm',
    { method: 'POST', body: JSON.stringify({ code }) },
  );
  return cacheUser(result.user);
}

export async function logout() {
  try {
    await authenticatedRequest('/auth/logout', { method: 'POST' });
  } finally {
    // The reading warning scheduled on this phone is the signed-out user's: it goes too.
    await cancelReadingWarnings().catch(() => undefined);
    await clearTokens();
    await signOutOfGoogle();
  }
}

export async function refreshSession(): Promise<AuthTokens> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    const stored = await SecureStore.getItemAsync(STORAGE_KEY);
    if (!stored) throw new Error('No saved session.');

    const previousTokens = JSON.parse(stored) as AuthTokens;
    const result = await apiRequest<{ tokens: AuthTokens }>('/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({ refreshToken: previousTokens.refreshToken }),
    });
    await saveTokens(result.tokens);
    return result.tokens;
  })();

  try {
    return await refreshInFlight;
  } finally {
    refreshInFlight = null;
  }
}

/**
 * Rotate a stored refresh token before routing an existing user into the app.
 * Only a session the server rejects (401) signs the user out: when the server
 * can't be reached (no signal, or it is restarting) the saved session is kept,
 * and requests refresh it once the server answers again.
 */
export async function restoreSession(): Promise<boolean> {
  const stored = await SecureStore.getItemAsync(STORAGE_KEY);
  if (!stored) return false;
  try {
    await refreshSession();
    return true;
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 401) {
      await clearTokens();
      return false;
    }
    return true;
  }
}

// ── Direct messages ─────────────────────────────────────────────────────────
// A conversation starts as a message request (with a first message); once the
// other member accepts, both can write. Either can block the other.

export type DmUser = { id: string; name: string; avatarUrl: string | null };

// Where a conversation stands for the signed-in user.
export type DmState = 'connected' | 'incoming' | 'requested';

export type DmThread = {
  id: string;
  state: DmState;
  other: DmUser;
  lastMessage: { text: string; createdAt: string; mine: boolean } | null;
  lastActivityAt: string;
  unread: number;
  // Who has blocked whom, if anyone.
  blocked: 'by_me' | 'by_them' | null;
  canSend: boolean;
};

export type DmMessage = {
  id: string;
  text: string;
  createdAt: string;
  mine: boolean;
};

export type DmInbox = {
  conversations: DmThread[];
  requests: DmThread[];
  sent: DmThread[];
  unreadCount: number;
};

export type DmConversation = {
  thread: DmThread;
  // Newest first.
  messages: DmMessage[];
  nextBefore: string | null;
};

// A member found in search, and where the user stands with them.
export type DmSearchUser = DmUser & {
  state: 'none' | DmState;
  threadId: string | null;
};

export function fetchDmInbox() {
  return authenticatedRequest<DmInbox>('/dms');
}

export async function searchMembers(q: string) {
  const result = await authenticatedRequest<{ users: DmSearchUser[] }>(
    `/dms/search?q=${encodeURIComponent(q)}`,
  );
  return result.users;
}

export function fetchConversation(id: string, before?: string) {
  const query = before ? `?before=${encodeURIComponent(before)}` : '';
  return authenticatedRequest<DmConversation>(
    `/dms/${encodeURIComponent(id)}${query}`,
  );
}

/** A message request to another member, with its first message. */
export async function sendMessageRequest(userId: string, text: string) {
  const result = await authenticatedRequest<{ thread: DmThread }>(
    '/dms/requests',
    { method: 'POST', body: JSON.stringify({ userId, text }) },
  );
  return result.thread;
}

export async function answerMessageRequest(id: string, accept: boolean) {
  const result = await authenticatedRequest<{ thread: DmThread | null }>(
    `/dms/${encodeURIComponent(id)}/${accept ? 'accept' : 'decline'}`,
    { method: 'POST' },
  );
  return result.thread;
}

export async function sendDirectMessage(id: string, text: string) {
  const result = await authenticatedRequest<{ message: DmMessage }>(
    `/dms/${encodeURIComponent(id)}/messages`,
    { method: 'POST', body: JSON.stringify({ text }) },
  );
  return result.message;
}

export async function fetchBlockedMembers() {
  const result = await authenticatedRequest<{
    users: (DmUser & { blockedAt: string })[];
  }>('/dms/blocks');
  return result.users;
}

export function blockMember(userId: string) {
  return authenticatedRequest<{ blocked: boolean }>('/dms/blocks', {
    method: 'POST',
    body: JSON.stringify({ userId }),
  });
}

export function unblockMember(userId: string) {
  return authenticatedRequest<{ blocked: boolean }>(
    `/dms/blocks/${encodeURIComponent(userId)}`,
    { method: 'DELETE' },
  );
}

// ── Member profiles ─────────────────────────────────────────────────────────
// Anyone sees a member's profile; their readings and NFTs open only once the
// member approves the viewer's request.

export type ProfileAccess = 'self' | 'approved' | 'pending' | 'denied' | 'none';

export type MemberProfile = {
  member: DmUser & {
    bio: string;
    country: string | null;
    role: string;
    joinedAt: string;
  };
  stats: { readings: number; emblems: number; nfts: number };
  access: ProfileAccess;
  dm: { state: 'none' | DmState; threadId: string | null };
  blocked: 'by_me' | null;
  // Every emblem set they hold, NFTs among them: emblems are public.
  emblems?: NftSeries[];
  // Only with access: the words behind the emblems.
  readings?: {
    id: string;
    clue: string;
    question: string;
    generatedAt: string;
    coherent: boolean;
    interpretation: string;
  }[];
  // Their NFTs (public, also among emblems).
  nfts?: NftSeries[];
  // An Explorer's completed Level 1 series, open to an investor's offer (a
  // Collector's or a Creative Investor's) before it is an NFT.
  commissionable?: NftSeries[];
  // The viewer's own offers waiting on these NFTs: { [seriesId]: { id, amount } }.
  myOffers?: Record<string, { id: string; amount: number }>;
  // A Creator's own art for sale as editions: public, anyone can buy.
  art?: Artwork[];
  // Series open to adoption (protection over, not converted): their emblems are public.
  adoptable?: NftSeries[];
};

// ── Offers on a member's NFTs ────────────────────────────────────────────────

export type Offer = {
  id: string;
  // In pennies, held from the buyer while the offer waits.
  amount: number;
  message: string;
  status: 'pending' | 'accepted' | 'declined' | 'withdrawn' | 'cancelled';
  createdAt: string;
  answeredAt: string | null;
  series: NftSeries;
  buyer: { id: string; name: string };
  owner: { id: string; name: string };
};

export type Offers = { received: Offer[]; sent: Offer[] };

export function fetchOffers() {
  return authenticatedRequest<Offers>('/offers');
}

/** An offer on another member's NFT, holding the pennies. Resolves to it. */
export async function makeOffer(
  seriesId: string,
  amount: number,
  message: string,
) {
  const result = await authenticatedRequest<{ offer: Offer }>('/offers', {
    method: 'POST',
    body: JSON.stringify({ seriesId, amount, message }),
  });
  return result.offer;
}

/** Accept (the owner sells), decline (the owner) or withdraw (the buyer). Resolves to the user's offers. */
export function answerOffer(
  id: string,
  action: 'accept' | 'decline' | 'withdraw',
) {
  return authenticatedRequest<Offers>(
    `/offers/${encodeURIComponent(id)}/${action}`,
    {
      method: 'POST',
    },
  );
}

// ── Adoption: unconverted series, once their protection ends ────────────────
// A completed emblem series its maker doesn't convert is protected for 30 days. Then Collectors see its
// emblems (not its readings), ask to see the readings (the owner has 24 hours to answer; silence is no),
// and may then adopt it for its conversion fee. The maker earns a royalty when it sells later.

export type AdoptionRules = {
  protectionDays: number;
  noticeHours: number;
  royaltyPercent: number;
};

export type AdoptionItem = {
  series: NftSeries;
  maker: { id: string; name: string } | null;
  openSince: string | null;
};

export type AdoptionList = AdoptionRules & {
  items: AdoptionItem[];
  nextBefore: string | null;
  canAdopt: boolean;
};

export type AdoptionRequestStatus =
  | 'pending'
  | 'approved'
  | 'denied'
  | 'expired'
  | 'adopted'
  | 'cancelled';

export type AdoptionDetail = AdoptionRules & {
  series: NftSeries;
  maker: { id: string; name: string } | null;
  owner: { id: string; name: string };
  mine: boolean;
  adopted: boolean;
  open: boolean;
  protectedUntil: string | null;
  conversionPrice: Price | null;
  request: {
    id: string;
    status: AdoptionRequestStatus;
    revealed: boolean;
    expiresAt: string;
    answeredAt: string | null;
    createdAt: string;
  } | null;
  canRequest: boolean;
  canAdopt: boolean;
  isCollector: boolean;
  // Only when the viewer may read them.
  readings: WallReading[] | null;
  judgement: SeriesJudgement;
};

export type AdoptionRequest = {
  id: string;
  createdAt: string;
  expiresAt: string;
  series: NftSeries;
  collector: DmUser;
};

export function fetchAdoptionList() {
  return authenticatedRequest<AdoptionList>('/adoption');
}

export function fetchAdoption(seriesId: string) {
  return authenticatedRequest<AdoptionDetail>(
    `/adoption/${encodeURIComponent(seriesId)}`,
  );
}

/** A Collector's notice: asks the owner to reveal the readings. Resolves to the series as it now stands. */
export function requestAdoptionReveal(seriesId: string) {
  return authenticatedRequest<AdoptionDetail>(
    `/adoption/${encodeURIComponent(seriesId)}/request`,
    { method: 'POST' },
  );
}

/** Pays the conversion fee: the series becomes the Collector's NFT. */
export function adoptSeries(seriesId: string) {
  return authenticatedRequest<{ series: NftSeries; payment: Purchase }>(
    `/adoption/${encodeURIComponent(seriesId)}/adopt`,
    { method: 'POST' },
  );
}

/** Collectors asking to see the user's readings, waiting for an answer. */
export async function fetchAdoptionRequests() {
  const result = await authenticatedRequest<
    AdoptionRules & { requests: AdoptionRequest[] }
  >('/adoption/requests');
  return result;
}

export function answerAdoptionRequest(id: string, approve: boolean) {
  return authenticatedRequest<{ status: string }>(
    `/adoption/requests/${encodeURIComponent(id)}/${
      approve ? 'approve' : 'deny'
    }`,
    { method: 'POST' },
  );
}

// ── Creator galleries: art sold as editions ──────────────────────────────────

export type Artwork = {
  id: string;
  title: string;
  description: string;
  imageUrl: string;
  imageWidth: number | null;
  imageHeight: number | null;
  editionSize: number;
  editionsSold: number;
  editionsLeft: number;
  // Per edition, in pennies.
  priceCents: number;
  currency: string;
  status: 'published' | 'withdrawn';
  createdAt: string;
  creator: { id: string; name: string };
  mine: boolean;
  // The edition numbers the viewer owns.
  myEditions: number[];
};

export type ArtEdition = {
  id: string;
  number: number;
  priceCents: number;
  createdAt: string;
  artwork: Artwork;
};

export function fetchMyArt() {
  return authenticatedRequest<{ artworks: Artwork[]; editions: ArtEdition[] }>(
    '/art/mine',
  );
}

export async function fetchArtwork(id: string) {
  const result = await authenticatedRequest<{ artwork: Artwork }>(
    `/art/${encodeURIComponent(id)}`,
  );
  return result.artwork;
}

export type ArtImage = {
  publicId: string;
  url: string;
  width: number;
  height: number;
};

/** Uploads an artwork's image (full Creators). Resolves to it. */
export async function uploadArtImage(uri: string) {
  const formData = new FormData();
  formData.append('image', new File(uri) as unknown as Blob);
  const result = await authenticatedRequest<{ image: ArtImage }>(
    '/art/images',
    {
      method: 'POST',
      body: formData,
    },
  );
  return result.image;
}

/** Offers an uploaded image as an edition. Resolves to the artwork. */
export async function createArtwork(fields: {
  title: string;
  description: string;
  editionSize: number;
  priceCents: number;
  image: ArtImage;
}) {
  const result = await authenticatedRequest<{ artwork: Artwork }>('/art', {
    method: 'POST',
    body: JSON.stringify({
      ...fields,
      image: {
        publicId: fields.image.publicId,
        width: fields.image.width,
        height: fields.image.height,
      },
    }),
  });
  return result.artwork;
}

/** Buys the next edition. Resolves to the artwork and the edition's number. */
export function buyArtEdition(id: string) {
  return authenticatedRequest<{
    artwork: Artwork;
    edition: { id: string; number: number };
  }>(`/art/${encodeURIComponent(id)}/buy`, { method: 'POST' });
}

/** The Creator withdraws an artwork: no more editions sell. */
export async function withdrawArtwork(id: string) {
  const result = await authenticatedRequest<{ artwork: Artwork }>(
    `/art/${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
    },
  );
  return result.artwork;
}

export type ProfileAccessRequest = {
  id: string;
  createdAt: string;
  viewer: DmUser;
};

export function fetchMemberProfile(id: string) {
  return authenticatedRequest<MemberProfile>(
    `/members/${encodeURIComponent(id)}`,
  );
}

export async function requestProfileAccess(id: string) {
  const result = await authenticatedRequest<{ access: ProfileAccess }>(
    `/members/${encodeURIComponent(id)}/access`,
    { method: 'POST' },
  );
  return result.access;
}

export async function fetchProfileAccessRequests() {
  const result = await authenticatedRequest<{
    requests: ProfileAccessRequest[];
  }>('/members/access-requests');
  return result.requests;
}

export function answerProfileAccess(id: string, approve: boolean) {
  return authenticatedRequest<{ status: string }>(
    `/members/access-requests/${encodeURIComponent(id)}/${
      approve ? 'approve' : 'deny'
    }`,
    { method: 'POST' },
  );
}
