import { ReactNode, useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "@/lib/auth";
import { useUserRole } from "@/hooks/useUserRole";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { usePushNotifications } from "@/hooks/usePushNotifications";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Car,
  TrendingUp,
  TrendingDown,
  Wrench,
  BarChart3,
  LogOut,
  Menu,
  Sun,
  Moon,
  Users,
  Timer,
  PieChart,
  Settings,
  UserCircle,
  Globe,
  FileText,
  FolderOpen,
  ClipboardCheck,
  MapPin,
  Building2,
  CreditCard,
  ShieldCheck,
  AlertTriangle,
} from "lucide-react";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { AlertsBanner } from "@/components/AlertsBanner";
import OfflineIndicator from "@/components/OfflineIndicator";
import { PWAInstallButton } from "@/components/PWAInstallButton";
import { MobileQuickActions } from "@/components/MobileQuickActions";
import { useTranslation } from "react-i18next";
import { changeLanguage, getCurrentLanguage } from "@/lib/i18n";
import { canAccessPath, ROLE_DEFINITIONS } from "@/lib/rbac";

interface LayoutProps {
  children: ReactNode;
}

const Layout = ({ children }: LayoutProps) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { signOut } = useAuth();
  const { isAdmin, role, isPersonalSolo } = useUserRole();
  const {
    companies,
    activeCompanyId,
    switchCompany,
    platformSettings,
    currentPlan,
  } = useWorkspace();
  const isMobile = useIsMobile();
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const { t } = useTranslation();

  usePushNotifications();

  useEffect(() => {
    try {
      const savedTheme = localStorage.getItem("theme") as "light" | "dark" | null;
      if (savedTheme) {
        setTheme(savedTheme);
        document.documentElement.classList.toggle("dark", savedTheme === "dark");
      }
    } catch {
      // Ignore storage restrictions
    }
  }, []);

  const toggleTheme = () => {
    const newTheme = theme === "light" ? "dark" : "light";
    setTheme(newTheme);
    try {
      localStorage.setItem("theme", newTheme);
    } catch {
      // Ignore storage restrictions
    }
    document.documentElement.classList.toggle("dark", newTheme === "dark");
  };

  const baseMenuItems = [
    { icon: BarChart3, label: t("nav.dashboard"), path: "/" },
    { icon: TrendingUp, label: t("nav.incomes"), path: "/incomes" },
    { icon: TrendingDown, label: t("nav.expenses"), path: "/expenses" },
    { icon: Car, label: t("nav.vehicles"), path: "/vehicle" },
    { icon: MapPin, label: t("nav.gps"), path: "/gps" },
    { icon: Users, label: t("nav.drivers"), path: "/drivers" },
    { icon: Wrench, label: t("nav.maintenance"), path: "/maintenance" },
    { icon: ClipboardCheck, label: t("nav.inspections"), path: "/inspections" },
    { icon: FileText, label: t("nav.invoices"), path: "/invoices" },
    { icon: FolderOpen, label: t("nav.documents"), path: "/documents" },
  ];

  const additionalItems = [
    { icon: Timer, label: t("nav.shifts"), path: "/shifts" },
    { icon: UserCircle, label: t("nav.myDashboard"), path: "/driver-dashboard" },
    { icon: PieChart, label: t("nav.profitability"), path: "/profitability" },
    { icon: Building2, label: t("nav.companies"), path: "/companies" },
    { icon: CreditCard, label: t("nav.plans"), path: "/plans" },
    { icon: ShieldCheck, label: t("nav.admin"), path: "/admin", adminOnly: true },
  ];

  const menuItems = [...baseMenuItems, ...additionalItems].filter((item) => {
    if ("adminOnly" in item && item.adminOnly) return isAdmin;
    return canAccessPath(role, item.path, isPersonalSolo);
  });

  const [sheetOpen, setSheetOpen] = useState(false);

  const roleDef = role ? ROLE_DEFINITIONS[role] : null;

  const NavContent = () => (
    <>
      <div className="border-b border-border px-4 py-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary">
              <Car className="h-5 w-5 text-primary-foreground" />
            </div>
            <div>
              <h1 className="text-base font-bold leading-tight text-foreground">VTC Manager</h1>
              {roleDef && (
                <p className="text-[11px] font-medium text-muted-foreground">
                  {t(roleDef.labelKey)}
                </p>
              )}
            </div>
          </div>
          <Badge variant="outline" className="text-[10px] px-1.5 py-0.5">
            {currentPlan.name}
          </Badge>
        </div>

        {companies.length > 0 && (
          <Select
            value={activeCompanyId ?? undefined}
            onValueChange={(val) => switchCompany(val)}
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue placeholder={t("companies.selectCompany")} />
            </SelectTrigger>
            <SelectContent>
              {companies.map((c) => (
                <SelectItem key={c.id} value={c.id} className="text-xs">
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      <nav className="flex-1 space-y-1 p-3 overflow-y-auto">
        {menuItems.map((item) => {
          const isActive =
            location.pathname === item.path ||
            (item.path === "/gps" && location.pathname.endsWith("/gps"));
          return (
            <Button
              key={item.path}
              variant={isActive ? "secondary" : "ghost"}
              className="w-full justify-start gap-3"
              onClick={() => {
                navigate(item.path);
                setSheetOpen(false);
              }}
            >
              <item.icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </Button>
          );
        })}
      </nav>
      <div className="space-y-1.5 border-t border-border p-3">
        <PWAInstallButton onNavigate={() => setSheetOpen(false)} />
        <Button
          variant={location.pathname === "/settings" ? "secondary" : "ghost"}
          className="w-full justify-start gap-3"
          onClick={() => {
            navigate("/settings");
            setSheetOpen(false);
          }}
        >
          <Settings className="h-4 w-4" />
          {t("nav.settings")}
        </Button>
        <Button
          variant="ghost"
          className="w-full justify-start gap-3"
          onClick={() => {
            const newLang = getCurrentLanguage() === "fr" ? "en" : "fr";
            changeLanguage(newLang);
          }}
        >
          <Globe className="h-4 w-4" />
          {getCurrentLanguage() === "fr" ? "🇬🇧 English" : "🇫🇷 Français"}
        </Button>
        <Button
          variant="ghost"
          className="w-full justify-start gap-3"
          onClick={toggleTheme}
        >
          {theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          {theme === "light" ? t("nav.darkMode") : t("nav.lightMode")}
        </Button>
        <Button
          variant="ghost"
          className="w-full justify-start gap-3 text-destructive hover:bg-destructive/10 hover:text-destructive"
          onClick={signOut}
        >
          <LogOut className="h-4 w-4" />
          {t("nav.logout")}
        </Button>
      </div>
    </>
  );

  return (
    <div className="flex min-h-screen bg-background">
      {/* Desktop Sidebar */}
      {!isMobile && (
        <aside className="fixed left-0 top-0 z-40 h-screen w-64 border-r border-border bg-card">
          <div className="flex h-full flex-col">
            <NavContent />
          </div>
        </aside>
      )}

      {/* Mobile Header */}
      {isMobile && (
        <header
          className="fixed left-0 right-0 top-0 z-50 flex items-center justify-between border-b border-border bg-card/95 backdrop-blur px-4 py-2.5"
          style={{ paddingTop: "max(0.625rem, env(safe-area-inset-top, 0px))" }}
        >
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary">
              <Car className="h-5 w-5 text-primary-foreground" />
            </div>
            <h1 className="text-lg font-bold">VTC Manager</h1>
          </div>
          <div className="flex items-center gap-1.5">
            <PWAInstallButton compact />
            <AlertsBanner />
            <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon">
                  <Menu className="h-6 w-6" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-64 p-0">
                <div className="flex h-full flex-col">
                  <NavContent />
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </header>
      )}

      {/* Main Content */}
      <main className={`flex-1 ${!isMobile ? "ml-64" : "mt-14 pb-20"}`}>
        {!isMobile && (
          <div className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 px-6 py-3">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              {platformSettings.maintenance_mode && (
                <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-amber-700 dark:text-amber-300">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {platformSettings.maintenance_message || t("admin.maintenanceActiveBanner")}
                </span>
              )}
            </div>
            <AlertsBanner />
          </div>
        )}
        <div className="mx-auto p-4 sm:p-6 max-w-7xl">{children}</div>
        <OfflineIndicator />
      </main>

      {isMobile && <MobileQuickActions />}
    </div>
  );
};

export default Layout;