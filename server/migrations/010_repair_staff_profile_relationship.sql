-- Repair installations where hospital_staff existed before migration 003.
-- CREATE TABLE IF NOT EXISTS does not add constraints to existing tables.
begin;

do $$
begin
  if not exists (
    select 1
    from pg_constraint c
    where c.contype = 'f'
      and c.conrelid = 'public.hospital_staff'::regclass
      and c.confrelid = 'public.profiles'::regclass
      and c.conkey = array[(select attnum from pg_attribute
        where attrelid = 'public.hospital_staff'::regclass and attname = 'user_id')]::smallint[]
      and c.confkey = array[(select attnum from pg_attribute
        where attrelid = 'public.profiles'::regclass and attname = 'id')]::smallint[]
  ) then
    -- Backfill missing profiles for any existing hospital_staff records before adding constraint
    insert into public.profiles (id, full_name, role)
    select 
      s.user_id,
      coalesce(
        u.raw_user_meta_data->>'full_name',
        u.raw_user_meta_data->>'name',
        split_part(u.email, '@', 1),
        'Hospital Staff'
      ),
      'hospital_staff'
    from public.hospital_staff s
    left join auth.users u on u.id = s.user_id
    where not exists (select 1 from public.profiles p where p.id = s.user_id)
    on conflict (id) do update set role = 'hospital_staff';

    alter table public.hospital_staff
      add constraint hospital_staff_profile_relationship_fkey
      foreign key (user_id) references public.profiles(id) on delete cascade;
  end if;
end;
$$;

notify pgrst, 'reload schema';
commit;
