-- Strength-specific goals on active phase (profile page)
ALTER TABLE goals_phases ADD COLUMN IF NOT EXISTS strength_goal_notes TEXT;
