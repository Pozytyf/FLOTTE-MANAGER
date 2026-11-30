import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { formatFcfa } from "./invoiceTotals";
import type { AppLanguage } from "./i18n";

export interface InvoiceItem {
  description: string;
  quantity: number;
  unit_price: number;
  total: number;
}

export interface InvoiceData {
  invoice_number: string;
  client_name: string;
  client_address?: string;
  client_email?: string;
  client_phone?: string;
  /** Registre du Commerce et du Crédit Mobilier */
  client_rccm?: string;
  /** Numéro de Compte Contribuable (DGI) */
  client_ncc?: string;
  issue_date: string;
  due_date?: string;
  items: InvoiceItem[];
  subtotal: number;
  tax_rate: number;
  tax_amount: number;
  total: number;
  notes?: string;
  company_name?: string;
  company_address?: string;
  company_rccm?: string;
  company_ncc?: string;
  company_phone?: string;
}

export const generateInvoicePDF = (data: InvoiceData, lang: AppLanguage = "fr") => {
  const isEn = lang === "en";
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header
  doc.setFontSize(24);
  doc.setTextColor(30, 64, 175);
  doc.text(isEn ? "INVOICE" : "FACTURE", 14, 25);

  doc.setFontSize(10);
  doc.setTextColor(100, 100, 100);
  doc.text(`${isEn ? "No." : "N°"} ${data.invoice_number}`, 14, 32);

  // Company info (right side)
  doc.setFontSize(11);
  doc.setTextColor(0, 0, 0);
  const companyName = data.company_name || "VTC Manager";
  doc.text(companyName, pageWidth - 14, 20, { align: "right" });
  doc.setFontSize(9);
  doc.setTextColor(100, 100, 100);
  let companyY = 26;
  const companyLines = [
    data.company_address,
    data.company_rccm ? `RCCM : ${data.company_rccm}` : undefined,
    data.company_ncc ? `NCC : ${data.company_ncc}` : undefined,
    data.company_phone ? `${isEn ? "Phone" : "Tél"} : ${data.company_phone}` : undefined,
  ];
  for (const line of companyLines) {
    if (!line) continue;
    doc.text(line, pageWidth - 14, companyY, { align: "right" });
    companyY += 6;
  }

  // Dates
  doc.setFontSize(9);
  doc.setTextColor(80, 80, 80);
  doc.text(`${isEn ? "Issue date" : "Date d'émission"} : ${formatDate(data.issue_date, lang)}`, 14, 45);
  if (data.due_date) {
    doc.text(`${isEn ? "Due date" : "Date d'échéance"} : ${formatDate(data.due_date, lang)}`, 14, 51);
  }

  // Client box
  const clientY = 60;
  doc.setFillColor(245, 247, 250);
  doc.roundedRect(14, clientY, pageWidth - 28, 40, 3, 3, "F");

  doc.setFontSize(8);
  doc.setTextColor(100, 100, 100);
  doc.text(isEn ? "BILL TO" : "FACTURER À", 20, clientY + 7);

  doc.setFontSize(11);
  doc.setTextColor(0, 0, 0);
  doc.text(data.client_name, 20, clientY + 14);
  doc.setFontSize(9);
  doc.setTextColor(80, 80, 80);
  let clientLineY = clientY + 20;
  const clientLines = [
    data.client_address,
    [data.client_phone, data.client_email].filter(Boolean).join(" · ") || undefined,
    data.client_rccm ? `RCCM : ${data.client_rccm}` : undefined,
    data.client_ncc ? `NCC : ${data.client_ncc}` : undefined,
  ];
  for (const line of clientLines) {
    if (!line) continue;
    doc.text(line, 20, clientLineY);
    clientLineY += 5;
  }

  // Items table
  const tableY = clientY + 47;
  autoTable(doc, {
    startY: tableY,
    head: [isEn ? ["Description", "Qty", "Unit price", "Amount"] : ["Désignation", "Qté", "Prix unitaire", "Montant"]],
    body: data.items.map((item) => [
      item.description,
      item.quantity.toString(),
      formatFcfa(item.unit_price),
      formatFcfa(item.total),
    ]),
    headStyles: {
      fillColor: [30, 64, 175],
      textColor: [255, 255, 255],
      fontSize: 9,
    },
    bodyStyles: { fontSize: 9 },
    alternateRowStyles: { fillColor: [245, 247, 250] },
    columnStyles: {
      0: { cellWidth: "auto" },
      1: { cellWidth: 18, halign: "center" },
      2: { cellWidth: 40, halign: "right" },
      3: { cellWidth: 40, halign: "right" },
    },
    margin: { left: 14, right: 14 },
  });

  // Totals
  const finalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  const totalsX = pageWidth - 90;

  doc.setFontSize(9);
  doc.setTextColor(80, 80, 80);
  doc.text(isEn ? "Subtotal:" : "Total HT :", totalsX, finalY);
  doc.text(formatFcfa(data.subtotal), pageWidth - 14, finalY, { align: "right" });

  doc.text(isEn ? `Tax (${data.tax_rate}%):` : `TVA (${data.tax_rate} %) :`, totalsX, finalY + 7);
  doc.text(formatFcfa(data.tax_amount), pageWidth - 14, finalY + 7, { align: "right" });

  doc.setDrawColor(200, 200, 200);
  doc.line(totalsX, finalY + 11, pageWidth - 14, finalY + 11);

  doc.setFontSize(12);
  doc.setTextColor(30, 64, 175);
  doc.text(isEn ? "Total:" : "Total TTC :", totalsX, finalY + 18);
  doc.text(formatFcfa(data.total), pageWidth - 14, finalY + 18, { align: "right" });

  // Notes
  if (data.notes) {
    doc.setFontSize(8);
    doc.setTextColor(100, 100, 100);
    doc.text(isEn ? "Notes:" : "Notes :", 14, finalY + 30);
    doc.text(data.notes, 14, finalY + 36, { maxWidth: pageWidth - 28 });
  }

  // Footer
  const footerY = doc.internal.pageSize.getHeight() - 15;
  doc.setFontSize(7);
  doc.setTextColor(150, 150, 150);
  doc.text(
    isEn
      ? "Amounts expressed in CFA francs (FCFA) · Invoice generated by VTC Manager"
      : "Montants exprimés en francs CFA (FCFA) · Facture générée par VTC Manager",
    pageWidth / 2,
    footerY,
    { align: "center" }
  );

  doc.save(`${isEn ? "invoice" : "facture"}_${data.invoice_number}.pdf`);
};

const formatDate = (dateStr: string, lang: AppLanguage = "fr") => {
  const date = new Date(dateStr);
  return date.toLocaleDateString(lang === "en" ? "en-US" : "fr-FR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
};

export const generateInvoiceNumber = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const rand = String(Math.floor(Math.random() * 9999)).padStart(4, "0");
  return `FAC-${year}${month}-${rand}`;
};
