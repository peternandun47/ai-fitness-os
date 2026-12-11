import { invalidateOnboardingGate } from './auth-gate';

const API_BASE = '/api';

let userId: string | null = localStorage.getItem('userId');

export function setUserId(id: string) {
  userId = id;
  localStorage.setItem('userId', id);
}

export function clearUserId() {
  userId = null;
  localStorage.removeItem('userId');
  pendingWrites.clear();
}

export function getUserId(): string | null {
  return userId;
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };
  const res = await fetch(`${API_BASE}${path}`, { credentials: 'include', ...options, headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new ApiError(err.error || 'Request failed', res.status);
  }
  return res.json();
}

const pendingWrites = new Map<string, { body: string; key: string }>();

function pendingWrite(path: string, body: string) {
  const submission = JSON.stringify([path, body]);
  const existing = pendingWrites.get(submission);
  if (existing) return existing;
  const entry = {
    body,
    key: globalThis.crypto?.randomUUID?.() ??
      `write-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`,
  };
  pendingWrites.set(submission, entry);
  return entry;
}

function finishWrite(path: string, entry: { body: string; key: string }) {
  const submission = JSON.stringify([path, entry.body]);
  if (pendingWrites.get(submission) === entry) pendingWrites.delete(submission);
}

async function write<T>(path: string, input: object): Promise<T> {
  const entry = pendingWrite(path, JSON.stringify(input));
  try {
    const result = await request<T>(path, {
      method: 'POST',
      body: entry.body,
      headers: { 'Idempotency-Key': entry.key },
    });
    finishWrite(path, entry);
    return result;
  } catch (error) {
    if (error instanceof ApiError && error.status < 500) finishWrite(path, entry);
    throw error;
  }
}

async function sseChatRequest(
  path: string,
  message: string,
  handlers: {
    onToken?: (text: string) => void;
    onMeta?: (metadata: Record<string, unknown>) => void;
    onError?: (error: string) => void;
    onDone?: (result: ChatResponse) => void;
  }
): Promise<ChatResponse> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };

  const body = JSON.stringify({ message });
  const entry = path === '/chat/stream' ? pendingWrite(path, body) : undefined;
  if (entry) headers['Idempotency-Key'] = entry.key;

  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    credentials: 'include',
    headers,
    body,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    if (entry && res.status < 500) finishWrite(path, entry);
    throw new ApiError(err.error || 'Request failed', res.status);
  }

  const reader = res.body?.getReader();
  if (!reader) throw new Error('Streaming not supported');

  const decoder = new TextDecoder();
  let buffer = '';
  let finalResult: ChatResponse | undefined;
  let streamError: string | undefined;

  const dispatch = (block: string) => {
    const lines = block.split('\n');
    let event = 'message';
    let data = '';
    for (const line of lines) {
      if (line.startsWith('event: ')) event = line.slice(7).trim();
      else if (line.startsWith('data: ')) data = line.slice(6);
    }
    if (!data) return;
    const parsed = JSON.parse(data) as Record<string, unknown>;
    if (event === 'token' && typeof parsed.text === 'string') {
      handlers.onToken?.(parsed.text);
    } else if (event === 'meta') {
      handlers.onMeta?.(parsed as Record<string, unknown>);
    } else if (event === 'error' && typeof parsed.error === 'string') {
      streamError = parsed.error;
      handlers.onError?.(parsed.error);
    } else if (event === 'done') {
      finalResult = {
        response: String(parsed.response ?? ''),
        metadata: (parsed.metadata as Record<string, unknown>) ?? {},
      };
      handlers.onDone?.(finalResult);
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split(/\r?\n\r?\n/);
      buffer = parts.pop() ?? '';
      for (const part of parts) {
        if (part.trim()) dispatch(part);
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) dispatch(buffer);
  } finally {
    reader.releaseLock();
  }

  if (!finalResult) throw new Error(streamError ?? 'The reply was interrupted. Please try again.');
  if (entry) finishWrite(path, entry);
  return finalResult;
}

export interface AuthMe {
  userId: string;
  loginEmail: string | null;
  emailVerified: boolean;
  isGuest: boolean;
  onboardingComplete: boolean;
  name: string | null;
}

