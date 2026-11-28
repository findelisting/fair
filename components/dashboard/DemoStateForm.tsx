import type { StateAction } from '@/lib/demoState'

// One demo-state change as a plain form POST (ADR 0013, decision 2), so it works without JavaScript.
// The endpoint answers 303 back to `next`, and the server renders the page in its new state.
export function DemoStateForm({
  action,
  next,
  className = '',
  children,
  testId,
}: {
  action: StateAction
  next: string
  className?: string
  children: React.ReactNode
  testId?: string
}) {
  return (
    <form method="post" action="/api/demo-state" className="contents">
      <input type="hidden" name="action" value={action} />
      <input type="hidden" name="next" value={next} />
      <button type="submit" data-testid={testId} className={className}>
        {children}
      </button>
    </form>
  )
}
