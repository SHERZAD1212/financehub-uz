-- O'zgarishlar tarixi: kim, qachon, nimani, qaysi qiymatdan o'zgartirdi.
-- Yozuvni faqat triggerlar qo'shadi, uni o'zgartirib yoki o'chirib bo'lmaydi.
create table public.audit_log (
  id bigint generated always as identity primary key,
  firm_id uuid,                -- ataylab bog'lanmagan: firma o'chirilsa ham tarix qoladi
  at timestamptz not null default now(),
  actor uuid,                  -- bo'sh bo'lsa: bazada to'g'ridan-to'g'ri qilingan
  actor_email text,
  table_name text not null,
  row_id text,
  action text not null check (action in ('INSERT','UPDATE','DELETE')),
  old_data jsonb,
  new_data jsonb
);
create index audit_log_firm on public.audit_log (firm_id, id desc);
create index audit_log_row on public.audit_log (row_id);
alter table public.audit_log enable row level security;
create policy audit_log_read on public.audit_log for select using (public.fh_is_member(firm_id));
revoke all on public.audit_log from anon, authenticated;
grant select on public.audit_log to authenticated;

create function public.audit_log_frozen()
 returns trigger language plpgsql set search_path to 'public'
as $$ begin raise exception 'Tarixni o''zgartirib yoki o''chirib bo''lmaydi'; end $$;
create trigger trg_muzlatilgan before update or delete or truncate on public.audit_log
  for each statement execute function public.audit_log_frozen();

create function public.write_audit()
 returns trigger language plpgsql security definer set search_path to 'public'
as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  r jsonb := coalesce(n, o);
  f uuid;
  parent text;
begin
  -- to'lov kiritilganda avtomat yangilanadigan ustunlar tarixga alohida yozilmaydi
  if tg_op = 'UPDATE' and (case when tg_table_name = 'financial_operations'
        then (o - 'paid_amount' - 'status') = (n - 'paid_amount' - 'status') else o = n end) then
    return new;
  end if;

  if tg_table_name = 'firms' then
    f := (r->>'id')::uuid;
  else
    parent := coalesce(r->>'operation_id', r->>'loan_id', r->>'credit_id');
    f := coalesce((r->>'firm_id')::uuid, case
      when r ? 'operation_id' then (select firm_id from financial_operations where id = parent::uuid)
      when r ? 'loan_id'      then (select firm_id from loans where id = parent::uuid)
      when r ? 'credit_id'    then (select firm_id from credits where id = parent::uuid)
    end);
    -- ota yozuv bilan birga o'chayotgan bo'lsa, firma tarixdan olinadi
    if f is null and parent is not null then
      select firm_id into f from audit_log where row_id = parent order by id desc limit 1;
    end if;
  end if;

  insert into audit_log (firm_id, actor, actor_email, table_name, row_id, action, old_data, new_data)
  values (f, auth.uid(), (select email from profiles where id = auth.uid()), tg_table_name, r->>'id', tg_op, o, n);
  return case when tg_op = 'DELETE' then old else new end;
end $$;

do $$
declare t text;
begin
  foreach t in array array['account_transfers','budgets','capital_entries','cash_accounts','categories','contragents',
    'credit_payments','credits','dividends','financial_operations','firm_members','firms','fixed_assets',
    'investments_received','invoices','kassa','loan_repayments','loans','payments','period_locks','reports']
  loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('create trigger trg_tarix after insert or update on public.%I for each row execute function public.write_audit()', t);
    -- o'chirishda oldin yoziladi: bog'liq yozuvlar firmani shu qatordan topadi
    execute format('create trigger trg_tarix_ochirish before delete on public.%I for each row execute function public.write_audit()', t);
  end loop;
end $$;
