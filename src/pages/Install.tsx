import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Download, Smartphone, CheckCircle, Wifi, WifiOff, Globe } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { PageSEO } from "@/components/PageSEO";
import { usePWAInstall } from "@/hooks/usePWAInstall";
import { changeLanguage, normalizeLanguage } from "@/lib/i18n";

const Install = () => {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const { canInstall, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const currentLang = normalizeLanguage(i18n.language);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const handleInstall = async () => {
    await promptInstall();
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <PageSEO
        title={t("install.title")}
        description={t("seo.install")}
        path="/install"
      />
      <Card className="relative w-full max-w-md">
        <div className="absolute right-4 top-4">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void changeLanguage(currentLang === "fr" ? "en" : "fr")}
            aria-label={t("settings.language")}
            className="h-8 gap-1.5 px-2 text-xs text-muted-foreground"
          >
            <Globe className="h-3.5 w-3.5" />
            {currentLang.toUpperCase()}
          </Button>
        </div>
        <CardHeader className="text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-xl bg-primary">
            <Smartphone className="h-8 w-8 text-primary-foreground" />
          </div>
          <CardTitle className="text-2xl">VTC Manager</CardTitle>
          <CardDescription>
            {t("install.subtitle")}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className={`flex items-center gap-2 rounded-lg p-3 ${
            isOnline ? "bg-accent/10 text-accent" : "bg-warning/10 text-warning"
          }`}>
            {isOnline ? (
              <>
                <Wifi className="h-5 w-5" />
                <span className="text-sm font-medium">{t("install.connected")}</span>
              </>
            ) : (
              <>
                <WifiOff className="h-5 w-5" />
                <span className="text-sm font-medium">{t("install.offlineMode")}</span>
              </>
            )}
          </div>

          <div className="space-y-3">
            <h3 className="font-semibold">{t("install.featuresTitle")}</h3>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li className="flex items-center gap-2">
                <CheckCircle className="h-4 w-4 text-accent" />
                {t("install.featureHome")}
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle className="h-4 w-4 text-accent" />
                {t("install.featureOffline")}
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle className="h-4 w-4 text-accent" />
                {t("install.featureAutoSync")}
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle className="h-4 w-4 text-accent" />
                {t("install.featureQuickBar")}
              </li>
            </ul>
          </div>

          {isInstalled ? (
            <div className="text-center space-y-4">
              <div className="flex items-center justify-center gap-2 text-accent">
                <CheckCircle className="h-6 w-6" />
                <span className="font-medium">{t("install.installedSuccess")}</span>
              </div>
              <Button onClick={() => navigate("/")} className="w-full">
                {t("install.openApp")}
              </Button>
            </div>
          ) : canInstall ? (
            <Button onClick={handleInstall} className="w-full" size="lg">
              <Download className="mr-2 h-5 w-5" />
              {t("install.installAppBtn")}
            </Button>
          ) : (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground text-center">
                {t("install.howToInstall")}
              </p>
              {isIOS ? (
                <div className="space-y-2 text-sm">
                  <p className="font-medium">{t("install.iosTitle")}</p>
                  <ol className="list-decimal list-inside text-muted-foreground space-y-1">
                    <li>{t("install.iosStep1")}</li>
                    <li>{t("install.iosStep2")}</li>
                  </ol>
                </div>
              ) : (
                <div className="space-y-2 text-sm">
                  <p className="font-medium">{t("install.desktopAndroidTitle")}</p>
                  <ol className="list-decimal list-inside text-muted-foreground space-y-1">
                    <li>{t("install.desktopAndroidStep1")}</li>
                    <li>{t("install.desktopAndroidStep2")}</li>
                  </ol>
                </div>
              )}
              <Button variant="outline" onClick={() => navigate("/")} className="w-full">
                {t("install.continueToApp")}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default Install;
