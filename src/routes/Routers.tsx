import {
  Route,
  createBrowserRouter,
  createRoutesFromElements,
  RouterProvider,
  Navigate,
  Outlet,
  useLocation,
  useParams,
  useSearchParams,
} from "react-router-dom";
import * as Sentry from "@sentry/react";
import { Suspense } from "react";
import { lazyWithReload } from "@utils/lazyWithReload";
import { DISPATCH_BOARD_PERMISSIONS } from "@hooks/useDispatchConfig";
import Private, { AdminRoute } from "@components/layout/private/Private";
import NotFound from "@routes/NotFound";
import { Spin } from "antd";
import PaymentCallback from "@components/payment/PaymentCallback";
import PermissionRoute from "@components/PermissionRoute";
import { ModuleGate } from "@shared/licensing/ModuleGate";
import { useModuleLicense } from "@shared/licensing/useModuleLicense";

// ─── Lazily Loaded Core & Admin Pages ─────────────────────────────────────────
const StaffLoginPage = lazyWithReload(() => import("@pages/Login/login"));
const MainCategory = lazyWithReload(() => import("@pages/main_category/Main_category"));
const MainOrders = lazyWithReload(() => import("@modules/duka/pages/orders/MainOrders"));
const OrderTrackingPage = lazyWithReload(() => import("@modules/duka/pages/orders/OrderTrackingPage"));
const StaffClockTracker = lazyWithReload(() => import("@pages/staff/ClockInTracker"));
const HelpCenter = lazyWithReload(() => import("src/AdminDashboard/HelpCenter/HelpCenterPage"));
const AuditTrailPage = lazyWithReload(() => import("src/AdminDashboard/AuditTrail/AuditTrailPage"));
const DashboardAdminPage = lazyWithReload(() => import("src/AdminDashboard/DashboardPage/DashboardPage"));
const DukaDashboardPage = lazyWithReload(() => import("@modules/duka/pages/dashboard/DukaDashboardPage"));
const AdminDukaDashboardPage = lazyWithReload(() => import("src/AdminDashboard/DashboardPage/AdminDukaDashboardPage"));
const UnifiedDashboardPage = lazyWithReload(() => import("src/pages/Report/UnifiedDashboardPage"));
const UnifiedShopDashboardPage = lazyWithReload(() => import("src/pages/Report/UnifiedShopDashboardPage"));
const ShopManagement = lazyWithReload(() => import("src/AdminDashboard/Shops/MainShopPage"));
const Customer = lazyWithReload(() => import("src/pages/Customer/CustomerList"));
const CustomerPortal = lazyWithReload(() => import("src/pages/Customer/CustomerPortal"));
const PaymentSubscriptionPage = lazyWithReload(() => import("src/components/billing/Billing"));
const AdminCustomersList = lazyWithReload(() => import("src/AdminDashboard/Customers/CustomerList"));
const TenantSettings = lazyWithReload(() => import("src/AdminDashboard/Settings/TenantSettings"));
const DiscoverPage = lazyWithReload(() => import("src/AdminDashboard/DiscoverPage"));
const BusinessHealthScorePage = lazyWithReload(() => import("@pages/HealthScore/BusinessHealthScorePage"));
const PrivacyPolicy = lazyWithReload(() => import("@pages/Legal/PrivacyPolicy"));
const TermsAndConditions = lazyWithReload(() => import("@pages/Legal/TermsAndConditions"));
const DownloadPage = lazyWithReload(() => import("@pages/Download/DownloadPage"));

// ─── Fallback spinners ────────────────────────────────────────────────────────
// Shown while a page's code downloads. The same antd Spin the pages use for
// their own loading, so the two read as one loader.
const fullscreenSpin = (
  <div style={{ display: "grid", placeItems: "center", height: "80svh" }}>
    <Spin size="large" />
  </div>
);

// ─── Page wrappers ────────────────────────────────────────────────────────────
const adminPage = (Component: React.ComponentType) => (
  <Suspense fallback={fullscreenSpin}>
    <AdminRoute>
      <Component />
    </AdminRoute>
  </Suspense>
);

const privatePage = (Component: React.ComponentType) => (
  <Suspense fallback={fullscreenSpin}>
    <Private>
      <Component />
    </Private>
  </Suspense>
);

// Projects has no dedicated permission yet — anyone who can post expenses / income or read the P&L
const PROJECT_PERMISSIONS = ["ACCOUNTING_INCOME_POST_EXPENSE", "ACCOUNTING_INCOME_VIEW_HISTORY", "ACCOUNTING_REPORT_PROFIT_LOSS"];

const guardedPage = (Component: React.ComponentType, permission: string | string[]) => (
  <PermissionRoute permission={permission}>
    {privatePage(Component)}
  </PermissionRoute>
);

/**
 * Staff Management: admins always; other roles need STAFF_MANAGEMENT_VIEW;
 * cashiers never, even if their role was given the permission.
 */
const staffManagementPage = () => (
  <PermissionRoute permission="STAFF_MANAGEMENT_VIEW" denyRoles={["cashier"]}>
    {privatePage(UsersMainSettings)}
  </PermissionRoute>
);

const guardedAdminPage = (Component: React.ComponentType, permission: string | string[]) => (
  <PermissionRoute permission={permission}>
    {adminPage(Component)}
  </PermissionRoute>
);

/**
 * /admin/customers is also the target of the shop's customer QR code. A scanned
 * link carries the shop and tenant, so it opens the public customer portal;
 * staff opening the page normally get the customer list.
 */
const AdminCustomersRoute = () => {
  const [search] = useSearchParams();
  const isQrLink = !!search.get("shop_id") && !!(search.get("tenant_id") || search.get("tenant_code"));
  if (isQrLink) {
    return <Suspense fallback={fullscreenSpin}><CustomerPortal /></Suspense>;
  }
  return guardedAdminPage(Customer, "CUSTOMERS_VIEW");
};

/** Redirect an old link to its new path, keeping :params and the query string. */
const RedirectWithParams: React.FC<{ to: string }> = ({ to }) => {
  const params = useParams();
  const { search } = useLocation();
  const path = to.replace(/:(w+)/g, (_, k: string) => encodeURIComponent(params[k] ?? ""));
  return <Navigate to={`${path}${search}`} replace />;
};

// ─── Wages Module ─────────────────────────────────────────────────────────────
const WagesList = lazyWithReload(() => import("src/AdminDashboard/Wages/WageList"));

// ─── Core App ─────────────────────────────────────────────────────────────────
const Layout = lazyWithReload(() => import("@components/layout/Layout"));
const RestaurantPage = lazyWithReload(() => import("@modules/duka/pages/pos/Restuarant"));
const MainStore = lazyWithReload(() => import("@modules/duka/pages/inventory/MainStore"));
const Table = lazyWithReload(() => import("@modules/duka/pages/tables/TablePro"));
const Faqs = lazyWithReload(() => import("@pages/Faqs/Faqs"));
const Website = lazyWithReload(() => import("@pages/Website/website"));

// ─── Settings ─────────────────────────────────────────────────────────────────
const PaymentMainSettings = lazyWithReload(() => import("@pages/Settings/paymentMethodLevel/payment_main_settings"));
const UsersMainSettings = lazyWithReload(() => import("@pages/Settings/usersLevel/User_main_settings"));
const InventoryMainSettings = lazyWithReload(() => import("@pages/Settings/invetoryLevel/Inventory_main_settings"));
const SupplierMainSettings = lazyWithReload(() => import("@pages/Settings/supplierLevel/supplier_main_settings"));
const TableMainSettings = lazyWithReload(() => import("@pages/Settings/TableLevel/Table_main_settings"));
const SystemSetup = lazyWithReload(() => import("@pages/Settings/systemSetup/SystemSetup"));
const CategoryMainSettings = lazyWithReload(() => import("@pages/Settings/categoryLevel/Category_main_settings"));
const Profile = lazyWithReload(() => import("@pages/Profile/Profile"));
const AdminProfile = lazyWithReload(() => import("src/AdminDashboard/Profile/AdminProfile"));
const EmployeeShift = lazyWithReload(() => import("@modules/bandu/pages/shifts/Employee"));
const Notification = lazyWithReload(() => import("@pages/Notification/NotificationPage"));

// ─── E-Sign & Document Center (Modular Feature Slice) ─────────────────────────
const DocumentCenter = lazyWithReload(() => import("@modules/esign/pages/documents/DocumentCenter"));
const ESignPage = lazyWithReload(() => import("@modules/esign/pages/signatures/ESignPage"));
const PublicSignPage = lazyWithReload(() => import("@modules/esign/pages/signatures/PublicSignPage"));

