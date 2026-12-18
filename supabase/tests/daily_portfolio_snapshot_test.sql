-- Exercise the daily builder and historical lookup independently of the CI clock.
begin;
do $$
declare
  u uuid := gen_random_uuid();
  p uuid := gen_random_uuid();
  today date := (now() at time zone 'Europe/Istanbul')::date;
  captured timestamptz := (today + time '00:30') at time zone 'Europe/Istanbul';
  result jsonb;
  snapshot uuid;
begin
  if to_regprocedure('private.capture_portfolio_chart_snapshots()') is not null then
    raise exception 'obsolete hourly snapshot function still installed';
  end if;
  if has_function_privilege('authenticated','private.build_daily_portfolio_snapshot(uuid,date)','EXECUTE')
     or has_function_privilege('anon','private.build_daily_portfolio_snapshot(uuid,date)','EXECUTE') then
    raise exception 'daily snapshot builder exposed to mobile clients';
  end if;

  insert into auth.users(id) values(u);
  insert into public.portfolios(id,user_id,name,base_currency,is_default)
    values(p,u,'Daily valuation fixture','TRY',true);
  -- Check the resolver against the transaction clock, even outside the job window.
  result := private.resolve_daily_portfolio_snapshot(p,today-1);
  if (now() at time zone 'Europe/Istanbul')::time >= time '00:30'
     and (now() at time zone 'Europe/Istanbul')::time < time '02:00' then
    if result->>'reused' is distinct from 'false' then raise exception 'new daily snapshot expected'; end if;
  else
    if result->>'valuation_status' is distinct from 'missing'
       or exists(select 1 from public.portfolio_snapshots where portfolio_id=p) then
      raise exception 'created yesterday report outside the capture window';
    end if;
    result := private.build_daily_portfolio_snapshot(p,today-1);
  end if;
  snapshot := (result->>'snapshot_id')::uuid;
  if not exists (select 1 from public.portfolio_snapshots
      where id=snapshot and portfolio_id=p and snapshot_date=today-1
      and calculation_version=3 and captured_at >= now() and captured_at <= clock_timestamp()) then
    raise exception 'expected yesterday report with actual capture time';
  end if;

  -- Simulate the scheduled capture, then retry without rewriting the report.
  update public.portfolio_snapshots set captured_at=captured where id=snapshot;
  result := private.resolve_daily_portfolio_snapshot(p,today-1);
  if result->>'reused' is distinct from 'true' or result->>'snapshot_id' is distinct from snapshot::text
     or (result->>'captured_at')::timestamptz is distinct from captured then
    raise exception '00:30 snapshot was not reused';
  end if;

  -- A historical v2 valuation must have been captured on its own report day.
  update public.portfolio_snapshots set snapshot_date=today-2, calculation_version=2,
    captured_at=((today-2) + time '23:55') at time zone 'Europe/Istanbul' where id=snapshot;
  result := private.resolve_daily_portfolio_snapshot(p,today-2);
  if result->>'reused' is distinct from 'true' then raise exception 'v2 history lost'; end if;
  update public.portfolio_snapshots set captured_at=((today-1) + time '00:30') at time zone 'Europe/Istanbul' where id=snapshot;
  if private.resolve_daily_portfolio_snapshot(p,today-2)->>'valuation_status' is distinct from 'missing' then
    raise exception 'late v2 accepted';
  end if;
  update public.portfolio_snapshots set calculation_version=3,
    captured_at=((today-1) + time '02:00') at time zone 'Europe/Istanbul' where id=snapshot;
  if private.resolve_daily_portfolio_snapshot(p,today-2)->>'valuation_status' is distinct from 'missing' then
    raise exception 'v3 capture outside window accepted';
  end if;
  if private.resolve_daily_portfolio_snapshot(p,today-3)->>'valuation_status' is distinct from 'missing'
     or exists(select 1 from public.portfolio_snapshots where portfolio_id=p and snapshot_date=today-3) then
    raise exception 'missing history was backfilled';
  end if;
end $$;
rollback;
