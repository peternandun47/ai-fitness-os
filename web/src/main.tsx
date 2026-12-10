import './styles/tokens.css';
import './styles/ui.css';
import './styles/shell.css';
import './styles/mobile-shell.css';
import './index.css';
import './styles/settings.css';
import './styles/hero.css';
import './styles/coach.css';
import './styles/training.css';
import './styles/running.css';
import './styles/today.css';
import './styles/nutrition.css';
import './styles/progress.css';
import './styles/onboarding.css';
import './styles/landing.css';
import './styles/strava-brand.css';
import './styles/whoop-brand.css';
import './styles/profile-timeline.css';
import './styles/profile.css';
import './styles/login.css';
import './styles/pwa.css';
import './styles/app.css';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { initTheme } from './lib/theme';
import App from './App';

initTheme();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
);
