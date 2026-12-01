import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: "",
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || "Unexpected rendering error",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("Application ErrorBoundary caught an error:", error, info);
  }

  private handleReload = () => {
    if (typeof window !== "undefined") {
      window.location.reload();
    }
  };

  private handleReset = () => {
    this.setState({ hasError: false, message: "" });
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isEn =
      typeof document !== "undefined" &&
      document.documentElement.lang?.toLowerCase().startsWith("en");

    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6 text-foreground">
        <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-lg space-y-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-destructive/10 text-destructive">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold">
                {isEn ? "An error occurred" : "Une erreur est survenue"}
              </h1>
              <p className="text-xs text-muted-foreground">VTC Manager</p>
            </div>
          </div>

          <p className="text-sm text-muted-foreground">
            {isEn
              ? "The interface encountered an unexpected error. You can try again or reload the page."
              : "L'interface a rencontré une erreur inattendue. Vous pouvez réessayer ou recharger la page."}
          </p>

          {this.state.message && (
            <div className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground break-words">
              {this.state.message}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              <RotateCcw className="h-4 w-4" />
              {isEn ? "Reload page" : "Recharger la page"}
            </button>
            <button
              type="button"
              onClick={this.handleReset}
              className="inline-flex items-center justify-center rounded-md border border-border bg-background px-4 py-2 text-sm font-medium hover:bg-muted"
            >
              {isEn ? "Try again" : "Réessayer"}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