// ─── Forms & Plans: client forms / plans (Duka) and employee forms / plans (Bandu) ──
const FormsHubPage = lazyWithReload(() => import("@pages/FormsPlans/FormsHubPage"));
const FormBuilderPage = lazyWithReload(() => import("@pages/FormsPlans/forms/FormBuilderPage"));
const InStoreFillPage = lazyWithReload(() => import("@pages/FormsPlans/forms/fill/InStoreFillPage"));
const PublicFormPage = lazyWithReload(() => import("@pages/FormsPlans/forms/fill/PublicFormPage"));
const AccountRestrictedPage = lazyWithReload(() => import("@pages/AccountRestricted/AccountRestrictedPage"));
const EmployeeFormsHubPage = () => <FormsHubPage audience="employee" />;
// Mteja: consent, privacy, waivers… for leads and people who aren't customers
const ContactFormsHubPage = () => <FormsHubPage audience="contact" />;
const CLIENT_FORMS_HUB_PERMISSIONS = ["CLIENT_FORMS_VIEW", "CLIENT_FORMS_VIEW_FILLED", "CLIENT_PLANS_VIEW", "CLIENT_FORMS_ANALYTICS"];
const EMPLOYEE_FORMS_HUB_PERMISSIONS = ["EMPLOYEE_FORMS_VIEW", "EMPLOYEE_PLANS_VIEW", "EMPLOYEE_FORMS_ANALYTICS"];
const CONTACT_FORMS_HUB_PERMISSIONS = ["MTEJA_FORMS_VIEW", "MTEJA_FORMS_VIEW_FILLED"];

// The POS screen. In hospital mode it also holds the Healthcare queue and
// pharmacy tabs, so clinical staff without cart access can open it too.
const TABLES_PERMISSIONS = [
  "CART_VIEW_ITEMS",
  "HEALTHCARE_VISITS_VIEW",
  "HEALTHCARE_PRESCRIPTIONS_VIEW",
  "HEALTHCARE_LAB_VIEW",
  "HEALTHCARE_CLAIMS_VIEW",
  "HEALTHCARE_INPATIENT_VIEW",
  "DISPATCH_AMBULANCE_VIEW",
  "DISPATCH_AMBULANCE_MANAGE",
];
// The POS dashboard: sales for those who may see them; in hospital mode the
// facility section for clinical staff too (the page hides sales from them)
const DUKA_DASHBOARD_PERMISSIONS = [
  "UNIFIED_DASHBOARD_VIEW",
  "ORDERS_VIEW_DASHBOARD",
  "HEALTHCARE_VISITS_VIEW",
  "HEALTHCARE_INPATIENT_VIEW",
  "HEALTHCARE_PRESCRIPTIONS_VIEW",
  "HEALTHCARE_LAB_VIEW",
];
// Old Healthcare links land on the matching tab of the hospital screen
const HealthcareRedirect = () => {
  const tab = new URLSearchParams(window.location.search).get("tab");
  const prefix = window.location.pathname.startsWith("/admin") ? "/admin" : "";
  if (tab === "batches") return <Navigate to={`${prefix}/inventory?tab=batches`} replace />;
  if (tab === "reports") return <Navigate to={`${prefix}/reports`} replace />;
  return <Navigate to={`${prefix}/tables${tab ? `?tab=${tab}` : ""}`} replace />;
};

// ─── Omnichannel Inbox (Mteja Module Slice) ───────────────────────────────────
const OmnichannelInboxPage = lazyWithReload(() => import("@modules/mteja/pages/omnichannel/OmnichannelInboxPage"));
const OAuthCallbackPage = lazyWithReload(() => import("@modules/mteja/pages/omnichannel/OAuthCallbackPage"));

// ─── Pesa / Financial Accounting (Modular Feature Slice) ──────────────────────
const ChartOfAccountsPage = lazyWithReload(() => import("@modules/pesa/pages/accounts/ChartOfAccountsPage"));
const JournalEntriesPage = lazyWithReload(() => import("@modules/pesa/pages/journals/JournalEntriesPage"));
const ProjectsPage = lazyWithReload(() => import("@modules/pesa/pages/projects/ProjectsPage"));
const SalesReceiptsPage = lazyWithReload(() => import("@modules/pesa/pages/invoices/SalesReceiptsPage"));
const NotesPage = lazyWithReload(() => import("@modules/pesa/pages/invoices/NotesPage"));
const BankStatementPage = lazyWithReload(() => import("@modules/pesa/pages/banking/BankStatementPage"));
const BankReconciliationPage = lazyWithReload(() => import("@modules/pesa/pages/banking/BankReconciliationPage"));
const UnifiedReportsPage = lazyWithReload(() => import("src/pages/Report/UnifiedReportsPage"));

// Dispatch: ambulances and deliveries (Duka Only)
const DispatchPage = lazyWithReload(() => import("src/pages/Dispatch/DispatchPage"));

// Petty Cash & Refunds (Duka Only)
const PettyCashListPage = lazyWithReload(() => import("@modules/duka/pages/orders/PettyCashListPage"));
const RefundsListPage = lazyWithReload(() => import("@modules/duka/pages/orders/RefundsListPage"));

// ─── Expenses / Bills / Income ────────────────────────────────────────────────
const ExpensesPage = lazyWithReload(() => import("@modules/pesa/pages/invoices/ExpensesPage"));
const BillsPage = lazyWithReload(() => import("@modules/pesa/pages/invoices/BillsPage"));
const IncomePage = lazyWithReload(() => import("@modules/pesa/pages/invoices/IncomePage"));

// ─── Currency ─────────────────────────────────────────────────────────────────
const CurrencyPage = lazyWithReload(() => import("src/pages/Currency/CurrencyPage"));

// ─── Asset Management (Pesa Slice) ───────────────────────────────────────────
const AssetRegisterPage = lazyWithReload(() => import("@modules/pesa/pages/assets/AssetRegisterPage"));
const AssetRequestsPage = lazyWithReload(() => import("@modules/pesa/pages/assets/AssetRequestsPage"));
const AssetMaintenancePage = lazyWithReload(() => import("@modules/pesa/pages/assets/AssetMaintenancePage"));
const AssetReportsPage = lazyWithReload(() => import("@modules/pesa/pages/assets/AssetReportsPage"));

// ─── CRM / Mteja Module ───────────────────────────────────────────────────────
// All CRM pages are lazy-loaded and only reachable when hasMteja === true.
// The MtejaRoute guard below enforces this at runtime.
const LeadsPage = lazyWithReload(() => import("@modules/mteja/pages/leads/Leads"));
const CampaignsPage = lazyWithReload(() => import("@modules/mteja/pages/campaigns/Campaigns"));
const SalesTargetsPage = lazyWithReload(() => import("@modules/mteja/pages/targets/SalesTargets"));
const SalesBudgetsPage = lazyWithReload(() => import("@modules/mteja/pages/targets/Salesbudgets"));
const QuotesPage = lazyWithReload(() => import("@modules/mteja/pages/quotes/QuotesPage"));
const ActivityCalendarPage = lazyWithReload(() => import("@modules/mteja/pages/calendar/ActivityCalendarPage"));
const MtejaDashboard = lazyWithReload(() => import("@modules/mteja/pages/dashboard/MtejaDashboard"));
const AccountingDashboardPage = lazyWithReload(() => import("@modules/pesa/pages/dashboard/AccountingDashboardPage"));

