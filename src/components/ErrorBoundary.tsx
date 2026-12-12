import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

/**
 * Top-level error boundary. Keeps a render failure from producing a blank page
 * and gives the user a way to recover without losing the whole tab.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Keep a breadcrumb for local debugging; replace with your telemetry sink.
    if (import.meta.env.DEV) {
      // eslint-disable-next-line no-console
      console.error('RepoStitch render error:', error, info.componentStack);
    }
  }

  private reset = () => {
    this.setState({ error: null });
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="min-h-screen bg-background text-on-background flex items-center justify-center p-6">
        <div className="w-full max-w-lg rounded-lg border border-outline-strong bg-surface p-6 flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <span
              className="w-8 h-8 rounded-full bg-error/10 border border-error/40 text-error flex items-center justify-center"
              aria-hidden="true"
            >
              !
            </span>
            <h1 className="font-headline text-headline-md text-on-surface">
              Something broke on this screen
            </h1>
          </div>
          <p className="text-body-md text-on-surface-muted">
            Your local projects and keys are untouched. You can retry the screen, or reload the app
            if the problem persists.
          </p>
          <pre className="rounded bg-background/80 border border-outline p-3 overflow-x-auto font-mono text-[12px] text-error whitespace-pre-wrap">
            {error.message}
          </pre>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={this.reset}
              className="inline-flex items-center justify-center px-4 py-2 rounded bg-gradient-to-r from-primary to-secondary text-on-primary font-label text-label-lg hover:opacity-90 transition-opacity"
            >
              Try again
            </button>
            <button
              type="button"
              onClick={() => window.location.assign('/')}
              className="inline-flex items-center justify-center px-4 py-2 rounded bg-surface-elevated text-on-surface border border-outline-strong font-label text-label-lg hover:border-primary transition-colors"
            >
              Back to home
            </button>
          </div>
        </div>
      </div>
    );
  }
}
