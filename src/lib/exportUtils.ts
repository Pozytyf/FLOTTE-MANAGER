import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  format,
  parseISO,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  startOfYear,
  endOfYear,
  subDays,
} from 'date-fns';
import { fr, enUS } from 'date-fns/locale';
import { toCsv } from './csv';
import type { ProfitabilitySummary } from '@/hooks/useProfitability';
import type { AppLanguage } from './i18n';

export type PeriodFilter = 'today' | 'week' | 'month' | 'year' | 'custom';

export interface DateRange {
  start: Date;
  end: Date;
}

export function getDateRangeForPeriod(
  period: PeriodFilter,
  customStart?: string,
  customEnd?: string,
): DateRange {
  const today = new Date();

  switch (period) {
    case 'today':
      return { start: today, end: today };
    case 'week':
      return {
        start: startOfWeek(today, { weekStartsOn: 1 }),
        end: endOfWeek(today, { weekStartsOn: 1 }),
      };
    case 'month':
      return { start: startOfMonth(today), end: endOfMonth(today) };
    case 'year':
      return { start: startOfYear(today), end: endOfYear(today) };
    case 'custom':
      return {
        start: customStart ? parseISO(customStart) : subDays(today, 30),
        end: customEnd ? parseISO(customEnd) : today,
      };
    default:
      return { start: startOfMonth(today), end: endOfMonth(today) };
  }
}

export function formatDateRange(range: DateRange, lang: AppLanguage = 'fr'): string {
  const locale = lang === 'en' ? enUS : fr;
  return `${format(range.start, 'dd/MM/yyyy', { locale })} - ${format(range.end, 'dd/MM/yyyy', { locale })}`;
}

export function formatPdfCurrency(amount: number, currency = 'CFA'): string {
  const rounded = Math.round(Number(amount) || 0);
  const formatted = rounded.toLocaleString('fr-FR').replace(/[\u00a0\u202f]/g, ' ');
  return `${formatted} ${currency}`;
}

export function formatPdfInteger(value: number): string {
  return Math.round(Number(value) || 0)
    .toLocaleString('fr-FR')
    .replace(/[\u00a0\u202f]/g, ' ');
}

function safeFormatDate(dateStr: string, lang: AppLanguage = 'fr'): string {
  if (!dateStr) return '-';
  const locale = lang === 'en' ? enUS : fr;
  try {
    const parsed = dateStr.length === 10 ? parseISO(dateStr) : new Date(dateStr);
    if (Number.isNaN(parsed.getTime())) return dateStr;
    return format(parsed, 'dd/MM/yyyy', { locale });
  } catch {
    return dateStr;
  }
}

function addPdfPaginationFooter(doc: jsPDF, subtitle = 'VTC Manager', lang: AppLanguage = 'fr'): void {
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const locale = lang === 'en' ? enUS : fr;
  const timestamp = format(new Date(), 'dd/MM/yyyy HH:mm', { locale });
  const generatedLabel = lang === 'en' ? 'Generated on' : 'Généré le';

  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(120, 120, 120);
    doc.text(`${subtitle} · ${generatedLabel} ${timestamp}`, 14, pageHeight - 10);
    doc.text(`Page ${i}/${pageCount}`, pageWidth - 14, pageHeight - 10, { align: 'right' });
  }
}

function getLastTableFinalY(doc: jsPDF, fallbackY: number): number {
  const withTable = doc as unknown as { lastAutoTable?: { finalY?: number } };
  return withTable.lastAutoTable?.finalY ?? fallbackY;
}

interface ExportData {
  headers: string[];
  rows: (string | number)[][];
  title: string;
  dateRange: string;
  total?: number;
  currency?: string;
}

