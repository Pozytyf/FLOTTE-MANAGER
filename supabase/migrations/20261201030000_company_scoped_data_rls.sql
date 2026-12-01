-- Phase 2: Company-scoped data RLS across business tables & documents storage
-- Idempotent migration (timestamped after 20261201020000)

-- 1. Link drivers to auth.users with unique constraint per company
ALTER TABLE public.drivers
  ADD COLUMN IF NOT EXISTS auth_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS drivers_auth_user_id_idx
  ON public.drivers (auth_user_id);

CREATE UNIQUE INDEX IF NOT EXISTS drivers_company_auth_user_unique_idx
  ON public.drivers (company_id, auth_user_id)
  WHERE company_id IS NOT NULL AND auth_user_id IS NOT NULL;

-- Performance indexes for company_id scoping
CREATE INDEX IF NOT EXISTS vehicles_company_id_idx ON public.vehicles (company_id);
CREATE INDEX IF NOT EXISTS drivers_company_id_idx ON public.drivers (company_id);
CREATE INDEX IF NOT EXISTS incomes_company_id_idx ON public.incomes (company_id);
CREATE INDEX IF NOT EXISTS expenses_company_id_idx ON public.expenses (company_id);
CREATE INDEX IF NOT EXISTS maintenance_company_id_idx ON public.maintenance (company_id);
CREATE INDEX IF NOT EXISTS shifts_company_id_idx ON public.shifts (company_id);
CREATE INDEX IF NOT EXISTS invoices_company_id_idx ON public.invoices (company_id);
CREATE INDEX IF NOT EXISTS documents_company_id_idx ON public.documents (company_id);
CREATE INDEX IF NOT EXISTS recurring_expenses_company_id_idx ON public.recurring_expenses (company_id);

-- 2. Security definer helpers (explicit SET search_path = public)
CREATE OR REPLACE FUNCTION public.is_own_driver_record(
  _user_id uuid,
  _driver_id uuid,
  _company_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT _user_id IS NOT NULL
    AND _driver_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.drivers d
      WHERE d.id = _driver_id
        AND d.auth_user_id = _user_id
        AND (
          (_company_id IS NULL AND d.company_id IS NULL)
          OR (_company_id IS NOT NULL AND d.company_id = _company_id)
        )
    );
$$;

CREATE OR REPLACE FUNCTION public.is_driver_assigned_to_vehicle(
  _user_id uuid,
  _vehicle_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT _user_id IS NOT NULL
    AND _vehicle_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.vehicles v
      JOIN public.drivers d
        ON (v.assigned_driver_id = d.id OR d.assigned_vehicle_id = v.id)
      WHERE v.id = _vehicle_id
        AND d.auth_user_id = _user_id
    );
$$;

