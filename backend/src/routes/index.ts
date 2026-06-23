import '../load-env';
import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { query, queryOne } from '../db/client';
import { logMealFromText, logWorkoutFromText, logBodyweight, getTodayState, completeOnboarding } from '../services/ledger';
import { buildContextPacket, buildContextPacketFromAthlete } from '../services/context-packet';
import { processUnifiedChat } from '../services/chat-orchestrator';
import { buildAthleteContext } from '../services/athlete-context';
import { buildDailyRecommendation } from '../services/recommendation-engine';
import { generateProfileCoachResponse } from '../services/coach';
import { generateWeeklyReview, approveWeeklyAdjustments, aggregateWeeklyMetrics } from '../services/weekly-review';
import {
  approveWeeklyReviewFromChat,
  formatWeeklyReviewChatResponse,
  weeklyReviewChatActions,
} from '../services/weekly-review-chat';
import { logStructuredDecision, formatRecentDecisionsForLlm, getRecentDecisions } from '../services/coach-decision-history';
import { upsertWearableMetrics, normalizeHealthKitPayload, HEALTHKIT_PERMISSIONS } from '../services/healthkit';
import {
  getChatHistory,
  buildChatSuggestions,
  buildChatGreeting,
  getRecentFoodExamples,
  getRecentWorkoutExamples,
} from '../services/ui-context';
import { buildCoachChatContextForLlm, getCoachChatContextConfig } from '../services/coach-chat-context';
import { formatMemoryForLlm, loadCoachMemory } from '../services/coach-memory';
import {
  logFoodWithCoachSync,
  logSorenessEntriesWithCoachSync,
  logWorkoutWithCoachSync,
} from '../services/unified-activity-log';
import { buildRecommendationInputFromState } from '../services/wearable-coaching';
import { buildTodayDashboard } from '../services/today-dashboard';
import { getNutritionDay, getNutritionHistory, nutritionHistoryPresetDays } from '../services/nutrition';
import { buildTrainingDay, buildTrainingHistory } from '../services/training-dashboard';
import { listWearableProviders, importWearableForSetup, type WearableProviderId } from '../services/wearable-import';
import { getIntegrationsBoard } from '../services/integrations';
import { formatProfileForLlm, loadProfileSnapshot, updateUserProfile } from '../services/profile-update';
import { buildProfileTimeline } from '../services/profile-timeline';
import {
  getWhoopConfig,
  getWhoopConnectionStatus,
  getWhoopStrainDiagnostics,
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
import { isLlmConfigured, llmModel } from '../services/llm-config';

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
  const llmConfigured = isLlmConfigured();
  res.json({
    status: 'ok',
    service: 'ai-fitness-os',
    llm: {
      configured: llmConfigured,
      model: llmConfigured ? llmModel() : null,
    },
  });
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

router.get('/training/day', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const date = (req.query.date as string) || new Date().toISOString().split('T')[0];
    res.json(await buildTrainingDay(userId, date.slice(0, 10)));
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.get('/training/history', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const endDate = ((req.query.endDate as string) || new Date().toISOString().split('T')[0]).slice(0, 10);
    const days = req.query.days != null ? Number(req.query.days) : undefined;
    const from = req.query.from as string | undefined;
    const to = req.query.to as string | undefined;
    res.json(await buildTrainingHistory(userId, endDate, { days, from, to }));
  } catch (e) {
    res.status(400).json({ error: String(e) });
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

router.get('/food/recent-examples', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const examples = await getRecentFoodExamples(userId);
    res.json({ examples });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.get('/nutrition/day', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const date = (req.query.date as string) || new Date().toISOString().split('T')[0];
    res.json(await getNutritionDay(userId, date));
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.get('/nutrition/history', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const preset = req.query.preset as string | undefined;
    let startDate = req.query.start as string | undefined;
    let endDate = req.query.end as string | undefined;

    if (preset === '7d' || preset === '30d') {
      const range = nutritionHistoryPresetDays(preset);
      startDate = range.startDate;
      endDate = range.endDate;
    }

    if (!startDate || !endDate) {
      return res.status(400).json({ error: 'start and end dates required (or preset=7d|30d)' });
    }

    res.json(await getNutritionHistory(userId, startDate, endDate));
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

    const date = new Date().toISOString().split('T')[0];
    const lower = message.toLowerCase();
    let responseText = '';
    let metadata: Record<string, unknown> = {};

    if (/approve.*(weekly|adjustment|calorie)|apply.*(adjustment|calorie)|yes.*apply/i.test(lower)) {
      try {
        const approved = await approveWeeklyReviewFromChat(userId, message);
        responseText = approved.message;
        metadata = {
          shortcut: 'weekly_review_approve',
          weeklyReviewApproved: true,
          weekStartDate: approved.weekStartDate,
          newCalories: approved.newCalories,
        };
      } catch (e) {
        responseText = String(e instanceof Error ? e.message : e);
      }
    } else if (
      /weekly|week review|week summary|week recap|progress this week|how did my week|this week go/i.test(
        lower
      )
    ) {
      const review = await generateWeeklyReview(userId);
      responseText = formatWeeklyReviewChatResponse(review);
      const actions = weeklyReviewChatActions(review);
      metadata = {
        shortcut: 'weekly_review',
        weeklyReviewId: review.id,
        narrative: review.narrative,
        actions,
      };
      await logStructuredDecision(userId, {
        requestType: 'weekly_review',
        userQuery: message,
        headline: review.narrative.summary.slice(0, 120),
        summary: review.narrative.adjustment || review.narrative.summary,
      });
    } else {
      const result = await processUnifiedChat(userId, message, date);
      responseText = result.response;
      metadata = result.metadata;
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
    const result = await logFoodWithCoachSync(userId, text, { mealType, channel: 'form' });
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.post('/workout/log', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const { text } = req.body;
    const result = await logWorkoutWithCoachSync(userId, text, { channel: 'form' });
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.post('/soreness', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const result = await logSorenessEntriesWithCoachSync(userId, req.body.entries, { channel: 'form' });
    res.json(result);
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

router.get('/wearables/whoop/strain-debug', async (req, res) => {
  try {
    const headerId = req.headers['x-user-id'] as string;
    if (!headerId) {
      res.status(400).json({
        error: 'missing_session',
        hint: 'Open the web app at /settings — this endpoint only works with your app login (X-User-Id), not from the browser address bar.',
        appUrl: `${process.env.APP_URL ?? 'http://localhost:5173'}/settings`,
      });
      return;
    }
    const existing = await queryOne<{ id: string }>('SELECT id FROM users WHERE id = $1', [headerId]);
    if (!existing) {
      res.status(404).json({ error: 'unknown_user', hint: 'Session expired. Refresh the app or clear site data and sign in again.' });
      return;
    }
    const date = ((req.query.date as string) || new Date().toISOString().split('T')[0]).slice(0, 10);
    res.json(await getWhoopStrainDiagnostics(headerId, date, { hadUserHeader: true }));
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
    let redirectPath = '/onboarding';
    if (typeof req.query.state === 'string') {
      const oauthState = await queryOne<{ redirect_path: string }>(
        `SELECT redirect_path FROM oauth_states WHERE state = $1 AND provider = 'whoop'`,
        [req.query.state]
      );
      if (oauthState?.redirect_path?.startsWith('/')) redirectPath = oauthState.redirect_path;
    }
    const redirect = new URL(redirectPath, process.env.APP_URL ?? 'http://localhost:5173');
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

router.get('/integrations', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const integrations = await getIntegrationsBoard(userId);
    res.json({ integrations });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.get('/profile/timeline', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const timeline = await buildProfileTimeline(userId);
    res.json(timeline);
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.get('/profile', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const snapshot = await loadProfileSnapshot(userId);
    const user = await queryOne('SELECT id, email, onboarding_completed_at FROM users WHERE id = $1', [userId]);
    res.json({
      snapshot,
      user,
      injuries: snapshot.injuries,
      profile: {
        base_calories_kcal: snapshot.targets.baseCalories,
        base_protein_g: snapshot.targets.baseProtein,
        leg_day_calorie_bump: snapshot.targets.legDayBump,
        sports: snapshot.targets.sports,
      },
      goal: {
        phase_type: snapshot.goals.phaseType,
        target_weight_kg: snapshot.goals.targetWeightKg,
        primary_goal_notes: snapshot.goals.primaryGoalNotes,
        strength_goal_notes: snapshot.goals.strengthGoalNotes,
      },
    });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.patch('/profile', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const snapshot = await updateUserProfile(userId, req.body);
    res.json({ ok: true, snapshot });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.get('/profile/chat/history', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const rows = await query<{ id: string; role: string; content: string; created_at: string }>(
      `SELECT id, role, content, created_at FROM chat_messages
       WHERE user_id = $1 AND metadata_json->>'channel' = 'profile'
       ORDER BY created_at ASC LIMIT 40`,
      [userId]
    );
    res.json({
      messages: rows.map((r) => ({
        id: r.id,
        role: r.role,
        content: r.content,
        createdAt: r.created_at,
      })),
    });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.post('/profile/chat', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const { message } = req.body as { message: string };
    if (!message?.trim()) return res.status(400).json({ error: 'message required' });

    const date = new Date().toISOString().split('T')[0];

    await query(
      `INSERT INTO chat_messages (user_id, role, content, metadata_json) VALUES ($1, 'user', $2, $3)`,
      [userId, message.trim(), JSON.stringify({ channel: 'profile', intent: { type: 'profile_coach' } })]
    );

    const [snapshot, state, coachMemory, chatHistory] = await Promise.all([
      loadProfileSnapshot(userId),
      getTodayState(userId, date),
      loadCoachMemory(userId),
      query<{ role: string; content: string }>(
        `SELECT role, content FROM chat_messages
         WHERE user_id = $1 AND metadata_json->>'channel' = 'profile'
         ORDER BY created_at DESC LIMIT 12`,
        [userId]
      ),
    ]);

    const athleteCtx = await buildAthleteContext(userId, date, {
      userQuery: message.trim(),
      requestType: 'profile_coach',
      memoryContext: formatMemoryForLlm(coachMemory),
      foodConfidenceToday: 0.8,
      sorenessConfidence: 0.7,
      profile: {
        phase: (snapshot.goals.phaseType as 'recomp') ?? 'recomp',
        goalNotes: snapshot.goals.primaryGoalNotes ?? 'Body recomposition',
        constraintLabels: state.injuries.map((i) => `${i.body_area}_${i.status}`),
      },
    });

    const profileBlock = [
      formatProfileForLlm(snapshot),
      '',
      '## Athlete memory',
      formatMemoryForLlm(coachMemory),
      '',
      '## Recent profile chat',
      [...chatHistory].reverse().map((m) => `${m.role === 'user' ? 'User' : 'Coach'}: ${m.content.slice(0, 400)}`).join('\n'),
    ].join('\n');

    const context = buildContextPacketFromAthlete(athleteCtx);

    const coach = await generateProfileCoachResponse(context, profileBlock, userId, date);

    await query(
      `INSERT INTO chat_messages (user_id, role, content, metadata_json) VALUES ($1, 'assistant', $2, $3)`,
      [
        userId,
        coach.formatted,
        JSON.stringify({
          channel: 'profile',
          intent: { type: 'profile_coach' },
          memoryApplied: coach.memoryApplied,
        }),
      ]
    );

    res.json({ response: coach.formatted, memoryApplied: coach.memoryApplied });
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
