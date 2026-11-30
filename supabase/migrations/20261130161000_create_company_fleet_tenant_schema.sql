-- Tenant foundation for FLOTTE-MANAGER.
-- Columns remain nullable during the application rollout; a later migration
-- will enforce tenant ownership after all create/update paths supply the IDs.

CREATE TABLE public.companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 180),
  legal_name text,
  registration_number text,
  tax_number text,
  email text,
  phone text,
  address text,
  country_code char(2) NOT NULL DEFAULT 'CI',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'archived')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.fleets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 120),
  code text,
  description text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fleets_company_code_unique UNIQUE (company_id, code),
  CONSTRAINT fleets_company_id_id_unique UNIQUE (company_id, id)
);

-- A manager is assigned to exactly one company.
CREATE TABLE public.company_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT company_memberships_one_company_per_user UNIQUE (user_id),
  CONSTRAINT company_memberships_company_user_unique UNIQUE (company_id, user_id)
);

-- A fleet manager can be assigned to one or more fleets within a company.
CREATE TABLE public.fleet_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  fleet_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fleet_memberships_company_fleet_fk
    FOREIGN KEY (company_id, fleet_id)
    REFERENCES public.fleets(company_id, id) ON DELETE CASCADE,
  CONSTRAINT fleet_memberships_fleet_user_unique UNIQUE (fleet_id, user_id)
);

CREATE INDEX fleets_company_id_idx ON public.fleets(company_id);
CREATE INDEX company_memberships_company_id_idx ON public.company_memberships(company_id);
CREATE INDEX fleet_memberships_user_id_idx ON public.fleet_memberships(user_id);
CREATE INDEX fleet_memberships_user_company_idx ON public.fleet_memberships(user_id, company_id);

-- Company/fleet ownership is explicit on every operational and financial row.
ALTER TABLE public.vehicles ADD COLUMN company_id uuid REFERENCES public.companies(id) ON DELETE RESTRICT;
ALTER TABLE public.vehicles ADD COLUMN fleet_id uuid;
ALTER TABLE public.drivers ADD COLUMN company_id uuid REFERENCES public.companies(id) ON DELETE RESTRICT;
ALTER TABLE public.drivers ADD COLUMN fleet_id uuid;
ALTER TABLE public.drivers ADD COLUMN auth_user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.incomes ADD COLUMN company_id uuid REFERENCES public.companies(id) ON DELETE RESTRICT;
ALTER TABLE public.incomes ADD COLUMN fleet_id uuid;
ALTER TABLE public.expenses ADD COLUMN company_id uuid REFERENCES public.companies(id) ON DELETE RESTRICT;
ALTER TABLE public.expenses ADD COLUMN fleet_id uuid;
ALTER TABLE public.maintenance ADD COLUMN company_id uuid REFERENCES public.companies(id) ON DELETE RESTRICT;
ALTER TABLE public.maintenance ADD COLUMN fleet_id uuid;
ALTER TABLE public.recurring_expenses ADD COLUMN company_id uuid REFERENCES public.companies(id) ON DELETE RESTRICT;
ALTER TABLE public.recurring_expenses ADD COLUMN fleet_id uuid;
ALTER TABLE public.shifts ADD COLUMN company_id uuid REFERENCES public.companies(id) ON DELETE RESTRICT;
ALTER TABLE public.shifts ADD COLUMN fleet_id uuid;
ALTER TABLE public.documents ADD COLUMN company_id uuid REFERENCES public.companies(id) ON DELETE RESTRICT;
ALTER TABLE public.documents ADD COLUMN fleet_id uuid;
ALTER TABLE public.vehicle_gps_devices ADD COLUMN company_id uuid REFERENCES public.companies(id) ON DELETE RESTRICT;
ALTER TABLE public.vehicle_gps_devices ADD COLUMN fleet_id uuid;
ALTER TABLE public.vehicle_gps_imports ADD COLUMN company_id uuid REFERENCES public.companies(id) ON DELETE RESTRICT;
ALTER TABLE public.vehicle_gps_imports ADD COLUMN fleet_id uuid;
ALTER TABLE public.vehicle_gps_points ADD COLUMN company_id uuid REFERENCES public.companies(id) ON DELETE RESTRICT;
ALTER TABLE public.vehicle_gps_points ADD COLUMN fleet_id uuid;

