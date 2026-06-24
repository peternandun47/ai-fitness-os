/** Readable weekly metrics brief for LLM (not raw JSON). */
export function buildWeeklyLlmContext(metrics: Record<string, unknown>): string {
  const citeable: Record<string, string | number | null> = {
    weight_delta_kg: metrics.weightDeltaKg as number | null,
    weekly_calorie_avg: metrics.weeklyCalorieAvg as number | null,
    calorie_target_avg: metrics.calorieTargetAvg as number | null,
    protein_hit_rate: metrics.proteinHitRate as number | null,
    protein_hit_days: metrics.proteinHitDays as number | null,
    whoop_recovery_avg: metrics.whoopRecoveryAvg as number | null,
    whoop_strain_avg: metrics.whoopStrainAvg as number | null,
    whoop_sleep_hours_avg: metrics.whoopSleepHoursAvg as number | null,
    whoop_hard_session_days: metrics.whoopHardSessionDays as number | null,
    phase_signal: (metrics.phaseSignal as string | null) ?? null,
  };

  const lines = [
    '## Week metrics',
    `Weight change: ${metrics.weightDeltaKg ?? 'N/A'} kg`,
    `Avg daily calories: ${metrics.weeklyCalorieAvg ?? 'N/A'} (target ${metrics.calorieTargetAvg ?? 'N/A'})`,
    `Protein hit rate: ${metrics.proteinHitRate ?? 'N/A'}% (${metrics.proteinHitDays ?? 0} days)`,
    '',
    '## WHOOP (if present)',
    metrics.whoopRecoveryAvg != null ? `Recovery avg: ${metrics.whoopRecoveryAvg}%` : 'Recovery avg: N/A',
    metrics.whoopStrainAvg != null ? `Strain avg: ${metrics.whoopStrainAvg}` : 'Strain avg: N/A',
    metrics.whoopSleepHoursAvg != null ? `Sleep avg: ${metrics.whoopSleepHoursAvg} h` : 'Sleep avg: N/A',
    metrics.whoopHardSessionDays != null ? `High-strain days: ${metrics.whoopHardSessionDays}` : '',
    '',
    '## Phase signal',
    String(metrics.phaseSignal ?? 'unknown'),
    '',
    '## Citeable numbers (numbers_cited must use these key:value pairs only)',
    ...Object.entries(citeable).map(([k, v]) => `${k}: ${v}`),
  ];

  return lines.filter(Boolean).join('\n');
}
