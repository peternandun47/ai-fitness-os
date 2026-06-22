import { Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import RequireOnboarding from './components/RequireOnboarding';
import TodayPage from './pages/Today';
import ChatPage from './pages/Chat';
import FoodPage from './pages/Food';
import WorkoutPage from './pages/Workout';
import RecoveryPage from './pages/Recovery';
import ProgressPage from './pages/Progress';
import SettingsPage from './pages/Settings';
import OnboardingPage from './pages/Onboarding';
import PrivacyPage from './pages/Privacy';

export default function App() {
  return (
    <Routes>
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route path="/onboarding" element={<OnboardingPage />} />
      <Route element={<RequireOnboarding />}>
        <Route element={<Layout />}>
          <Route path="/" element={<TodayPage />} />
          <Route path="/chat" element={<ChatPage />} />
          <Route path="/food" element={<FoodPage />} />
          <Route path="/workout" element={<WorkoutPage />} />
          <Route path="/recovery" element={<RecoveryPage />} />
          <Route path="/progress" element={<ProgressPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
