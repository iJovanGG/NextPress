"use client";

import { Component, type ReactNode } from "react";

type Props = {
  // A node, or a function of the error. Only a client caller can pass a function.
  fallback: ReactNode | ((error: Error) => ReactNode);
  // A new key clears the caught error and renders the children again.
  resetKey?: string;
  // Called once for each caught error.
  onError?: (error: Error) => void;
  children?: ReactNode;
};

type State = { error: Error | null; resetKey?: string };

// Keeps a render error inside one element, so the page around it stays.
export default class ElementErrorBoundary extends Component<Props, State> {
  state: State = { error: null, resetKey: this.props.resetKey };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  static getDerivedStateFromProps(props: Props, state: State): State | null {
    if (props.resetKey === state.resetKey) return null;
    return { error: null, resetKey: props.resetKey };
  }

  componentDidCatch(error: Error) {
    this.props.onError?.(error);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    const { fallback } = this.props;
    return typeof fallback === "function" ? fallback(error) : fallback;
  }
}
