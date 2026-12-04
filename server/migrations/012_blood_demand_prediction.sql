-- PulseLink Blood Demand Prediction & Component Schema
-- Extends emergency alerts and blood inventory with blood component categorization
-- Supports forecasting by hospital, blood group, and blood component.

-- 1. Extend emergency_alerts with blood_component
alter table public.emergency_alerts 
  add column if not exists blood_component text not null default 'whole_blood'
  check (blood_component in ('whole_blood', 'red_blood_cells', 'platelets', 'plasma', 'cryoprecipitate'));

create index if not exists idx_emergency_alerts_prediction 
  on public.emergency_alerts(hospital_id, blood_type, blood_component, created_at);

-- 2. Extend blood_inventory with blood_component
alter table public.blood_inventory 
  add column if not exists blood_component text not null default 'whole_blood';

create index if not exists idx_blood_inventory_component 
  on public.blood_inventory(hospital_id, blood_type, blood_component);
