const API_BASE = '/api';

let userId: string | null = localStorage.getItem('userId');

export function setUserId(id: string) {
  userId = id;
  localStorage.setItem('userId', id);
}

export function clearUserId() {
  userId = null;
  localStorage.removeItem('userId');
}

export function getUserId(): string | null {
  return userId;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };
  const uid = getUserId();
  if (uid) headers['X-User-Id'] = uid;

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || 'Request failed');
  }
  return res.json();
}

export const api = {
  health: () => request<{ status: string }>('/health'),
  demoAuth: () => request<{ userId: string; email: string; name: string }>('/auth/demo', { method: 'POST' }),
  createSession: () => request<{ userId: string; email: string; isNew: boolean }>('/auth/session', { method: 'POST' }),
  getToday: (date?: string) => request<TodayResponse>(`/today${date ? `?date=${date}` : ''}`),
  getChatBootstrap: () => request<ChatBootstrapResponse>('/chat/bootstrap'),
  getRecoveryCheckin: () => request<RecoveryCheckinResponse>('/recovery/checkin'),
  getFoodRecentExamples: () => request<{ examples: string[] }>('/food/recent-examples'),
  getWorkoutRecentExamples: () => request<{ examples: string[] }>('/workout/recent-examples'),
  chat: (message: string) => request<ChatResponse>('/chat', { method: 'POST', body: JSON.stringify({ message }) }),
  logFood: (text: string, mealType?: string) =>
    request<FoodLogResponse>('/food/log', { method: 'POST', body: JSON.stringify({ text, mealType }) }),
  logWorkout: (text: string) => request<WorkoutLogResponse>('/workout/log', { method: 'POST', body: JSON.stringify({ text }) }),
  logSoreness: (entries: Array<{ muscleGroup: string; score: number }>) =>
    request('/soreness', { method: 'POST', body: JSON.stringify({ entries }) }),
  logBodyweight: (weightKg: number) =>
    request('/bodyweight', { method: 'POST', body: JSON.stringify({ weightKg }) }),
  onboarding: (data: Record<string, unknown>) => request('/onboarding', { method: 'POST', body: JSON.stringify(data) }),
  getProfile: () => request<ProfileResponse>('/profile'),
  updateTargets: (data: { baseCalories?: number; legDayBump?: number; baseProtein?: number }) =>
    request('/profile/targets', { method: 'PATCH', body: JSON.stringify(data) }),
  getWeeklyReview: () => request<WeeklyReviewResponse>('/weekly-review'),
  approveWeeklyReview: (weekStartDate: string, calorieChange: number) =>
    request('/weekly-review/approve', { method: 'POST', body: JSON.stringify({ weekStartDate, calorieChange }) }),
  getWearableProviders: () => request<{ providers: WearableProvider[] }>('/setup/wearables/providers'),
  importWearable: (source: WearableProviderId, payload?: Record<string, unknown>) =>
    request<WearableImportResponse>('/setup/wearables/import', {
      method: 'POST',
      body: JSON.stringify({ source, payload }),
    }),
  getWhoopStatus: () => request<WhoopConnectionStatus>('/wearables/whoop/status'),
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
    weeklyCardioMinutes: number;
    weeklyCardioGoalMinutes: number;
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
    yesterdayType: string | null;
  };
  weight: {
    latestKg: number | null;
    trendKgPerWeek: number | null;
  };
  insights: Array<{ type: 'block' | 'warn' | 'suggest' | 'cap'; text: string }>;
  rules: {
    decision: string;
    hardBlocks: string[];
    softCaps: string[];
    warnings: string[];
    suggestions: string[];
  };
  recommendations: { workout: string; cardio: string; recovery: string };
  soreness: Record<string, number>;
  topSoreness: Array<[string, number]>;
  injuries: Array<{ body_area: string; status: string; description?: string }>;
  activeInjuries: Array<{ body_area: string; status: string }>;
  chatSuggestions: string[];
  wearable: TodayWearableSummary & {
    trend?: Array<{ date: string; recovery: number | null; strain: number | null }>;
  };
  cardio: TodayCardioSummary & { hoursSinceLastHard?: number | null; overlapMinutesWithWhoop?: number };
  whoopScales: WhoopScales;
}

export interface ChatBootstrapResponse {
  messages: Array<{ id: string; role: 'user' | 'assistant'; content: string; createdAt: string }>;
  suggestions: string[];
  greeting: string | null;
}

export interface RecoveryCheckinResponse {
  muscles: string[];
  scores: Record<string, number>;
  recoveryBand: string;
  wearable: {
    recoveryScore: number | null;
    strainScore: number | null;
    sleepScore: number | null;
    hrvMs: number | null;
    restingHr: number | null;
    lastSyncAt: string | null;
  } | null;
  whoopScales: WhoopScales;
}

export interface ChatResponse {
  response: string;
  metadata: Record<string, unknown>;
}

export interface FoodLogResponse {
  totals: { caloriesBest: number; proteinBest: number; confidence: number };
}

export interface WorkoutLogResponse {
  session: { fatigueScore: number; totalVolumeKg: number; tags: string[] };
}

export interface WeeklyReviewResponse {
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
  };
}

export interface ProfileResponse {
  user: { onboarding_completed_at?: string; name?: string; sex?: string; birth_date?: string; height_cm?: string };
  profile: {
    base_calories_kcal: number;
    base_protein_g: number;
    leg_day_calorie_bump: number;
    sports?: string[];
  };
  injuries: Array<{ body_area: string; status: string; description: string }>;
  goal?: { phase_type?: string; target_weight_kg?: string };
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

export interface StravaConnectionStatus {
  configured: boolean;
  connected: boolean;
  connectedAt: string | null;
  lastSyncAt: string | null;
  externalUserId: string | null;
}

export async function ensureAuth() {
  if (!getUserId()) {
    const session = await api.createSession();
    setUserId(session.userId);
  }
}

export async function resetSession() {
  clearUserId();
  const session = await api.createSession();
  setUserId(session.userId);
  return session;
}

export async function isOnboardingComplete(): Promise<boolean> {
  await ensureAuth();
  const profile = await api.getProfile();
  return Boolean(profile.user?.onboarding_completed_at);
}
