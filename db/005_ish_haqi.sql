-- ISH HAQI: bo'limlar, xodimlar, buyruqlar, oylik hisobi.
-- Pul va xarajat mavjud financial_operations / payments orqali yuradi, shuning uchun
-- P&L, Kassa, Cash Flow va Balans qo'shimcha o'zgarishsiz ishlaydi.

create table public.hr_settings (
  firm_id uuid primary key references public.firms(id) on delete cascade,
  director_name text not null default '',
  director_title text not null default 'Direktor',
  city text not null default '',
  week_days int not null default 5 check (week_days in (5, 6)),
  advance_day int check (advance_day between 1 and 31),
  salary_day int not null default 5 check (salary_day between 1 and 31),
  income_tax numeric not null default 12 check (income_tax >= 0 and income_tax < 100),
  pension_rate numeric not null default 0.1 check (pension_rate >= 0 and pension_rate <= income_tax),
  social_tax numeric not null default 12 check (social_tax >= 0 and social_tax < 100),
  order_start int not null default 1 check (order_start > 0)
);

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  name text not null check (btrim(name) <> ''),
  category_id uuid references public.categories(id),
  created_at timestamptz not null default now(),
  unique (firm_id, name)
);

create table public.employees (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  full_name text not null check (btrim(full_name) <> ''),
  phone text,
  contract_number text,
  contract_date date,
  hired_on date,   -- faqat imzolangan buyruq o'zgartiradi
  fired_on date,
  created_at timestamptz not null default now()
);

create table public.hr_orders (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  type text not null check (type in ('hire','change','dismiss','bonus','fine','deduction','leave','unpaid_leave','trip')),
  seq int not null default 0,
  number text not null default '',
  order_date date not null,
  effective_date date not null,
  date_to date,
  data jsonb not null default '{}',
  body text not null,
  status text not null default 'draft' check (status in ('draft','signed','cancelled')),
  scan_path text,
  signed_on date,
  created_at timestamptz not null default now(),
  check (date_to is null or date_to >= effective_date)
);
create unique index hr_orders_raqam on public.hr_orders (firm_id, (extract(year from order_date)), seq);

-- Kelishuv shartlari: qaysi sanadan, qaysi bo'lim, qanday haq
create table public.employee_terms (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  order_id uuid not null references public.hr_orders(id) on delete cascade,
  from_date date not null,
  department_id uuid not null references public.departments(id),
  position text not null,
  pay_type text not null check (pay_type in ('fixed','daily','hourly','piece','percent','manual')),
  rate numeric not null default 0 check (rate >= 0),
  percent numeric not null default 0 check (percent >= 0 and percent <= 100),
  by_days boolean not null default true,
  is_net boolean not null default false,
  unique (employee_id, from_date)
);

create table public.employee_docs (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  name text not null,
  path text not null,
  created_at timestamptz not null default now()
);

create table public.payroll_runs (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  month date not null check (month = date_trunc('month', month)::date),
  norm_days numeric check (norm_days > 0 and norm_days <= 31),
  status text not null default 'draft' check (status in ('draft','posted')),
  posted_at timestamptz,
  unique (firm_id, month)
);

create table public.payroll_items (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  run_id uuid not null references public.payroll_runs(id) on delete cascade,
  employee_id uuid not null references public.employees(id),
  department_id uuid references public.departments(id),
  input jsonb not null default '{}',
  detail jsonb not null default '{}',
  gross numeric not null default 0,
  income_tax numeric not null default 0,
  pension numeric not null default 0,
  social_tax numeric not null default 0,
  deduction numeric not null default 0,
  net numeric not null default 0,
  operation_id uuid unique references public.financial_operations(id),
  unique (run_id, employee_id)
);

create table public.payroll_tax_ops (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms(id) on delete cascade,
  run_id uuid not null references public.payroll_runs(id) on delete cascade,
  department_id uuid not null references public.departments(id),
  kind text not null check (kind in ('income_tax','pension','social_tax')),
  operation_id uuid not null unique references public.financial_operations(id),
  unique (run_id, department_id, kind)
);

