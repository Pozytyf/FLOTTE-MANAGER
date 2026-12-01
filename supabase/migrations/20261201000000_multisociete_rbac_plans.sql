-- Multi-company workspace, extended RBAC roles, configurable subscription plans & global admin controls

-- 1. Configurable subscription plans table
CREATE TABLE IF NOT EXISTS public.subscription_plans (
  code text PRIMARY KEY,
  name text NOT NULL,
  description text,
  monthly_price integer NOT NULL DEFAULT 0 CHECK (monthly_price >= 0),
  annual_discount_percent integer NOT NULL DEFAULT 15 CHECK (annual_discount_percent >= 0 AND annual_discount_percent <= 90),
  currency text NOT NULL DEFAULT 'XOF',
  max_vehicles integer,
  max_drivers integer,
  max_companies integer,
  max_users integer,
  features jsonb NOT NULL DEFAULT '{
    "gps_tracking": false,
    "profitability_reports": true,
    "pdf_exports": true,
    "email_alerts": true,
    "whatsapp_alerts": false,
    "multi_company": false,
    "invoices": true,
    "inspections": true,
    "priority_support": false
  }'::jsonb,
  badge_label text,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone authenticated can read active plans" ON public.subscription_plans;
CREATE POLICY "Anyone authenticated can read active plans"
ON public.subscription_plans FOR SELECT TO authenticated
USING (is_active = true OR public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admins manage subscription plans" ON public.subscription_plans;
CREATE POLICY "Admins manage subscription plans"
ON public.subscription_plans FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Seed default configurable plans
INSERT INTO public.subscription_plans (
  code, name, description, monthly_price, annual_discount_percent,
  max_vehicles, max_drivers, max_companies, max_users, features, badge_label, is_active, sort_order
)
VALUES
  (
    'free',
    'Découverte',
    'Idéal pour démarrer avec 1 véhicule',
    0, 0,
    1, 2, 1, 2,
    '{"gps_tracking": false, "profitability_reports": false, "pdf_exports": true, "email_alerts": false, "whatsapp_alerts": false, "multi_company": false, "invoices": true, "inspections": true, "priority_support": false}'::jsonb,
    NULL, true, 1
  ),
  (
    'essentiel',
    'Essentiel',
    'Pour conducteur indépendant ou petit propriétaire',
    10000, 15,
    2, 4, 1, 5,
    '{"gps_tracking": true, "profitability_reports": true, "pdf_exports": true, "email_alerts": true, "whatsapp_alerts": false, "multi_company": false, "invoices": true, "inspections": true, "priority_support": false}'::jsonb,
    NULL, true, 2
  ),
  (
    'pro',
    'Pro',
    'Pour gestionnaire et multi-véhicules avec suivi GPS',
    20000, 20,
    5, 12, 3, 15,
    '{"gps_tracking": true, "profitability_reports": true, "pdf_exports": true, "email_alerts": true, "whatsapp_alerts": true, "multi_company": true, "invoices": true, "inspections": true, "priority_support": false}'::jsonb,
    'Populaire', true, 3
  ),
  (
    'flotte',
    'Flotte & Multisociété',
    'Gestion illimitée multi-sociétés, équipes et télémétrie complète',
    50000, 25,
    NULL, NULL, NULL, NULL,
    '{"gps_tracking": true, "profitability_reports": true, "pdf_exports": true, "email_alerts": true, "whatsapp_alerts": true, "multi_company": true, "invoices": true, "inspections": true, "priority_support": true}'::jsonb,
    'Entreprise', true, 4
  )
ON CONFLICT (code) DO NOTHING;

-- 2. Companies table
CREATE TABLE IF NOT EXISTS public.companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  legal_name text,
  rccm text,
  ncc text,
  email text,
  phone text,
  address text,
  owner_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  plan_code text NOT NULL DEFAULT 'free' REFERENCES public.subscription_plans(code) ON UPDATE CASCADE,
  plan_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;

-- 3. Company members table with multi-level RBAC roles
CREATE TABLE IF NOT EXISTS public.company_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'driver' CHECK (role IN ('company', 'owner', 'manager', 'supervisor', 'accountant', 'driver')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'invited', 'suspended')),
  invited_email text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, user_id)
);

ALTER TABLE public.company_members ENABLE ROW LEVEL SECURITY;