// ─── Dala Real Estate Module ───────────────────────────────────────────────────
// All Dala pages are lazy-loaded and gated via ModuleGate (moduleId="dala").
const DalaDashboard = lazyWithReload(() => import("src/modules/dala/pages/Dashboard"));
const UnifiedDalaDashboard = lazyWithReload(() => import("src/modules/dala/pages/UnifiedDalaDashboard"));
const PropertiesList = lazyWithReload(() => import("src/modules/dala/pages/properties/PropertiesList"));
const PropertyDetail = lazyWithReload(() => import("src/modules/dala/pages/properties/PropertyDetail"));
const PropertyTypesList = lazyWithReload(() => import("src/modules/dala/pages/property-types/PropertyTypesList"));
const UnitsList = lazyWithReload(() => import("src/modules/dala/pages/units/UnitsList"));
const UnitDetail = lazyWithReload(() => import("src/modules/dala/pages/units/UnitDetail"));
const SalesManagement = lazyWithReload(() => import("src/modules/dala/pages/sales/SalesManagement"));
const SaleDetail = lazyWithReload(() => import("src/modules/dala/pages/sales/SaleDetail"));
const CommissionManagement = lazyWithReload(() => import("src/modules/dala/pages/commissions/CommissionManagement"));
const LeaseManagement = lazyWithReload(() => import("src/modules/dala/pages/leases/LeaseManagement"));
const LeaseDetail = lazyWithReload(() => import("src/modules/dala/pages/leases/LeaseDetail"));
const RentCollection = lazyWithReload(() => import("src/modules/dala/pages/rent/RentCollection"));
const MaintenanceManagement = lazyWithReload(() => import("src/modules/dala/pages/maintenance/MaintenanceManagement"));
const DalaReports = lazyWithReload(() => import("src/modules/dala/pages/reports/Reports"));

// ─── Bandu HR Module (Modular Feature Slice) ──────────────────────────────────
const BanduHRDashboard = lazyWithReload(() => import("@modules/bandu/pages/dashboard/BanduHRDashboard"));
const EmployeeManagement = lazyWithReload(() => import("@modules/bandu/pages/employees/EmployeeManagement"));
const LeaveApplication = lazyWithReload(() => import("@modules/bandu/pages/leave/LeaveApplication"));
const LeavePolicies = lazyWithReload(() => import("@modules/bandu/pages/leave/LeavePolicies"));
const LeaveCalendar = lazyWithReload(() => import("@modules/bandu/pages/leave/LeaveCalendar"));
const PayrollManagement = lazyWithReload(() => import("@modules/bandu/pages/payroll/PayrollManagement"));
const AttendanceTracking = lazyWithReload(() => import("@modules/bandu/pages/attendance/AttendanceTracking"));
const PayslipView = lazyWithReload(() => import("@modules/bandu/pages/payslips/PayslipView"));
const LeaveApprovals = lazyWithReload(() => import("@modules/bandu/pages/leave/LeaveApprovals"));

// ─── Mteja guard (Dynamic SaaS License Gate) ─────────────────────────────────
const getMtejaEnabled = (): boolean => {
  try {
    const tenant = JSON.parse(localStorage.getItem("tenant") || "{}");
    return tenant?.modules?.crm === true || tenant?.modules?.mteja === true;
  } catch {
    return false;
  }
};

const MtejaRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  if (!getMtejaEnabled()) return <Navigate to="/customers" replace />;
  return <ModuleGate moduleId="mteja">{children}</ModuleGate>;
};

const AdminMtejaRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  if (!getMtejaEnabled()) return <Navigate to="/admin/customers" replace />;
  return <ModuleGate moduleId="mteja">{children}</ModuleGate>;
};

// ─── Dala guard (Dynamic SaaS License Gate) ──────────────────────────────────
const DalaRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return <ModuleGate moduleId="dala">{children}</ModuleGate>;
};

const AdminDalaRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return <ModuleGate moduleId="dala">{children}</ModuleGate>;
};

// ─── Bandu HR guard ─────────────────────────────────────────────────────────────
const getBanduHREnabled = (): boolean => {
  try {
    const tenant = JSON.parse(localStorage.getItem("tenant") || "{}");
    return tenant?.modules?.bandu_hr === true || tenant?.modules?.payroll === true; // Support both flags for backward compatibility
  } catch {
    return false;
  }
};

const BanduHRRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  if (!getBanduHREnabled()) return <Navigate to="/home-dashboard" replace />;
  return <ModuleGate moduleId="bandu">{children}</ModuleGate>;
};

const AdminBanduHRRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  if (!getBanduHREnabled()) return <Navigate to="/admin/dashboard" replace />;
  return <ModuleGate moduleId="bandu">{children}</ModuleGate>;
};


// ─── CRM page wrapper — private + Mteja guard ────────────────────────────────
const mtejaPage = (Component: React.ComponentType, permission: string | string[]) => (
  <MtejaRoute>
    <PermissionRoute permission={permission}>
      {privatePage(Component)}
    </PermissionRoute>
  </MtejaRoute>
);

const mtejaAdminPage = (Component: React.ComponentType, permission: string | string[]) => (
  <AdminMtejaRoute>
    <PermissionRoute permission={permission}>
      {adminPage(Component)}
    </PermissionRoute>
  </AdminMtejaRoute>
);

// ─── Dala page wrapper — private + Dala guard ───────────────────────────────────
const dalaPage = (Component: React.ComponentType, permission: string | string[]) => (
  <DalaRoute>
    <PermissionRoute permission={permission}>
      {privatePage(Component)}
    </PermissionRoute>
  </DalaRoute>
);

const dalaAdminPage = (Component: React.ComponentType, permission: string | string[]) => (
  <AdminDalaRoute>
    <PermissionRoute permission={permission}>
      {adminPage(Component)}
    </PermissionRoute>
  </AdminDalaRoute>
);

// ─── Bandu HR page wrapper — private + Bandu HR guard ───────────────────────────
const banduHRPage = (Component: React.ComponentType, permission: string | string[]) => (
  <BanduHRRoute>
    <PermissionRoute permission={permission}>
      {privatePage(Component)}
    </PermissionRoute>
  </BanduHRRoute>
);

const banduHRAdminPage = (Component: React.ComponentType, permission: string | string[]) => (
  <AdminBanduHRRoute>
    <PermissionRoute permission={permission}>
      {adminPage(Component)}
    </PermissionRoute>
  </AdminBanduHRRoute>
);

// ─── E-Sign guard (Dynamic SaaS License Gate) ─────────────────────────────────
const ESignRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return <ModuleGate moduleId="esign">{children}</ModuleGate>;
};

const AdminESignRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return <ModuleGate moduleId="esign">{children}</ModuleGate>;
};

const esignPage = (Component: React.ComponentType, permission: string | string[]) => (
  <ESignRoute>
    <PermissionRoute permission={permission}>
      {privatePage(Component)}
    </PermissionRoute>
  </ESignRoute>
);

const esignAdminPage = (Component: React.ComponentType, permission: string | string[]) => (
  <AdminESignRoute>
    <PermissionRoute permission={permission}>
      {adminPage(Component)}
    </PermissionRoute>
  </AdminESignRoute>
);

// ─── Duka guard (Dynamic SaaS License Gate) ──────────────────────────────────
const DukaRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return <ModuleGate moduleId="duka">{children}</ModuleGate>;
};

const AdminDukaRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return <ModuleGate moduleId="duka">{children}</ModuleGate>;
};

const dukaPage = (Component: React.ComponentType, permission: string | string[]) => (
  <DukaRoute>
    <PermissionRoute permission={permission}>
      {privatePage(Component)}
    </PermissionRoute>
  </DukaRoute>
);

const dukaAdminPage = (Component: React.ComponentType, permission: string | string[]) => (
  <AdminDukaRoute>
    <PermissionRoute permission={permission}>
      {adminPage(Component)}
    </PermissionRoute>
  </AdminDukaRoute>
);

// ─── Orders & Invoices guard ─────────────────────────────────────────────────
// /orders hosts both Duka's order tabs and Pesa's Invoices tab (MainOrders
// hides the tabs a tenant hasn't got), so a Pesa-only tenant must get through
// instead of hitting the Duka paywall.
const OrdersRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isLicensed: hasPesa } = useModuleLicense("pesa");
  if (hasPesa) return <>{children}</>;
  return <ModuleGate moduleId="duka">{children}</ModuleGate>;
};

const ordersPage = (Component: React.ComponentType, permission: string | string[]) => (
  <OrdersRoute>
    <PermissionRoute permission={permission}>
      {privatePage(Component)}
    </PermissionRoute>
  </OrdersRoute>
);

const ordersAdminPage = (Component: React.ComponentType, permission: string | string[]) => (
  <OrdersRoute>
    <PermissionRoute permission={permission}>
      {adminPage(Component)}
    </PermissionRoute>
  </OrdersRoute>
);


// ─── Accounting layout wrapper (Dynamic SaaS License Gate) ───────────────────
const AccountingLayout = () => (
  <ModuleGate moduleId="pesa">
    <Outlet />
  </ModuleGate>
);

// ─── CRM layout wrapper ───────────────────────────────────────────────────────
const CrmLayout = () => <Outlet />;