-- ── Ruxsatlar: a'zo (direktor) ko'radi, buxgalter yozadi ──
do $$
declare t text;
begin
  foreach t in array array['hr_settings','departments','employees','hr_orders','employee_terms','employee_docs',
    'payroll_runs','payroll_items','payroll_tax_ops'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.fh_is_member(firm_id))', t || '_read', t);
  end loop;
  -- qolgan jadvallarga faqat quyidagi funksiyalar yozadi
  foreach t in array array['hr_settings','departments','employees','hr_orders','employee_docs'] loop
    execute format('grant insert, update, delete on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.fh_is_buxgalter(firm_id)) with check (public.fh_is_buxgalter(firm_id))', t || '_write', t);
  end loop;
end $$;

-- ── Bo'lim ochilganda P&L qatori (kategoriya) o'zi ochiladi ──
create function public.department_category() returns trigger
 language plpgsql security definer set search_path to 'public'
as $$
declare label text := 'Ish haqi — ' || btrim(new.name);
begin
  new.name := btrim(new.name);
  if tg_op = 'UPDATE' then
    if new.firm_id <> old.firm_id then raise exception 'Bo''limni boshqa firmaga o''tkazib bo''lmaydi'; end if;
    new.category_id := old.category_id;
    if new.name <> old.name then update categories set name = label where id = old.category_id; end if;
    return new;
  end if;
  insert into categories (firm_id, name, type, pnl_section, cf_activity, sort_order)
  values (new.firm_id, label, 'expense', 'opex', 'operating', 31)
  on conflict (firm_id, name) do update set name = excluded.name
  returning id into new.category_id;
  return new;
end $$;
create trigger trg_bolim before insert or update on public.departments for each row execute function public.department_category();

-- ── Xodimning ishga kirgan / ketgan sanasini faqat buyruq belgilaydi ──
create function public.employee_guard() returns trigger
 language plpgsql set search_path to 'public'
as $$
begin
  if coalesce(current_setting('raqamx.ish_haqi', true), '') = 'on' then return coalesce(new, old); end if;
  if tg_op = 'DELETE' then
    if exists (select 1 from hr_orders where employee_id = old.id and status <> 'draft') then
      raise exception 'Bu xodimning imzolangan buyrug''i bor, o''chirib bo''lmaydi';
    end if;
    return old;
  end if;
  if tg_op = 'INSERT' then new.hired_on := null; new.fired_on := null; return new; end if;
  if (new.hired_on, new.fired_on, new.firm_id) is distinct from (old.hired_on, old.fired_on, old.firm_id) then
    raise exception 'Bu ma''lumot faqat imzolangan buyruq orqali o''zgaradi';
  end if;
  return new;
end $$;
create trigger trg_xodim before insert or update or delete on public.employees for each row execute function public.employee_guard();

-- ── Buyruq: raqam avtomat, imzolangandan keyin o'zgarmaydi ──
create function public.hr_order_guard() returns trigger
 language plpgsql security definer set search_path to 'public'
as $$
begin
  if coalesce(current_setting('raqamx.ish_haqi', true), '') = 'on' then return coalesce(new, old); end if;
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then raise exception 'Imzolangan buyruqni o''chirib bo''lmaydi, faqat bekor qilinadi'; end if;
    return old;
  end if;
  if not exists (select 1 from employees where id = new.employee_id and firm_id = new.firm_id) then
    raise exception 'Xodim bu firmada topilmadi';
  end if;
  if tg_op = 'INSERT' then
    new.status := 'draft'; new.scan_path := null; new.signed_on := null;
    perform pg_advisory_xact_lock(hashtext('hr_order' || new.firm_id::text));
    select greatest(coalesce(max(seq), 0) + 1, coalesce((select order_start from hr_settings where firm_id = new.firm_id), 1))
      into new.seq from hr_orders
     where firm_id = new.firm_id and extract(year from order_date) = extract(year from new.order_date);
    new.number := new.seq || '-K';
    return new;
  end if;
  if old.status <> 'draft' then raise exception 'Imzolangan buyruqni o''zgartirib bo''lmaydi'; end if;
  if (new.status, new.scan_path, new.signed_on, new.seq, new.number, new.firm_id, new.employee_id, new.type)
     is distinct from (old.status, old.scan_path, old.signed_on, old.seq, old.number, old.firm_id, old.employee_id, old.type)
     or extract(year from new.order_date) <> extract(year from old.order_date) then
    raise exception 'Buyruqning raqami, turi va holatini qo''lda o''zgartirib bo''lmaydi';
  end if;
  return new;
end $$;
create trigger trg_buyruq before insert or update or delete on public.hr_orders for each row execute function public.hr_order_guard();

