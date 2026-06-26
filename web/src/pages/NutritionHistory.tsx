import { Navigate } from 'react-router-dom';

/** Legacy route — weekly nutrition lives on /food?view=weekly */
export default function NutritionHistoryPage() {
  return <Navigate to="/food?view=weekly" replace />;
}
