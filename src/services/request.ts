import axios from "axios";
import { BASE_URL } from "@utils/config";
import { message } from "antd";
import { queryClient } from "../main";
import { getCache, setCache } from "@utils/cache";
import { isPermissionOfferedForTenant, makePermissionChecker, PERMISSIONS } from "@utils/accessControl";
import { parseTenantModules, readStoredTenant } from "@utils/parseTenantModules";
import { disablePush } from "./pushNotifications";

// Set by the API-triggered logout below, which reloads the page (resetting it)
let isLoggingOut = false;

// ── Signing out inside the app (navbar / admin Log out — no page reload) ─────
// Pages still on screen keep fetching for a moment after the session is
// cleared, and requests already on their way come back 401. Those failures
// are the logout itself, not real errors, so they are dropped silently
// instead of every service toasting "Failed to fetch …".
const LOGOUT_GRACE_MS = 2000;
let logoutEpoch = 0;
let logoutAt = 0;

export const beginLogout = () => {
    // Stop browser pushes for the user who is leaving
    disablePush();
    logoutEpoch += 1;
    logoutAt = Date.now();
    queryClient.cancelQueries();
};

type StampedConfig = { _logoutEpoch?: number; _sentDuringLogout?: boolean };

/** A failure caused by signing out: sent by the old session, or sent in the
 *  moments after it ended and refused for lack of a login. */
const isLogoutFallout = (error: any) => {
    const config = error?.config as (StampedConfig & { url?: string }) | undefined;
    if (!config || config._logoutEpoch === undefined) return false;
    // Signing in again must still report a wrong password
    if (/\/(login|auth)\b/.test(config.url || "")) return false;
    if (config._logoutEpoch !== logoutEpoch) return true;
    return !!config._sentDuringLogout && (!error.response || error.response.status === 401);
};

// A request that never settles: nothing downstream sees an error to report.
// The pages that made it are unmounting, so nothing waits on it.
const dropSilently = () => new Promise<never>(() => undefined);

const handleError = (errorMessage: string) => {
    message.error(`${errorMessage}`);
};

const logoutUser = () => {
    disablePush();
    isLoggingOut = true;
    queryClient.cancelQueries();
    queryClient.clear();
    localStorage.removeItem("user");
    localStorage.removeItem("shopId");
    localStorage.removeItem("companyCode");
    window.location.href = "/login";
};

// The API answers 403 { code: "ACCOUNT_INACTIVE", status } when the signed-in
// (or signing-in) staff member is suspended or terminated. Sign them out and
// show the restricted-account page. companyCode is kept so "Back to sign in"
// lands on the same business.
const restrictAccount = (status?: string) => {
    if (window.location.pathname.startsWith("/account-restricted")) return;
    disablePush();
    isLoggingOut = true;
    queryClient.cancelQueries();
    queryClient.clear();
    localStorage.removeItem("user");
    localStorage.removeItem("shopId");
    const kind = status === "Terminated" ? "terminated" : "suspended";
    window.location.href = `/account-restricted?status=${kind}`;
};

const getValidShopId = (): string | null => {
    const shopId = localStorage.getItem("shopId");
    if (!shopId || shopId === "undefined" || shopId === "null" || shopId.trim() === "") {
        return null;
    }
    return shopId;
};

const EXCLUDED_ROUTES = [
    '/users',
    '/shops',
    '/tenants',
    '/wages',
    '/payroll',
    '/subscriptions',
    '/invoices',
    '/business-types',
    '/suppliers',
    '/customers/other-branches',
    '/customers/portal/', // public QR page sends the scanned shop's id itself
    '/business-health',
    '/audit-logs', // admins see every branch; the page passes shop_id itself
];

const NON_CACHEABLE_ROUTES = [
    '/auth',
    '/login',
    '/logout',
    '/payments',
    '/subscriptions',
    '/invoices',
    '/audit-logs',
    '/dispatch', // a live board: an old copy would hide an unanswered job
];

// Routes that should NOT trigger logout on 401 (Meta/Webhook APIs & Upstream Billing Gateway)
const NON_AUTH_401_ROUTES = [
    '/omnichannel',
    '/webhook',
    '/messages',
    '/conversations',
    '/channels',
    '/users/register', // New Staff modal - don't logout on errors
    '/api/billing',
    '/billing',
];

