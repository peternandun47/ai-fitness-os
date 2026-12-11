import { Router, Request, Response } from 'express';
import { resolveAppBaseUrl, OG_IMAGE_PATH } from '../serve-spa';
import express from 'express';
import { parseLogMealPayload, type LogMealPayload } from '@apex/shared';
import { getPool, query, queryOne } from '../db/client';
import { logMealFromText, logWorkoutFromText, logBodyweight, getTodayState, completeOnboarding } from '../services/ledger';
import { processUnifiedChat, processUnifiedChatStream } from '../services/chat-orchestrator';
import { retryableWrite, WriteRequestError } from '../services/retryable-write';
import { generateChatGreeting } from '../services/chat-greeting-llm';
import { generateWeeklyReview, approveWeeklyAdjustments, aggregateWeeklyMetrics } from '../services/weekly-review';
import { upsertWearableMetrics, normalizeHealthKitPayload, HEALTHKIT_PERMISSIONS } from '../services/healthkit';
import {
  getChatHistory,
  getRecentFoodExamples,
  getRecentWorkoutExamples,
} from '../services/ui-context';
import { buildCoachChatContextForLlm, getCoachChatContextConfig } from '../services/coach-chat-context';
import { loadProfileSnapshot, updateUserProfile } from '../services/profile-update';
import {
  logFoodWithCoachSync,
  logStructuredFoodWithCoachSync,
  logSorenessEntriesWithCoachSync,
  logWorkoutWithCoachSync,
} from '../services/unified-activity-log';
import { buildRecommendationInputFromState } from '../services/wearable-coaching';
import { buildTodayDashboard } from '../services/today-dashboard';
import { resolveAthleteLocalDate } from '../utils/athlete-date';
import { getNutritionDay, getNutritionHistory, nutritionHistoryPresetDays } from '../services/nutrition';
import { correctMealPortion, getMealReceipt, MealReceiptError } from '../services/meal-receipt';
import { buildTrainingDay, buildTrainingHistory } from '../services/training-dashboard';
import { buildTrainingDashboard } from '../services/training-strength-dashboard';
import { buildRunningDashboard } from '../services/running-dashboard';
import { mifflinStJeorTdee, proteinTarget } from '../services/calculations';
import { listWearableProviders, importWearableForSetup, type WearableProviderId } from '../services/wearable-import';
import { getIntegrationsBoard } from '../services/integrations';
import {
  buildProfileChatOptions,
  profileChatAssistantMetadata,
  PROFILE_CHAT_USER_METADATA,
} from '../services/profile-chat-context';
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
import {
  createUserCustomExercise,
  searchExercisesForUser,
} from '../services/exercise-library';
import {
  getExerciseHistory,
  listRecentLoggedExercises,
  summarizeExerciseProgression,
  suggestNextPrescription,
} from '../services/exercise-history';
import type { DayType } from '@apex/shared';
import { isLlmConfigured, llmModel } from '../services/llm-config';
import { transcribeSpeechAudio } from '../services/speech-transcribe';
import { requireSession } from '../middleware/production-auth';
import { sessionAuthMiddleware, type AuthenticatedRequest } from '../middleware/session-auth';
import authRouter from './auth';

const router = Router();

router.use(sessionAuthMiddleware);
router.use('/auth', authRouter);
router.use(requireSession);

async function resolveUserId(req: Request): Promise<string> {
  const authReq = req as AuthenticatedRequest;
  if (authReq.sessionUserId) return authReq.sessionUserId;

  throw new Error('Authentication required');
}

router.get('/health', (_req, res) => {
  const llmConfigured = isLlmConfigured();
  res.json({
    status: 'ok',
    service: 'apex',
    llm: {
      configured: llmConfigured,
      model: llmConfigured ? llmModel() : null,
    },
  });
});

router.get('/ready', async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const probe = { text: 'SELECT 1 FROM auth_sessions LIMIT 1', query_timeout: 3_000 };
    await getPool().query(probe);
    res.json({ status: 'ready' });
  } catch {
    res.status(503).json({ status: 'unavailable' });
  }
});

