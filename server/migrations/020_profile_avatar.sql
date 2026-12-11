-- PulseLink Migration 020: Add optional profile avatar_url column
alter table public.profiles
  add column if not exists avatar_url text;
