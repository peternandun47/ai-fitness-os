import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const API_BASE = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3001/api').replace(/\/+$/, '');

const SESSION_KEY = 'apex-session';
let sessionToken: string | null = null;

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
  if (sessionToken) headers.Authorization = `Bearer ${sessionToken}`;

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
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

export const api = {
  health: () => request<{ status: string }>('/health'),
  createGuestSession: () => request<{ sessionToken: string }>('/auth/guest', { method: 'POST' }),
  getToday: () => request<TodayResponse>('/today?brief=fast'),
  getChatBootstrap: () => request<ChatBootstrap>('/chat/bootstrap'),
  chat: (message: string) => write<ChatResponse>('/chat', { message }),
  getMealReceipt: (mealId: string) => request<MealReceipt>(`/nutrition/meals/${encodeURIComponent(mealId)}`),
  correctMealPortion: (mealId: string, description: string, revision: string) =>
    request<MealReceipt>(`/nutrition/meals/${encodeURIComponent(mealId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ description, revision }),
    }),
  logFood: (text: string, mealType?: string) =>
    write<FoodLogResponse>('/food/log', { text, mealType }),
  logWorkout: (text: string) => write<WorkoutLogResponse>('/workout/log', { text }),
  logSoreness: (entries: Array<{ muscleGroup: string; score: number }>) =>
    request('/soreness', { method: 'POST', body: JSON.stringify({ entries }) }),
  logBodyweight: (weightKg: number) =>
    request('/bodyweight', { method: 'POST', body: JSON.stringify({ weightKg }) }),
  onboarding: (data: AthletePlan & { weightKg: number; sports: string[]; injuries: [] }) =>
    request('/onboarding', { method: 'POST', body: JSON.stringify(data) }),
  getProfile: () => request<ProfileResponse>('/profile'),
  updateProfile: (data: AthletePlan) =>
    request('/profile', { method: 'PATCH', body: JSON.stringify(data) }),
  updateTargets: (data: { baseCalories?: number; legDayBump?: number; baseProtein?: number }) =>
    request('/profile/targets', { method: 'PATCH', body: JSON.stringify(data) }),
  getWeeklyReview: () => request<WeeklyReviewResponse>('/weekly-review'),
  approveWeeklyReview: (weekStartDate: string, calorieChange: number) =>
    request('/weekly-review/approve', { method: 'POST', body: JSON.stringify({ weekStartDate, calorieChange }) }),
  syncHealthKit: (payload: Record<string, unknown>) =>
    request('/wearables/healthkit/sync', { method: 'POST', body: JSON.stringify(payload) }),
  getHealthKitPermissions: () => request<HealthKitPermissions>('/wearables/healthkit/permissions'),
};

let sessionBootstrap: Promise<void> | null = null;

export function ensureGuestSession(): Promise<void> {
  if (sessionToken) return Promise.resolve();
  sessionBootstrap ??= restoreOrCreateGuestSession().finally(() => { sessionBootstrap = null; });
  return sessionBootstrap;
}

async function restoreOrCreateGuestSession() {
  const stored = Platform.OS === 'web' ? null : await SecureStore.getItemAsync(SESSION_KEY);
  if (stored) {
    sessionToken = stored;
    return;
  }
  const session = await api.createGuestSession();
  if (Platform.OS !== 'web') await SecureStore.setItemAsync(SESSION_KEY, session.sessionToken);
  sessionToken = session.sessionToken;
}

export async function clearExpiredSession(): Promise<void> {
  if (Platform.OS !== 'web') await SecureStore.deleteItemAsync(SESSION_KEY);
  sessionToken = null;
  pendingWrites.clear();
}

export interface TodayResponse {
  date: string;
  greeting?: string;
  verdict?: string;
  headline?: string;
  coachBrief?: { heroSummary?: string };
  dayType: string;
  recoveryBand: string;
  targets: { caloriesKcal: number; proteinG: number; dayType: string };
  nutrition: {
    caloriesEaten: number;
    caloriesTarget: number;
    caloriesRemaining: number;
    proteinEaten: number;
    proteinTarget: number;
    proteinRemaining: number;
  };
  recommendations: { workout: string; cardio: string; recovery: string };
  injuries: Array<{ body_area: string; status: string; description: string }>;
  soreness: Record<string, number>;
}

export interface ChatResponse {
  response: string;
  metadata: Record<string, unknown>;
}

export interface ChatMessage {
  id: string;
  mealId?: string;
  role: 'user' | 'assistant';
  content: string;
}

export interface MealReceipt {
  date: string;
  revision: string;
  canCorrectPortion: boolean;
  meal: {
    mealType: string;
    rawInputText: string | null;
    summary: string;
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
    items: Array<{ id: string; displayName: string; quantityG: number }>;
  };
  totals: { caloriesEaten: number; proteinEaten: number; carbsEaten: number; fatEaten: number };
  targets: { caloriesKcal: number; proteinG: number };
}

interface ChatBootstrap {
  messages: ChatMessage[];
  greeting: string | null;
  suggestions: string[];
}

interface FoodLogResponse {
  totals: { caloriesBest: number; proteinBest: number; confidence: number };
  needsClarification?: string[];
}

interface WorkoutLogResponse {
  logged?: boolean;
  needsClarification?: string[];
  session: { fatigueScore: number; totalVolumeKg: number; tags: string[] };
}

interface ProfileResponse {
  user: { onboarding_completed_at?: string | null } | null;
  profile?: { base_calories_kcal: number | null; leg_day_calorie_bump: number | null; base_protein_g: number | null };
  snapshot?: {
    user: { name: string | null; sex: string | null; birthDate: string | null; heightCm: number | null };
    body: { weightKg: number | null };
    goals: { phaseType: string | null; targetWeightKg: number | null };
    injuries: Array<{ bodyArea: string; status: string; description: string }>;
  };
  injuries?: Array<{ bodyArea?: string; body_area?: string; status: string; description: string }>;
}

export interface AthletePlan {
  name: string;
  sex: 'male' | 'female' | 'other';
  birthDate: string;
  heightCm: number;
  phaseType: string;
  targetWeightKg: number;
  weightKg?: number;
}

export interface WeeklyReviewResponse {
  metrics: Record<string, unknown> & { weekStartDate?: string };
  approvedAt?: string | null;
  narrative: {
    summary: string;
    wins: string[];
    leaks: string[];
    adjustment: string;
    proposedCalorieChange: number;
  };
}

export interface HealthKitPermissions {
  read: string[];
  write: string[];
  usageDescriptions: Record<string, string>;
}
