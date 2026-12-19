create table public.knowledge_sources (
  id uuid primary key default gen_random_uuid(),
  company_id text not null references public.companies on delete cascade,
  kind text not null check (kind in ('manual','url','document','gap_answer','connector')),
  title text not null check (length(trim(title)) between 1 and 300),
  url text,
  unique (company_id,id)
);

create table public.knowledge_records (
  id uuid primary key default gen_random_uuid(),
  company_id text not null references public.companies on delete cascade,
  source_id uuid not null,
  foreign key (company_id,source_id) references public.knowledge_sources(company_id,id) on delete cascade,
  kind text not null check (kind in ('faq','spec','ingredients','usage','safety','doc','other')),
  title text not null check (length(trim(title)) between 1 and 200),
  question text generated always as (case when kind='faq' then title end) stored,
  body text not null check (length(trim(body)) between 1 and 8000),
  category text not null check (length(category)<=80),
  visibility text not null check (visibility in ('internal','public')),
  show_as_faq boolean not null,
  check (not show_as_faq or (kind='faq' and visibility='public')),
  status text not null check (status in ('draft','pending','approved','archived')),
  approved_for_ai boolean not null,
  check (not approved_for_ai or (visibility='public' and status='approved')),
  current_version integer not null default 1,
  author_id text not null default 'Finde staff',
  approved_by text,
  approved_at timestamptz
);

create table public.knowledge_record_products (
  record_id uuid references public.knowledge_records on delete cascade,
  sku_id text references public.skus on delete cascade,
  primary key(record_id,sku_id)
);
create index knowledge_by_product on public.knowledge_record_products(sku_id);

create table public.knowledge_versions (
  record_id uuid references public.knowledge_records on delete cascade,
  version integer,
  snapshot jsonb not null,
  edited_by text not null default 'Finde staff',
  change_note text check (length(change_note)<=300),
  created_at timestamptz not null default now(),
  primary key(record_id,version)
);

alter table public.knowledge_sources enable row level security;
alter table public.knowledge_sources force row level security;
alter table public.knowledge_records enable row level security;
alter table public.knowledge_records force row level security;
alter table public.knowledge_record_products enable row level security;
alter table public.knowledge_record_products force row level security;
alter table public.knowledge_versions enable row level security;
alter table public.knowledge_versions force row level security;
revoke all on public.knowledge_sources, public.knowledge_records, public.knowledge_record_products,
  public.knowledge_versions from public, anon, authenticated, service_role;
grant select, insert on public.knowledge_sources, public.knowledge_versions to service_role;
grant select, insert, update on public.knowledge_records to service_role;
grant select, insert, delete on public.knowledge_record_products to service_role;

-- All writes go through this transaction. A stale editor cannot overwrite a newer approval.
create function public.save_knowledge(p_company text, p_id uuid, p_version integer, p_data jsonb, p_products text[])
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  rec public.knowledge_records;
  src uuid;
  decision text := p_data->>'status';
  approved boolean := decision='approved';
begin
  if not exists (select from public.companies where id=p_company and kind='pilot')
    or coalesce(cardinality(p_products),0)=0
    or cardinality(p_products) <> (select count(*) from public.skus
      where company_id=p_company and status='active' and id=any(p_products))
  then raise exception 'Invalid product selection'; end if;

  -- Keep the original source for unchanged citations. Old versions retain their source on edits.
  select s.id into src
    from public.knowledge_records r
    join public.knowledge_sources s on s.id=r.source_id and s.company_id=r.company_id
    where r.id=p_id and r.company_id=p_company and s.title=p_data->>'source';

  if src is null then
    insert into public.knowledge_sources(company_id,kind,title,url)
      values(p_company,case when p_data->>'source' ~ '^https?://' then 'url' else 'manual' end,
        p_data->>'source',case when p_data->>'source' ~ '^https?://' then p_data->>'source' end)
      returning id into src;
  end if;

  insert into public.knowledge_records as r
    (id,company_id,source_id,kind,title,body,category,visibility,show_as_faq,status,approved_for_ai,approved_by,approved_at)
    values(coalesce(p_id,gen_random_uuid()),p_company,src,p_data->>'kind',p_data->>'title',
      p_data->>'body',p_data->>'category',p_data->>'visibility',(p_data->>'show_as_faq')::boolean,
      decision,approved and (p_data->>'ai')::boolean,case when approved then 'Finde staff' end,
      case when approved then now() end)
    on conflict(id) do update set
      current_version=r.current_version+1, source_id=excluded.source_id, kind=excluded.kind,
      title=excluded.title, body=excluded.body, category=excluded.category, visibility=excluded.visibility,
      show_as_faq=excluded.show_as_faq, status=excluded.status, approved_for_ai=excluded.approved_for_ai,
      approved_by=excluded.approved_by, approved_at=excluded.approved_at
    where r.company_id=p_company and r.current_version=p_version
    returning * into rec;
  if not found or (p_id is not null and rec.current_version=1)
    then raise exception 'Stale version'; end if;

  delete from public.knowledge_record_products where record_id=rec.id;
  insert into public.knowledge_record_products select rec.id,unnest(p_products);
  insert into public.knowledge_versions(record_id,version,snapshot,change_note)
    values(rec.id,rec.current_version,to_jsonb(rec) ||
      jsonb_build_object('products',p_products,'source',p_data->>'source'),p_data->>'note');
  return rec.id;
end;
$$;
revoke all on function public.save_knowledge(text,uuid,integer,jsonb,text[]) from public,anon,authenticated;
grant execute on function public.save_knowledge(text,uuid,integer,jsonb,text[]) to service_role;