ALTER TABLE public.invoices ADD COLUMN company_id uuid REFERENCES public.companies(id) ON DELETE RESTRICT;
ALTER TABLE public.subscriptions ADD COLUMN company_id uuid REFERENCES public.companies(id) ON DELETE RESTRICT;
ALTER TABLE public.subscription_payments ADD COLUMN company_id uuid REFERENCES public.companies(id) ON DELETE RESTRICT;
ALTER TABLE public.notification_log ADD COLUMN company_id uuid REFERENCES public.companies(id) ON DELETE RESTRICT;
ALTER TABLE public.notification_preferences ADD COLUMN company_id uuid REFERENCES public.companies(id) ON DELETE RESTRICT;
ALTER TABLE public.user_alert_settings ADD COLUMN company_id uuid REFERENCES public.companies(id) ON DELETE RESTRICT;

-- Composite foreign keys prevent a row from referencing a fleet belonging to
-- a different company, even if a client submits mismatched IDs.
ALTER TABLE public.vehicles ADD CONSTRAINT vehicles_company_fleet_fk FOREIGN KEY (company_id, fleet_id) REFERENCES public.fleets(company_id, id) ON DELETE RESTRICT;
ALTER TABLE public.drivers ADD CONSTRAINT drivers_company_fleet_fk FOREIGN KEY (company_id, fleet_id) REFERENCES public.fleets(company_id, id) ON DELETE RESTRICT;
ALTER TABLE public.incomes ADD CONSTRAINT incomes_company_fleet_fk FOREIGN KEY (company_id, fleet_id) REFERENCES public.fleets(company_id, id) ON DELETE RESTRICT;
ALTER TABLE public.expenses ADD CONSTRAINT expenses_company_fleet_fk FOREIGN KEY (company_id, fleet_id) REFERENCES public.fleets(company_id, id) ON DELETE RESTRICT;
ALTER TABLE public.maintenance ADD CONSTRAINT maintenance_company_fleet_fk FOREIGN KEY (company_id, fleet_id) REFERENCES public.fleets(company_id, id) ON DELETE RESTRICT;
ALTER TABLE public.recurring_expenses ADD CONSTRAINT recurring_expenses_company_fleet_fk FOREIGN KEY (company_id, fleet_id) REFERENCES public.fleets(company_id, id) ON DELETE RESTRICT;
ALTER TABLE public.shifts ADD CONSTRAINT shifts_company_fleet_fk FOREIGN KEY (company_id, fleet_id) REFERENCES public.fleets(company_id, id) ON DELETE RESTRICT;
ALTER TABLE public.documents ADD CONSTRAINT documents_company_fleet_fk FOREIGN KEY (company_id, fleet_id) REFERENCES public.fleets(company_id, id) ON DELETE RESTRICT;
ALTER TABLE public.vehicle_gps_devices ADD CONSTRAINT vehicle_gps_devices_company_fleet_fk FOREIGN KEY (company_id, fleet_id) REFERENCES public.fleets(company_id, id) ON DELETE RESTRICT;
ALTER TABLE public.vehicle_gps_imports ADD CONSTRAINT vehicle_gps_imports_company_fleet_fk FOREIGN KEY (company_id, fleet_id) REFERENCES public.fleets(company_id, id) ON DELETE RESTRICT;
ALTER TABLE public.vehicle_gps_points ADD CONSTRAINT vehicle_gps_points_company_fleet_fk FOREIGN KEY (company_id, fleet_id) REFERENCES public.fleets(company_id, id) ON DELETE RESTRICT;

CREATE INDEX vehicles_company_fleet_idx ON public.vehicles(company_id, fleet_id);
CREATE INDEX drivers_company_fleet_idx ON public.drivers(company_id, fleet_id);
CREATE INDEX incomes_company_fleet_idx ON public.incomes(company_id, fleet_id);
CREATE INDEX expenses_company_fleet_idx ON public.expenses(company_id, fleet_id);
CREATE INDEX maintenance_company_fleet_idx ON public.maintenance(company_id, fleet_id);
CREATE INDEX recurring_expenses_company_fleet_idx ON public.recurring_expenses(company_id, fleet_id);
CREATE INDEX shifts_company_fleet_idx ON public.shifts(company_id, fleet_id);
CREATE INDEX documents_company_fleet_idx ON public.documents(company_id, fleet_id);
CREATE INDEX invoices_company_id_idx ON public.invoices(company_id);
CREATE INDEX subscriptions_company_id_idx ON public.subscriptions(company_id);
CREATE INDEX subscription_payments_company_id_idx ON public.subscription_payments(company_id);
