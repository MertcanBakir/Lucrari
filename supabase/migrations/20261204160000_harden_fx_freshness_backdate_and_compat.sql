-- Harden transaction FX freshness, reject backdated new trades, stop estimating
-- P/L on legacy (< v3) chart snapshots, and keep get_portfolio_realized_pnl
-- backward compatible with legacy clients and offline caches.
begin;

create or replace function private.capture_transaction_usd_try_rate()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
begin
  select lp.price, lp.price_at
    into new.usd_try_rate, new.usd_try_rate_at
  from public.instruments i
  join public.instrument_latest_prices lp on lp.instrument_id = i.id
  where i.market = 'FX' and i.symbol = 'USDTRY'
    and i.asset_type = 'fx' and i.is_active
    and lp.price > 0 and lp.price not in
      ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric)
    and lp.price_at is not null
    and lp.price_at >= now() - interval '98 hours'
    and not coalesce(lp.is_stale, true);

  if new.usd_try_rate is null or new.usd_try_rate_at is null then
    raise exception using errcode = 'P0001', message = 'portfolio_fx_price_missing';
  end if;
  return new;
end;
$$;

revoke all on function private.capture_transaction_usd_try_rate()
  from public, anon, authenticated;

create or replace function public.record_portfolio_transaction(
  p_portfolio_id uuid,
  p_instrument_id uuid,
  p_transaction_type text,
  p_quantity numeric,
  p_unit_price numeric,
  p_transaction_currency text,
  p_transaction_at timestamp with time zone,
  p_client_request_id uuid,
  p_notes text default null::text
)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'private'
as $function$
declare
  v_user_id uuid := auth.uid();
  v_transaction_type text := upper(btrim(coalesce(p_transaction_type, '')));
  v_currency text := upper(btrim(coalesce(p_transaction_currency, '')));
  v_notes text := nullif(btrim(p_notes), '');
  v_payload jsonb;
  v_claim record;
  v_instrument record;
  v_transaction_id uuid;
  v_current_quantity numeric;
  v_remaining_cost_basis numeric;
  v_realized_pnl numeric;
begin
  if v_user_id is null then
    raise exception using errcode = 'P0001', message = 'portfolio_authentication_required';
  end if;
  if p_client_request_id is null then
    raise exception using errcode = 'P0001', message = 'portfolio_client_request_id_required';
  end if;
  if v_transaction_type not in ('BUY', 'SELL') then
    raise exception using errcode = 'P0001', message = 'portfolio_invalid_transaction_type';
  end if;
  if p_quantity is null or p_quantity <= 0
     or p_quantity in ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric) then
    raise exception using errcode = 'P0001', message = 'portfolio_invalid_quantity';
  end if;
  if p_unit_price is null or p_unit_price <= 0
     or p_unit_price in ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric) then
    raise exception using errcode = 'P0001', message = 'portfolio_invalid_unit_price';
  end if;
  if v_currency not in ('TRY', 'USD') then
    raise exception using errcode = 'P0001', message = 'portfolio_invalid_currency';
  end if;
  if p_transaction_at is null then
    raise exception using errcode = 'P0001', message = 'portfolio_transaction_at_required';
  end if;
  if p_transaction_at > now() + interval '5 minutes' then
    raise exception using errcode = 'P0001', message = 'portfolio_future_transaction_not_allowed';
  end if;

  perform 1 from public.portfolios as p
  where p.id = p_portfolio_id and p.user_id = v_user_id and p.archived_at is null
  for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'portfolio_not_found_or_forbidden';
  end if;

  v_payload := jsonb_build_object(
    'instrument_id', p_instrument_id,
    'transaction_type', v_transaction_type,
    'quantity', p_quantity,
    'unit_price', p_unit_price,
    'currency', v_currency,
    'transaction_at', p_transaction_at,
    'notes', v_notes
  );
  select * into v_claim from private.claim_portfolio_request(
    p_portfolio_id, p_client_request_id, 'record_transaction', v_payload
  );

  if v_claim.was_replayed then
    if v_claim.resource_id is null then
      raise exception using errcode = 'P0001', message = 'portfolio_idempotency_incomplete';
    end if;
    select s.current_quantity, s.remaining_cost_basis, s.realized_pnl
    into v_current_quantity, v_remaining_cost_basis, v_realized_pnl
    from private.get_portfolio_position_summary(p_portfolio_id, p_instrument_id) as s;
    return jsonb_build_object(
      'transaction_id', v_claim.resource_id, 'was_replayed', true,
      'current_quantity', v_current_quantity::text,
      'remaining_cost_basis', v_remaining_cost_basis::text,
      'realized_pnl', v_realized_pnl::text
    );
  end if;

  -- New transactions must reflect current entry time so today's FX rate cannot
  -- be injected into historical ledger order or past snapshots.
  if p_transaction_at < now() - interval '5 minutes' then
    raise exception using errcode = 'P0001', message = 'portfolio_backdated_transaction_not_allowed';
  end if;

  select i.id, i.currency, i.is_active into v_instrument
  from public.instruments as i where i.id = p_instrument_id;
  if not found then
    raise exception using errcode = 'P0001', message = 'portfolio_instrument_not_found';
  end if;
  if v_transaction_type = 'BUY' and v_instrument.is_active = false then
    raise exception using errcode = 'P0001', message = 'portfolio_instrument_inactive';
  end if;
  if v_instrument.currency <> v_currency then
    raise exception using errcode = 'P0001', message = 'portfolio_instrument_currency_mismatch';
  end if;

  insert into public.portfolio_transactions (
    portfolio_id, instrument_id, transaction_type, quantity, unit_price,
    transaction_currency, transaction_at, notes, client_request_id
  ) values (
    p_portfolio_id, p_instrument_id, v_transaction_type, p_quantity,
    p_unit_price, v_currency, p_transaction_at, v_notes, p_client_request_id
  ) returning id into v_transaction_id;

  perform private.complete_portfolio_request(
    p_portfolio_id, p_client_request_id, v_transaction_id
  );

  insert into public.portfolio_instruments (portfolio_id, instrument_id, is_visible)
  values (p_portfolio_id, p_instrument_id, true)
  on conflict (portfolio_id, instrument_id) do update set is_visible = true;

  select f.current_quantity, f.remaining_cost_basis, f.realized_pnl
  into v_current_quantity, v_remaining_cost_basis, v_realized_pnl
  from private.get_portfolio_position_summary(p_portfolio_id, p_instrument_id) as f;

  return jsonb_build_object(
    'transaction_id', v_transaction_id, 'was_replayed', false,
    'current_quantity', v_current_quantity::text,
    'remaining_cost_basis', v_remaining_cost_basis::text,
    'realized_pnl', v_realized_pnl::text
  );
