import { useWorkspace } from "@/contexts/WorkspaceContext";
import type { AppRole, PermissionKey } from "@/lib/rbac";

export type UserRole = AppRole;

interface UseUserRoleReturn {
  role: UserRole | null;
  platformRole: UserRole | null;
  isAdmin: boolean;
  isDriver: boolean;
  isCompanyLeader: boolean;
  isManager: boolean;
  isPersonalSolo: boolean;
  loading: boolean;
  can: (permission: PermissionKey) => boolean;
  refetch: () => Promise<void>;
}

export const useUserRole = (): UseUserRoleReturn => {
  const {
    effectiveRole,
    platformRole,
    isGlobalAdmin,
    isPersonalSolo,
    loading,
    can,
    refreshWorkspace,
  } = useWorkspace();

  return {
    role: effectiveRole,
    platformRole,
    isAdmin: isGlobalAdmin,
    isDriver: effectiveRole === "driver",
    isCompanyLeader: effectiveRole === "company" || effectiveRole === "owner",
    isManager: effectiveRole === "manager",
    isPersonalSolo,
    loading,
    can,
    refetch: refreshWorkspace,
  };
};
