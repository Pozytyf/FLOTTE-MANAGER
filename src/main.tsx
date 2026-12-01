import { createRoot } from "react-dom/client";
import { HelmetProvider } from "react-helmet-async";
import "./index.css";
import "./lib/i18n";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { findMissingEnv } from "./lib/env";

// Tier 1: Global Google Maps JS auth & quota detection
declare global {
  interface Window {
    gm_authFailure?: () => void;
  }
}

window.gm_authFailure = () => {
  window.dispatchEvent(new CustomEvent("gmp-quota-exceeded"));
};

const origConsoleError = console.error.bind(console);
console.error = (...args: unknown[]) => {
  origConsoleError(...args);
  if (
    args.some(
      (a) =>
        typeof a === "string" &&
        (a.includes("OverQuotaMapError") || a.includes("QuotaExceededError"))
    )
  ) {
    window.dispatchEvent(new CustomEvent("gmp-quota-exceeded"));
  }
};

// Ensure stale dev service workers cannot serve outdated cached chunks during development
if (import.meta.env.DEV && "serviceWorker" in navigator) {
  void navigator.serviceWorker
    .getRegistrations()
    .then((regs) => Promise.all(regs.map((r) => r.unregister())))
    .catch(() => undefined);
}

const rootEl = document.getElementById("root")!;
const root = createRoot(rootEl);

function renderStartupError(message: string) {
  const isEn = document.documentElement.lang?.toLowerCase().startsWith("en");
  root.render(
    <div className="flex min-h-screen items-center justify-center bg-background p-6 text-foreground">
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-lg space-y-4">
        <h1 className="text-lg font-bold">
          {isEn ? "Unable to start VTC Manager" : "Impossible de démarrer VTC Manager"}
        </h1>
        <p className="text-sm text-muted-foreground">{message}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          {isEn ? "Reload page" : "Recharger la page"}
        </button>
      </div>
    </div>
  );
}

async function bootstrap() {
  const missingEnv = findMissingEnv(import.meta.env);
  if (missingEnv.length > 0) {
    renderStartupError(
      `Configuration manquante / Missing environment configuration: ${missingEnv.join(", ")}`
    );
    return;
  }

  try {
    const { default: App } = await import("./App.tsx");
    root.render(
      <ErrorBoundary>
        <HelmetProvider>
          <App />
        </HelmetProvider>
      </ErrorBoundary>
    );
  } catch (error) {
    console.error("Failed to initialize application:", error);
    renderStartupError(
      error instanceof Error ? error.message : "Erreur de chargement de l'application."
    );
  }
}

void bootstrap();