end;
$function$;

revoke all on function public.record_portfolio_transaction(uuid, uuid, text, numeric, numeric, text, timestamptz, uuid, text)
  from public, anon, authenticated;
grant execute on function public.record_portfolio_transaction(uuid, uuid, text, numeric, numeric, text, timestamptz, uuid, text)
  to authenticated;

-- Preserve legacy try_pnl/usd_pnl semantics for older clients while adding
-- total_try_pnl/total_usd_pnl for transaction-FX-aware clients.
create or replace function public.get_portfolio_realized_pnl(p_portfolio_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_legacy_try numeric;
  v_legacy_usd numeric;
  v_total_try numeric;
  v_total_usd numeric;
begin
  if auth.uid() is null then
    raise exception using errcode = 'P0001', message = 'portfolio_authentication_required';
  end if;
  if not exists (
    select 1
    from public.portfolios
    where id = p_portfolio_id
      and user_id = auth.uid()
      and archived_at is null
  ) then
    raise exception using errcode = 'P0001', message = 'portfolio_not_found_or_forbidden';
  end if;

  select
    coalesce(sum(s.realized_pnl) filter (where i.currency = 'TRY'), 0),
    coalesce(sum(s.realized_pnl) filter (where i.currency = 'USD'), 0),
    case
      when bool_or(cc.realized_try is null) then null
      else coalesce(sum(cc.realized_try), 0)
    end,
    case
      when bool_or(cc.realized_usd is null) then null
      else coalesce(sum(cc.realized_usd), 0)
    end
  into v_legacy_try, v_legacy_usd, v_total_try, v_total_usd
  from public.portfolio_instruments pi
  join public.instruments i on i.id = pi.instrument_id
  cross join lateral private.get_portfolio_position_summary(
    pi.portfolio_id,
    pi.instrument_id
  ) s
  cross join lateral private.get_portfolio_currency_cost_at(
    pi.portfolio_id,
    pi.instrument_id,
    'infinity'::timestamptz
  ) cc
  where pi.portfolio_id = p_portfolio_id;

  return jsonb_build_object(
    'try_pnl', v_legacy_try,
    'usd_pnl', v_legacy_usd,
    'total_try_pnl', v_total_try,
    'total_usd_pnl', v_total_usd
  );
end;
$$;

revoke all on function public.get_portfolio_realized_pnl(uuid)
  from public, anon, authenticated;
grant execute on function public.get_portfolio_realized_pnl(uuid)
  to authenticated;

-- Never fabricate P/L for legacy (< v3) snapshots whose transaction FX is unknown.
create or replace function public.get_portfolio_chart(
  p_portfolio_id uuid,
  p_range text default '1M',
  p_market text default 'ALL',
  p_currency text default 'TRY',
  p_metric text default 'VALUE'
)
returns table (
  snapshot_date date,
  value numeric,
  calculation_version integer,
  is_partial boolean,
  missing_fx boolean,
  missing_market_pnl boolean,
  captured_at timestamptz,
  source_count bigint
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, private
as $$
declare
  since_date date;
  today date := (now() at time zone 'Europe/Istanbul')::date;
begin
  if auth.uid() is null then
    raise exception using errcode = 'P0001', message = 'portfolio_authentication_required';
  end if;
  if not exists (
    select 1
    from public.portfolios
    where id = p_portfolio_id
      and user_id = auth.uid()
      and archived_at is null
  ) then
    raise exception using errcode = 'P0001', message = 'portfolio_not_found_or_forbidden';
  end if;
  if p_range is null or p_range not in ('1W','1M','3M','6M','1Y','ALL')
     or p_market is null or p_market not in ('ALL','BIST100','NASDAQ100','CRYPTO','TEFAS','FX')
     or p_currency is null or p_currency not in ('TRY','USD')
     or p_metric is null or p_metric not in ('VALUE','PNL') then
    raise exception using errcode = 'P0001', message = 'portfolio_chart_invalid_filter';
  end if;

  since_date := case p_range
    when '1W' then today - 6
    when '1M' then (today - interval '1 month')::date
    when '3M' then (today - interval '3 months')::date
    when '6M' then (today - interval '6 months')::date
    when '1Y' then (today - interval '1 year')::date
    else '-infinity'::date
  end;

  if p_market <> 'ALL'
     and not exists (select 1 from public.portfolio_transactions t join public.instruments i on i.id = t.instrument_id where t.portfolio_id = p_portfolio_id and not t.is_reversed and i.market = p_market)
     and not exists (select 1 from public.portfolio_snapshot_positions sp join public.portfolio_snapshots h on h.id = sp.snapshot_id join public.instruments i on i.id = sp.instrument_id where h.portfolio_id = p_portfolio_id and i.market = p_market)
     and not exists (select 1 from public.portfolio_snapshot_markets m join public.portfolio_snapshots h on h.id = m.snapshot_id where h.portfolio_id = p_portfolio_id and m.market = p_market) then
    return;
  end if;

  return query with amounts as (
    select
      h.snapshot_date,
      h.calculation_version,
      h.valuation_status,
      h.captured_at,
      h.base_currency,
      h.usd_try_rate,
      h.usd_try_rate_is_stale,
      case
        when p_metric = 'VALUE' and p_market = 'ALL' then h.total_value_base
        when p_metric = 'VALUE' then coalesce(
          m.holdings_value_base,
          (select coalesce(sum(sp.market_value_base), 0) from public.portfolio_snapshot_positions sp join public.instruments i on i.id = sp.instrument_id where sp.snapshot_id = h.id and i.market = p_market)
        )
        when h.calculation_version >= 3 and p_market = 'ALL' then
          case when p_currency = 'TRY' then h.realized_pnl_try + h.unrealized_pnl_try
               else h.realized_pnl_usd + h.unrealized_pnl_usd end
        when h.calculation_version >= 3 and h.market_breakdown_complete then
          case
            when m.snapshot_id is null then 0
            when p_currency = 'TRY' then m.realized_pnl_try + m.unrealized_pnl_try
            else m.realized_pnl_usd + m.unrealized_pnl_usd
          end
        else null
      end as amount,
      (p_market <> 'ALL' and p_metric = 'PNL' and (h.calculation_version < 3 or not h.market_breakdown_complete)) as missing_market_pnl
    from public.portfolio_snapshots h
    left join public.portfolio_snapshot_markets m on m.snapshot_id = h.id and m.market = p_market
    where h.portfolio_id = p_portfolio_id
      and h.snapshot_date between since_date and today
  ), converted as (
    select
      a.snapshot_date,
      case
        when p_metric = 'PNL' then a.amount
        when a.base_currency = p_currency then a.amount
        when a.usd_try_rate is null then null
        when p_currency = 'TRY' then a.amount * a.usd_try_rate
        else a.amount / a.usd_try_rate
      end as value,
      a.calculation_version,
      (a.valuation_status = 'partial' or (a.base_currency <> p_currency and a.usd_try_rate_is_stale)) as is_partial,
      ((a.base_currency <> p_currency and a.usd_try_rate is null)
       or (p_metric = 'PNL' and a.calculation_version >= 3 and a.amount is null and not a.missing_market_pnl)) as missing_fx,
      a.missing_market_pnl,
      a.captured_at,
      count(*) over () as source_count,
      ntile(120) over (order by a.snapshot_date) as bucket
    from amounts a
  ), ranked as (
    select
      c.*,
      row_number() over (partition by bucket order by c.snapshot_date) as first_n,
      row_number() over (partition by bucket order by c.snapshot_date desc) as last_n,
      row_number() over (partition by bucket order by c.value asc nulls last, c.snapshot_date) as low_n,
      row_number() over (partition by bucket order by c.value desc nulls last, c.snapshot_date) as high_n,
      row_number() over (partition by bucket order by (c.value is null) desc, c.snapshot_date) as gap_n
    from converted c
  )
  select
    r.snapshot_date,
    r.value,
    r.calculation_version,
    r.is_partial,
    r.missing_fx,
    r.missing_market_pnl,
    r.captured_at,
    r.source_count
  from ranked r
  where r.source_count <= 600
     or r.first_n = 1
     or r.last_n = 1
     or r.low_n = 1
     or r.high_n = 1
     or (r.value is null and r.gap_n = 1)
  order by r.snapshot_date;
end;
$$;

revoke all on function public.get_portfolio_chart(uuid, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.get_portfolio_chart(uuid, text, text, text, text)
  to authenticated;

commit;
