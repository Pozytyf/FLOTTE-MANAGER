-- Add the two operational roles while keeping admin as the global platform role.
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'manager';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'fleet_manager';
