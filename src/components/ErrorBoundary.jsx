import { Component } from 'react';

/**
 * Catches render-time errors in a subtree and renders nothing instead of
 * crashing the whole page. Used around the GitHub calendar so that an
 * API outage or rate limit can never take down the home page.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback ?? null;
    }
    return this.props.children;
  }
}
