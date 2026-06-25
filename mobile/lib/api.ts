const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3001/api';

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
  const uid = getUserId();
  if (uid) headers['X-User-Id'] = uid;

  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ message }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || 'Request failed');
  }

  const reader = res.body?.getReader();
  if (!reader) throw new Error('Streaming not supported');

  const decoder = new TextDecoder();
  let buffer = '';
  let finalResult: ChatResponse = { response: '', metadata: {} };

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
      handlers.onError?.(parsed.error);
    } else if (event === 'done') {
      finalResult = {
        response: String(parsed.response ?? ''),
        metadata: (parsed.metadata as Record<string, unknown>) ?? {},
      };
      handlers.onDone?.(finalResult);
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split('\n\n');
    buffer = parts.pop() ?? '';
    for (const part of parts) {
      if (part.trim()) dispatch(part);
    }
  }
  if (buffer.trim()) dispatch(buffer);

  return finalResult;
}

export const api = {
  health: () => request<{ status: string }>('/health'),
  demoAuth: () => request<{ userId: string; email: string; name: string }>('/auth/demo', { method: 'POST' }),
  getToday: (date?: string) => request<TodayResponse>(`/today${date ? `?date=${date}` : ''}`),
  chat: (message: string) => request<ChatResponse>('/chat', { method: 'POST', body: JSON.stringify({ message }) }),
  chatStream: (
    message: string,
    handlers: {
      onToken?: (text: string) => void;
      onMeta?: (metadata: Record<string, unknown>) => void;
      onError?: (error: string) => void;
      onDone?: (result: ChatResponse) => void;
    }
  ) => sseChatRequest('/chat/stream', message, handlers),
  logFood: (text: string, mealType?: string) =>
    request('/food/log', { method: 'POST', body: JSON.stringify({ text, mealType }) }),
  logWorkout: (text: string) => request('/workout/log', { method: 'POST', body: JSON.stringify({ text }) }),
  logSoreness: (entries: Array<{ muscleGroup: string; score: number }>) =>
    request('/soreness', { method: 'POST', body: JSON.stringify({ entries }) }),
  logBodyweight: (weightKg: number) =>
    request('/bodyweight', { method: 'POST', body: JSON.stringify({ weightKg }) }),
  onboarding: (data: Record<string, unknown>) =>
    request('/onboarding', { method: 'POST', body: JSON.stringify(data) }),
  getProfile: () => request('/profile'),
  updateTargets: (data: { baseCalories?: number; legDayBump?: number; baseProtein?: number }) =>
    request('/profile/targets', { method: 'PATCH', body: JSON.stringify(data) }),
  getWeeklyReview: () => request<WeeklyReviewResponse>('/weekly-review'),
  approveWeeklyReview: (weekStartDate: string, calorieChange: number) =>
    request('/weekly-review/approve', { method: 'POST', body: JSON.stringify({ weekStartDate, calorieChange }) }),
  syncHealthKit: (payload: Record<string, unknown>) =>
    request('/wearables/healthkit/sync', { method: 'POST', body: JSON.stringify(payload) }),
  getHealthKitPermissions: () => request<HealthKitPermissions>('/wearables/healthkit/permissions'),
};

export interface TodayResponse {
  date: string;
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

export interface WeeklyReviewResponse {
  metrics: Record<string, unknown>;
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
