-- Balans tuzatishi. Ma'lumotni o'zgartirmaydi: bitta view va bitta funksiya almashtiriladi.
-- CREATE OR REPLACE view sozlamalarini tiklab yuboradi, shuning uchun security_invoker qayta yozilgan.
create or replace view public.v_cash_movements with (security_invoker = true) as
  select p.account_id, fo.firm_id, p.payment_date as mdate,
         case when c.type = 'revenue' then p.amount else -p.amount end as net_amount,
         c.cf_activity, c.name as category
    from payments p
    join financial_operations fo on fo.id = p.operation_id
    join categories c on c.id = fo.category_id
  union all
  select l.account_id, l.firm_id, l.issue_date,
         case when l.direction = 'olingan' then l.principal_amount else -l.principal_amount end,
         'financing'::text, concat('Qarz ', l.direction)
    from loans l
  union all
  select lr.account_id, l.firm_id, lr.repayment_date,
         case when l.direction = 'olingan' then -lr.amount else lr.amount end,
         'financing'::text, 'Qarz qaytarish'::text
    from loan_repayments lr join loans l on l.id = lr.loan_id
  union all
  select cr.account_id, cr.firm_id, cr.issue_date, cr.principal_amount, 'financing'::text, 'Kredit olindi'::text
    from credits cr
  union all
  select cp.account_id, cr.firm_id, cp.payment_date, -cp.amount, 'financing'::text, 'Kredit to''lovi'::text
    from credit_payments cp join credits cr on cr.id = cp.credit_id
  union all
  select d.account_id, d.firm_id, d.payment_date, -d.amount, 'financing'::text, 'Dividend'::text
    from dividends d
  union all
  select i.account_id, i.firm_id, i.received_date, i.amount, 'investing'::text, 'Jalb qilingan investitsiya'::text
    from investments_received i
  union all
  select fa.account_id, fa.firm_id, fa.purchase_date, -fa.purchase_value, 'investing'::text, 'Asosiy vosita xaridi'::text
    from fixed_assets fa
  union all
  select fa.account_id, fa.firm_id, fa.disposal_date, fa.disposal_amount, 'investing'::text, 'Asosiy vosita sotuvi'::text
    from fixed_assets fa where fa.disposal_date is not null
  union all
  select k.account_id, k.firm_id, k.entry_date,
         case when k.type = 'contribution' then k.amount else -k.amount end,
         'financing'::text,
         case when k.type = 'contribution' then 'Kapital kiritildi' else 'Kapital qaytarildi' end
    from capital_entries k;

create or replace function public.firm_balance_sheet(f uuid, as_of date)
 returns jsonb language plpgsql stable security definer set search_path to 'public'
as $function$
declare
  cash numeric; in_transit numeric; receivables numeric; advances_paid numeric;
  loan_receivable numeric; fa_net numeric;
  payables numeric; tax_payable numeric; advances_received numeric;
  loan_payable numeric; credit_payable numeric;
  paid_in_capital numeric; opening_balance numeric; investments numeric;
  profit numeric; fa_result numeric; interest_paid numeric; dividends_paid numeric; retained numeric;
  total_assets numeric; total_liab numeric; total_equity numeric;