-- Buyruq ta'sir qiladigan oylar tasdiqlangan bo'lmasligi kerak
create function public.hr_assert_unposted(o public.hr_orders) returns void
 language plpgsql stable security definer set search_path to 'public'
as $$
declare last_month date; m date;
begin
  last_month := case when o.type in ('hire','change','dismiss') then 'infinity'::date
                     else date_trunc('month', coalesce(o.date_to, o.effective_date))::date end;
  select min(month) into m from payroll_runs
   where firm_id = o.firm_id and status = 'posted' and month between date_trunc('month', o.effective_date)::date and last_month;
  if m is not null then
    raise exception '% oyi oyligi tasdiqlangan. Avval o''sha oy tasdig''ini bekor qiling.', to_char(m, 'MM.YYYY');
  end if;
end $$;

create function public.hr_sign_order(p_order uuid, p_path text, p_signed_on date) returns void
 language plpgsql security definer set search_path to 'public'
as $$
declare o hr_orders; e employees; d jsonb;
begin
  select * into o from hr_orders where id = p_order for update;
  if o.id is null or not fh_is_buxgalter(o.firm_id) then raise exception 'ruxsat yo''q'; end if;
  if o.status <> 'draft' then raise exception 'Bu buyruq allaqachon rasmiylashtirilgan'; end if;
  if p_signed_on is null then raise exception 'Imzolangan sanani kiriting'; end if;
  if p_path is null or p_path not like o.firm_id::text || '/%'
     or not exists (select 1 from storage.objects where bucket_id = 'hr-docs' and name = p_path) then
    raise exception 'Imzolangan nusxa yuklanmagan';
  end if;
  perform hr_assert_unposted(o);
  select * into e from employees where id = o.employee_id for update;
  d := o.data;
  perform set_config('raqamx.ish_haqi', 'on', true);

  if o.type = 'hire' then
    if e.hired_on is not null and e.fired_on is null then raise exception 'Bu xodim allaqachon ishga qabul qilingan'; end if;
    if e.fired_on is not null and o.effective_date <= e.fired_on then raise exception 'Sana avvalgi ishdan bo''shagan sanadan keyin bo''lishi kerak'; end if;
    update employees set hired_on = o.effective_date, fired_on = null where id = e.id;
  else
    if e.hired_on is null or o.effective_date < e.hired_on then raise exception 'Xodim bu sanada ishga qabul qilinmagan'; end if;
    if e.fired_on is not null and coalesce(o.date_to, o.effective_date) > e.fired_on then raise exception 'Xodim bu sanada ishdan bo''shagan'; end if;
    if o.type = 'dismiss' then
      if e.fired_on is not null then raise exception 'Xodim allaqachon ishdan bo''shagan'; end if;
      update employees set fired_on = o.effective_date where id = e.id;
    end if;
  end if;

  if o.type in ('hire','change') then
    if not exists (select 1 from departments where id = (d->>'department_id')::uuid and firm_id = o.firm_id) then
      raise exception 'Bo''lim topilmadi';
    end if;
    insert into employee_terms (firm_id, employee_id, order_id, from_date, department_id, position, pay_type, rate, percent, by_days, is_net)
    values (o.firm_id, o.employee_id, o.id, o.effective_date, (d->>'department_id')::uuid, d->>'position', d->>'pay_type',
      coalesce((d->>'rate')::numeric, 0), coalesce((d->>'percent')::numeric, 0), coalesce((d->>'by_days')::boolean, true), coalesce((d->>'is_net')::boolean, false));
  end if;

  update hr_orders set status = 'signed', scan_path = p_path, signed_on = p_signed_on where id = o.id;
  perform set_config('raqamx.ish_haqi', '', true);
exception when unique_violation then raise exception 'Bu sanadan boshlab boshqa buyruq bor';
end $$;

create function public.hr_cancel_order(p_order uuid) returns void
 language plpgsql security definer set search_path to 'public'
