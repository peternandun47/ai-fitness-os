import { useEffect, useRef, useState } from 'react';
import { Text } from 'react-native';
import { Action, Card, Field, LoadState, Notice, TextRow, ui } from './Screen';
import { api, ApiError, type MealReceipt } from '../lib/api';
import { getErrorMessage } from '../lib/useFocusedData';

export function CoachMealReceipt({ mealId, initiallyOpen }: { mealId: string; initiallyOpen: boolean }) {
  const [open, setOpen] = useState(initiallyOpen);
  const [receipt, setReceipt] = useState<MealReceipt | null>(null);
  const [reload, setReload] = useState(0);
  const [draft, setDraft] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const writing = useRef(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setError('');
    void api.getMealReceipt(mealId).then((next) => {
      if (active) {
        setReceipt(next);
        setStale(false);
      }
    }).catch((error) => {
      if (active) setError(getErrorMessage(error, 'Could not load the saved meal.'));
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [mealId, open, reload]);

  if (!open) return <Action label="View saved meal" secondary onPress={() => setOpen(true)} />;
  if (!receipt) return <LoadState label={error ? 'Could not open meal' : 'Loading saved meal…'} error={error} onRetry={() => setReload((n) => n + 1)} />;

  const { meal, totals, targets } = receipt;
  const description = meal.rawInputText || meal.summary;
  const date = new Date(receipt.date + 'T12:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const save = async () => {
    if (!draft?.trim() || stale || writing.current) return;
    writing.current = true;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      setReceipt(await api.correctMealPortion(mealId, draft, receipt.revision));
      setDraft(null);
      setNotice('Meal corrected. Daily totals updated.');
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) setStale(true);
      setError(getErrorMessage(error, 'Could not save the corrected portion.'));
    } finally {
      writing.current = false;
      setSaving(false);
    }
  };

  return (
    <Card title="Saved meal">
      <Text style={ui.body}>{meal.mealType} · {date}</Text>
      <Text selectable style={ui.label}>{description}</Text>
      {meal.items.map((item) => <Text key={item.id} style={ui.body}>{item.displayName} · {item.quantityG} g</Text>)}
      <TextRow label="Meal estimate">{meal.calories} kcal · {meal.protein} g protein · {meal.carbs} g carbs · {meal.fat} g fat</TextRow>
      <TextRow label="Daily totals">{totals.caloriesEaten} / {targets.caloriesKcal} kcal · {totals.proteinEaten} / {targets.proteinG} g protein</TextRow>
      {error ? <Notice tone="error">{error}</Notice> : notice ? <Notice>{notice}</Notice> : null}
      {stale && <Action label={loading ? 'Reloading…' : 'Reload saved meal'} disabled={loading} secondary onPress={() => setReload((n) => n + 1)} />}
      {receipt.canCorrectPortion && (draft == null ? (
        <Action label="Correct portion" secondary disabled={stale} onPress={() => { setDraft(description); setNotice(''); }} />
      ) : (
        <>
          <Text style={ui.body}>Keep the whole meal in the description so Coach can recalculate the estimate.</Text>
          <Field label="Meal with corrected portions" multiline maxLength={2000} value={draft} onChangeText={setDraft} editable={!saving} />
          <Action label={saving ? 'Updating…' : 'Save corrected portion'} disabled={saving || loading || stale || !draft.trim() || draft.trim() === description.trim()} onPress={save} />
          <Action label="Cancel" secondary disabled={saving} onPress={() => { setDraft(null); if (!stale) setError(''); }} />
        </>
      ))}
    </Card>
  );
}