begin
  if not public.fh_is_member(f) then
    raise exception 'ruxsat yo''q';
  end if;

  select coalesce(sum(ca.opening_balance), 0) into opening_balance
    from cash_accounts ca where ca.firm_id = f and ca.opening_balance_date <= as_of;
  select opening_balance + coalesce(sum(m.net_amount), 0) into cash
    from v_account_movements m where m.firm_id = f and m.mdate <= as_of;
  select coalesce(sum(t.amount), 0) into in_transit
    from account_transfers t
   where t.firm_id = f and t.sent_date <= as_of and (t.received_date is null or t.received_date > as_of);

  -- Qarzdorlik va avanslar: tanlangan sanagacha hisoblangan summa bilan shu sanagacha to'langan pul farqi
  with o as (
    select c.type, c.pnl_section,
           case when fo.accrual_date <= as_of then fo.amount else 0 end
           - coalesce((select sum(p.amount) from payments p
                        where p.operation_id = fo.id and p.payment_date <= as_of
                          and p.account_id is not null), 0) as diff
      from financial_operations fo join categories c on c.id = fo.category_id
     where fo.firm_id = f
  )
  select coalesce(sum(diff)  filter (where type = 'revenue' and diff > 0), 0),
         coalesce(sum(-diff) filter (where type = 'revenue' and diff < 0), 0),
         coalesce(sum(diff)  filter (where type = 'expense' and pnl_section <> 'tax' and diff > 0), 0),
         coalesce(sum(diff)  filter (where type = 'expense' and pnl_section = 'tax' and diff > 0), 0),
         coalesce(sum(-diff) filter (where type = 'expense' and diff < 0), 0)
    into receivables, advances_received, payables, tax_payable, advances_paid
    from o;

  select coalesce(sum(l.principal_amount - coalesce((select sum(r.amount) from loan_repayments r
                       where r.loan_id = l.id and r.repayment_date <= as_of), 0))
                  filter (where l.direction = 'berilgan'), 0),
         coalesce(sum(l.principal_amount - coalesce((select sum(r.amount) from loan_repayments r
                       where r.loan_id = l.id and r.repayment_date <= as_of), 0))
                  filter (where l.direction = 'olingan'), 0)
    into loan_receivable, loan_payable
    from loans l where l.firm_id = f and l.issue_date <= as_of;

  select coalesce(sum(cr.principal_amount), 0) into credit_payable
    from credits cr where cr.firm_id = f and cr.issue_date <= as_of;
  select credit_payable - coalesce(sum(cp.amount) filter (where cp.payment_type = 'principal'), 0),
         coalesce(sum(cp.amount) filter (where cp.payment_type = 'interest'), 0)
    into credit_payable, interest_paid
    from credit_payments cp join credits cr on cr.id = cp.credit_id
   where cr.firm_id = f and cp.payment_date <= as_of;

  -- Asosiy vositalar: sotilgan sanagacha eskiradi; sotilganda natija = tushum - qoldiq qiymat
  with a as (
    select fa.purchase_value as cost, fa.account_id,
           (fa.disposal_date is not null and fa.disposal_date <= as_of) as sold,
           case when fa.account_id is not null then coalesce(fa.disposal_amount, 0) else 0 end as proceeds,
           fa.purchase_value / fa.useful_life_months * least(fa.useful_life_months, greatest(0,
             (extract(year  from age(least(as_of, coalesce(fa.disposal_date, as_of)), fa.purchase_date)) * 12 +
              extract(month from age(least(as_of, coalesce(fa.disposal_date, as_of)), fa.purchase_date)))::int)) as dep
      from fixed_assets fa where fa.firm_id = f and fa.purchase_date <= as_of
  )
  select coalesce(sum(cost - dep) filter (where not sold), 0),
         coalesce(sum(case when sold then proceeds - cost else -dep end), 0),
         opening_balance + coalesce(sum(cost) filter (where account_id is null), 0)
    into fa_net, fa_result, opening_balance
    from a;

  select coalesce(sum(case when k.type = 'contribution' then k.amount else -k.amount end), 0) into paid_in_capital
    from capital_entries k where k.firm_id = f and k.entry_date <= as_of and k.account_id is not null;
  select coalesce(sum(i.amount), 0) into investments
    from investments_received i where i.firm_id = f and i.received_date <= as_of and i.account_id is not null;
  select coalesce(sum(case when c.type = 'revenue' then fo.amount else -fo.amount end), 0) into profit
    from financial_operations fo join categories c on c.id = fo.category_id
   where fo.firm_id = f and fo.accrual_date <= as_of;
  select coalesce(sum(d.amount), 0) into dividends_paid
    from dividends d where d.firm_id = f and d.payment_date <= as_of and d.account_id is not null;

  retained := profit + fa_result - interest_paid - dividends_paid;
  total_assets := cash + in_transit + receivables + advances_paid + loan_receivable + fa_net;
  total_liab   := payables + tax_payable + advances_received + loan_payable + credit_payable;
  total_equity := opening_balance + paid_in_capital + investments + retained;

  return jsonb_build_object(
    'as_of', as_of,
    'assets', jsonb_build_object('cash', cash, 'in_transit', in_transit, 'receivables', receivables,
      'advances_paid', advances_paid, 'loan_receivable', loan_receivable,
      'fixed_assets_net', fa_net, 'total', total_assets),
    'liabilities', jsonb_build_object('payables', payables, 'tax_payable', tax_payable,
      'advances_received', advances_received, 'loan_payable', loan_payable,
      'credit_payable', credit_payable, 'total', total_liab),
    'equity', jsonb_build_object('opening_balance', opening_balance, 'paid_in_capital', paid_in_capital,
      'investments', investments, 'retained_earnings', retained, 'total', total_equity),
    'balance_check', total_assets - (total_liab + total_equity));
end;
$function$;
