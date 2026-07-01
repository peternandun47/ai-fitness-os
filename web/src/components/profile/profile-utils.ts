export const PROFILE_PHASES = [
  { value: 'recomp', label: 'Body recomposition', hint: 'Trade fat for muscle at similar weight' },
  { value: 'cut', label: 'Cut / fat loss', hint: 'Calorie deficit with training preserved' },
  { value: 'lean_bulk', label: 'Lean bulk', hint: 'Small surplus to add muscle slowly' },
  { value: 'maintain', label: 'Maintain', hint: 'Hold weight and performance steady' },
] as const;

export function phaseLabel(value: string): string {
  return PROFILE_PHASES.find((p) => p.value === value)?.label ?? value;
}
