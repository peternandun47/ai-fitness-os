import { ex } from './types';

/** Phase 4 — strongman, carries & athletic power */
export const STRONGMAN_ATHLETIC_EXERCISES = [
  ex('yoke_walk', 'Yoke walk', ['quads', 'glutes', 'core', 'back'], 'carry', 'strongman', 3, [
    'yoke walk',
    'yoke carry',
    'yoke',
  ]),
  ex('sled_push', 'Sled push', ['quads', 'glutes', 'calves'], 'sprint', 'strongman', 2.5, [
    'sled push',
    'prowler push',
    'prowler sled',
  ]),
  ex('sled_drag', 'Sled drag', ['hamstrings', 'glutes', 'back'], 'sprint', 'strongman', 2, [
    'sled drag',
    'backward sled drag',
    'forward sled drag',
  ]),
  ex('tire_flip', 'Tire flip', ['glutes', 'hamstrings', 'back', 'shoulders'], 'hinge', 'strongman', 3, [
    'tire flip',
    'tire flips',
    'tractor tire flip',
  ]),
  ex('atlas_stone_lift', 'Atlas stone lift', ['glutes', 'hamstrings', 'back', 'biceps'], 'hinge', 'strongman', 3, [
    'atlas stone',
    'stone lift',
    'atlas stone lift',
  ]),
  ex('log_press', 'Log press', ['shoulders', 'triceps', 'core'], 'vertical_push', 'strongman', 3, [
    'log press',
    'log clean and press',
  ]),
  ex('box_jump', 'Box jump', ['quads', 'glutes', 'calves'], 'plyometric', 'bodyweight', 2, [
    'box jump',
    'box jumps',
    'plyo box jump',
  ]),
  ex('broad_jump', 'Broad jump', ['quads', 'glutes'], 'plyometric', 'bodyweight', 2, [
    'broad jump',
    'standing long jump',
  ]),
  ex('medicine_ball_slam', 'Medicine ball slam', ['core', 'shoulders', 'back'], 'plyometric', 'medicine_ball', 1.5, [
    'medicine ball slam',
    'med ball slam',
    'ball slam',
  ]),
  ex('medicine_ball_throw', 'Medicine ball throw', ['core', 'chest', 'shoulders'], 'plyometric', 'medicine_ball', 1.5, [
    'medicine ball throw',
    'med ball throw',
    'chest pass throw',
  ]),
  ex('battle_ropes', 'Battle ropes', ['shoulders', 'core', 'arms'], 'conditioning', 'rope', 1.5, [
    'battle ropes',
    'battle rope',
    'rope waves',
  ]),
  ex('burpee', 'Burpee', ['full_body'], 'conditioning', 'bodyweight', 2, [
    'burpee',
    'burpees',
  ]),
  ex('wall_ball', 'Wall ball', ['quads', 'glutes', 'shoulders'], 'plyometric', 'medicine_ball', 2, [
    'wall ball',
    'wall balls',
    'wall ball shot',
  ]),
  ex('sprint', 'Sprint', ['quads', 'glutes', 'hamstrings'], 'sprint', 'bodyweight', 2, [
    'sprint',
    'sprints',
    'running sprint',
    'hill sprint',
  ]),
  ex('jump_rope', 'Jump rope', ['calves', 'shoulders'], 'conditioning', 'rope', 1, [
    'jump rope',
    'skipping rope',
    'jumping rope',
  ]),
  ex('weighted_carry', 'Weighted carry', ['core', 'traps', 'forearms'], 'carry', 'dumbbell', 1.5, [
    'weighted carry',
    'loaded carry',
  ]),
];
