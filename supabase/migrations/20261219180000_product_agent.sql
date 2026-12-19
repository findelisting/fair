-- Platform slice 3a (ADR 0018): public product agent.
-- 1. companies.agent_enabled (default off) and companies.ai_monthly_cap.
-- 2. knowledge_records.search: English full-text vector of title and body (needs 20261219160000_knowledge.sql).
-- 3. agent_retrieve(): approved, public, AI-approved records of one company and one product, with coverage.
-- 4. ai_usage + ai_reserve() + ai_add_tokens(): per company and month; the cap is checked atomically.

alter table public.companies
  add column agent_enabled boolean not null default false,
  add column ai_monthly_cap integer not null default 300 check (ai_monthly_cap between 0 and 100000);

alter table public.knowledge_records
  add column search tsvector generated always as (to_tsvector('english', coalesce(title, '') || ' ' || body)) stored;

create index knowledge_records_search_idx on public.knowledge_records using gin (search);

-- Coverage = share of the question's content words (English stems, stop words removed) found in the record.
-- Only records a shopper may be answered from are ever returned (ADR 0018, decision 2).
create or replace function public.agent_retrieve(p_company text, p_sku text, p_question text, p_limit integer default 8)
returns table (id uuid, version integer, kind text, title text, body text, category text, coverage numeric, rank real)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  q tsvector := to_tsvector('english', left(coalesce(p_question, ''), 300));
  words text[] := tsvector_to_array(q);
  n integer := cardinality(words);
begin
  if n = 0 then
    return;
  end if;
  return query
  select r.id, r.current_version, r.kind, r.title, r.body, r.category,
    round(m.matched::numeric / n, 3) as coverage,
    ts_rank(r.search, to_tsquery('english', array_to_string(words, ' | '))) as rank
  from public.knowledge_records r
  join public.knowledge_record_products p on p.record_id = r.id and p.sku_id = p_sku
  cross join lateral (
    select count(*)::integer as matched from unnest(words) w where w = any(tsvector_to_array(r.search))
  ) m
  where r.company_id = p_company
    and r.status = 'approved' and r.visibility = 'public' and r.approved_for_ai
    and m.matched > 0
  order by coverage desc, rank desc, r.id
  limit least(greatest(coalesce(p_limit, 8), 1), 20);
end;
$$;

create table public.ai_usage (
  company_id text not null references public.companies (id) on delete cascade,
  month text not null check (month ~ '^[0-9]{4}-[0-9]{2}$'),
  calls integer not null default 0 check (calls >= 0),
  tokens_in bigint not null default 0 check (tokens_in >= 0),
  tokens_out bigint not null default 0 check (tokens_out >= 0),
  primary key (company_id, month)
);

alter table public.ai_usage enable row level security;
alter table public.ai_usage force row level security;
revoke all on table public.ai_usage from anon, authenticated, public;
grant all on table public.ai_usage to service_role;

-- Takes one model call from the company's monthly allowance. False when the cap is reached
-- (or the company has the agent off). Parallel calls cannot both take the last slot.
create or replace function public.ai_reserve(p_company text, p_month text)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  cap integer;
  taken integer;
begin
  select c.ai_monthly_cap into cap from public.companies c
  where c.id = p_company and c.kind = 'pilot' and c.status = 'active' and c.agent_enabled;
  if cap is null or cap < 1 then
    return false;
  end if;
  insert into public.ai_usage as u (company_id, month, calls) values (p_company, p_month, 1)
  on conflict (company_id, month) do update set calls = u.calls + 1 where u.calls < cap
  returning u.calls into taken;
  return taken is not null;
end;
$$;

create or replace function public.ai_add_tokens(p_company text, p_month text, p_in integer, p_out integer)
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.ai_usage
  set tokens_in = tokens_in + greatest(coalesce(p_in, 0), 0), tokens_out = tokens_out + greatest(coalesce(p_out, 0), 0)
  where company_id = p_company and month = p_month;
$$;

revoke all on function public.agent_retrieve(text, text, text, integer) from public, anon, authenticated;
revoke all on function public.ai_reserve(text, text) from public, anon, authenticated;
revoke all on function public.ai_add_tokens(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.agent_retrieve(text, text, text, integer) to service_role;
grant execute on function public.ai_reserve(text, text) to service_role;
grant execute on function public.ai_add_tokens(text, text, integer, integer) to service_role;
