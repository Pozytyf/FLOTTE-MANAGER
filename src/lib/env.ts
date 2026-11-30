/** Public (browser-safe) variables the app cannot start without. */
export const REQUIRED_PUBLIC_ENV = ["VITE_SUPABASE_URL", "VITE_SUPABASE_PUBLISHABLE_KEY"] as const;

export function findMissingEnv(env: Record<string, unknown>): string[] {
  return REQUIRED_PUBLIC_ENV.filter((name) => {
    const value = env[name];
    return typeof value !== "string" || value.trim().length === 0;
  });
}
