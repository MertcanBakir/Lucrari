-- Exercise every worker RPC under its actual database role, then roll back.
begin;
set local role service_role;
do $$
declare sql_text text; run_id uuid; ok boolean;
begin
 foreach sql_text in array array[
  'select public.notification_worker_prepare(null,null,null)',
  'select public.notification_worker_persist(null,null,null,null,null)',
  'select public.notification_worker_due(null,null,null)',
  'select public.notification_worker_claim(null,null,null,null)',
  'select public.notification_worker_finish(null,null,null,null,null,null,null,null,null,null)',
  'select public.notification_worker_start_tracking(null,null)',
  'select public.notification_worker_finish_tracking(null,null,null,null,null)'
 ] loop
   begin
     execute sql_text;
     raise exception 'worker accepted invalid input: %',sql_text;
   exception when invalid_parameter_value then null;
   end;
 end loop;
 run_id := public.notification_worker_start_tracking(now(),0);
 if run_id is null then raise exception 'worker tracking did not start'; end if;
 ok := public.notification_worker_finish_tracking(run_id,now(),'success','{}'::jsonb,null);
 if ok is distinct from true then raise exception 'worker tracking did not finish'; end if;
end $$;
reset role;
-- A successful v3 daily snapshot must pass both eligibility and claim checks.
do $$
declare
 u uuid := gen_random_uuid(); p uuid := gen_random_uuid(); s uuid := gen_random_uuid();
 device uuid := gen_random_uuid(); project uuid := gen_random_uuid(); notice uuid := gen_random_uuid();
 delivery uuid := gen_random_uuid(); result jsonb; v integer;
begin
 insert into auth.users(id) values(u);
 insert into public.portfolios(id,user_id,name,base_currency,is_default)
 values(p,u,'Notification test','TRY',true);
 insert into notifications.preferences(user_id,daily_portfolio) values(u,true);
 insert into notifications.devices(id,user_id,installation_id,project_id,environment,token)
 values(device,u,gen_random_uuid(),project,'production','ExpoPushToken[notificationfixture123]');
 insert into public.portfolio_snapshots(id,portfolio_id,snapshot_date,base_currency,
  cash_value_base,holdings_value_base,total_value_base,total_cost_base,realized_pnl_base,
  unrealized_pnl_base,absolute_pnl_base,calculation_version,valuation_status)
 values(s,p,current_date-1,'TRY',0,0,0,0,0,0,0,3,'success');
 insert into notifications.outbox(id,user_id,kind,event_date,event_key,title,body,data,scheduled_at,expires_at)
 values(notice,u,'daily_portfolio',current_date-1,p::text,'Test','Test',
  jsonb_build_object('snapshot_id',s::text),now()-interval '1 minute',now()+interval '1 hour');
 insert into notifications.deliveries(id,notification_id,device_id,next_at)
 values(delivery,notice,device,now()-interval '1 minute');

 foreach v in array array[2,3] loop
  update public.portfolio_snapshots set calculation_version=v,valuation_status='success' where id=s;
  if notifications.notice_eligible(notice,now()) is distinct from true then
   raise exception 'successful snapshot version % not eligible',v;
  end if;
  result := public.notification_worker_claim(now(),project,'production',false);
  if result->>'id' is distinct from delivery::text then
   raise exception 'successful snapshot version % not claimed',v;
  end if;
  update notifications.deliveries set status='pending',next_at=now()-interval '1 minute',
   lease_token=null,lease_until=null,attempted_at=null where id=delivery;
 end loop;

 update public.portfolio_snapshots set calculation_version=3,valuation_status='partial' where id=s;
 if notifications.notice_eligible(notice,now()) is distinct from false then
  raise exception 'partial snapshot accepted';
 end if;
 if public.notification_worker_claim(now(),project,'production',false) is not null then
  raise exception 'partial snapshot claimed';
 end if;
end $$;
set local role authenticated;
do $$ begin
 begin
  perform public.notification_worker_prepare(now(),gen_random_uuid(),'development');
  raise exception 'authenticated user executed worker RPC';
 exception when insufficient_privilege then null;
 end;
end $$;
reset role;
rollback;