export function exportToCSV(data: ExportData, filename: string, lang: AppLanguage = 'fr'): void {
  const periodLabel = lang === 'en' ? 'Period' : 'Période';
  const csvContent = toCsv([
    [data.title],
    [`${periodLabel}: ${data.dateRange}`],
    [],
    data.headers,
    ...data.rows,
    [],
    ...(data.total !== undefined ? [[`Total: ${data.total} ${data.currency || 'CFA'}`]] : []),
  ]);

  const blob = new Blob(['\ufeff' + csvContent], { type: 'text/csv;charset=utf-8;' });
  downloadBlob(blob, `${filename}.csv`);
}

export function exportToPDF(data: ExportData, filename: string, lang: AppLanguage = 'fr'): void {
  const doc = new jsPDF();
  const periodPrefix = lang === 'en' ? 'Period:' : 'Période :';

  doc.setFontSize(18);
  doc.setFont('helvetica', 'bold');
  doc.text(data.title, 14, 20);

  doc.setFontSize(11);
  doc.setFont('helvetica', 'normal');
  doc.text(`${periodPrefix} ${data.dateRange}`, 14, 29);

  autoTable(doc, {
    head: [data.headers],
    body: data.rows,
    startY: 38,
    styles: {
      fontSize: 9,
      cellPadding: 3,
    },
    headStyles: {
      fillColor: [30, 64, 175],
      textColor: 255,
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [245, 247, 250],
    },
    margin: { left: 14, right: 14 },
  });

  if (data.total !== undefined) {
    const finalY = getLastTableFinalY(doc, 40);
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text(
      `Total : ${formatPdfCurrency(data.total, data.currency || 'CFA')}`,
      14,
      finalY + 14,
    );
  }

  addPdfPaginationFooter(doc, 'VTC Manager', lang);
  doc.save(`${filename}.pdf`);
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// Income-specific export helpers
export function formatIncomeForExport(
  incomes: Array<{
    date: string;
    amount: number;
    payment_method: string;
    notes?: string;
    vehicle_id?: string;
  }>,
  vehicles: Array<{ id: string; model: string; plate_number: string }>,
  dateRange: DateRange,
  lang: AppLanguage = 'fr',
): ExportData {
  const getVehicleName = (vehicleId?: string) => {
    if (!vehicleId) return '-';
    const vehicle = vehicles.find((v) => v.id === vehicleId);
    return vehicle ? `${vehicle.model} (${vehicle.plate_number})` : '-';
  };

  const paymentLabels: Record<string, string> =
    lang === 'en'
      ? {
          cash: 'Cash',
          card: 'Card',
          app: 'App',
          mobile_money: 'Mobile Money',
          other: 'Other',
        }
      : {
          cash: 'Espèces',
          card: 'Carte',
          app: 'Application',
          mobile_money: 'Mobile Money',
          other: 'Autre',
        };

  return {
    title: lang === 'en' ? 'Income Report' : 'Rapport des Recettes',
    dateRange: formatDateRange(dateRange, lang),
    headers:
      lang === 'en'
        ? ['Date', 'Amount (CFA)', 'Vehicle', 'Payment', 'Notes']
        : ['Date', 'Montant (CFA)', 'Véhicule', 'Paiement', 'Notes'],
    rows: incomes.map((income) => [
      safeFormatDate(income.date, lang),
      income.amount,
      getVehicleName(income.vehicle_id),
      paymentLabels[income.payment_method] || income.payment_method,
      income.notes || '-',
    ]),
    total: incomes.reduce((sum, i) => sum + Number(i.amount), 0),
    currency: 'CFA',
  };
}

// Expense-specific export helpers
export function formatExpenseForExport(
  expenses: Array<{
    date: string;
    category: string;
    amount: number;
    description?: string;
    vehicle_id?: string;
  }>,
  vehicles: Array<{ id: string; model: string; plate_number: string }>,
  dateRange: DateRange,
  lang: AppLanguage = 'fr',
): ExportData {
  const getVehicleName = (vehicleId?: string) => {
    if (!vehicleId) return '-';
    const vehicle = vehicles.find((v) => v.id === vehicleId);
    return vehicle ? `${vehicle.model} (${vehicle.plate_number})` : '-';
  };

  const categoryLabels: Record<string, string> =
    lang === 'en'
      ? {
          fuel: 'Fuel',
          maintenance: 'Maintenance',
          insurance: 'Insurance',
          parking: 'Parking',
          tolls: 'Tolls',
          yango: 'Yango top-up',
          other: 'Other',
        }
      : {
          fuel: 'Carburant',
          maintenance: 'Entretien',
          insurance: 'Assurance',
          parking: 'Stationnement',
          tolls: 'Péages',
          yango: 'Recharge Yango',
          other: 'Autre',
        };

  return {
    title: lang === 'en' ? 'Expenses Report' : 'Rapport des Dépenses',
    dateRange: formatDateRange(dateRange, lang),
    headers:
      lang === 'en'
        ? ['Date', 'Category', 'Vehicle', 'Amount (CFA)', 'Description']
        : ['Date', 'Catégorie', 'Véhicule', 'Montant (CFA)', 'Description'],
    rows: expenses.map((expense) => [
      safeFormatDate(expense.date, lang),
      categoryLabels[expense.category.toLowerCase()] || expense.category,
      getVehicleName(expense.vehicle_id),
      expense.amount,
      expense.description || '-',
    ]),
    total: expenses.reduce((sum, e) => sum + Number(e.amount), 0),
    currency: 'CFA',
  };
}

// ---------------- Profitability PDF Export ----------------

export function exportProfitabilityPDF(
  summary: ProfitabilitySummary,
  options?: { periodLabel?: string; currency?: string; generatedBy?: string; lang?: AppLanguage },
): void {
  const lang: AppLanguage = options?.lang ?? 'fr';
  const isEn = lang === 'en';
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  const currency = options?.currency || 'CFA';
  const periodLabel = options?.periodLabel || (isEn ? 'Last 3 months' : '3 derniers mois');

  doc.setFontSize(20);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(isEn ? 'VTC Profitability Report' : 'Rapport de Rentabilité VTC', 14, 20);

  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(90, 90, 90);
  doc.text(`${isEn ? 'Period analyzed:' : 'Période analysée :'} ${periodLabel}`, 14, 28);
  if (options?.generatedBy) {
    doc.text(`${isEn ? 'Generated by:' : 'Édité par :'} ${options.generatedBy}`, pageWidth - 14, 28, { align: 'right' });
  }

  // Global summary KPI table
  autoTable(doc, {
    startY: 35,
    head: [
      isEn
        ? ['Financial metric', 'Value', 'Activity metric', 'Value']
        : ['Indicateur financier', 'Valeur', 'Indicateur activité', 'Valeur'],
    ],
    body: [
      [
        isEn ? 'Total revenue' : 'Recettes totales',
        formatPdfCurrency(summary.totalRevenue, currency),
        isEn ? "Today's profit" : 'Profit du jour',
        formatPdfCurrency(summary.todayProfit, currency),
      ],
      [
        isEn ? 'Total expenses' : 'Dépenses totales',
        formatPdfCurrency(summary.totalExpenses, currency),
        isEn ? 'Monthly profit' : 'Profit ce mois',
        formatPdfCurrency(summary.monthProfit, currency),
      ],
      [
        isEn ? 'Overall net profit' : 'Bénéfice net global',
        formatPdfCurrency(summary.netProfit, currency),
        isEn ? 'Profit margin' : 'Marge bénéficiaire',
        `${summary.profitMargin.toFixed(1)} %`,
      ],
      [
        isEn ? 'Top vehicle' : 'Meilleur véhicule',
        summary.bestVehicle
          ? `${summary.bestVehicle.model} (${summary.bestVehicle.plateNumber})`
          : 'N/A',
        isEn ? 'Top vehicle profit' : 'Profit meilleur véhicule',
        summary.bestVehicle ? formatPdfCurrency(summary.bestVehicle.profit, currency) : '-',
      ],
    ],
    headStyles: { fillColor: [30, 64, 175], textColor: 255, fontSize: 9 },
    bodyStyles: { fontSize: 9 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      1: { halign: 'right', fontStyle: 'bold' },
      3: { halign: 'right', fontStyle: 'bold' },
    },
    margin: { left: 14, right: 14 },
  });

  let nextY = getLastTableFinalY(doc, 75) + 12;

  // Vehicles profitability breakdown
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(isEn ? 'Detailed vehicle profitability' : 'Rentabilité détaillée par véhicule', 14, nextY);

  const statusLabels: Record<string, string> = isEn
    ? { profitable: 'Profitable', low: 'Low', loss: 'Loss' }
    : { profitable: 'Rentable', low: 'Faible', loss: 'Perte' };

  autoTable(doc, {
    startY: nextY + 4,
    head: [
      isEn
        ? ['Vehicle', 'Plate', 'Revenue', 'Expenses', 'Maint.', 'Cost/km', 'Net profit', 'Margin', 'Status']
        : ['Véhicule', 'Plaque', 'Recettes', 'Dépenses', 'Entretien', 'Coût/km', 'Bénéfice net', 'Marge', 'Statut'],
    ],
    body:
      summary.vehicles.length > 0
        ? summary.vehicles.map((v) => [
            v.model,
            v.plateNumber,
            formatPdfInteger(v.totalRevenue),
            formatPdfInteger(v.totalExpenses),
            formatPdfInteger(v.maintenanceCosts),
            `${Math.round(v.costPerKm)}`,
            formatPdfInteger(v.profit),
            `${v.profitMargin.toFixed(1)}%`,
            statusLabels[v.status] || v.status,
          ])
        : [[isEn ? 'No vehicles registered' : 'Aucun véhicule enregistré', '-', '0', '0', '0', '0', '0', '0%', '-']],
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 8 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right', fontStyle: 'bold' },
      7: { halign: 'right' },
    },
    margin: { left: 14, right: 14 },
  });

  nextY = getLastTableFinalY(doc, nextY + 25) + 12;
  if (nextY > doc.internal.pageSize.getHeight() - 45) {
    doc.addPage();
    nextY = 20;
  }

  // Driver performance breakdown
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(isEn ? 'Driver accounting performance' : 'Performance comptable des conducteurs', 14, nextY);

  const perfLabels: Record<string, string> = isEn
    ? { excellent: 'Excellent', average: 'Average', poor: 'Needs improvement' }
    : { excellent: 'Excellent', average: 'Moyen', poor: 'À améliorer' };

  const sortedDrivers = [...summary.drivers].sort((a, b) => b.totalRevenue - a.totalRevenue);

  autoTable(doc, {
    startY: nextY + 4,
    head: [
      isEn
        ? ['#', 'Driver', 'Shifts', 'Distance (km)', 'Avg/shift', 'Generated revenue', 'Level']
        : ['#', 'Conducteur', 'Shifts', 'Distance (km)', 'Moy./shift', 'Recettes générées', 'Niveau'],
    ],
    body:
      sortedDrivers.length > 0
        ? sortedDrivers.map((d, idx) => [
            idx + 1,
            `${d.firstName} ${d.lastName}`,
            d.shiftCount,
            formatPdfInteger(d.totalKm),
            formatPdfCurrency(d.avgRevenuePerShift, currency),
            formatPdfCurrency(d.totalRevenue, currency),
            perfLabels[d.performanceLevel] || d.performanceLevel,
          ])
        : [['-', isEn ? 'No drivers registered' : 'Aucun conducteur enregistré', '0', '0', `0 ${currency}`, `0 ${currency}`, '-']],
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right', fontStyle: 'bold' },
    },
    margin: { left: 14, right: 14 },
  });

  addPdfPaginationFooter(
    doc,
    isEn ? `VTC Manager · Amounts in ${currency}` : `VTC Manager · Montants en ${currency}`,
    lang,
  );
  doc.save(`${isEn ? 'vtc_profitability' : 'rentabilite_vtc'}_${format(new Date(), 'yyyy-MM-dd')}.pdf`);
}

