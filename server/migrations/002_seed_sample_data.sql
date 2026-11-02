-- PulseLink Sample Seed Data for testing emergency dispatch
-- Location coordinates centered around Addis Ababa, Ethiopia (longitude, latitude)

-- 1. Create a requester profile
insert into public.profiles (id, full_name, phone_number)
values
  ('11111111-1111-1111-1111-111111111111', 'Dr. Abebe Bekele (Dispatcher)', '+251911000001')
on conflict (id) do nothing;

-- 2. Create sample hospitals
-- Tikur Anbessa Hospital (Black Lion) ~ (38.7515, 9.0192)
-- St. Paul's Hospital Millennium Medical College ~ (38.7300, 9.0550)
insert into public.hospitals (id, name, location)
values
  ('22222222-2222-2222-2222-222222222222', 'Tikur Anbessa Specialized Hospital', st_point(38.7515, 9.0192)::geography),
  ('33333333-3333-3333-3333-333333333333', 'St. Paul''s Hospital', st_point(38.7300, 9.0550)::geography)
on conflict (id) do nothing;

-- 3. Add Hospital Stock
-- Tikur Anbessa has 2 units of A+, 0 units of O-
-- St. Paul has 5 units of O+, 3 units of O-
insert into public.hospital_stock (hospital_id, blood_type, units_available)
values
  ('22222222-2222-2222-2222-222222222222', 'A+', 2),
  ('22222222-2222-2222-2222-222222222222', 'O-', 0),
  ('33333333-3333-3333-3333-333333333333', 'O+', 5),
  ('33333333-3333-3333-3333-333333333333', 'O-', 3),
  ('33333333-3333-3333-3333-333333333333', 'A+', 4)
on conflict (hospital_id, blood_type) do update
set units_available = excluded.units_available;

-- 4. Create Sample Donors & Profiles
-- Donor 1: O- eligible donor within 3km of Tikur Anbessa
insert into public.profiles (id, full_name, phone_number)
values
  ('44444444-4444-4444-4444-444444444444', 'Tiruneh Getachew', '+251911223344'),
  ('55555555-5555-5555-5555-555555555555', 'Sara Tesfaye', '+251922334455')
on conflict (id) do nothing;

insert into public.donors (id, profile_id, blood_type, available, last_donation_date, location)
values
  ('66666666-6666-6666-6666-666666666666', '44444444-4444-4444-4444-444444444444', 'O-', true, null, st_point(38.7530, 9.0200)::geography),
  ('77777777-7777-7777-7777-777777777777', '55555555-5555-5555-5555-555555555555', 'O+', true, current_date - 120, st_point(38.7400, 9.0300)::geography)
on conflict (id) do nothing;
