-- Davrni yopish. Yopilgan oyning yozuvini qo'shib, o'zgartirib, o'chirib bo'lmaydi.
-- Har yopish alohida qator: qayta ochilganda kim va qachon ochgani saqlanib qoladi.
create table public.period_locks (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  month date not null check (month = date_trunc('month', month)::date),
  closed_at timestamptz not null default now(),
  closed_by uuid not null,
  reopened_at timestamptz,
  reopened_by uuid
);
create unique index period_locks_faol on public.period_locks (firm_id, month) where reopened_at is null;
alter table public.period_locks enable row level security;
create policy period_locks_read on public.period_locks for select using (public.fh_is_member(firm_id));
-- yozish faqat quyidagi ikki funksiya orqali
revoke all on public.period_locks from anon, authenticated;
grant select on public.period_locks to authenticated;

create function public.close_period(f uuid, m date)
 returns void language plpgsql security definer set search_path to 'public'
as $$
begin
  if not public.fh_is_buxgalter(f) then raise exception 'Davrni faqat buxgalter yopadi'; end if;
  if date_trunc('month', m) >= date_trunc('month', now() at time zone 'Asia/Tashkent') then
    raise exception 'Faqat tugagan oyni yopish mumkin';
  end if;
  insert into period_locks (firm_id, month, closed_by) values (f, date_trunc('month', m)::date, auth.uid());
exception when unique_violation then raise exception 'Bu oy allaqachon yopilgan';
end $$;

create function public.reopen_period(f uuid, m date)
 returns void language plpgsql security definer set search_path to 'public'
as $$
begin
  if not public.fh_is_buxgalter(f) then raise exception 'Davrni faqat buxgalter ochadi'; end if;
  update period_locks set reopened_at = now(), reopened_by = auth.uid()
   where firm_id = f and month = date_trunc('month', m)::date and reopened_at is null;
  if not found then raise exception 'Bu oy yopilmagan'; end if;
end $$;
revoke execute on function public.close_period(uuid, date), public.reopen_period(uuid, date) from public, anon;
grant execute on function public.close_period(uuid, date), public.reopen_period(uuid, date) to authenticated;

create function public.assert_open(f uuid, d date)
 returns void language plpgsql stable security definer set search_path to 'public'
as $$
begin
  if f is not null and d is not null and exists (select 1 from period_locks
      where firm_id = f and month = date_trunc('month', d)::date and reopened_at is null) then
    raise exception '% oyi yopilgan. O''zgartirish uchun buxgalter davrni qayta ochishi kerak.', to_char(d, 'MM.YYYY');
  end if;
end $$;

create function public.row_firm(j jsonb, src text)
 returns uuid language sql stable security definer set search_path to 'public'
as $$
  select case src
    when 'operation' then (select firm_id from financial_operations where id = (j->>'operation_id')::uuid)
    when 'loan'      then (select firm_id from loans   where id = (j->>'loan_id')::uuid)
    when 'credit'    then (select firm_id from credits where id = (j->>'credit_id')::uuid)
    else (j->>'firm_id')::uuid end;
$$;

-- argumentlar: firma manbai, sana ustunlari, o'zgarsa ahamiyatsiz ustunlar
create function public.guard_period()
 returns trigger language plpgsql security definer set search_path to 'public'
as $$
declare
  src text := tg_argv[0];
  dates text[] := string_to_array(tg_argv[1], ',');
  ignored text[] := string_to_array(coalesce(tg_argv[2], ''), ',');
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  fo uuid; fn uuid; changed text[]; c text;
begin
  if o is not null then fo := row_firm(o, src); end if;
  if n is not null then fn := row_firm(n, src); end if;

  if tg_op = 'UPDATE' then
    select coalesce(array_agg(key), '{}') into changed from jsonb_each(n)
     where value is distinct from o->key and key <> all (ignored);
    if cardinality(changed) = 0 then return new; end if;
    -- asosiy vositani sotish: faqat sotuv sanasi tekshiriladi
    if tg_table_name = 'fixed_assets' and changed <@ array['disposal_date','disposal_amount'] then
      dates := array['disposal_date'];
    end if;
    foreach c in array dates loop
      -- faqat boshqa sana qo'yilayotgan bo'lsa, o'zgarmagan sanalar tekshirilmaydi
      if c = any (changed) or exists (select 1 from unnest(changed) x where x <> all (string_to_array(tg_argv[1], ','))) then
        perform assert_open(fo, (o->>c)::date);
        perform assert_open(fn, (n->>c)::date);
      end if;
    end loop;
    return new;
  end if;

  foreach c in array dates loop
    perform assert_open(coalesce(fn, fo), (coalesce(n, o)->>c)::date);
  end loop;

  -- ota yozuv o'chirilsa, bog'liq to'lovlar ham ketadi: ularning oyi ham ochiq bo'lishi kerak
  if tg_op = 'DELETE' then
    if tg_table_name = 'financial_operations' then
      perform assert_open(fo, payment_date) from payments where operation_id = old.id;
    elsif tg_table_name = 'loans' then
      perform assert_open(fo, repayment_date) from loan_repayments where loan_id = old.id;
    elsif tg_table_name = 'credits' then
      perform assert_open(fo, payment_date) from credit_payments where credit_id = old.id;
    end if;
    return old;
  end if;
  return new;
