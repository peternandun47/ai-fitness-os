-- Young-athlete default: train unless the athlete explicitly schedules otherwise.
ALTER TABLE daily_logs ALTER COLUMN day_type SET DEFAULT 'upper';
