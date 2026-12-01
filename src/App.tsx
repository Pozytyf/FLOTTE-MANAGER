import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "@/lib/auth";
import { WorkspaceProvider } from "@/contexts/WorkspaceContext";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { RouteGuard } from "@/components/RouteGuard";
import Layout from "@/components/Layout";
import Auth from "./pages/Auth";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import Dashboard from "./pages/Dashboard";
import Incomes from "./pages/Incomes";
import Expenses from "./pages/Expenses";
import Vehicle from "./pages/Vehicle";
import Drivers from "./pages/Drivers";
import VehicleStats from "./pages/VehicleStats";
import VehicleGps from "./pages/VehicleGps";
import GpsOverview from "./pages/GpsOverview";
import Maintenance from "./pages/Maintenance";
import Shifts from "./pages/Shifts";
import Inspections from "./pages/Inspections";
import MyStats from "./pages/MyStats";
import Profitability from "./pages/Profitability";
import Settings from "./pages/Settings";
import DriverDashboard from "./pages/DriverDashboard";
import Invoices from "./pages/Invoices";
import Documents from "./pages/Documents";
import Companies from "./pages/Companies";
import Plans from "./pages/Plans";
import AdminPanel from "./pages/AdminPanel";
import Install from "./pages/Install";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

const wrapProtected = (page: React.ReactNode) => (
  <ProtectedRoute>
    <RouteGuard>
      <Layout>{page}</Layout>
    </RouteGuard>
  </ProtectedRoute>
);

const App = () => {
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const { t } = useTranslation();

  useEffect(() => {
    const handleQuota = () => setGmpQuotaExceeded(true);
    window.addEventListener("gmp-quota-exceeded", handleQuota);
    return () => window.removeEventListener("gmp-quota-exceeded", handleQuota);
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        {gmpQuotaExceeded && (
          <div className="sticky top-0 z-50 border-b border-amber-500/40 bg-amber-500/15 px-4 py-2 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2 backdrop-blur">
            <span>
              {t("maps.quotaExceeded")}{" "}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold underline"
              >
                {t("maps.quotaLearnMore")}
              </a>
            </span>
            <button
              type="button"
              onClick={() => setGmpQuotaExceeded(false)}
              className="rounded px-2 py-0.5 text-xs font-medium hover:bg-amber-500/20"
            >
              {t("maps.dismiss")}
            </button>
          </div>
        )}
        <BrowserRouter>
          <AuthProvider>
            <WorkspaceProvider>
              <Routes>
              <Route path="/auth" element={<Auth />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password" element={<ResetPassword />} />
              <Route path="/install" element={<Install />} />
              <Route path="/" element={wrapProtected(<Dashboard />)} />
              <Route path="/incomes" element={wrapProtected(<Incomes />)} />
              <Route path="/expenses" element={wrapProtected(<Expenses />)} />
              <Route path="/vehicle" element={wrapProtected(<Vehicle />)} />
              <Route
                path="/vehicle/:vehicleId/stats"
                element={wrapProtected(<VehicleStats />)}
              />
              <Route
                path="/vehicle/:vehicleId/gps"
                element={wrapProtected(<VehicleGps />)}
              />
              <Route path="/gps" element={wrapProtected(<GpsOverview />)} />
              <Route path="/drivers" element={wrapProtected(<Drivers />)} />
              <Route path="/maintenance" element={wrapProtected(<Maintenance />)} />
              <Route path="/shifts" element={wrapProtected(<Shifts />)} />
              <Route path="/inspections" element={wrapProtected(<Inspections />)} />
              <Route path="/my-stats" element={wrapProtected(<MyStats />)} />
              <Route path="/profitability" element={wrapProtected(<Profitability />)} />
              <Route path="/settings" element={wrapProtected(<Settings />)} />
              <Route
                path="/driver-dashboard"
                element={wrapProtected(<DriverDashboard />)}
              />
              <Route path="/invoices" element={wrapProtected(<Invoices />)} />
              <Route path="/documents" element={wrapProtected(<Documents />)} />
              <Route path="/companies" element={wrapProtected(<Companies />)} />
              <Route path="/plans" element={wrapProtected(<Plans />)} />
              <Route path="/admin" element={wrapProtected(<AdminPanel />)} />
              {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
              <Route path="*" element={<NotFound />} />
              </Routes>
            </WorkspaceProvider>
          </AuthProvider>
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );
};

export default App;
