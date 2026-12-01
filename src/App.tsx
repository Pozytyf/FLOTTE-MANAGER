import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from "@/lib/auth";
import { WorkspaceProvider } from "@/contexts/WorkspaceContext";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { RoleGuard } from "@/components/RoleGuard";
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
              <Route
                path="/"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <Dashboard />
                    </Layout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/incomes"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <Incomes />
                    </Layout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/expenses"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <Expenses />
                    </Layout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/vehicle"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <Vehicle />
                    </Layout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/vehicle/:vehicleId/stats"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <VehicleStats />
                    </Layout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/vehicle/:vehicleId/gps"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <VehicleGps />
                    </Layout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/gps"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <GpsOverview />
                    </Layout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/drivers"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <Drivers />
                    </Layout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/maintenance"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <Maintenance />
                    </Layout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/shifts"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <Shifts />
                    </Layout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/inspections"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <Inspections />
                    </Layout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/my-stats"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <MyStats />
                    </Layout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/profitability"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <RoleGuard
                        allowedRoles={["admin", "company", "owner", "manager", "accountant"]}
                        allowPersonalSolo
                        fallback={<Navigate to="/" replace />}
                      >
                        <Profitability />
                      </RoleGuard>
                    </Layout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/settings"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <Settings />
                    </Layout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/driver-dashboard"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <DriverDashboard />
                    </Layout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/invoices"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <Invoices />
                    </Layout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/documents"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <Documents />
                    </Layout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/companies"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <Companies />
                    </Layout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/plans"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <Plans />
                    </Layout>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <RoleGuard allowedRoles={["admin"]} fallback={<Navigate to="/" replace />}>
                        <AdminPanel />
                      </RoleGuard>
                    </Layout>
                  </ProtectedRoute>
                }
              />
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
