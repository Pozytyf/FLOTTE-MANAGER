import { describe, expect, it } from "vitest";
import { i18nResources } from "./i18n";

function collectLeafKeys(obj: Record<string, unknown>, prefix = ""): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      keys.push(...collectLeafKeys(v as Record<string, unknown>, path));
    } else {
      keys.push(path);
    }
  }
  return keys.sort();
}

describe("i18n translation parity", () => {
  it("ensures French and English dictionaries define the exact same translation keys", () => {
    const frKeys = collectLeafKeys(i18nResources.fr.translation as Record<string, unknown>);
    const enKeys = collectLeafKeys(i18nResources.en.translation as Record<string, unknown>);

    expect(frKeys.length).toBeGreaterThan(200);
    expect(frKeys).toEqual(enKeys);
  });
});
