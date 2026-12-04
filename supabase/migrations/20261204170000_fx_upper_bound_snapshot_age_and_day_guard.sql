-- Reject invalid future quote timestamps and prevent midnight-crossing
-- backdated trades from entering a previous Istanbul calendar day.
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
    and lp.price_at <= now() + interval '5 minutes';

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

  if p_transaction_at < now() - interval '5 minutes'
     or (p_transaction_at at time zone 'Europe/Istanbul')::date
        <> (now() at time zone 'Europe/Istanbul')::date then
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

create or replace function private.build_portfolio_snapshot(p_portfolio_id uuid, p_snapshot_date date)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_portfolio public.portfolios%rowtype;
  v_cutoff timestamp with time zone;
  v_fx_quote_price numeric;
  v_fx_quote_at timestamp with time zone;
  v_fx_quote_stale boolean := true;
  v_fx_price numeric;
  v_fx_price_at timestamp with time zone;
  v_fx_is_stale boolean := false;
  v_live_usd_try numeric;
  v_needs_fx boolean := false;
  v_cash_try numeric;
  v_cash_usd numeric;
  v_cash_base numeric := 0;
  v_holdings_base numeric := 0;
  v_cost_base numeric := 0;
  v_realized_base numeric := 0;
  v_unrealized_base numeric := 0;
  v_cost_try numeric := 0;
  v_cost_usd numeric := 0;
  v_unrealized_try numeric := 0;
  v_unrealized_usd numeric := 0;
  v_realized_try numeric := 0;
  v_realized_usd numeric := 0;
  v_has_null_cost_try boolean := false;
  v_has_null_cost_usd boolean := false;
  v_has_null_unrealized_try boolean := false;
  v_has_null_unrealized_usd boolean := false;
  v_total_base numeric;
  v_absolute_pnl_base numeric;
  v_snapshot_id uuid;
  v_market record;
  v_status text := 'success';
  v_warnings jsonb := '[]'::jsonb;
  v_position record;
  v_fx_rate numeric;
  v_market_value_base numeric;
  v_cost_basis_base numeric;
  v_pos_val_try numeric;
  v_pos_val_usd numeric;
  v_pos_unrealized_try numeric;
  v_pos_unrealized_usd numeric;
