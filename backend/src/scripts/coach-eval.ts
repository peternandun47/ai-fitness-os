/**
 * Coach eval — multi-scenario red team with LLM-as-judge.
 *
 * Offline (free):         npm run coach:eval
 * Golden, budget (~$0.50): npm run coach:eval:live:cheap     (no judge)
 * Golden + judge (~$1):   npm run coach:eval:live:golden
 * Pool sample (~$1):      npm run coach:eval:live:sample     (10 generated)
 * Pool large (~$5+):      npm run coach:eval:live:sample:full (50 generated — expensive)
 */
import '../load-env';
import { writeFileSync } from 'fs';
import { join } from 'path';
import { runOfflineEval } from '../coach-eval/run-offline';
import { runLiveEval } from '../coach-eval/run-live';
import { poolStats, resolveEvalScenarios } from '../coach-eval/scenarios';
import { formatCostEstimate } from '../coach-eval/estimate-cost';
import type { CoachEvalScenario, EvalReport } from '../coach-eval/types';

function parseArgs(argv: string[]) {
  const live = argv.includes('--live');
  const manifest = argv.includes('--manifest');
  const pool = argv.includes('--pool');
  const judge = !argv.includes('--no-judge');
  const goldenOnly = argv.includes('--golden-only');

  const num = (flag: string) => {
    const i = argv.indexOf(flag);
    return i >= 0 && argv[i + 1] ? Number(argv[i + 1]) : undefined;
  };

  const scenarioIdx = argv.indexOf('--scenario');
  const categoryIdx = argv.indexOf('--category');

  return {
    live,
    manifest,
    pool,
    judge,
    goldenOnly,
    count: num('--count'),
    sample: num('--sample'),
    seed: num('--seed'),
    scenarioIds: scenarioIdx >= 0 && argv[scenarioIdx + 1] ? [argv[scenarioIdx + 1]] : undefined,
    category:
      categoryIdx >= 0 && argv[categoryIdx + 1]
        ? (argv[categoryIdx + 1] as CoachEvalScenario['category'])
        : undefined,
  };
}

function formatReport(report: EvalReport): string {
  const lines = [
    `# Coach eval ${report.mode} — ${report.ranAt}`,
    report.judge ? 'Quality gate: **LLM judge**' : 'Quality gate: structural only',
    report.totalScenarios != null ? `Pool size this run: **${report.totalScenarios}**` : '',
    report.stoppedEarly ? `**Stopped early** (${report.completedScenarios ?? '?'}/${report.totalScenarios ?? '?'}) — OpenAI quota` : '',
    ``,
    `**${report.passed}/${report.passed + report.failed} scenarios passed**`,
    ``,
  ];

  const failedOnly = report.scenarios.filter((s) => !s.passed);
  const show = failedOnly.length > 25 ? failedOnly.slice(0, 25) : report.scenarios;
  if (failedOnly.length > 25) {
    lines.push(`_Showing first 25 failures (${failedOnly.length} total failed)._`, '');
  }

  for (const s of show) {
    if (failedOnly.length <= 25 || !s.passed) {
      lines.push(`## ${s.passed ? 'PASS' : 'FAIL'}: [${s.category}] ${s.title} (\`${s.id}\`)`);
      for (const t of s.turns) {
        lines.push(`### User: "${t.user.slice(0, 200)}${t.user.length > 200 ? '…' : ''}"`);
        lines.push(`Coach: ${t.response.slice(0, 400)}${t.response.length > 400 ? '…' : ''}`);
        if (t.judgeScore != null) lines.push(`- judge: **${t.judgeScore}/5** — ${t.judgeNotes}`);
        if (t.failures.length) {
          lines.push(`- **failures:** ${t.failures.slice(0, 3).join('; ')}`);
        }
        lines.push('');
      }
    }
  }

  return lines.join('\n');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const outDir = join(__dirname, '..', '..');

  if (args.live) {
    // Eval uses action LLM macros; skip extra validation pass (saves cost + quota retries).
    process.env.MEAL_VALIDATION_ENABLED = 'false';
  }

  if (args.pool) {
    const stats = poolStats();
    console.log(`Generated scenario pool: ${stats.total}`);
    console.log(JSON.stringify(stats.byCategory, null, 2));
    return;
  }

  if (args.manifest) {
    const scenarios = resolveEvalScenarios({
      count: args.count ?? 500,
      sample: args.sample,
      seed: args.seed ?? 42,
      category: args.category,
      goldenOnly: args.goldenOnly,
    });
    const path = join(outDir, 'coach-eval-manifest.json');
    writeFileSync(
      path,
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          count: scenarios.length,
          poolStats: poolStats(),
          scenarios: scenarios.map((s) => ({
            id: s.id,
            category: s.category,
            title: s.title,
            user: s.turns[0]?.user,
            judgeCriteria: s.turns[0]?.assert.judgeCriteria,
          })),
        },
        null,
        2
      )
    );
    console.log(`Wrote ${scenarios.length} scenarios to ${path}`);
    return;
  }

  const report = args.live
    ? await (async () => {
        const scenarios = resolveEvalScenarios({
          scenarioIds: args.scenarioIds,
          category: args.category,
          count: args.count,
          sample: args.sample,
          seed: args.seed,
          goldenOnly: args.goldenOnly,
        });
        console.error(formatCostEstimate(scenarios, args.judge));
        console.error('');
        return runLiveEval({
          scenarioIds: args.scenarioIds,
          category: args.category,
          useJudge: args.judge,
          count: args.count,
          sample: args.sample,
          seed: args.seed,
          goldenOnly: args.goldenOnly,
        });
      })()
    : runOfflineEval(args.scenarioIds);

  writeFileSync(join(outDir, 'coach-eval-report.json'), JSON.stringify(report, null, 2));
  writeFileSync(join(outDir, 'coach-eval-report.md'), formatReport(report));

  console.log(formatReport(report));
  console.log(`\nWrote ${join(outDir, 'coach-eval-report.json')}`);

  if (report.failed > 0 || report.stoppedEarly) process.exit(1);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