const isExcludedRoute = (url = ''): boolean =>
    EXCLUDED_ROUTES.some(route => url.includes(route));

const isNonCacheableRoute = (url = ''): boolean => {
    // Explicitly allow POS catalog and payment methods to cache for offline resilience
    if (url.includes('/payment-methods') || url.includes('/subscription/packages')) {
        return false;
    }
    return NON_CACHEABLE_ROUTES.some(route => url.includes(route));
};

const isNonAuth401Route = (url = ''): boolean =>
    NON_AUTH_401_ROUTES.some(route => url.includes(route));

const formDataHasKey = (formData: FormData, key: string): boolean => {
    try {
        return formData.has(key);
    } catch {
        return false;
    }
};

const buildCacheKey = (url: string, params: Record<string, unknown> = {}, shopId: string | null): string => {
    const paramStr = JSON.stringify(params, Object.keys(params).sort());
    return `GET::${shopId ?? "global"}::${url}::${paramStr}`;
};

// ─── Permission resolution ────────────────────────────────────────────────────

const METHOD_TO_ACTION: Record<string, string> = {
    get: "read",
    post: "create",
    put: "update",
    patch: "update",
    delete: "delete",
};

// The branch's own settings (features, wording, receipts) shape every screen,
// so any signed-in role may read them. Without this the matcher below takes
// the URL for "Fetch Users by Shop" and blocks it. Changing settings, and
// listing every branch's (…/all), stay guarded.
const BRANCH_SETTINGS_URL = /\/users\/fetch-system-setting\/(?!all(?:[/?]|$))[^/?]+\/?(?:\?|$)/;

const resolvePermissionKey = (
    url = '',
    method = 'get',
    explicitKey?: string,
): string | null => {
    if (explicitKey) return explicitKey;

    const action = METHOD_TO_ACTION[method.toLowerCase()];
    if (!action) return null;
    if (action === "read" && BRANCH_SETTINGS_URL.test(url)) return null;

    const cleanUrl = url
        .replace(BASE_URL, '')
        .split('?')[0]
        .replace(/^\/|\/$/g, '')
        .toLowerCase();

    const urlTokens = cleanUrl.split(/[\s\-_/]+/).filter(Boolean);

    // A short token (e.g. "in", "up") is a prefix of many unrelated words
    // (e.g. "in" -> "invoice"), so only allow prefix matches between tokens
    // that are long enough to be meaningfully specific. Prefix, not substring:
    // "invoice" still matches "invoices", but "count" no longer matches
    // "accounting". Shorter tokens must match exactly to count.
    const MIN_SUBSTRING_LEN = 4;
    const tokensMatch = (a: string, b: string): boolean => {
        if (a === b) return true;
        if (a.length < MIN_SUBSTRING_LEN || b.length < MIN_SUBSTRING_LEN) return false;
        return a.startsWith(b) || b.startsWith(a);
    };

    let bestKey: string | null = null;
    let bestScore = 0;

    for (const perm of Object.values(PERMISSIONS)) {
        if (perm.action !== action) continue;

        const keyTokens = perm.key.toLowerCase().split('_');

        const score = keyTokens.filter(kt => urlTokens.some(ut => tokensMatch(ut, kt))).length;

        if (score > bestScore) {
            bestScore = score;
            bestKey = perm.key;
        }
    }

    return bestScore >= 2 ? bestKey : null;
};

// Endpoints shared between products resolve to one product's key; these are
// the other products' keys that open the same screens, so holding either
// lets the call through (e.g. Pesa's Invoices tab reads /cart/invoices).
const PERMISSION_ALTERNATIVES: Record<string, string[]> = {
    CART_VIEW_INVOICES: ["ACCOUNTING_INVOICE_VIEW"],
    ACCOUNTING_DASHBOARD_VIEW: ["ACCOUNTING_COA_VIEW"],
    ORDERS_VIEW_DASHBOARD: ["UNIFIED_DASHBOARD_VIEW"],
    ORDERS_VIEW_ADMIN_DASHBOARD: ["UNIFIED_DASHBOARD_VIEW"],
    ORDERS_VIEW_SALES_CHART: ["UNIFIED_DASHBOARD_VIEW"],
    ORDERS_VIEW_BEST_SELLERS: ["UNIFIED_DASHBOARD_VIEW"],
    REPORTS_VAT_SUMMARY: ["ACCOUNTING_REPORT_VAT"],
};

