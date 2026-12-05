import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  componentDidCatch(error: Error) {
    console.error('APU Music ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      let friendly = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed.error) {
          friendly = `Cloud sync permission notice (${parsed.operationType} on ${parsed.path}): ${parsed.error}`;
        }
      } catch {
        // plain string error
      }

      return (
        <div className="min-h-screen flex items-center justify-center bg-[#000000] text-[#f2f4f8] p-6">
          <div className="max-w-md w-full rounded-2xl border border-white/10 bg-[#1c1c1e] p-6 space-y-4">
            <h2 className="text-lg font-display font-semibold">Playback Session Interrupted</h2>
            <p className="text-sm text-zinc-400 leading-relaxed">{friendly}</p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="px-4 py-2.5 rounded-xl bg-[#fa243c] text-white font-semibold text-sm hover:bg-[#e11d38] transition-colors"
            >
              Reload APU Music
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