/** Debug link-preview meta (WhatsApp/Telegram crawlers read og:* tags on the HTML root). */
router.get('/meta/link-preview', (req, res) => {
  const configuredAppUrl = process.env.APP_URL?.replace(/\/$/, '');
  const base = resolveAppBaseUrl(req, configuredAppUrl);
  const imageUrl = `${base}${OG_IMAGE_PATH}`;
  res.json({
    ok: true,
    baseUrl: base,
    pageUrl: `${base}/`,
    imageUrl,
    imagePath: OG_IMAGE_PATH,
    configuredAppUrl: configuredAppUrl ?? null,
    railwayPublicDomain: process.env.RAILWAY_PUBLIC_DOMAIN ?? null,
    tips: [
      'Open imageUrl in a browser — must return 200 with Content-Type image/jpeg',
      'View page source at pageUrl — og:image must be absolute https, not __APP_BASE_URL__',
      'WhatsApp caches aggressively; add ?v=3 to the shared link or use Facebook Sharing Debugger',
    ],
  });
});

router.post(
  '/transcribe',
  express.raw({
    type: ['audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/ogg', 'audio/wav', 'application/octet-stream'],
    limit: '6mb',
  }),
  async (req, res) => {
    try {
      await resolveUserId(req);
      const buffer = req.body as Buffer;
      const contentType = (req.headers['content-type'] as string) || 'audio/webm';
      const text = await transcribeSpeechAudio(buffer, contentType);
      res.json({ text });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      if (message.includes('API key')) {
        res.status(503).json({ error: message });
        return;
      }
      res.status(400).json({ error: message });
    }
  }
);