CREATE OR REPLACE FUNCTION public.can_access_company_document(
  _user_id uuid,
  _company_id uuid,
  _driver_id uuid,
  _row_user_id uuid,
  _write boolean DEFAULT false
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN _user_id IS NULL THEN false
    WHEN public.has_role(_user_id, 'admin') THEN true
    WHEN _company_id IS NULL THEN (_row_user_id = _user_id)
    WHEN public.has_company_access(
      _user_id,
      _company_id,
      ARRAY['company', 'owner', 'manager', 'supervisor', 'accountant']
    ) THEN true
    WHEN public.has_company_access(_user_id, _company_id, ARRAY['driver']) THEN (
      CASE
        WHEN _write THEN
          _row_user_id = _user_id
          AND (_driver_id IS NULL OR public.is_own_driver_record(_user_id, _driver_id, _company_id))
        ELSE
          (_driver_id IS NOT NULL AND public.is_own_driver_record(_user_id, _driver_id, _company_id))
          OR (_row_user_id = _user_id AND _driver_id IS NULL)
      END
    )
    ELSE false
  END;
$$;

CREATE OR REPLACE FUNCTION public.can_access_document_storage_object(
  _user_id uuid,
  _object_name text,
  _write boolean DEFAULT false
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_folder text;
BEGIN
  IF _user_id IS NULL THEN
    RETURN false;
  END IF;

  IF public.has_role(_user_id, 'admin') THEN
    RETURN true;
  END IF;

  v_folder := (storage.foldername(_object_name))[1];
  IF v_folder = _user_id::text THEN
    RETURN true;
  END IF;

  IF v_folder ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    IF public.has_company_access(
      _user_id,
      v_folder::uuid,
      ARRAY['company', 'owner', 'manager', 'supervisor', 'accountant']
    ) THEN
      RETURN true;
    END IF;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.documents d
    WHERE d.file_path = _object_name
      AND d.company_id IS NOT NULL
      AND public.can_access_company_document(_user_id, d.company_id, d.driver_id, d.user_id, _write)
  );
END;
$$;

-- 3. VEHICLES (read: all company members or assigned driver; write: company, owner, manager; solo when company_id IS NULL)
DROP POLICY IF EXISTS "Users can view their own vehicles" ON public.vehicles;
DROP POLICY IF EXISTS "Users can insert their own vehicles" ON public.vehicles;
DROP POLICY IF EXISTS "Users can update their own vehicles" ON public.vehicles;
DROP POLICY IF EXISTS "Users can delete their own vehicles" ON public.vehicles;
DROP POLICY IF EXISTS "Users can view vehicles" ON public.vehicles;
DROP POLICY IF EXISTS "Users can insert vehicles" ON public.vehicles;
DROP POLICY IF EXISTS "Users can update vehicles" ON public.vehicles;
DROP POLICY IF EXISTS "Users can delete vehicles" ON public.vehicles;
DROP POLICY IF EXISTS "Authenticated users can view their vehicles" ON public.vehicles;
DROP POLICY IF EXISTS "Authenticated users can insert their own vehicles" ON public.vehicles;
DROP POLICY IF EXISTS "Authenticated users can update their vehicles" ON public.vehicles;
DROP POLICY IF EXISTS "Authenticated users can delete their vehicles" ON public.vehicles;
DROP POLICY IF EXISTS "Company scoped select vehicles" ON public.vehicles;
DROP POLICY IF EXISTS "Company scoped insert vehicles" ON public.vehicles;
DROP POLICY IF EXISTS "Company scoped update vehicles" ON public.vehicles;
DROP POLICY IF EXISTS "Company scoped delete vehicles" ON public.vehicles;

CREATE POLICY "Company scoped select vehicles"
ON public.vehicles FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'admin')
  OR (company_id IS NULL AND auth.uid() = user_id)
  OR (company_id IS NOT NULL AND public.has_company_access(auth.uid(), company_id, NULL))
  OR public.is_driver_assigned_to_vehicle(auth.uid(), id)
);

CREATE POLICY "Company scoped insert vehicles"
ON public.vehicles FOR INSERT TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'admin')
  OR (
    auth.uid() = user_id
    AND (
      company_id IS NULL
      OR public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager'])
    )
  )
);

CREATE POLICY "Company scoped update vehicles"
ON public.vehicles FOR UPDATE TO authenticated
USING (
  public.has_role(auth.uid(), 'admin')
  OR (company_id IS NULL AND auth.uid() = user_id)
  OR (company_id IS NOT NULL AND public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager']))
)
WITH CHECK (
  public.has_role(auth.uid(), 'admin')
  OR (company_id IS NULL AND auth.uid() = user_id)
  OR (company_id IS NOT NULL AND public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager']))
);

CREATE POLICY "Company scoped delete vehicles"
ON public.vehicles FOR DELETE TO authenticated
USING (
  public.has_role(auth.uid(), 'admin')
  OR (company_id IS NULL AND auth.uid() = user_id)
  OR (company_id IS NOT NULL AND public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager']))
);

-- 4. DRIVERS (read: all company members or linked auth_user_id; write: company, owner, manager; solo when company_id IS NULL)
DROP POLICY IF EXISTS "Users can view their own drivers" ON public.drivers;
DROP POLICY IF EXISTS "Users can insert their own drivers" ON public.drivers;
DROP POLICY IF EXISTS "Users can update their own drivers" ON public.drivers;
DROP POLICY IF EXISTS "Users can delete their own drivers" ON public.drivers;
DROP POLICY IF EXISTS "Users can view drivers" ON public.drivers;
DROP POLICY IF EXISTS "Users can update drivers" ON public.drivers;
DROP POLICY IF EXISTS "Users can delete drivers" ON public.drivers;
DROP POLICY IF EXISTS "Authenticated users can view their drivers" ON public.drivers;
DROP POLICY IF EXISTS "Authenticated users can insert their own drivers" ON public.drivers;
DROP POLICY IF EXISTS "Authenticated users can update their drivers" ON public.drivers;
DROP POLICY IF EXISTS "Authenticated users can delete their drivers" ON public.drivers;
DROP POLICY IF EXISTS "Company scoped select drivers" ON public.drivers;
DROP POLICY IF EXISTS "Company scoped insert drivers" ON public.drivers;
DROP POLICY IF EXISTS "Company scoped update drivers" ON public.drivers;
DROP POLICY IF EXISTS "Company scoped delete drivers" ON public.drivers;

CREATE POLICY "Company scoped select drivers"
ON public.drivers FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'admin')
  OR (company_id IS NULL AND auth.uid() = user_id)
  OR (company_id IS NOT NULL AND public.has_company_access(auth.uid(), company_id, NULL))
  OR auth_user_id = auth.uid()
);

CREATE POLICY "Company scoped insert drivers"
ON public.drivers FOR INSERT TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'admin')
  OR (
    auth.uid() = user_id
    AND (
      company_id IS NULL
      OR public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager'])
    )
  )
);

