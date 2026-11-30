import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, MailCheck, KeyRound } from "lucide-react";
import { forgotPasswordSchema, getValidationErrors } from "@/lib/validations";
import { PageSEO } from "@/components/PageSEO";

const ForgotPassword = () => {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const { toast } = useToast();
  const { t } = useTranslation();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors([]);

    const validation = forgotPasswordSchema.safeParse({ email });
    if (!validation.success) {
      setErrors(getValidationErrors(validation));
      return;
    }

    setLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(validation.data.email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setLoading(false);

    if (error) {
      toast({
        title: t("forgotPassword.sendErrorTitle"),
        description: error.message,
        variant: "destructive",
      });
      return;
    }
    setSent(true);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-primary/5 via-background to-accent/5 p-4">
      <PageSEO
        title={t("forgotPassword.title")}
        description={t("seo.forgotPassword")}
        path="/forgot-password"
      />
      <Card className="w-full max-w-md shadow-xl">
        <CardHeader className="space-y-1 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-primary">
            {sent ? (
              <MailCheck className="h-8 w-8 text-primary-foreground" />
            ) : (
              <KeyRound className="h-8 w-8 text-primary-foreground" />
            )}
          </div>
          <CardTitle className="text-2xl font-bold">
            {sent ? t("forgotPassword.checkEmailTitle") : t("forgotPassword.title")}
          </CardTitle>
          <CardDescription>
            {sent
              ? t("forgotPassword.sentDescription", { email })
              : t("forgotPassword.defaultDescription")}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {errors.length > 0 && (
            <div className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
              <ul className="list-inside list-disc space-y-1">
                {errors.map((error, index) => (
                  <li key={index}>{error}</li>
                ))}
              </ul>
            </div>
          )}
          {!sent && (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="forgot-email">{t("auth.email")}</Label>
                <Input
                  id="forgot-email"
                  type="email"
                  placeholder={t("auth.emailPlaceholder")}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? t("forgotPassword.sending") : t("forgotPassword.sendLink")}
              </Button>
            </form>
          )}
          <Button asChild variant="ghost" className="w-full">
            <Link to="/auth">
              <ArrowLeft className="mr-2 h-4 w-4" />
              {t("forgotPassword.backToSignIn")}
            </Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
};

export default ForgotPassword;
