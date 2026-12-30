import { Component, ErrorInfo, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { shouldReloadAfterChunkFailure } from "@/lib/buildUpdate";

const AlertTriangleIcon = () => (
  <svg className="w-12 h-12 text-destructive mx-auto mb-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden="true">
    <path d="m21.73 18-8-14a2 2 0 0 0-3.46 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" />
    <path d="M12 9v4" />
    <path d="M12 17h.01" />
  </svg>
);

const RefreshIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M3 12a9 9 0 0 1 15-6.7L21 8" />
    <path d="M21 3v5h-5" />
    <path d="M21 12a9 9 0 0 1-15 6.7L3 16" />
    <path d="M3 21v-5h5" />
  </svg>
);

/**
 * After a publish, a tab/document served from cache points at hashed
 * lazy chunks that no longer exist. The dynamic import then throws
 * ("Failed to fetch dynamically imported module", 30.12.2026 on the
 * Sorlea sale page right after two publishes) and the whole page fell
 * into this boundary. That error proves a stale document, not a broken
 * page: reload once through a cache-busting URL, time-boxed so a real
 * outage cannot loop.
 */
export function isChunkLoadError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed|loading chunk [\w-]+ failed|chunkloaderror/i.test(message);
}

const CHUNK_RELOAD_KEY = "chunk-failure-reloaded-at";

function reloadOnceAfterChunkFailure(): boolean {
  let already: string | null = null;
  try { already = window.sessionStorage.getItem(CHUNK_RELOAD_KEY); } catch { already = null; }
  if (!shouldReloadAfterChunkFailure(already)) return false;
  try { window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now())); } catch { /* reload anyway */ }
  const url = new URL(window.location.href);
  url.searchParams.set("build-reload", `chunk-${Date.now()}`);
  window.location.replace(url.toString());
  return true;
}

interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
  resetKey?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("ErrorBoundary caught:", error, errorInfo);
    if (isChunkLoadError(error)) reloadOnceAfterChunkFailure();
  }

  componentDidUpdate(previousProps: ErrorBoundaryProps) {
    if (previousProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.handleReset();
    }
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;

      return (
        <div className="min-h-[60vh] flex items-center justify-center bg-background px-6">
          <div className="text-center max-w-md">
            <AlertTriangleIcon />
            <h2 className="text-2xl font-serif font-bold text-foreground mb-2">
              Ceva nu a mers bine
            </h2>
            <p className="text-muted-foreground mb-6">
              A apărut o eroare neașteptată. Încearcă să reîncarci pagina.
            </p>
            <div className="flex flex-wrap gap-3 justify-center">
              <Button variant="outline" onClick={this.handleReset} className="min-h-12">
                Încearcă din nou
              </Button>
              <Button onClick={this.handleReload} className="min-h-12 gap-2">
                <RefreshIcon />
                Reîncarcă pagina
              </Button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
