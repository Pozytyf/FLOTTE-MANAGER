-- Provision roles and shared multi-company demo workspace for demo accounts
-- Run after 20261201000000_multisociete_rbac_plans.sql in Supabase SQL Editor.

DO $$
DECLARE
  v_admin_id uuid;
  v_company_owner_id uuid;
  v_owner_id uuid;
  v_manager_id uuid;
  v_supervisor_id uuid;
  v_accountant_id uuid;
  v_driver_id uuid;
  v_demo_company_id uuid;
BEGIN
  SELECT id INTO v_admin_id FROM auth.users WHERE lower(email) = 'admin.demo@vtcmanager.demo' LIMIT 1;
  SELECT id INTO v_company_owner_id FROM auth.users WHERE lower(email) = 'societe.demo@vtcmanager.demo' LIMIT 1;
  SELECT id INTO v_owner_id FROM auth.users WHERE lower(email) = 'proprietaire.demo@vtcmanager.demo' LIMIT 1;
  SELECT id INTO v_manager_id FROM auth.users WHERE lower(email) = 'manager.demo@vtcmanager.demo' LIMIT 1;
  SELECT id INTO v_supervisor_id FROM auth.users WHERE lower(email) = 'superviseur.demo@vtcmanager.demo' LIMIT 1;
  SELECT id INTO v_accountant_id FROM auth.users WHERE lower(email) = 'comptable.demo@vtcmanager.demo' LIMIT 1;
  SELECT id INTO v_driver_id FROM auth.users WHERE lower(email) = 'conducteur.demo@vtcmanager.demo' LIMIT 1;

  -- 1. Promote Super Admin demo account in user_roles
  IF v_admin_id IS NOT NULL THEN
    DELETE FROM public.user_roles WHERE user_id = v_admin_id;
    INSERT INTO public.user_roles (user_id, role)
    VALUES (v_admin_id, 'admin');
  END IF;

  -- 2. Assign company-level demo platform roles in user_roles (distinct from admin)
  IF v_company_owner_id IS NOT NULL THEN
    INSERT INTO public.subscriptions (user_id, plan, status, current_period_end)
    VALUES (v_company_owner_id, 'flotte', 'active', now() + interval '10 years')
    ON CONFLICT (user_id) DO UPDATE SET plan = 'flotte', status = 'active';
  END IF;

  IF v_owner_id IS NOT NULL THEN
    INSERT INTO public.subscriptions (user_id, plan, status, current_period_end)
    VALUES (v_owner_id, 'flotte', 'active', now() + interval '10 years')
    ON CONFLICT (user_id) DO UPDATE SET plan = 'flotte', status = 'active';
  END IF;

  -- 3. Create shared demo company & link all 6 company-level demo accounts
  IF v_company_owner_id IS NOT NULL THEN
    SELECT id INTO v_demo_company_id
    FROM public.companies
    WHERE owner_user_id = v_company_owner_id AND name = 'VTC Express Démo'
    LIMIT 1;

    IF v_demo_company_id IS NULL THEN
      INSERT INTO public.companies (
        name, legal_name, rccm, ncc, email, phone, address,
        owner_user_id, status, plan_code
      )
      VALUES (
        'VTC Express Démo',
        'VTC Express Démo SARL',
        'CI-ABJ-2026-B-0042',
        'DEMO202601',
        'societe.demo@vtcmanager.demo',
        '+225 07 00 00 11',
        'Plateau, Abidjan',
        v_company_owner_id,
        'active',
        'flotte'
      )
      RETURNING id INTO v_demo_company_id;
    END IF;

    INSERT INTO public.company_members (company_id, user_id, role, status, invited_email)
    VALUES (v_demo_company_id, v_company_owner_id, 'company', 'active', 'societe.demo@vtcmanager.demo')
    ON CONFLICT (company_id, user_id) DO UPDATE SET role = 'company', status = 'active';

    IF v_owner_id IS NOT NULL THEN
      INSERT INTO public.company_members (company_id, user_id, role, status, invited_email)
      VALUES (v_demo_company_id, v_owner_id, 'owner', 'active', 'proprietaire.demo@vtcmanager.demo')
      ON CONFLICT (company_id, user_id) DO UPDATE SET role = 'owner', status = 'active';
    END IF;

    IF v_manager_id IS NOT NULL THEN
      INSERT INTO public.company_members (company_id, user_id, role, status, invited_email)
      VALUES (v_demo_company_id, v_manager_id, 'manager', 'active', 'manager.demo@vtcmanager.demo')
      ON CONFLICT (company_id, user_id) DO UPDATE SET role = 'manager', status = 'active';
    END IF;

    IF v_supervisor_id IS NOT NULL THEN
      INSERT INTO public.company_members (company_id, user_id, role, status, invited_email)
      VALUES (v_demo_company_id, v_supervisor_id, 'supervisor', 'active', 'superviseur.demo@vtcmanager.demo')
      ON CONFLICT (company_id, user_id) DO UPDATE SET role = 'supervisor', status = 'active';
    END IF;

    IF v_accountant_id IS NOT NULL THEN
      INSERT INTO public.company_members (company_id, user_id, role, status, invited_email)
      VALUES (v_demo_company_id, v_accountant_id, 'accountant', 'active', 'comptable.demo@vtcmanager.demo')
      ON CONFLICT (company_id, user_id) DO UPDATE SET role = 'accountant', status = 'active';
    END IF;

    IF v_driver_id IS NOT NULL THEN
      INSERT INTO public.company_members (company_id, user_id, role, status, invited_email)
      VALUES (v_demo_company_id, v_driver_id, 'driver', 'active', 'conducteur.demo@vtcmanager.demo')
      ON CONFLICT (company_id, user_id) DO UPDATE SET role = 'driver', status = 'active';
    END IF;
  END IF;
END $$;
