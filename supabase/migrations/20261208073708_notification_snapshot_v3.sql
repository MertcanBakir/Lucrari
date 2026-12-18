begin;

-- Update the two existing checks without replacing unrelated function logic.
do $$
declare
 v_signature text;
 v_definition text;
 v_old text;
 v_new text;
begin
 for v_signature, v_old, v_new in
  select * from (values
   ('notifications.notice_eligible(uuid,timestamp with time zone)',
    's.calculation_version=2', 's.calculation_version in (2,3)'),
   ('public.notification_worker_claim(timestamp with time zone,uuid,text,boolean)',
    's.calculation_version = 2', 's.calculation_version in (2, 3)')
  ) as replacements(signature, old_text, new_text)
 loop
  select pg_catalog.pg_get_functiondef(pg_catalog.to_regprocedure(v_signature)) into v_definition;
  if v_definition is null or pg_catalog.strpos(v_definition,v_old)=0
     or (length(v_definition)-length(replace(v_definition,v_old,'')))/length(v_old) <> 1 then
   raise exception 'notification_snapshot_version_check_unexpected: %', v_signature;
  end if;
  execute pg_catalog.replace(v_definition,v_old,v_new);
 end loop;
end $$;

commit;
