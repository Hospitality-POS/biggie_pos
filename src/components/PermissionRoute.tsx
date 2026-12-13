import { ReactNode } from "react";
import { useAppSelector } from "src/store";
import { hasAnyPermission, PERMISSIONS } from "@utils/accessControl";
import AccessDenied from "@components/AccessDenied";

interface PermissionRouteProps {
    /** The permission key(s) required to view this route, e.g. "ACCOUNTING_REPORT_PROFIT_LOSS" */
    permission: string | string[];
    /** Roles that are refused even if their permissions include the key (admins are never refused) */
    denyRoles?: string[];
    children: ReactNode;
}

/**
 * Wraps a route's page component and renders <AccessDenied /> instead
 * when the current user doesn't hold the required permission.
 *
 * Admins always bypass the check.
 *
 * Usage (in Routers.tsx):
 *
 *   <Route
 *     path="accounting/reports"
 *     element={privatePage(AccountingReportsPage)}  ← wrap this
 *   />
 *
 *   becomes:
 *
 *   <Route
 *     path="accounting/reports"
 *     element={
 *       <PermissionRoute permission="ACCOUNTING_REPORT_PROFIT_LOSS">
 *         {privatePage(AccountingReportsPage)}
 *       </PermissionRoute>
 *     }
 *   />
 */
function PermissionRoute({ permission, denyRoles, children }: PermissionRouteProps) {
    const { user } = useAppSelector((state) => state.auth);

    const isAdmin = user?.role === "admin";
    const rolePermissions: string[] =
        (user as any)?.rolePermissions ?? (user as any)?.permissions ?? [];

    const keys = Array.isArray(permission) ? permission : [permission];
    const roleDenied = !!user?.role && !!denyRoles?.includes(user.role);
    const allowed = isAdmin || (!roleDenied && hasAnyPermission(rolePermissions, keys));

    if (!allowed) {
        const label = keys.map((k) => PERMISSIONS[k]?.label).filter(Boolean).join(" / ");
        return <AccessDenied permissionKey={keys.join(" / ")} permissionLabel={label} />;
    }

    return <>{children}</>;
}

export default PermissionRoute;