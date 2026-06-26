import { ex } from './types';

/** Phase 2 — upper-body machines & Smith variants */
export const MACHINES_UPPER_EXERCISES = [
  ex('incline_chest_press_machine', 'Incline chest press machine', ['chest', 'shoulders', 'triceps'], 'horizontal_push', 'machine', 1.5, [
    'incline chest press machine',
    'incline machine press',
    'incline chest press',
  ]),
  ex('decline_chest_press_machine', 'Decline chest press machine', ['chest', 'triceps'], 'horizontal_push', 'machine', 1.5, [
    'decline chest press machine',
    'decline machine press',
    'decline chest press',
  ]),
  ex('smith_incline_bench_press', 'Smith machine incline press', ['chest', 'shoulders', 'triceps'], 'horizontal_push', 'machine', 2, [
    'smith incline press',
    'smith machine incline bench',
    'smith incline bench press',
  ]),
  ex('smith_decline_bench_press', 'Smith machine decline press', ['chest', 'triceps'], 'horizontal_push', 'machine', 2, [
    'smith decline press',
    'smith machine decline bench',
  ]),
  ex('smith_machine_shoulder_press', 'Smith machine shoulder press', ['shoulders', 'triceps'], 'vertical_push', 'machine', 2, [
    'smith shoulder press',
    'smith machine ohp',
    'smith overhead press',
  ]),
  ex('smith_machine_row', 'Smith machine row', ['back', 'biceps'], 'horizontal_pull', 'machine', 2, [
    'smith row',
    'smith machine bent over row',
  ]),
  ex('reverse_pec_deck', 'Reverse pec deck', ['shoulders', 'back'], 'isolation', 'machine', 1, [
    'reverse pec deck',
    'rear delt machine',
    'reverse fly machine',
  ]),
  ex('assisted_pull_up', 'Assisted pull-up', ['back', 'biceps'], 'vertical_pull', 'machine', 1.5, [
    'assisted pull up',
    'assisted pull-up',
    'gravitron pull up',
    'assisted chin up',
  ]),
  ex('assisted_dip', 'Assisted dip', ['chest', 'triceps', 'shoulders'], 'vertical_push', 'machine', 1.5, [
    'assisted dip',
    'assisted dips',
    'gravitron dip',
    'dip assist machine',
  ]),
  ex('lat_pullover_machine', 'Lat pullover machine', ['back', 'chest'], 'vertical_pull', 'machine', 1.5, [
    'lat pullover machine',
    'nautilus pullover',
    'machine pullover',
  ]),
  ex('iso_lateral_row', 'Iso-lateral row', ['back', 'biceps'], 'horizontal_pull', 'machine', 1.5, [
    'iso lateral row',
    'iso-lateral row',
    'hammer strength row',
    'plate loaded iso row',
  ]),
  ex('low_row_machine', 'Low row machine', ['back', 'biceps'], 'horizontal_pull', 'machine', 1.5, [
    'low row machine',
    'seated row machine',
    'plate loaded low row',
  ]),
  ex('machine_preacher_curl', 'Machine preacher curl', ['biceps'], 'isolation', 'machine', 1, [
    'machine preacher curl',
    'preacher curl machine',
  ]),
  ex('machine_bicep_curl', 'Machine bicep curl', ['biceps'], 'isolation', 'machine', 1, [
    'machine bicep curl',
    'bicep curl machine',
    'machine curl',
  ]),
  ex('tricep_extension_machine', 'Tricep extension machine', ['triceps'], 'isolation', 'machine', 1, [
    'tricep extension machine',
    'machine tricep extension',
    'tricep press machine',
  ]),
  ex('machine_lateral_raise', 'Machine lateral raise', ['shoulders'], 'isolation', 'machine', 1, [
    'machine lateral raise',
    'lateral raise machine',
  ]),
  ex('cable_chest_press', 'Cable chest press', ['chest', 'triceps'], 'horizontal_push', 'cable', 1.5, [
    'cable chest press',
    'standing cable chest press',
  ]),
];