const isRequestAllowed = (permKey: string, can: (key: string) => boolean): boolean => {
    if (can(permKey)) return true;
    if ((PERMISSION_ALTERNATIVES[permKey] ?? []).some(can)) return true;

    // The URL matcher can land on a key from a product this tenant doesn't
    // have (e.g. Dala's maintenance-categories → POS Main Categories). No
    // role here can hold such a key, so blocking would lock everyone out —
    // let the page's own route/tab permission be the gate instead.
    const { hasMteja, ...mods } = parseTenantModules(readStoredTenant());
    return !isPermissionOfferedForTenant(permKey, { ...mods, hasCRM: hasMteja });
};

// ─── Axios instance ───────────────────────────────────────────────────────────

const axiosInstance = axios.create({
    baseURL: BASE_URL,
});

axiosInstance.interceptors.request.use(
    (config) => {
        if (isLoggingOut) {
            return Promise.reject(new axios.Cancel("Request cancelled due to logout"));
        }
        // Stamp the session so a failure caused by signing out can be told apart
        (config as StampedConfig)._logoutEpoch = logoutEpoch;
        (config as StampedConfig)._sentDuringLogout = !!logoutAt && Date.now() - logoutAt < LOGOUT_GRACE_MS;

        const raw = localStorage.getItem("user");
        const shopId = getValidShopId();

        if (raw) {
            const userObject = JSON.parse(raw);
            const token = userObject.Token;

            if (token) {
                config.headers['Authorization'] = `Bearer ${token}`;
                config.headers['currentUser'] = userObject._id || userObject.id;
            }

            const isAdmin = userObject?.role === "admin";
            const rolePermissions: string[] =
                userObject?.rolePermissions ?? userObject?.permissions ?? [];

            const can = makePermissionChecker(rolePermissions, isAdmin);

            const explicitKey = config.headers?.['x-permission'] as string | undefined;

            if (explicitKey) delete config.headers['x-permission'];

            const permKey = resolvePermissionKey(config.url, config.method, explicitKey);

            if (permKey && !isRequestAllowed(permKey, can)) {
                const label = PERMISSIONS[permKey]?.label ?? permKey;
                handleError(`Access denied: you don't have permission to "${label}".`);
                return Promise.reject(
                    Object.assign(new Error(`Permission denied: ${permKey}`), {
                        isPermissionError: true,
                        permissionKey: permKey,
                    })
                );
            }

            if (shopId && !isExcludedRoute(config.url)) {
                if (config.method === 'get' || config.method === 'delete') {
                    config.params = {
                        ...config.params,
                        // Respect an explicit shop_id from the caller (e.g. dashboard branch filter)
                        ...(config.params?.shop_id == null ? { shop_id: shopId } : {}),
                        role: userObject?.role,
                    };
                } else if (
                    config.method === 'post' ||
                    config.method === 'put' ||
                    config.method === 'patch'
                ) {
                    if (config.data instanceof FormData) {
                        if (!formDataHasKey(config.data, 'shop_id')) {
                            config.data.append('shop_id', shopId);
                        }
                    } else if (config.data && typeof config.data === 'object') {
                        config.data = { ...config.data, shop_id: shopId };
                    } else {
                        config.data = { shop_id: shopId };
                    }
                }
            }
        }

        // companyCode is the primary source; fall back to the verified
        // tenant record's tenant_code when it was never persisted.
        let storedCode = localStorage.getItem("companyCode");
        if (!storedCode) {
            try {
                storedCode = JSON.parse(localStorage.getItem("tenant") || "null")?.tenant_code ?? null;
            } catch {
                storedCode = null;
            }
        }
        // A caller-supplied header wins (public QR pages name the scanned tenant).
        if (!config.headers['companycode'] && (storedCode || config.data?.companyCode)) {
            config.headers['companycode'] = storedCode || config.data?.companyCode;
        }

        return config;
    },
    (error) => {
        handleError("Request failed");
        return Promise.reject(error);
    }
);

