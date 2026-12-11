import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError, type MealReceipt } from '../../lib/api';
import { Alert } from '../ui/Alert';

export function CoachMealReceipt({ mealId, initiallyOpen, onLayout }: {
  mealId: string;
  initiallyOpen?: boolean;
  onLayout: () => void;
}) {
  const [open, setOpen] = useState(Boolean(initiallyOpen));
  const [receipt, setReceipt] = useState<MealReceipt | null>(null);
  const [loading, setLoading] = useState(false);
  const [retry, setRetry] = useState(0);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);
  const [notice, setNotice] = useState('');
  const submitting = useRef(false);
  const fieldId = useId();

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setError('');
    api.getMealReceipt(mealId).then((next) => {
      if (!active) return;
      setReceipt(next);
      setStale(false);
    }).catch((error) => {
      if (active) setError(error instanceof Error ? error.message : 'Could not load the saved meal.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [mealId, open, retry]);

  useLayoutEffect(() => {
    if (receipt && open) onLayout();
  }, [receipt, open, onLayout]);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!receipt || stale || submitting.current || !draft.trim()) return;
    submitting.current = true;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const updated = await api.correctMealPortion(mealId, draft, receipt.revision);
      setReceipt(updated);
      setEditing(false);
      setNotice('Meal corrected. Daily totals updated.');
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) setStale(true);
      setError(error instanceof Error ? error.message : 'Could not save the corrected portion.');
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  };

  if (!open) return (
    <button type="button" className="ui-btn ui-btn-sm coach-receipt-link" onClick={() => setOpen(true)}>View saved meal</button>
  );

  const meal = receipt?.meal;
  const date = receipt && new Date(receipt.date + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const description = meal?.rawInputText || meal?.summary || '';

  return (
    <section className="coach-receipt" aria-label="Saved meal">
      <header className="coach-receipt-head">
        <h2>Saved meal</h2>
        {receipt && <Link to={`/food/${receipt.date}`}>View diary</Link>}
      </header>
      {loading && <p role="status">Loading saved meal…</p>}
      {error && <Alert tone="error">{error}</Alert>}
      {(!receipt || stale) && error && !loading && (
        <button type="button" className="ui-btn ui-btn-sm" onClick={() => setRetry((n) => n + 1)}>
          Reload saved meal
        </button>
      )}
      {meal && receipt && (
        <>
          <p className="coach-receipt-meta">{meal.mealType} · {date}</p>
          <p className="coach-receipt-description">{description}</p>
          {meal.items.length > 0 && <ul className="coach-receipt-items">
            {meal.items.map((item) => <li key={item.id}>{item.displayName} · {item.quantityG} g</li>)}
          </ul>}
          <div className="coach-receipt-macros" aria-label="Saved meal estimates">
            <span><strong>{meal.calories.toLocaleString()}</strong> kcal</span>
            <span><strong>{meal.protein}</strong> g protein</span>
            <span><strong>{meal.carbs}</strong> g carbs</span>
            <span><strong>{meal.fat}</strong> g fat</span>
          </div>
          {meal.assumptions.length > 0 && (
            <details className="coach-receipt-assumptions">
              <summary>Estimate details</summary>
              <ul>{meal.assumptions.map((assumption, index) => <li key={index}>{assumption}</li>)}</ul>
            </details>
          )}
          <div className="coach-receipt-day" aria-label="Updated daily totals">
            <strong>Daily totals</strong>
            <span>{receipt.totals.caloriesEaten.toLocaleString()} / {receipt.targets.caloriesKcal.toLocaleString()} kcal</span>
            <span>{receipt.totals.proteinEaten} / {receipt.targets.proteinG} g protein</span>
            <span>{receipt.totals.carbsEaten} g carbs</span>
            <span>{receipt.totals.fatEaten} g fat</span>
          </div>
          {notice && <p role="status" className="coach-receipt-success">{notice}</p>}
          {receipt.canCorrectPortion && (editing ? (
            <form className="coach-receipt-form" onSubmit={save}>
              <label htmlFor={fieldId}>Meal with corrected portions</label>
              <p id={fieldId + '-hint'}>Keep the whole meal in the description. Coach will recalculate the estimate for this entry.</p>
              <textarea id={fieldId} aria-describedby={fieldId + '-hint'} className="ui-input input"
                autoFocus rows={3} maxLength={2000} value={draft} onChange={(event) => setDraft(event.target.value)} disabled={saving} />
              <div className="coach-receipt-buttons">
                <button type="submit" className="ui-btn ui-btn-primary" disabled={saving || loading || stale || !draft.trim() || draft.trim() === description.trim()}>
                  {saving ? 'Updating…' : 'Save corrected portion'}
                </button>
                <button type="button" className="ui-btn" disabled={saving} onClick={() => { setEditing(false); if (!stale) setError(''); }}>Cancel</button>
              </div>
            </form>
          ) : (
            <button type="button" className="ui-btn ui-btn-sm" disabled={stale} onClick={() => { setDraft(description); setEditing(true); setNotice(''); }}>
              Correct portion
            </button>
          ))}
        </>
      )}
    </section>
  );
}
