import 'dotenv/config';
import { getPool, runMigrations } from './client';
import { generateIndianFoodDatabase } from './indian-foods';
import { seedExerciseLibrary } from '../services/exercise-library';

async function seedFoods() {
  const foods = generateIndianFoodDatabase();
  let inserted = 0;

  for (const food of foods) {
    const existing = await getPool().query(
      'SELECT id FROM nutrition_food_database WHERE name = $1',
      [food.name]
    );
    if (existing.rows.length > 0) continue;

    await getPool().query(
      `INSERT INTO nutrition_food_database
        (name, name_aliases, region_tags, category, default_unit, prep_states_json,
         yield_factor_raw_to_cooked, default_portions_json, source, verified)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'seed', true)`,
      [
        food.name,
        food.name_aliases,
        food.region_tags,
        food.category,
        food.default_unit,
        JSON.stringify(food.prep_states_json),
        food.yield_factor_raw_to_cooked ?? null,
        JSON.stringify(food.default_portions_json ?? {}),
      ]
    );
    inserted++;
  }

  return { total: foods.length, inserted };
}

async function seedDemoUser() {
  const email = 'demo@aifitness.os';
  const existing = await getPool().query('SELECT id FROM users WHERE email = $1', [email]);
  if (existing.rows.length > 0) return existing.rows[0].id;

  const user = await getPool().query(
    `INSERT INTO users (email, name, sex, height_cm, timezone, onboarding_completed_at)
     VALUES ($1, 'Demo User', 'male', 175, 'Asia/Kolkata', NOW())
     RETURNING id`,
    [email]
  );
  const userId = user.rows[0].id;

  await getPool().query(
    `INSERT INTO user_profile_constraints
      (user_id, diet_type, typical_oil_usage, default_roti_size, sports, base_calories_kcal, base_protein_g, leg_day_calorie_bump)
     VALUES ($1, 'mixed', 'medium', 'medium', '{pickleball,running}', 2150, 165, 200)`,
    [userId]
  );

  await getPool().query(
    `INSERT INTO goals_phases (user_id, phase_type, target_weight_kg, is_active)
     VALUES ($1, 'recomp', 75, true)`,
    [userId]
  );

  await getPool().query(
    `INSERT INTO injuries_constraints
      (user_id, body_area, status, description, restricted_movements, restricted_activities, pain_threshold_block)
     VALUES
      ($1, 'shoulder', 'monitor', 'Shoulder laxity', '{behind_neck_press,heavy_dips}', '{kipping}', 4),
      ($1, 'achilles', 'monitor', 'Achilles sensitivity', '{}', '{sprinting}', 4)`,
    [userId]
  );

  return userId;
}

async function main() {
  console.log('Running migrations...');
  await runMigrations();

  console.log('Seeding food database...');
  const foodResult = await seedFoods();
  console.log(`Foods: ${foodResult.inserted} inserted (${foodResult.total} total definitions)`);

  console.log('Seeding exercise library...');
  const exerciseResult = await seedExerciseLibrary();
  console.log(`Exercises: ${exerciseResult.inserted} inserted (${exerciseResult.total} total definitions)`);

  console.log('Seeding demo user...');
  const userId = await seedDemoUser();
  console.log(`Demo user: ${userId}`);

  await getPool().end();
  console.log('Seed complete.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
