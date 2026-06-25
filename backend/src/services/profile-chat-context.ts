import type { UnifiedChatOptions } from './chat-orchestrator';
import { formatMemoryForLlm, loadCoachMemory } from './coach-memory';
import { formatProfileForLlm, loadProfileSnapshot } from './profile-update';

export async function buildProfileChatOptions(userId: string): Promise<UnifiedChatOptions> {
  const [snapshot, coachMemory] = await Promise.all([
    loadProfileSnapshot(userId),
    loadCoachMemory(userId),
  ]);

  const profileBlock = [
    '## Profile coach mode',
    'Help refine goals, calorie plan, strength targets, and weekly schedule.',
    formatProfileForLlm(snapshot),
    '',
    '## Athlete memory',
    formatMemoryForLlm(coachMemory),
  ].join('\n');

  return {
    requestType: 'profile_coach',
    contextPrefix: profileBlock,
    channel: 'profile',
    profileCoach: true,
  };
}

export const PROFILE_CHAT_USER_METADATA = { channel: 'profile', intent: { type: 'profile_coach' } };

export function profileChatAssistantMetadata(metadata: Record<string, unknown>) {
  return {
    ...PROFILE_CHAT_USER_METADATA,
    memoryApplied: metadata.memoryApplied,
    mode: metadata.mode,
  };
}
