/* eslint-disable @typescript-eslint/no-explicit-any -- Tenant columns are defined by the in-branch SQL migrations; generated Supabase client types are refreshed in a separate schema-sync change. */
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useTenant } from "@/lib/tenant";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Upload, Trash2, FileText, AlertTriangle, Eye } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useTranslation } from "react-i18next";
import { format, differenceInDays } from "date-fns";
import ConfirmDialog from "@/components/ConfirmDialog";
import { PageSEO } from "@/components/PageSEO";
import { validateDocumentUpload } from "@/lib/uploadSecurity";

interface DocumentRecord {
  id: string;
  doc_type: string;
  name: string;
  file_url: string;
  file_path: string;
  expiry_date: string | null;
  alert_days: number | null;
  vehicle_id: string | null;
  driver_id: string | null;
  created_at: string;
}

interface Vehicle {
  id: string;
  model: string;
  plate_number: string;
  fleet_id?: string | null;
}

interface Driver {
  id: string;
  first_name: string;
  last_name: string;
  fleet_id?: string | null;
}

const Documents = () => {
  const { user } = useAuth();
  const { companyId, fleetId } = useTenant();
  const { toast } = useToast();
  const { t } = useTranslation();
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleteFilePath, setDeleteFilePath] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    doc_type: "carte_grise",
    name: "",
    expiry_date: "",
    alert_days: "30",
    vehicle_id: "",
    driver_id: "",
  });
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const fetchAll = useCallback(async () => {
    if (!user || !companyId) { setDocuments([]); setVehicles([]); setDrivers([]); setLoading(false); return; }
    let docsQuery = (supabase as any).from("documents").select("*").eq("company_id", companyId).order("created_at", { ascending: false });
    let vehiclesQuery = (supabase as any).from("vehicles").select("id, model, plate_number, fleet_id").eq("company_id", companyId);
    let driversQuery = (supabase as any).from("drivers").select("id, first_name, last_name, fleet_id").eq("company_id", companyId);
    if (fleetId) { docsQuery = docsQuery.eq("fleet_id", fleetId); vehiclesQuery = vehiclesQuery.eq("fleet_id", fleetId); driversQuery = driversQuery.eq("fleet_id", fleetId); }
    const [{ data: docs }, { data: vehs }, { data: drvs }] = await Promise.all([docsQuery, vehiclesQuery, driversQuery]);
    setDocuments((docs ?? []) as DocumentRecord[]);
    setVehicles(vehs || []);
    setDrivers(drvs || []);
    setLoading(false);
  }, [user, companyId, fleetId]);

  useEffect(() => {
    if (user) {
      void fetchAll();
    }
  }, [user, fetchAll]);

  const handleCloseDialog = () => {
    setDialogOpen(false);
    setSelectedFile(null);
    setFormData({
      doc_type: "carte_grise",
      name: "",
      expiry_date: "",
      alert_days: "30",
      vehicle_id: "",
      driver_id: "",
    });
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selectedFile) return;

    const validation = validateDocumentUpload(selectedFile);
    if ("reason" in validation) {
      toast({
        title: t("common.error"),
        description:
          validation.reason === "too_large"
            ? t("documents.fileTooLarge")
            : t("documents.invalidFileType"),
        variant: "destructive",
      });
      return;
    }

    setUploading(true);
    try {
      const filePath = `${user.id}/${Date.now()}.${validation.ext}`;

      const { error: uploadError } = await supabase.storage.from("documents").upload(filePath, selectedFile);
      if (uploadError) throw uploadError;

      const { data: urlData } = await supabase.storage.from("documents").createSignedUrl(filePath, 60 * 60 * 24 * 365);

      const { error: insertError } = await (supabase as any).from("documents").insert({
        user_id: user.id,
        company_id: companyId,
        fleet_id: vehicles.find((vehicle) => vehicle.id === formData.vehicle_id)?.fleet_id ?? drivers.find((driver) => driver.id === formData.driver_id)?.fleet_id ?? fleetId,
        doc_type: formData.doc_type,
        name: formData.name || selectedFile.name,
        file_url: urlData?.signedUrl || "",
        file_path: filePath,
        expiry_date: formData.expiry_date || null,
        alert_days: parseInt(formData.alert_days, 10) || 30,
        vehicle_id: formData.vehicle_id || null,
        driver_id: formData.driver_id || null,
      });

      if (insertError) throw insertError;

      toast({ title: t("common.success"), description: t("documents.docUploaded") });
      void fetchAll();
      handleCloseDialog();
    } catch (error: unknown) {
      console.error("Upload error:", error);
      toast({ title: t("common.error"), description: t("common.error"), variant: "destructive" });
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    if (deleteFilePath) {
      await supabase.storage.from("documents").remove([deleteFilePath]);
    }
    await (supabase as any).from("documents").delete().eq("id", deleteId);
    toast({ title: t("common.success"), description: t("documents.docDeleted") });
    void fetchAll();
    setDeleteId(null);
    setDeleteFilePath(null);
  };

  const handleView = async (doc: DocumentRecord) => {
    const { data } = await supabase.storage.from("documents").createSignedUrl(doc.file_path, 3600);
    if (data?.signedUrl) {
      window.open(data.signedUrl, "_blank", "noopener,noreferrer");
    }
  };

  const getExpiryBadge = (expiryDate: string | null) => {
    if (!expiryDate) return null;
    const days = differenceInDays(new Date(expiryDate), new Date());
    if (days < 0) return <Badge variant="destructive">{t("documents.expired")}</Badge>;
    if (days <= 30) return <Badge variant="destructive">{days} {t("alerts.daysRemaining")}</Badge>;
    if (days <= 60) return <Badge variant="secondary">{days} {t("alerts.daysRemaining")}</Badge>;
    return <Badge variant="outline">{t("documents.valid")}</Badge>;
  };

  const docTypeLabels: Record<string, string> = {
    carte_grise: t("documents.carteGrise"),
    assurance: t("documents.insurance"),
    permis: t("documents.license"),
    controle_technique: t("documents.inspection"),
    other: t("invoices.other") || t("common.notes"),
  };

  const getVehicleName = (id: string | null) => {
    if (!id) return "-";
    const v = vehicles.find((item) => item.id === id);
    return v ? `${v.model} (${v.plate_number})` : "-";
  };

  const getDriverName = (id: string | null) => {
    if (!id) return "-";
    const d = drivers.find((item) => item.id === id);
    return d ? `${d.first_name} ${d.last_name}` : "-";
  };

  const expiringDocs = documents.filter((d) => {
    if (!d.expiry_date) return false;
    return differenceInDays(new Date(d.expiry_date), new Date()) <= (d.alert_days || 30);
  });

  if (loading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageSEO
        title={t("documents.title")}
        description={t("seo.documents")}
        path="/documents"
      />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">{t("documents.title")}</h1>
          <p className="text-muted-foreground text-sm sm:text-base">{t("documents.subtitle")}</p>
        </div>
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button>
              <Upload className="mr-2 h-4 w-4" />
              {t("documents.upload")}
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("documents.uploadNew")}</DialogTitle>
            </DialogHeader>
            <form onSubmit={handleUpload} className="space-y-4">
              <div className="space-y-2">
                <Label>{t("documents.docType")}</Label>
                <Select value={formData.doc_type} onValueChange={(v) => setFormData({ ...formData, doc_type: v })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="carte_grise">{t("documents.carteGrise")}</SelectItem>
                    <SelectItem value="assurance">{t("documents.insurance")}</SelectItem>
                    <SelectItem value="permis">{t("documents.license")}</SelectItem>
                    <SelectItem value="controle_technique">{t("documents.inspection")}</SelectItem>
                    <SelectItem value="other">{t("expenses.other")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>{t("documents.docName")}</Label>
                <Input
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder={t("documents.docName")}
                />
              </div>
              <div className="space-y-2">
                <Label>{t("documents.file")}</Label>
                <Input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.gif,.webp,application/pdf,image/png,image/jpeg,image/gif,image/webp"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  required
                />
                <p className="text-xs text-muted-foreground">{t("documents.fileFormats")}</p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>{t("documents.expiryDate")}</Label>
                  <Input
                    type="date"
                    value={formData.expiry_date}
                    onChange={(e) => setFormData({ ...formData, expiry_date: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>{t("documents.alertDays")}</Label>
                  <Input
                    type="number"
                    min={1}
                    max={90}
                    value={formData.alert_days}
                    onChange={(e) => setFormData({ ...formData, alert_days: e.target.value })}
                  />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>{t("common.vehicle")}</Label>
                  <Select
                    value={formData.vehicle_id || "none"}
                    onValueChange={(v) => setFormData({ ...formData, vehicle_id: v === "none" ? "" : v })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">-</SelectItem>
                      {vehicles.map((v) => (
                        <SelectItem key={v.id} value={v.id}>
                          {v.model} - {v.plate_number}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>{t("nav.drivers")}</Label>
                  <Select
                    value={formData.driver_id || "none"}
                    onValueChange={(v) => setFormData({ ...formData, driver_id: v === "none" ? "" : v })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">-</SelectItem>
                      {drivers.map((d) => (
                        <SelectItem key={d.id} value={d.id}>
                          {d.first_name} {d.last_name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="flex gap-2">
                <Button type="submit" className="flex-1" disabled={uploading || !selectedFile}>
                  {uploading ? t("common.loading") : t("documents.upload")}
                </Button>
                <Button type="button" variant="outline" onClick={handleCloseDialog} className="flex-1">
                  {t("common.cancel")}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {expiringDocs.length > 0 && (
        <Card className="border-l-4 border-l-destructive bg-destructive/5">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-2">
              <AlertTriangle className="h-5 w-5 text-destructive" />
              <span className="font-semibold">{t("documents.expiringAlert")}</span>
            </div>
            <ul className="space-y-1 text-sm">
              {expiringDocs.map((doc) => (
                <li key={doc.id} className="flex items-center gap-2">
                  <FileText className="h-3 w-3" />
                  {docTypeLabels[doc.doc_type] || doc.doc_type} - {doc.name}
                  {doc.expiry_date && ` (${format(new Date(doc.expiry_date), "dd/MM/yyyy")})`}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">{t("documents.totalDocs")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{documents.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">{t("documents.expiringCount")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-destructive">{expiringDocs.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">{t("documents.validCount")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-accent">{documents.length - expiringDocs.length}</div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("documents.docType")}</TableHead>
                  <TableHead>{t("documents.docName")}</TableHead>
                  <TableHead>{t("common.vehicle")}</TableHead>
                  <TableHead>{t("documents.expiryDate")}</TableHead>
                  <TableHead>{t("common.status")}</TableHead>
                  <TableHead className="text-right">{t("common.actions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {documents.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center text-muted-foreground">
                      {t("documents.noDocs")}
                    </TableCell>
                  </TableRow>
                ) : (
                  documents.map((doc) => (
                    <TableRow key={doc.id}>
                      <TableCell>{docTypeLabels[doc.doc_type] || doc.doc_type}</TableCell>
                      <TableCell>{doc.name}</TableCell>
                      <TableCell>
                        {doc.vehicle_id ? getVehicleName(doc.vehicle_id) : doc.driver_id ? getDriverName(doc.driver_id) : "-"}
                      </TableCell>
                      <TableCell>{doc.expiry_date ? format(new Date(doc.expiry_date), "dd/MM/yyyy") : "-"}</TableCell>
                      <TableCell>{getExpiryBadge(doc.expiry_date)}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="icon" onClick={() => void handleView(doc)}>
                            <Eye className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => {
                              setDeleteId(doc.id);
                              setDeleteFilePath(doc.file_path);
                            }}
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={!!deleteId}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteId(null);
            setDeleteFilePath(null);
          }
        }}
        title={t("common.delete")}
        description={t("documents.deleteConfirm")}
        onConfirm={handleDelete}
        confirmText={t("common.delete")}
      />
    </div>
  );
};

export default Documents;
