import React from 'react';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected display error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Unhandled UI error caught by AppErrorBoundary:', error, info);
  }

  handleReload = () => {
    this.setState({ hasError: false, errorMessage: '' });
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F0E8] px-4 py-12">
        <div className="w-full max-w-md rounded-2xl border border-[#E8E2D8] bg-white p-8 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-700">
            <AlertTriangle size={22} />
          </div>
          <h1 className="text-xl font-bold text-[#0F1923]">Something went wrong</h1>
          <p className="mt-2 text-sm text-[#5A6577]">
            We hit an unexpected issue displaying this page. You can refresh or head back home.
          </p>
          {this.state.errorMessage && (
            <p className="mt-3 rounded-lg bg-[#F9F7F4] px-3 py-2 text-xs text-[#6E7A8A] break-words">
              {this.state.errorMessage}
            </p>
          )}
          <div className="mt-6 flex flex-wrap justify-center gap-2.5">
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1A3353] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#142740]"
            >
              <RefreshCw size={15} /> Reload page
            </button>
            <a
              href="/"
              className="inline-flex items-center gap-2 rounded-xl border border-[#E8E2D8] bg-white px-4 py-2.5 text-sm font-semibold text-[#1A3353] transition hover:bg-[#F9F7F4]"
            >
              <Home size={15} /> Go home
            </a>
          </div>
        </div>
      </div>
    );
  }
}

export default AppErrorBoundary;