CREATE POLICY "Company scoped update drivers"
ON public.drivers FOR UPDATE TO authenticated
USING (
  public.has_role(auth.uid(), 'admin')
  OR (company_id IS NULL AND auth.uid() = user_id)
  OR (company_id IS NOT NULL AND public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager']))
)
WITH CHECK (
  public.has_role(auth.uid(), 'admin')
  OR (company_id IS NULL AND auth.uid() = user_id)
  OR (company_id IS NOT NULL AND public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager']))
);

CREATE POLICY "Company scoped delete drivers"
ON public.drivers FOR DELETE TO authenticated
USING (
  public.has_role(auth.uid(), 'admin')
  OR (company_id IS NULL AND auth.uid() = user_id)
  OR (company_id IS NOT NULL AND public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager']))
);

-- 5. INCOMES (finance: company, owner, manager, accountant; supervisor & driver denied; solo when company_id IS NULL)
DROP POLICY IF EXISTS "Users can view their own incomes" ON public.incomes;
DROP POLICY IF EXISTS "Users can insert their own incomes" ON public.incomes;
DROP POLICY IF EXISTS "Users can update their own incomes" ON public.incomes;
DROP POLICY IF EXISTS "Users can delete their own incomes" ON public.incomes;
DROP POLICY IF EXISTS "Users can view incomes" ON public.incomes;
DROP POLICY IF EXISTS "Users can update incomes" ON public.incomes;
DROP POLICY IF EXISTS "Users can delete incomes" ON public.incomes;
DROP POLICY IF EXISTS "Authenticated users can view their incomes" ON public.incomes;
DROP POLICY IF EXISTS "Authenticated users can insert their own incomes" ON public.incomes;
DROP POLICY IF EXISTS "Authenticated users can update their incomes" ON public.incomes;
DROP POLICY IF EXISTS "Authenticated users can delete their incomes" ON public.incomes;
DROP POLICY IF EXISTS "Company scoped select incomes" ON public.incomes;
DROP POLICY IF EXISTS "Company scoped insert incomes" ON public.incomes;
DROP POLICY IF EXISTS "Company scoped update incomes" ON public.incomes;
DROP POLICY IF EXISTS "Company scoped delete incomes" ON public.incomes;

CREATE POLICY "Company scoped select incomes"
ON public.incomes FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'admin')
  OR (company_id IS NULL AND auth.uid() = user_id)
  OR (company_id IS NOT NULL AND public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager', 'accountant']))
);

CREATE POLICY "Company scoped insert incomes"
ON public.incomes FOR INSERT TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'admin')
  OR (
    auth.uid() = user_id
    AND (
      company_id IS NULL
      OR public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager', 'accountant'])
    )
  )
);

