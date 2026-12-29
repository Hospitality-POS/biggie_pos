import { useQuery } from "@tanstack/react-query";
import { fetchDispatchConfig, type DispatchTypeConfig } from "@services/dispatch";
import { getPermissionChecker } from "@utils/getPermissionChecker";

export const DISPATCH_CONFIG_QUERY_KEY = "dispatch-config";

/** Permissions that open the dispatch board (any one is enough). */
export const DISPATCH_BOARD_PERMISSIONS = [
  "DISPATCH_AMBULANCE_VIEW",
  "DISPATCH_AMBULANCE_MANAGE",
  "DISPATCH_DELIVERY_VIEW",
  "DISPATCH_DELIVERY_MANAGE",
  "DISPATCH_VEHICLES_MANAGE",
];

/**
 * The kinds of job this branch dispatches (System Setup → Dispatch) that the
 * user may see. Doesn't ask the API for people without a dispatch permission.
 */
export function useDispatchConfig() {
  const shopId = localStorage.getItem("shopId");
  const validShop = !!shopId && !["null", "undefined", "{}"].includes(shopId);
  const { data, isLoading } = useQuery({
    queryKey: [DISPATCH_CONFIG_QUERY_KEY, shopId],
    queryFn: fetchDispatchConfig,
    enabled: validShop && DISPATCH_BOARD_PERMISSIONS.some(getPermissionChecker()),
    staleTime: 5 * 60_000,
    // An API without dispatch answers 404: treat it as switched off
    retry: false,
  });
  const types: DispatchTypeConfig[] = (data?.types ?? []).filter((t) => t.can_view);
  return {
    isLoading,
    types,
    /** Something is switched on that this user may open */
    enabled: types.length > 0 || (!!data?.can_manage_vehicles && data.types.length > 0),
    canManageVehicles: !!data?.can_manage_vehicles,
    pushEnabled: data?.push_enabled !== false,
    title: types.length === 1 ? (types[0].key === "ambulance" ? "Vehicle trips" : "Deliveries") : "Dispatch",
  };
}