as $$
declare o hr_orders; prev_fired date; prev_hired date;
begin
  select * into o from hr_orders where id = p_order for update;
  if o.id is null or not fh_is_buxgalter(o.firm_id) then raise exception 'ruxsat yo''q'; end if;
  if o.status <> 'signed' then raise exception 'Faqat imzolangan buyruq bekor qilinadi'; end if;
  perform hr_assert_unposted(o);
  perform set_config('raqamx.ish_haqi', 'on', true);
  if o.type = 'hire' then
    if exists (select 1 from hr_orders where employee_id = o.employee_id and status = 'signed' and id <> o.id and effective_date >= o.effective_date) then
      raise exception 'Avval bu xodimning keyingi buyruqlarini bekor qiling';
    end if;
    -- qayta ishga olingan bo'lsa, avvalgi davr sanalari tiklanadi
    select max(effective_date) filter (where type = 'dismiss'), max(effective_date) filter (where type = 'hire')
      into prev_fired, prev_hired from hr_orders where employee_id = o.employee_id and status = 'signed' and id <> o.id;
    update employees set hired_on = prev_hired, fired_on = prev_fired where id = o.employee_id;
  elsif o.type = 'dismiss' then
    if exists (select 1 from hr_orders where employee_id = o.employee_id and status = 'signed' and type = 'hire' and effective_date > o.effective_date) then
      raise exception 'Xodim keyin qayta ishga olingan, avval o''sha buyruqni bekor qiling';
    end if;
    update employees set fired_on = null where id = o.employee_id;
  end if;
  delete from employee_terms where order_id = o.id;
  update hr_orders set status = 'cancelled' where id = o.id;
  perform set_config('raqamx.ish_haqi', '', true);
end $$;

-- ── Oylik ──
create function public.payroll_run(p_firm uuid, p_month date) returns public.payroll_runs
 language plpgsql security definer set search_path to 'public'
as $$
declare r payroll_runs; m date := date_trunc('month', p_month)::date;
begin
  if not fh_is_buxgalter(p_firm) then raise exception 'ruxsat yo''q'; end if;
  insert into payroll_runs (firm_id, month) values (p_firm, m) on conflict (firm_id, month) do nothing;
  select * into r from payroll_runs where firm_id = p_firm and month = m for update;
  return r;
end $$;

-- Xodimga tegishli yozuv (operatsiya) bo'lmasa ochadi. Oy oxiri sanasi: undan oldingi to'lov balansda avans bo'lib turadi
create function public.payroll_employee_op(r public.payroll_runs, p_employee uuid, p_department uuid) returns uuid
 language plpgsql security definer set search_path to 'public'
as $$
declare it payroll_items; op uuid; cat uuid; person text; s hr_settings; pay_day date;
begin
  select full_name into person from employees where id = p_employee and firm_id = r.firm_id;
  if person is null then raise exception 'Xodim bu firmada topilmadi'; end if;
  select category_id into cat from departments where id = p_department and firm_id = r.firm_id;
  if cat is null then raise exception '%: bo''lim topilmadi', person; end if;
  insert into payroll_items (firm_id, run_id, employee_id) values (r.firm_id, r.id, p_employee) on conflict do nothing;
  select * into it from payroll_items where run_id = r.id and employee_id = p_employee;
  if it.operation_id is not null then
    update financial_operations set category_id = cat where id = it.operation_id and category_id <> cat;
    update payroll_items set department_id = p_department where id = it.id;
    return it.operation_id;
  end if;
  select * into s from hr_settings where firm_id = r.firm_id;
  pay_day := (r.month + interval '1 month')::date;
  pay_day := least(pay_day + coalesce(s.salary_day, 5) - 1, (pay_day + interval '1 month - 1 day')::date);
  insert into financial_operations (firm_id, category_id, amount, accrual_date, due_date, is_invoice, status, paid_amount, description, created_by)
  values (r.firm_id, cat, 0, (r.month + interval '1 month - 1 day')::date, pay_day, false, 'unpaid', 0,
    person || ' — ' || to_char(r.month, 'MM.YYYY') || ' oyligi', auth.uid())
  returning id into op;
  update payroll_items set operation_id = op, department_id = p_department where id = it.id;
  return op;
end $$;

create function public.payroll_save_input(p_firm uuid, p_month date, p_norm numeric, p_inputs jsonb) returns void
 language plpgsql security definer set search_path to 'public'
as $$
declare r payroll_runs; x jsonb;
begin
  r := payroll_run(p_firm, p_month);
  if r.status = 'posted' then raise exception 'Bu oy tasdiqlangan'; end if;
  update payroll_runs set norm_days = p_norm where id = r.id;
  for x in select * from jsonb_array_elements(p_inputs) loop
    if not exists (select 1 from employees where id = (x->>'employee_id')::uuid and firm_id = p_firm) then raise exception 'Xodim topilmadi'; end if;
    insert into payroll_items (firm_id, run_id, employee_id, input) values (p_firm, r.id, (x->>'employee_id')::uuid, coalesce(x->'input', '{}'))
    on conflict (run_id, employee_id) do update set input = excluded.input;
  end loop;
