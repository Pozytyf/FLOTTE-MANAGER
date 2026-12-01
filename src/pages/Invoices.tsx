/* eslint-disable @typescript-eslint/no-explicit-any -- Tenant columns are defined by the in-branch SQL migrations; generated Supabase client types are refreshed in a separate schema-sync change. */
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useTenant } from "@/lib/tenant";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Plus, Download, Pencil, Trash2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useTranslation } from "react-i18next";
import { normalizeLanguage } from "@/lib/i18n";
import { format } from "date-fns";
import ConfirmDialog from "@/components/ConfirmDialog";
import { PageSEO } from "@/components/PageSEO";
import { generateInvoicePDF, generateInvoiceNumber, type InvoiceItem } from "@/lib/invoiceUtils";
import { computeInvoiceTotals, DEFAULT_CI_TAX_RATE, formatFcfa, lineTotal } from "@/lib/invoiceTotals";
import type { Json } from "@/integrations/supabase/types";

interface Invoice {
  id: string;
  invoice_number: string;
  client_name: string;
  client_address: string | null;
  client_email: string | null;
  client_phone: string | null;
  client_rccm: string | null;
  client_ncc: string | null;
  issue_date: string;
  due_date: string | null;
  items: InvoiceItem[];
  subtotal: number;
  tax_rate: number;
  tax_amount: number;
  total: number;
  status: string;
  notes: string | null;
}

const emptyItem: InvoiceItem = { description: "", quantity: 1, unit_price: 0, total: 0 };

const emptyForm = () => ({
  client_name: "",
  client_address: "",
  client_email: "",
  client_phone: "",
  client_rccm: "",
  client_ncc: "",
  issue_date: format(new Date(), "yyyy-MM-dd"),
  due_date: "",
  tax_rate: String(DEFAULT_CI_TAX_RATE),
  notes: "",
  status: "draft",
});

