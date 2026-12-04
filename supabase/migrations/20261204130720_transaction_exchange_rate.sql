-- Record the quote used when each new trade is entered. Existing rows remain
-- unknown: a current quote cannot reconstruct their original exchange rate.
begin;

alter table public.portfolio_transactions
  add column usd_try_rate numeric,
  add column usd_try_rate_at timestamptz,
  add constraint portfolio_transactions_usd_try_rate_check check (
    usd_try_rate is null or (usd_try_rate > 0 and usd_try_rate not in
      ('NaN'::numeric, 'Infinity'::numeric, '-Infinity'::numeric))
  ),
  add constraint portfolio_transactions_usd_try_rate_pair_check check (
    (usd_try_rate is null) = (usd_try_rate_at is null)
  );

create function private.capture_transaction_usd_try_rate()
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

revoke all on function private.capture_transaction_usd_try_rate() from public, anon, authenticated;
create trigger portfolio_transaction_capture_usd_try_rate
before insert on public.portfolio_transactions
for each row execute function private.capture_transaction_usd_try_rate();

commit;