CREATE POLICY "Company scoped update incomes"
ON public.incomes FOR UPDATE TO authenticated
USING (
  public.has_role(auth.uid(), 'admin')
  OR (company_id IS NULL AND auth.uid() = user_id)
  OR (company_id IS NOT NULL AND public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager', 'accountant']))
)
WITH CHECK (
  public.has_role(auth.uid(), 'admin')
  OR (company_id IS NULL AND auth.uid() = user_id)
  OR (company_id IS NOT NULL AND public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager', 'accountant']))
);

CREATE POLICY "Company scoped delete incomes"
ON public.incomes FOR DELETE TO authenticated
USING (
  public.has_role(auth.uid(), 'admin')
  OR (company_id IS NULL AND auth.uid() = user_id)
  OR (company_id IS NOT NULL AND public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager', 'accountant']))
);

-- 6. EXPENSES (finance: company, owner, manager, accountant; supervisor & driver denied; solo when company_id IS NULL)
DROP POLICY IF EXISTS "Users can view their own expenses" ON public.expenses;
DROP POLICY IF EXISTS "Users can insert their own expenses" ON public.expenses;
DROP POLICY IF EXISTS "Users can update their own expenses" ON public.expenses;
DROP POLICY IF EXISTS "Users can delete their own expenses" ON public.expenses;
DROP POLICY IF EXISTS "Users can view expenses" ON public.expenses;
DROP POLICY IF EXISTS "Users can update expenses" ON public.expenses;
DROP POLICY IF EXISTS "Users can delete expenses" ON public.expenses;
DROP POLICY IF EXISTS "Authenticated users can view their expenses" ON public.expenses;
DROP POLICY IF EXISTS "Authenticated users can insert their own expenses" ON public.expenses;
DROP POLICY IF EXISTS "Authenticated users can update their expenses" ON public.expenses;
DROP POLICY IF EXISTS "Authenticated users can delete their expenses" ON public.expenses;
DROP POLICY IF EXISTS "Company scoped select expenses" ON public.expenses;
DROP POLICY IF EXISTS "Company scoped insert expenses" ON public.expenses;
DROP POLICY IF EXISTS "Company scoped update expenses" ON public.expenses;
DROP POLICY IF EXISTS "Company scoped delete expenses" ON public.expenses;

CREATE POLICY "Company scoped select expenses"
ON public.expenses FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'admin')
  OR (company_id IS NULL AND auth.uid() = user_id)
  OR (company_id IS NOT NULL AND public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager', 'accountant']))
);

CREATE POLICY "Company scoped insert expenses"
ON public.expenses FOR INSERT TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'admin')
  OR (
    auth.uid() = user_id
    AND (
      company_id IS NULL
      OR public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager', 'accountant'])
    )
  )
);

CREATE POLICY "Company scoped update expenses"
ON public.expenses FOR UPDATE TO authenticated
USING (
  public.has_role(auth.uid(), 'admin')
  OR (company_id IS NULL AND auth.uid() = user_id)
  OR (company_id IS NOT NULL AND public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager', 'accountant']))
)
WITH CHECK (
  public.has_role(auth.uid(), 'admin')
  OR (company_id IS NULL AND auth.uid() = user_id)
  OR (company_id IS NOT NULL AND public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager', 'accountant']))
);

CREATE POLICY "Company scoped delete expenses"
ON public.expenses FOR DELETE TO authenticated
USING (
  public.has_role(auth.uid(), 'admin')
  OR (company_id IS NULL AND auth.uid() = user_id)
  OR (company_id IS NOT NULL AND public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager', 'accountant']))
);

-- 7. RECURRING_EXPENSES (finance: company, owner, manager, accountant; supervisor & driver denied; solo when company_id IS NULL)
DROP POLICY IF EXISTS "Users can view their recurring expenses" ON public.recurring_expenses;
DROP POLICY IF EXISTS "Users can insert their recurring expenses" ON public.recurring_expenses;
DROP POLICY IF EXISTS "Users can update their recurring expenses" ON public.recurring_expenses;
DROP POLICY IF EXISTS "Users can delete their recurring expenses" ON public.recurring_expenses;
DROP POLICY IF EXISTS "Company scoped select recurring_expenses" ON public.recurring_expenses;
DROP POLICY IF EXISTS "Company scoped insert recurring_expenses" ON public.recurring_expenses;
DROP POLICY IF EXISTS "Company scoped update recurring_expenses" ON public.recurring_expenses;
DROP POLICY IF EXISTS "Company scoped delete recurring_expenses" ON public.recurring_expenses;

CREATE POLICY "Company scoped select recurring_expenses"
ON public.recurring_expenses FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'admin')
  OR (company_id IS NULL AND auth.uid() = user_id)
  OR (company_id IS NOT NULL AND public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager', 'accountant']))
);

CREATE POLICY "Company scoped insert recurring_expenses"
ON public.recurring_expenses FOR INSERT TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'admin')
  OR (
    auth.uid() = user_id
    AND (
      company_id IS NULL
      OR public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager', 'accountant'])
    )
  )
);

