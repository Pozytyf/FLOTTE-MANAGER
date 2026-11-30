/**
 * Invoice amounts for Côte d'Ivoire: the CFA franc (XOF) has no subunit, so
 * every amount is a whole number of FCFA.
 */

export interface InvoiceLine {
  quantity: number;
  unit_price: number;
}

/** Standard VAT rate in Côte d'Ivoire. */
export const DEFAULT_CI_TAX_RATE = 18;

export const roundFcfa = (value: number): number => (Number.isFinite(value) ? Math.round(value) : 0);

export function lineTotal(line: InvoiceLine): number {
  return roundFcfa(Number(line.quantity) * Number(line.unit_price));
}

export function computeInvoiceTotals(lines: InvoiceLine[], taxRate: number) {
  const subtotal = lines.reduce((sum, line) => sum + lineTotal(line), 0);
  const rate = Number.isFinite(taxRate) && taxRate >= 0 ? taxRate : 0;
  const tax_amount = roundFcfa((subtotal * rate) / 100);
  return { subtotal, tax_amount, total: subtotal + tax_amount };
}

/**
 * "1 234 567 FCFA". Uses a plain space as thousands separator: the PDF font
 * cannot draw the narrow no-break space produced by toLocaleString("fr-FR").
 */
export function formatFcfa(value: number): string {
  const rounded = roundFcfa(value);
  const digits = String(Math.abs(rounded)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${rounded < 0 ? "-" : ""}${digits} FCFA`;
}
