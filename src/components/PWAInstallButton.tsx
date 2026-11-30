import { Download } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { usePWAInstall } from "@/hooks/usePWAInstall";

interface PWAInstallButtonProps {
  compact?: boolean;
  onNavigate?: () => void;
}

export const PWAInstallButton = ({ compact = false, onNavigate }: PWAInstallButtonProps) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { canInstall, isInstalled, promptInstall } = usePWAInstall();

  if (isInstalled) return null;

  const handleClick = async () => {
    if (canInstall) {
      await promptInstall();
      onNavigate?.();
    } else {
      navigate("/install");
      onNavigate?.();
    }
  };

  if (compact) {
    return (
      <Button
        variant="outline"
        size="sm"
        onClick={handleClick}
        className="h-8 gap-1.5 px-2.5 text-xs"
        aria-label={t("pwa.installApp")}
      >
        <Download className="h-3.5 w-3.5" />
        <span className="hidden xs:inline">{t("pwa.installApp")}</span>
      </Button>
    );
  }

  return (
    <Button
      variant="outline"
      className="w-full justify-start gap-3"
      onClick={handleClick}
    >
      <Download className="h-5 w-5" />
      {t("pwa.installApp")}
    </Button>
  );
};
