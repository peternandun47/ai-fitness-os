import { useEffect, useState } from 'react';
import { api } from '../lib/api';

export default function WorkoutPage() {
  const [text, setText] = useState('');
  const [result, setResult] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [examples, setExamples] = useState<string[]>([]);

  useEffect(() => {
    api.getWorkoutRecentExamples().then((r) => setExamples(r.examples)).catch(() => {});
  }, []);

  const log = async () => {
    if (!text.trim()) return;
    setLoading(true);
    try {
      const res = await api.logWorkout(text);
      setResult(`Fatigue ${res.session.fatigueScore}/10 · ${Math.round(res.session.totalVolumeKg)} kg volume`);
      setText('');
      const recent = await api.getWorkoutRecentExamples();
      setExamples(recent.examples);
    } catch (e) {
      setResult(`Error: ${e}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <header className="page-header">
        <div>
          <p className="eyebrow">Training</p>
          <h1 className="page-title">Workout log</h1>
          <p className="page-subtitle">Sets, load, RPE. Parsed into volume and fatigue scores.</p>
        </div>
      </header>

      <div className="card">
        <textarea
          className="textarea"
          placeholder={examples[0] ? 'Describe today’s session…' : 'Log sets, reps, load, and RPE'}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button type="button" className="btn btn-primary" style={{ marginTop: '1rem' }} onClick={log} disabled={loading}>
          {loading ? 'Parsing…' : 'Log session'}
        </button>
        {result && (
          <div className={`alert ${result.startsWith('Error') ? 'alert-error' : 'alert-success'}`} style={{ marginTop: '1rem', marginBottom: 0 }}>
            {result}
          </div>
        )}
      </div>

      {examples.length > 0 && (
        <div className="card">
          <div className="card-title">Your recent sessions</div>
          <div className="example-list">
            {examples.map((ex) => (
              <button key={ex} type="button" className="example-btn" onClick={() => setText(ex)}>
                {ex}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
