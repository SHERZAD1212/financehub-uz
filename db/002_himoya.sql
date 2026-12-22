-- 1) Standart kategoriyalarni faqat firma yaratish triggeri qo'sha oladi.
revoke execute on function public.seed_default_categories(uuid) from public, anon, authenticated;

-- 2) Standart hisoblarni faqat shu firmaning buxgalteri qo'sha oladi.
create or replace function public.seed_default_accounts(f uuid)
 returns void language plpgsql security definer set search_path to 'public'
as $function$
begin
  if not public.fh_is_buxgalter(f) then
    raise exception 'ruxsat yo''q';
  end if;
  insert into public.cash_accounts (firm_id, name, account_type, sort_order)
  values (f, 'Naqd', 'naqd', 10), (f, 'Bank hisobi', 'bank', 20), (f, 'Karta', 'karta', 30)
  on conflict do nothing;
end;
$function$;
revoke execute on function public.seed_default_accounts(uuid) from public, anon;
grant execute on function public.seed_default_accounts(uuid) to authenticated;

-- 3) A'zosi yo'q firmaga faqat uni yaratgan odam, faqat o'zini qo'sha oladi.
create or replace function public.firm_created_by_me(f uuid)
 returns boolean language sql stable security definer set search_path to 'public'
as $function$
  select exists (select 1 from public.firms where id = f and created_by = auth.uid());
$function$;

alter policy members_buxgalter_insert on public.firm_members
  with check (
    public.is_firm_buxgalter(firm_id)
    or (public.firm_has_no_members(firm_id) and user_id = auth.uid() and public.firm_created_by_me(firm_id))
  );
