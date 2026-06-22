import { useEffect, useState } from 'react';

import { api, type RecoveryCheckinResponse } from '../lib/api';

import { MetricCard } from '../components/MetricCard';



export default function RecoveryPage() {

  const [checkin, setCheckin] = useState<RecoveryCheckinResponse | null>(null);

  const [scores, setScores] = useState<Record<string, number>>({});

  const [msg, setMsg] = useState('');

  const [error, setError] = useState('');



  useEffect(() => {

    api.getRecoveryCheckin()

      .then((data) => {

        setCheckin(data);

        setScores(data.scores);

      })

      .catch((e) => setError(String(e)));

  }, []);



  const adjust = (mg: string, delta: number) => {

    setScores((s) => ({ ...s, [mg]: Math.max(0, Math.min(10, (s[mg] ?? 0) + delta)) }));

  };



  const save = async () => {

    const entries = Object.entries(scores).filter(([, v]) => v > 0).map(([muscleGroup, score]) => ({ muscleGroup, score }));

    if (!entries.length) {

      setMsg('Set at least one muscle score above zero.');

      return;

    }

    try {

      await api.logSoreness(entries);

      setMsg('Soreness recorded.');

    } catch (e) {

      setMsg(String(e));

    }

  };



  if (error) return <div className="alert alert-error">{error}</div>;

  if (!checkin) return <div className="page-loading">Loading recovery data…</div>;



  return (

    <>

      <header className="page-header">

        <div>

          <p className="eyebrow">Recovery</p>

          <h1 className="page-title">Soreness check-in</h1>

          <p className="page-subtitle">

            Recovery band: <strong>{checkin.recoveryBand}</strong>

            {checkin.wearable?.recoveryScore != null ? ` · WHOOP ${Math.round(checkin.wearable.recoveryScore)}%` : ''}

          </p>

        </div>

      </header>



      {checkin.wearable && (

        <div className="metric-grid metric-grid-4" style={{ marginBottom: '1.5rem' }}>

          {checkin.wearable.recoveryScore != null && (

            <MetricCard

              label="WHOOP recovery"

              current={checkin.wearable.recoveryScore}

              target={checkin.whoopScales.recoveryMax}

              unit="%"

            />

          )}

          {checkin.wearable.strainScore != null && (

            <MetricCard

              label="Strain"

              current={checkin.wearable.strainScore}

              target={checkin.whoopScales.strainMax}

              unit=""

            />

          )}

          {checkin.wearable.hrvMs != null && (

            <MetricCard label="HRV" current={checkin.wearable.hrvMs} target={0} unit="ms" hideProgress />

          )}

          {checkin.wearable.restingHr != null && (

            <MetricCard label="Resting HR" current={checkin.wearable.restingHr} target={0} unit="bpm" hideProgress />

          )}

        </div>

      )}



      <div className="card">

        {checkin.muscles.map((mg) => (

          <div key={mg} className="soreness-row">

            <span>{mg.replace(/_/g, ' ')}</span>

            <div className="soreness-controls">

              <button type="button" className="soreness-btn" onClick={() => adjust(mg, -1)} aria-label="Decrease">−</button>

              <strong style={{ width: 20, textAlign: 'center' }}>{scores[mg] ?? 0}</strong>

              <button type="button" className="soreness-btn" onClick={() => adjust(mg, 1)} aria-label="Increase">+</button>

            </div>

          </div>

        ))}

        <button type="button" className="btn btn-primary btn-block" onClick={save}>

          Save check-in

        </button>

        {msg && <div className="alert alert-success" style={{ marginTop: '1rem', marginBottom: 0 }}>{msg}</div>}

      </div>

    </>

  );

}


