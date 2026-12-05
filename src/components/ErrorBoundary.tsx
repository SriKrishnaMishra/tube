import { Component, ErrorInfo, ReactNode } from 'react';
import { RotateCcw, ShieldAlert } from 'lucide-react';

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
    message: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected rendering error.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[DevTube ErrorBoundary]', error, info);
  }

  handleRecover = () => {
    this.setState({ hasError: false, message: '' });
  };

  handleHardReload = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#09090b] text-white flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-3xl border border-white/10 bg-[#111118] p-6 text-center space-y-4 shadow-2xl">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center mx-auto text-rose-400">
              <ShieldAlert size={22} />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-base font-bold">Something paused unexpectedly</h2>
              <p className="text-xs text-zinc-400 break-words">{this.state.message}</p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                onClick={this.handleRecover}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold cursor-pointer"
              >
                Try Again
              </button>
              <button
                onClick={this.handleHardReload}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw size={13} />
                <span>Reload DevTube</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
