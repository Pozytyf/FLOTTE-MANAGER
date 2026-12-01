import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Check,
  CreditCard,
  ExternalLink,
  Layers,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import {
  PLAN_FEATURE_KEYS,
  calculatePlanPrice,
  computeUsagePercent,
  type ConfigurablePlan,
} from "@/lib/subscriptionPlans";
import { PageSEO } from "@/components/PageSEO";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";

interface PaymentRow {
  id: string;
  plan: string;
  months: number;
  amount: number;
  currency: string;
  status: string;
  transaction_id: string;
  created_at: string;
}

const Plans = () => {
  const { t } = useTranslation();
  const { toast } = useToast();
  const { user } = useAuth();
  const {
    activePlans,
    currentPlan,
    activeCompany,
    companies,
    activeCompanyMembers,
    refreshWorkspace,
  } = useWorkspace();

  const [months, setMonths] = useState<1 | 3 | 12>(1);
  const [vehicleCount, setVehicleCount] = useState(0);
  const [driverCount, setDriverCount] = useState(0);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [checkoutPlanCode, setCheckoutPlanCode] = useState<string | null>(null);
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    const loadStats = async () => {
      const [vehRes, drvRes, payRes] = await Promise.all([
        supabase.from("vehicles").select("id", { count: "exact", head: true }),
        supabase.from("drivers").select("id", { count: "exact", head: true }),
        supabase
          .from("subscription_payments")
          .select("id, plan, months, amount, currency, status, transaction_id, created_at")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(15),
      ]);
      setVehicleCount(vehRes.count ?? 0);
      setDriverCount(drvRes.count ?? 0);
      if (!payRes.error && payRes.data) {
        setPayments(payRes.data);
      }
    };
    void loadStats();
  }, [user]);

  const handleSubscribe = async (plan: ConfigurablePlan) => {
    if (plan.monthly_price <= 0) return;
    setCheckoutPlanCode(plan.code);
    try {
      const { data, error } = await supabase.functions.invoke("cinetpay-checkout", {
        body: {
          plan: plan.code,
          months,
          returnUrl: `${window.location.origin}/plans?paid=1`,
        },
      });
      if (error || !data?.payment_url) {
        toast({
          title: t("plans.checkoutUnavailableTitle"),
          description:
            (data && typeof data === "object" && "error" in data && String(data.error)) ||
            t("plans.checkoutUnavailableDesc"),
          variant: "destructive",
        });
        return;
      }

      const parsed = new URL(String(data.payment_url));
      if (parsed.protocol !== "https:") {
        throw new Error("Invalid payment URL");
      }
      setCheckoutUrl(parsed.toString());
    } catch {
      toast({
        title: t("common.error"),
        description: t("plans.checkoutUnavailableDesc"),
        variant: "destructive",
      });
    } finally {
      setCheckoutPlanCode(null);
    }
  };

  const formatAmount = (amount: number, currency: string) =>
    `${new Intl.NumberFormat("fr-FR").format(amount)} ${currency}`;

  const usageRows = [
    {
      label: t("nav.vehicles"),
      current: vehicleCount,
      limit: currentPlan.max_vehicles,
    },
    {
      label: t("nav.drivers"),
      current: driverCount,
      limit: currentPlan.max_drivers,
    },
    {
      label: t("companies.companiesCount"),
      current: companies.length,
      limit: currentPlan.max_companies,
    },
    {
      label: t("companies.membersCount"),
      current: activeCompanyMembers.length,
      limit: currentPlan.max_users,
    },
  ];

  return (
    <div className="space-y-6">
      <PageSEO title={t("nav.plans")} description={t("seo.plans")} path="/plans" />

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground flex items-center gap-2">
            <CreditCard className="h-7 w-7 text-primary" />
            {t("plans.title")}
          </h1>
          <p className="text-muted-foreground">{t("plans.subtitle")}</p>
        </div>

        {/* Billing Cycle Toggle */}
        <div className="inline-flex rounded-lg border border-border bg-card p-1 gap-1 self-start">
          {([1, 3, 12] as const).map((period) => (
            <Button
              key={period}
              size="sm"
              variant={months === period ? "default" : "ghost"}
              onClick={() => setMonths(period)}
              className="gap-1.5"
            >
              <span>{t(`plans.period_${period}`)}</span>
              {period === 12 && (
                <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                  {t("plans.annualBadge")}
                </Badge>
              )}
            </Button>
          ))}
        </div>
      </div>

      {/* Current Subscription & Usage */}
      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-primary" />
              {t("plans.currentPlanTitle")}: {currentPlan.name}
            </CardTitle>
            <CardDescription>
              {activeCompany
                ? t("plans.scopedToCompany", { name: activeCompany.name })
                : t("plans.scopedToPersonal")}
            </CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={() => void refreshWorkspace()}>
            {t("common.sync")}
          </Button>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {usageRows.map((row) => (
              <div key={row.label} className="rounded-lg border border-border p-3 space-y-2">
                <div className="flex items-center justify-between text-xs font-medium">
                  <span className="text-muted-foreground">{row.label}</span>
                  <span>
                    {row.current} / {row.limit === null ? t("plans.unlimited") : row.limit}
                  </span>
                </div>
                <Progress
                  value={row.limit === null ? 15 : computeUsagePercent(row.limit, row.current)}
                  className="h-2"
                />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Configurable Plans Storefront */}
      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
        {activePlans.map((plan) => {
          const isCurrent = currentPlan.code === plan.code;
          const totalPrice = calculatePlanPrice(plan, months);
          const hasDiscount = months === 12 && plan.annual_discount_percent > 0 && plan.monthly_price > 0;

          return (
            <Card
              key={plan.code}
              className={`flex flex-col justify-between ${
                isCurrent ? "border-primary ring-1 ring-primary" : ""
              }`}
            >
              <CardHeader className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-xl">{plan.name}</CardTitle>
                  {plan.badge_label && (
                    <Badge variant="secondary" className="gap-1">
                      <Sparkles className="h-3 w-3" />
                      {plan.badge_label}
                    </Badge>
                  )}
                </div>
                <CardDescription>{plan.description}</CardDescription>
                <div className="pt-2">
                  <div className="text-3xl font-bold text-foreground">
                    {plan.monthly_price === 0
                      ? t("plans.freePrice")
                      : formatAmount(totalPrice, plan.currency)}
                  </div>
                  {plan.monthly_price > 0 && (
                    <p className="text-xs text-muted-foreground mt-1">
                      {t(`plans.perPeriod_${months}`)}
                      {hasDiscount &&
                        ` • -${plan.annual_discount_percent}% ${t("plans.discountApplied")}`}
                    </p>
                  )}
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="rounded-lg bg-muted/40 p-3 space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("nav.vehicles")}</span>
                    <span className="font-semibold">
                      {plan.max_vehicles === null ? t("plans.unlimited") : plan.max_vehicles}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("nav.drivers")}</span>
                    <span className="font-semibold">
                      {plan.max_drivers === null ? t("plans.unlimited") : plan.max_drivers}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("companies.companiesCount")}</span>
                    <span className="font-semibold">
                      {plan.max_companies === null ? t("plans.unlimited") : plan.max_companies}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("companies.membersCount")}</span>
                    <span className="font-semibold">
                      {plan.max_users === null ? t("plans.unlimited") : plan.max_users}
                    </span>
                  </div>
                </div>

                <ul className="space-y-2 text-sm">
                  {PLAN_FEATURE_KEYS.map((featureKey) => {
                    const enabled = plan.features[featureKey];
                    return (
                      <li
                        key={featureKey}
                        className={`flex items-center gap-2 ${
                          enabled ? "text-foreground" : "text-muted-foreground/60"
                        }`}
                      >
                        {enabled ? (
                          <Check className="h-4 w-4 text-emerald-500 shrink-0" />
                        ) : (
                          <X className="h-4 w-4 text-muted-foreground/50 shrink-0" />
                        )}
                        <span>{t(`plans.features.${featureKey}`)}</span>
                      </li>
                    );
                  })}
                </ul>
              </CardContent>

              <CardFooter>
                {isCurrent ? (
                  <Button disabled variant="secondary" className="w-full">
                    {t("plans.currentBadge")}
                  </Button>
                ) : plan.monthly_price <= 0 ? (
                  <Button disabled variant="outline" className="w-full">
                    {t("plans.includedByDefault")}
                  </Button>
                ) : (
                  <Button
                    className="w-full"
                    disabled={checkoutPlanCode === plan.code}
                    onClick={() => void handleSubscribe(plan)}
                  >
                    {checkoutPlanCode === plan.code
                      ? t("common.loading")
                      : t("plans.choosePlan")}
                  </Button>
                )}
              </CardFooter>
            </Card>
          );
        })}
      </div>

      {/* Payment History */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Layers className="h-5 w-5 text-primary" />
            {t("plans.paymentHistoryTitle")}
          </CardTitle>
          <CardDescription>{t("plans.paymentHistoryDesc")}</CardDescription>
        </CardHeader>
        <CardContent>
          {payments.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4 text-center">
              {t("plans.noPayments")}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-4">{t("common.date")}</th>
                    <th className="py-2 pr-4">{t("plans.planLabel")}</th>
                    <th className="py-2 pr-4">{t("common.period")}</th>
                    <th className="py-2 pr-4">{t("common.amount")}</th>
                    <th className="py-2">{t("common.status")}</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.id} className="border-b border-border/60">
                      <td className="py-2.5 pr-4">
                        {new Date(p.created_at).toLocaleDateString("fr-FR")}
                      </td>
                      <td className="py-2.5 pr-4 font-medium uppercase">{p.plan}</td>
                      <td className="py-2.5 pr-4">{p.months} mois</td>
                      <td className="py-2.5 pr-4">{formatAmount(p.amount, p.currency)}</td>
                      <td className="py-2.5">
                        <Badge
                          variant={
                            p.status === "accepted" || p.status === "completed"
                              ? "default"
                              : "secondary"
                          }
                        >
                          {p.status}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Safe External Payment Link Dialog (avoids window.open) */}
      <Dialog
        open={Boolean(checkoutUrl)}
        onOpenChange={(open) => {
          if (!open) setCheckoutUrl(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("plans.paymentReadyTitle")}</DialogTitle>
            <DialogDescription>{t("plans.paymentReadyDesc")}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setCheckoutUrl(null)}>
              {t("common.cancel")}
            </Button>
            {checkoutUrl && (
              <Button asChild className="gap-2">
                <a href={checkoutUrl} target="_blank" rel="noopener noreferrer">
                  {t("plans.proceedToPayment")}
                  <ExternalLink className="h-4 w-4" />
                </a>
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Plans;
