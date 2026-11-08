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
    if exists (
      select 1 from public.hospital_staff s
      left join public.profiles p on p.id = s.user_id
      where s.user_id is not null and p.id is null
    ) then
      raise exception 'Staff assignments have missing profiles. Restore their profiles before rerunning migration 010; no assignments were deleted.';
    end if;

    alter table public.hospital_staff
      add constraint hospital_staff_profile_relationship_fkey
      foreign key (user_id) references public.profiles(id) on delete cascade;
  end if;
end;
$$;

notify pgrst, 'reload schema';
commit;
