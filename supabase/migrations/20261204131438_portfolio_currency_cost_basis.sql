begin;

-- Replays the ledger independently in each reporting currency. A missing
-- historical quote never becomes a fabricated zero or a present-day quote.
create function private.get_portfolio_currency_cost_at(
  p_portfolio_id uuid, p_instrument_id uuid, p_cutoff timestamptz
)
returns table(quantity numeric, cost_try numeric, cost_usd numeric,
              realized_try numeric, realized_usd numeric)
language plpgsql stable security definer
set search_path = pg_catalog, public, private
as $$
declare
  t record;
  amount_try numeric;
  amount_usd numeric;
  fraction numeric;
begin
  quantity := 0; cost_try := 0; cost_usd := 0;
  realized_try := 0; realized_usd := 0;
  for t in
    select transaction_type, quantity, unit_price, transaction_currency, usd_try_rate
    from public.portfolio_transactions
    where portfolio_id = p_portfolio_id and instrument_id = p_instrument_id
      and not is_reversed and transaction_at <= p_cutoff
    order by transaction_at, created_at, id
  loop
    amount_try := case when t.transaction_currency = 'TRY' then t.quantity * t.unit_price
      else t.quantity * t.unit_price * t.usd_try_rate end;
    amount_usd := case when t.transaction_currency = 'USD' then t.quantity * t.unit_price
      else t.quantity * t.unit_price / nullif(t.usd_try_rate, 0) end;
    if t.transaction_type = 'BUY' then
      quantity := quantity + t.quantity;
      cost_try := cost_try + amount_try;
      cost_usd := cost_usd + amount_usd;
    else
      if quantity <= 0 or t.quantity > quantity then
        raise exception using errcode = 'P0001', message = 'portfolio_insufficient_position';
      end if;
      fraction := t.quantity / quantity;
      realized_try := realized_try + amount_try - cost_try * fraction;
      realized_usd := realized_usd + amount_usd - cost_usd * fraction;
      cost_try := cost_try * (1 - fraction);
      cost_usd := cost_usd * (1 - fraction);
      quantity := quantity - t.quantity;
      if quantity = 0 then cost_try := 0; cost_usd := 0; end if;
    end if;
  end loop;
  return next;
end;
$$;

revoke all on function private.get_portfolio_currency_cost_at(uuid,uuid,timestamptz)
  from public, anon, authenticated;

commit;