end $$;

create trigger trg_davr before insert or update or delete on public.financial_operations for each row execute function public.guard_period('firm', 'accrual_date', 'paid_amount,status');
create trigger trg_davr before insert or update or delete on public.payments for each row execute function public.guard_period('operation', 'payment_date');
create trigger trg_davr before insert or update or delete on public.account_transfers for each row execute function public.guard_period('firm', 'sent_date,received_date', 'status');
create trigger trg_davr before insert or update or delete on public.loans for each row execute function public.guard_period('firm', 'issue_date');
create trigger trg_davr before insert or update or delete on public.loan_repayments for each row execute function public.guard_period('loan', 'repayment_date');
create trigger trg_davr before insert or update or delete on public.credits for each row execute function public.guard_period('firm', 'issue_date');
create trigger trg_davr before insert or update or delete on public.credit_payments for each row execute function public.guard_period('credit', 'payment_date');
create trigger trg_davr before insert or update or delete on public.capital_entries for each row execute function public.guard_period('firm', 'entry_date');
create trigger trg_davr before insert or update or delete on public.dividends for each row execute function public.guard_period('firm', 'payment_date');
create trigger trg_davr before insert or update or delete on public.investments_received for each row execute function public.guard_period('firm', 'received_date');
create trigger trg_davr before insert or update or delete on public.fixed_assets for each row execute function public.guard_period('firm', 'purchase_date,disposal_date');
create trigger trg_davr before insert or update or delete on public.cash_accounts for each row execute function public.guard_period('firm', 'opening_balance_date', 'name,is_active,sort_order,account_type');

-- Kategoriya turini o'zgartirish yopilgan oylar hisobotini o'zgartirib yuboradi
create function public.guard_category_period()
 returns trigger language plpgsql security definer set search_path to 'public'
as $$
begin
  if (new.type, new.pnl_section, new.cf_activity) is distinct from (old.type, old.pnl_section, old.cf_activity) then
    perform assert_open(old.firm_id, x.d) from (
      select fo.accrual_date as d from financial_operations fo where fo.category_id = old.id
      union select p.payment_date from payments p join financial_operations fo on fo.id = p.operation_id where fo.category_id = old.id) x;
  end if;
  return new;
end $$;
create trigger trg_davr before update on public.categories for each row execute function public.guard_category_period();

-- Firmani butunlay o'chirishda avval qulflar olib tashlanadi
create or replace function public.delete_firm(f uuid)
 returns void language plpgsql security definer set search_path to 'public'
as $$
begin
  if not (public.fh_is_buxgalter(f)
    or exists (select 1 from public.firms fr where fr.id = f and fr.created_by = auth.uid())) then
    raise exception 'Bu firmani o''chirishga ruxsatingiz yo''q';
  end if;
  delete from public.period_locks where firm_id = f;
  delete from public.payments p using public.financial_operations fo where p.operation_id = fo.id and fo.firm_id = f;
  delete from public.financial_operations where firm_id = f;
  delete from public.account_transfers where firm_id = f;
  delete from public.loan_repayments lr using public.loans l where lr.loan_id = l.id and l.firm_id = f;
  delete from public.loans where firm_id = f;
  delete from public.credit_payments cp using public.credits c where cp.credit_id = c.id and c.firm_id = f;
  delete from public.credits where firm_id = f;
  delete from public.dividends where firm_id = f;
  delete from public.investments_received where firm_id = f;
  delete from public.capital_entries where firm_id = f;
  delete from public.fixed_assets where firm_id = f;
  delete from public.categories where firm_id = f;
  delete from public.contragents where firm_id = f;
  delete from public.cash_accounts where firm_id = f;
  begin delete from public.reports where firm_id = f; exception when undefined_table then null; end;
  begin delete from public.budgets where firm_id = f; exception when undefined_table then null; end;
  delete from public.firm_members where firm_id = f;
  delete from public.firms where id = f;
end $$;

-- yordamchi funksiyalarni tashqaridan chaqirib bo'lmaydi
revoke execute on function public.assert_open(uuid, date), public.row_firm(jsonb, text) from public, anon, authenticated;
