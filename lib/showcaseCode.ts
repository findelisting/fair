// Short, trimmed excerpts of the key code, shown on the /showcase code slides.
// They are copies for reading, not imports: open the named file to see the full version.

export interface CodeSnippet {
  title: string
  file: string
  points: string[]
  code: string
}

export const CODE_SNIPPETS: CodeSnippet[] = [
  {
    title: 'The QR redirect: record first, never keep the shopper waiting',
    file: 'lib/redirect.ts',
    points: [
      'Every QR code points to /r/<code>.',
      'The scan is written to the database and the target is looked up in one call.',
      'If the database takes longer than 800 ms, the phone is redirected from a static copy and the write finishes in the background.',
      'The target URL is built only from stored data, never from the incoming request.',
    ],
    code: `export const BUDGET_MS = 800

const call = deps.recordScan(input, abort.signal)

// Whichever comes first: the database answer or the 800 ms budget.
const settled = await Promise.race([
  call.then((target) => ({ kind: 'ok', target }),
            (error) => ({ kind: 'error', error })),
  new Promise((resolve) =>
    setTimeout(() => resolve({ kind: 'late' }), budgetMs)),
])

if (settled.kind === 'late') {
  // Finish the write after the response is sent (Next.js after()).
  deps.schedule(() => call)
  return fromFallback('late')
}

// 302 to /p/dark-92?sku=dark-92&campaign=wrapper-2026&market=AT
return respond(targetPath(settled.target), outcome)`,
  },
  {
    title: 'One database round trip per scan',
    file: 'supabase/migrations/20261126140000_record_scan.sql',
    points: [
      'A Postgres function looks up the code and inserts the scan event in one call.',
      'The QR code carries SKU, campaign and market, so the shopper types nothing.',
      'No IP address or personal identifier is passed in or stored.',
      'Only the server role may call it: the browser never talks to the database.',
    ],
    code: `create or replace function public.record_scan(
  p_code text, p_record boolean, p_device text,
  p_language text, p_is_bot boolean
) returns table (status text, target_type text, sku_id text,
                 collection_id text, campaign_id text, market text)
language plpgsql security invoker set search_path = '' as $$
declare c public.codes%rowtype;
begin
  select * into c from public.codes where id = p_code;
  if not found then return; end if;

  if c.status = 'active' and p_record then
    insert into public.scan_events
      (code_id, sku_id, collection_id, campaign_id,
       market, device_type, language, is_bot, source)
    values (c.id, c.sku_id, c.collection_id, c.campaign_id,
       c.market, p_device, p_language, p_is_bot, 'live');
  end if;

  return query select c.status, c.target_type, c.sku_id,
    c.collection_id, c.campaign_id, c.market;
end; $$;

-- Locked down: only the server may call it.
revoke all on function public.record_scan(...)
  from public, anon, authenticated;
grant execute on function public.record_scan(...)
  to service_role;`,
  },
  {
    title: 'Privacy by design: feedback never keeps contact details',
    file: 'lib/feedback.ts',
    points: [
      'The form only asks for a rating, a taste note and optional free text.',
      'If someone types an email, phone number or link anyway, it is replaced with [removed] before saving.',
      'Ordinary numbers like "92%" or "80 g" stay.',
      'Covered by unit tests with tricky examples.',
    ],
    code: `export const REMOVED = '[removed]'

const EMAIL = /[^\\s@]+@[^\\s@]+\\.[^\\s@]+/g
const LINK  = /\\bhttps?:\\/\\/\\S+|\\bwww\\.\\S+/gi
// 7+ digits with optional +, spaces, dots, dashes or brackets
const PHONE = /(?:\\+|\\()?\\d(?:[\\s.\\-()]{0,2}\\d){6,}\\)?/g

export function redactContacts(text: string): string {
  return text
    .replace(EMAIL, REMOVED)
    .replace(LINK, REMOVED)
    .replace(PHONE, REMOVED)
}

// "Loved it! Call me on +49 151 2345678"
//   -> "Loved it! Call me on [removed]"`,
  },
  {
    title: 'The product agent: answers from data, with sources',
    file: 'lib/agent.ts',
    points: [
      'No external AI call in the prototype: answers are computed from the database by code.',
      'Each answer carries its sources and an "as of" date.',
      'Live and synthetic rows are counted separately, so the brand sees what is real.',
    ],
    code: `export const QUESTIONS = [
  { id: 'top-packaging-at',
    question: 'Which packaging had the most scans in Austria?' },
  { id: 'feedback-visits-by-campaign',
    question: 'Which campaign drove visits to the feedback page?' },
  { id: 'top-theme-dark-92',
    question: 'Which theme comes up most for the 92% bar?' },
] as const

export interface AgentAnswer {
  id: QuestionId
  question: string
  answer: string
  sources: Source[]        // every answer lists its sources
  asOf: string             // and the date of the data
  counts?: { live: number; synthetic: number }
}

export const NO_DATA = 'Not enough data yet for this question.'`,
  },
]
