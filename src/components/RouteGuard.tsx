import { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useUserRole } from "@/hooks/useUserRole";
import { canAccessPath, normalizeRoutePath } from "@/lib/rbac";

interface RouteGuardProps {
  children: ReactNode;
  path?: string;
}

export const RouteGuard = ({ children, path }: RouteGuardProps) => {
  const { role, isPersonalSolo, loading } = useUserRole();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-[200px] items-center justify-center">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }

  const targetPath = path ?? location.pathname;
  const permitted = canAccessPath(role, targetPath, isPersonalSolo);

  if (!permitted) {
    const normalized = normalizeRoutePath(targetPath);
    return <Navigate to={normalized === "/" ? "/auth" : "/"} replace />;
  }

  return <>{children}</>;
};
