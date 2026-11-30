export function isExactCinetPayAmount(expected: unknown, received: unknown): boolean {
  const expectedAmount = typeof expected === "number" ? expected : Number(expected);
  const receivedAmount = typeof received === "number" ? received : Number(received);
  return Number.isSafeInteger(expectedAmount)
    && Number.isSafeInteger(receivedAmount)
    && expectedAmount > 0
    && receivedAmount === expectedAmount;
}

export function isValidCinetPayTransactionId(value: unknown): value is string {
  return typeof value === "string" && /^VTC\d{10,32}$/.test(value);
}
