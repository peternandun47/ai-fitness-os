-- Athlete-reported fiber (day totals and meals). Null = estimate from food names.

ALTER TABLE meals ADD COLUMN IF NOT EXISTS fiber_best NUMERIC(8, 2);
