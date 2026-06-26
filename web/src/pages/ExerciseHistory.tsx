import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, type ExerciseHistoryResponse, type RecentLoggedExercise } from '../lib/api';
import { ExerciseHistoryPanel } from '../components/training/ExerciseHistoryPanel';
import { Alert } from '../components/ui/Alert';
import { HeaderLink, PageHeader } from '../components/ui/PageHeader';
import { Panel } from '../components/ui/Panel';

export default function ExerciseHistoryPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const query = searchParams.get('q')?.trim() ?? '';
  const [draft, setDraft] = useState(query);
  const [data, setData] = useState<ExerciseHistoryResponse | null>(null);
  const [recent, setRecent] = useState<RecentLoggedExercise[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (q: string) => {
    if (!q) {
      setData(null);
      setError('');
      return;
    }
    setLoading(true);
    try {
      const res = await api.getExerciseHistory({ q, limit: 12 });
      setData(res);
      setError('');
    } catch (e) {
      setError(String(e));
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setDraft(query);
    void load(query);
  }, [query, load]);

  useEffect(() => {
    api.getRecentLoggedExercises(12).then((r) => setRecent(r.exercises)).catch(() => {});
  }, []);

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const next = draft.trim();
    if (!next) {
      navigate('/workout/exercise');
      return;
    }
    setSearchParams({ q: next });
  };

  const pickExercise = (q: string) => {
    setSearchParams({ q });
  };

  return (
    <div className="ui-page trn-page trn-page-ambient">
      <PageHeader
        className="trn-page-header"
        eyebrow="Training"
        title={data?.history.displayName ?? (query || 'Exercise tracker')}
        actions={
          <div className="trn-header-actions">
            <HeaderLink to="/workout">Back to training</HeaderLink>
            <HeaderLink to="/chat" primary>
              Coach
            </HeaderLink>
          </div>
        }
      />

      <Panel title="Find an exercise" accent="strain" className="trn-ex-search-panel">
        <form className="trn-ex-search" onSubmit={submitSearch}>
          <input
            type="search"
            className="trn-ex-search-input"
            placeholder="e.g. bench press, squat, RDL…"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-label="Search exercise"
          />
          <button type="submit" className="ui-btn ui-btn-sm" disabled={loading}>
            {loading ? 'Loading…' : 'Track'}
          </button>
        </form>
        {recent.length > 0 && (
          <div className="trn-ex-recent">
            <span className="trn-ex-recent-label">Recent lifts</span>
            <div className="trn-ex-recent-chips">
              {recent.map((ex) => (
                <button
                  key={`${ex.query}-${ex.lastDate}`}
                  type="button"
                  className={`trn-ex-chip${query === ex.query ? ' trn-ex-chip-active' : ''}`}
                  onClick={() => pickExercise(ex.query)}
                >
                  {ex.displayName}
                </button>
              ))}
            </div>
          </div>
        )}
      </Panel>

      {!query && (
        <p className="trn-ex-hint">
          Search an exercise or pick a recent lift to see set history, estimated 1RM, and what to hit next session.
          You can also tap any exercise name on the{' '}
          <Link to="/workout">training page</Link> activity feed.
        </p>
      )}

      {error && <Alert tone="error">{error}</Alert>}

      {query && !loading && data && <ExerciseHistoryPanel data={data} />}

      {query && loading && <p className="trn-ex-loading">Loading {query}…</p>}
    </div>
  );
}