// ---------------- Monthly Driver / Activity Accounting PDF Export ----------------

export interface MonthlyShiftRow {
  id: string;
  start_time: string;
  end_time?: string | null;
  start_mileage: number;
  end_mileage?: number | null;
  total_revenue: number;
  fuel_cost: number;
  status: string;
  vehicle_id?: string | null;
  driver_id?: string | null;
  notes?: string | null;
}

export interface MonthlyIncomeRow {
  id: string;
  date: string;
  amount: number;
  payment_method?: string | null;
  vehicle_id?: string | null;
  shift_id?: string | null;
  notes?: string | null;
}

export interface MonthlyExpenseRow {
  id: string;
  date: string;
  amount: number;
  category: string;
  vehicle_id?: string | null;
  shift_id?: string | null;
  description?: string | null;
}

export interface MonthlyActivityPdfInput {
  month: string; // yyyy-MM
  monthLabel: string;
  ownerLabel?: string;
  driverLabel?: string;
  shifts: MonthlyShiftRow[];
  incomes: MonthlyIncomeRow[];
  expenses: MonthlyExpenseRow[];
  vehicles: Array<{ id: string; model: string; plate_number: string }>;
  currency?: string;
  lang?: AppLanguage;
}

export interface MonthlyCategorySummary {
  category: string;
  label: string;
  count: number;
  amount: number;
  sharePercent: number;
}

