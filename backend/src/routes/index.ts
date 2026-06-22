import '../load-env';
import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { query, queryOne } from '../db/client';
import { logMealFromText, logWorkoutFromText, logSoreness, logBodyweight, getTodayState, completeOnboarding } from '../services/ledger';
import { buildContextPacket, classifyIntent } from '../services/context-packet';
import { buildDailyRecommendation } from '../services/recommendation-engine';
import { generateCoachResponse } from '../services/coach';
import { generateWeeklyReview, approveWeeklyAdjustments, aggregateWeeklyMetrics } from '../services/weekly-review';
import { upsertWearableMetrics, normalizeHealthKitPayload, HEALTHKIT_PERMISSIONS } from '../services/healthkit';
import {
  getChatHistory,
  buildChatSuggestions,
  buildChatGreeting,
  getRecoveryCheckin,
  getRecentFoodExamples,
  getRecentWorkoutExamples,
} from '../services/ui-context';
import { buildRecommendationInputFromState } from '../services/wearable-coaching';
import { buildTodayDashboard } from '../services/today-dashboard';
import { listWearableProviders, importWearableForSetup, type WearableProviderId } from '../services/wearable-import';
import {
  getWhoopConfig,
  getWhoopConnectionStatus,
  startWhoopOAuth,
  completeWhoopOAuth,
  syncWhoopData,
  disconnectWhoop,
} from '../services/whoop';
import {
  getStravaConfig,
  getStravaConnectionStatus,
  startStravaOAuth,
  completeStravaOAuth,
  syncStravaData,
  disconnectStrava,
} from '../services/strava';
import { syncWhoopIfStale } from '../services/whoop-poll';
import { syncStravaIfStale } from '../services/strava-poll';
import { mifflinStJeorTdee, proteinTarget } from '../services/calculations';
import type { DayType } from '@ai-fitness-os/shared';

const router = Router();

async function resolveUserId(req: Request): Promise<string> {
  const headerId = req.headers['x-user-id'] as string;
  if (headerId) {
    const existing = await queryOne<{ id: string }>('SELECT id FROM users WHERE id = $1', [headerId]);
    if (existing) return headerId;
  }

  const id = uuidv4();
  await query(
    `INSERT INTO users (id, email, name) VALUES ($1, $2, $3)`,
    [id, `user-${id.slice(0, 8)}@aifitness.os`, '']
  );
  await query(`INSERT INTO user_profile_constraints (user_id) VALUES ($1)`, [id]);
  return id;
}

router.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'ai-fitness-os' });
});

router.post('/auth/demo', async (_req, res) => {
  const user = await queryOne<{ id: string; email: string; name: string }>(
    "SELECT id, email, name FROM users WHERE email = 'demo@aifitness.os'"
  );
  if (!user) return res.status(404).json({ error: 'Run db:seed first' });
  res.json({ userId: user.id, email: user.email, name: user.name });
});

router.post('/auth/session', async (_req, res) => {
  const id = uuidv4();
  const email = `user-${id.slice(0, 8)}@aifitness.os`;
  await query(
    `INSERT INTO users (id, email, name) VALUES ($1, $2, $3)`,
    [id, email, '']
  );
  await query(`INSERT INTO user_profile_constraints (user_id) VALUES ($1)`, [id]);
  res.json({ userId: id, email, isNew: true });
});

