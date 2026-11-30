import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { KeyRound } from "lucide-react";
import { resetPasswordSchema, getValidationErrors } from "@/lib/validations";
import { PageSEO } from "@/components/PageSEO";

const ResetPassword = () => {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [invalidLink, setInvalidLink] = useState(false);
  const { toast } = useToast();
  const { t } = useTranslation();
  const navigate = useNavigate();

  useEffect(() => {
    const hash = window.location.hash;
    const isRecovery = hash.includes("type=recovery");
    const hashError = new URLSearchParams(hash.replace(/^#/, "")).get("error_description");

    if (hashError) {
      setInvalidLink(true);
      return;
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || (session && isRecovery)) {
        setReady(true);
      }
    });

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session && isRecovery) setReady(true);
      else if (!isRecovery) setInvalidLink(true);
    });

    return () => subscription.unsubscribe();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors([]);

    const validation = resetPasswordSchema.safeParse({ password, confirmPassword });
    if (!validation.success) {
      setErrors(getValidationErrors(validation));
      return;
    }

    setLoading(true);
    const { error } = await supabase.auth.updateUser({ password: validation.data.password });
    setLoading(false);

    if (error) {
      toast({
        title: t("resetPassword.updateFailed"),
        description: error.message,
        variant: "destructive",
      });
      return;
    }

    toast({
      title: t("resetPassword.passwordUpdated"),
      description: t("resetPassword.passwordUpdatedDesc"),
    });
    navigate("/", { replace: true });
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-primary/5 via-background to-accent/5 p-4">
      <PageSEO
        title={t("resetPassword.title")}
        description={t("seo.resetPassword")}
      />
      <Card className="w-full max-w-md shadow-xl">
        <CardHeader className="space-y-1 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-primary">
            <KeyRound className="h-8 w-8 text-primary-foreground" />
          </div>
          <CardTitle className="text-2xl font-bold">{t("resetPassword.title")}</CardTitle>
          <CardDescription>
            {invalidLink
              ? t("resetPassword.invalidLinkDesc")
              : t("resetPassword.defaultDesc")}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {invalidLink ? (
            <Button asChild className="w-full">
              <Link to="/forgot-password">{t("resetPassword.requestNewLink")}</Link>
            </Button>
          ) : !ready ? (
            <div className="flex justify-center py-6">
              <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
            </div>
          ) : (
            <>
              {errors.length > 0 && (
                <div className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
                  <ul className="list-inside list-disc space-y-1">
                    {errors.map((error, index) => (
                      <li key={index}>{error}</li>
                    ))}
                  </ul>
                </div>
              )}
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="new-password">{t("resetPassword.newPassword")}</Label>
                  <Input
                    id="new-password"
                    type="password"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  <p className="text-xs text-muted-foreground">
                    {t("auth.min8CharsRules")}
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="confirm-password">{t("resetPassword.confirmPassword")}</Label>
                  <Input
                    id="confirm-password"
                    type="password"
                    placeholder="••••••••"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                  />
                </div>
                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? t("resetPassword.saving") : t("resetPassword.savePassword")}
                </Button>
              </form>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default ResetPassword;