end $$;

-- Tasdiqlash: har xodimga to'lanadigan summa va har bo'lim soliqlari xarajat bo'lib yoziladi
create function public.payroll_post(p_firm uuid, p_month date, p_norm numeric, p_items jsonb) returns void
 language plpgsql security definer set search_path to 'public'
as $$
declare r payroll_runs; x jsonb; op uuid; k text; t record; label text;
begin
  r := payroll_run(p_firm, p_month);
  if r.status = 'posted' then raise exception 'Bu oy allaqachon tasdiqlangan'; end if;
  if jsonb_array_length(p_items) = 0 then raise exception 'Xodim yo''q'; end if;
  perform set_config('raqamx.ish_haqi', 'on', true);

  for x in select * from jsonb_array_elements(p_items) loop
    if (x->>'gross')::numeric < 0 or (x->>'income_tax')::numeric < 0 or (x->>'pension')::numeric < 0 or (x->>'social_tax')::numeric < 0
       or (x->>'deduction')::numeric < 0 or (x->>'net')::numeric < 0
       or (x->>'gross')::numeric <> (x->>'net')::numeric + (x->>'income_tax')::numeric + (x->>'pension')::numeric + (x->>'deduction')::numeric then
      raise exception 'Oylik hisobi mos kelmadi';
    end if;
    op := payroll_employee_op(r, (x->>'employee_id')::uuid, (x->>'department_id')::uuid);
    update payroll_items set input = coalesce(x->'input', '{}'), detail = coalesce(x->'detail', '{}'), gross = (x->>'gross')::numeric,
      income_tax = (x->>'income_tax')::numeric, pension = (x->>'pension')::numeric, social_tax = (x->>'social_tax')::numeric,
      deduction = (x->>'deduction')::numeric, net = (x->>'net')::numeric
     where run_id = r.id and employee_id = (x->>'employee_id')::uuid;
    perform payroll_set_amount(op, (x->>'net')::numeric);
  end loop;

  if exists (select 1 from payroll_items i where i.run_id = r.id and i.operation_id is not null
      and not exists (select 1 from jsonb_array_elements(p_items) y where (y->>'employee_id')::uuid = i.employee_id)
      and exists (select 1 from payments where operation_id = i.operation_id)) then
    raise exception 'Avans olgan xodim ro''yxatda yo''q';
  end if;

  foreach k in array array['income_tax','pension','social_tax'] loop
    label := case k when 'income_tax' then 'Daromad solig''i (xodimlardan ushlangan)' when 'pension' then 'Shaxsiy pensiya hisobiga (INPS)' else 'Ijtimoiy soliq' end;
    for t in select i.department_id, d.category_id, sum(case k when 'income_tax' then i.income_tax when 'pension' then i.pension else i.social_tax end) as total
               from payroll_items i join departments d on d.id = i.department_id where i.run_id = r.id group by 1, 2 loop
      select operation_id into op from payroll_tax_ops where run_id = r.id and department_id = t.department_id and kind = k;
      if op is null then
        if t.total = 0 then continue; end if;
        insert into financial_operations (firm_id, category_id, amount, accrual_date, is_invoice, status, paid_amount, description, created_by)
        values (p_firm, t.category_id, 0, (r.month + interval '1 month - 1 day')::date, false, 'unpaid', 0, label || ' — ' || to_char(r.month, 'MM.YYYY'), auth.uid())
        returning id into op;
        insert into payroll_tax_ops (firm_id, run_id, department_id, kind, operation_id) values (p_firm, r.id, t.department_id, k, op);
      end if;
      perform payroll_set_amount(op, t.total);
    end loop;
  end loop;
  update payroll_runs set status = 'posted', posted_at = now(), norm_days = p_norm where id = r.id;
  perform set_config('raqamx.ish_haqi', '', true);
end $$;

create function public.payroll_set_amount(p_op uuid, p_amount numeric) returns void
 language sql security definer set search_path to 'public'
as $$
  update financial_operations set amount = p_amount,
    status = case when paid_amount <= 0 then 'unpaid' when paid_amount >= p_amount then 'paid' else 'partial' end
   where id = p_op;
$$;