const Invoices = () => {
  const { user } = useAuth();
  const { companyId } = useTenant();
  const userId = user?.id ?? null;
  const requestVersion = useRef(0);
  const { toast } = useToast();
  const { t, i18n } = useTranslation();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [items, setItems] = useState<InvoiceItem[]>([{ ...emptyItem }]);
  const [formData, setFormData] = useState(emptyForm);

  const fetchInvoices = useCallback(async () => {
    if (!userId || !companyId) {
      setInvoices([]);
      setLoading(false);
      return;
    }
    const requestId = ++requestVersion.current;
    const { data, error } = await (supabase as any).from("invoices")
      .select("*")
      .eq("company_id", companyId)
      .order("created_at", { ascending: false });
    if (requestId !== requestVersion.current) return;
    if (error) {
      toast({ title: t("common.error"), description: error.message, variant: "destructive" });
    }
    setInvoices((data as unknown as Invoice[]) || []);
    setLoading(false);
  }, [userId, companyId, toast, t]);

  // Clear account-owned invoice state before paint and ignore stale responses.
  useLayoutEffect(() => {
    requestVersion.current += 1;
    setInvoices([]);
    setLoading(Boolean(userId));
    setDialogOpen(false);
    setEditingInvoice(null);
    setDeleteId(null);
    setItems([{ ...emptyItem }]);
    setFormData(emptyForm());
    if (userId) void fetchInvoices();
    else setLoading(false);

    return () => {
      requestVersion.current += 1;
    };
  }, [userId, fetchInvoices]);

  const updateItem = (index: number, field: keyof InvoiceItem, value: string | number) => {
    const newItems = items.map((item, i) => (i === index ? { ...item, [field]: value } : item));
    if (field === "quantity" || field === "unit_price") {
      newItems[index].total = lineTotal(newItems[index]);
    }
    setItems(newItems);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !companyId) return;

    const taxRate = Number(formData.tax_rate);
    const hasInvalidLine = items.some((item) =>
      !item.description.trim()
      || !Number.isFinite(Number(item.quantity))
      || !Number.isFinite(Number(item.unit_price))
      || Number(item.quantity) <= 0
      || Number(item.unit_price) < 0
    );
    if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100 || hasInvalidLine) {
      toast({
        title: t("common.error"),
        description: t("invoices.validationError", "Vérifiez les quantités, prix et taux de taxe."),
        variant: "destructive",
      });
      return;
    }
    const cleanItems = items.map((item) => ({ ...item, total: lineTotal(item) }));
    const totals = computeInvoiceTotals(cleanItems, taxRate);

    const invoiceData = {
      user_id: user.id,
      company_id: companyId,
      invoice_number: editingInvoice?.invoice_number || generateInvoiceNumber(),
      client_name: formData.client_name,
      client_address: formData.client_address || null,
      client_email: formData.client_email || null,
      client_phone: formData.client_phone || null,
      client_rccm: formData.client_rccm.trim() || null,
      client_ncc: formData.client_ncc.trim() || null,
      issue_date: formData.issue_date,
      due_date: formData.due_date || null,
      items: cleanItems as unknown as Json,
      subtotal: totals.subtotal,
      tax_rate: taxRate,
      tax_amount: totals.tax_amount,
      total: totals.total,
      status: formData.status,
      notes: formData.notes || null,
    };

    if (editingInvoice) {
      const { error } = await (supabase as any).from("invoices").update(invoiceData).eq("id", editingInvoice.id).eq("company_id", companyId);
      if (error) {
        toast({ title: t('common.error'), description: t('common.error'), variant: "destructive" });
      } else {
        toast({ title: t('common.success'), description: t('invoices.invoiceUpdated') });
        fetchInvoices();
        handleCloseDialog();
      }
    } else {
      const { error } = await (supabase as any).from("invoices").insert(invoiceData);
      if (error) {
        toast({ title: t('common.error'), description: t('common.error'), variant: "destructive" });
      } else {
        toast({ title: t('common.success'), description: t('invoices.invoiceCreated') });
        fetchInvoices();
        handleCloseDialog();
      }
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    const { error } = await (supabase as any).from("invoices").delete().eq("id", deleteId).eq("company_id", companyId);
    if (error) {
      toast({ title: t('common.error'), description: error.message, variant: "destructive" });
    } else {
      toast({ title: t('common.success'), description: t('invoices.invoiceDeleted') });
    }
    fetchInvoices();
    setDeleteId(null);
  };

  const handleEdit = (invoice: Invoice) => {
    setEditingInvoice(invoice);
    setFormData({
      client_name: invoice.client_name,
      client_address: invoice.client_address || "",
      client_email: invoice.client_email || "",
      client_phone: invoice.client_phone || "",
      client_rccm: invoice.client_rccm || "",
      client_ncc: invoice.client_ncc || "",
      issue_date: invoice.issue_date,
      due_date: invoice.due_date || "",
      tax_rate: String(invoice.tax_rate),
      notes: invoice.notes || "",
      status: invoice.status,
    });
    setItems(invoice.items.length > 0 ? invoice.items : [{ ...emptyItem }]);
    setDialogOpen(true);
  };

  const handleCloseDialog = () => {
    setDialogOpen(false);
    setEditingInvoice(null);
    setItems([{ ...emptyItem }]);
    setFormData(emptyForm());
  };

  const handleDownloadPDF = (invoice: Invoice) => {
    generateInvoicePDF({
      invoice_number: invoice.invoice_number,
      client_name: invoice.client_name,
      client_address: invoice.client_address || undefined,
      client_email: invoice.client_email || undefined,
      client_phone: invoice.client_phone || undefined,
      client_rccm: invoice.client_rccm || undefined,
      client_ncc: invoice.client_ncc || undefined,
      issue_date: invoice.issue_date,
      due_date: invoice.due_date || undefined,
      items: invoice.items,
      subtotal: Number(invoice.subtotal),
      tax_rate: Number(invoice.tax_rate),
      tax_amount: Number(invoice.tax_amount),
      total: Number(invoice.total),
      notes: invoice.notes || undefined,
    }, normalizeLanguage(i18n.language));
  };

  const getStatusBadge = (status: string) => {
    const variants: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
      draft: "secondary",
      sent: "default",
      paid: "default",
      overdue: "destructive",
    };
    const labels: Record<string, string> = {
      draft: t('invoices.draft'),
      sent: t('invoices.sent'),
      paid: t('invoices.paid'),
      overdue: t('invoices.overdue'),
    };
    return <Badge variant={variants[status] || "secondary"}>{labels[status] || status}</Badge>;
  };

  const totals = computeInvoiceTotals(items, parseFloat(formData.tax_rate) || 0);
  const totalRevenue = invoices.filter(i => i.status === "paid").reduce((sum, i) => sum + Number(i.total), 0);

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
        title={t('invoices.title')}
        description={t('seo.invoices')}
        path="/invoices"
      />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">{t('invoices.title')}</h1>
          <p className="text-muted-foreground text-sm sm:text-base">{t('invoices.subtitle')}</p>
        </div>
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button onClick={() => { setEditingInvoice(null); }}>
              <Plus className="mr-2 h-4 w-4" />
              {t('invoices.addInvoice')}
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{editingInvoice ? t('invoices.editInvoice') : t('invoices.newInvoice')}</DialogTitle>
            </DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>{t('invoices.clientName')} *</Label>
                  <Input value={formData.client_name} onChange={(e) => setFormData({ ...formData, client_name: e.target.value })} required />
                </div>
                <div className="space-y-2">
                  <Label>{t('invoices.clientEmail')}</Label>
                  <Input type="email" value={formData.client_email} onChange={(e) => setFormData({ ...formData, client_email: e.target.value })} />
                </div>
                <div className="space-y-2">
                  <Label>{t('invoices.clientPhone')}</Label>
                  <Input value={formData.client_phone} onChange={(e) => setFormData({ ...formData, client_phone: e.target.value })} />
                </div>
                <div className="space-y-2">
                  <Label>{t('invoices.clientRccm')}</Label>
                  <Input placeholder="CI-ABJ-2024-B-12345" value={formData.client_rccm} onChange={(e) => setFormData({ ...formData, client_rccm: e.target.value })} maxLength={50} />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label>{t('invoices.clientNcc')}</Label>
                  <Input placeholder="1234567 A" value={formData.client_ncc} onChange={(e) => setFormData({ ...formData, client_ncc: e.target.value })} maxLength={30} />
                </div>
              </div>
              <div className="space-y-2">
                <Label>{t('invoices.clientAddress')}</Label>
                <Input value={formData.client_address} onChange={(e) => setFormData({ ...formData, client_address: e.target.value })} />
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-2">
                  <Label>{t('invoices.issueDate')}</Label>
                  <Input type="date" value={formData.issue_date} onChange={(e) => setFormData({ ...formData, issue_date: e.target.value })} required />
                </div>
                <div className="space-y-2">
                  <Label>{t('invoices.dueDate')}</Label>
                  <Input type="date" value={formData.due_date} onChange={(e) => setFormData({ ...formData, due_date: e.target.value })} />
                </div>
                <div className="space-y-2">
                  <Label>{t('common.status')}</Label>
                  <Select value={formData.status} onValueChange={(v) => setFormData({ ...formData, status: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="draft">{t('invoices.draft')}</SelectItem>
                      <SelectItem value="sent">{t('invoices.sent')}</SelectItem>
                      <SelectItem value="paid">{t('invoices.paid')}</SelectItem>
                      <SelectItem value="overdue">{t('invoices.overdue')}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Items */}
              <div className="space-y-2">
                <Label>{t('invoices.items')}</Label>
                {items.map((item, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-end">
                    <div className="col-span-5">
                      {idx === 0 && <Label className="text-xs">{t('common.description')}</Label>}
                      <Input value={item.description} onChange={(e) => updateItem(idx, "description", e.target.value)} placeholder={t('common.description')} />
                    </div>
                    <div className="col-span-2">
                      {idx === 0 && <Label className="text-xs">{t('invoices.qty')}</Label>}
                      <Input type="number" min={1} value={item.quantity} onChange={(e) => updateItem(idx, "quantity", parseInt(e.target.value) || 1)} />
                    </div>
                    <div className="col-span-2">
                      {idx === 0 && <Label className="text-xs">{t('invoices.unitPrice')}</Label>}
                      <Input type="number" step="1" min={0} value={item.unit_price} onChange={(e) => updateItem(idx, "unit_price", Math.max(0, Math.round(parseFloat(e.target.value) || 0)))} />
                    </div>
                    <div className="col-span-2">
                      {idx === 0 && <Label className="text-xs">{t('common.total')}</Label>}
                      <Input value={formatFcfa(item.total)} disabled className="bg-muted" />
                    </div>
                    <div className="col-span-1">
                      <Button type="button" variant="ghost" size="icon" onClick={() => setItems(items.filter((_, i) => i !== idx))} disabled={items.length === 1}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </div>
                ))}
                <Button type="button" variant="outline" size="sm" onClick={() => setItems([...items, { ...emptyItem }])}>
                  <Plus className="mr-2 h-3 w-3" /> {t('invoices.addItem')}
                </Button>
              </div>

              {/* Tax & Totals */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>{t('invoices.taxRate')} (%)</Label>
                  <Input type="number" step="0.1" value={formData.tax_rate} onChange={(e) => setFormData({ ...formData, tax_rate: e.target.value })} />
                </div>
                <div className="space-y-1 text-right text-sm">
                  <p>{t('invoices.subtotal')}: <span className="font-medium">{formatFcfa(totals.subtotal)}</span></p>
                  <p>{t('invoices.tax')}: <span className="font-medium">{formatFcfa(totals.tax_amount)}</span></p>
                  <p className="text-lg font-bold text-primary">{t('common.total')}: {formatFcfa(totals.total)}</p>
                </div>
              </div>

              <div className="space-y-2">
                <Label>{t('common.notes')}</Label>
                <Textarea value={formData.notes} onChange={(e) => setFormData({ ...formData, notes: e.target.value })} />
              </div>

              <div className="flex gap-2">
                <Button type="submit" className="flex-1">{editingInvoice ? t('common.edit') : t('common.add')}</Button>
                <Button type="button" variant="outline" onClick={handleCloseDialog} className="flex-1">{t('common.cancel')}</Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">{t('invoices.totalInvoices')}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{invoices.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">{t('invoices.paidRevenue')}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-accent">{formatFcfa(totalRevenue)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">{t('invoices.pending')}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-warning">{invoices.filter(i => i.status === "sent" || i.status === "draft").length}</div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('invoices.invoiceNumber')}</TableHead>
                  <TableHead>{t('invoices.clientName')}</TableHead>
                  <TableHead>{t('common.date')}</TableHead>
                  <TableHead className="text-right">{t('common.total')}</TableHead>
                  <TableHead>{t('common.status')}</TableHead>
                  <TableHead className="text-right">{t('common.actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoices.length === 0 ? (
                  <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground">{t('invoices.noInvoices')}</TableCell></TableRow>
                ) : (
                  invoices.map((invoice) => (
                    <TableRow key={invoice.id}>
                      <TableCell className="font-mono text-sm">{invoice.invoice_number}</TableCell>
                      <TableCell>{invoice.client_name}</TableCell>
                      <TableCell>{format(new Date(invoice.issue_date), "dd/MM/yyyy")}</TableCell>
                      <TableCell className="text-right font-medium">{formatFcfa(Number(invoice.total))}</TableCell>
                      <TableCell>{getStatusBadge(invoice.status)}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="icon" onClick={() => handleDownloadPDF(invoice)} title="PDF">
                            <Download className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" onClick={() => handleEdit(invoice)}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" onClick={() => setDeleteId(invoice.id)}>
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
        onOpenChange={(open) => !open && setDeleteId(null)}
        title={t('common.delete')}
        description={t('invoices.deleteConfirm')}
        onConfirm={handleDelete}
        confirmText={t('common.delete')}
      />
    </div>
  );
};

export default Invoices;
