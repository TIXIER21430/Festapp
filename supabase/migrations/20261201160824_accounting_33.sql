-- Additive migration. Memberships, snapshots and existing buckets are untouched.
create table public.festapp_accounting_entries (
  space_id uuid not null references public.festapp_spaces(id),
  id uuid not null,
  folder_key text not null check (folder_key in ('consumables','misc','income','bank-fees','investment','bank')
    or (folder_key like 'event:%' and length(folder_key) between 7 and 206)),
  folder_name text not null check (length(btrim(folder_name)) between 1 and 200),
  booked_on date not null check (booked_on between '1900-01-01' and '2099-12-31'),
  title text not null check (length(btrim(title)) between 1 and 2000),
  kind text not null check (kind in ('expense','revenue','transfer','statement','till_sale','till_refund','matched','pending')),
  amount_cents integer not null check (amount_cents between 0 and 100000000),
  file_name text check (length(btrim(file_name)) between 1 and 255),
  source_id text check (length(source_id) between 1 and 200),
  payment text check (payment in ('Espèces','Carte (paiement externe)')),
  related_id uuid,
  related_kind text generated always as (case when related_id is not null then 'till_sale' end) stored,
  primary key (space_id,id),
  unique (space_id,source_id),
  unique (space_id,id,folder_key,amount_cents,kind),
  foreign key (space_id,related_id,folder_key,amount_cents,related_kind)
    references public.festapp_accounting_entries (space_id,id,folder_key,amount_cents,kind),
  check ((kind = 'statement') = (folder_key = 'bank')),
  check (case when kind = 'statement' then amount_cents = 0 and file_name is not null else amount_cents > 0 end),
  check ((kind in ('till_refund','matched')) = (related_id is not null)),
  check ((kind = 'till_sale') = (payment is not null)),
  check (kind not in ('till_sale','till_refund','matched','pending') or folder_key like 'event:%')
);
create unique index festapp_accounting_one_relation_per_kind
  on public.festapp_accounting_entries (space_id,related_id,kind) where related_id is not null;

create table public.festapp_accounting_funds (
  space_id uuid not null references public.festapp_spaces(id),
  folder_key text not null check (folder_key like 'event:%' and length(folder_key) between 7 and 206),
  folder_name text not null check (length(btrim(folder_name)) between 1 and 200),
  exercise integer not null check (exercise between 1900 and 2099),
  amount_cents integer not null check (amount_cents between 0 and 100000000),
  primary key (space_id,folder_key,exercise)
);

alter table public.festapp_accounting_entries enable row level security;
alter table public.festapp_accounting_funds enable row level security;
revoke all on public.festapp_accounting_entries, public.festapp_accounting_funds from public, anon, authenticated;
grant select, insert on public.festapp_accounting_entries, public.festapp_accounting_funds to authenticated;
grant update (file_name, kind, amount_cents, booked_on) on public.festapp_accounting_entries to authenticated;
grant update (amount_cents, folder_name) on public.festapp_accounting_funds to authenticated;

create policy accounting_entries_read on public.festapp_accounting_entries for select to authenticated
  using (exists (select 1 from public.festapp_members m
    where m.space_id = festapp_accounting_entries.space_id and m.user_id = (select auth.uid())));
create policy accounting_entries_insert on public.festapp_accounting_entries for insert to authenticated
  with check (exists (select 1 from public.festapp_members m
    where m.space_id = festapp_accounting_entries.space_id and m.user_id = (select auth.uid())
      and m.role in ('admin','editor')));
create policy accounting_entries_attach on public.festapp_accounting_entries for update to authenticated
  using (exists (select 1 from public.festapp_members m
    where m.space_id = festapp_accounting_entries.space_id and m.user_id = (select auth.uid())
      and m.role in ('admin','editor')))
  with check (exists (select 1 from public.festapp_members m
    where m.space_id = festapp_accounting_entries.space_id and m.user_id = (select auth.uid())
      and m.role in ('admin','editor')));

create function public.festapp_guard_accounting_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (old.file_name is not null and new.file_name is distinct from old.file_name)
    or ((new.kind, new.amount_cents, new.booked_on) is distinct from (old.kind, old.amount_cents, old.booked_on)
        and not (old.kind = 'pending' and new.kind = 'expense')) then
    raise exception 'Modification comptable non permise' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.festapp_guard_accounting_update() from public, anon, authenticated;
create trigger festapp_guard_accounting_update before update on public.festapp_accounting_entries
  for each row execute function public.festapp_guard_accounting_update();

create policy accounting_funds_read on public.festapp_accounting_funds for select to authenticated
  using (exists (select 1 from public.festapp_members m
    where m.space_id = festapp_accounting_funds.space_id and m.user_id = (select auth.uid())));
create policy accounting_funds_insert on public.festapp_accounting_funds for insert to authenticated
  with check (exists (select 1 from public.festapp_members m
    where m.space_id = festapp_accounting_funds.space_id and m.user_id = (select auth.uid())
      and m.role in ('admin','editor')));
create policy accounting_funds_update on public.festapp_accounting_funds for update to authenticated
  using (exists (select 1 from public.festapp_members m
    where m.space_id = festapp_accounting_funds.space_id and m.user_id = (select auth.uid())
      and m.role in ('admin','editor')))
  with check (exists (select 1 from public.festapp_members m
    where m.space_id = festapp_accounting_funds.space_id and m.user_id = (select auth.uid())
      and m.role in ('admin','editor')));

create function public.festapp_set_accounting_fund(p_space uuid, p_folder text, p_name text, p_exercise integer, p_amount integer)
returns void language sql security invoker set search_path = '' as $$
  insert into public.festapp_accounting_funds (space_id, folder_key, folder_name, exercise, amount_cents)
    values (p_space, p_folder, p_name, p_exercise, p_amount)
    on conflict (space_id, folder_key, exercise)
    do update set amount_cents = excluded.amount_cents, folder_name = excluded.folder_name;
$$;
revoke all on function public.festapp_set_accounting_fund(uuid,text,text,integer,integer) from public, anon, authenticated;
grant execute on function public.festapp_set_accounting_fund(uuid,text,text,integer,integer) to authenticated;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
  values ('festapp-accounting-pdfs','festapp-accounting-pdfs',false,20971520,array['application/pdf']);

-- A named PDF is tied to one authorized row. Objects cannot be overwritten by clients.
create policy accounting_pdfs_read on storage.objects for select to authenticated
  using (bucket_id = 'festapp-accounting-pdfs' and exists (
    select 1 from public.festapp_accounting_entries e
    where e.file_name is not null and storage.objects.name = e.space_id::text || '/' || e.id::text || '.pdf'
  ));
create policy accounting_pdfs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'festapp-accounting-pdfs' and exists (
    select 1 from public.festapp_accounting_entries e
    join public.festapp_members m on m.space_id = e.space_id
    where m.user_id = (select auth.uid()) and m.role in ('admin','editor') and e.file_name is not null
      and storage.objects.name = e.space_id::text || '/' || e.id::text || '.pdf'
  ));
