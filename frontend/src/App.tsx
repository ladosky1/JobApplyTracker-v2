import { Center, Loader } from "@mantine/core";
import {
  Navigate,
  Route,
  Routes,
} from "react-router-dom";

import { useAuth } from "./features/auth/context/useAuth";
import { ProtectedRoute } from "./features/auth/components/ProtectedRoute";
import { PublicOnlyRoute } from "./features/auth/components/PublicOnlyRoute";

import LoginPage from "./features/auth/pages/LoginPage";
import RegisterPage from "./features/auth/pages/RegisterPage";
import VerifyEmailPage from "./features/auth/pages/VerifyEmailPage";
import ForgotPasswordPage from "./features/auth/pages/ForgotPasswordPage";
import ResetPasswordPage from "./features/auth/pages/ResetPasswordPage";

import DashboardPage from "./features/dashboard/pages/DashboardPage";
import OpportunitiesPage from "./features/opportunities/pages/OpportunitiesPage";
import RemindersPage from "./features/opportunities/pages/RemindersPage";
import CategoriesPage from "./features/categories/pages/CategoriesPage";
import AnalyticsPage from "./features/analytics/pages/AnalyticsPage";
import SettingsPage from "./features/settings/pages/SettingsPage";
import AppLayout from "./app/layouts/AppLayout";

const RootRedirect = () => {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <Center mih="100vh">
        <Loader color="brand" size="md" />
      </Center>
    );
  }

  return (
    <Navigate
      to={isAuthenticated ? "/dashboard" : "/login"}
      replace
    />
  );
};

function App() {
  return (
    <Routes>
      <Route path="/" element={<RootRedirect />} />

      {/* Public authentication routes */}
      <Route element={<PublicOnlyRoute />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
      </Route>

      {/* Protected application routes */}
      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path="/dashboard" element={<DashboardPage />} />

          <Route
            path="/opportunities"
            element={<OpportunitiesPage />}
          />

          <Route
            path="/reminders"
            element={<RemindersPage />}
          />

          <Route
            path="/categories"
            element={<CategoriesPage />}
          />

          <Route
            path="/analytics"
            element={<AnalyticsPage />}
          />

          <Route
            path="/settings"
            element={<SettingsPage />}
          />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;