-- 4. Security definer helper for company-scoped role checks
CREATE OR REPLACE FUNCTION public.has_company_access(
  _user_id uuid,
  _company_id uuid,
  _allowed_roles text[] DEFAULT NULL
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    public.has_role(_user_id, 'admin')
    OR EXISTS (
      SELECT 1 FROM public.companies c
      WHERE c.id = _company_id AND c.owner_user_id = _user_id
    )
    OR EXISTS (
      SELECT 1 FROM public.company_members cm
      WHERE cm.company_id = _company_id
        AND cm.user_id = _user_id
        AND cm.status = 'active'
        AND (_allowed_roles IS NULL OR cm.role = ANY(_allowed_roles))
    )
$$;

-- RLS on companies
DROP POLICY IF EXISTS "Members and admins can view companies" ON public.companies;
CREATE POLICY "Members and admins can view companies"
ON public.companies FOR SELECT TO authenticated
USING (public.has_company_access(auth.uid(), id, NULL));

DROP POLICY IF EXISTS "Authenticated users can create companies" ON public.companies;
CREATE POLICY "Authenticated users can create companies"
ON public.companies FOR INSERT TO authenticated
WITH CHECK (auth.uid() = owner_user_id OR public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Owners, company admins and super admins can update companies" ON public.companies;
CREATE POLICY "Owners, company admins and super admins can update companies"
ON public.companies FOR UPDATE TO authenticated
USING (public.has_company_access(auth.uid(), id, ARRAY['company', 'owner', 'manager']));

DROP POLICY IF EXISTS "Owners and super admins can delete companies" ON public.companies;
CREATE POLICY "Owners and super admins can delete companies"
ON public.companies FOR DELETE TO authenticated
USING (owner_user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

-- RLS on company_members
DROP POLICY IF EXISTS "Members can view company teammates" ON public.company_members;
CREATE POLICY "Members can view company teammates"
ON public.company_members FOR SELECT TO authenticated
USING (auth.uid() = user_id OR public.has_company_access(auth.uid(), company_id, NULL));

DROP POLICY IF EXISTS "Company managers can insert teammates" ON public.company_members;
CREATE POLICY "Company managers can insert teammates"
ON public.company_members FOR INSERT TO authenticated
WITH CHECK (public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager']));

DROP POLICY IF EXISTS "Company managers can update teammates" ON public.company_members;
CREATE POLICY "Company managers can update teammates"
ON public.company_members FOR UPDATE TO authenticated
USING (public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager']));

DROP POLICY IF EXISTS "Company managers can delete teammates" ON public.company_members;
CREATE POLICY "Company managers can delete teammates"
ON public.company_members FOR DELETE TO authenticated
USING (auth.uid() = user_id OR public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager']));

-- 5. Optional company_id scoping on business tables
ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE SET NULL;
ALTER TABLE public.drivers ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE SET NULL;
ALTER TABLE public.incomes ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE SET NULL;
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE SET NULL;
ALTER TABLE public.maintenance ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE SET NULL;
ALTER TABLE public.shifts ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE SET NULL;
ALTER TABLE public.invoices ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE SET NULL;
ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE SET NULL;
ALTER TABLE public.recurring_expenses ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE SET NULL;

-- 6. Allow admins full control over subscriptions, payments & runtime config
DROP POLICY IF EXISTS "Admins manage all subscriptions" ON public.subscriptions;
CREATE POLICY "Admins manage all subscriptions"
ON public.subscriptions FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admins manage runtime config" ON public.app_runtime_config;
CREATE POLICY "Admins manage runtime config"
ON public.app_runtime_config FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Authenticated users can read non-secret runtime config" ON public.app_runtime_config;
CREATE POLICY "Authenticated users can read non-secret runtime config"
ON public.app_runtime_config FOR SELECT TO authenticated
USING (key LIKE 'platform_%');

-- 7. Dynamic plan vehicle limit reading from subscription_plans table
CREATE OR REPLACE FUNCTION public.plan_vehicle_limit(_plan text)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT max_vehicles FROM public.subscription_plans WHERE code = _plan LIMIT 1),
    CASE _plan WHEN 'essentiel' THEN 2 WHEN 'pro' THEN 5 WHEN 'flotte' THEN NULL ELSE 1 END
  )
$$;

-- Allow subscriptions table to accept any configured plan code
ALTER TABLE public.subscriptions DROP CONSTRAINT IF EXISTS subscriptions_plan_check;