export interface MonthlyDailySummaryRow {
  date: string;
  shiftsCount: number;
  distanceKm: number;
  revenue: number;
  expenses: number;
  net: number;
}

export interface MonthlyActivityReport {
  month: string;
  monthLabel: string;
  totalRevenue: number;
  shiftRevenue: number;
  standaloneIncomeRevenue: number;
  totalExpenses: number;
  shiftFuelCost: number;
  standaloneExpensesTotal: number;
  netProfit: number;
  shiftCount: number;
  totalKm: number;
  avgRevenuePerShift: number;
  revenuePerKm: number;
  categoryBreakdown: MonthlyCategorySummary[];
  dailyRows: MonthlyDailySummaryRow[];
  sortedShifts: MonthlyShiftRow[];
}

const EXPENSE_CATEGORY_LABELS: Record<AppLanguage, Record<string, string>> = {
  fr: {
    fuel: 'Carburant',
    carburant: 'Carburant',
    maintenance: 'Entretien',
    entretien: 'Entretien',
    insurance: 'Assurance',
    assurance: 'Assurance',
    parking: 'Stationnement',
    stationnement: 'Stationnement',
    tolls: 'Péages',
    péages: 'Péages',
    péage: 'Péages',
    yango: 'Recharge Yango',
    'recharge yango': 'Recharge Yango',
    other: 'Autre',
    autre: 'Autre',
  },
  en: {
    fuel: 'Fuel',
    carburant: 'Fuel',
    maintenance: 'Maintenance',
    entretien: 'Maintenance',
    insurance: 'Insurance',
    assurance: 'Insurance',
    parking: 'Parking',
    stationnement: 'Parking',
    tolls: 'Tolls',
    péages: 'Tolls',
    péage: 'Tolls',
    yango: 'Yango top-up',
    'recharge yango': 'Yango top-up',
    other: 'Other',
    autre: 'Other',
  },
};