CREATE POLICY "Company scoped update recurring_expenses"
ON public.recurring_expenses FOR UPDATE TO authenticated
USING (
  public.has_role(auth.uid(), 'admin')
  OR (company_id IS NULL AND auth.uid() = user_id)
  OR (company_id IS NOT NULL AND public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager', 'accountant']))
)
WITH CHECK (
  public.has_role(auth.uid(), 'admin')
  OR (company_id IS NULL AND auth.uid() = user_id)
  OR (company_id IS NOT NULL AND public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager', 'accountant']))
);

CREATE POLICY "Company scoped delete recurring_expenses"
ON public.recurring_expenses FOR DELETE TO authenticated
USING (
  public.has_role(auth.uid(), 'admin')
  OR (company_id IS NULL AND auth.uid() = user_id)
  OR (company_id IS NOT NULL AND public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager', 'accountant']))
);

-- 8. INVOICES (company, owner, manager, accountant; solo when company_id IS NULL)
DROP POLICY IF EXISTS "Users can view their invoices" ON public.invoices;
DROP POLICY IF EXISTS "Users can insert their invoices" ON public.invoices;
DROP POLICY IF EXISTS "Users can update their invoices" ON public.invoices;
DROP POLICY IF EXISTS "Users can delete their invoices" ON public.invoices;
DROP POLICY IF EXISTS "Company scoped select invoices" ON public.invoices;
DROP POLICY IF EXISTS "Company scoped insert invoices" ON public.invoices;
DROP POLICY IF EXISTS "Company scoped update invoices" ON public.invoices;
DROP POLICY IF EXISTS "Company scoped delete invoices" ON public.invoices;

CREATE POLICY "Company scoped select invoices"
ON public.invoices FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'admin')
  OR (company_id IS NULL AND auth.uid() = user_id)
  OR (company_id IS NOT NULL AND public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager', 'accountant']))
);

CREATE POLICY "Company scoped insert invoices"
ON public.invoices FOR INSERT TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'admin')
  OR (
    auth.uid() = user_id
    AND (
      company_id IS NULL
      OR public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager', 'accountant'])
    )
  )
);

CREATE POLICY "Company scoped update invoices"
ON public.invoices FOR UPDATE TO authenticated
USING (
  public.has_role(auth.uid(), 'admin')
  OR (company_id IS NULL AND auth.uid() = user_id)
  OR (company_id IS NOT NULL AND public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager', 'accountant']))
)
WITH CHECK (
  public.has_role(auth.uid(), 'admin')
  OR (company_id IS NULL AND auth.uid() = user_id)
  OR (company_id IS NOT NULL AND public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager', 'accountant']))
);

CREATE POLICY "Company scoped delete invoices"
ON public.invoices FOR DELETE TO authenticated
USING (
  public.has_role(auth.uid(), 'admin')
  OR (company_id IS NULL AND auth.uid() = user_id)
  OR (company_id IS NOT NULL AND public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager', 'accountant']))
);

-- 9. MAINTENANCE (company, owner, manager, supervisor; solo when company_id IS NULL)
DROP POLICY IF EXISTS "Users can view their own maintenance" ON public.maintenance;
DROP POLICY IF EXISTS "Users can insert their own maintenance" ON public.maintenance;
DROP POLICY IF EXISTS "Users can update their own maintenance" ON public.maintenance;
DROP POLICY IF EXISTS "Users can delete their own maintenance" ON public.maintenance;
DROP POLICY IF EXISTS "Users can view maintenance" ON public.maintenance;
DROP POLICY IF EXISTS "Users can update maintenance" ON public.maintenance;
DROP POLICY IF EXISTS "Users can delete maintenance" ON public.maintenance;
DROP POLICY IF EXISTS "Authenticated users can view their maintenance" ON public.maintenance;
DROP POLICY IF EXISTS "Authenticated users can insert their own maintenance" ON public.maintenance;
DROP POLICY IF EXISTS "Authenticated users can update their maintenance" ON public.maintenance;
DROP POLICY IF EXISTS "Authenticated users can delete their maintenance" ON public.maintenance;
DROP POLICY IF EXISTS "Company scoped select maintenance" ON public.maintenance;
DROP POLICY IF EXISTS "Company scoped insert maintenance" ON public.maintenance;
DROP POLICY IF EXISTS "Company scoped update maintenance" ON public.maintenance;
DROP POLICY IF EXISTS "Company scoped delete maintenance" ON public.maintenance;

CREATE POLICY "Company scoped select maintenance"
ON public.maintenance FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'admin')
  OR (company_id IS NULL AND auth.uid() = user_id)
  OR (company_id IS NOT NULL AND public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager', 'supervisor']))
);

CREATE POLICY "Company scoped insert maintenance"
ON public.maintenance FOR INSERT TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'admin')
  OR (
    auth.uid() = user_id
    AND (
      company_id IS NULL
      OR public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager', 'supervisor'])
    )
  )
);

