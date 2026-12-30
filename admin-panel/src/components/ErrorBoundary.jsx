import React from 'react';
import { AlertTriangle } from 'lucide-react';

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('ErrorBoundary caught an error', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh bg-page flex flex-col items-center justify-center px-4 py-6 text-center">
          <span className="w-16 h-16 bg-danger-bg text-danger rounded-full flex items-center justify-center mb-6"><AlertTriangle className="w-7 h-7" aria-hidden="true" /></span>
          <h1 className="dx-title mb-3">Something went wrong</h1>
          <p className="text-soft mb-6 max-w-md">This page stopped working. Load it again; what you saved is safe.</p>
          <pre className="bg-tint p-4 rounded-2xl text-sm text-soft text-left overflow-auto w-full max-w-2xl mb-8 whitespace-pre-wrap break-words">{this.state.error?.message}</pre>
          <button type="button" onClick={() => window.location.reload()} className="dx-btn-primary">Load again</button>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
