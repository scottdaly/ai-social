import React from 'react'

type Props = {
  children: React.ReactNode
  fallback?: React.ReactNode
}

type State = { hasError: boolean; error: any }

export default class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error: any): State {
    return { hasError: true, error }
  }

  componentDidCatch(error: any, info: any) {
    // eslint-disable-next-line no-console
    console.error('ErrorBoundary caught an error', error, info)
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null })
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback
      return (
        <div className="p-6 max-w-2xl mx-auto">
          <div className="bg-card text-card-foreground border border-border rounded p-4">
            <h2 className="text-red-500 font-semibold mb-2">Something went wrong</h2>
            <p className="text-sm text-muted-foreground mb-3">{String(this.state.error)}</p>
            <div className="flex gap-3">
              <button onClick={this.handleReset} className="px-3 py-1.5 bg-red-600 text-white rounded">Dismiss</button>
              <button onClick={() => location.reload()} className="px-3 py-1.5 bg-muted rounded">Reload</button>
            </div>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
