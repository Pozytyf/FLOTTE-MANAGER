import { ReactNode } from "react";
import { useUserRole, UserRole } from "@/hooks/useUserRole";

interface RoleGuardProps {
  children: ReactNode;
  allowedRoles: UserRole[];
  fallback?: ReactNode;
}

export const RoleGuard = ({ children, allowedRoles, fallback }: RoleGuardProps) => {
  const { role, loading } = useUserRole();

  if (loading) {
    return (
      <div className="flex min-h-[200px] items-center justify-center">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent"></div>
      </div>
    );
  }

  if (!role || !allowedRoles.includes(role)) {
    return fallback ? <>{fallback}</> : null;
  }

  return <>{children}</>;
};

interface RoleOnlyProps {
  children: ReactNode;
  fallback?: ReactNode;
}

export const AdminOnly = ({ children, fallback }: RoleOnlyProps) => (
  <RoleGuard allowedRoles={["admin"]} fallback={fallback}>
    {children}
  </RoleGuard>
);

export const ManagerOnly = ({ children, fallback }: RoleOnlyProps) => (
  <RoleGuard allowedRoles={["manager"]} fallback={fallback}>
    {children}
  </RoleGuard>
);

export const FleetManagerOnly = ({ children, fallback }: RoleOnlyProps) => (
  <RoleGuard allowedRoles={["fleet_manager"]} fallback={fallback}>
    {children}
  </RoleGuard>
);

export const DriverOnly = ({ children, fallback }: RoleOnlyProps) => (
  <RoleGuard allowedRoles={["driver"]} fallback={fallback}>
    {children}
  </RoleGuard>
);
