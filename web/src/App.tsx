import { Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import RequireOnboarding from './components/RequireOnboarding';
import LandingPage from './pages/Landing';
import TodayPage from './pages/Today';
import ChatPage from './pages/Chat';
import NutritionDayPage from './pages/NutritionDay';
import NutritionHistoryPage from './pages/NutritionHistory';
import WorkoutPage from './pages/Workout';
import ExerciseHistoryPage from './pages/ExerciseHistory';
import TrainingHistoryPage from './pages/TrainingHistory';
import RunningPage from './pages/Running';
import ProgressPage from './pages/Progress';
import ProfilePage from './pages/Profile';
import SettingsPage from './pages/Settings';
import OnboardingPage from './pages/Onboarding';
import PrivacyPage from './pages/Privacy';
import LoginPage from './pages/Login';
import AuthCallbackPage from './pages/AuthCallback';
import { PwaShell } from './components/pwa/PwaShell';

export default function App() {
  return (
    <>
    <PwaShell />
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/auth/callback" element={<AuthCallbackPage />} />
      <Route path="/onboarding" element={<OnboardingPage />} />
      <Route element={<RequireOnboarding />}>
        <Route element={<Layout />}>
          <Route path="/today" element={<TodayPage />} />
          <Route path="/chat" element={<ChatPage />} />
          <Route path="/food" element={<NutritionDayPage />} />
          <Route path="/food/history" element={<NutritionHistoryPage />} />
          <Route path="/food/:date" element={<NutritionDayPage />} />
          <Route path="/workout" element={<WorkoutPage />} />
          <Route path="/workout/exercise" element={<ExerciseHistoryPage />} />
          <Route path="/workout/history" element={<TrainingHistoryPage />} />
          <Route path="/running" element={<RunningPage />} />
          <Route path="/training" element={<Navigate to="/workout" replace />} />
          <Route path="/training/history" element={<Navigate to="/workout/history" replace />} />
          <Route path="/recovery" element={<Navigate to="/chat" replace />} />
          <Route path="/progress" element={<ProgressPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </>
  );
}
