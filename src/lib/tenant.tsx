/* eslint-disable @typescript-eslint/no-explicit-any -- Tenant columns are defined by the in-branch SQL migrations; generated Supabase client types are refreshed in a separate schema-sync change. */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type TenantRole = "admin" | "manager" | "fleet_manager" | "driver" | null;
type Company = { id: string; name: string };
type Fleet = { id: string; company_id: string; name: string };

interface TenantContextValue {
  role: TenantRole;
  companies: Company[];
  fleets: Fleet[];
  companyId: string | null;
  fleetId: string | null;
  loading: boolean;
  setCompanyId: (id: string) => void;
  setFleetId: (id: string | null) => void;
  canManageCompany: boolean;
  canManageFleet: boolean;
  refresh: () => Promise<void>;
}

const TenantContext = createContext<TenantContextValue | null>(null);

export function TenantProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [role, setRole] = useState<TenantRole>(null);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [fleets, setFleets] = useState<Fleet[]>([]);
  const [companyId, setCompanyIdState] = useState<string | null>(null);
  const [fleetId, setFleetIdState] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!user) {
      setRole(null); setCompanies([]); setFleets([]);
      setCompanyIdState(null); setFleetIdState(null); setLoading(false);
      return;
    }
    setLoading(true);
    const db = supabase as any;
    const [{ data: roleRow }, { data: companyRows }, { data: fleetRows }, { data: driverRow }] = await Promise.all([
      db.from("user_roles").select("role").eq("user_id", user.id).maybeSingle(),
      db.from("company_memberships").select("company_id, companies(id,name)").eq("user_id", user.id),
      db.from("fleet_memberships").select("fleet_id, company_id, fleets(id,company_id,name)").eq("user_id", user.id),
      db.from("drivers").select("company_id,fleet_id").eq("auth_user_id", user.id).maybeSingle(),
    ]);
    const nextRole = (roleRow?.role ?? null) as TenantRole;
    setRole(nextRole);
    let nextCompanies: Company[] = [];
    let nextFleets: Fleet[] = [];
    if (nextRole === "admin") {
      const { data } = await db.from("companies").select("id,name").order("name");
      nextCompanies = (data ?? []) as Company[];
    } else if (nextRole === "manager") {
      nextCompanies = (companyRows ?? []).map((row: any) => row.companies).filter(Boolean);
    } else if (nextRole === "fleet_manager") {
      nextFleets = (fleetRows ?? []).map((row: any) => row.fleets).filter(Boolean);
      const companyIds = [...new Set(nextFleets.map((fleet: Fleet) => fleet.company_id))];
      if (companyIds.length) {
        const { data } = await db.from("companies").select("id,name").in("id", companyIds);
        nextCompanies = (data ?? []) as Company[];
      }
    } else if (nextRole === "driver" && driverRow?.company_id) {
      const [{ data: company }, { data: fleet }] = await Promise.all([
        db.from("companies").select("id,name").eq("id", driverRow.company_id).maybeSingle(),
        driverRow.fleet_id ? db.from("fleets").select("id,company_id,name").eq("id", driverRow.fleet_id).maybeSingle() : Promise.resolve({ data: null }),
      ]);
      if (company) nextCompanies = [company];
      if (fleet) nextFleets = [fleet];
    }
    if (nextRole === "manager" && nextCompanies[0]) {
      const { data } = await db.from("fleets").select("id,company_id,name").eq("company_id", nextCompanies[0].id).order("name");
      nextFleets = (data ?? []) as Fleet[];
    }
    setCompanies(nextCompanies);
    setFleets(nextFleets);
    setCompanyIdState((current) => nextCompanies.some((c) => c.id === current) ? current : nextCompanies[0]?.id ?? null);
    setFleetIdState((current) => nextFleets.some((f) => f.id === current) ? current : (nextRole === "fleet_manager" || nextRole === "driver" ? nextFleets[0]?.id ?? null : null));
    setLoading(false);
  }, [user]);

  useEffect(() => { void refresh(); }, [refresh]);

  useEffect(() => {
    if (!companyId || (role !== "manager" && role !== "admin")) return;
    let active = true;
    (supabase as any).from("fleets").select("id,company_id,name").eq("company_id", companyId).order("name")
      .then(({ data }: { data: Fleet[] | null }) => { if (active) setFleets(data ?? []); });
    return () => { active = false; };
  }, [companyId, role]);

  const setCompanyId = useCallback((id: string) => {
    if (!companies.some((company) => company.id === id)) return;
    setCompanyIdState(id); setFleetIdState(null);
  }, [companies]);
  const setFleetId = useCallback((id: string | null) => {
    if (id !== null && !fleets.some((fleet) => fleet.id === id && fleet.company_id === companyId)) return;
    setFleetIdState(id);
  }, [fleets, companyId]);
  const value = useMemo(() => ({
    role, companies, fleets, companyId, fleetId, loading, setCompanyId, setFleetId,
    canManageCompany: role === "admin" || role === "manager",
    canManageFleet: role === "admin" || role === "manager" || role === "fleet_manager",
    refresh,
  }), [role, companies, fleets, companyId, fleetId, loading, refresh, setCompanyId, setFleetId]);
  return <TenantContext.Provider value={value}>{children}</TenantContext.Provider>;
}

export function useTenant() {
  const value = useContext(TenantContext);
  if (!value) throw new Error("useTenant must be used inside TenantProvider");
  return value;
}

export function TenantScopeBar() {
  const { role, companies, fleets, companyId, fleetId, loading, setCompanyId, setFleetId } = useTenant();
  if (loading || !role || role === "driver" || companies.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 border-b bg-background px-4 py-2">
      <span className="text-xs font-medium text-muted-foreground">Périmètre</span>
      {companies.length > 1 ? (
        <Select value={companyId ?? ""} onValueChange={setCompanyId}>
          <SelectTrigger className="h-8 w-[210px]"><SelectValue placeholder="Société" /></SelectTrigger>
          <SelectContent>{companies.map((company) => <SelectItem key={company.id} value={company.id}>{company.name}</SelectItem>)}</SelectContent>
        </Select>
      ) : <span className="text-sm font-medium">{companies[0]?.name}</span>}
      {fleets.length > 0 && (
        <Select value={fleetId ?? "__all__"} onValueChange={(value) => setFleetId(value === "__all__" ? null : value)}>
          <SelectTrigger className="h-8 w-[210px]"><SelectValue placeholder="Toutes les flottes" /></SelectTrigger>
          <SelectContent>
            {role !== "fleet_manager" && <SelectItem value="__all__">Toutes les flottes</SelectItem>}
            {fleets.filter((fleet) => fleet.company_id === companyId).map((fleet) => <SelectItem key={fleet.id} value={fleet.id}>{fleet.name}</SelectItem>)}
          </SelectContent>
        </Select>
      )}
    </div>
  );
}
