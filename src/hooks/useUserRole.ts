import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { parseUserRole, type UserRole } from "@/lib/roleResolution";
export type { UserRole } from "@/lib/roleResolution";

interface UseUserRoleReturn {
  role: UserRole | null;
  isAdmin: boolean;
  isManager: boolean;
  isFleetManager: boolean;
  isDriver: boolean;
  loading: boolean;
  refetch: () => Promise<void>;
}

interface ResolvedRole {
  userId: string | null;
  role: UserRole | null;
}

export const useUserRole = (): UseUserRoleReturn => {
  const { user } = useAuth();
  const [resolvedRole, setResolvedRole] = useState<ResolvedRole>({ userId: null, role: null });
  const [loading, setLoading] = useState(true);
  const requestVersion = useRef(0);

  const fetchRole = useCallback(async () => {
    const request = ++requestVersion.current;
    if (!user) {
      setResolvedRole({ userId: null, role: null });
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .maybeSingle();

      if (request !== requestVersion.current) return;
      if (error) {
        console.error("Error fetching user role:", error);
        setResolvedRole({ userId: user.id, role: null });
      } else {
        setResolvedRole({ userId: user.id, role: parseUserRole(data?.role) });
      }
    } catch (err) {
      if (request === requestVersion.current) {
        console.error("Error fetching user role:", err);
        setResolvedRole({ userId: user.id, role: null });
      }
    } finally {
      if (request === requestVersion.current) setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void fetchRole();
    return () => {
      requestVersion.current += 1;
    };
  }, [fetchRole]);

  // Never expose the previous account's role for even one render after
  // an account switch; role state is explicitly bound to its user id.
  const role = user && resolvedRole.userId === user.id ? resolvedRole.role : null;
  const roleLoading = loading || (!!user && resolvedRole.userId !== user.id);

  return {
    role,
    isAdmin: role === "admin",
    isManager: role === "manager",
    isFleetManager: role === "fleet_manager",
    isDriver: role === "driver",
    loading: roleLoading,
    refetch: fetchRole,
  };
};
