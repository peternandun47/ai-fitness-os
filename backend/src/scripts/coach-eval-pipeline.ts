/**
 * Run the full budget-conscious eval pipeline in order.
 * Stops on first failing step (non-zero exit).
 */
import { spawnSync } from 'child_process';
import { join } from 'path';

const backendRoot = join(__dirname, '..', '..');

const steps: { name: string; script: string }[] = [
  { name: '1/4 Offline routing', script: 'coach:eval' },
  { name: '2/4 Live golden (no judge)', script: 'coach:eval:live:cheap' },
  { name: '3/4 Live golden + judge', script: 'coach:eval:live:golden' },
  { name: '4/4 Live sample (10 from pool)', script: 'coach:eval:live:sample' },
];

function runStep(script: string): number {
  const r = spawnSync('npm', ['run', script], {
    cwd: backendRoot,
    stdio: 'inherit',
    shell: true,
    env: process.env,
  });
  return r.status ?? 1;
}

console.log('Coach eval pipeline — budget tier, step by step\n');

for (const step of steps) {
  console.log(`\n========== ${step.name} (${step.script}) ==========\n`);
  const code = runStep(step.script);
  if (code !== 0) {
    console.error(`\nPipeline stopped: ${step.name} failed (exit ${code})`);
    process.exit(code);
  }
  console.log(`\n✓ ${step.name} complete\n`);
}

console.log('\n========== Pipeline complete ==========');
console.log('Reports: backend/coach-eval-report.json + .md');
