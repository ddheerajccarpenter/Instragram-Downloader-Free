import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';
import { Surface } from './Surface';
import { Button } from './Button';

type State = {
  hasError: boolean;
};

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Keep error logging free of private user URLs or credentials.
    document.title = '500 Internal Error — InstaVault';
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center px-4 py-12 text-center">
        <Surface className="w-full max-w-md p-6 sm:p-8">
          <p className="font-mono text-xs tabular-nums text-[var(--ink-subtle)]">Error 500</p>
          <h1 className="mt-2 text-balance text-xl font-semibold text-[var(--ink)]">
            Something went wrong
          </h1>
          <p className="mt-2 text-pretty text-sm text-[var(--ink-muted)]">
            An unexpected error interrupted this screen. Reloading will restore your session.
          </p>
          <div className="mt-6 flex justify-center gap-2">
            <Button variant="primary" size="sm" onClick={() => window.location.reload()}>
              <RefreshCw className="size-3.5" />
              <span>Reload app</span>
            </Button>
          </div>
        </Surface>
      </div>
    );
  }
}
