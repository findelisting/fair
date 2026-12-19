-- Run in an isolated database after the knowledge migration with two pilot fixtures.
do $$
declare
  payload jsonb := '{"kind":"faq","title":"How?","body":"Answer","category":"","visibility":"public","show_as_faq":true,"status":"approved","ai":false,"source":"Label"}';
  rid uuid;
begin
  rid := public.save_knowledge('alpha',null,0,payload,array['a','b']);
  assert (select status='approved' and not approved_for_ai and question='How?' from public.knowledge_records where id=rid);
  assert (select count(*)=2 from public.knowledge_record_products where record_id=rid);
  begin
    perform public.save_knowledge('alpha',rid,1,payload,array['c']);
    raise exception 'Accepted another company product';
  exception when raise_exception then
    if sqlerrm <> 'Invalid product selection' then raise; end if;
  end;
  perform public.save_knowledge('alpha',rid,1,payload || '{"status":"draft","ai":true}',array['a']);
  assert (select status='draft' and not approved_for_ai and approved_by is null from public.knowledge_records where id=rid);
  begin
    perform public.save_knowledge('alpha',rid,1,payload,array['a']);
    raise exception 'Accepted stale edit';
  exception when raise_exception then
    if sqlerrm <> 'Stale version' then raise; end if;
  end;
  perform public.save_knowledge('alpha',rid,2,payload || '{"show_as_faq":false,"ai":true}',array['a']);
  assert (select approved_for_ai and not show_as_faq from public.knowledge_records where id=rid);
  perform public.save_knowledge('alpha',rid,3,payload || '{"status":"archived"}',array['a']);
  assert (select count(*)=4 from public.knowledge_versions where record_id=rid);
  assert (select snapshot->>'status'='approved' from public.knowledge_versions where record_id=rid and version=1);
end;
$$;