-- Tasdiqni bekor qilish: hisoblangan qism olib tashlanadi, berilgan pul (avans) joyida qoladi
create function public.payroll_unpost(p_firm uuid, p_month date) returns void
 language plpgsql security definer set search_path to 'public'
as $$
declare r payroll_runs; t record;
begin
  r := payroll_run(p_firm, p_month);
  if r.status <> 'posted' then raise exception 'Bu oy tasdiqlanmagan'; end if;
  if exists (select 1 from payroll_tax_ops x join payments p on p.operation_id = x.operation_id where x.run_id = r.id) then
    raise exception 'Bu oyning soliqlari to''langan. Avval soliq to''lovini o''chiring.';
  end if;
  perform set_config('raqamx.ish_haqi', 'on', true);
  for t in select operation_id from payroll_items where run_id = r.id and operation_id is not null loop
    perform payroll_set_amount(t.operation_id, (select coalesce(sum(amount), 0) from payments where operation_id = t.operation_id));
  end loop;
  for t in delete from payroll_tax_ops where run_id = r.id returning operation_id loop
    delete from financial_operations where id = t.operation_id;
  end loop;
  update payroll_items set gross = 0, income_tax = 0, pension = 0, social_tax = 0, deduction = 0, net = 0, detail = '{}' where run_id = r.id;
  update payroll_runs set status = 'draft', posted_at = null where id = r.id;
  perform set_config('raqamx.ish_haqi', '', true);
end $$;

-- Avans (tasdiqdan oldin) yoki oylik (tasdiqdan keyin) to'lash
create function public.payroll_pay(p_firm uuid, p_month date, p_employee uuid, p_department uuid, p_amount numeric, p_account uuid, p_date date, p_method text) returns void
 language plpgsql security definer set search_path to 'public'
as $$
declare r payroll_runs; op uuid;
begin
  r := payroll_run(p_firm, p_month);
  if not exists (select 1 from cash_accounts where id = p_account and firm_id = p_firm) then raise exception 'Hisob topilmadi'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Summani kiriting'; end if;
  if r.status = 'posted' then
    select operation_id into op from payroll_items where run_id = r.id and employee_id = p_employee;
    if op is null then raise exception 'Bu xodimga shu oyda oylik hisoblanmagan'; end if;
  else
    perform set_config('raqamx.ish_haqi', 'on', true);
    op := payroll_employee_op(r, p_employee, p_department);
    perform set_config('raqamx.ish_haqi', '', true);
  end if;
  insert into payments (operation_id, account_id, amount, payment_date, payment_method, note)
  values (op, p_account, p_amount, p_date, p_method, case when r.status = 'posted' then 'Oylik' else 'Avans' end);
end $$;

-- To'lov Kassadan qo'shilsa yoki o'chirilsa ham summa mos qoladi
create function public.payroll_payment_sync() returns trigger
 language plpgsql security definer set search_path to 'public'
as $$
declare op uuid := coalesce(new.operation_id, old.operation_id); st text; total numeric; due numeric; flag text;
begin
  select r.status into st from payroll_items i join payroll_runs r on r.id = i.run_id where i.operation_id = op;
  if st is null then
    select r.status into st from payroll_tax_ops i join payroll_runs r on r.id = i.run_id where i.operation_id = op;
  end if;
  if st is null then return coalesce(new, old); end if;
  select coalesce(sum(amount), 0) into total from payments where operation_id = op;
  if st = 'draft' then
    flag := coalesce(current_setting('raqamx.ish_haqi', true), '');
    perform set_config('raqamx.ish_haqi', 'on', true);
    update financial_operations set amount = total, paid_amount = total, status = case when total > 0 then 'paid' else 'unpaid' end where id = op;
    perform set_config('raqamx.ish_haqi', flag, true);
  elsif tg_op <> 'DELETE' then
    select amount into due from financial_operations where id = op;
    if total > due then raise exception 'To''lov hisoblangan summadan oshib ketdi (qoldiq: %)', trim(to_char(greatest(due - total + new.amount, 0), 'FM999999999999990')); end if;
  end if;
  return coalesce(new, old);
end $$;
create trigger trg_payroll_sync after insert or update or delete on public.payments for each row execute function public.payroll_payment_sync();

-- Oylik yozuvini Operatsiyalar bo'limidan o'zgartirib bo'lmaydi
create function public.payroll_op_guard() returns trigger
 language plpgsql security definer set search_path to 'public'