CREATE POLICY "Company scoped update maintenance"
ON public.maintenance FOR UPDATE TO authenticated
USING (
  public.has_role(auth.uid(), 'admin')
  OR (company_id IS NULL AND auth.uid() = user_id)
  OR (company_id IS NOT NULL AND public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager', 'supervisor']))
)
WITH CHECK (
  public.has_role(auth.uid(), 'admin')
  OR (company_id IS NULL AND auth.uid() = user_id)
  OR (company_id IS NOT NULL AND public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager', 'supervisor']))
);

CREATE POLICY "Company scoped delete maintenance"
ON public.maintenance FOR DELETE TO authenticated
USING (
  public.has_role(auth.uid(), 'admin')
  OR (company_id IS NULL AND auth.uid() = user_id)
  OR (company_id IS NOT NULL AND public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager', 'supervisor']))
);

-- 10. SHIFTS (company, owner, manager, supervisor; driver reads & writes only own shifts via drivers.auth_user_id; solo when company_id IS NULL)
DROP POLICY IF EXISTS "Drivers can view their own shifts" ON public.shifts;
DROP POLICY IF EXISTS "Drivers can insert their own shifts" ON public.shifts;
DROP POLICY IF EXISTS "Drivers can update their own shifts" ON public.shifts;
DROP POLICY IF EXISTS "Users can delete their own shifts" ON public.shifts;
DROP POLICY IF EXISTS "Authenticated users can view their shifts" ON public.shifts;
DROP POLICY IF EXISTS "Authenticated users can insert their own shifts" ON public.shifts;
DROP POLICY IF EXISTS "Authenticated users can update their shifts" ON public.shifts;
DROP POLICY IF EXISTS "Authenticated users can delete their shifts" ON public.shifts;
DROP POLICY IF EXISTS "Company scoped select shifts" ON public.shifts;
DROP POLICY IF EXISTS "Company scoped insert shifts" ON public.shifts;
DROP POLICY IF EXISTS "Company scoped update shifts" ON public.shifts;
DROP POLICY IF EXISTS "Company scoped delete shifts" ON public.shifts;

CREATE POLICY "Company scoped select shifts"
ON public.shifts FOR SELECT TO authenticated
USING (
  public.has_role(auth.uid(), 'admin')
  OR (company_id IS NULL AND auth.uid() = user_id)
  OR (company_id IS NOT NULL AND public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager', 'supervisor']))
  OR (
    company_id IS NOT NULL
    AND public.has_company_access(auth.uid(), company_id, ARRAY['driver'])
    AND public.is_own_driver_record(auth.uid(), driver_id, company_id)
  )
);

CREATE POLICY "Company scoped insert shifts"
ON public.shifts FOR INSERT TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'admin')
  OR (
    auth.uid() = user_id
    AND (
      company_id IS NULL
      OR public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager', 'supervisor'])
      OR (
        public.has_company_access(auth.uid(), company_id, ARRAY['driver'])
        AND public.is_own_driver_record(auth.uid(), driver_id, company_id)
      )
    )
  )
);

CREATE POLICY "Company scoped update shifts"
ON public.shifts FOR UPDATE TO authenticated
USING (
  public.has_role(auth.uid(), 'admin')
  OR (company_id IS NULL AND auth.uid() = user_id)
  OR (company_id IS NOT NULL AND public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager', 'supervisor']))
  OR (
    company_id IS NOT NULL
    AND public.has_company_access(auth.uid(), company_id, ARRAY['driver'])
    AND public.is_own_driver_record(auth.uid(), driver_id, company_id)
  )
)
WITH CHECK (
  public.has_role(auth.uid(), 'admin')
  OR (company_id IS NULL AND auth.uid() = user_id)
  OR (company_id IS NOT NULL AND public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager', 'supervisor']))
  OR (
    company_id IS NOT NULL
    AND public.has_company_access(auth.uid(), company_id, ARRAY['driver'])
    AND public.is_own_driver_record(auth.uid(), driver_id, company_id)
  )
);

CREATE POLICY "Company scoped delete shifts"
ON public.shifts FOR DELETE TO authenticated
USING (
  public.has_role(auth.uid(), 'admin')
  OR (company_id IS NULL AND auth.uid() = user_id)
  OR (company_id IS NOT NULL AND public.has_company_access(auth.uid(), company_id, ARRAY['company', 'owner', 'manager', 'supervisor']))
);

-- 11. DOCUMENTS (company, owner, manager, supervisor, accountant; driver on own documents; solo when company_id IS NULL)
DROP POLICY IF EXISTS "Users can view their documents" ON public.documents;
DROP POLICY IF EXISTS "Users can insert their documents" ON public.documents;
DROP POLICY IF EXISTS "Users can update their documents" ON public.documents;
DROP POLICY IF EXISTS "Users can delete their documents" ON public.documents;
DROP POLICY IF EXISTS "Company scoped select documents" ON public.documents;
DROP POLICY IF EXISTS "Company scoped insert documents" ON public.documents;
DROP POLICY IF EXISTS "Company scoped update documents" ON public.documents;
DROP POLICY IF EXISTS "Company scoped delete documents" ON public.documents;

CREATE POLICY "Company scoped select documents"
ON public.documents FOR SELECT TO authenticated
USING (
  public.can_access_company_document(auth.uid(), company_id, driver_id, user_id, false)
);

CREATE POLICY "Company scoped insert documents"
ON public.documents FOR INSERT TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'admin')
  OR (
    auth.uid() = user_id
    AND (
      company_id IS NULL
      OR public.can_access_company_document(auth.uid(), company_id, driver_id, user_id, true)
    )
  )
);

CREATE POLICY "Company scoped update documents"
ON public.documents FOR UPDATE TO authenticated
USING (
  public.can_access_company_document(auth.uid(), company_id, driver_id, user_id, true)
)
WITH CHECK (
  public.has_role(auth.uid(), 'admin')
  OR (company_id IS NULL AND auth.uid() = user_id)
  OR (company_id IS NOT NULL AND public.can_access_company_document(auth.uid(), company_id, driver_id, user_id, true))
);

CREATE POLICY "Company scoped delete documents"
ON public.documents FOR DELETE TO authenticated
USING (
  public.can_access_company_document(auth.uid(), company_id, driver_id, user_id, true)
);

-- 12. STORAGE.OBJECTS (bucket 'documents')
DROP POLICY IF EXISTS "Users can upload their documents" ON storage.objects;
DROP POLICY IF EXISTS "Users can view their documents" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete their documents" ON storage.objects;
DROP POLICY IF EXISTS "Company scoped select documents storage" ON storage.objects;
DROP POLICY IF EXISTS "Company scoped insert documents storage" ON storage.objects;
DROP POLICY IF EXISTS "Company scoped update documents storage" ON storage.objects;
DROP POLICY IF EXISTS "Company scoped delete documents storage" ON storage.objects;

CREATE POLICY "Company scoped select documents storage"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'documents'
  AND public.can_access_document_storage_object(auth.uid(), name, false)
);

CREATE POLICY "Company scoped insert documents storage"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'documents'
  AND public.can_access_document_storage_object(auth.uid(), name, true)
);

CREATE POLICY "Company scoped update documents storage"
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'documents'
  AND public.can_access_document_storage_object(auth.uid(), name, true)
)
WITH CHECK (
  bucket_id = 'documents'
  AND public.can_access_document_storage_object(auth.uid(), name, true)
);

CREATE POLICY "Company scoped delete documents storage"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'documents'
  AND public.can_access_document_storage_object(auth.uid(), name, true)
);
