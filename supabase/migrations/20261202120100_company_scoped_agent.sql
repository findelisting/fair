-- Pilot step 1 (ADR 0015): the agent's counting functions read one company only.
-- dashboard_summary and agent_themes_for_sku already filter by SKU or collection id, which belong
-- to one company, so they need no change. These three counted across all rows, so they now take
-- p_company, defaulting to 'fairafric' so today's callers keep working unchanged.
-- Bodies are copied from 20261126180000_agent_functions.sql and 20261128150000_agent_chat_counts.sql;
-- the only change is the company filter. The old signatures are dropped first, because a new
-- parameter with a default would otherwise create a second, ambiguous overload.

drop function public.agent_scans_by_code(text);
drop function public.agent_feedback_visits_by_campaign();
drop function public.agent_chat_counts(text, text, text, text, text, text, int);

create or replace function public.agent_scans_by_code(p_market text, p_company text default 'fairafric')
returns table (key text, label text, total bigint, live bigint, synthetic bigint, first_ts timestamptz, last_ts timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  with s as (
    select e.code_id, e.source, e.ts
    from public.scan_events e
    where e.market = p_market and e.is_bot = false and e.company_id = p_company
  ),
  g as (
    select s.code_id as k,
           count(*) as total,
           count(*) filter (where s.source = 'live') as live,
           count(*) filter (where s.source = 'synthetic') as synthetic
    from s
    group by s.code_id
  ),
  r as (select min(s.ts) as first_ts, max(s.ts) as last_ts from s)
  select g.k,
         coalesce(sk.name, col.name, g.k) || ' ' || replace(cp.channel, '_', ' '),
         g.total, g.live, g.synthetic, r.first_ts, r.last_ts
  from g
  join public.codes c on c.id = g.k
  join public.campaigns cp on cp.id = c.campaign_id
  left join public.skus sk on sk.id = c.sku_id
  left join public.collections col on col.id = c.collection_id
  cross join r
  order by g.total desc, g.k asc;
$$;

create or replace function public.agent_feedback_visits_by_campaign(p_company text default 'fairafric')
returns table (key text, label text, total bigint, live bigint, synthetic bigint, first_ts timestamptz, last_ts timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  with v as (
    select coalesce(p.campaign_id, 'none') as k, p.source, p.ts
    from public.page_views p
    where p.page = 'feedback' and p.company_id = p_company
  ),
  g as (
    select v.k,
           count(*) as total,
           count(*) filter (where v.source = 'live') as live,
           count(*) filter (where v.source = 'synthetic') as synthetic
    from v
    group by v.k
  ),
  r as (select min(v.ts) as first_ts, max(v.ts) as last_ts from v)
  select g.k, coalesce(cp.name, 'No campaign'), g.total, g.live, g.synthetic, r.first_ts, r.last_ts
  from g
  left join public.campaigns cp on cp.id = g.k
  cross join r
  order by g.total desc, g.k asc;
$$;

create or replace function public.agent_chat_counts(
  p_metric text,
  p_group text,
  p_sku text,
  p_market text,
  p_campaign text,
  p_page text,
  p_days int,
  p_company text default 'fairafric'
)
returns table (key text, label text, total bigint, live bigint, synthetic bigint, amount bigint, first_ts timestamptz, last_ts timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  with since as (
    select case when p_days is null then null else now() - make_interval(days => p_days) end as ts
  ),
  base as (
    select case p_group
             when 'sku' then coalesce(e.sku_id, e.collection_id)
             when 'market' then e.market
             when 'campaign' then e.campaign_id
             when 'device' then e.device_type
             when 'code' then e.code_id
             else 'all'
           end as k,
           e.source, e.ts, 1::bigint as v
    from public.scan_events e, since
    where p_metric = 'scans' and e.is_bot = false and e.company_id = p_company
      and (p_sku is null or e.sku_id = p_sku)
      and (p_market is null or e.market = p_market)
      and (p_campaign is null or e.campaign_id = p_campaign)
      and (since.ts is null or e.ts >= since.ts)
    union all
    select case p_group
             when 'sku' then f.sku_id
             when 'market' then f.market
             when 'campaign' then f.campaign_id
             else 'all'
           end,
           f.source, f.ts, case when p_metric = 'rating' then f.rating::bigint else 1::bigint end
    from public.feedback f, since
    where p_metric in ('feedback', 'rating') and f.company_id = p_company
      and (p_sku is null or f.sku_id = p_sku)
      and (p_market is null or f.market = p_market)
      and (p_campaign is null or f.campaign_id = p_campaign)
      and (since.ts is null or f.ts >= since.ts)
    union all
    select t.theme, t.source, t.ts, 1::bigint
    from (
      select unnest(f.themes) as theme, f.source, f.ts
      from public.feedback f, since
      where p_metric = 'themes' and f.company_id = p_company
        and (p_sku is null or f.sku_id = p_sku)
        and (p_market is null or f.market = p_market)
        and (p_campaign is null or f.campaign_id = p_campaign)
        and (since.ts is null or f.ts >= since.ts)
    ) t
    union all
    select case p_group
             when 'sku' then coalesce(p.sku_id, p.collection_id)
             when 'market' then p.market
             when 'campaign' then p.campaign_id
             when 'page' then p.page
             else 'all'
           end,
           p.source, p.ts, 1::bigint
    from public.page_views p, since
    where p_metric = 'pageViews' and p.company_id = p_company
      and (p_sku is null or p.sku_id = p_sku)
      and (p_market is null or p.market = p_market)
      and (p_campaign is null or p.campaign_id = p_campaign)
      and (p_page is null or p.page = p_page)
      and (since.ts is null or p.ts >= since.ts)
    union all
    select case p_group
             when 'sku' then w.sku_id
             when 'market' then w.market
             when 'campaign' then w.campaign_id
             else 'all'
           end,
           'synthetic', w.day::timestamptz,
           case p_metric when 'sessions' then w.sessions when 'videoPlays' then w.video_plays else w.shop_clicks end::bigint
    from public.web_aggregates w, since
    where p_metric in ('sessions', 'videoPlays', 'shopClicks') and w.company_id = p_company
      and (p_sku is null or w.sku_id = p_sku)
      and (p_market is null or w.market = p_market)
      and (p_campaign is null or w.campaign_id = p_campaign)
      and (since.ts is null or w.day >= (since.ts at time zone 'Europe/Berlin')::date)
  ),
  g as (
    select coalesce(b.k, 'none') as k,
           count(*) as total,
           count(*) filter (where b.source = 'live') as live,
           count(*) filter (where b.source = 'synthetic') as synthetic,
           sum(b.v)::bigint as amount,
           min(b.ts) as first_ts,
           max(b.ts) as last_ts
    from base b
    group by coalesce(b.k, 'none')
  )
  select g.k,
         case
           when p_group = 'sku' then coalesce(sk.name, col.name || ' (collection code)', g.k)
           when p_group = 'market' then coalesce(mk.name, 'No market')
           when p_group = 'campaign' then coalesce(cp.name, 'No campaign')
           when p_group = 'code' then coalesce(cd.label, g.k)
           when p_group = 'device' then upper(left(g.k, 1)) || substr(g.k, 2)
           when p_group = 'page' then upper(left(g.k, 1)) || substr(g.k, 2) || ' page'
           when p_metric = 'themes' then upper(left(g.k, 1)) || substr(g.k, 2)
           else 'All'
         end,
         g.total, g.live, g.synthetic, g.amount, g.first_ts, g.last_ts
  from g
  left join public.skus sk on sk.id = g.k
  left join public.collections col on col.id = g.k
  left join public.markets mk on mk.code = g.k
  left join public.campaigns cp on cp.id = g.k
  left join public.codes cd on cd.id = g.k
  order by g.amount desc, g.k asc;
$$;

revoke all on function public.agent_scans_by_code(text, text) from public, anon, authenticated;
revoke all on function public.agent_feedback_visits_by_campaign(text) from public, anon, authenticated;
revoke all on function public.agent_chat_counts(text, text, text, text, text, text, int, text) from public, anon, authenticated;
grant execute on function public.agent_scans_by_code(text, text) to service_role;
grant execute on function public.agent_feedback_visits_by_campaign(text) to service_role;
grant execute on function public.agent_chat_counts(text, text, text, text, text, text, int, text) to service_role;