export function buildMonthlyActivityReport(
  input: MonthlyActivityPdfInput,
): MonthlyActivityReport {
  const lang: AppLanguage = input.lang ?? 'fr';
  const categoryLabelMap = EXPENSE_CATEGORY_LABELS[lang];
  const completedOrAllShifts = [...input.shifts].sort((a, b) =>
    a.start_time.localeCompare(b.start_time),
  );

  // Deduplicate shift-generated income/fuel entries when both shifts and linked incomes/expenses exist
  const shiftIds = new Set(completedOrAllShifts.map((s) => s.id));

  const shiftRevenue = completedOrAllShifts.reduce(
    (sum, s) => sum + Number(s.total_revenue || 0),
    0,
  );
  const standaloneIncomes = input.incomes.filter(
    (i) => !i.shift_id || !shiftIds.has(i.shift_id),
  );
  const standaloneIncomeRevenue = standaloneIncomes.reduce(
    (sum, i) => sum + Number(i.amount || 0),
    0,
  );
  const totalRevenue = shiftRevenue + standaloneIncomeRevenue;

  const shiftFuelCost = completedOrAllShifts.reduce(
    (sum, s) => sum + Number(s.fuel_cost || 0),
    0,
  );
  const standaloneExpenses = input.expenses.filter(
    (e) => !e.shift_id || !shiftIds.has(e.shift_id),
  );
  const standaloneExpensesTotal = standaloneExpenses.reduce(
    (sum, e) => sum + Number(e.amount || 0),
    0,
  );
  const totalExpenses = shiftFuelCost + standaloneExpensesTotal;
  const netProfit = totalRevenue - totalExpenses;

  const totalKm = completedOrAllShifts.reduce((sum, s) => {
    if (s.end_mileage != null && s.start_mileage != null) {
      return sum + Math.max(0, Number(s.end_mileage) - Number(s.start_mileage));
    }
    return sum;
  }, 0);

  const shiftCount = completedOrAllShifts.length;
  const avgRevenuePerShift = shiftCount > 0 ? shiftRevenue / shiftCount : 0;
  const revenuePerKm = totalKm > 0 ? totalRevenue / totalKm : 0;

  // Expense breakdown combining shift fuel + standalone categorized expenses
  const categoryTotals = new Map<string, { count: number; amount: number }>();
  if (shiftFuelCost > 0) {
    const fuelShiftsCount = completedOrAllShifts.filter((s) => Number(s.fuel_cost || 0) > 0).length;
    categoryTotals.set('fuel', { count: fuelShiftsCount, amount: shiftFuelCost });
  }
  for (const exp of standaloneExpenses) {
    const key = (exp.category || 'other').toLowerCase();
    const prev = categoryTotals.get(key) ?? { count: 0, amount: 0 };
    categoryTotals.set(key, {
      count: prev.count + 1,
      amount: prev.amount + Number(exp.amount || 0),
    });
  }

  const categoryBreakdown: MonthlyCategorySummary[] = Array.from(categoryTotals.entries())
    .map(([category, info]) => ({
      category,
      label: categoryLabelMap[category] || category,
      count: info.count,
      amount: info.amount,
      sharePercent: totalExpenses > 0 ? (info.amount / totalExpenses) * 100 : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  // Daily aggregation
  const dailyMap = new Map<string, MonthlyDailySummaryRow>();
  const ensureDay = (dateStr: string): MonthlyDailySummaryRow => {
    const key = dateStr.slice(0, 10);
    const existing = dailyMap.get(key);
    if (existing) return existing;
    const row: MonthlyDailySummaryRow = {
      date: key,
      shiftsCount: 0,
      distanceKm: 0,
      revenue: 0,
      expenses: 0,
      net: 0,
    };
    dailyMap.set(key, row);
    return row;
  };

  for (const shift of completedOrAllShifts) {
    const dayKey = (shift.end_time || shift.start_time).slice(0, 10);
    const row = ensureDay(dayKey);
    row.shiftsCount += 1;
    row.distanceKm +=
      shift.end_mileage != null ? Math.max(0, shift.end_mileage - shift.start_mileage) : 0;
    row.revenue += Number(shift.total_revenue || 0);
    row.expenses += Number(shift.fuel_cost || 0);
  }
  for (const inc of standaloneIncomes) {
    const row = ensureDay(inc.date);
    row.revenue += Number(inc.amount || 0);
  }
  for (const exp of standaloneExpenses) {
    const row = ensureDay(exp.date);
    row.expenses += Number(exp.amount || 0);
  }

  const dailyRows = Array.from(dailyMap.values())
    .map((row) => ({ ...row, net: row.revenue - row.expenses }))
    .sort((a, b) => a.date.localeCompare(b.date));

  return {
    month: input.month,
    monthLabel: input.monthLabel,
    totalRevenue,
    shiftRevenue,
    standaloneIncomeRevenue,
    totalExpenses,
    shiftFuelCost,
    standaloneExpensesTotal,
    netProfit,
    shiftCount,
    totalKm,
    avgRevenuePerShift,
    revenuePerKm,
    categoryBreakdown,
    dailyRows,
    sortedShifts: completedOrAllShifts,
  };
}

export function exportMonthlyActivityPDF(input: MonthlyActivityPdfInput): void {
  const lang: AppLanguage = input.lang ?? 'fr';
  const isEn = lang === 'en';
  const report = buildMonthlyActivityReport(input);
  const currency = input.currency || 'CFA';
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();

  const getVehicleLabel = (vehicleId?: string | null) => {
    if (!vehicleId) return '-';
    const found = input.vehicles.find((v) => v.id === vehicleId);
    return found ? `${found.model} (${found.plate_number})` : '-';
  };

  // Document Header
  doc.setFontSize(18);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(isEn ? 'Monthly Activity Report' : "Rapport d'Activité Mensuel", 14, 20);

  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(90, 90, 90);
  doc.text(
    isEn
      ? `Accounting statement · Period: ${report.monthLabel}`
      : `Relevé comptable · Période : ${report.monthLabel}`,
    14,
    27,
  );
  if (input.driverLabel) {
    doc.text(`${isEn ? 'Driver:' : 'Conducteur :'} ${input.driverLabel}`, 14, 33);
  }
  if (input.ownerLabel) {
    doc.text(`${isEn ? 'Account:' : 'Compte :'} ${input.ownerLabel}`, pageWidth - 14, 27, { align: 'right' });
  }

  // Section 1: Accounting summary table
  autoTable(doc, {
    startY: input.driverLabel ? 39 : 34,
    head: [
      isEn
        ? ['Monthly accounting summary', 'Amount / Value', 'Activity metric', 'Value']
        : ['Synthèse comptable du mois', 'Montant / Valeur', 'Indicateur activité', 'Valeur'],
    ],
    body: [
      [
        isEn ? 'Total gross revenue' : 'Recettes brutes totales',
        formatPdfCurrency(report.totalRevenue, currency),
        isEn ? 'Recorded shifts' : 'Shifts enregistrés',
        String(report.shiftCount),
      ],
      [
        isEn ? 'Total expenses' : 'Dépenses totales',
        formatPdfCurrency(report.totalExpenses, currency),
        isEn ? 'Distance driven' : 'Distance parcourue',
        `${formatPdfInteger(report.totalKm)} km`,
      ],
      [
        isEn ? 'Fuel share (shifts)' : 'Dont carburant (shifts)',
        formatPdfCurrency(report.shiftFuelCost, currency),
        isEn ? 'Average per shift' : 'Moyenne par shift',
        formatPdfCurrency(report.avgRevenuePerShift, currency),
      ],
      [
        isEn ? 'Net accounting result' : 'Résultat net comptable',
        formatPdfCurrency(report.netProfit, currency),
        isEn ? 'Revenue per km' : 'Recette par km',
        `${formatPdfInteger(report.revenuePerKm)} ${currency}/km`,
      ],
    ],
    headStyles: { fillColor: [30, 64, 175], textColor: 255, fontSize: 9 },
    bodyStyles: { fontSize: 9 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      1: { halign: 'right', fontStyle: 'bold' },
      3: { halign: 'right', fontStyle: 'bold' },
    },
    margin: { left: 14, right: 14 },
  });

  let nextY = getLastTableFinalY(doc, 76) + 10;

  // Section 2: Expense categories breakdown
  if (report.categoryBreakdown.length > 0) {
    doc.setFontSize(11.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(isEn ? 'Expenses by category' : 'Ventilation des dépenses par catégorie', 14, nextY);

    autoTable(doc, {
      startY: nextY + 4,
      head: [
        isEn
          ? ['Category', 'Operations', `Amount (${currency})`, 'Share (%)']
          : ['Catégorie', 'Opérations', `Montant (${currency})`, 'Part (%)'],
      ],
      body: report.categoryBreakdown.map((cat) => [
        cat.label,
        cat.count,
        formatPdfInteger(cat.amount),
        `${cat.sharePercent.toFixed(1)} %`,
      ]),
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8.5 },
      bodyStyles: { fontSize: 8.5 },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right', fontStyle: 'bold' },
        3: { halign: 'right' },
      },
      margin: { left: 14, right: 14 },
    });

    nextY = getLastTableFinalY(doc, nextY + 25) + 10;
  }

  // Section 3: Shifts journal
  if (report.sortedShifts.length > 0) {
    if (nextY > doc.internal.pageSize.getHeight() - 50) {
      doc.addPage();
      nextY = 20;
    }
    doc.setFontSize(11.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(isEn ? 'Monthly shifts log' : 'Journal des shifts du mois', 14, nextY);

    autoTable(doc, {
      startY: nextY + 4,
      head: [
        isEn
          ? ['Date', 'Vehicle', 'Start km', 'End km', 'Dist.', `Revenue (${currency})`, `Fuel (${currency})`, `Net (${currency})`]
          : ['Date', 'Véhicule', 'Km dép.', 'Km arr.', 'Dist.', `Recettes (${currency})`, `Carburant (${currency})`, `Net (${currency})`],
      ],
      body: report.sortedShifts.map((s) => {
        const km =
          s.end_mileage != null ? Math.max(0, s.end_mileage - s.start_mileage) : 0;
        const net = Number(s.total_revenue || 0) - Number(s.fuel_cost || 0);
        return [
          safeFormatDate(s.end_time || s.start_time, lang),
          getVehicleLabel(s.vehicle_id),
          formatPdfInteger(s.start_mileage),
          s.end_mileage != null ? formatPdfInteger(s.end_mileage) : '-',
          `${formatPdfInteger(km)} km`,
          formatPdfInteger(s.total_revenue),
          formatPdfInteger(s.fuel_cost),
          formatPdfInteger(net),
        ];
      }),
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8 },
      bodyStyles: { fontSize: 8 },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right' },
        7: { halign: 'right', fontStyle: 'bold' },
      },
      margin: { left: 14, right: 14 },
    });

    nextY = getLastTableFinalY(doc, nextY + 25) + 10;
  }

  // Section 4: Daily accounting summary
  if (nextY > doc.internal.pageSize.getHeight() - 50) {
    doc.addPage();
    nextY = 20;
  }
  doc.setFontSize(11.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(isEn ? 'Daily accounting summary' : 'Récapitulatif journalier comptable', 14, nextY);

  autoTable(doc, {
    startY: nextY + 4,
    head: [
      isEn
        ? ['Date', 'Shifts', 'Distance', `Revenue (${currency})`, `Expenses (${currency})`, `Net result (${currency})`]
        : ['Date', 'Shifts', 'Distance', `Recettes (${currency})`, `Dépenses (${currency})`, `Résultat net (${currency})`],
    ],
    body:
      report.dailyRows.length > 0
        ? report.dailyRows.map((d) => [
            safeFormatDate(d.date, lang),
            d.shiftsCount,
            `${formatPdfInteger(d.distanceKm)} km`,
            formatPdfInteger(d.revenue),
            formatPdfInteger(d.expenses),
            formatPdfInteger(d.net),
          ])
        : [[isEn ? 'No entries for this month' : 'Aucune écriture sur ce mois', '0', '0 km', '0', '0', '0']],
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right', fontStyle: 'bold' },
    },
    margin: { left: 14, right: 14 },
  });

  addPdfPaginationFooter(
    doc,
    isEn ? `VTC Manager · Accounting statement (${currency})` : `VTC Manager · Document comptable (${currency})`,
    lang,
  );
  doc.save(`${isEn ? 'activity_report' : 'rapport_activite'}_${input.month}.pdf`);
}
