import { useLocation, useNavigate } from "react-router-dom";
import { BarChart3, ClipboardCheck, Timer, TrendingDown, TrendingUp } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useUserRole } from "@/hooks/useUserRole";
import { canAccessPath } from "@/lib/rbac";

export const MobileQuickActions = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const { role, isPersonalSolo } = useUserRole();

  const items = [
    { icon: BarChart3, label: t("pwa.quickHome"), path: "/" },
    { icon: TrendingUp, label: t("pwa.quickIncome"), path: "/incomes" },
    { icon: TrendingDown, label: t("pwa.quickExpense"), path: "/expenses" },
    { icon: Timer, label: t("pwa.quickShift"), path: "/shifts" },
    { icon: ClipboardCheck, label: t("pwa.quickInspection"), path: "/inspections" },
  ].filter((item) => canAccessPath(role, item.path, isPersonalSolo));

  if (items.length === 0) return null;

  return (
    <nav
      aria-label={t("pwa.quickActions")}
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-border bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/80 md:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
    >
      <div className="flex h-16 items-stretch justify-around">
        {items.map((item) => {
          const isActive = location.pathname === item.path;
          return (
            <button
              key={item.path}
              type="button"
              onClick={() => navigate(item.path)}
              className={`flex flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium transition-colors ${
                isActive
                  ? "text-primary"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <item.icon className={`h-5 w-5 ${isActive ? "stroke-[2.5]" : ""}`} />
              <span className="truncate max-w-full">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
