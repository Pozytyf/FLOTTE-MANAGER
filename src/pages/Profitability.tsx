import ProfitabilityDashboard from "@/components/ProfitabilityDashboard";
import { useTranslation } from "react-i18next";
import { PageSEO } from "@/components/PageSEO";

const Profitability = () => {
  const { t } = useTranslation();
  return (
    <div className="space-y-6">
      <PageSEO
        title={t('nav.profitability')}
        description={t('seo.profitability')}
        path="/profitability"
      />
      <div>
        <h1 className="text-3xl font-bold text-foreground">{t('nav.profitability')}</h1>
        <p className="text-muted-foreground">{t('dashboard.subtitle')}</p>
      </div>
      <ProfitabilityDashboard />
    </div>
  );
};

export default Profitability;
