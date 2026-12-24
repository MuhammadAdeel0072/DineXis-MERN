import React from 'react';

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    console.error('ErrorBoundary caught an error', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh bg-charcoal flex flex-col items-center justify-center text-white p-4 sm:p-6 text-center">
          <div role="alert" className="dx-card p-6 sm:p-8 max-w-md w-full dx-modal-panel space-y-5 border-error/30">
            <h1 className="text-3xl font-serif font-black text-gold">Something went wrong</h1>
            <p className="dx-help">
              This page hit an unexpected problem. Reloading usually fixes it.
              If it keeps happening, go back to the home page and try again.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="dx-btn-primary"
              >
                Reload page
              </button>
              <a href="/" className="dx-btn-ghost">Go to home page</a>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
