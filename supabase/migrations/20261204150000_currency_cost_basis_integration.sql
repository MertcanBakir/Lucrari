-- Integrate transaction-date USD/TRY cost basis and realized P/L into
-- portfolio read RPCs, daily snapshots, and portfolio charts.
begin;

alter table public.portfolio_snapshots
  add column if not exists realized_pnl_try numeric,
  add column if not exists realized_pnl_usd numeric,
  add column if not exists unrealized_pnl_try numeric,
  add column if not exists unrealized_pnl_usd numeric,
  add column if not exists total_cost_try numeric,
  add column if not exists total_cost_usd numeric;

alter table public.portfolio_snapshot_markets
  add column if not exists realized_pnl_try numeric,
  add column if not exists realized_pnl_usd numeric,
  add column if not exists unrealized_pnl_try numeric,
  add column if not exists unrealized_pnl_usd numeric,
  add column if not exists cost_try numeric,
  add column if not exists cost_usd numeric;

drop function if exists public.get_portfolio_positions(uuid);

create function public.get_portfolio_positions(p_portfolio_id uuid)
returns table (
  instrument_id uuid,
  market text,
  symbol text,
  company_name text,
  currency text,
  is_visible boolean,
  quantity numeric,
  remaining_cost_basis numeric,
  average_cost numeric,
  realized_pnl numeric,
  latest_price numeric,
  change_percent numeric,
  change_amount numeric,
  price_at timestamp with time zone,
  provider_code text,
  price_is_stale boolean,
  price_stale_reason text,
  market_value numeric,
  unrealized_pnl numeric,
  remaining_cost_try numeric,
  remaining_cost_usd numeric,
  average_cost_try numeric,
  average_cost_usd numeric,
  realized_pnl_try numeric,
  realized_pnl_usd numeric
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public, private
as $$
begin
  if auth.uid() is null then
    raise exception using
      errcode = 'P0001',
      message = 'portfolio_authentication_required';
  end if;

  if not exists (
    select 1
    from public.portfolios p
    where p.id = p_portfolio_id
      and p.user_id = auth.uid()
      and p.archived_at is null
  ) then
    raise exception using
      errcode = 'P0001',
      message = 'portfolio_not_found_or_forbidden';
  end if;

  return query
  select
    i.id,
    i.market,
    i.symbol,
    i.company_name,
    i.currency,
    pi.is_visible,
    s.current_quantity,
    s.remaining_cost_basis,
    case
      when s.current_quantity > 0
        then s.remaining_cost_basis / s.current_quantity
    end,
    s.realized_pnl,
    lp.price,
    lp.change_percent,
    lp.change_amount,
    lp.price_at,
    lp.provider_code,
    lp.is_stale,
    lp.stale_reason,
    case
      when lp.price is not null
        then s.current_quantity * lp.price
    end,
    case
      when lp.price is not null
        then s.current_quantity * lp.price - s.remaining_cost_basis
    end,
    cc.cost_try,
    cc.cost_usd,
    case
      when s.current_quantity > 0 and cc.cost_try is not null
        then cc.cost_try / s.current_quantity
    end,
    case
      when s.current_quantity > 0 and cc.cost_usd is not null
        then cc.cost_usd / s.current_quantity
    end,
    cc.realized_try,
    cc.realized_usd
  from public.portfolio_instruments pi
  join public.instruments i on i.id = pi.instrument_id
  cross join lateral private.get_portfolio_position_summary(
    p_portfolio_id,
    i.id
  ) s
  cross join lateral private.get_portfolio_currency_cost_at(
    p_portfolio_id,
    i.id,
    'infinity'::timestamptz
  ) cc
  left join public.instrument_latest_prices lp on lp.instrument_id = i.id
  where pi.portfolio_id = p_portfolio_id
    and s.current_quantity > 0
  order by pi.display_order, i.symbol;
end;
$$;

revoke all on function public.get_portfolio_positions(uuid)
  from public, anon, authenticated;
grant execute on function public.get_portfolio_positions(uuid)
  to authenticated;

create or replace function public.get_portfolio_realized_pnl(p_portfolio_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_try numeric;
  v_usd numeric;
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
    case
      when bool_or(cc.realized_try is null) then null
      else coalesce(sum(cc.realized_try), 0)
    end,
    case
      when bool_or(cc.realized_usd is null) then null
      else coalesce(sum(cc.realized_usd), 0)
    end
  into v_try, v_usd
  from public.portfolio_instruments pi
  cross join lateral private.get_portfolio_currency_cost_at(
    pi.portfolio_id,
    pi.instrument_id,
    'infinity'::timestamptz
  ) cc
  where pi.portfolio_id = p_portfolio_id;

  return jsonb_build_object('try_pnl', v_try, 'usd_pnl', v_usd);
end;
$$;

revoke all on function public.get_portfolio_realized_pnl(uuid)
  from public, anon, authenticated;
grant execute on function public.get_portfolio_realized_pnl(uuid)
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

  select lp.price, lp.price_at, coalesce(lp.is_stale, true)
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
        when p_market = 'ALL' then h.realized_pnl_base + h.unrealized_pnl_base
        when h.market_breakdown_complete then coalesce(m.realized_pnl_base + m.unrealized_pnl_base, 0)
        else null
      end as amount,
      (p_market <> 'ALL' and p_metric = 'PNL' and not h.market_breakdown_complete) as missing_market_pnl
    from public.portfolio_snapshots h
    left join public.portfolio_snapshot_markets m on m.snapshot_id = h.id and m.market = p_market
    where h.portfolio_id = p_portfolio_id
      and h.snapshot_date between since_date and today
  ), converted as (
    select
      a.snapshot_date,
      case
        when p_metric = 'PNL' and a.calculation_version >= 3 then a.amount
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
