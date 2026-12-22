-- 2026-12-22 gacha bo'lgan holat (orqaga qaytarish uchun)
create or replace view public.v_cash_movements with (security_invoker = true) as
SELECT p.account_id,
    fo.firm_id,
    p.payment_date AS mdate,
        CASE
            WHEN (c.type = 'revenue'::text) THEN p.amount
            ELSE (- p.amount)
        END AS net_amount,
    c.cf_activity,
    c.name AS category
   FROM ((payments p
     JOIN financial_operations fo ON ((fo.id = p.operation_id)))
     JOIN categories c ON ((c.id = fo.category_id)))
UNION ALL
 SELECT l.account_id,
    l.firm_id,
    l.issue_date AS mdate,
        CASE
            WHEN (l.direction = 'olingan'::text) THEN l.principal_amount
            ELSE (- l.principal_amount)
        END AS net_amount,
    'financing'::text AS cf_activity,
    concat('Qarz ', l.direction) AS category
   FROM loans l
UNION ALL
 SELECT lr.account_id,
    l.firm_id,
    lr.repayment_date AS mdate,
        CASE
            WHEN (l.direction = 'olingan'::text) THEN (- lr.amount)
            ELSE lr.amount
        END AS net_amount,
    'financing'::text AS cf_activity,
    'Qarz qaytarish'::text AS category
   FROM (loan_repayments lr
     JOIN loans l ON ((l.id = lr.loan_id)))
UNION ALL
 SELECT cr.account_id,
    cr.firm_id,
    cr.issue_date AS mdate,
    cr.principal_amount AS net_amount,
    'financing'::text AS cf_activity,
    'Kredit olindi'::text AS category
   FROM credits cr
UNION ALL
 SELECT cp.account_id,
    cr.firm_id,
    cp.payment_date AS mdate,
    (- cp.amount) AS net_amount,
    'financing'::text AS cf_activity,
    'Kredit to''lovi'::text AS category
   FROM (credit_payments cp
     JOIN credits cr ON ((cr.id = cp.credit_id)))
UNION ALL
 SELECT d.account_id,
    d.firm_id,
    d.payment_date AS mdate,
    (- d.amount) AS net_amount,
    'financing'::text AS cf_activity,
    'Dividend'::text AS category
   FROM dividends d
UNION ALL
 SELECT i.account_id,
    i.firm_id,
    i.received_date AS mdate,
    i.amount AS net_amount,
    'investing'::text AS cf_activity,
    'Jalb qilingan investitsiya'::text AS category
   FROM investments_received i
UNION ALL
 SELECT fa.account_id,
    fa.firm_id,
    fa.purchase_date AS mdate,
    (- fa.purchase_value) AS net_amount,
    'investing'::text AS cf_activity,
    'Asosiy vosita xaridi'::text AS category
   FROM fixed_assets fa
UNION ALL
 SELECT fa.account_id,
    fa.firm_id,
    fa.disposal_date AS mdate,
    fa.disposal_amount AS net_amount,
    'investing'::text AS cf_activity,
    'Asosiy vosita sotuvi'::text AS category
   FROM fixed_assets fa
  WHERE (fa.disposal_date IS NOT NULL);

