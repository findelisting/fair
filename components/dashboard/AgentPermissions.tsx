import { ShieldCheck } from 'lucide-react'
import { SCOPE_HINT, SCOPE_LABEL } from '@/lib/agentAccess'
import { AGENT_SCOPES, type DemoState } from '@/lib/demoState'

// Permission card (ADR 0014, decision 2). The agent asks before it works on the client's data.
// A plain form POST to /api/demo-state, so it works without JavaScript; the page comes back at #agent.

export function AgentPermissions({ state, next }: { state: DemoState; next: string }) {
  // First time: QR data is suggested. Afterwards the card shows the current grants.
  const checked = (sc: (typeof AGENT_SCOPES)[number]) => (state.agentSet ? state.granted.includes(sc) : sc === 'qr')
  return (
    <form method="post" action="/api/demo-state" data-testid="agent-permissions" className="flex flex-col gap-4 rounded-xl bg-surface p-5 text-ink">
      <input type="hidden" name="action" value="agent-access" />
      <input type="hidden" name="next" value={next} />
      <div className="flex items-start gap-3">
        <ShieldCheck aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-green-deep" />
        <div>
          <h3 className="font-display text-lg font-semibold">What may the agent use?</h3>
          <p className="text-sm text-ink-secondary">
            The agent only reads data you allow here. It changes nothing and stores nothing you type. You can change this at any time.
          </p>
        </div>
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">Data the agent may use</legend>
        {AGENT_SCOPES.map((sc) => {
          const locked = sc === 'connected' && !state.webConnected
          return (
            <label
              key={sc}
              data-testid="agent-scope-option"
              data-scope={sc}
              className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-lg p-3 ring-1 ring-inset ring-line ${locked ? 'cursor-not-allowed opacity-60' : 'hover:bg-canvas'}`}
            >
              <input
                type="checkbox"
                name="scope"
                value={sc}
                defaultChecked={!locked && checked(sc)}
                disabled={locked}
                className="mt-1 h-4 w-4 accent-[var(--color-green-deep)]"
              />
              <span className="flex flex-col">
                <span className="font-semibold">{SCOPE_LABEL[sc]}</span>
                <span className="text-sm text-ink-secondary">{locked ? 'Connect your website first (Connected sources section).' : SCOPE_HINT[sc]}</span>
              </span>
            </label>
          )
        })}
      </fieldset>
      <button
        type="submit"
        data-testid="agent-save"
        className="min-h-11 self-start rounded-full bg-green-deep px-5 text-sm font-semibold text-ivory hover:opacity-90"
      >
        Save access
      </button>
    </form>
  )
}