// ─── Smart routers ────────────────────────────────────────────────────────────
const SmartShopRouter = () => {
  const tenant = (() => { try { return JSON.parse(localStorage.getItem("tenant") || "{}"); } catch { return {}; } })();
  const hasPOS = !!(tenant?.pos_integration?.enabled ?? true);
  const hasAccounting = !!(tenant?.accounting_database?.enabled || tenant?.modules?.accounting || tenant?.modules?.pesa);
  const hasMteja = tenant?.modules?.crm === true || tenant?.modules?.mteja === true;
  const hasDala = tenant?.modules?.dala === true;

  if (hasDala && !hasPOS && !hasAccounting && !hasMteja) return <Navigate to="/dala" replace />;
  if (hasMteja && !hasPOS && !hasAccounting) return <Navigate to="/home-dashboard?tab=mteja" replace />;
  return <DukaRoute>{privatePage(Table)}</DukaRoute>;
};

const SmartDashboardRouter = () => {
  const user = (() => { try { return JSON.parse(localStorage.getItem("user") || "{}"); } catch { return {}; } })();
  const tenant = (() => { try { return JSON.parse(localStorage.getItem("tenant") || "{}"); } catch { return {}; } })();

  if (!user?.role) return <Navigate to="/login" replace />;

  const hasPOS = !!(tenant?.pos_integration?.enabled ?? true);
  const hasAccounting = !!(tenant?.accounting_database?.enabled || tenant?.modules?.accounting || tenant?.modules?.pesa);
  const hasMteja = tenant?.modules?.crm === true || tenant?.modules?.mteja === true;
  const hasDala = tenant?.modules?.dala === true;

  if (hasMteja && !hasPOS && !hasAccounting && !hasDala) return <Navigate to="/admin/dashboard?tab=mteja" replace />;
  if (hasAccounting && !hasPOS) return <Navigate to="/admin/dashboard?tab=accounting" replace />;
  return <Navigate to="/admin/dashboard" replace />;
};