CREATE OR REPLACE FUNCTION public.firm_balance_sheet(f uuid, as_of date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
AS $function$
declare
  cash numeric := 0;
  in_transit numeric := 0;
  receivables numeric := 0;
  loan_receivable numeric := 0;
  fa_net numeric := 0;
  payables numeric := 0;
  tax_payable numeric := 0;
  loan_payable numeric := 0;
  credit_payable numeric := 0;
  paid_in_capital numeric := 0;
  net_profit_cum numeric := 0;
  accum_deprec numeric := 0;
  dividends_paid numeric := 0;
  retained numeric := 0;
  total_assets numeric := 0;
  total_liab numeric := 0;
  total_equity numeric := 0;
begin
  if not public.fh_is_member(f) then
    raise exception 'ruxsat yo''q';
  end if;

  -- ── Pul mablag'lari (barcha hisoblar) ──
  select coalesce(sum(opening_balance), 0) into cash
  from public.cash_accounts where firm_id = f and opening_balance_date <= as_of;

  select cash + coalesce(sum(net_amount), 0) into cash
  from public.v_account_movements where firm_id = f and mdate <= as_of;

  -- Yo'ldagi pul (jo'natilgan, hali yetib bormagan)
  select coalesce(sum(amount), 0) into in_transit
  from public.account_transfers
  where firm_id = f and sent_date <= as_of and (received_date is null or received_date > as_of);

  -- ── Debitorlik (mijozlar to'lamagan) ──
  select coalesce(sum(fo.amount - fo.paid_amount), 0) into receivables
  from public.financial_operations fo join public.categories c on c.id = fo.category_id
  where fo.firm_id = f and c.type = 'revenue' and fo.status <> 'paid' and fo.accrual_date <= as_of;

  -- Berilgan qarz (bizga qaytishi kerak) = aktiv
  select coalesce(sum(l.principal_amount), 0)
       - coalesce((select sum(lr.amount) from public.loan_repayments lr
                   join public.loans l2 on l2.id = lr.loan_id
                   where l2.firm_id = f and l2.direction = 'berilgan' and lr.repayment_date <= as_of), 0)
    into loan_receivable
  from public.loans l
  where l.firm_id = f and l.direction = 'berilgan' and l.issue_date <= as_of;

  -- ── Asosiy vositalar (net, amortizatsiya ayirilgan) ──
  select coalesce(sum(
    fa.purchase_value - (fa.purchase_value / fa.useful_life_months) *
    least(fa.useful_life_months, greatest(0,
      (extract(year  from age(as_of, fa.purchase_date)) * 12 +
       extract(month from age(as_of, fa.purchase_date)))::int))
  ), 0) into fa_net
  from public.fixed_assets fa
  where fa.firm_id = f and fa.purchase_date <= as_of
    and (fa.disposal_date is null or fa.disposal_date > as_of);

  -- ── Kreditorlik (yetkazib beruvchilarga, soliqdan tashqari) ──
  select coalesce(sum(fo.amount - fo.paid_amount), 0) into payables
  from public.financial_operations fo join public.categories c on c.id = fo.category_id
  where fo.firm_id = f and c.type = 'expense' and c.pnl_section <> 'tax'
    and fo.status <> 'paid' and fo.accrual_date <= as_of;

  -- To'lanmagan soliqlar
  select coalesce(sum(fo.amount - fo.paid_amount), 0) into tax_payable
  from public.financial_operations fo join public.categories c on c.id = fo.category_id
  where fo.firm_id = f and c.pnl_section = 'tax'
    and fo.status <> 'paid' and fo.accrual_date <= as_of;

  -- Olingan qarz (biz qaytarishimiz kerak) = majburiyat
  select coalesce(sum(l.principal_amount), 0)
       - coalesce((select sum(lr.amount) from public.loan_repayments lr
                   join public.loans l2 on l2.id = lr.loan_id
                   where l2.firm_id = f and l2.direction = 'olingan' and lr.repayment_date <= as_of), 0)
    into loan_payable
  from public.loans l
  where l.firm_id = f and l.direction = 'olingan' and l.issue_date <= as_of;

  -- Kredit qoldig'i (asosiy qarz)
  select coalesce(sum(cr.principal_amount), 0)
       - coalesce((select sum(cp.amount) from public.credit_payments cp
                   join public.credits c2 on c2.id = cp.credit_id
                   where c2.firm_id = f and cp.payment_type = 'principal' and cp.payment_date <= as_of), 0)
    into credit_payable
  from public.credits cr where cr.firm_id = f and cr.issue_date <= as_of;

  -- ── Kapital ──
  select coalesce(sum(case when type = 'contribution' then amount else -amount end), 0) into paid_in_capital
  from public.capital_entries where firm_id = f and entry_date <= as_of;

  -- Kumulyativ sof foyda (P/L signed) − amortizatsiya − dividendlar
  select coalesce(sum(case when c.type = 'revenue' then fo.amount else -fo.amount end), 0) into net_profit_cum
  from public.financial_operations fo join public.categories c on c.id = fo.category_id
  where fo.firm_id = f and fo.accrual_date <= as_of;

  select coalesce(sum(
    (fa.purchase_value / fa.useful_life_months) *
    least(fa.useful_life_months, greatest(0,
      (extract(year  from age(as_of, fa.purchase_date)) * 12 +
       extract(month from age(as_of, fa.purchase_date)))::int))
  ), 0) into accum_deprec
  from public.fixed_assets fa where fa.firm_id = f and fa.purchase_date <= as_of;

  select coalesce(sum(amount), 0) into dividends_paid
  from public.dividends where firm_id = f and payment_date <= as_of;

  retained := net_profit_cum - accum_deprec - dividends_paid;

  total_assets  := cash + in_transit + receivables + loan_receivable + fa_net;
  total_liab    := payables + tax_payable + loan_payable + credit_payable;
  total_equity  := paid_in_capital + retained;

  return jsonb_build_object(
    'as_of', as_of,
    'assets', jsonb_build_object(
      'cash', cash, 'in_transit', in_transit, 'receivables', receivables,
      'loan_receivable', loan_receivable, 'fixed_assets_net', fa_net, 'total', total_assets),
    'liabilities', jsonb_build_object(
      'payables', payables, 'tax_payable', tax_payable,
      'loan_payable', loan_payable, 'credit_payable', credit_payable, 'total', total_liab),
    'equity', jsonb_build_object(
      'paid_in_capital', paid_in_capital, 'retained_earnings', retained, 'total', total_equity),
    'balance_check', total_assets - (total_liab + total_equity)
  );
end;
$function$;