begin
  if p_snapshot_date is null
     or p_snapshot_date <> (now() at time zone 'Europe/Istanbul')::date then
    raise exception using errcode = 'P0001', message = 'portfolio_invalid_snapshot_date';
  end if;

  select * into v_portfolio
  from public.portfolios p
  where p.id = p_portfolio_id and p.archived_at is null
  for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'portfolio_snapshot_portfolio_not_found';
  end if;

  v_cutoff := ((p_snapshot_date + 1)::timestamp at time zone 'Europe/Istanbul')
              - interval '1 microsecond';
  select coalesce(sum(current_balance), 0) into v_cash_try
  from public.portfolio_cash_accounts where portfolio_id = p_portfolio_id and currency = 'TRY';
  select coalesce(sum(current_balance), 0) into v_cash_usd
  from public.portfolio_cash_accounts where portfolio_id = p_portfolio_id and currency = 'USD';

  select exists (
    select 1
    from public.portfolio_instruments pi
    join public.instruments i on i.id = pi.instrument_id
    cross join lateral private.get_portfolio_position_summary_at(
      p_portfolio_id, i.id, v_cutoff
    ) s
    where pi.portfolio_id = p_portfolio_id
      and (s.current_quantity > 0 or s.realized_pnl <> 0)
      and i.currency <> v_portfolio.base_currency
  ) or (v_portfolio.base_currency = 'TRY' and v_cash_usd <> 0)
    or (v_portfolio.base_currency = 'USD' and v_cash_try <> 0)
  into v_needs_fx;

  select
    lp.price,
    lp.price_at,
    (coalesce(lp.is_stale, true)
     or lp.price_at is null
     or lp.price_at < now() - interval '98 hours'
     or lp.price_at > now() + interval '5 minutes')
  into v_fx_quote_price, v_fx_quote_at, v_fx_quote_stale
  from public.instrument_latest_prices lp
  join public.instruments i on i.id = lp.instrument_id
  where i.market = 'FX' and i.symbol = 'USDTRY'
    and i.asset_type = 'fx' and i.is_active = true
  limit 1;

  if v_fx_quote_price is not null and v_fx_quote_price > 0
     and v_fx_quote_price not in ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric) then
    v_live_usd_try := v_fx_quote_price;
  else
    v_live_usd_try := null;
  end if;

  if v_needs_fx then
    if v_live_usd_try is null then
      raise exception using errcode = 'P0001', message = 'portfolio_fx_price_missing';
    end if;
    v_fx_price := v_live_usd_try;
    v_fx_price_at := v_fx_quote_at;
    v_fx_is_stale := v_fx_quote_stale;
    if v_fx_is_stale then
      v_status := 'partial';
      v_warnings := v_warnings || jsonb_build_array('USDTRY price is stale');
    end if;
  else
    v_fx_price := 1;
    v_fx_price_at := null;
  end if;

  v_cash_base := case v_portfolio.base_currency
    when 'TRY' then v_cash_try + v_cash_usd * v_fx_price
    else v_cash_usd + v_cash_try / v_fx_price
  end;

  insert into public.portfolio_snapshots (
    portfolio_id, snapshot_date, base_currency,
    cash_value_base, holdings_value_base, total_value_base,
    total_cost_base, realized_pnl_base, unrealized_pnl_base,
    absolute_pnl_base, valuation_status, warnings,
    calculation_version
  ) values (
    p_portfolio_id, p_snapshot_date, v_portfolio.base_currency,
    0, 0, 0, 0, 0, 0, 0,
    v_status, v_warnings, 3
  )
  on conflict (portfolio_id, snapshot_date) do update
  set base_currency = excluded.base_currency,
      calculation_version = excluded.calculation_version
  returning id into v_snapshot_id;

  delete from public.portfolio_snapshot_positions where snapshot_id = v_snapshot_id;

  for v_position in
    select
      i.id as instrument_id,
      i.currency,
      s.current_quantity as quantity,
      s.remaining_cost_basis,
      s.realized_pnl,
      cc.cost_try,
      cc.cost_usd,
      lp.price,
      lp.price_at,
      lp.provider_code,
      lp.is_stale,
      lp.stale_reason
    from public.portfolio_instruments pi
    join public.instruments i on i.id = pi.instrument_id
    cross join lateral private.get_portfolio_position_summary_at(
      p_portfolio_id, i.id, v_cutoff
    ) s
    cross join lateral private.get_portfolio_currency_cost_at(
      p_portfolio_id, i.id, v_cutoff
    ) cc
    left join public.instrument_latest_prices lp on lp.instrument_id = i.id
    where pi.portfolio_id = p_portfolio_id
      and s.current_quantity > 0
    order by i.id
  loop
    if v_position.price is null then
      raise exception using
        errcode = 'P0001',
        message = 'portfolio_instrument_price_missing';
    end if;

    v_fx_rate := case
      when v_position.currency = v_portfolio.base_currency then 1
      when v_portfolio.base_currency = 'TRY' then v_fx_price
      else 1 / v_fx_price
    end;
    v_market_value_base := v_position.quantity * v_position.price * v_fx_rate;
    v_cost_basis_base := v_position.remaining_cost_basis * v_fx_rate;

    v_holdings_base := v_holdings_base + v_market_value_base;
    v_cost_base := v_cost_base + v_cost_basis_base;
    v_unrealized_base := v_unrealized_base + v_market_value_base - v_cost_basis_base;

    v_pos_val_try := case
      when v_position.currency = 'TRY' then v_position.quantity * v_position.price
      when v_live_usd_try is not null then v_position.quantity * v_position.price * v_live_usd_try
      else null
    end;
    v_pos_val_usd := case
      when v_position.currency = 'USD' then v_position.quantity * v_position.price
      when v_live_usd_try is not null then v_position.quantity * v_position.price / v_live_usd_try
      else null
    end;
    v_pos_unrealized_try := case
      when v_pos_val_try is not null and v_position.cost_try is not null
        then v_pos_val_try - v_position.cost_try
      else null
    end;
    v_pos_unrealized_usd := case
      when v_pos_val_usd is not null and v_position.cost_usd is not null
        then v_pos_val_usd - v_position.cost_usd
      else null
    end;

    if v_position.cost_try is null then v_has_null_cost_try := true; else v_cost_try := v_cost_try + v_position.cost_try; end if;
    if v_position.cost_usd is null then v_has_null_cost_usd := true; else v_cost_usd := v_cost_usd + v_position.cost_usd; end if;
    if v_pos_unrealized_try is null then v_has_null_unrealized_try := true; else v_unrealized_try := v_unrealized_try + v_pos_unrealized_try; end if;
    if v_pos_unrealized_usd is null then v_has_null_unrealized_usd := true; else v_unrealized_usd := v_unrealized_usd + v_pos_unrealized_usd; end if;

    if v_position.is_stale then
      v_status := 'partial';
      v_warnings := v_warnings || jsonb_build_array(
        format('Stale instrument price: %s', v_position.instrument_id)
      );
    end if;

    insert into public.portfolio_snapshot_positions (
      snapshot_id, instrument_id, quantity, price, price_currency,
      price_at, provider_code, fx_rate, fx_rate_at,
      market_value_base, cost_basis_base, unrealized_pnl_base,
      price_is_stale, price_stale_reason
    ) values (
      v_snapshot_id, v_position.instrument_id, v_position.quantity,
      v_position.price, v_position.currency, v_position.price_at,
      v_position.provider_code, v_fx_rate,
      case when v_fx_rate = 1 then null else v_fx_price_at end,
      v_market_value_base, v_cost_basis_base,
      v_market_value_base - v_cost_basis_base,
      v_position.is_stale, v_position.stale_reason
    );
  end loop;

  delete from public.portfolio_snapshot_markets where snapshot_id = v_snapshot_id;
  for v_market in
    select
      i.market,
      sum(case when i.currency = v_portfolio.base_currency then s.realized_pnl
               when v_portfolio.base_currency = 'TRY' then s.realized_pnl * v_fx_price
               else s.realized_pnl / v_fx_price end) as realized_base,
      case when bool_or(cc.realized_try is null) then null else coalesce(sum(cc.realized_try), 0) end as realized_try,
      case when bool_or(cc.realized_usd is null) then null else coalesce(sum(cc.realized_usd), 0) end as realized_usd,
      case when bool_or(cc.quantity > 0 and cc.cost_try is null) then null else coalesce(sum(cc.cost_try) filter (where cc.quantity > 0), 0) end as cost_try,
      case when bool_or(cc.quantity > 0 and cc.cost_usd is null) then null else coalesce(sum(cc.cost_usd) filter (where cc.quantity > 0), 0) end as cost_usd,
      case
        when bool_or(cc.quantity > 0 and (
          cc.cost_try is null
          or (i.currency <> 'TRY' and v_live_usd_try is null)
        )) then null
        else coalesce(sum(
          case
            when cc.quantity > 0 then
              (case when i.currency = 'TRY' then cc.quantity * lp.price else cc.quantity * lp.price * v_live_usd_try end) - cc.cost_try
            else 0
          end
        ), 0)
      end as unrealized_try,
      case
        when bool_or(cc.quantity > 0 and (
          cc.cost_usd is null
          or (i.currency <> 'USD' and v_live_usd_try is null)
        )) then null
        else coalesce(sum(
          case
            when cc.quantity > 0 then
              (case when i.currency = 'USD' then cc.quantity * lp.price else cc.quantity * lp.price / v_live_usd_try end) - cc.cost_usd
            else 0
          end
        ), 0)
      end as unrealized_usd
    from public.portfolio_instruments pi
    join public.instruments i on i.id = pi.instrument_id
    cross join lateral private.get_portfolio_position_summary_at(p_portfolio_id, i.id, v_cutoff) s
    cross join lateral private.get_portfolio_currency_cost_at(p_portfolio_id, i.id, v_cutoff) cc
    left join public.instrument_latest_prices lp on lp.instrument_id = i.id
    where pi.portfolio_id = p_portfolio_id
    group by i.market
  loop
    insert into public.portfolio_snapshot_markets (
      snapshot_id, market, holdings_value_base, unrealized_pnl_base, realized_pnl_base,
      cost_try, cost_usd, unrealized_pnl_try, unrealized_pnl_usd, realized_pnl_try, realized_pnl_usd
    )
    select
      v_snapshot_id,
      v_market.market,
      coalesce(sum(sp.market_value_base), 0),
      coalesce(sum(sp.unrealized_pnl_base), 0),
      v_market.realized_base,
      v_market.cost_try,
      v_market.cost_usd,
      v_market.unrealized_try,
      v_market.unrealized_usd,
      v_market.realized_try,
      v_market.realized_usd
    from public.portfolio_snapshot_positions sp
    join public.instruments i on i.id = sp.instrument_id
    where sp.snapshot_id = v_snapshot_id and i.market = v_market.market;
  end loop;

  select
    coalesce(sum(s.realized_pnl * case
      when i.currency = v_portfolio.base_currency then 1
      when v_portfolio.base_currency = 'TRY' then v_fx_price else 1 / v_fx_price end), 0),
    case when bool_or(cc.realized_try is null) then null else coalesce(sum(cc.realized_try), 0) end,
    case when bool_or(cc.realized_usd is null) then null else coalesce(sum(cc.realized_usd), 0) end
  into v_realized_base, v_realized_try, v_realized_usd
  from public.portfolio_instruments pi
  join public.instruments i on i.id = pi.instrument_id
  cross join lateral private.get_portfolio_position_summary_at(p_portfolio_id, i.id, v_cutoff) s
  cross join lateral private.get_portfolio_currency_cost_at(p_portfolio_id, i.id, v_cutoff) cc
  where pi.portfolio_id = p_portfolio_id;

  v_total_base := v_cash_base + v_holdings_base;
  v_absolute_pnl_base := v_realized_base + v_unrealized_base;

  update public.portfolio_snapshots
  set cash_value_base = v_cash_base,
      holdings_value_base = v_holdings_base,
      total_value_base = v_total_base,
      total_cost_base = v_cost_base,
      realized_pnl_base = v_realized_base,
      unrealized_pnl_base = v_unrealized_base,
      absolute_pnl_base = v_absolute_pnl_base,
      total_cost_try = case when v_has_null_cost_try then null else v_cost_try end,
      total_cost_usd = case when v_has_null_cost_usd then null else v_cost_usd end,
      unrealized_pnl_try = case when v_has_null_unrealized_try then null else v_unrealized_try end,
      unrealized_pnl_usd = case when v_has_null_unrealized_usd then null else v_unrealized_usd end,
      realized_pnl_try = v_realized_try,
      realized_pnl_usd = v_realized_usd,
      valuation_status = v_status,
      warnings = v_warnings,
      usd_try_rate = case when v_needs_fx then v_fx_price else v_live_usd_try end,
      usd_try_rate_at = case when v_needs_fx then v_fx_price_at else v_fx_quote_at end,
      usd_try_rate_is_stale = case when v_needs_fx then coalesce(v_fx_is_stale, true) else coalesce(v_fx_quote_stale, true) end,
      captured_at = clock_timestamp(),
      market_breakdown_complete = true,
      calculation_version = 3
  where id = v_snapshot_id;

  return jsonb_build_object(
    'snapshot_id', v_snapshot_id,
    'portfolio_id', p_portfolio_id,
    'snapshot_date', p_snapshot_date,
    'valuation_status', v_status,
    'position_count', (
      select count(*) from public.portfolio_snapshot_positions
      where snapshot_id = v_snapshot_id
    ),
    'total_value_base', v_total_base::text,
    'warnings', v_warnings
  );
end;
$$;

revoke all on function private.build_portfolio_snapshot(uuid, date)
  from public, anon, authenticated;

commit;
