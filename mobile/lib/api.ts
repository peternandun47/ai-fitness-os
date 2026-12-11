const API_BASE = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3001/api').replace(/\/+$/, '');

let userId: string | null = null;

export function setUserId(id: string) {
  userId = id;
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
  getToday: () => request<TodayResponse>('/today?brief=fast'),
  getChatBootstrap: () => request<ChatBootstrap>('/chat/bootstrap'),
  chat: (message: string) => request<ChatResponse>('/chat', { method: 'POST', body: JSON.stringify({ message }) }),
  logFood: (text: string, mealType?: string) =>
    request<FoodLogResponse>('/food/log', { method: 'POST', body: JSON.stringify({ text, mealType }) }),
  logWorkout: (text: string) => request<WorkoutLogResponse>('/workout/log', { method: 'POST', body: JSON.stringify({ text }) }),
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

let demoSession: Promise<string> | null = null;

export async function ensureDemoSession(): Promise<string> {
  if (userId) return userId;
  demoSession ??= api.demoAuth().then((demo) => {
    setUserId(demo.userId);
    return demo.userId;
  }).finally(() => { demoSession = null; });
  return demoSession;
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
  role: 'user' | 'assistant';
  content: string;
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