export const api = {
  health: () => request<{ status: string }>('/health'),
  transcribeAudio: async (blob: Blob): Promise<{ text: string }> => {
    const headers: Record<string, string> = {
      'Content-Type': blob.type || 'audio/webm',
    };

    const res = await fetch(`${API_BASE}/transcribe`, {
      method: 'POST',
      credentials: 'include',
      headers,
      body: blob,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: res.statusText }));
      throw new Error(err.error || 'Transcription failed');
    }
    return res.json();
  },
  demoAuth: () => request<{ userId: string; email: string; name: string }>('/auth/demo', { method: 'POST' }),
  createGuestSession: () =>
    request<{ userId: string; sessionToken?: string; isNew?: boolean }>('/auth/guest', { method: 'POST' }),
  getAuthMe: () => request<AuthMe>('/auth/me'),
  requestMagicLink: (email: string) =>
    request<{ ok: boolean; message: string; devLink?: string; purpose?: string }>('/auth/magic-link', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  verifyMagicLink: (token: string) =>
    request<{
      userId: string;
      purpose: string;
      upgraded: boolean;
      switchedAccount: boolean;
    }>(`/auth/verify?token=${encodeURIComponent(token)}&json=1`),
  logout: () => request<{ ok: boolean }>('/auth/logout', { method: 'POST' }),
  getAuthProviders: () => request<{ google: boolean; magicLink: boolean }>('/auth/providers'),
  /** Browser redirect — starts Google OAuth (requires credentials cookie). */
  googleSignInUrl: (redirect = '/auth/callback') =>
    `/api/auth/google?redirect=${encodeURIComponent(redirect)}`,
  /** @deprecated Use createGuestSession */
  createSession: () => request<{ userId: string; email: string; isNew: boolean }>('/auth/session', { method: 'POST' }),
  getToday: (opts?: { date?: string; brief?: 'fast' | 'full' }) => {
    const params = new URLSearchParams();
    if (opts?.date) params.set('date', opts.date);
    params.set('brief', opts?.brief ?? 'fast');
    const q = params.toString();
    return request<TodayResponse>(`/today?${q}`);
  },
  getTodayBrief: (date?: string) =>
    request<TodayBriefResponse>(`/today/brief${date ? `?date=${date}` : ''}`),
  getTrainingDay: (date?: string) => request<TrainingDayResponse>(`/training/day${date ? `?date=${date}` : ''}`),
  getTrainingHistory: (opts?: { days?: number; from?: string; to?: string; endDate?: string }) => {
    const params = new URLSearchParams();
    if (opts?.days != null) params.set('days', String(opts.days));
    if (opts?.from) params.set('from', opts.from);
    if (opts?.to) params.set('to', opts.to);
    if (opts?.endDate) params.set('endDate', opts.endDate);
    const q = params.toString();
    return request<TrainingHistoryResponse>(`/training/history${q ? `?${q}` : ''}`);
  },
  getTrainingDashboard: (opts?: { days?: number; date?: string }) => {
    const params = new URLSearchParams();
    if (opts?.days != null) params.set('days', String(opts.days));
    if (opts?.date) params.set('date', opts.date);
    const q = params.toString();
    return request<TrainingDashboardResponse>(`/training/dashboard${q ? `?${q}` : ''}`);
  },
  getExerciseHistory: (opts: { q: string; date?: string; limit?: number; weeks?: number }) => {
    const params = new URLSearchParams({ q: opts.q });
    if (opts.date) params.set('date', opts.date);
    if (opts.limit != null) params.set('limit', String(opts.limit));
    if (opts.weeks != null) params.set('weeks', String(opts.weeks));
    return request<ExerciseHistoryResponse>(`/exercises/history?${params}`);
  },
  getRecentLoggedExercises: (limit = 15) =>
    request<{ exercises: RecentLoggedExercise[] }>(`/exercises/recent?limit=${limit}`),
  searchExercises: (q: string, limit = 20) =>
    request<ExerciseSearchResponse>(`/exercises/search?q=${encodeURIComponent(q)}&limit=${limit}`),
  getChatBootstrap: () => request<ChatBootstrapResponse>('/chat/bootstrap'),
  getFoodRecentExamples: () => request<{ examples: string[] }>('/food/recent-examples'),
  getMealReceipt: (mealId: string) => request<MealReceipt>(`/nutrition/meals/${encodeURIComponent(mealId)}`),
  correctMealPortion: (mealId: string, description: string, revision: string) =>
    request<MealReceipt>(`/nutrition/meals/${encodeURIComponent(mealId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ description, revision }),
    }),
  getNutritionDay: (date?: string, opts?: { aiInsight?: boolean }) => {
    const params = new URLSearchParams();
    if (date) params.set('date', date);
    if (opts?.aiInsight) params.set('aiInsight', '1');
    const q = params.toString();
    return request<NutritionDayResponse>(`/nutrition/day${q ? `?${q}` : ''}`);
  },
  getNutritionHistory: (opts: { preset?: '7d' | '30d'; start?: string; end?: string }) => {
    const params = new URLSearchParams();
    if (opts.preset) params.set('preset', opts.preset);
    if (opts.start) params.set('start', opts.start);
    if (opts.end) params.set('end', opts.end);
    const q = params.toString();
    return request<NutritionHistoryResponse>(`/nutrition/history${q ? `?${q}` : ''}`);
  },
  getWorkoutRecentExamples: () => request<{ examples: string[] }>('/workout/recent-examples'),
  chat: (message: string) => write<ChatResponse>('/chat', { message }),
  chatStream: (
    message: string,
    handlers: {
      onToken?: (text: string) => void;
      onMeta?: (metadata: Record<string, unknown>) => void;
      onError?: (error: string) => void;
      onDone?: (result: ChatResponse) => void;
    }
  ) => sseChatRequest('/chat/stream', message, handlers),
  profileChatStream: (
    message: string,
    handlers: {
      onToken?: (text: string) => void;
      onMeta?: (metadata: Record<string, unknown>) => void;
      onError?: (error: string) => void;
      onDone?: (result: ProfileChatResponse) => void;
    }
  ) => {
    const toProfileResult = (result: ChatResponse): ProfileChatResponse => ({
      response: result.response,
      memoryApplied: Array.isArray(result.metadata?.memoryApplied)
        ? (result.metadata.memoryApplied as string[])
        : [],
    });
    return sseChatRequest('/profile/chat/stream', message, {
      onToken: handlers.onToken,
      onMeta: handlers.onMeta,
      onError: handlers.onError,
      onDone: (result) => handlers.onDone?.(toProfileResult(result)),
    }).then(toProfileResult);
  },
  logFood: (text: string, mealType?: string) =>
    write<FoodLogResponse>('/food/log', { text, mealType }),
  logWorkout: (text: string) => write<WorkoutLogResponse>('/workout/log', { text }),
  logSoreness: (entries: Array<{ muscleGroup: string; score: number }>) =>
    request('/soreness', { method: 'POST', body: JSON.stringify({ entries }) }),
  logBodyweight: (weightKg: number) =>
    request('/bodyweight', { method: 'POST', body: JSON.stringify({ weightKg }) }),
  onboarding: (data: Record<string, unknown>) => request('/onboarding', { method: 'POST', body: JSON.stringify(data) }),
  getProfile: () => request<ProfileResponse>('/profile'),
  getProfileTimeline: () => request<ProfileTimelineResponse>('/profile/timeline'),
  updateProfile: (data: ProfileUpdatePayload) =>
    request<{ ok: boolean; snapshot: ProfileSnapshot }>('/profile', { method: 'PATCH', body: JSON.stringify(data) }),
  getIntegrations: () => request<{ integrations: IntegrationCard[] }>('/integrations'),
  getProfileChatHistory: () => request<{ messages: ProfileChatMessage[] }>('/profile/chat/history'),
  profileChat: (message: string) =>
    request<ProfileChatResponse>('/profile/chat', { method: 'POST', body: JSON.stringify({ message }) }),
  updateTargets: (data: { baseCalories?: number; legDayBump?: number; baseProtein?: number }) =>
    request('/profile/targets', { method: 'PATCH', body: JSON.stringify(data) }),
  getWeeklyReview: (opts?: { narratives?: boolean }) =>
    request<WeeklyReviewResponse>(
      `/weekly-review${opts?.narratives ? '?narratives=1' : ''}`
    ),
  approveWeeklyReview: (weekStartDate: string, calorieChange: number) =>
    request<{ newCalories: number; approvedAt: string }>('/weekly-review/approve', {
      method: 'POST', body: JSON.stringify({ weekStartDate, calorieChange }),
    }),
  getWearableProviders: () => request<{ providers: WearableProvider[] }>('/setup/wearables/providers'),
  importWearable: (source: WearableProviderId, payload?: Record<string, unknown>) =>
    request<WearableImportResponse>('/setup/wearables/import', {
      method: 'POST',
      body: JSON.stringify({ source, payload }),
    }),
  getWhoopStatus: () => request<WhoopConnectionStatus>('/wearables/whoop/status'),
  getWhoopStrainDebug: (date?: string) =>
    request<WhoopStrainDebugResponse>(`/wearables/whoop/strain-debug${date ? `?date=${date}` : ''}`),
  getWhoopConnectUrl: (redirect = '/onboarding') =>
    request<{ url: string }>(`/wearables/whoop/connect?redirect=${encodeURIComponent(redirect)}`),
  syncWhoop: () => request<WearableImportResponse & { syncDays: number }>('/wearables/whoop/sync', { method: 'POST' }),
  syncWhoopIfStale: (maxAgeSeconds = 90) =>
    request<{ synced: boolean; reason: string }>('/wearables/whoop/sync-if-stale', {
      method: 'POST',
      body: JSON.stringify({ maxAgeSeconds }),
    }),
  disconnectWhoop: () => request<{ ok: boolean }>('/wearables/whoop/disconnect', { method: 'DELETE' }),
  getStravaStatus: () => request<StravaConnectionStatus>('/wearables/strava/status'),
  getStravaConnectUrl: (redirect = '/onboarding') =>
    request<{ url: string }>(`/wearables/strava/connect?redirect=${encodeURIComponent(redirect)}`),
  syncStrava: () => request<WearableImportResponse & { syncDays: number }>('/wearables/strava/sync', { method: 'POST' }),
  syncStravaIfStale: (maxAgeSeconds = 300) =>
    request<{ synced: boolean; reason: string }>('/wearables/strava/sync-if-stale', {
      method: 'POST',
      body: JSON.stringify({ maxAgeSeconds }),
    }),
  disconnectStrava: () => request<{ ok: boolean }>('/wearables/strava/disconnect', { method: 'DELETE' }),
  getRunning: (opts?: { days?: number; date?: string; narratives?: boolean; stravaTotals?: boolean }) => {
    const params = new URLSearchParams();
    if (opts?.days != null) params.set('days', String(opts.days));
    if (opts?.date) params.set('date', opts.date);
    if (opts?.narratives) params.set('narratives', '1');
    if (opts?.stravaTotals) params.set('stravaTotals', '1');
    const q = params.toString();
    return request<RunningDashboardResponse>(`/running${q ? `?${q}` : ''}`);
  },
  syncHealthKit: (payload: Record<string, unknown>) =>
    request('/wearables/healthkit/sync', { method: 'POST', body: JSON.stringify(payload) }),
};

export interface TodayWearableSummary {
  source?: string;
  recoveryScore: number | null;
  strainScore: number | null;
  sleepScore: number | null;
  sleepHours: number | null;
  hrvMs: number | null;
  restingHr: number | null;
  activeCalories: number | null;
  whoopConnected: boolean;
  lastSyncAt: string | null;
  weeklyHardSessions?: number;
  strain7dAvg?: number | null;
}

export interface TodayActivity {
  id: string;
  kind: 'strength' | 'cardio';
  sources: Array<'logged' | 'whoop' | 'strava'>;
  title: string;
  detail: string;
  meta: string | null;
  startTime: string | null;
  caloriesKcal: number | null;
}

export interface TrainingSetDetail {
  setNumber: number;
  reps: number | null;
  loadKg: number | null;
  rpe: number | null;
  isWarmup: boolean;
  isFailure: boolean;
}

export interface TrainingExerciseDetail {
  name: string;
  canonicalId?: string | null;
  muscleGroups: string[];
  sets: TrainingSetDetail[];
}

export interface TrainingWorkoutDetail {
  id: string;
  type: string;
  startedAt: string;
  durationMin: number | null;
  volumeKg: number;
  fatigue: number;
  rpeAvg: number | null;
  tags: string[];
  notes: string | null;
  rawText: string | null;
  muscleGroups: Record<string, number>;
  exercises: TrainingExerciseDetail[];
  whoopLink?: TrainingWhoopDetail | null;
  stravaLink?: TrainingStravaLink | null;
}

export interface TrainingStravaLink {
  stravaId?: number;
  sport: string;
  name?: string | null;
  durationMin: number;
  distanceKm?: number | null;
  avgHr?: number | null;
  startTimeLocal?: string | null;
}

export interface TrainingCardioDetail {
  sport: string;
  date: string;
  name?: string | null;
  durationMin: number;
  elapsedMin?: number | null;
  distanceKm?: number | null;
  avgHr?: number | null;
  maxHr?: number | null;
  avgPaceMinPerKm?: number | null;
  avgSpeedKmh?: number | null;
  maxSpeedKmh?: number | null;
  elevationM?: number | null;
  calories?: number | null;
  relativeEffort?: number | null;
  avgCadence?: number | null;
  avgWatts?: number | null;
  kilojoules?: number | null;
  indoor?: boolean;
  commute?: boolean;
  startTimeLocal?: string | null;
  summary: string;
}

export interface WhoopZoneDurationsMs {
  zone0Ms: number;
  zone1Ms: number;
  zone2Ms: number;
  zone3Ms: number;
  zone4Ms: number;
  zone5Ms: number;
}

export interface TrainingWhoopDetail {
  type: string;
  durationMin: number;
  strain: number | null;
  avgHr: number | null;
  maxHr: number | null;
  calories: number | null;
  startTimeLocal: string | null;
  distanceKm: number | null;
  zoneDurations: WhoopZoneDurationsMs | null;
}

export interface TrainingActivityDetail extends TodayActivity {
  workout?: TrainingWorkoutDetail;
  cardio?: TrainingCardioDetail;
  whoop?: TrainingWhoopDetail;
}

export interface TrainingDayResponse {
  date: string;
  todayDate?: string;
  dayType: string;
  load: {
    strain: number | null;
    recovery: number | null;
    activeCalories: number | null;
    sleepHours: number | null;
    hrvMs: number | null;
    restingHr: number | null;
  };
  summary: {
    activityCount: number;
    strengthSessions: number;
    totalVolumeKg: number;
    avgFatigue: number | null;
    cardioMinutes: number;
    cardioDistanceKm: number;
    runWalkSessions: number;
  };
  activities: TrainingActivityDetail[];
}

export interface TrainingHistoryDay {
  date: string;
  dayType: string;
  activityCount: number;
  strengthSessions: number;
  totalVolumeKg: number;
  cardioMinutes: number;
  cardioDistanceKm: number;
  strain: number | null;
  recovery: number | null;
  previewTitles: string[];
}

export interface TrainingHistoryResponse {
  from: string;
  to: string;
  days: TrainingHistoryDay[];
  totals: {
    activityCount: number;
    totalVolumeKg: number;
    cardioMinutes: number;
    cardioDistanceKm: number;
    avgStrain: number | null;
  };
}

export type MuscleDisplayBucket =
  | 'legs'
  | 'chest'
  | 'back'
  | 'shoulders'
  | 'biceps'
  | 'triceps'
  | 'abs';

export interface MuscleBucketStats {
  bucket: MuscleDisplayBucket;
  label: string;
  sets: number;
  volumeKg: number;
  sessions: number;
}

export interface TrainingPeriodStats {
  strengthSessions: number;
  totalVolumeKg: number;
  totalSets: number;
  liftingMin: number;
  cardioMinutes: number;
  activityCount: number;
  avgFatigue: number | null;
}

export interface TrainingWeekOverWeek {
  volumeKgDelta: number;
  sessionsDelta: number;
  liftingMinDelta: number;
  setsDelta: number;
  volumeChangePct: number | null;
}

export interface TrainingWeeklyTarget {
  volumeKgGoal: number | null;
  volumeKgRemaining: number | null;
  sessionsGoal: number | null;
  volumeGoalNote: string;
}

export interface TrainingWeekDaySession {
  date: string;
  title: string;
  volumeKg: number;
  sets: number;
  durationMin: number;
  startTime: string | null;
}

export interface TrainingWeekExerciseSet {
  setNumber: number;
  reps: number | null;
  loadKg: number | null;
  volumeKg: number;
  isWarmup: boolean;
}

export interface TrainingWeekDayExercise {
  date: string;
  workoutId: string;
  name: string;
  canonicalId: string | null;
  muscleGroups?: string[];
  sets: number;
  volumeKg: number;
  topLoadKg: number | null;
  topReps: number | null;
  durationMin: number;
  startTime: string | null;
  setRows: TrainingWeekExerciseSet[];
}

export interface TrainingActivityStats {
  sessions: number;
  durationMin: number;
  distanceKm: number;
  caloriesKcal: number;
}

export interface TrainingWeekActivity {
  date: string;
  title: string;
  durationMin: number;
  distanceKm: number | null;
  caloriesKcal: number | null;
  stravaId: number | null;
  kind: 'strength' | 'cardio';
}

export interface TrainingWeekBucket {
  weekStart: string;
  strengthSessions: number;
  totalVolumeKg: number;
  totalSets: number;
  liftingMin: number;
  activity: TrainingActivityStats;
  muscleBuckets: MuscleBucketStats[];
  volumeDeltaKg: number | null;
  daySessions: TrainingWeekDaySession[];
  dayExercises: TrainingWeekDayExercise[];
  activities: TrainingWeekActivity[];
}

export interface TrainingDashboardResponse {
  endDate: string;
  rangeDays: number;
  hasStrengthData: boolean;
  thisWeek: TrainingPeriodStats;
  lastWeek: TrainingPeriodStats;
  weekOverWeek: TrainingWeekOverWeek;
  thisWeekMuscles: MuscleBucketStats[];
  lastWeekMuscles: MuscleBucketStats[];
  weeklyTarget: TrainingWeeklyTarget;
  progressInsight: string;
  weeklyVolume: TrainingWeekBucket[];
  fourWeekAvgVolumeKg: number | null;
}

export interface ExerciseSetRecord {
  setNumber: number;
  reps: number | null;
  loadKg: number | null;
  rpe: number | null;
  isWarmup: boolean;
  isFailure: boolean;
  isDropSet: boolean;
}

export interface ExerciseSessionRecord {
  date: string;
  workoutId: string;
  workoutType: string;
  exerciseName: string;
  canonicalId: string | null;
  sets: ExerciseSetRecord[];
  workingSets: ExerciseSetRecord[];
  topWorkingSet: { loadKg: number; reps: number; rpe: number | null } | null;
  workingVolumeKg: number;
}

export interface ExerciseHistoryResult {
  query: string;
  canonicalId: string | null;
  displayName: string;
  matchedBy: 'catalog' | 'canonical_id' | 'name' | 'none';
  sessions: ExerciseSessionRecord[];
}

export interface ExerciseProgressionSummary {
  sessionCount: number;
  lastSession: ExerciseSessionRecord | null;
  previousSession: ExerciseSessionRecord | null;
  olderSession: ExerciseSessionRecord | null;
  bestTopSet: {
    loadKg: number;
    reps: number;
    date: string;
    estimated1Rm: number | null;
  } | null;
  topSetTrend: 'up' | 'down' | 'flat' | 'insufficient_data';
  volumeTrendPct: number | null;
}

export type PrescriptionStrategy = 'add_load' | 'add_reps' | 'maintain' | 'deload' | 'first_session';

export interface ExercisePrescription {
  strategy: PrescriptionStrategy;
  targetLoadKg: number | null;
  targetRepsMin: number;
  targetRepsMax: number;
  targetSets: number;
  rationale: string;
}

export interface ExerciseHistoryResponse {
  history: ExerciseHistoryResult;
  summary: ExerciseProgressionSummary;
  prescription: ExercisePrescription;
}

export interface RecentLoggedExercise {
  displayName: string;
  canonicalId: string | null;
  lastDate: string;
  query: string;
}

export interface ExerciseSearchResult {
  id: string;
  name: string;
  muscleGroups: string[];
  movementPattern: string;
  equipment: string;
  fatigueWeight: number;
  isCustom: boolean;
}

export interface ExerciseSearchResponse {
  query: string;
  count: number;
  exercises: ExerciseSearchResult[];
}

export interface RunningHighlight {
  date: string;
  name: string;
  distanceKm: number;
  paceMinPerKm: number | null;
  durationMin: number;
  elevationM?: number;
}

export interface RunningPeriodStats {
  runs: number;
  distanceKm: number;
  movingMin: number;
  elevationM: number;
  avgPaceMinPerKm: number | null;
  avgHr: number | null;
  bestPace5k: RunningHighlight | null;
  longestRun: RunningHighlight | null;
}

export interface StravaRunTotals {
  count: number;
  distanceKm: number;
  movingMin: number;
  elevationM: number;
}

export interface RunningWeekBucket {
  weekStart: string;
  run: RunningModalityStats;
  walk: RunningModalityStats;
  runs: number;
  distanceKm: number;
  movingMin: number;
  elevationM: number;
  distanceDeltaKm: number | null;
  activities: RunningDashboardRun[];
}

export interface RunningModalityStats {
  sessions: number;
  distanceKm: number;
  movingMin: number;
  avgPaceMinPerKm: number | null;
}

export interface RunningWeekModalities {
  run: RunningModalityStats;
  walk: RunningModalityStats;
}

export interface RunningWeekOverWeek {
  distanceKmDelta: number;
  runsDelta: number;
  movingMinDelta: number;
  avgPaceDeltaSec: number | null;
  volumeChangePct: number | null;
}

export interface RunningWeeklyTarget {
  minutesGoal: number;
  distanceKmGoal: number | null;
  minutesRemaining: number;
  distanceKmRemaining: number | null;
  minutesGoalNote: string;
  distanceKmGoalNote: string | null;
}

export interface RunningCoachContext {
  recoveryBand: string;
  readiness: 'push' | 'cap' | 'recover';
  whoopRecoveryPct: number | null;
  strainToday: number | null;
  caloriesRemaining: number;
  proteinRemaining: number;
  /** @deprecated Use structured fields — kept for API compat */
  cardioRecommendation: string;
  weeklyCardioMinutes: number;
  weeklyCardioGoalMinutes: number;
  loadCaution: boolean;
  nextAction: RunningNextAction | null;
}

export type RunningProgressChipTone = 'good' | 'warn' | 'neutral' | 'caution';

export interface RunningProgressChip {
  label: string;
  tone: RunningProgressChipTone;
}

export type RunningInsightTone = 'positive' | 'neutral' | 'caution';
export type RunningInsightCategory = 'distance' | 'pace' | 'time' | 'health';

export interface RunningInsight {
  category: RunningInsightCategory;
  title: string;
  metric: string;
  body: string;
  tone: RunningInsightTone;
}

export interface RunningInsightsBundle {
  weekly: RunningInsight[];
  monthly: RunningInsight[];
  weeklyNarrative: RunningNarrativeInsight | null;
  monthlyNarrative: RunningNarrativeInsight | null;
}

export interface RunningNarrativeInsight {
  headline: string;
  summary: string;
  performance: string;
  health: string;
  suggestion: string;
  source: 'llm' | 'rules';
}

export interface RunningNextAction {
  kind: 'rest' | 'easy' | 'quality';
  label: string;
  detail: string;
  prefill: string;
}

export interface RunningPrs {
  bestPace: (RunningHighlight & { qualifies5k: boolean }) | null;
  longestRun: RunningHighlight | null;
  longestDuration: RunningHighlight | null;
  mostElevation: RunningHighlight | null;
}

export interface RunningDashboardRun {
  stravaId?: number;
  name?: string;
  sport: string;
  date: string;
  startTimeLocal?: string | null;
  durationMin: number;
  elapsedMin?: number | null;
  distanceKm?: number | null;
  calories?: number | null;
  kilojoules?: number | null;
  avgHr?: number | null;
  maxHr?: number | null;
  hasHeartrate?: boolean | null;
  avgPaceMinPerKm?: number | null;
  avgSpeedKmh?: number | null;
  maxSpeedKmh?: number | null;
  avgCadence?: number | null;
  elevationM?: number | null;
  elevHighM?: number | null;
  elevLowM?: number | null;
  relativeEffort?: number | null;
  avgWatts?: number | null;
  indoor?: boolean | null;
  commute?: boolean | null;
  sources: Array<'strava' | 'whoop'>;
  activityKind: 'run' | 'walk';
  whoopStrain?: number | null;
  paceDeltaSecPerKm?: number | null;
  hrDeltaBpm?: number | null;
}

export interface RunningDashboardResponse {
  connected: boolean;
  stravaConnected: boolean;
  whoopConnected: boolean;
  hasRunData: boolean;
  configured: boolean;
  lastSyncAt: string | null;
  rangeDays: number;
  endDate: string;
  period: RunningPeriodStats;
  thisWeek: RunningPeriodStats;
  lastWeek: RunningPeriodStats;
  thisWeekModalities: RunningWeekModalities;
  lastWeekModalities: RunningWeekModalities;
  weekOverWeek: RunningWeekOverWeek;
  weekOverWeekRun: RunningWeekOverWeek;
  weekOverWeekWalk: RunningWeekOverWeek;
  weeklyTarget: RunningWeeklyTarget;
  progressInsight: string;
  progressChips: RunningProgressChip[];
  insights: RunningInsightsBundle;
  fourWeekAvgDistanceKm: number | null;
  coach: RunningCoachContext | null;
  prs: RunningPrs;
  weeklyVolume: RunningWeekBucket[];
  stravaTotals: {
    recent4w: StravaRunTotals;
    ytd: StravaRunTotals;
    allTime: StravaRunTotals;
  } | null;
  runs: RunningDashboardRun[];
}

export interface TodayCardioSession {
  sport: string;
  date: string;
  durationMin: number;
  distanceKm?: number | null;
  avgHr?: number | null;
  avgPaceMinPerKm?: number | null;
  avgSpeedKmh?: number | null;
  relativeEffort?: number | null;
  summary: string;
}

export interface TodayCardioSummary {
  connected: boolean;
  lastSyncAt?: string | null;
  weeklyMinutes?: number;
  weeklyDistanceKm?: { run: number; ride: number; swim: number };
  weeklyAvgHr?: number | null;
  hardSessionDays7d?: number;
  todaySessions?: TodayCardioSession[];
  lastSession?: TodayCardioSession | null;
  overlapMinutesWithWhoop?: number;
}

export interface WhoopScales {
  recoveryMax: number;
  strainMax: number;
  sleepMax: number;
}

export interface HrZonesBucketSummary {
  zone1to3Min: number;
  zone4to5Min: number;
}

export interface HrZonesLoadSummary {
  today: HrZonesBucketSummary | null;
  week: HrZonesBucketSummary | null;
}

export interface AthleteFacts {
  date: string;
  dayType: string;
  illnessFlag: boolean;
  nutrition: {
    caloriesEaten: number;
    caloriesTarget: number;
    caloriesRemaining: number;
    proteinEaten: number;
    proteinTarget: number;
    proteinRemaining: number;
    mealCount: number;
  };
  recovery: {
    band: string;
    whoopRecoveryPct: number | null;
    whoopSleepScore: number | null;
    hrvVsBaselinePct: number | null;
    sleepHours: number | null;
  };
  load: {
    strainToday: number | null;
    weeklyHardDays: number;
    hrZones: HrZonesLoadSummary;
    weeklyCardioMinutes: number;
    weeklyRunKm: number;
  };
  confidence: { overall: number };
}

export interface EnergyBalanceGoal {
  direction: 'lose' | 'gain';
  targetWeightKg: number;
  currentWeightKg: number;
  targetDate: string | null;
  daysRemaining: number | null;
  kgRemaining: number;
  requiredWeeklyKg: number;
  requiredEnergyDeltaKcal: number;
  burnTargetKcal: number;
  burnShortfallKcal?: number | null;
  burnSurplusKcal?: number | null;
  maxEatKcal: number | null;
  lowBurnDay: boolean;
  budgetOverKcal: number | null;
  actualEnergyDeltaKcal: number | null;
  gapKcal: number | null;
  onTrack: boolean;
  paceLabel: string;
  detail: string;
}

export interface CalorieBurnActivity {
  id: string;
  title: string;
  caloriesKcal: number;
  sources: string[];
  durationMin: number | null;
  startTime: string | null;
}

export interface CalorieBurnSummary {
  whoopTotalKcal: number | null;
  whoopConnected: boolean;
  activities: CalorieBurnActivity[];
  activitiesTotalKcal: number;
  baselineKcal: number | null;
  projection: {
    dayProgress: number;
    baselineSoFarKcal: number;
    /** Resting extrapolation to midnight (before ×1.2). */
    baselineExtrapolatedKcal: number;
    /** baselineExtrapolatedKcal × neatTefMultiplier. */
    baselineProjectedKcal: number;
    neatTefMultiplier: number;
    whoopSoFarKcal: number;
    activitiesTotalKcal: number;
  } | null;
  activitiesWithoutCalories: number;
  note: string | null;
}

export interface EnergyBalance {
  caloriesBurned: number | null;
  caloriesEaten: number;
  caloriesTarget: number;
  netKcal: number | null;
  band: 'deficit' | 'surplus' | 'neutral' | null;
  scaleMax: number;
  eatenPct: number;
  burnedPct: number | null;
  burnedProjectedPct: number | null;
  targetPct: number;
  burnTargetPct: number | null;
  maxEatPct: number | null;
  lowBurnDay: boolean;
  caloriesBurnedSoFar: number | null;
  caloriesBurnedProjected: number | null;
  baselineBurnProjectedKcal: number | null;
  baselineBurnExtrapolatedKcal: number | null;
  activityBurnKcal: number | null;
  burnedBaselineExtrapolatedPct: number | null;
  burnedBaselineProjectedPct: number | null;
  burnedActivityProjectedPct: number | null;
  usingProjectedBurn: boolean;
  hasBurnProjection: boolean;
  whoopConnected: boolean;
  headline: string;
  detail: string;
  tone: 'positive' | 'caution' | 'neutral' | 'warning';
  goal: EnergyBalanceGoal | null;
}

export interface TodayResponse {
  date: string;
  greeting: string;
  onboardingComplete: boolean;
  user: {
    name: string | null;
    phase: string | null;
    targetWeightKg: number | null;
    sports: string[];
  };
  headline: string;
  verdict: string;
  dayType: string;
  recoveryBand: string;
  targets: { caloriesKcal: number; proteinG: number; dayType: string; calorieRangeMin?: number; calorieRangeMax?: number };
  calorieAdjustmentReason: string | null;
  nutrition: {
    caloriesEaten: number;
    caloriesTarget: number;
    caloriesRemaining: number;
    proteinEaten: number;
    proteinTarget: number;
    proteinRemaining: number;
    fatEaten: number;
    carbsEaten: number;
    meals: Array<{
      mealType: string;
      summary: string | null;
      calories: number;
      protein: number;
      confidence: number;
      loggedAt: string;
    }>;
  };
  readiness: {
    recoveryBand: string;
    sleepHours: number | null;
    manualEnergy: number | null;
    illnessFlag: boolean;
    hrvMs: number | null;
    hrvVsBaselinePct: number | null;
    restingHr: number | null;
    whoopRecoveryPct: number | null;
    whoopSleepScore: number | null;
  };
  load: {
    strainToday: number | null;
    strain7dAvg: number | null;
    weeklyHardDays: number;
    hrZones: HrZonesLoadSummary;
    weeklyCardioMinutes: number;
    weeklyCardioGoalMinutes: number;
    weeklyCardioGoalNote: string;
    weeklyRunKm: number;
    weeklyRideKm: number;
    legStrainPercentile: number | null;
    activeCalories: number | null;
    activeCalorieReference: number | null;
  };
  training: {
    todayWorkouts: Array<{
      type: string;
      volumeKg: number;
      fatigue: number;
      tags: string[];
      summary: string | null;
      topMuscles: string[];
    }>;
    todayActivities: TodayActivity[];
    yesterdayActivities: TodayActivity[];
    todayActivitiesDetailed?: TrainingActivityDetail[];
    yesterdayActivitiesDetailed?: TrainingActivityDetail[];
    yesterdayType: string | null;
  };
  weight: {
    latestKg: number | null;
    trendKgPerWeek: number | null;
  };
  insights: Array<{ type: 'block' | 'warn' | 'suggest' | 'cap'; text: string }>;
  recommendations: { workout: string; cardio: string; recovery: string };
  soreness: Record<string, number>;
  topSoreness: Array<[string, number]>;
  injuries: Array<{ body_area: string; status: string; description?: string }>;
  activeInjuries: Array<{ body_area: string; status: string }>;
  chatSuggestions: string[];
  wearable: TodayWearableSummary & {
    trend?: Array<{
      date: string;
      recovery: number | null;
      strain: number | null;
      sleepStages?: {
        remMin: number | null;
        deepMin: number | null;
        lightMin: number | null;
        awakeMin: number | null;
        inBedMin: number | null;
      } | null;
      workouts?: Array<{
        type: string;
        durationMin: number;
        strain: number | null;
        avgHr: number | null;
        maxHr: number | null;
        calories: number | null;
        startTimeLocal: string | null;
      }>;
    }>;
  };
  cardio: TodayCardioSummary & { hoursSinceLastHard?: number | null; overlapMinutesWithWhoop?: number };
  whoopScales: WhoopScales;
  coachBrief: {
    headline: string;
    heroSummary: string;
    priorityAction: string;
    sections: Array<{ title: string; summary: string; bullets: string[] }>;
    source: 'llm' | 'fallback';
  };
  whoopDetail: {
    sleepStages: {
      remMin: number | null;
      deepMin: number | null;
      lightMin: number | null;
      awakeMin: number | null;
      inBedMin: number | null;
    } | null;
    workouts: Array<{
      type: string;
      durationMin: number;
      strain: number | null;
      avgHr: number | null;
      maxHr: number | null;
      calories: number | null;
      startTimeLocal: string | null;
    }>;
    activeCalories: number | null;
  } | null;
  energyBalance: EnergyBalance;
  calorieBurn: CalorieBurnSummary;
  athleteFacts?: AthleteFacts;
  athleteSnippets?: {
    progression: string | null;
    memoryLine: string | null;
  };
}

export interface TodayBriefResponse {
  coachBrief: TodayResponse['coachBrief'];
  athleteFacts?: TodayResponse['athleteFacts'];
  athleteSnippets?: TodayResponse['athleteSnippets'];
}

export interface ChatMessagePayload {
  id: string;
  mealId?: string;
  role: 'user' | 'assistant';
  content: string;
  activityNotes?: string[];
  weeklyReviewText?: string;
  actions?: Array<{ type: string; label: string; weekStartDate?: string; calorieChange?: number }>;
}

export interface ChatBootstrapResponse {
  messages: Array<ChatMessagePayload & { createdAt: string }>;
  suggestions: string[];
  greeting: string | null;
}

export interface ChatResponse {
  response: string;
  metadata: Record<string, unknown>;
}

export interface FoodLogResponse {
  mealId?: string;
  totals: { caloriesBest: number; proteinBest: number; confidence: number };
  message?: string;
  needsClarification?: string[];
}

export interface NutritionMealItem {
  id: string;
  displayName: string;
  quantityG: number;
  prepState: string;
  calories: number;
  protein: number;
  fat: number;
  carbs: number;
  confidence: number | null;
  caloriesMin: number | null;
  caloriesMax: number | null;
}

export interface NutritionMeal {
  id: string;
  mealType: string;
  loggedAt: string;
  summary: string;
  rawInputText: string | null;
  source: string;
  confidence: number;
  assumptions: string[];
  calories: number;
  caloriesMin: number;
  caloriesMax: number;
  protein: number;
  proteinMin: number;
  proteinMax: number;
  fat: number;
  carbs: number;
  items: NutritionMealItem[];
}

export interface MealReceipt {
  meal: NutritionMeal;
  date: string;
  revision: string;
  canCorrectPortion: boolean;
  totals: NutritionDayResponse['totals'];
  targets: Pick<NutritionDayResponse['targets'], 'caloriesKcal' | 'proteinG'>;
}

export interface NutritionDayResponse {
  date: string;
  todayDate?: string;
  isToday: boolean;
  dayType: string;
  targets: {
    caloriesKcal: number;
    proteinG: number;
    fatG: number;
    carbsG: number;
    fiberG: number;
    calorieRangeMin?: number;
    calorieRangeMax?: number;
    dayType: string;
    adjustmentReason?: string | null;
  };
  totals: {
    caloriesEaten: number;
    caloriesRemaining: number;
    proteinEaten: number;
    proteinRemaining: number;
    fatEaten: number;
    fatRemaining: number;
    carbsEaten: number;
    carbsRemaining: number;
    fiberEaten: number;
    fiberRemaining: number;
    mealCount: number;
    avgConfidence: number | null;
  };
  macros: Array<{
    key: string;
    label: string;
    eaten: number;
    target: number;
    remaining: number;
    unit: string;
    pctOfTarget: number;
    status: 'win' | 'caution' | 'behind' | 'over';
    statusLabel: string;
    goal: 'minimize' | 'maximize';
  }>;
  dayScore: {
    status: 'win' | 'caution' | 'behind' | 'over';
    label: string;
    summary: string;
  };
  insight: {
    headline: string;
    summary: string;
    drivers: Array<{ item: string; meal: string; macro: string; detail: string }>;
    suggestion: string;
    source: 'llm' | 'rules';
  } | null;
  meals: NutritionMeal[];
}

export interface NutritionHistoryDay {
  date: string;
  mealCount: number;
  caloriesEaten: number;
  proteinEaten: number;
  fatEaten: number;
  carbsEaten: number;
  fiberEaten: number;
  caloriesTarget: number;
  proteinTarget: number;
  proteinHit: boolean;
  caloriesRemaining: number;
}

export interface NutritionHistoryResponse {
  startDate: string;
  endDate: string;
  days: NutritionHistoryDay[];
  summary: {
    daysInRange: number;
    daysLogged: number;
    avgCaloriesEaten: number | null;
    avgProteinEaten: number | null;
    proteinHitRate: number;
    totalCaloriesEaten: number;
    totalProteinEaten: number;
  };
}

export interface WorkoutLogResponse {
  workoutId?: string;
  session: { fatigueScore: number; totalVolumeKg: number; tags: string[] };
  message?: string;
  logged?: boolean;
  needsClarification?: string[];
}

export interface WeeklyReviewResponse {
  approvedAt?: string | null;
  metrics: {
    weekStartDate?: string;
    whoopRecoveryAvg?: number | null;
    whoopStrainAvg?: number | null;
    whoopSleepHoursAvg?: number | null;
    whoopHardSessionDays?: number;
    [key: string]: unknown;
  };
  narrative: {
    summary: string;
    wins: string[];
    leaks: string[];
    adjustment: string;
    proposedCalorieChange: number;
    source?: 'llm' | 'rules';
  };
}

export interface ProfileSnapshot {
  user: {
    name: string | null;
    sex: string | null;
    birthDate: string | null;
    heightCm: number | null;
    onboardingCompletedAt: string | null;
  };
  body: { weightKg: number | null; weightLoggedAt: string | null };
  targets: {
    baseCalories: number | null;
    baseProtein: number | null;
    legDayBump: number | null;
    sports: string[];
  };
  goals: {
    phaseType: string | null;
    targetWeightKg: number | null;
    targetDate: string | null;
    primaryGoalNotes: string | null;
    strengthGoalNotes: string | null;
  };
  injuries: Array<{ bodyArea: string; status: string; description: string }>;
}

export interface ProfileUpdatePayload {
  name?: string;
  sex?: 'male' | 'female' | 'other';
  birthDate?: string;
  heightCm?: number;
  weightKg?: number;
  phaseType?: string;
  targetWeightKg?: number;
  targetDate?: string | null;
  primaryGoalNotes?: string;
  strengthGoalNotes?: string;
  baseCalories?: number;
  baseProtein?: number;
  legDayBump?: number;
  sports?: string[];
}

export interface IntegrationCard {
  id: WearableProviderId;
  name: string;
  description: string;
  category: 'recovery' | 'activity' | 'health';
  available: boolean;
  configured: boolean;
  connected: boolean;
  connectedAt: string | null;
  lastSyncAt: string | null;
  note?: string;
  connectType: 'oauth' | 'import' | 'mobile';
}

export interface ProfileChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export interface ProfileChatResponse {
  response: string;
  memoryApplied?: string[];
}

export interface ProfileTimelineEvent {
  id: string;
  date: string;
  type: 'onboarding' | 'phase' | 'weight' | 'weekly_review' | 'target_change';
  title: string;
  summary: string;
  metrics: Array<{ label: string; value: string }>;
  tone: 'neutral' | 'positive' | 'warning';
}

export interface ProfileTimelineTarget {
  weightKg: number | null;
  setAt: string | null;
  lastUpdatedAt: string | null;
  targetDate: string | null;
  projectedAt: string | null;
  weeklyRateKg: number | null;
  paceSource: 'goal_date' | 'trend' | 'default' | null;
  history: Array<{ date: string; weightKg: number; phaseType: string }>;
}

export interface ProfileTimelinePhaseBand {
  id: string;
  phaseType: string;
  label: string;
  startDate: string;
  endDate: string;
  targetWeightKg: number | null;
  isActive: boolean;
}

export interface ProfileTimelineRange {
  start: string;
  end: string;
  today: string;
  months: number;
  pastMonths: number;
  futureMonths: number;
}

export interface ProfileTimelineResponse {
  events: ProfileTimelineEvent[];
  weightSeries: Array<{ date: string; kg: number }>;
  weightProjection: Array<{ date: string; kg: number }>;
  targetWeightKg: number | null;
  currentWeightKg: number | null;
  phaseType: string | null;
  target: ProfileTimelineTarget;
  range: ProfileTimelineRange;
  phaseBands: ProfileTimelinePhaseBand[];
  summary: {
    weightTrendKg: number | null;
    toTargetKg: number | null;
    progressPct: number | null;
    weeksTracked: number;
    weightDays: number;
  };
  latestWeeklyReview: ProfileTimelineEvent | null;
}

export interface ProfileResponse {
  snapshot?: ProfileSnapshot;
  user: { onboarding_completed_at?: string; name?: string; sex?: string; birth_date?: string; height_cm?: string };
  profile: {
    base_calories_kcal: number;
    base_protein_g: number;
    leg_day_calorie_bump: number;
    sports?: string[];
  };
  injuries: Array<{ body_area: string; status: string; description: string }>;
  goal?: {
    phase_type?: string;
    target_weight_kg?: string;
    primary_goal_notes?: string;
    strength_goal_notes?: string;
  };
}

export type WearableProviderId = 'whoop' | 'healthkit' | 'garmin' | 'oura' | 'fitbit' | 'strava';

export interface WearableProvider {
  id: WearableProviderId;
  name: string;
  description: string;
  available: boolean;
  note?: string;
}

export interface ProfileDraft {
  name: string | null;
  sex: 'male' | 'female' | 'other';
  birthDate: string;
  heightCm: number | null;
  weightKg: number | null;
  phaseType: string;
  targetWeightKg: number | null;
  baseCalories: number | null;
  baseProtein: number | null;
  sports: string[];
  inferred: {
    weightKg: boolean;
    baseCalories: boolean;
    baseProtein: boolean;
    activityLevel: string;
  };
  wearableSummary: {
    source: WearableProviderId;
    avgSleepHours: number | null;
    avgHrvMs: number | null;
    avgRestingHr: number | null;
    avgSteps: number | null;
    avgRecoveryScore: number | null;
    syncDays: number;
  };
}

export interface WearableImportResponse {
  profileDraft: ProfileDraft;
  synced: boolean;
  source?: WearableProviderId;
}

export interface WhoopConnectionStatus {
  configured: boolean;
  connected: boolean;
  connectedAt: string | null;
  lastSyncAt: string | null;
  externalUserId: string | null;
}

export interface WhoopStrainDebugResponse {
  connected: boolean;
  configured: boolean;
  userIdShort: string;
  sessionFromApp: boolean;
  lastSyncAt: string | null;
  date: string;
  dbStrain: number | null;
  dbRecovery: number | null;
  displayStrain: number | null;
  workoutStrainSum?: number | null;
  workoutCount: number;
  workoutsWithStrain: number;
  hint: string;
}

export interface StravaConnectionStatus {
  configured: boolean;
  connected: boolean;
  connectedAt: string | null;
  lastSyncAt: string | null;
  externalUserId: string | null;
}

let authBootstrap: Promise<AuthMe | null> | null = null;

export function ensureAuth(): Promise<AuthMe | null> {
  authBootstrap ??= bootstrapAuth().finally(() => { authBootstrap = null; });
  return authBootstrap;
}

async function bootstrapAuth(): Promise<AuthMe | null> {
  try {
    const me = await api.getAuthMe();
    setUserId(me.userId);
    return me;
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
  }

  const session = await api.createGuestSession();
  setUserId(session.userId);
  return null;
}

export async function signOut(): Promise<void> {
  try {
    await api.logout();
  } catch {
    // Cookie may already be cleared
  }
  clearUserId();
  invalidateOnboardingGate();
}

export async function resetSession() {
  try {
    await api.logout();
  } catch {
    // ignore
  }
  clearUserId();
  invalidateOnboardingGate();
  const session = await api.createGuestSession();
  setUserId(session.userId);
  return session;
}

export async function isOnboardingComplete(): Promise<boolean> {
  await ensureAuth();
  const profile = await api.getProfile();
  return Boolean(profile.user?.onboarding_completed_at);
}