as $$
begin
  if coalesce(current_setting('raqamx.ish_haqi', true), '') = 'on' then return coalesce(new, old); end if;
  if tg_op = 'UPDATE' and (new.amount, new.category_id, new.accrual_date, new.firm_id) is not distinct from (old.amount, old.category_id, old.accrual_date, old.firm_id) then
    return new;
  end if;
  if exists (select 1 from payroll_items where operation_id = old.id) or exists (select 1 from payroll_tax_ops where operation_id = old.id) then
    raise exception 'Bu yozuv oylik hisobidan kelgan. Uni "Ish haqi" bo''limida o''zgartiring.';
  end if;
  return coalesce(new, old);
end $$;
create trigger trg_oylik_himoya before update or delete on public.financial_operations for each row execute function public.payroll_op_guard();

-- ── O'zgarishlar tarixi ──
do $$
declare t text;
begin
  foreach t in array array['departments','employees','hr_orders','employee_terms','employee_docs','payroll_runs','payroll_items'] loop
    execute format('create trigger trg_tarix after insert or update on public.%I for each row execute function public.write_audit()', t);
    execute format('create trigger trg_tarix_ochirish before delete on public.%I for each row execute function public.write_audit()', t);
  end loop;
end $$;

-- ── Firmani o'chirish: oylik yozuvlari operatsiyalardan oldin ketadi ──
create or replace function public.delete_firm(f uuid)
 returns void language plpgsql security definer set search_path to 'public'
as $$
begin
  if not (public.fh_is_buxgalter(f)
    or exists (select 1 from public.firms fr where fr.id = f and fr.created_by = auth.uid())) then
    raise exception 'Bu firmani o''chirishga ruxsatingiz yo''q';
  end if;
  perform set_config('raqamx.ish_haqi', 'on', true);
  delete from public.payroll_tax_ops where firm_id = f;
  delete from public.payroll_items where firm_id = f;
  delete from public.payroll_runs where firm_id = f;
  delete from public.employee_docs where firm_id = f;
  delete from public.employee_terms where firm_id = f;
  delete from public.hr_orders where firm_id = f;
  delete from public.employees where firm_id = f;
  delete from public.departments where firm_id = f;
  delete from public.hr_settings where firm_id = f;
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
  perform set_config('raqamx.ish_haqi', '', true);
end $$;

-- ── Funksiyalarni kim chaqira oladi ──
revoke execute on function public.hr_assert_unposted(public.hr_orders), public.payroll_run(uuid, date),
  public.payroll_employee_op(public.payroll_runs, uuid, uuid), public.payroll_set_amount(uuid, numeric),
  public.department_category(), public.employee_guard(), public.hr_order_guard(), public.payroll_payment_sync(), public.payroll_op_guard()
  from public, anon, authenticated;
revoke execute on function public.hr_sign_order(uuid, text, date), public.hr_cancel_order(uuid),
  public.payroll_save_input(uuid, date, numeric, jsonb), public.payroll_post(uuid, date, numeric, jsonb), public.payroll_unpost(uuid, date),
  public.payroll_pay(uuid, date, uuid, uuid, numeric, uuid, date, text) from public, anon;
grant execute on function public.hr_sign_order(uuid, text, date), public.hr_cancel_order(uuid),
  public.payroll_save_input(uuid, date, numeric, jsonb), public.payroll_post(uuid, date, numeric, jsonb), public.payroll_unpost(uuid, date),
  public.payroll_pay(uuid, date, uuid, uuid, numeric, uuid, date, text) to authenticated;

-- ── Hujjatlar ombori: yopiq, papka nomi = firma ──
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hr-docs', 'hr-docs', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png']);
create policy hr_docs_read on storage.objects for select to authenticated
  using (bucket_id = 'hr-docs' and public.fh_is_member(((storage.foldername(name))[1])::uuid));
create policy hr_docs_add on storage.objects for insert to authenticated
  with check (bucket_id = 'hr-docs' and public.fh_is_buxgalter(((storage.foldername(name))[1])::uuid));
-- imzolangan buyruq nusxasini o'chirib bo'lmaydi
create policy hr_docs_remove on storage.objects for delete to authenticated
  using (bucket_id = 'hr-docs' and public.fh_is_buxgalter(((storage.foldername(name))[1])::uuid)
    and not exists (select 1 from public.hr_orders o where o.scan_path = name));