// ─────────────────────────────────────────────────────────────────────────────
const sentryCreateBrowserRouter = Sentry.wrapCreateBrowserRouterV6(createBrowserRouter);
const routes = sentryCreateBrowserRouter(
  createRoutesFromElements(
    <>
      {/* Public — OAuth popup */}
      <Route
        path="/omnichannel/oauth/callback"
        errorElement={<NotFound />}
        element={<Suspense fallback={fullscreenSpin}><OAuthCallbackPage /></Suspense>}
      />

      {/* Public — Legal pages (unauthenticated) */}
      <Route
        path="/privacy-policy"
        errorElement={<NotFound />}
        element={<Suspense fallback={fullscreenSpin}><PrivacyPolicy /></Suspense>}
      />
      <Route
        path="/terms-and-conditions"
        errorElement={<NotFound />}
        element={<Suspense fallback={fullscreenSpin}><TermsAndConditions /></Suspense>}
      />

      {/* Public — desktop app download (unauthenticated) */}
      <Route
        path="/download"
        errorElement={<NotFound />}
        element={<Suspense fallback={fullscreenSpin}><DownloadPage /></Suspense>}
      />

      {/* Public — document signing via shareable link (unauthenticated) */}
      <Route
        path="/esign/sign/:token"
        errorElement={<NotFound />}
        element={<Suspense fallback={fullscreenSpin}><PublicSignPage /></Suspense>}
      />

      {/* Public — a suspended or terminated staff member lands here (see services/request.ts) */}
      <Route
        path="/account-restricted"
        errorElement={<NotFound />}
        element={<Suspense fallback={fullscreenSpin}><AccountRestrictedPage /></Suspense>}
      />

      {/* Public — a client or employee fills & signs a form from the link they were sent */}
      <Route
        path="/f/:token"
        errorElement={<NotFound />}
        element={<Suspense fallback={fullscreenSpin}><PublicFormPage /></Suspense>}
      />

      {/* Full-screen form on the shop's tablet (no sidebar for the person to wander into) */}
      <Route
        path="/forms/fill/:id"
        errorElement={<NotFound />}
        element={guardedPage(InStoreFillPage, "CLIENT_FORMS_SEND")}
      />
      <Route
        path="/hr/forms/fill/:id"
        errorElement={<NotFound />}
        element={banduHRPage(InStoreFillPage, "EMPLOYEE_FORMS_MANAGE")}
      />
      <Route
        path="/crm/forms/fill/:id"
        errorElement={<NotFound />}
        element={mtejaPage(InStoreFillPage, "MTEJA_FORMS_SEND")}
      />
      <Route path="/client-forms/fill/:id" element={<RedirectWithParams to="/forms/fill/:id" />} />

      {/* ══════════════════════════════════════════════════════════════════
          SHOP / POS ROUTES  (prefix: "/")
      ══════════════════════════════════════════════════════════════════ */}
      <Route path="/" element={<Layout />}>
        <Route index errorElement={<NotFound />} element={<SmartShopRouter />} />

        <Route path="login" errorElement={<NotFound />}
          element={<Suspense fallback={fullscreenSpin}><StaffLoginPage /></Suspense>} />

        <Route path="notifications" errorElement={<NotFound />}
          element={<Suspense fallback={fullscreenSpin}><Notification /></Suspense>} />

        <Route path="tables" errorElement={<NotFound />}
          element={dukaPage(Table, TABLES_PERMISSIONS)} />

        <Route path="main-category" errorElement={<NotFound />}
          element={dukaPage(MainCategory, "CATEGORIES_VIEW")} />

        <Route path="dashboard/:id" errorElement={<NotFound />}
          element={dukaPage(RestaurantPage, "ORDERS_VIEW_DASHBOARD")} />

        <Route path="dashboard" errorElement={<NotFound />}
          element={<Navigate to="/pos/dashboard" replace />} />

        <Route path="cart/cart/:cartId" errorElement={<NotFound />}
          element={dukaPage(RestaurantPage, "ORDERS_VIEW_DASHBOARD")} />

        <Route path="home-dashboard" errorElement={<NotFound />}
          element={guardedPage(UnifiedShopDashboardPage, "UNIFIED_DASHBOARD_VIEW")} />

        <Route path="esign" errorElement={<NotFound />}
          element={esignPage(ESignPage, "SIGNATURE_VIEW")} />

        <Route path="healthcare" errorElement={<NotFound />}
          element={<HealthcareRedirect />} />

        <Route path="forms" errorElement={<NotFound />}
          element={guardedPage(FormsHubPage, CLIENT_FORMS_HUB_PERMISSIONS)} />

        <Route path="forms/builder/:id" errorElement={<NotFound />}
          element={guardedPage(FormBuilderPage, "CLIENT_FORMS_VIEW")} />

        {/* Older links land on the matching Forms & Plans tab */}
        <Route path="spa" element={<RedirectWithParams to="/forms" />} />
        <Route path="client-forms" element={<Navigate to="/forms?tab=forms" replace />} />
        <Route path="treatment-plans" element={<Navigate to="/forms?tab=plans" replace />} />
        <Route path="client-forms/:id" element={<RedirectWithParams to="/forms/builder/:id" />} />

        <Route path="store" errorElement={<NotFound />}
          element={dukaPage(MainStore, "PRODUCTS_VIEW")} />

        <Route path="store/:id" errorElement={<NotFound />}
          element={dukaPage(MainStore, "PRODUCTS_VIEW")} />

        <Route path="payment/callback" errorElement={<NotFound />}
          element={<Suspense fallback={fullscreenSpin}><PaymentCallback /></Suspense>} />

        <Route path="payment-settings" errorElement={<NotFound />}
          element={guardedPage(PaymentMainSettings, "PAYMENT_METHODS_VIEW")} />

        <Route path="payment-methods" errorElement={<NotFound />}
          element={guardedPage(PaymentMainSettings, "PAYMENT_METHODS_VIEW")} />

        <Route path="system-setup" errorElement={<NotFound />}
          element={guardedPage(SystemSetup, "SYSTEM_SETUP_VIEW")} />

        <Route path="users-settings" errorElement={<NotFound />}
          element={guardedPage(UsersMainSettings, "USERS_VIEW")} />

        <Route path="staff-management" errorElement={<NotFound />}
          element={staffManagementPage()} />

        <Route path="supplier-settings" errorElement={<NotFound />}
          element={guardedPage(SupplierMainSettings, "SUPPLIERS_VIEW")} />

        <Route path="suppliers" errorElement={<NotFound />}
          element={guardedPage(SupplierMainSettings, "SUPPLIERS_VIEW")} />

        <Route path="table-settings" errorElement={<NotFound />}
          element={dukaPage(TableMainSettings, "TABLES_VIEW")} />

        <Route path="Category-settings" errorElement={<NotFound />}
          element={dukaPage(CategoryMainSettings, "CATEGORIES_VIEW")} />

        <Route path="category-settings" errorElement={<NotFound />}
          element={dukaPage(CategoryMainSettings, "CATEGORIES_VIEW")} />

        <Route path="reports" errorElement={<NotFound />}
          element={guardedPage(UnifiedReportsPage, ["REPORTS_ITEM_SALES", "REPORTS_VIEW", "ACCOUNTING_REPORT_PROFIT_LOSS", "HEALTHCARE_REPORTS_VIEW", "HEALTHCARE_ACCESS_LOG_VIEW"])} />

        <Route path="inventory-settings" errorElement={<NotFound />}
          element={dukaPage(InventoryMainSettings, "INVENTORY_VIEW")} />

        <Route path="inventory" errorElement={<NotFound />}
          element={dukaPage(InventoryMainSettings, "INVENTORY_VIEW")} />

        <Route path="profile/:id" errorElement={<NotFound />}
          element={privatePage(Profile)} />

        <Route path="orders" errorElement={<NotFound />}
          element={ordersPage(MainOrders, ["ORDERS_VIEW", "ACCOUNTING_INVOICE_VIEW"])} />

        <Route path="order-tracking" errorElement={<NotFound />}
          element={dukaPage(OrderTrackingPage, "ORDERS_VIEW")} />

        <Route path="customers" errorElement={<NotFound />}
          element={guardedPage(Customer, "CUSTOMERS_VIEW")} />

        <Route path="fss-faqs" errorElement={<NotFound />}
          element={guardedPage(Faqs, "FAQ_VIEW")} />

        <Route path="website-builder" errorElement={<NotFound />}
          element={guardedPage(Website, "GALLERY_VIEW")} />

        <Route path="employee-shift" errorElement={<NotFound />}
          element={guardedPage(EmployeeShift, "SHIFTS_VIEW")} />

        <Route path="documents" errorElement={<NotFound />}
          element={esignPage(DocumentCenter, "DOCUMENTS_VIEW")} />

        <Route path="help-center" errorElement={<NotFound />}
          element={<Suspense fallback={fullscreenSpin}><HelpCenter /></Suspense>} />

        <Route path="dispatch" errorElement={<NotFound />}
          element={dukaPage(DispatchPage, DISPATCH_BOARD_PERMISSIONS)} />

        {/* Petty Cash & Refunds (Duka Only) */}
        <Route path="petty-cash" errorElement={<NotFound />}
          element={dukaPage(PettyCashListPage, "ORDERS_VIEW_DASHBOARD")} />
        <Route path="refunds" errorElement={<NotFound />}
          element={dukaPage(RefundsListPage, "ORDERS_VIEW_DASHBOARD")} />

        <Route path="omnichannel" errorElement={<NotFound />}
          element={guardedPage(OmnichannelInboxPage, "OMNICHANNEL_VIEW")} />

        <Route path="mteja" errorElement={<NotFound />}
          element={<Navigate to="/home-dashboard" replace />} />

        <Route path="currencies" errorElement={<NotFound />}
          element={guardedPage(CurrencyPage, "ACCOUNTING_COA_VIEW")} />

        {/* ── Accounting — shop level (/accounting/...) ──────────────────── */}
        <Route path="accounting" element={<AccountingLayout />}>
          <Route index errorElement={<NotFound />}
            element={guardedPage(AccountingDashboardPage, ["ACCOUNTING_DASHBOARD_VIEW", "ACCOUNTING_COA_VIEW"])} />
          <Route path="dashboard" errorElement={<NotFound />}
            element={guardedPage(AccountingDashboardPage, ["ACCOUNTING_DASHBOARD_VIEW", "ACCOUNTING_COA_VIEW"])} />
          <Route path="accounts" errorElement={<NotFound />}
            element={guardedPage(ChartOfAccountsPage, "ACCOUNTING_COA_VIEW")} />
          <Route path="journals" errorElement={<NotFound />}
            element={guardedPage(JournalEntriesPage, "ACCOUNTING_JOURNAL_VIEW")} />
          <Route path="projects" errorElement={<NotFound />}
            element={guardedPage(ProjectsPage, PROJECT_PERMISSIONS)} />
          {/* Leads (Mteja) shown inside Pesa, so quotes can be made out to them */}
          <Route path="leads" errorElement={<NotFound />}
            element={guardedPage(LeadsPage, ["CRM_LEADS_VIEW", "CUSTOMERS_VIEW"])} />
          <Route path="sales-receipts" errorElement={<NotFound />}
            element={guardedPage(SalesReceiptsPage, "ACCOUNTING_INCOME_VIEW_HISTORY")} />
          <Route path="notes" errorElement={<NotFound />}
            element={guardedPage(NotesPage, "ACCOUNTING_NOTES_VIEW")} />
          <Route path="bank-statements" errorElement={<NotFound />}
            element={guardedPage(BankStatementPage, "ACCOUNTING_BANK_STMT_VIEW")} />
          <Route path="reconciliation" errorElement={<NotFound />}
            element={guardedPage(BankReconciliationPage, "ACCOUNTING_RECON_VIEW")} />
          <Route path="expenses" errorElement={<NotFound />}
            element={guardedPage(ExpensesPage, "ACCOUNTING_INCOME_POST_EXPENSE")} />
          <Route path="bills" errorElement={<NotFound />}
            element={guardedPage(BillsPage, "ACCOUNTING_INVOICE_VIEW")} />
          <Route path="income" errorElement={<NotFound />}
            element={guardedPage(IncomePage, "ACCOUNTING_INCOME_VIEW_HISTORY")} />
          <Route path="currencies" errorElement={<NotFound />}
            element={guardedPage(CurrencyPage, "ACCOUNTING_COA_VIEW")} />
          <Route path="assets" errorElement={<NotFound />}
            element={guardedPage(AssetRegisterPage, "ACCOUNTING_ASSETS_VIEW")} />
          <Route path="asset-requests" errorElement={<NotFound />}
            element={guardedPage(AssetRequestsPage, "ACCOUNTING_ASSET_REQUESTS_VIEW")} />
          <Route path="asset-maintenance" errorElement={<NotFound />}
            element={guardedPage(AssetMaintenancePage, "ACCOUNTING_ASSET_MAINTENANCE_VIEW")} />
          <Route path="asset-reports" errorElement={<NotFound />}
            element={guardedPage(AssetReportsPage, "ACCOUNTING_ASSET_REPORTS_DEPRECIATION")} />

          </Route>

        {/* ── Module direct aliases ────────────────────────────────────── */}
        <Route path="pesa/dashboard" element={<Navigate to="/accounting/dashboard" replace />} />
        <Route path="pesa" element={<Navigate to="/accounting/dashboard" replace />} />
        <Route path="mteja/dashboard" element={<Navigate to="/crm/dashboard" replace />} />
        <Route path="mteja" element={<Navigate to="/crm/dashboard" replace />} />
        <Route path="bandu/dashboard" element={<Navigate to="/hr/dashboard" replace />} />
        <Route path="bandu" element={<Navigate to="/hr/dashboard" replace />} />
        <Route path="pos/dashboard" errorElement={<NotFound />}
          element={dukaPage(DukaDashboardPage, DUKA_DASHBOARD_PERMISSIONS)} />
        <Route path="pos" element={<Navigate to="/pos/dashboard" replace />} />
        <Route path="duka/dashboard" element={<Navigate to="/pos/dashboard" replace />} />
        <Route path="duka" element={<Navigate to="/pos/dashboard" replace />} />

        {/* ── CRM / Mteja — shop level (/crm/...) ───────────────────────────
            ALL routes here require hasMteja === true (MtejaRoute guard).
            Permission: CUSTOMERS_VIEW gates all CRM pages for now —
            add dedicated CRM permissions when roles are extended.
        ─────────────────────────────────────────────────────────────────── */}
        <Route path="crm" element={<CrmLayout />}>
          <Route index errorElement={<NotFound />}
            element={mtejaPage(MtejaDashboard, "CUSTOMERS_VIEW")} />
          <Route path="dashboard" errorElement={<NotFound />}
            element={mtejaPage(MtejaDashboard, "CUSTOMERS_VIEW")} />
          <Route path="leads" errorElement={<NotFound />}
            element={mtejaPage(LeadsPage, ["CRM_LEADS_VIEW", "CUSTOMERS_VIEW"])} />
          <Route path="campaigns" errorElement={<NotFound />}
            element={mtejaPage(CampaignsPage, ["CRM_CAMPAIGNS_VIEW", "CUSTOMERS_VIEW"])} />
          <Route path="sales-targets" errorElement={<NotFound />}
            element={mtejaPage(SalesTargetsPage, ["CRM_TARGETS_VIEW", "CUSTOMERS_VIEW"])} />
          <Route path="sales-budgets" errorElement={<NotFound />}
            element={mtejaPage(SalesBudgetsPage, ["CRM_BUDGETS_VIEW", "CUSTOMERS_VIEW"])} />
          <Route path="quotes" errorElement={<NotFound />}
            element={mtejaPage(QuotesPage, "CUSTOMERS_VIEW")} />
          <Route path="calendar" errorElement={<NotFound />}
            element={mtejaPage(ActivityCalendarPage, "CUSTOMERS_VIEW")} />
          {/* Stock — the inventory page under a Mteja path so the CRM
              workspace stays active (/inventory belongs to Duka). Shown in
              the nav only when the WhatsApp Marketplace is on. */}
          <Route path="stock" errorElement={<NotFound />}
            element={mtejaPage(InventoryMainSettings, "INVENTORY_VIEW")} />
          {/* Orders — same as /orders, kept under /crm for Mteja-only
              tenants selling through the WhatsApp Marketplace. */}
          <Route path="orders" errorElement={<NotFound />}
            element={mtejaPage(MainOrders, "ORDERS_VIEW")} />
          {/* Contact forms — consent, privacy, waivers… for leads and non-customers */}
          <Route path="forms" errorElement={<NotFound />}
            element={mtejaPage(ContactFormsHubPage, CONTACT_FORMS_HUB_PERMISSIONS)} />
          <Route path="forms/builder/:id" errorElement={<NotFound />}
            element={mtejaPage(FormBuilderPage, "MTEJA_FORMS_VIEW")} />
        </Route>

        {/* ── Dala Real Estate — shop level (/dala/...) ───────────────────────
            ALL routes here require hasDala === true (DalaRoute guard).
            Permission: DALA_PROPERTIES_VIEW gates all Dala pages for now —
            add dedicated Dala permissions when roles are extended.
        ─────────────────────────────────────────────────────────────────── */}
        <Route path="dala" element={<Outlet />}>
          <Route index errorElement={<NotFound />}
            element={dalaPage(DalaDashboard, "DALA_PROPERTIES_VIEW")} />
          <Route path="dashboard" errorElement={<NotFound />}
            element={dalaPage(DalaDashboard, "DALA_PROPERTIES_VIEW")} />
          <Route path="properties" errorElement={<NotFound />}
            element={dalaPage(PropertiesList, "DALA_PROPERTIES_VIEW")} />
          <Route path="properties/:id" errorElement={<NotFound />}
            element={dalaPage(PropertyDetail, "DALA_PROPERTIES_VIEW")} />
          <Route path="property-types" errorElement={<NotFound />}
            element={dalaPage(PropertyTypesList, "DALA_PROPERTY_TYPES_VIEW")} />
          <Route path="units" errorElement={<NotFound />}
            element={dalaPage(UnitsList, "DALA_PROPERTIES_VIEW")} />
          <Route path="units/:id" errorElement={<NotFound />}
            element={dalaPage(UnitDetail, "DALA_PROPERTIES_VIEW")} />
          <Route path="sales" errorElement={<NotFound />}
            element={dalaPage(SalesManagement, "DALA_SALES_VIEW")} />
          <Route path="sales/:id" errorElement={<NotFound />}
            element={dalaPage(SaleDetail, "DALA_SALES_VIEW")} />
          <Route path="commissions" errorElement={<NotFound />}
            element={dalaPage(CommissionManagement, "DALA_COMMISSIONS_VIEW")} />
          <Route path="leases" errorElement={<NotFound />}
            element={dalaPage(LeaseManagement, "DALA_LEASES_VIEW")} />
          <Route path="leases/:id" errorElement={<NotFound />}
            element={dalaPage(LeaseDetail, "DALA_LEASES_VIEW")} />
          <Route path="rent-collection" errorElement={<NotFound />}
            element={dalaPage(RentCollection, "DALA_RENT_COLLECTION_VIEW")} />
          <Route path="maintenance" errorElement={<NotFound />}
            element={dalaPage(MaintenanceManagement, "DALA_MAINTENANCE_VIEW")} />
          <Route path="reports" errorElement={<NotFound />}
            element={dalaPage(DalaReports, "DALA_REPORTS_VIEW")} />
        </Route>

        {/* ── Bandu HR — shop level (/hr/...) ─────────────────────────────────
            ALL routes here require hasBanduHR === true (BanduHRRoute guard).
            Leave Departments and Leave Approvals are ADMIN-ONLY and not included here.
        ─────────────────────────────────────────────────────────────────── */}
        <Route path="hr" element={<Outlet />}>
          <Route index errorElement={<NotFound />}
            element={banduHRPage(BanduHRDashboard, "BANDU_DASHBOARD_VIEW")} />
          <Route path="dashboard" errorElement={<NotFound />}
            element={banduHRPage(BanduHRDashboard, "BANDU_DASHBOARD_VIEW")} />
          <Route path="employees" errorElement={<NotFound />}
            element={banduHRPage(EmployeeManagement, "BANDU_EMPLOYEES_VIEW")} />
          <Route path="forms" errorElement={<NotFound />}
            element={banduHRPage(EmployeeFormsHubPage, EMPLOYEE_FORMS_HUB_PERMISSIONS)} />
          <Route path="forms/builder/:id" errorElement={<NotFound />}
            element={banduHRPage(FormBuilderPage, "EMPLOYEE_FORMS_VIEW")} />
          <Route path="leave" errorElement={<NotFound />}
            element={banduHRPage(LeaveApplication, "BANDU_LEAVE_VIEW")} />
          <Route path="leave-policies" errorElement={<NotFound />}
            element={banduHRPage(LeavePolicies, "BANDU_LEAVE_POLICIES_VIEW")} />
          <Route path="leave-calendar" errorElement={<NotFound />}
            element={banduHRPage(LeaveCalendar, "BANDU_LEAVE_VIEW")} />
          <Route path="leave-approvals" errorElement={<NotFound />}
            element={banduHRPage(LeaveApprovals, "BANDU_LEAVE_APPROVALS_VIEW")} />
          <Route path="payroll" errorElement={<NotFound />}
            element={banduHRPage(PayrollManagement, "BANDU_PAYROLL_VIEW")} />
          <Route path="attendance" errorElement={<NotFound />}
            element={banduHRPage(AttendanceTracking, "BANDU_ATTENDANCE_VIEW")} />
          <Route path="payslips" errorElement={<NotFound />}
            element={banduHRPage(PayslipView, "BANDU_PAYSLIPS_VIEW")} />
        </Route>

        <Route path="*" element={<NotFound />} />
      </Route>

      {/* ══════════════════════════════════════════════════════════════════
          ADMIN ROUTES  (prefix: "/admin")
      ══════════════════════════════════════════════════════════════════ */}
      <Route path="/admin" element={<Layout />}>
        <Route index element={<SmartDashboardRouter />} />

        <Route path="notifications" errorElement={<NotFound />}
          element={<Suspense fallback={fullscreenSpin}><Notification /></Suspense>} />

        <Route path="tables" errorElement={<NotFound />}
          element={dukaAdminPage(Table, TABLES_PERMISSIONS)} />

        <Route path="dispatch" errorElement={<NotFound />}
          element={dukaAdminPage(DispatchPage, DISPATCH_BOARD_PERMISSIONS)} />

        <Route path="home-dashboard" errorElement={<NotFound />}
          element={guardedAdminPage(DashboardAdminPage, "UNIFIED_DASHBOARD_VIEW")} />

        <Route path="orders" errorElement={<NotFound />}
          element={ordersAdminPage(MainOrders, ["ORDERS_VIEW", "ACCOUNTING_INVOICE_VIEW"])} />

        <Route path="order-tracking" errorElement={<NotFound />}
          element={dukaAdminPage(OrderTrackingPage, "ORDERS_VIEW")} />

        <Route path="store" errorElement={<NotFound />}
          element={dukaAdminPage(MainStore, "PRODUCTS_VIEW")} />

        <Route path="store/:id" errorElement={<NotFound />}
          element={dukaAdminPage(MainStore, "PRODUCTS_VIEW")} />

        <Route path="inventory" errorElement={<NotFound />}
          element={dukaAdminPage(InventoryMainSettings, "INVENTORY_VIEW")} />

        <Route path="inventory-settings" errorElement={<NotFound />}
          element={dukaAdminPage(InventoryMainSettings, "INVENTORY_VIEW")} />

        <Route path="customers" errorElement={<NotFound />}
          element={<AdminCustomersRoute />} />

        <Route path="suppliers" errorElement={<NotFound />}
          element={guardedAdminPage(SupplierMainSettings, "SUPPLIERS_VIEW")} />

        <Route path="payment-methods" errorElement={<NotFound />}
          element={guardedAdminPage(PaymentMainSettings, "PAYMENT_METHODS_VIEW")} />

        <Route path="payment-settings" errorElement={<NotFound />}
          element={guardedAdminPage(PaymentMainSettings, "PAYMENT_METHODS_VIEW")} />

        <Route path="system-setup" errorElement={<NotFound />}
          element={guardedAdminPage(SystemSetup, "SYSTEM_SETUP_VIEW")} />

        <Route path="reports" errorElement={<NotFound />}
          element={
            <PermissionRoute permission={["REPORTS_ITEM_SALES", "REPORTS_VIEW", "ACCOUNTING_REPORT_PROFIT_LOSS", "HEALTHCARE_REPORTS_VIEW", "HEALTHCARE_ACCESS_LOG_VIEW"]}>
              <Suspense fallback={fullscreenSpin}>
                <AdminRoute><UnifiedReportsPage /></AdminRoute>
              </Suspense>
            </PermissionRoute>
          }
        />

        <Route path="health-score" errorElement={<NotFound />}
          element={adminPage(BusinessHealthScorePage)} />

        <Route path="business-health" errorElement={<NotFound />}
          element={adminPage(BusinessHealthScorePage)} />

        <Route path="wages" errorElement={<NotFound />}
          element={adminPage(WagesList)} />

        <Route path="shop-management" errorElement={<NotFound />}
          element={guardedAdminPage(ShopManagement, "SHOPS_VIEW")} />

        <Route path="staff-management" errorElement={<NotFound />}
          element={staffManagementPage()} />

        <Route path="users-settings" errorElement={<NotFound />}
          element={guardedAdminPage(UsersMainSettings, "USERS_VIEW")} />

        <Route path="customer-list" errorElement={<NotFound />}
          element={
            <PermissionRoute permission="CUSTOMERS_VIEW">
              <Suspense fallback={fullscreenSpin}>
                <AdminRoute><AdminCustomersList /></AdminRoute>
              </Suspense>
            </PermissionRoute>
          }
        />

        <Route path="employee-shift" errorElement={<NotFound />}
          element={guardedAdminPage(EmployeeShift, "SHIFTS_VIEW")} />

        <Route path="staff-clock-in" errorElement={<NotFound />}
          element={<Suspense fallback={fullscreenSpin}><StaffClockTracker /></Suspense>} />

        <Route path="billing" errorElement={<NotFound />}
          element={adminPage(PaymentSubscriptionPage)} />

        <Route path="profile/:id" errorElement={<NotFound />}
          element={
            <Suspense fallback={fullscreenSpin}>
              <AdminRoute><AdminProfile /></AdminRoute>
            </Suspense>
          }
        />

        <Route path="help-center" errorElement={<NotFound />}
          element={<Suspense fallback={fullscreenSpin}><AdminRoute><HelpCenter /></AdminRoute></Suspense>} />

        <Route path="audit-trail" errorElement={<NotFound />}
          element={<Suspense fallback={fullscreenSpin}><AdminRoute><AuditTrailPage /></AdminRoute></Suspense>} />

        <Route path="esign" errorElement={<NotFound />}
          element={esignAdminPage(ESignPage, "SIGNATURE_VIEW")} />

        <Route path="healthcare" errorElement={<NotFound />}
          element={<HealthcareRedirect />} />

        <Route path="forms" errorElement={<NotFound />}
          element={guardedAdminPage(FormsHubPage, CLIENT_FORMS_HUB_PERMISSIONS)} />

        <Route path="forms/builder/:id" errorElement={<NotFound />}
          element={guardedAdminPage(FormBuilderPage, "CLIENT_FORMS_VIEW")} />

        <Route path="spa" element={<RedirectWithParams to="/admin/forms" />} />
        <Route path="client-forms" element={<Navigate to="/admin/forms?tab=forms" replace />} />
        <Route path="treatment-plans" element={<Navigate to="/admin/forms?tab=plans" replace />} />
        <Route path="client-forms/:id" element={<RedirectWithParams to="/admin/forms/builder/:id" />} />

        <Route path="discover" errorElement={<NotFound />}
          element={<Suspense fallback={fullscreenSpin}><AdminRoute><DiscoverPage /></AdminRoute></Suspense>} />

        <Route path="settings" errorElement={<NotFound />}
          element={<Suspense fallback={fullscreenSpin}><AdminRoute><TenantSettings /></AdminRoute></Suspense>} />

        <Route path="Category-settings" errorElement={<NotFound />}
          element={dukaAdminPage(CategoryMainSettings, "CATEGORIES_VIEW")} />

        <Route path="category-settings" errorElement={<NotFound />}
          element={dukaAdminPage(CategoryMainSettings, "CATEGORIES_VIEW")} />

        <Route path="table-settings" errorElement={<NotFound />}
          element={dukaAdminPage(TableMainSettings, "TABLES_VIEW")} />

        <Route path="fss-faqs" errorElement={<NotFound />}
          element={guardedAdminPage(Faqs, "FAQ_VIEW")} />

        <Route path="website-builder" errorElement={<NotFound />}
          element={guardedAdminPage(Website, "GALLERY_VIEW")} />

        <Route path="documents" errorElement={<NotFound />}
          element={esignAdminPage(DocumentCenter, "DOCUMENTS_VIEW")} />

        <Route path="omnichannel" errorElement={<NotFound />}
          element={guardedAdminPage(OmnichannelInboxPage, "OMNICHANNEL_VIEW")} />

        <Route path="dashboard" errorElement={<NotFound />}
          element={
            <Suspense fallback={fullscreenSpin}>
              <AdminRoute>
                <UnifiedDashboardPage />
              </AdminRoute>
            </Suspense>
          } />

        {/* ── Module direct aliases ────────────────────────────────────── */}
        <Route path="pesa/dashboard" element={<Navigate to="/admin/accounting/dashboard" replace />} />
        <Route path="pesa" element={<Navigate to="/admin/accounting/dashboard" replace />} />
        <Route path="mteja/dashboard" element={<Navigate to="/admin/crm/dashboard" replace />} />
        <Route path="mteja" element={<Navigate to="/admin/crm/dashboard" replace />} />
        <Route path="bandu/dashboard" element={<Navigate to="/admin/hr/dashboard" replace />} />
        <Route path="bandu" element={<Navigate to="/admin/hr/dashboard" replace />} />
        <Route path="pos/dashboard" errorElement={<NotFound />}
          element={dukaAdminPage(AdminDukaDashboardPage, ["UNIFIED_DASHBOARD_VIEW", "ORDERS_VIEW_DASHBOARD"])} />
        <Route path="pos" element={<Navigate to="/admin/pos/dashboard" replace />} />
        <Route path="duka/dashboard" element={<Navigate to="/admin/pos/dashboard" replace />} />
        <Route path="duka" element={<Navigate to="/admin/pos/dashboard" replace />} />

        {/* ── Accounting — admin level (/admin/accounting/...) ───────────── */}
        <Route path="accounting" element={<AccountingLayout />}>
          <Route index errorElement={<NotFound />}
            element={guardedAdminPage(AccountingDashboardPage, ["ACCOUNTING_DASHBOARD_VIEW", "ACCOUNTING_COA_VIEW"])} />
          <Route path="dashboard" errorElement={<NotFound />}
            element={guardedAdminPage(AccountingDashboardPage, ["ACCOUNTING_DASHBOARD_VIEW", "ACCOUNTING_COA_VIEW"])} />
          <Route path="accounts" errorElement={<NotFound />}
            element={guardedAdminPage(ChartOfAccountsPage, "ACCOUNTING_COA_VIEW")} />
          <Route path="journals" errorElement={<NotFound />}
            element={guardedAdminPage(JournalEntriesPage, "ACCOUNTING_JOURNAL_VIEW")} />
          <Route path="projects" errorElement={<NotFound />}
            element={guardedAdminPage(ProjectsPage, PROJECT_PERMISSIONS)} />
          <Route path="leads" errorElement={<NotFound />}
            element={guardedAdminPage(LeadsPage, ["CRM_LEADS_VIEW", "CUSTOMERS_VIEW"])} />
          <Route path="sales-receipts" errorElement={<NotFound />}
            element={guardedAdminPage(SalesReceiptsPage, "ACCOUNTING_INCOME_VIEW_HISTORY")} />
          <Route path="notes" errorElement={<NotFound />}
            element={guardedAdminPage(NotesPage, "ACCOUNTING_NOTES_VIEW")} />
          <Route path="bank-statements" errorElement={<NotFound />}
            element={guardedAdminPage(BankStatementPage, "ACCOUNTING_BANK_STMT_VIEW")} />
          <Route path="reconciliation" errorElement={<NotFound />}
            element={guardedAdminPage(BankReconciliationPage, "ACCOUNTING_RECON_VIEW")} />
          <Route path="expenses" errorElement={<NotFound />}
            element={guardedAdminPage(ExpensesPage, "ACCOUNTING_INCOME_POST_EXPENSE")} />
          <Route path="bills" errorElement={<NotFound />}
            element={guardedAdminPage(BillsPage, "ACCOUNTING_INVOICE_VIEW")} />
          <Route path="income" errorElement={<NotFound />}
            element={guardedAdminPage(IncomePage, "ACCOUNTING_INCOME_VIEW_HISTORY")} />
          <Route path="currencies" errorElement={<NotFound />}
            element={guardedAdminPage(CurrencyPage, "ACCOUNTING_COA_VIEW")} />
        </Route>

        {/* ── CRM / Mteja — admin level (/admin/crm/...) ────────────────────
            Mirrors the shop-level CRM routes above.
            All gated behind AdminMtejaRoute so non-CRM tenants can't access.
        ─────────────────────────────────────────────────────────────────── */}
        <Route path="crm" element={<CrmLayout />}>
          <Route index errorElement={<NotFound />}
            element={mtejaAdminPage(MtejaDashboard, "CUSTOMERS_VIEW")} />
          <Route path="dashboard" errorElement={<NotFound />}
            element={mtejaAdminPage(MtejaDashboard, "CUSTOMERS_VIEW")} />
          <Route path="leads" errorElement={<NotFound />}
            element={mtejaAdminPage(LeadsPage, ["CRM_LEADS_VIEW", "CUSTOMERS_VIEW"])} />
          <Route path="campaigns" errorElement={<NotFound />}
            element={mtejaAdminPage(CampaignsPage, ["CRM_CAMPAIGNS_VIEW", "CUSTOMERS_VIEW"])} />
          <Route path="sales-targets" errorElement={<NotFound />}
            element={mtejaAdminPage(SalesTargetsPage, ["CRM_TARGETS_VIEW", "CUSTOMERS_VIEW"])} />
          <Route path="sales-budgets" errorElement={<NotFound />}
            element={mtejaAdminPage(SalesBudgetsPage, ["CRM_BUDGETS_VIEW", "CUSTOMERS_VIEW"])} />
          <Route path="quotes" errorElement={<NotFound />}
            element={mtejaAdminPage(QuotesPage, "CUSTOMERS_VIEW")} />
          <Route path="calendar" errorElement={<NotFound />}
            element={mtejaAdminPage(ActivityCalendarPage, "CUSTOMERS_VIEW")} />
          <Route path="stock" errorElement={<NotFound />}
            element={mtejaAdminPage(InventoryMainSettings, "INVENTORY_VIEW")} />
          <Route path="orders" errorElement={<NotFound />}
            element={mtejaAdminPage(MainOrders, "ORDERS_VIEW")} />
          <Route path="forms" errorElement={<NotFound />}
            element={mtejaAdminPage(ContactFormsHubPage, CONTACT_FORMS_HUB_PERMISSIONS)} />
          <Route path="forms/builder/:id" errorElement={<NotFound />}
            element={mtejaAdminPage(FormBuilderPage, "MTEJA_FORMS_VIEW")} />
        </Route>

        {/* ── Dala Real Estate — admin level (/admin/dala/...) ───────────────
            Mirrors the shop-level Dala routes above.
            All gated behind AdminDalaRoute so non-Dala tenants can't access.
        ─────────────────────────────────────────────────────────────────── */}
        <Route path="dala" element={<Outlet />}>
          <Route index errorElement={<NotFound />}
            element={dalaAdminPage(UnifiedDalaDashboard, "DALA_PROPERTIES_VIEW")} />
          <Route path="dashboard" errorElement={<NotFound />}
            element={dalaAdminPage(UnifiedDalaDashboard, "DALA_PROPERTIES_VIEW")} />
          <Route path="properties" errorElement={<NotFound />}
            element={dalaAdminPage(PropertiesList, "DALA_PROPERTIES_VIEW")} />
          <Route path="properties/:id" errorElement={<NotFound />}
            element={dalaAdminPage(PropertyDetail, "DALA_PROPERTIES_VIEW")} />
          <Route path="property-types" errorElement={<NotFound />}
            element={dalaAdminPage(PropertyTypesList, "DALA_PROPERTY_TYPES_VIEW")} />
          <Route path="units" errorElement={<NotFound />}
            element={dalaAdminPage(UnitsList, "DALA_PROPERTIES_VIEW")} />
          <Route path="units/:id" errorElement={<NotFound />}
            element={dalaAdminPage(UnitDetail, "DALA_PROPERTIES_VIEW")} />
          <Route path="sales" errorElement={<NotFound />}
            element={dalaAdminPage(SalesManagement, "DALA_SALES_VIEW")} />
          <Route path="sales/:id" errorElement={<NotFound />}
            element={dalaAdminPage(SaleDetail, "DALA_SALES_VIEW")} />
          <Route path="commissions" errorElement={<NotFound />}
            element={dalaAdminPage(CommissionManagement, "DALA_COMMISSIONS_VIEW")} />
          <Route path="leases" errorElement={<NotFound />}
            element={dalaAdminPage(LeaseManagement, "DALA_LEASES_VIEW")} />
          <Route path="leases/:id" errorElement={<NotFound />}
            element={dalaAdminPage(LeaseDetail, "DALA_LEASES_VIEW")} />
          <Route path="rent-collection" errorElement={<NotFound />}
            element={dalaAdminPage(RentCollection, "DALA_RENT_COLLECTION_VIEW")} />
          <Route path="maintenance" errorElement={<NotFound />}
            element={dalaAdminPage(MaintenanceManagement, "DALA_MAINTENANCE_VIEW")} />
          <Route path="reports" errorElement={<NotFound />}
            element={dalaAdminPage(DalaReports, "DALA_REPORTS_VIEW")} />
        </Route>

        {/* ── Bandu HR — admin level (/admin/hr/...) ─────────────────────────
            ADMIN-ONLY routes: Dashboard and Leave Approvals.
            All gated behind AdminBanduHRRoute so non-Bandu HR tenants can't access.
        ─────────────────────────────────────────────────────────────────── */}
        <Route path="hr" element={<Outlet />}>
          <Route index errorElement={<NotFound />}
            element={banduHRAdminPage(BanduHRDashboard, "BANDU_DASHBOARD_VIEW")} />
          <Route path="dashboard" errorElement={<NotFound />}
            element={banduHRAdminPage(BanduHRDashboard, "BANDU_DASHBOARD_VIEW")} />
          <Route path="leave-approvals" errorElement={<NotFound />}
            element={banduHRAdminPage(LeaveApprovals, "BANDU_LEAVE_APPROVALS_VIEW")} />
        </Route>

        <Route path="*" element={<NotFound />} />
      </Route>
    </>
  )
);

const RootCenteredLoader = () => (
  <div
    style={{
      display: "flex",
      justifyContent: "center",
      alignItems: "center",
      width: "100vw",
      height: "100vh",
      position: "fixed",
      top: 0,
      left: 0,
      background: "#ffffff",
      zIndex: 99999,
    }}
  >
    <Spin size="large" />
  </div>
);

function Routers() {
  return (
    <Suspense fallback={<RootCenteredLoader />}>
      <RouterProvider router={routes} />
    </Suspense>
  );
}

export default Routers;