router.get('/today', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const date = await resolveAthleteLocalDate(userId, { queryDate: req.query.date as string | undefined });
    const briefMode = req.query.brief === 'full' ? 'full' : 'fast';
    res.json(await buildTodayDashboard(userId, date, { briefMode }));
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.get('/today/brief', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const date = await resolveAthleteLocalDate(userId, { queryDate: req.query.date as string | undefined });
    const dash = await buildTodayDashboard(userId, date, { briefMode: 'full' });
    res.json({
      coachBrief: dash.coachBrief,
      athleteFacts: dash.athleteFacts,
      athleteSnippets: dash.athleteSnippets,
    });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.get('/training/day', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const todayDate = await resolveAthleteLocalDate(userId);
    const date = (req.query.date as string | undefined)?.trim().slice(0, 10) || todayDate;
    res.json({ ...await buildTrainingDay(userId, date), todayDate });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.get('/training/history', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const endDate = await resolveAthleteLocalDate(userId, { queryDate: req.query.endDate as string | undefined });
    const days = req.query.days != null ? Number(req.query.days) : undefined;
    const from = req.query.from as string | undefined;
    const to = req.query.to as string | undefined;
    res.json(await buildTrainingHistory(userId, endDate, { days, from, to }));
  } catch (e) {
    res.status(400).json({ error: String(e) });
  }
});

router.get('/training/dashboard', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const endDate = await resolveAthleteLocalDate(userId, { queryDate: req.query.date as string | undefined });
    const days = req.query.days != null ? Number(req.query.days) : 90;
    res.json(await buildTrainingDashboard(userId, endDate.slice(0, 10), days));
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.get('/running', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const endDate = await resolveAthleteLocalDate(userId, { queryDate: req.query.date as string | undefined });
    const days = req.query.days != null ? Number(req.query.days) : 90;
    const narratives = req.query.narratives === '1' || req.query.narratives === 'true';
    const stravaTotals = req.query.stravaTotals === '1' || req.query.stravaTotals === 'true';
    res.json(
      await buildRunningDashboard(userId, endDate.slice(0, 10), days, {
        narratives,
        stravaTotals,
      })
    );
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.get('/chat/bootstrap', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const date = await resolveAthleteLocalDate(userId);
    const [messages, greeting] = await Promise.all([
      getChatHistory(userId, 50, { excludeProfile: true }),
      generateChatGreeting(userId, date, { fast: true }),
    ]);
    res.json({
      messages: messages.map((m) => {
        const meta = (m.metadata ?? {}) as Record<string, unknown>;
        return {
          id: m.id,
          role: m.role,
          content: m.content,
          createdAt: m.createdAt,
          activityNotes: Array.isArray(meta.activityNotes) ? meta.activityNotes : undefined,
          weeklyReviewText:
            typeof meta.weeklyReviewText === 'string' ? meta.weeklyReviewText : undefined,
          actions: Array.isArray(meta.weeklyReviewActions) ? meta.weeklyReviewActions : undefined,
          mealId: m.role === 'assistant' && Array.isArray(meta.actions) && meta.actions.includes('log_meal')
            && typeof meta.mealId === 'string' ? meta.mealId : undefined,
        };
      }),
      suggestions: [],
      greeting,
    });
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
    const aiInsight = req.query.aiInsight === '1' || req.query.aiInsight === 'true';
    res.json(await getNutritionDay(userId, req.query.date as string | undefined, { aiInsight }));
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

router.get('/nutrition/meals/:mealId', async (req, res, next) => {
  try {
    res.json(await getMealReceipt(await resolveUserId(req), req.params.mealId));
  } catch (error) {
    if (error instanceof MealReceiptError) res.status(error.status).json({ error: error.message });
    else next(error);
  }
});

router.patch('/nutrition/meals/:mealId', async (req, res, next) => {
  try {
    res.json(await correctMealPortion(await resolveUserId(req), req.params.mealId, req.body));
  } catch (error) {
    if (error instanceof MealReceiptError) res.status(error.status).json({ error: error.message });
    else next(error);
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

router.get('/exercises/search', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const q = String(req.query.q ?? '').trim();
    const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 50);
    if (!q) return res.status(400).json({ error: 'q query parameter required' });

    const results = await searchExercisesForUser(userId, q, limit);
    res.json({
      query: q,
      count: results.length,
      exercises: results.map((ex) => ({
        id: ex.id,
        name: ex.name,
        muscleGroups: ex.muscleGroups,
        movementPattern: ex.movementPattern,
        equipment: ex.equipment,
        fatigueWeight: ex.fatigueWeight,
        isCustom: ex.isCustom ?? false,
      })),
    });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.get('/exercises/recent', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const limit = Math.min(Math.max(Number(req.query.limit) || 15, 1), 30);
    const exercises = await listRecentLoggedExercises(userId, limit);
    res.json({ exercises });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.get('/exercises/history', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const q = String(req.query.q ?? '').trim();
    if (!q) return res.status(400).json({ error: 'q query parameter required' });

    const beforeDate = String(req.query.date ?? '').slice(0, 10) || undefined;
    const limitSessions = Math.min(Math.max(Number(req.query.limit) || 12, 1), 24);
    const weeks = Math.min(Math.max(Number(req.query.weeks) || 52, 4), 104);

    const history = await getExerciseHistory(userId, q, { beforeDate, limitSessions, weeks });
    const summary = summarizeExerciseProgression(history.sessions);
    const prescription = suggestNextPrescription(summary);

    res.json({ history, summary, prescription });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.post('/exercises/custom', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const body = req.body as {
      name?: string;
      muscleGroups?: string[];
      movementPattern?: string;
      equipment?: string;
      fatigueWeight?: number;
      aliases?: string[];
    };

    if (!body.name?.trim()) {
      return res.status(400).json({ error: 'name is required' });
    }

    const exercise = await createUserCustomExercise(userId, {
      name: body.name,
      muscleGroups: body.muscleGroups,
      movementPattern: body.movementPattern,
      equipment: body.equipment,
      fatigueWeight: body.fatigueWeight,
      aliases: body.aliases,
    });

    res.status(201).json({ exercise });
  } catch (e) {
    const message = String(e);
    if (message.includes('unique') || message.includes('duplicate')) {
      return res.status(409).json({ error: 'You already have a custom exercise with that name' });
    }
    res.status(500).json({ error: message });
  }
});

router.post('/chat', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const { message } = req.body as { message: string };
    if (!message) return res.status(400).json({ error: 'message required' });

    const result = await retryableWrite(userId, req.get('Idempotency-Key'), 'chat', { message }, async () => {
      const date = await resolveAthleteLocalDate(userId);
      await query(
        'INSERT INTO chat_messages (user_id, role, content) VALUES ($1, $2, $3)',
        [userId, 'user', message]
      );
      const turn = await processUnifiedChat(userId, message, date);
      await query(
        'INSERT INTO chat_messages (user_id, role, content, metadata_json) VALUES ($1, $2, $3, $4)',
        [userId, 'assistant', turn.response, JSON.stringify(turn.metadata)]
      );
      return turn;
    });
    res.json(result);
  } catch (e) {
    res.status(e instanceof WriteRequestError ? e.status : 500).json({ error: e instanceof WriteRequestError ? e.message : String(e) });
  }
});

function writeSse(res: Response, event: string, data: unknown) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

router.post('/chat/stream', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const { message } = req.body as { message: string };
    if (!message) return res.status(400).json({ error: 'message required' });

    const startStream = () => {
      if (res.headersSent) return;
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();
    };

    const result = await retryableWrite(userId, req.get('Idempotency-Key'), 'chat/stream', { message }, async () => {
      const date = await resolveAthleteLocalDate(userId);
      await query(
        'INSERT INTO chat_messages (user_id, role, content) VALUES ($1, $2, $3)',
        [userId, 'user', message]
      );
      startStream();
      for await (const event of processUnifiedChatStream(userId, message, date)) {
        if (event.type === 'token') {
          writeSse(res, 'token', { text: event.text });
        } else if (event.type === 'done') {
          const { response, metadata } = event;
          await query(
            'INSERT INTO chat_messages (user_id, role, content, metadata_json) VALUES ($1, $2, $3, $4)',
            [userId, 'assistant', response, JSON.stringify(metadata)]
          );
          return { response, metadata };
        }
      }
      throw new Error('The reply ended before it could be saved.');
    });
    startStream();
    writeSse(res, 'meta', result.metadata);
    writeSse(res, 'done', result);
    res.end();
  } catch (e) {
    if (!res.headersSent) {
      res.status(e instanceof WriteRequestError ? e.status : 500).json({ error: e instanceof WriteRequestError ? e.message : String(e) });
    } else {
      writeSse(res, 'error', { error: String(e) });
      res.end();
    }
  }
});

router.post('/food/log', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const { text, mealType, meal } = req.body as {
      text?: string;
      mealType?: string;
      meal?: LogMealPayload;
    };

    if (meal) {
      const payload = parseLogMealPayload(meal);
      if (!payload) {
        return res.status(400).json({
          error: 'Invalid meal payload. Need description, calories_kcal > 0, protein_g',
        });
      }
      const result = await retryableWrite(userId, req.get('Idempotency-Key'), 'food/log', req.body, () => logStructuredFoodWithCoachSync(userId, payload, {
        mealType: mealType as import('@apex/shared').MealType | undefined,
        channel: 'form',
      }));
      return res.json(result);
    }

    if (!text?.trim()) {
      return res.status(400).json({ error: 'text or meal payload required' });
    }

    const result = await retryableWrite(userId, req.get('Idempotency-Key'), 'food/log', req.body, () => logFoodWithCoachSync(userId, text, {
      mealType: mealType as import('@apex/shared').MealType | undefined,
      channel: 'form',
    }));
    res.json(result);
  } catch (e) {
    res.status(e instanceof WriteRequestError ? e.status : 500).json({ error: e instanceof WriteRequestError ? e.message : String(e) });
  }
});

router.post('/workout/log', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const { text } = req.body;
    const result = await retryableWrite(userId, req.get('Idempotency-Key'), 'workout/log', { text },
      () => logWorkoutWithCoachSync(userId, text, { channel: 'form' }));
    res.json(result);
  } catch (e) {
    res.status(e instanceof WriteRequestError ? e.status : 500).json({ error: e instanceof WriteRequestError ? e.message : String(e) });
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
    const narratives = req.query.narratives === '1' || req.query.narratives === 'true';
    const review = await generateWeeklyReview(userId, undefined, { narratives });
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
    res.status(e instanceof WriteRequestError ? e.status : 500).json({ error: e instanceof WriteRequestError ? e.message : String(e) });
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
    const userId = await resolveUserId(req);
    const date = await resolveAthleteLocalDate(userId, { queryDate: req.query.date as string | undefined });
    res.json(await getWhoopStrainDiagnostics(userId, date));
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

function wearableReturnPath(value: unknown): string {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') && !value.includes('\\')
    ? value : '/onboarding';
}

async function returnWearableError(res: Response, provider: 'whoop' | 'strava', state: unknown, message: string) {
  const saved = typeof state === 'string' ? await queryOne<{ redirect_path: string }>(
    'SELECT redirect_path FROM oauth_states WHERE state = $1 AND provider = $2',
    [state, provider]
  ).catch(() => null) : null;
  const redirect = new URL(wearableReturnPath(saved?.redirect_path), process.env.APP_URL ?? 'http://localhost:5173');
  redirect.searchParams.set(provider, 'error');
  redirect.searchParams.set('message', message);
  res.redirect(redirect.toString());
}

router.get('/wearables/whoop/connect', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const url = await startWhoopOAuth(userId, wearableReturnPath(req.query.redirect));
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
      await returnWearableError(res, 'whoop', state, oauthError);
      return;
    }

    if (!code || !state) {
      res.status(400).json({ error: 'Missing code or state' });
      return;
    }

    const redirectUrl = await completeWhoopOAuth(code, state);
    res.redirect(redirectUrl);
  } catch (e) {
    await returnWearableError(res, 'whoop', req.query.state, String(e));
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
    const url = await startStravaOAuth(userId, wearableReturnPath(req.query.redirect));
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
      await returnWearableError(res, 'strava', state, oauthError);
      return;
    }

    if (!code || !state) {
      res.status(400).json({ error: 'Missing code or state' });
      return;
    }

    const redirectUrl = await completeStravaOAuth(code, state);
    res.redirect(redirectUrl);
  } catch (e) {
    await returnWearableError(res, 'strava', req.query.state, String(e));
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
      `SELECT id, role, content, created_at FROM (
         SELECT id, role, content, created_at
         FROM chat_messages
         WHERE user_id = $1 AND metadata_json->>'channel' = 'profile'
         ORDER BY created_at DESC
         LIMIT 40
       ) recent
       ORDER BY created_at ASC`,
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

    const date = await resolveAthleteLocalDate(userId);

    await query(
      `INSERT INTO chat_messages (user_id, role, content, metadata_json) VALUES ($1, 'user', $2, $3)`,
      [userId, message.trim(), JSON.stringify(PROFILE_CHAT_USER_METADATA)]
    );

    const profileOpts = await buildProfileChatOptions(userId);

    const result = await processUnifiedChat(userId, message.trim(), date, profileOpts);

    await query(
      `INSERT INTO chat_messages (user_id, role, content, metadata_json) VALUES ($1, 'assistant', $2, $3)`,
      [
        userId,
        result.response,
        JSON.stringify(profileChatAssistantMetadata(result.metadata)),
      ]
    );

    res.json({
      response: result.response,
      memoryApplied: result.metadata.memoryApplied ?? [],
    });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

router.post('/profile/chat/stream', async (req, res) => {
  try {
    const userId = await resolveUserId(req);
    const { message } = req.body as { message: string };
    if (!message?.trim()) return res.status(400).json({ error: 'message required' });

    const date = await resolveAthleteLocalDate(userId);

    await query(
      `INSERT INTO chat_messages (user_id, role, content, metadata_json) VALUES ($1, 'user', $2, $3)`,
      [userId, message.trim(), JSON.stringify(PROFILE_CHAT_USER_METADATA)]
    );

    const profileOpts = await buildProfileChatOptions(userId);

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let responseText = '';
    let metadata: Record<string, unknown> = {};

    for await (const event of processUnifiedChatStream(userId, message.trim(), date, profileOpts)) {
      if (event.type === 'token') {
        writeSse(res, 'token', { text: event.text });
      } else if (event.type === 'meta') {
        writeSse(res, 'meta', event.metadata);
      } else if (event.type === 'error') {
        writeSse(res, 'error', { error: event.error });
      } else if (event.type === 'done') {
        responseText = event.response;
        metadata = event.metadata;
        writeSse(res, 'done', { response: responseText, metadata });
      }
    }

    await query(
      `INSERT INTO chat_messages (user_id, role, content, metadata_json) VALUES ($1, 'assistant', $2, $3)`,
      [userId, responseText, JSON.stringify(profileChatAssistantMetadata(metadata))]
    );

    res.end();
  } catch (e) {
    if (!res.headersSent) {
      res.status(500).json({ error: String(e) });
    } else {
      writeSse(res, 'error', { error: String(e) });
      res.end();
    }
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
