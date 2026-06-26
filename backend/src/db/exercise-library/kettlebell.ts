import { ex } from './types';

/** Phase 3 — kettlebell patterns (swing lives in hinge.ts) */
export const KETTLEBELL_EXERCISES = [
  ex('kettlebell_goblet_squat', 'Kettlebell goblet squat', ['quads', 'glutes'], 'squat', 'kettlebell', 2, [
    'kettlebell goblet squat',
    'kb goblet squat',
  ]),
  ex('kettlebell_deadlift', 'Kettlebell deadlift', ['hamstrings', 'glutes', 'back'], 'hinge', 'kettlebell', 2, [
    'kettlebell deadlift',
    'kb deadlift',
    'kettlebell sumo deadlift',
  ]),
  ex('kettlebell_clean', 'Kettlebell clean', ['glutes', 'shoulders', 'back'], 'olympic', 'kettlebell', 2, [
    'kettlebell clean',
    'kb clean',
    'single kettlebell clean',
  ]),
  ex('kettlebell_press', 'Kettlebell press', ['shoulders', 'triceps'], 'vertical_push', 'kettlebell', 2, [
    'kettlebell press',
    'kb press',
    'kettlebell shoulder press',
  ]),
  ex('kettlebell_push_press', 'Kettlebell push press', ['shoulders', 'triceps'], 'vertical_push', 'kettlebell', 2, [
    'kettlebell push press',
    'kb push press',
  ]),
  ex('kettlebell_snatch', 'Kettlebell snatch', ['shoulders', 'glutes', 'back'], 'olympic', 'kettlebell', 2.5, [
    'kettlebell snatch',
    'kb snatch',
  ]),
  ex('turkish_get_up', 'Turkish get-up', ['shoulders', 'core', 'glutes'], 'carry', 'kettlebell', 2, [
    'turkish get up',
    'turkish get-up',
    'tgu',
    'kb get up',
  ]),
  ex('kettlebell_row', 'Kettlebell row', ['back', 'biceps'], 'horizontal_pull', 'kettlebell', 1.5, [
    'kettlebell row',
    'kb row',
    'gorilla row',
  ]),
  ex('kettlebell_lunge', 'Kettlebell lunge', ['quads', 'glutes'], 'lunge', 'kettlebell', 2, [
    'kettlebell lunge',
    'kb lunge',
    'kettlebell walking lunge',
  ]),
  ex('kettlebell_rdl', 'Kettlebell RDL', ['hamstrings', 'glutes'], 'hinge', 'kettlebell', 1.5, [
    'kettlebell rdl',
    'kb rdl',
  ]),
  ex('kettlebell_windmill', 'Kettlebell windmill', ['core', 'shoulders'], 'rotation', 'kettlebell', 1.5, [
    'kettlebell windmill',
    'kb windmill',
  ]),
  ex('kettlebell_farmers_carry', 'Kettlebell farmer carry', ['forearms', 'traps', 'core'], 'carry', 'kettlebell', 1.5, [
    'kettlebell farmer carry',
    'kb farmer carry',
    'kettlebell carry',
  ]),
];
