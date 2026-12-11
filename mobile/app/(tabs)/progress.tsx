import { useRef, useState } from 'react';
import { RefreshControl, Text } from 'react-native';
import { Action, Card, Field, Heading, LoadState, Notice, Screen, palette, ui } from '../../components/Screen';
import { api } from '../../lib/api';
import { getErrorMessage, useFocusedData } from '../../lib/useFocusedData';

export default function ProgressScreen() {
  const { data: review, error, loading, reload } = useFocusedData(api.getWeeklyReview, 'Could not load your weekly review.');
  const [weight, setWeight] = useState('');
  const [feedback, setFeedback] = useState<{ text: string; failed?: boolean } | null>(null);
  const [busy, setBusy] = useState<'weight' | 'approval' | null>(null);
  const [approvedWeek, setApprovedWeek] = useState('');
  const writing = useRef(false);

  const logWeight = async () => {
    const kg = Number(weight.trim().replace(',', '.'));
    if (writing.current || !Number.isFinite(kg) || kg <= 0) return;
    writing.current = true;
    setBusy('weight');
    setFeedback(null);
    try {
      await api.logBodyweight(kg);
      setWeight('');
      setFeedback({ text: 'Weight logged.' });
      await reload();
    } catch (error) {
      setFeedback({ text: getErrorMessage(error, 'Could not log your weight.'), failed: true });
    } finally {
      writing.current = false;
      setBusy(null);
    }
  };

  const week = review?.metrics.weekStartDate;
  const change = review?.narrative.proposedCalorieChange ?? 0;
  const approved = Boolean(review?.approvedAt || (week && week === approvedWeek));
  const approve = async () => {
    if (!week || !change || approved || writing.current) return;
    writing.current = true;
    setBusy('approval');
    setFeedback(null);
    try {
      await api.approveWeeklyReview(week, change);
      setApprovedWeek(week);
      setFeedback({ text: 'Calorie target updated.' });
    } catch (error) {
      setFeedback({ text: getErrorMessage(error, 'Could not update your calorie target.'), failed: true });
    } finally {
      writing.current = false;
      setBusy(null);
    }
  };

  const kg = Number(weight.trim().replace(',', '.'));
  return (
    <Screen refreshControl={<RefreshControl refreshing={Boolean(review) && loading} onRefresh={reload} tintColor={palette.primary} />}>
      <Heading title="Weekly check-in" detail="Log your weight and review how the week is going." />
      <Card title="Weigh-in">
        <Field label="Weight (kg)" keyboardType="decimal-pad" placeholder="75.4" value={weight} editable={!busy} onChangeText={setWeight} />
        <Action label={busy === 'weight' ? 'Saving…' : 'Log weight'} disabled={Boolean(busy) || !Number.isFinite(kg) || kg <= 0} onPress={logWeight} />
        {feedback && <Notice tone={feedback.failed ? 'error' : 'info'}>{feedback.text}</Notice>}
      </Card>

      {(!review || error) && <LoadState label={error ? 'Could not refresh the weekly review' : 'Loading weekly review…'} error={error} onRetry={reload} />}
      {review && (
        <Card title="Weekly review">
          <Text style={ui.body}>{review.narrative.summary}</Text>
          <ReviewItems heading="Wins" items={review.narrative.wins} />
          <ReviewItems heading="Where to improve" items={review.narrative.leaks} />
          <Text style={ui.label}>Adjustment</Text>
          <Text style={ui.body}>{review.narrative.adjustment}</Text>
          {approved ? <Notice>Adjustment applied.</Notice> : week && change !== 0 && (
            <Action label={busy === 'approval' ? 'Applying…' : `Apply ${change > 0 ? '+' : ''}${change} kcal`} disabled={Boolean(busy)} onPress={approve} />
          )}
        </Card>
      )}
    </Screen>
  );
}

function ReviewItems({ heading, items }: { heading: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <>
      <Text style={ui.label}>{heading}</Text>
      {items.map((item) => <Text key={item} style={ui.body}>• {item}</Text>)}
    </>
  );
}
