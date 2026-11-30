import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { parseUserRole, type UserRole } from "@/lib/roleResolution";

interface UseUserRoleReturn {
  role: UserRole | null;
  isAdmin: boolean;
  isDriver: boolean;
  loading: boolean;
  refetch: () => Promise<void>;
}

export const useUserRole = (): UseUserRoleReturn => {
  const { user } = useAuth();
  const [role, setRole] = useState<UserRole | null>(null);
  const [loading, setLoading] = useState(true);
  const requestVersion = useRef(0);

  const fetchRole = useCallback(async () => {
    const request = ++requestVersion.current;
    if (!user) {
      setRole(null);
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

      // Ignore responses from a previous account or an obsolete refetch.
      if (request !== requestVersion.current) return;
      if (error) {
        console.error("Error fetching user role:", error);
        setRole(null);
      } else {
        setRole(parseUserRole(data?.role));
      }
    } catch (err) {
      if (request === requestVersion.current) {
        console.error("Error fetching user role:", err);
        setRole(null);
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

  return {
    role,
    isAdmin: role === "admin",
    isDriver: role === "driver",
    loading,
    refetch: fetchRole,
  };
};
