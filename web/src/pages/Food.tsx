import { useEffect, useState } from 'react';

import { api } from '../lib/api';



const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;



export default function FoodPage() {

  const [text, setText] = useState('');

  const [mealType, setMealType] = useState<(typeof MEALS)[number]>('lunch');

  const [result, setResult] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);

  const [examples, setExamples] = useState<string[]>([]);



  useEffect(() => {

    api.getFoodRecentExamples().then((r) => setExamples(r.examples)).catch(() => {});

  }, []);



  const log = async () => {

    if (!text.trim()) return;

    setLoading(true);

    setResult(null);

    try {

      const res = await api.logFood(text, mealType);

      setResult(`${Math.round(res.totals.caloriesBest)} kcal · ${res.totals.proteinBest}g protein · ${Math.round(res.totals.confidence * 100)}% confidence`);

      setText('');

      const recent = await api.getFoodRecentExamples();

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

          <p className="eyebrow">Nutrition</p>

          <h1 className="page-title">Food log</h1>

          <p className="page-subtitle">Indian home food with range-based macros. Voice-style text entry.</p>

        </div>

      </header>



      <div className="card">

        <div className="segmented">

          {MEALS.map((m) => (

            <button

              key={m}

              type="button"

              className={`segment${mealType === m ? ' active' : ''}`}

              onClick={() => setMealType(m)}

            >

              {m}

            </button>

          ))}

        </div>



        <textarea

          className="textarea"

          placeholder={examples.length > 0 ? 'Describe the meal…' : 'Describe the meal: portions, prep, oil if known'}

          value={text}

          onChange={(e) => setText(e.target.value)}

        />



        <button type="button" className="btn btn-primary" style={{ marginTop: '1rem' }} onClick={log} disabled={loading}>

          {loading ? 'Parsing…' : 'Log meal'}

        </button>



        {result && (

          <div className={`alert ${result.startsWith('Error') ? 'alert-error' : 'alert-success'}`} style={{ marginTop: '1rem', marginBottom: 0 }}>

            {result}

          </div>

        )}

      </div>



      {examples.length > 0 && (

        <div className="card">

          <div className="card-title">Your recent meals</div>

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