axiosInstance.interceptors.response.use(
    (response) => {
        // Automatically cache successful GET responses in IndexedDB for offline resilience
        if (
            response.config?.method?.toLowerCase() === "get" &&
            !isNonCacheableRoute(response.config?.url)
        ) {
            const shopId = getValidShopId();
            const cacheKey = buildCacheKey(
                response.config.url || "",
                (response.config.params as Record<string, unknown>) ?? {},
                shopId
            );
            setCache(cacheKey, response.data).catch(() => {/* ignore cache write error */});
        }
        return response;
    },
    async (error) => {
        // Permission errors are already handled above — don't double-toast
        if (error?.isPermissionError) return Promise.reject(error);
        // Fallout from signing out (see beginLogout) — not an error to report
        if (isLogoutFallout(error)) return dropSilently();
        if (isLoggingOut || axios.isCancel(error)) return Promise.reject(error);

        // ── Offline Fallback: If network failed or device offline, resolve from IndexedDB ──
        const config = error.config;
        if (
            !error.response &&
            config &&
            config.method?.toLowerCase() === "get" &&
            !isNonCacheableRoute(config.url)
        ) {
            const shopId = getValidShopId();
            const cacheKey = buildCacheKey(
                config.url || "",
                (config.params as Record<string, unknown>) ?? {},
                shopId
            );
            try {
                const cached = await getCache<unknown>(cacheKey, true);
                if (cached !== null) {
                    console.warn(`[Offline Cache Fallback] Serving cached data for ${config.url}`);
                    return Promise.resolve({
                        data: cached,
                        status: 200,
                        statusText: "OK (Offline Cache)",
                        headers: {},
                        config,
                        fromCache: true,
                    });
                }
            } catch (cacheErr) {
                console.warn("[Offline Cache Fallback] Failed to read cached data:", cacheErr);
            }
        }

        const { response } = error;
        // The caller shows this error itself (e.g. on a form field)
        if (response && error.config?.skipErrorToast && response.status !== 401) {
            return Promise.reject(error);
        }
        if (response) {
            switch (response.status) {
                case 401: {
                    // Check if this is a Meta API endpoint (should NOT logout)
                    const url = response.config?.url || '';
                    if (isNonAuth401Route(url)) {
                        if (url.includes('/billing')) {
                            console.warn('[Billing Gateway Notice] Upstream billing service authentication notice:', url);
                        } else {
                            console.warn('Channel/Meta API 401 error - token may be expired:', url);
                            message.error('Channel connection expired. Please reconnect the channel in settings.');
                        }
                        // Don't logout - just reject the error
                        return Promise.reject(error);
                    }
                    // For auth endpoints, logout
                    handleError("Session expired. Logging out...");
                    logoutUser();
                    break;
                }
                case 403:
                    if (response.data?.code === "ACCOUNT_INACTIVE") {
                        restrictAccount(response.data?.status);
                    } else if (response.data?.code === "OUTSIDE_GEOFENCE") {
                        // Clock in/out away from the branch: the clock screen
                        // shows a dialog with what to do (attendance/clockLocation)
                    } else if (response.data?.message?.toLowerCase().includes("locked")) {
                        handleError(`Transaction Lock: ${response.data.message}`);
                    } else {
                        handleError(response.data.message || "Access denied");
                    }
                    break;
                case 409:
                    handleError(response.data.message || "Company does not exist kindly contact support");
                    break;
                case 404: {
                    const url404 = response.config?.url || '';
                    // Signature field deletes return 404 for submitted signatures — suppress toast
                    if (!url404.includes('/signing/fields/')) {
                        handleError(response.data.message || "Resource not found");
                    }
                    break;
                }
                default:
                    break;
            }
        } else {
            handleError("Network error. Please check your connection.");
        }
        return Promise.reject(error);
    }
);

// ─── Exported helpers ─────────────────────────────────────────────────────────

export const getRequest = async (
    url: string,
    config: Record<string, unknown> = {},
    ttlMs?: number,
) => {
    const response = await axiosInstance.get(url, config);
    if (ttlMs !== undefined && !isNonCacheableRoute(url)) {
        const shopId = getValidShopId();
        const cacheKey = buildCacheKey(url, (config.params as Record<string, unknown>) ?? {}, shopId);
        setCache(cacheKey, response.data, ttlMs).catch(() => {/* ignore cache write error */});
    }
    return response;
};

export const postRequest = (url: string, data: unknown, config = {}) =>
    axiosInstance.post(url, data, config);

export const putRequest = (url: string, data: unknown, config = {}) =>
    axiosInstance.put(url, data, config);

export const deleteRequest = (url: string, config = {}) =>
    axiosInstance.delete(url, config);

export default axiosInstance;