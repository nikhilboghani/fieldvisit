import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { App } from "./app/app";

class AppErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("FieldVisit encountered an unexpected UI error.", error, info.componentStack);
  }

  render() {
    if (this.state.failed) {
      return <main className="app-error-screen">
        <h1>FieldVisit needs to reload</h1>
        <p>Something unexpected interrupted this screen. Your saved workspace data is safe.</p>
        <button className="primary" type="button" onClick={() => window.location.reload()}>Reload FieldVisit</button>
      </main>;
    }
    return this.props.children;
  }
}

const root = document.getElementById("root");
if (!root) throw new Error("FieldVisit root element is missing.");
createRoot(root).render(<AppErrorBoundary><BrowserRouter><App /></BrowserRouter></AppErrorBoundary>);
