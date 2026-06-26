export interface ExerciseSeedRow {
  id: string;
  name: string;
  muscle_groups: string[];
  movement_pattern?: string;
  equipment?: string;
  fatigue_weight: number;
  aliases: string[];
}

export function ex(
  id: string,
  name: string,
  muscle_groups: string[],
  movement_pattern: string,
  equipment: string,
  fatigue_weight: number,
  aliases: string[]
): ExerciseSeedRow {
  return { id, name, muscle_groups, movement_pattern, equipment, fatigue_weight, aliases };
}