router.get('/today', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const date = (req.query.date as string) || new Date().toISOString().split('T')[0];
    res.json(await buildTodayDashboard(userId, date));
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.get('/chat/bootstrap', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const [messages, suggestions, greeting] = await Promise.all([
      getChatHistory(userId),
      buildChatSuggestions(userId),
      buildChatGreeting(userId),
    ]);
    res.json({ messages, suggestions, greeting });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.get('/recovery/checkin', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    res.json(await getRecoveryCheckin(userId));
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.get('/food/recent-examples', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const examples = await getRecentFoodExamples(userId);
    res.json({ examples });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.get('/workout/recent-examples', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const examples = await getRecentWorkoutExamples(userId);
    res.json({ examples });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.post('/chat', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const { message } = req.body as { message: string };
    if (!message) return res.status(400).json({ error: 'message required' });

    await query(
      'INSERT INTO chat_messages (user_id, role, content) VALUES ($1, $2, $3)',
      [userId, 'user', message]
    );

    const intent = classifyIntent(message);
    let responseText = '';
    let metadata: Record<string, unknown> = { intent };

    if (intent.type === 'food_log') {
      const result = await logMealFromText(userId, message);
      responseText = `Logged ${intent.type}: ~${Math.round(result.totals.caloriesBest)} kcal, ${result.totals.proteinBest}g protein (confidence: ${Math.round(result.totals.confidence * 100)}%)`;
      metadata = { ...metadata, mealId: result.mealId, totals: result.totals };
    } else if (intent.type === 'workout_log') {
      const result = await logWorkoutFromText(userId, message);
      responseText = `Logged workout. Fatigue ${result.session.fatigueScore}/10, volume ${Math.round(result.session.totalVolumeKg)} kg.`;
      metadata = { ...metadata, workoutId: result.workoutId, session: result.session };
    } else {
      const date = new Date().toISOString().split('T')[0];
      const state = await getTodayState(userId, date);
      const profile = state.profile ?? { base_calories_kcal: 0, base_protein_g: 0, leg_day_calorie_bump: 0, sports: [] };

      const goal = await queryOne<{ phase_type: string; primary_goal_notes: string }>(
        'SELECT phase_type, primary_goal_notes FROM goals_phases WHERE user_id = $1 AND is_active = true LIMIT 1',
        [userId]
      );

      const recommendationInput = await buildRecommendationInputFromState(userId, date, state, profile, {
        activity: intent.activity,
      });

      const context = buildContextPacket({
        userQuery: message,
        requestType: intent.type,
        activity: intent.activity,
        userId,
        phase: (goal?.phase_type as 'recomp') ?? 'recomp',
        goalNotes: goal?.primary_goal_notes ?? 'Body recomposition',
        constraintLabels: state.injuries.map((i) => `${i.body_area}_${i.status}`),
        foodConfidenceToday: state.meals.length
          ? state.meals.reduce((s, m) => s + Number(m.confidence || 0.7), 0) / state.meals.length
          : 0.8,
        sorenessConfidence: Object.keys(state.soreness).length > 0 ? 0.95 : 0.6,
        recommendationInput,
      });

      const coach = await generateCoachResponse(context, userId, state.dailyLog?.id);
      responseText = coach.formatted;
      metadata = { ...metadata, decisionId: coach.decisionId, recommendation: coach.response };
    }

    await query(
      'INSERT INTO chat_messages (user_id, role, content, metadata_json) VALUES ($1, $2, $3, $4)',
      [userId, 'assistant', responseText, JSON.stringify(metadata)]
    );

    res.json({ response: responseText, metadata });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.post('/food/log', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const { text, mealType } = req.body;
    const result = await logMealFromText(userId, text, mealType);
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.post('/workout/log', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const { text } = req.body;
    const result = await logWorkoutFromText(userId, text);
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.post('/soreness', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    await logSoreness(userId, req.body.entries);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.post('/bodyweight', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    await logBodyweight(userId, req.body.weightKg, req.body.isFasted);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.post('/onboarding', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const data = req.body;
    const age = new Date().getFullYear() - new Date(data.birthDate).getFullYear();
    const tdee = mifflinStJeorTdee(data.sex, data.weightKg, data.heightCm, age);
    const protein = proteinTarget(data.weightKg, data.phaseType);
    const baseCalories = data.baseCalories ?? Math.round(tdee - 300);
    const legDayBump = data.legDayBump ?? Math.round(baseCalories * 0.09);

    await completeOnboarding(userId, {
      ...data,
      baseCalories,
      baseProtein: data.baseProtein ?? protein,
      legDayBump,
    });

    res.json({ userId, baseCalories, baseProtein: data.baseProtein ?? protein });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.get('/weekly-review', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const review = await generateWeeklyReview(userId);
    res.json(review);
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.post('/weekly-review/approve', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const { weekStartDate, calorieChange } = req.body;
    const result = await approveWeeklyAdjustments(userId, weekStartDate, calorieChange);
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.get('/weekly-review/metrics', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const weekStart = new Date();
    const day = weekStart.getDay();
    weekStart.setDate(weekStart.getDate() - day + (day === 0 ? -6 : 1));
    const metrics = await aggregateWeeklyMetrics(userId, weekStart);
    res.json(metrics);
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.post('/wearables/healthkit/sync', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const normalized = normalizeHealthKitPayload(req.body);
    await upsertWearableMetrics(userId, normalized);
    res.json({ ok: true, recoveryBand: normalized.recoveryBand });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.get('/wearables/healthkit/permissions', (_req, res) => {
  res.json(HEALTHKIT_PERMISSIONS);
});

router.get('/setup/wearables/providers', (_req, res) => {
  res.json({ providers: listWearableProviders() });
});

router.post('/setup/wearables/import', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const source = req.body.source as WearableProviderId;
    if (!source) {
      res.status(400).json({ error: 'source is required' });
      return;
    }
    if (source === 'whoop') {
      const status = await getWhoopConnectionStatus(userId);
      if (status.connected) {
        const synced = await syncWhoopData(userId);
        res.json({ profileDraft: synced.profileDraft, synced: true, source: 'whoop' });
        return;
      }
      if (!getWhoopConfig().configured) {
        res.status(503).json({ error: 'WHOOP OAuth is not configured on the server' });
        return;
      }
      res.status(400).json({
        error: 'WHOOP not connected',
        connectUrl: `/api/wearables/whoop/connect?redirect=${encodeURIComponent('/onboarding')}`,
      });
      return;
    }
    if (source === 'strava') {
      const status = await getStravaConnectionStatus(userId);
      if (status.connected) {
        const synced = await syncStravaData(userId);
        res.json({ profileDraft: synced.profileDraft, synced: true, source: 'strava' });
        return;
      }
      if (!getStravaConfig().configured) {
        res.status(503).json({ error: 'Strava OAuth is not configured on the server' });
        return;
      }
      res.status(400).json({
        error: 'Strava not connected',
        connectUrl: `/api/wearables/strava/connect?redirect=${encodeURIComponent('/onboarding')}`,
      });
      return;
    }
    const result = await importWearableForSetup(userId, source, req.body.payload);
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.get('/wearables/whoop/status', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const status = await getWhoopConnectionStatus(userId);
    res.json(status);
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.get('/wearables/whoop/connect', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const redirect = (req.query.redirect as string) || '/onboarding';
    const safeRedirect = redirect.startsWith('/') ? redirect : '/onboarding';
    const url = await startWhoopOAuth(userId, safeRedirect);
    res.json({ url });
  } catch (e) {
    res.status(503).json({ error: String(e) });
  }
});

router.get('/wearables/whoop/callback', async (req, res) => {
  try {
    const code = req.query.code as string;
    const state = req.query.state as string;
    const oauthError = req.query.error as string;

    if (oauthError) {
      const redirect = new URL('/onboarding', process.env.APP_URL ?? 'http://localhost:5173');
      redirect.searchParams.set('whoop', 'error');
      redirect.searchParams.set('message', oauthError);
      res.redirect(redirect.toString());
      return;
    }

    if (!code || !state) {
      res.status(400).json({ error: 'Missing code or state' });
      return;
    }

    const redirectUrl = await completeWhoopOAuth(code, state);
    res.redirect(redirectUrl);
  } catch (e) {
    const redirect = new URL('/onboarding', process.env.APP_URL ?? 'http://localhost:5173');
    redirect.searchParams.set('whoop', 'error');
    redirect.searchParams.set('message', String(e));
    res.redirect(redirect.toString());
  }
});

router.post('/wearables/whoop/sync', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const result = await syncWhoopData(userId);
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.post('/wearables/whoop/sync-if-stale', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const maxAge = parseInt(String(req.body?.maxAgeSeconds ?? req.query.maxAgeSeconds ?? 90), 10);
    const result = await syncWhoopIfStale(userId, Number.isFinite(maxAge) ? maxAge : 90);
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.delete('/wearables/whoop/disconnect', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    await disconnectWhoop(userId);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.get('/wearables/strava/status', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const status = await getStravaConnectionStatus(userId);
    res.json(status);
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.get('/wearables/strava/connect', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const redirect = (req.query.redirect as string) || '/onboarding';
    const safeRedirect = redirect.startsWith('/') ? redirect : '/onboarding';
    const url = await startStravaOAuth(userId, safeRedirect);
    res.json({ url });
  } catch (e) {
    res.status(503).json({ error: String(e) });
  }
});

router.get('/wearables/strava/callback', async (req, res) => {
  try {
    const code = req.query.code as string;
    const state = req.query.state as string;
    const oauthError = req.query.error as string;

    if (oauthError) {
      const redirect = new URL('/onboarding', process.env.APP_URL ?? 'http://localhost:5173');
      redirect.searchParams.set('strava', 'error');
      redirect.searchParams.set('message', oauthError);
      res.redirect(redirect.toString());
      return;
    }

    if (!code || !state) {
      res.status(400).json({ error: 'Missing code or state' });
      return;
    }

    const redirectUrl = await completeStravaOAuth(code, state);
    res.redirect(redirectUrl);
  } catch (e) {
    const redirect = new URL('/onboarding', process.env.APP_URL ?? 'http://localhost:5173');
    redirect.searchParams.set('strava', 'error');
    redirect.searchParams.set('message', String(e));
    res.redirect(redirect.toString());
  }
});

router.post('/wearables/strava/sync', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const result = await syncStravaData(userId);
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.post('/wearables/strava/sync-if-stale', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const maxAge = parseInt(String(req.body?.maxAgeSeconds ?? req.query.maxAgeSeconds ?? 300), 10);
    const result = await syncStravaIfStale(userId, Number.isFinite(maxAge) ? maxAge : 300);
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.delete('/wearables/strava/disconnect', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    await disconnectStrava(userId);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.get('/profile', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const user = await queryOne('SELECT * FROM users WHERE id = $1', [userId]);
    const profile = await queryOne('SELECT * FROM user_profile_constraints WHERE user_id = $1', [userId]);
    const injuries = await query('SELECT * FROM injuries_constraints WHERE user_id = $1 AND deleted_at IS NULL', [userId]);
    const goal = await queryOne('SELECT * FROM goals_phases WHERE user_id = $1 AND is_active = true', [userId]);
    res.json({ user, profile, injuries, goal });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.patch('/profile/targets', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const { baseCalories, legDayBump, baseProtein } = req.body;
    await query(
      `UPDATE user_profile_constraints SET
        base_calories_kcal = COALESCE($1, base_calories_kcal),
        leg_day_calorie_bump = COALESCE($2, leg_day_calorie_bump),
        base_protein_g = COALESCE($3, base_protein_g)
       WHERE user_id = $4`,
      [baseCalories, legDayBump, baseProtein, userId]
    );
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

export default router;
