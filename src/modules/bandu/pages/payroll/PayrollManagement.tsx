import React, { useState, useEffect } from "react";
import {
  Card,
  Table,
  Button,
  Space,
  Typography,
  Tag,
  Select,
  DatePicker,
  Modal,
  Form,
  Input,
  message,
  Popconfirm,
  Drawer,
  Row,
  Col,
  Radio,
  Tabs,
  Switch,
  Divider,
  InputNumber,
  Tooltip,
  Alert,
  Empty,
  Steps,
  Progress,
  Dropdown,
  Grid,
  Segmented,
  AutoComplete,
  Checkbox,
} from "antd";
import {
  DollarOutlined,
  PlusOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  ClockCircleOutlined,
  EyeOutlined,
  FileTextOutlined,
  SendOutlined,
  DeleteOutlined,
  SaveOutlined,
  ReloadOutlined,
  CopyOutlined,
  EditOutlined,
  ThunderboltOutlined,
  PayCircleOutlined,
  RollbackOutlined,
  FileExcelOutlined,
  FilePdfOutlined,
  MoreOutlined,
  DownloadOutlined,
  ExpandOutlined,
  CompressOutlined,
  UserOutlined,
  RiseOutlined,
} from "@ant-design/icons";
import { exportPayrollToExcel, exportPayrollToPDF, exportPayrollsToExcel, exportPayrollsToPDF, exportNssfFiling, exportShifFiling, exportPayeFiling, exportHelbFiling, displayBasicPay } from "@utils/payrollExport";
import { useExportTemplate } from "@utils/exportTemplates";
import { exportTemplateMenuItem } from "@components/ExportTemplate/exportTemplateMenu";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { getUser } from "@services/tenants";
import { getPermissionChecker } from "@utils/getPermissionChecker";
import {
  fetchPayrolls,
  generatePayroll,
  deletePayroll,
  saveDeductionSettings,
  submitPayrollForApproval,
  approvePayrollRequest,
  rejectPayrollRequest,
  generateBatchPayslips,
  previewPayroll,
  duplicatePayroll,
  patchPayrollLine,
  payrollLineAction,
  processPayrollRequest,
  markPayrollPaid,
  markPayrollUnpaid,
  initializeDeductionSettings,
  fetchDeductionConfigs,
  getPayrollById,
  Payroll,
  GeneratePayrollParams,
  PayrollPreviewResult,
  fetchAllEmployees,
  updateEmployee,
} from "@services/bandu";
import { fetchAllDepartments } from "@services/crm/departments";
import dayjs from "dayjs";
import UpdateSalaryModal, { type SalaryEmployee } from "@modules/bandu/pages/employees/components/UpdateSalaryModal";
import { usePrimaryColor } from "@context/PrimaryColorContext";
import { fetchSystemSetupDetailsById } from "@services/systemsetup";
import { resolveBenefitTypes, computeBenefitAmount } from "@utils/benefitTypes";
import type { BenefitTypeDefault } from "@utils/benefitTypes";

const { Text, Title, Paragraph } = Typography;

// ── Dashboard-style card ──────────────────────────────────────────────────────
const cardStyle: React.CSSProperties = {
  background: "#ffffff",
  border: "1px solid #e2e8f0",
  borderRadius: 12,
  boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
};

const StatCard: React.FC<{
  title: string;
  value: string | number;
  icon: React.ReactNode;
  color: string;
}> = ({ title, value, icon, color }) => (
  <div style={{ ...cardStyle, padding: "14px 16px", display: "flex", alignItems: "center", gap: 12 }}>
    <div
      style={{
        width: 40,
        height: 40,
        borderRadius: 10,
        background: `${color}15`,
        color,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: 18,
        flexShrink: 0,
      }}
    >
      {icon}
    </div>
    <div style={{ minWidth: 0 }}>
      <Text style={{ fontSize: 11, color: "#64748b", display: "block" }}>{title}</Text>
      <Text strong style={{ fontSize: 18, color, lineHeight: 1.2 }}>
        {value}
      </Text>
    </div>
  </div>
);

// ── Status Colors ─────────────────────────────────────────────────────────────
const STATUS_CONFIG: Record<string, { color: string; label: string }> = {
  draft: { color: "default", label: "Draft" },
  pending_approval: { color: "orange", label: "Pending Approval" },
  approved: { color: "green", label: "Approved" },
  processed: { color: "blue", label: "Processed" },
  paid: { color: "success", label: "Paid" },
  void: { color: "red", label: "Void" },
};

// ── Pay item filter ───────────────────────────────────────────────────────────
// Every allowance, benefit and deduction on a payroll line, keyed so the
// header filter can match lines that carry a given item (HELB, House
// Allowance, PAYE…). Named items come from the line's allowance_items /
// benefit_items (falling back to the employee record, like the table
// columns); totals not covered by named items show as "Other …".
type PayItemGroup = "Allowances" | "Benefits" | "Other pay" | "Deductions";
interface PayItem { key: string; label: string; group: PayItemGroup; amount: number }

const PAY_ITEM_GROUPS: PayItemGroup[] = ["Allowances", "Benefits", "Other pay", "Deductions"];
const STATUTORY_DEDUCTION_ITEMS: [string, string][] = [
  ["paye", "PAYE (Tax)"],
  ["nhif", "S.H.I.F."],
  ["nssf", "N.S.S.F."],
  ["housing_levy", "Housing Levy"],
  ["pension", "Pension"],
  ["withholding_tax", "WHT"],
];

const payItemsOfLine = (line: any): PayItem[] => {
  const items: PayItem[] = [];
  const addNamed = (
    lineKey: "allowance_items" | "benefit_items",
    empKey: "allowances" | "benefits",
    group: PayItemGroup,
    prefix: string,
    otherLabel: string,
    total: any
  ) => {
    const list: any[] = Array.isArray(line?.[lineKey]) ? line[lineKey] : line?.employee_id?.[empKey] || [];
    let named = 0;
    for (const it of list) {
      const label = String(it?.name || it?.allowance_type || it?.benefit_type || "").trim();
      const amount = Number(it?.amount ?? it?.value) || 0;
      named += amount;
      if (label) items.push({ key: `${prefix}:${label.toLowerCase()}`, label, group, amount });
    }
    const other = Math.max(0, (Number(total) || 0) - named);
    if (other > 0) items.push({ key: `${prefix}:__other`, label: otherLabel, group, amount: other });
  };
  addNamed("allowance_items", "allowances", "Allowances", "allowance", "Other Allowances", line?.allowances);
  addNamed("benefit_items", "benefits", "Benefits", "benefit", "Other Benefits", line?.benefits);
  if (Number(line?.overtime_pay) > 0) {
    items.push({ key: "pay:overtime", label: "Overtime", group: "Other pay", amount: Number(line.overtime_pay) });
  }
  const d = line?.deductions || {};
  for (const [field, label] of STATUTORY_DEDUCTION_ITEMS) {
    items.push({ key: `deduction:${field}`, label, group: "Deductions", amount: Number(d[field]) || 0 });
  }
  for (const c of d.custom || []) {
    const label = String(c?.name || "").trim();
    if (label) items.push({ key: `custom:${label.toLowerCase()}`, label, group: "Deductions", amount: Number(c?.amount) || 0 });
  }
  return items;
};

// ── Payroll Management Component ───────────────────────────────────────────────

const PayrollManagement: React.FC = () => {
  const primaryColor = usePrimaryColor();
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;
  const user = getUser();
  const checkPerms = getPermissionChecker();
  const can = (k: string) => user?.role === "admin" || user?.isAdmin === true || checkPerms(k);
  const isAdminUser = user?.role === "admin" || user?.isAdmin === true;
  const canGenerate = can("BANDU_PAYROLL_GENERATE");
  const canUpdatePayroll = can("BANDU_PAYROLL_UPDATE");
  const canApprovePayroll = can("BANDU_PAYROLL_APPROVE");
  const canProcessPayroll = can("BANDU_PAYROLL_PROCESS");
  const canDeletePayroll = can("BANDU_PAYROLL_DELETE");
  const canExportPayroll = can("BANDU_PAYROLL_EXPORT");
  const canGeneratePayslips = can("BANDU_PAYSLIPS_GENERATE");
  const queryClient = useQueryClient();
  const [isGenerateModalOpen, setIsGenerateModalOpen] = useState(false);
  const [isDetailDrawerOpen, setIsDetailDrawerOpen] = useState(false);
  const [selectedPayroll, setSelectedPayroll] = useState<Payroll | null>(null);
  const [payrollMode, setPayrollMode] = useState<"department" | "employee">("department");
  const [activeTab, setActiveTab] = useState("draft");
  const [filterYear, setFilterYear] = useState<number | undefined>(new Date().getFullYear());
  const [filterMonth, setFilterMonth] = useState<number | undefined>(new Date().getMonth() + 1);
  const [filterDept, setFilterDept] = useState<string | undefined>(undefined);
  // Pay item filter — show only employees with any of these allowances/benefits/deductions
  const [filterPayItems, setFilterPayItems] = useState<string[]>([]);
  // Payroll detail drawer — toggle between employee names and numbers
  const [showEmployeeNames, setShowEmployeeNames] = useState(true);
  // Rounds every money figure shown in the payroll table (and passed to
  // muster-roll exports) to whole shillings — display/export only.
  const [roundOff, setRoundOff] = useState(false);
  const [exportTemplate, setExportTemplate] = useExportTemplate();
  const [form] = Form.useForm();
  const [deductionForm] = Form.useForm();
  const [customDeductions, setCustomDeductions] = useState<
    Array<{ id: string; _id?: string; name: string; amount: number; is_percentage: boolean; end_date?: string | null }>
  >([]);
  // Custom configs removed in the UI — sent as deleted_custom_ids on save
  const [deletedCustomIds, setDeletedCustomIds] = useState<string[]>([]);

  // Generate modal 2-step state: 0 = configure, 1 = review computed preview
  const [generateStep, setGenerateStep] = useState<0 | 1>(0);
  const [previewData, setPreviewData] = useState<PayrollPreviewResult | null>(null);
  // Review-modal sizing — user can pull either side edge to widen it, pull
  // the bottom edge to expand height, or hit the fullscreen toggle
  const [previewWidth, setPreviewWidth] = useState<number | null>(null);
  const [previewHeight, setPreviewHeight] = useState<number | null>(null);
  const [previewFullScreen, setPreviewFullScreen] = useState(false);

  // Bulk row selection — toolbar actions appear when payrolls are picked.
  // Employees view selects payroll *lines*; approve/submit/delete act on just
  // the selected employees via payrollLineAction (the backend splits them
  // out when their payroll has other employees on it).
  const [selectedPayrollIds, setSelectedPayrollIds] = useState<string[]>([]);
  const [selectedLineKeys, setSelectedLineKeys] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);

  // Payroll list view — flat employee lines (default) or grouped by department
  const [payrollView, setPayrollView] = useState<"employees" | "branches">("employees");
  const [pendingGenerateParams, setPendingGenerateParams] = useState<GeneratePayrollParams | null>(null);

  // Duplicate payroll modal state
  const [isDuplicateModalOpen, setIsDuplicateModalOpen] = useState(false);
  const [duplicateTarget, setDuplicateTarget] = useState<Payroll | null>(null);
  const [duplicateForm] = Form.useForm();

  // Line edit modal state (draft payrolls only)
  const [isLineModalOpen, setIsLineModalOpen] = useState(false);
  const [editingLine, setEditingLine] = useState<any>(null);
  const [lineForm] = Form.useForm();
  const [lineCustomDeductions, setLineCustomDeductions] = useState<
    Array<{ key: number; name: string; amount: number }>
  >([]);
  // Selected allowance / benefit items — named rows picked from the predefined
  // types (or the employee's own items); their amounts sum into the line totals
  const [lineAllowanceItems, setLineAllowanceItems] = useState<
    Array<{ key: number; name: string; amount: number; basis?: number }>
  >([]);
  // deductible: false → paid in full, kept out of PAYE/SHIF/Housing Levy (e.g. commission)
  const [lineBenefitItems, setLineBenefitItems] = useState<
    Array<{ key: number; name: string; amount: number; basis?: number; deductible?: boolean }>
  >([]);
  // Pension/insurance override — this run only, layered on the employee's
  // own record (mirrors the Pension & Insurance step on the employee form)
  const [lineHasInsurance, setLineHasInsurance] = useState(false);

  // Preview-line edit — per-employee overrides recomputed server-side
  const [isPreviewLineModalOpen, setIsPreviewLineModalOpen] = useState(false);
  const [editingPreviewLine, setEditingPreviewLine] = useState<any>(null);
  const [previewOverrides, setPreviewOverrides] = useState<Record<string, any>>({});
  // Employees exempted on the review step — their lines are dropped from the
  // preview and they are never sent to generate (this run only; nothing is
  // written to their employee record)
  const [exemptedEmployeeIds, setExemptedEmployeeIds] = useState<string[]>([]);
  // Review step → Update salary: changes the employee's record (and salary
  // progress), then the preview re-runs on the new pay
  const [salaryTarget, setSalaryTarget] = useState<SalaryEmployee | null>(null);
  // Saved payroll (draft / pending approval / approved) → Edit salary: changes
  // the employee's record and recalculates their line + payslip in that
  // payroll only
  const [lineSalaryTarget, setLineSalaryTarget] = useState<{
    employee: SalaryEmployee;
    payroll: any;
    lineId: string;
  } | null>(null);
  // Checkbox selection across the review tables — feeds the bulk "exempt" action
  const [selectedPreviewIds, setSelectedPreviewIds] = useState<string[]>([]);

  // Quick employee-record edit — lets a draft payroll's department/job title
  // be fixed without leaving the payroll screen (payroll figures stay on the
  // line edit modal above; this only touches the employee's own record)
  const [isEmployeeQuickEditOpen, setIsEmployeeQuickEditOpen] = useState(false);
  const [quickEditEmployee, setQuickEditEmployee] = useState<any>(null);
  const [employeeQuickEditForm] = Form.useForm();

  // Configured deduction types — custom entries (loans, advances…) persist here
  const { data: deductionConfigs } = useQuery({
    queryKey: ["deduction-configs"],
    queryFn: () => fetchDeductionConfigs(),
  });

  useEffect(() => {
    if (!deductionConfigs) return;
    // Reflect the saved HELB config in the settings form (the rest of the
    // statutory fields keep their hardcoded defaults — see autoFillStatutoryRates)
    const helbCfg = deductionConfigs.find((c: any) => c.deduction_type === "HELB");
    const whtCfg = deductionConfigs.find((c: any) => c.deduction_type === "WITHHOLDING_TAX");
    const payeCfg = deductionConfigs.find((c: any) => c.deduction_type === "PAYE");
    const shaCfg = deductionConfigs.find((c: any) => c.deduction_type === "SHA");
    deductionForm.setFieldsValue({
      // Saved SHA floor — 0/unset means the statutory KES 300
      sha_minimum_amount: shaCfg?.min_amount > 0 ? shaCfg.min_amount : 300,
      helb_enabled: helbCfg ? helbCfg.is_active !== false : true,
      helb_amount: helbCfg?.fixed_amount ?? 0,
      paye_secondary_rate: (payeCfg?.secondary_rate ?? 0.35) * 100,
      ...(whtCfg && {
        withholding_tax_enabled: whtCfg.is_active !== false,
        withholding_tax_rate: (whtCfg.rate ?? 0.05) * 100,
        withholding_tax_non_resident_rate: (whtCfg.non_resident_rate ?? 0.20) * 100,
        withholding_tax_exempt_below: whtCfg.exempt_below_amount ?? 24000,
      }),
    });
    setCustomDeductions(
      deductionConfigs
        .filter((c: any) => c.deduction_type === "CUSTOM")
        .map((c: any) => ({
          id: c._id,
          _id: c._id,
          name: c.name,
          amount: c.calculation_method === "percentage" ? (c.rate || 0) * 100 : (c.fixed_amount || 0),
          is_percentage: c.calculation_method === "percentage",
          end_date: c.end_date || null,
        }))
    );
  }, [deductionConfigs]);

  // System settings — payroll_settings.benefits_defaults holds the predefined
  // allowance/benefit types offered in the line editor
  const { data: systemSettingsData } = useQuery({
    queryKey: ["systemSetup"],
    queryFn: () => fetchSystemSetupDetailsById(),
  });
  const configuredBenefitTypes = React.useMemo(
    () => resolveBenefitTypes(systemSettingsData?.payroll_settings).filter((t) => t.enabled !== false),
    [systemSettingsData]
  );

  // Fetch payrolls
  const { data: payrollsData, isLoading } = useQuery({
    queryKey: ["payrolls", filterYear, filterMonth],
    queryFn: () => fetchPayrolls({ limit: 200, year: filterYear, month: filterMonth }),
  });

  const payrolls = React.useMemo(
    () => Array.isArray(payrollsData) ? payrollsData : payrollsData?.data || [],
    [payrollsData]
  );

  // Pipeline tabs are cumulative: an "approved" payroll keeps showing under
  // Approved when it moves to processed/paid; paid also shows under Processed.
  const TAB_STATUS_MAP: Record<string, string[]> = {
    draft: ["draft"],
    pending_approval: ["pending_approval"],
    approved: ["approved", "processed", "paid"],
    processed: ["processed", "paid"],
    paid: ["paid"],
  };

  // Department filter applies before the status tabs
  const deptOnlyPayrolls = React.useMemo(
    () => (filterDept ? payrolls.filter((p: Payroll) => p.department_id?._id === filterDept) : payrolls),
    [payrolls, filterDept]
  );

  // Pay item filter options — every item that is non-zero on at least one
  // line in the department/period selection, grouped by kind.
  const payItemOptions = React.useMemo(() => {
    const seen = new Map<string, PayItem>();
    for (const p of deptOnlyPayrolls as Payroll[]) {
      for (const line of p.lines || []) {
        for (const it of payItemsOfLine(line)) {
          if (it.amount > 0 && !seen.has(it.key)) seen.set(it.key, it);
        }
      }
    }
    return PAY_ITEM_GROUPS.map((group) => ({
      label: group,
      options: [...seen.values()]
        .filter((it) => it.group === group)
        .sort((a, b) => a.label.localeCompare(b.label))
        .map((it) => ({ value: it.key, label: it.label })),
    })).filter((g) => g.options.length > 0);
  }, [deptOnlyPayrolls]);

  const lineMatchesPayItems = React.useCallback(
    (line: any) => {
      if (!filterPayItems.length) return true;
      const wanted = new Set(filterPayItems);
      return payItemsOfLine(line).some((it) => it.amount > 0 && wanted.has(it.key));
    },
    [filterPayItems]
  );

  // Department + pay item filters apply before the status tabs; a payroll
  // stays listed when at least one of its employees matches.
  const deptFilteredPayrolls = React.useMemo(
    () =>
      filterPayItems.length
        ? deptOnlyPayrolls.filter((p: Payroll) => (p.lines || []).some(lineMatchesPayItems))
        : deptOnlyPayrolls,
    [deptOnlyPayrolls, filterPayItems, lineMatchesPayItems]
  );

  // Filing Templates tab — which payrolls/employees feed the NSSF/SHIF/PAYE
  // exports. Empty selections = everything (all departments, all payrolls,
  // all employees). Only approved payrolls (approved → processed → paid) are
  // ever offered or exported — drafts and pending approvals are not filed.
  const [filingDeptIds, setFilingDeptIds] = useState<string[]>(filterDept ? [filterDept] : []);
  const [filingPayrollIds, setFilingPayrollIds] = useState<string[]>([]);
  const [filingEmployeeIds, setFilingEmployeeIds] = useState<string[]>([]);

  // The department filter at the top pre-fills the Filing Templates
  // department selection (still editable inside the tab).
  React.useEffect(() => {
    setFilingDeptIds(filterDept ? [filterDept] : []);
    setFilingPayrollIds([]);
    setFilingEmployeeIds([]);
  }, [filterDept]);

  const approvedPayrolls = React.useMemo(
    () => (payrolls || []).filter((p: Payroll) => TAB_STATUS_MAP.approved.includes(p.status)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [payrolls]
  );

  const filingPayrolls = React.useMemo(() => {
    let list = approvedPayrolls;
    if (filingDeptIds.length)
      list = list.filter((p: Payroll) => filingDeptIds.includes(String(p.department_id?._id || p.department_id)));
    if (filingPayrollIds.length)
      list = list.filter((p: Payroll) => filingPayrollIds.includes(p._id));
    return list;
  }, [approvedPayrolls, filingDeptIds, filingPayrollIds]);

  // Unique employees across the selected payrolls — powers the "Employees"
  // select so filing can be narrowed to specific people
  const filingEmployeeOptions = React.useMemo(() => {
    const seen = new Map<string, { value: string; label: string }>();
    filingPayrolls.forEach((p: any) =>
      (p.lines || []).forEach((l: any) => {
        const eid = String(l.employee_id?._id || l.employee_id);
        if (!seen.has(eid)) {
          const name =
            l.employee_id?.user_id?.fullname || l.employee_id?.fullname || l.employee_id?.employee_number || eid;
          seen.set(eid, { value: eid, label: `${name} (${l.employee_id?.employee_number || eid})` });
        }
      })
    );
    return [...seen.values()];
  }, [filingPayrolls]);

  // Filter payrolls based on active tab
  const filteredPayrolls = React.useMemo(() => {
    if (activeTab === "deductions" || activeTab === "filing") return [];
    const statuses = TAB_STATUS_MAP[activeTab] || [activeTab];
    return deptFilteredPayrolls.filter((p: Payroll) => statuses.includes(p.status));
  }, [deptFilteredPayrolls, activeTab]);

  // Fetch every employee for payroll generation (not just the first page)
  const { data: employeesData } = useQuery({
    queryKey: ["employees", "all"],
    queryFn: () => fetchAllEmployees(),
  });

  const employees = React.useMemo(() => employeesData || [], [employeesData]);

  // Departments come from the departments list so every active department is
  // offered, including ones with no employees; departments referenced by an
  // employee but missing from that list (e.g. inactive) are kept too.
  const { data: departmentsData } = useQuery({
    queryKey: ["departments-list"],
    queryFn: () => fetchAllDepartments({ is_active: true }),
  });

  const departments = React.useMemo(() => {
    const deptMap = new Map();
    (departmentsData?.departments || []).forEach((d: any) => deptMap.set(d._id, d));
    employees.forEach((emp: any) => {
      if (emp.department_id?._id && !deptMap.has(emp.department_id._id)) {
        deptMap.set(emp.department_id._id, emp.department_id);
      }
    });
    return Array.from(deptMap.values()).sort((a: any, b: any) => (a.name || "").localeCompare(b.name || ""));
  }, [departmentsData, employees]);

  // ── Per-employee "Results" breakdown (KRA payslip sequence) ──
  const renderLineResults = (line: any, periodLabel?: string) => {
    const d = line.deductions || {};
    // Non-deductible benefits (e.g. commission) sit in gross but outside the
    // statutory base — shown separately and added back before net pay
    const untaxed = line.untaxed_benefits || 0;
    const taxedGross = (line.gross_salary || 0) - untaxed;
    const taxable =
      d.taxable_pay ??
      Math.max(0, taxedGross - (d.nssf || 0) - (d.nhif || 0) - (d.housing_levy || 0));
    const incomeTax = d.income_tax ?? 0;
    const relief = d.personal_relief ?? 0;
    const insuranceRelief = d.insurance_relief ?? 0;
    const paye = d.paye ?? Math.max(0, incomeTax - relief - insuranceRelief);
    const payAfterTax = taxable - paye;
    const wht = d.withholding_tax || 0;
    const customTotal = (d.custom || []).reduce((s: number, c: any) => s + (c.amount || 0), 0);

    const f = (v: any) =>
      roundOff
        ? Math.round(Number(v || 0)).toLocaleString("en-KE")
        : Number(v || 0).toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const Row = ({ label, value, strong = false, color = "#334155" }: any) => (
      <div style={{ display: "flex", justifyContent: "space-between", padding: "3px 0", borderBottom: "1px solid #f1f5f9" }}>
        <Text strong={strong} style={{ fontSize: 11.5, color, letterSpacing: 0.4, textTransform: "uppercase" }}>{label}</Text>
        <Text strong={strong} style={{ fontSize: 11.5, color }}>{f(value)}</Text>
      </div>
    );

    return (
      <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: "10px 16px", maxWidth: 380, margin: "2px 0 6px" }}>
        <Text strong style={{ fontSize: 10.5, color: "#94a3b8", letterSpacing: 0.6, textTransform: "uppercase", display: "block", marginBottom: 4 }}>
          Results{periodLabel ? ` · Payslip for ${periodLabel}` : ""}
        </Text>
        {line.employee_id?.employee_type === "secondary" && (
          <Tag color="orange" style={{ fontSize: 10, marginBottom: 4 }}>
            Secondary Employee — PAYE at flat rate, no reliefs
          </Tag>
        )}
        <Row label="Basic Pay" value={taxedGross} />
        <Row label="NSSF" value={-(d.nssf || 0)} color="#64748b" />
        <Row label="S.H.I.F." value={-(d.nhif || 0)} color="#64748b" />
        <Row label="Housing Levy" value={-(d.housing_levy || 0)} color="#64748b" />
        {(d.pension || 0) > 0 && <Row label="Pension" value={-d.pension} color="#64748b" />}
        <Row label="Taxable Pay" value={taxable} strong />
        <Row label="Income Tax" value={incomeTax} />
        <Row label="Personal Relief" value={-relief} />
        {insuranceRelief > 0 && <Row label="Insurance Relief" value={-insuranceRelief} />}
        <Row label="P.A.Y.E" value={paye} strong color="#ef4444" />
        <Row label="Pay After Tax" value={payAfterTax} strong />
        {wht > 0 && <Row label="Withholding Tax" value={-wht} color="#64748b" />}
        {customTotal > 0 && <Row label="Other Deductions" value={-customTotal} color="#64748b" />}
        {untaxed > 0 && <Row label="Non-deductible Benefits" value={untaxed} color="#10b981" />}
        <Row label="Net Pay" value={line.net_pay} strong color="#10b981" />
      </div>
    );
  };

  // Table money formatter — honours the Rounded view toggle
  const fmtTableMoney = (v: number | undefined | null) =>
    (roundOff ? Math.round(Number(v || 0)) : Number(v || 0)).toLocaleString();

  // Full payroll-line columns — every deduction shown inline (master-roll layout)
  const moneyCol = (
    title: string,
    getter: (l: any) => number | undefined,
    color?: string,
    strong = false,
    width = 96
  ) => ({
    title,
    key: title,
    align: "right" as const,
    width,
    // Used by the employees-view footer to total this column across all rows
    sumFn: (rows: any[]) => rows.reduce((s: number, l: any) => s + (getter(l) || 0), 0),
    sumColor: color,
    render: (_: any, line: any) => (
      <Text strong={strong} style={color ? { color } : undefined}>
        {fmtTableMoney(getter(line))}
      </Text>
    ),
  });

  const payrollLineColumns = (showNames: boolean, lines?: any[]) => {
    // Hide Overtime when every line has zero
    const hideZero = (getter: (l: any) => number | undefined) =>
      !!lines && lines.length > 0 && lines.every((l) => !(getter(l) || 0));
    const hidden = {
      Overtime: hideZero((l) => l.overtime_pay),
      Pension: hideZero((l) => l.deductions?.pension),
      WHT: hideZero((l) => l.deductions?.withholding_tax),
    };

    // Itemized allowance/benefit columns — one per named item saved on the
    // line (allowance_items/benefit_items), falling back to the employee
    // record for payrolls that predate the fields. A line whose stored
    // total isn't covered by named items surfaces the remainder as
    // "Other …" so money is never hidden from the table.
    const itemsOf = (l: any, lineKey: "allowance_items" | "benefit_items", empKey: "allowances" | "benefits"): any[] =>
      Array.isArray(l?.[lineKey]) ? l[lineKey] : l?.employee_id?.[empKey] || [];
    const itemName = (it: any) => it?.name || it?.allowance_type || it?.benefit_type || "";
    const itemAmt = (it: any) => Number(it?.amount ?? it?.value) || 0;
    const namedSum = (l: any, lineKey: "allowance_items" | "benefit_items", empKey: "allowances" | "benefits") =>
      itemsOf(l, lineKey, empKey).reduce((s, it) => s + itemAmt(it), 0);
    const allowanceNames = [
      ...new Set((lines || []).flatMap((l) => itemsOf(l, "allowance_items", "allowances").map(itemName))),
    ].filter(Boolean) as string[];
    const benefitNames = [
      ...new Set((lines || []).flatMap((l) => itemsOf(l, "benefit_items", "benefits").map(itemName))),
    ].filter(Boolean) as string[];
    const allowanceResidual = (l: any) =>
      Math.max(0, (Number(l?.allowances) || 0) - namedSum(l, "allowance_items", "allowances"));
    const benefitResidual = (l: any) =>
      Math.max(0, (Number(l?.benefits) || 0) - namedSum(l, "benefit_items", "benefits"));
    return [
    {
      title: "Employee",
      key: "employee",
      fixed: "left" as const,
      width: 190,
      render: (_: any, line: any) => {
        const empName =
          line.employee_id?.user_id?.fullname ||
          line.employee_id?.fullname ||
          line.fullname ||
          undefined;
        const empNo = line.employee_id?.employee_number || line.employee_number;
        return (
          <div>
            <Text style={{ fontSize: 12, fontWeight: 500, display: "block" }}>
              {showNames ? empName || empNo || "—" : empNo || empName || "—"}
            </Text>
            <Text style={{ fontSize: 11, color: "#94a3b8" }}>
              {[showNames ? empNo : empName, line.employee_id?.job_title || line.job_title]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            {line.proration_factor != null && line.proration_factor < 1 && (
              <Tag color="orange" style={{ margin: "2px 0 0", fontSize: 10 }}>
                Prorated{line.days_worked ? ` — ${line.days_worked} days` : ""} ({Math.round(line.proration_factor * 100)}%)
              </Tag>
            )}
          </div>
        );
      },
    },
    moneyCol("Basic Pay", displayBasicPay),
    ...allowanceNames.map((n) =>
      moneyCol(n, (l) =>
        itemsOf(l, "allowance_items", "allowances")
          .filter((a) => itemName(a) === n)
          .reduce((s, a) => s + itemAmt(a), 0)
      )
    ),
    ...((lines || []).some((l) => allowanceResidual(l) > 0)
      ? [moneyCol("Other Allowances", allowanceResidual)]
      : []),
    ...benefitNames.map((n) =>
      moneyCol(n, (l) =>
        itemsOf(l, "benefit_items", "benefits")
          .filter((b) => itemName(b) === n)
          .reduce((s, b) => s + itemAmt(b), 0)
      )
    ),
    ...((lines || []).some((l) => benefitResidual(l) > 0)
      ? [moneyCol("Other Benefits", benefitResidual)]
      : []),
    moneyCol("Overtime", (l) => l.overtime_pay, undefined, false, 80),
    moneyCol("Gross Pay", (l) => l.gross_salary, undefined, true),
    moneyCol("S.H.I.F.", (l) => l.deductions?.nhif, undefined, false, 80),
    // NSSF & Housing Levy show the employee's share — the employer share is
    // already folded into the "Employer Contrib." column
    moneyCol("N.S.S.F.", (l) => l.deductions?.nssf, undefined, false, 80),
    moneyCol("Housing Levy", (l) => l.deductions?.housing_levy, undefined, false, 95),
    moneyCol("Pension", (l) => l.deductions?.pension, undefined, false, 85),
    moneyCol("WHT", (l) => l.deductions?.withholding_tax, undefined, false, 70),
    moneyCol("PAYE (Tax)", (l) => l.deductions?.paye, undefined, false, 90),
    // Custom deductions shown as named columns (loans, advances…) instead of a
    // generic "Other" bucket — one column per name present in the data
    ...(lines
      ? Array.from(
          new Set(
            lines.flatMap((l) => (l.deductions?.custom || []).map((c: any) => c.name).filter(Boolean))
          )
        ).map((name) =>
          moneyCol(
            String(name),
            (l) => (l.deductions?.custom || []).find((c: any) => c.name === name)?.amount || 0,
            undefined,
            false,
            90
          )
        )
      : []),
    moneyCol("Total Deductions", (l) => l.deductions?.total, "#ef4444", true, 110),
    moneyCol("Net Pay", (l) => l.net_pay, "#10b981", true),
    // Single employer-side total — per-deduction employer columns stay in the exports
    moneyCol(
      "Employer Contrib.",
      (l) =>
        (l.deductions?.employer_nssf || l.deductions?.nssf || 0) +
        (l.deductions?.employer_housing_levy || l.deductions?.housing_levy || 0) +
        (l.deductions?.employer_nita || l.deductions?.nita || 0),
      "#64748b",
      false,
      115
    ),
    ].filter((c: any) => !hidden[c.title as keyof typeof hidden]);
  };

  // Employees view — flat payroll-line rows across all payrolls in the tab
  const employeeRows = React.useMemo(
    () =>
      filteredPayrolls.flatMap((p: Payroll) =>
        (p.lines || []).filter(lineMatchesPayItems).map((l: any) => ({ ...l, _payroll: p }))
      ),
    [filteredPayrolls, lineMatchesPayItems]
  );

  // Exports and totals follow the pay item filter: only matching employees.
  // (Copies — the payrolls used by approve/process actions stay whole.)
  const exportPayrolls = React.useMemo(
    () =>
      filterPayItems.length
        ? filteredPayrolls.map((p: Payroll) => ({ ...p, lines: (p.lines || []).filter(lineMatchesPayItems) }))
        : filteredPayrolls,
    [filteredPayrolls, filterPayItems, lineMatchesPayItems]
  );
  const statTotals = React.useMemo(() => {
    if (!filterPayItems.length) {
      const sum = (f: "total_gross" | "total_net" | "total_deductions") =>
        filteredPayrolls.reduce((s: number, p: any) => s + (p[f] || 0), 0);
      return { gross: sum("total_gross"), net: sum("total_net"), deductions: sum("total_deductions") };
    }
    return employeeRows.reduce(
      (t: { gross: number; net: number; deductions: number }, l: any) => ({
        gross: t.gross + (Number(l.gross_salary) || 0),
        net: t.net + (Number(l.net_pay) || 0),
        deductions: t.deductions + (Number(l.deductions?.total) || 0),
      }),
      { gross: 0, net: 0, deductions: 0 }
    );
  }, [filterPayItems, filteredPayrolls, employeeRows]);

  const lineKey = (r: any) =>
    r._id || `${r._payroll?._id}-${r.employee_id?._id || r.employee_id}`;

  const employeeViewColumns = [
    payrollLineColumns(showEmployeeNames, employeeRows)[0],
    {
      title: "Department",
      key: "department",
      width: 130,
      render: (_: any, l: any) => (
        <Text style={{ fontSize: 12 }}>{l._payroll?.department_id?.name || "—"}</Text>
      ),
    },
    {
      title: "Period",
      key: "period",
      width: 110,
      render: (_: any, l: any) => (
        <Text style={{ fontSize: 12 }}>{l._payroll?.period_label || "—"}</Text>
      ),
    },
    ...payrollLineColumns(showEmployeeNames, employeeRows).slice(1),
    {
      title: "Status",
      key: "status",
      width: 105,
      render: (_: any, l: any) => {
        const s = l._payroll?.status;
        const cfg = STATUS_CONFIG[s] || { color: "default", label: s || "—" };
        return <Tag color={cfg.color}>{cfg.label}</Tag>;
      },
    },
    {
      title: "",
      key: "actions",
      width: 72,
      render: (_: any, l: any) => (
        <Space size={0}>
          {l._payroll?.status === "draft" && canUpdatePayroll && (
            <Tooltip title="Edit line — salary, allowances, deductions">
              <Button
                type="text"
                size="small"
                icon={<EditOutlined style={{ color: primaryColor }} />}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedPayroll(l._payroll);
                  openLineModal(l);
                }}
              />
            </Tooltip>
          )}
          {canEditLineSalary(l._payroll) && (
            <Tooltip title="Edit salary — updates the employee and recalculates this period's pay and payslip">
              <Button
                type="text"
                size="small"
                icon={<DollarOutlined style={{ color: primaryColor }} />}
                onClick={(e) => {
                  e.stopPropagation();
                  openLineSalary(l._payroll, l);
                }}
              />
            </Tooltip>
          )}
        </Space>
      ),
    },
  ];

  // Generate payroll mutation
  // Payroll generation runs one request per department so the progress bar
  // shows real advancement (each chunk completes a department).
  const [isGenerating, setIsGenerating] = useState(false);
  const [generateProgress, setGenerateProgress] = useState<{ done: number; total: number } | null>(null);

  // Preview payroll — computes lines/totals without saving. The request is
  // chunked (one call per department, or batches of employees) so the UI can
  // show real compile progress instead of a bare spinner.
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [previewProgress, setPreviewProgress] = useState<{ done: number; total: number } | null>(null);
  const PREVIEW_EMPLOYEE_BATCH = 10;

  // Drop exempted employees from a preview result — filters their lines and
  // recomputes each group's totals/count, dropping groups left empty.
  const applyPreviewExclusions = (
    data: PayrollPreviewResult,
    excluded: Set<string>
  ): PayrollPreviewResult => {
    if (!excluded.size) return data;
    const fields = [
      "total_gross", "total_deductions", "total_net", "total_paye",
      "total_nssf", "total_nhif", "total_housing_levy", "total_nita", "total_withholding_tax",
    ];
    const lineField = (l: any, f: string): number =>
      f === "total_gross" ? l.gross_salary
      : f === "total_deductions" ? l.deductions?.total
      : f === "total_net" ? l.net_pay
      : l.deductions?.[f.replace("total_", "")];
    const previews = data.previews
      .map((g) => {
        const lines = (g.lines || []).filter(
          (l: any) => !excluded.has(String(l.employee_id?._id || l.employee_id))
        );
        const ng: any = { ...g, lines, employee_count: lines.length };
        for (const f of fields) {
          ng[f] = lines.reduce((s: number, l: any) => s + (lineField(l, f) || 0), 0);
        }
        return ng;
      })
      .filter((g) => g.lines.length > 0);
    return { ...data, previews };
  };

  const runPreview = async (params: GeneratePayrollParams, excluded?: Set<string>) => {
    const { department_ids, employee_ids, ...rest } = params;
    const chunks: GeneratePayrollParams[] = department_ids?.length
      ? department_ids.map((id) => ({ ...rest, department_ids: [id] }))
      : Array.from(
          { length: Math.max(1, Math.ceil((employee_ids?.length || 0) / PREVIEW_EMPLOYEE_BATCH)) },
          (_, i) => ({ ...rest, employee_ids: (employee_ids || []).slice(i * PREVIEW_EMPLOYEE_BATCH, (i + 1) * PREVIEW_EMPLOYEE_BATCH) })
        );
    if (!chunks.length) return;

    setIsPreviewing(true);
    setPreviewProgress({ done: 0, total: chunks.length });
    const merged: PayrollPreviewResult = {
      period_start: rest.period_start,
      period_end: rest.period_end,
      period_label: rest.period_label,
      previews: [],
      conflicts: [],
    };
    try {
      for (const chunk of chunks) {
        const res = await previewPayroll(chunk);
        for (const p of res?.previews || []) {
          const key = String(p.department_id || p.department_name);
          const existing = merged.previews.find(
            (m) => String(m.department_id || m.department_name) === key
          );
          if (existing) {
            existing.lines.push(...p.lines);
            existing.employee_count += p.employee_count;
            for (const f of [
              "total_gross", "total_deductions", "total_net", "total_paye",
              "total_nssf", "total_nhif", "total_housing_levy", "total_nita", "total_withholding_tax",
            ] as const) {
              (existing as any)[f] = ((existing as any)[f] || 0) + (p[f] || 0);
            }
          } else {
            merged.previews.push(p);
          }
        }
        merged.conflicts.push(...(res?.conflicts || []));
        setPreviewProgress((p) => (p ? { ...p, done: p.done + 1 } : p));
      }
      setPreviewData(applyPreviewExclusions(merged, excluded ?? new Set(exemptedEmployeeIds)));
      setGenerateStep(1);
    } catch (error) {
      console.error("Payroll preview failed:", error);
    } finally {
      setIsPreviewing(false);
      setPreviewProgress(null);
    }
  };

  // Duplicate payroll mutation
  const duplicateMutation = useMutation({
    mutationFn: ({ id, params }: { id: string; params: { period_start: string; period_end: string; period_label: string } }) =>
      duplicatePayroll(id, params),
    onSuccess: (data) => {
      setIsDuplicateModalOpen(false);
      setDuplicateTarget(null);
      duplicateForm.resetFields();
      queryClient.invalidateQueries({ queryKey: ["payrolls"] });
      if (data?.dropped_employees?.length) {
        message.warning(
          `${data.dropped_employees.length} employee(s) were not copied (inactive or removed)`
        );
      }
      setActiveTab("draft");
    },
  });

  // Update payroll line mutation
  const updateLineMutation = useMutation({
    mutationFn: ({ payrollId, payload }: { payrollId: string; payload: any }) =>
      patchPayrollLine(payrollId, payload),
    onSuccess: async () => {
      setIsLineModalOpen(false);
      setEditingLine(null);
      if (selectedPayroll) {
        const fresh = await getPayrollById(selectedPayroll._id);
        setSelectedPayroll(fresh?.data || selectedPayroll);
      }
      queryClient.invalidateQueries({ queryKey: ["payrolls"] });
    },
  });

  // Quick employee-record edit mutation — Department/Job Title only, so a
  // draft payroll's employee record can be fixed without leaving this page
  const updateEmployeeQuickMutation = useMutation({
    mutationFn: ({ employeeId, params }: { employeeId: string; params: Record<string, any> }) =>
      updateEmployee(employeeId, params),
    onSuccess: async () => {
      setIsEmployeeQuickEditOpen(false);
      setQuickEditEmployee(null);
      employeeQuickEditForm.resetFields();
      queryClient.invalidateQueries({ queryKey: ["employees"] });
      if (selectedPayroll) {
        const fresh = await getPayrollById(selectedPayroll._id);
        setSelectedPayroll(fresh?.data || selectedPayroll);
      }
    },
  });

  const openEmployeeQuickEdit = (line: any) => {
    const emp = line.employee_id;
    if (!emp || typeof emp !== "object") return;
    setQuickEditEmployee(emp);
    employeeQuickEditForm.setFieldsValue({
      department_id: emp.department_id?._id || emp.department_id,
      job_title: emp.job_title,
    });
    setIsEmployeeQuickEditOpen(true);
  };

  const handleSaveEmployeeQuickEdit = async () => {
    try {
      const values = await employeeQuickEditForm.validateFields();
      if (!quickEditEmployee) return;
      await updateEmployeeQuickMutation.mutateAsync({
        employeeId: quickEditEmployee._id,
        params: values,
      });
    } catch (error) {
      // Error handled by mutation / validation
    }
  };

  // Delete payroll mutation
  const deleteMutation = useMutation({
    mutationFn: (payrollId: string) => deletePayroll(payrollId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["payrolls"] });
    },
  });

  // Save deduction settings mutation
  const saveDeductionMutation = useMutation({
    mutationFn: (values: any) => saveDeductionSettings(values),
  });

  // Seed default statutory deduction configs on the backend
  const initializeDefaultsMutation = useMutation({
    mutationFn: () => initializeDeductionSettings(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["payrolls"] });
    },
  });

  // Fill the form with current Kenyan statutory rates (KRA 2024/25)
  const autoFillStatutoryRates = () => {
    deductionForm.setFieldsValue({
      // NSSF — 6% of pensionable pay, Feb-2025 tier limits (KES 8,000 / 72,000)
      nssf_enabled: true,
      nssf_rate: 6,
      nssf_tier1_limit: 8000,
      nssf_tier2_limit: 72000,
      // PAYE — current KRA bands
      paye_enabled: true,
      paye_personal_relief: 2400,
      paye_minimum_taxable_income: 24001,
      paye_bracket1_limit: 24000,
      paye_bracket1_rate: 10,
      paye_bracket2_limit: 32333,
      paye_bracket2_rate: 25,
      paye_bracket3_limit: 500000,
      paye_bracket3_rate: 30,
      paye_bracket4_limit: 800000,
      paye_bracket4_rate: 32.5,
      paye_bracket5_rate: 35,
      paye_pwd_exemption_limit: 150000,
      paye_secondary_rate: 35,
      // SHA — 2.75% of gross, no cap (replaced NHIF)
      sha_enabled: true,
      sha_employee_rate: 2.75,
      sha_income_limit: 0,
      sha_minimum_amount: 300,
      // Housing Levy — 1.5% of gross, uncapped
      housing_levy_enabled: true,
      housing_levy_rate: 1.5,
      housing_levy_income_limit: 0,
      housing_levy_employee_share: 50,
      // NITA — flat KES 50 per employee (employer-paid)
      nita_enabled: true,
      nita_amount: 50,
      // HELB — per-employee student loan, no global default
      helb_enabled: true,
      helb_amount: 0,
      // Withholding Tax — 5% resident / 20% non-resident consultants
      withholding_tax_enabled: true,
      withholding_tax_rate: 5,
      withholding_tax_non_resident_rate: 20,
      withholding_tax_exempt_below: 24000,
    });
    message.success("Form filled with current Kenyan statutory rates — review then Save Settings");
  };

  const handleSaveDeductions = async () => {
    try {
      const values = await deductionForm.validateFields();
      saveDeductionMutation.mutate(
        {
          ...values,
          // Persisted customs keep their _id; new rows have none (created by name)
          custom_deductions: customDeductions.map((d) => ({
            _id: d._id,
            name: d.name,
            amount: d.amount,
            is_percentage: d.is_percentage,
            end_date: d.end_date || null,
          })),
          deleted_custom_ids: deletedCustomIds,
        },
        {
          onSuccess: () => {
            setDeletedCustomIds([]);
            queryClient.invalidateQueries({ queryKey: ["deduction-configs"] });
          },
        }
      );
    } catch (error) {
      console.error("Validation failed:", error);
    }
  };

  const addCustomDeduction = () => {
    const newDeduction = {
      id: `new-${Date.now()}`,
      name: "",
      amount: 0,
      is_percentage: false,
    };
    setCustomDeductions([...customDeductions, newDeduction]);
  };

  const removeCustomDeduction = (id: string) => {
    const removed = customDeductions.find((d) => d.id === id);
    if (removed?._id) setDeletedCustomIds([...deletedCustomIds, removed._id]);
    setCustomDeductions(customDeductions.filter((d) => d.id !== id));
  };

  const updateCustomDeduction = (id: string, field: string, value: any) => {
    setCustomDeductions(
      customDeductions.map((d) => (d.id === id ? { ...d, [field]: value } : d))
    );
  };

  // Submit for approval mutation
  const submitForApprovalMutation = useMutation({
    mutationFn: (payrollId: string) => submitPayrollForApproval(payrollId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["payrolls"] });
    },
  });

  // Approve payroll mutation
  const approveMutation = useMutation({
    mutationFn: (payrollId: string) => approvePayrollRequest(payrollId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["payrolls"] });
    },
  });

  // Reject payroll mutation — returns pending_approval payrolls to drafts
  const rejectMutation = useMutation({
    mutationFn: ({ payrollId, reason }: { payrollId: string; reason?: string }) =>
      rejectPayrollRequest(payrollId, reason),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["payrolls"] });
    },
  });

  const handleRejectPayroll = (payroll: Payroll) => {
    let reason = "";
    Modal.confirm({
      title:
        payroll.status === "pending_approval"
          ? "Reject this payroll?"
          : "Return this payroll to drafts?",
      content: (
        <div>
          <Text type="secondary" style={{ fontSize: 12 }}>
            It will be moved back to Drafts for amendments.
            {payroll.status === "processed" && " The accounting entry will be reversed."}
          </Text>
          <Input.TextArea
            rows={2}
            placeholder="Reason (optional)"
            style={{ marginTop: 8 }}
            onChange={(e) => { reason = e.target.value; }}
          />
        </div>
      ),
      okText: payroll.status === "pending_approval" ? "Reject" : "Return to Drafts",
      okButtonProps: { danger: true },
      onOk: () =>
        rejectMutation.mutate({ payrollId: payroll._id, reason: reason.trim() || undefined }),
    });
  };

  // ── Bulk actions on selected payrolls ────────────────────────────────────
  const runBulk = async (label: string, fn: (id: string) => Promise<any>) => {
    setBulkBusy(true);
    try {
      const results = await Promise.allSettled(selectedPayrolls.map((p: Payroll) => fn(p._id)));
      const ok = results.filter((r) => r.status === "fulfilled").length;
      const failed = results.length - ok;
      // Each successful call already shows its own toast, so only add a
      // message here for the failure/partial cases, which convey counts
      // the per-item toasts don't.
      if (ok === 0) message.error(`${label} failed for all ${results.length} payroll(s)`);
      else if (failed > 0) message.warning(`${label} — ${ok} succeeded, ${failed} failed`);
      queryClient.invalidateQueries({ queryKey: ["payrolls"] });
    } finally {
      setBulkBusy(false);
      setSelectedPayrollIds([]);
      setSelectedLineKeys([]);
    }
  };

  // Per-employee bulk action (Employees view) — group the selected payroll
  // lines by their parent payroll and act on each subset so unselected
  // employees in the same payroll are never touched.
  const runLineBulk = async (action: "delete" | "approve" | "submit" | "revert") => {
    const label =
      action === "delete" ? "Delete" : action === "approve" ? "Approve" : action === "revert" ? "Return to drafts" : "Submit";
    setBulkBusy(true);
    try {
      const byPayroll = new Map<string, Set<string>>();
      employeeRows
        .filter((l: any) => selectedLineKeys.includes(lineKey(l)))
        .forEach((l: any) => {
          const pid = String(l._payroll._id);
          if (!byPayroll.has(pid)) byPayroll.set(pid, new Set());
          byPayroll.get(pid)!.add(String(l.employee_id?._id || l.employee_id));
        });

      const results = await Promise.allSettled(
        [...byPayroll.entries()].map(([pid, ids]) => payrollLineAction(pid, [...ids], action))
      );
      const ok = results.filter((r) => r.status === "fulfilled").length;
      const failed = results.length - ok;
      if (ok === 0) message.error(`${label} failed for all ${results.length} payroll(s)`);
      else if (failed > 0) message.warning(`${label} — ${ok} succeeded, ${failed} failed`);
      queryClient.invalidateQueries({ queryKey: ["payrolls"] });
    } finally {
      setBulkBusy(false);
      setSelectedPayrollIds([]);
      setSelectedLineKeys([]);
    }
  };

  const handleBulkReject = () => {
    let reason = "";
    Modal.confirm({
      title: `Return ${selectedPayrolls.length} payroll(s) to drafts?`,
      content: (
        <div>
          <Text type="secondary" style={{ fontSize: 12 }}>
            They will be moved back to Drafts for amendments. Accounting entries already posted will be reversed.
          </Text>
          <Input.TextArea
            rows={2}
            placeholder="Reason for rejection (optional — applies to all)"
            style={{ marginTop: 8 }}
            onChange={(e) => { reason = e.target.value; }}
          />
        </div>
      ),
      okText: "Return to Drafts",
      okButtonProps: { danger: true },
      onOk: () => runBulk("Return to drafts", (id) => rejectPayrollRequest(id, reason.trim() || undefined)),
    });
  };

  // Process payroll mutation (approved → processed, posts accrual JE)
  const processMutation = useMutation({
    mutationFn: (payrollId: string) => processPayrollRequest(payrollId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["payrolls"] });
    },
  });

  // Mark payroll as paid — posts payment JE (and accrual if missing).
  // Backend returns 409 MISSING_ACCOUNTS when the chart of accounts lacks
  // required accounts — we then offer to auto-create them.
  const handleMarkPaid = async (payroll: Payroll) => {
    try {
      await markPayrollPaid(payroll._id);
      queryClient.invalidateQueries({ queryKey: ["payrolls"] });
    } catch (error: any) {
      const data = error?.response?.data;
      if (data?.code === "MISSING_ACCOUNTS") {
        Modal.confirm({
          title: "Accounting accounts missing",
          content: (
            <div>
              <Text>
                Pesa accounting is enabled but the following chart-of-account
                entries don't exist yet:
              </Text>
              <ul style={{ marginTop: 8, paddingLeft: 20 }}>
                {data.missing_accounts.map((a: any) => (
                  <li key={a.account_code} style={{ fontSize: 13 }}>
                    <Text strong>{a.account_code}</Text> — {a.account_name} ({a.account_type})
                  </li>
                ))}
              </ul>
              <Text>Create them now and post the salary payment to accounting?</Text>
            </div>
          ),
          okText: "Create Accounts & Post Payment",
          cancelText: "Cancel",
          onOk: async () => {
            await markPayrollPaid(payroll._id, { auto_create_accounts: true });
            queryClient.invalidateQueries({ queryKey: ["payrolls"] });
          },
        });
      } else {
        message.error(data?.message || "Failed to mark payroll as paid");
      }
    }
  };

  // Undo a payment (marked paid by mistake, transfer failed…). The API
  // reverses the salary payment entry in accounting; the accrual stays.
  // `ids` is one payroll from its row menu, or the bulk selection.
  const confirmMarkUnpaid = (ids: string[]) => {
    let reason = "";
    const many = ids.length > 1;
    Modal.confirm({
      title: many ? `Mark ${ids.length} payrolls as unpaid?` : "Mark this payroll as unpaid?",
      okText: "Mark Unpaid",
      okButtonProps: { danger: true },
      content: (
        <div>
          <Text style={{ display: "block", marginBottom: 10 }}>
            {many ? "They go" : "It goes"} back to <strong>Processed</strong> (or Approved, if never processed) so{" "}
            {many ? "they" : "it"} can be paid again later.
            If the payment was posted to accounting, a reversing entry is posted today — the bank balance goes back up and the
            net salaries show as owed again. The accrual entry is kept.
          </Text>
          <Input.TextArea
            rows={2}
            maxLength={500}
            placeholder="Reason (optional), e.g. bank transfer failed"
            onChange={(e) => {
              reason = e.target.value;
            }}
          />
        </div>
      ),
      onOk: async () => {
        if (many) {
          await runBulk("Mark unpaid", (id) => markPayrollUnpaid(id, { reason }));
        } else {
          await markPayrollUnpaid(ids[0], { reason });
          queryClient.invalidateQueries({ queryKey: ["payrolls"] });
        }
      },
    });
  };

  // Generate batch payslips mutation
  const generateBatchPayslipsMutation = useMutation({
    mutationFn: (payrollId: string) => generateBatchPayslips(payrollId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["payrolls"] });
    },
  });

  // Build generate params from the form
  const buildGenerateParams = async (): Promise<GeneratePayrollParams> => {
    const values = await form.validateFields();
    const shopId = localStorage.getItem("shopId");
    const params: GeneratePayrollParams = {
      period_start: values.period_start.format("YYYY-MM-DD"),
      period_end: values.period_end.format("YYYY-MM-DD"),
      period_label: values.period_label,
    };

    if (shopId) {
      params.shop_id = shopId;
    }

    if (payrollMode === "department") {
      params.department_ids = values.department_ids;
    } else if (payrollMode === "employee") {
      params.employee_ids = values.employee_ids;
    }

    return params;
  };

  // Step 1 → compute a preview (review before running)
  const handlePreviewPayroll = async () => {
    try {
      const params = await buildGenerateParams();
      setPendingGenerateParams(params);
      setExemptedEmployeeIds([]);
      setSelectedPreviewIds([]);
      runPreview(params, new Set());
    } catch (error) {
      console.error("Validation failed:", error);
    }
  };

  // Exempt employees on the review step — removes their lines from the
  // preview and keeps their ids out of the generate calls for this run
  const exemptPreviewEmployees = (ids: string[]) => {
    if (!ids.length) return;
    const set = new Set(ids);
    setExemptedEmployeeIds((prev) => [...new Set([...prev, ...set])]);
    setPreviewData((prev) => (prev ? applyPreviewExclusions(prev, set) : prev));
    setPreviewOverrides((prev) => {
      const next = { ...prev };
      set.forEach((id) => delete next[id]);
      return next;
    });
    setSelectedPreviewIds((prev) => prev.filter((id) => !set.has(id)));
  };

  const exemptPreviewEmployee = (line: any) =>
    exemptPreviewEmployees([String(line.employee_id?._id || line.employee_id)]);

  // Step 2 → generate. submit=false saves a plain draft; submit=true runs the
  // real submit step — for admin that skips pending_approval and lands on
  // approved, for everyone else it goes to pending_approval.
  const handleGeneratePayroll = async (submit: boolean) => {
    if (!pendingGenerateParams || isGenerating) return;

    const { department_ids, employee_ids, ...rest } = pendingGenerateParams;
    const saveAsDraft = !submit && isAdminUser;
    const shared = { ...rest, overrides: previewOverrides, save_as_draft: saveAsDraft };
    // When employees were exempted on review, generate from the remaining
    // preview lines (one chunk per department group) instead of the original
    // department/employee selection — exempted ids are never sent.
    const chunks: GeneratePayrollParams[] =
      exemptedEmployeeIds.length && previewData
        ? previewData.previews.map((g) => ({
            ...shared,
            employee_ids: g.lines.map((l: any) => String(l.employee_id?._id || l.employee_id)),
          }))
        : department_ids?.length
          ? department_ids.map((id) => ({ ...shared, department_ids: [id] }))
          : [{ ...shared, employee_ids }];

    setIsGenerating(true);
    setGenerateProgress({ done: 0, total: chunks.length });
    const allSkipped: any[] = [];
    const createdIds: string[] = [];
    try {
      for (const chunk of chunks) {
        const res = await generatePayroll(chunk);
        allSkipped.push(...(res?.skipped || []));
        for (const p of res?.payrolls || (res?.payroll ? [res.payroll] : [])) {
          createdIds.push(p._id);
        }
        setGenerateProgress((p) => (p ? { ...p, done: p.done + 1 } : p));
      }

      // Non-admin "Submit" — generation created drafts, now submit each so
      // they land in pending_approval. (Admin auto-approves server-side, so
      // no extra call is needed there.)
      if (submit && !isAdminUser && createdIds.length) {
        for (const id of createdIds) {
          await submitPayrollForApproval(id);
        }
      }

      if (allSkipped.length) {
        message.warning(
          `Some payrolls were skipped: ${allSkipped.map((s: any) => s.department_name || s.reason || s.department_id).join(", ")}`
        );
      }
      message.success(
        submit
          ? `${createdIds.length} payroll${createdIds.length === 1 ? "" : "s"} generated and ${isAdminUser ? "approved" : "submitted for approval"}`
          : `${createdIds.length} payroll draft${createdIds.length === 1 ? "" : "s"} generated`
      );
      closeGenerateModal();
      queryClient.invalidateQueries({ queryKey: ["payrolls"] });
    } catch (error: any) {
      const doneMsg = createdIds.length > 0 ? ` (${createdIds.length} already created)` : "";
      message.error(
        (error?.response?.data?.message || error?.message || "Failed to generate payroll") + doneMsg
      );
    } finally {
      setIsGenerating(false);
      setGenerateProgress(null);
    }
  };

  const closeGenerateModal = () => {
    setIsGenerateModalOpen(false);
    setGenerateStep(0);
    setPreviewData(null);
    setPendingGenerateParams(null);
    setPreviewOverrides({});
    setExemptedEmployeeIds([]);
    setSelectedPreviewIds([]);
    form.resetFields();
    setPayrollMode("department");
  };

  // Pull-to-resize for the review modal — drag either side edge outward to
  // widen it, or drag the bottom edge down to make it taller. The modal
  // stays centered, so both side edges move together.
  const PREVIEW_DEFAULT_WIDTH = 1420;
  const previewModalWidth = previewWidth ?? (generateStep === 1 ? PREVIEW_DEFAULT_WIDTH : 760);
  const startPreviewResize = (e: React.MouseEvent, side: "left" | "right") => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = previewModalWidth;
    const dir = side === "right" ? 1 : -1;
    const onMove = (ev: MouseEvent) => {
      const next = Math.min(Math.max(startW + (ev.clientX - startX) * dir, 420), window.innerWidth - 24);
      setPreviewWidth(next);
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const startPreviewResizeY = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH =
      previewHeight ??
      ((e.target as HTMLElement).closest(".ant-modal-wrap")?.querySelector(".ant-modal-body")
        ?.getBoundingClientRect().height || 480);
    const onMove = (ev: MouseEvent) => {
      const next = Math.min(Math.max(startH + (ev.clientY - startY), 300), window.innerHeight - 160);
      setPreviewHeight(next);
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  // Open duplicate modal for a payroll
  const openDuplicateModal = (payroll: Payroll) => {
    setDuplicateTarget(payroll);
    const nextMonth = dayjs(payroll.period_end).add(1, "month");
    duplicateForm.setFieldsValue({
      period_label: nextMonth.format("MMMM YYYY"),
      period_start: nextMonth.startOf("month"),
      period_end: nextMonth.endOf("month"),
    });
    setIsDuplicateModalOpen(true);
  };

  const handleDuplicatePayroll = async () => {
    if (!duplicateTarget) return;
    try {
      const values = await duplicateForm.validateFields();
      duplicateMutation.mutate({
        id: duplicateTarget._id,
        params: {
          period_start: values.period_start.format("YYYY-MM-DD"),
          period_end: values.period_end.format("YYYY-MM-DD"),
          period_label: values.period_label,
        },
      });
    } catch (error) {
      console.error("Validation failed:", error);
    }
  };

  // Shared line-edit form — used by the draft line modal and the preview edit modal
  const renderLineEditForm = () => {
    const helbConfig = (deductionConfigs || []).find((c: any) => c.deduction_type === "HELB");
    const configuredCustoms = [
      ...(deductionConfigs || []).filter(
        (c: any) => c.deduction_type === "CUSTOM" && c.is_active !== false
      ),
      // HELB isn't a "CUSTOM" config, but repayments are stored in the same
      // deductions.custom bucket (see banduDeductionService) — list it here
      // too so it can be added/overridden for just this employee/period,
      // even when the employee has no helb_amount set on their record.
      ...(helbConfig && helbConfig.is_active !== false
        ? [{
            name: "HELB",
            calculation_method: "fixed",
            fixed_amount: helbConfig.fixed_amount || 0,
          }]
        : []),
    ];
    // Options = the predefined types of this kind (from payroll settings) +
    // the employee's own items — the line stores just the summed total
    const editedLine = editingLine || editingPreviewLine;
    const eid = String(editedLine?.employee_id?._id || editedLine?.employee_id || "");
    const emp =
      (typeof editedLine?.employee_id === "object" && editedLine?.employee_id) ||
      (employees || []).find((e: any) => String(e._id) === eid);
    const empAllowances: any[] = emp?.allowances || [];
    const empBenefits: any[] = emp?.benefits || [];

    const itemOptions = (kind: "allowance" | "benefit") => {
      const empItems = (kind === "allowance" ? empAllowances : empBenefits).map((it: any) => ({
        value: it.name || it.allowance_type || it.benefit_type,
        amount: Number(kind === "allowance" ? it.amount : it.value) || 0,
        // The employee item keeps a pointer to its configured type so
        // computed types (House, Motor Vehicle) can expose their basis input
        type: configuredBenefitTypes.find(
          (t) => t.key === (kind === "allowance" ? it.allowance_type : it.benefit_type)
        ),
      }));
      const typeItems = configuredBenefitTypes
        .filter((t) => t.kind === kind)
        .map((t) => ({ value: t.label, amount: Number(t.amount) || 0, type: t }));
      const seen = new Set<string>();
      return [...empItems, ...typeItems].filter((o) => {
        if (!o.value || seen.has(o.value)) return false;
        seen.add(o.value);
        return true;
      });
    };

    // Gross figure used when computing benefits like House (x% of gross) —
    // follows the salary currently entered on this line's form
    const lineBasic = Number(lineForm.getFieldValue("basic_salary")) || Number(editedLine?.basic_salary) || 0;

    // Basis (rent / asset value) a computed benefit was likely derived from —
    // lets seeded rows show their underlying input instead of just the amount.
    // No amount yet (fresh row) → undefined, so the input shows its
    // placeholder ("Asset value" / "Monthly rent") instead of a bare "0".
    const deriveBasis = (type: BenefitTypeDefault, amount: number): number | undefined => {
      if (!amount) return undefined;
      if (type.mode === "percent_of_value") {
        return type.percent ? Math.round((amount * 100) / type.percent) : undefined;
      }
      if (type.mode === "higher_of_rent_or_percent") {
        const pctAmount = Math.round((lineBasic * (type.percent || 0)) / 100);
        return amount > pctAmount ? amount : undefined;
      }
      return undefined;
    };

    const computedAmount = (type: BenefitTypeDefault, basis: number) =>
      computeBenefitAmount(
        type,
        type.mode === "percent_of_value" ? { value: basis } : { rent: basis, gross: lineBasic }
      );

    // Row editor shared by Allowances and Benefits — pick a predefined type
    // (prefills its amount) or type a custom name; rows sum into the line total
    // withDeductible adds a per-row "Deductible" flag (Benefits only)
    type ItemRow = { key: number; name: string; amount: number; basis?: number; deductible?: boolean };
    const itemsEditor = (
      title: string,
      hint: string,
      items: ItemRow[],
      setItems: (v: ItemRow[]) => void,
      options: Array<{ value: string; amount: number; type?: BenefitTypeDefault }>,
      withDeductible = false
    ) => (
      <>
        <Divider style={{ margin: "8px 0 12px" }}>
          <Text style={{ fontSize: 11, color: "#64748b", textTransform: "uppercase" }}>
            {title} — {hint}
          </Text>
        </Divider>
        {items.map((it) => {
          const optType = options.find((o) => o.value === it.name)?.type;
          const isComputed = !!optType && optType.mode !== "fixed";
          return (
          <Row key={it.key} gutter={8} align="middle" style={{ marginBottom: 8 }}>
            <Col span={(isComputed ? 8 : 14) - (withDeductible ? (isComputed ? 2 : 4) : 0)}>
              <AutoComplete
                style={{ width: "100%" }}
                allowClear
                placeholder="Pick a predefined type or type custom"
                value={it.name}
                options={[
                  { value: "__custom__", label: "＋ Custom — type your own name" },
                  ...options.map((o) => ({
                    value: o.value,
                    label: o.type && o.type.mode !== "fixed"
                      ? `${o.value} — auto-computed`
                      : `${o.value}${o.amount ? ` — KES ${o.amount.toLocaleString()}` : ""}`,
                  })),
                ]}
                getPopupContainer={(node) => node.parentElement as HTMLElement}
                filterOption={(input, option) =>
                  option?.value === "__custom__" ||
                  String(option?.value ?? "").toLowerCase().includes(input.toLowerCase())
                }
                onChange={(v) => {
                  // "＋ Custom" pseudo-option — clear the field so the typed
                  // free-text name becomes the item's name
                  if (v === "__custom__") {
                    setItems(items.map((d) => (d.key === it.key ? { ...d, name: "", amount: 0, basis: undefined } : d)));
                    return;
                  }
                  const opt = options.find((o) => o.value === v);
                  setItems(
                    items.map((d) => {
                      if (d.key !== it.key) return d;
                      // Computed types (House, Motor Vehicle) derive their
                      // amount from the basis input — prefill it right away
                      // (e.g. House defaults to x% of basic pay until rent entered)
                      if (opt?.type && opt.type.mode !== "fixed") {
                        const basis = d.basis ?? 0;
                        return { ...d, name: v, amount: computedAmount(opt.type, basis) };
                      }
                      return { ...d, name: v, amount: opt && !d.amount ? opt.amount : d.amount };
                    })
                  );
                }}
              />
            </Col>
            {isComputed && optType && (
              <Col span={withDeductible ? 6 : 7}>
                <InputNumber
                  min={0}
                  placeholder={optType.mode === "percent_of_value" ? "Asset value" : "Monthly rent"}
                  title={
                    optType.mode === "percent_of_value"
                      ? `Benefit = ${optType.percent}% of this asset value per month`
                      : `Benefit = higher of ${optType.percent}% of basic pay or the rent paid`
                  }
                  value={it.basis ?? deriveBasis(optType, it.amount)}
                  style={{ width: "100%" }}
                  addonBefore="KES"
                  onChange={(v) => {
                    const basis = Number(v) || 0;
                    setItems(
                      items.map((d) =>
                        d.key === it.key ? { ...d, basis, amount: computedAmount(optType, basis) } : d
                      )
                    );
                  }}
                />
              </Col>
            )}
            <Col span={isComputed ? (withDeductible ? 6 : 7) : 8}>
              <InputNumber
                min={0}
                placeholder="Amount"
                value={it.amount || undefined}
                style={{ width: "100%" }}
                addonBefore="KES"
                disabled={isComputed}
                onChange={(v) =>
                  setItems(items.map((d) => (d.key === it.key ? { ...d, amount: v || 0 } : d)))
                }
              />
            </Col>
            {withDeductible && (
              <Col span={4}>
                <Tooltip title="Ticked: taxed with the rest of gross pay (PAYE, SHIF, Housing Levy). Unticked: paid in full — no deductions on it (e.g. commission)">
                  <Checkbox
                    checked={!!it.deductible}
                    onChange={(e) =>
                      setItems(items.map((d) => (d.key === it.key ? { ...d, deductible: e.target.checked } : d)))
                    }
                  >
                    Deductible
                  </Checkbox>
                </Tooltip>
              </Col>
            )}
            <Col span={2}>
              <Button
                type="text"
                danger
                icon={<DeleteOutlined />}
                onClick={() => setItems(items.filter((d) => d.key !== it.key))}
              />
            </Col>
          </Row>
          );
        })}
        <Row align="middle" gutter={8} style={{ marginBottom: 8 }}>
          <Col flex="auto">
            <Button
              type="dashed"
              size="small"
              icon={<PlusOutlined />}
              onClick={() => setItems([...items, { key: Date.now(), name: "", amount: 0 }])}
              block
            >
              Add {title.replace(/s$/, "")}
            </Button>
          </Col>
          <Col>
            <Text type="secondary" style={{ fontSize: 11 }}>
              Total: KES {items.reduce((s, d) => s + (d.amount || 0), 0).toLocaleString()}
            </Text>
          </Col>
        </Row>
      </>
    );

    return (
      <Form form={lineForm} layout="vertical">
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item name="basic_salary" label="Basic Salary" rules={[{ required: true }]}>
              <InputNumber min={0} style={{ width: "100%" }} addonBefore="KES" />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="overtime_hours" label="Overtime Hours">
              <InputNumber min={0} style={{ width: "100%" }} addonAfter="hrs" />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              name="overtime_pay"
              label="Overtime Pay"
              tooltip="Only used when overtime hours are left blank"
            >
              <InputNumber min={0} style={{ width: "100%" }} addonBefore="KES" />
            </Form.Item>
          </Col>
        </Row>

        <Divider style={{ margin: "8px 0 12px" }}>
          <Text style={{ fontSize: 11, color: "#64748b", textTransform: "uppercase" }}>
            Pension & Insurance — this run only
          </Text>
        </Divider>
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item
              name="pension_contribution"
              label="Pension Contribution (Monthly)"
              tooltip="Pre-tax deduction — only the first KES 20,000/month is deductible. Defaults to the employee's own record; overriding it here applies to this payroll run only."
            >
              <InputNumber min={0} style={{ width: "100%" }} addonBefore="KES" placeholder="From employee record" />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              name="has_insurance_policy"
              label="Insurance Policy"
              tooltip="Life/education/health policy premiums attract 15% PAYE relief, capped at KES 5,000/month"
            >
              <Select
                allowClear
                placeholder="From employee record"
                onChange={(v) => setLineHasInsurance(!!v)}
                options={[
                  { value: true, label: "Yes" },
                  { value: false, label: "No" },
                ]}
              />
            </Form.Item>
          </Col>
        </Row>
        {lineHasInsurance && (
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item name={["insurance_policy", "provider"]} label="Insurance Provider">
                <Input placeholder="e.g., Britam, Jubilee, APA" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name={["insurance_policy", "policy_number"]} label="Policy Number">
                <Input placeholder="Policy number" />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name={["insurance_policy", "start_date"]} label="Contribution Start Date">
                <DatePicker style={{ width: "100%" }} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name={["insurance_policy", "contribution_amount"]} label="Contribution Amount">
                <InputNumber min={0} style={{ width: "100%" }} addonBefore="KES" />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item
                name={["insurance_policy", "frequency"]}
                label="Contribution Frequency"
                initialValue="monthly"
              >
                <Select
                  options={[
                    { value: "monthly", label: "Monthly" },
                    { value: "quarterly", label: "Quarterly" },
                    { value: "semi_annually", label: "Semi-Annually" },
                    { value: "annually", label: "Annually" },
                  ]}
                />
              </Form.Item>
            </Col>
          </Row>
        )}

        {itemsEditor(
          "Allowances",
          "pick predefined types — multiple allowed",
          lineAllowanceItems,
          setLineAllowanceItems,
          itemOptions("allowance")
        )}
        {itemsEditor(
          "Benefits",
          "pick predefined types — multiple allowed",
          lineBenefitItems,
          setLineBenefitItems,
          itemOptions("benefit"),
          true
        )}

        <Divider style={{ margin: "8px 0 12px" }}>
          <Text style={{ fontSize: 11, color: "#64748b", textTransform: "uppercase" }}>
            Custom Deductions — loans, advances, union dues…
          </Text>
        </Divider>

        {lineCustomDeductions.map((ded) => (
          <Row key={ded.key} gutter={8} style={{ marginBottom: 8 }}>
            <Col span={14}>
              <AutoComplete
                style={{ width: "100%" }}
                allowClear
                placeholder="Pick configured or type custom"
                value={ded.name}
                options={[
                  { value: "__custom__", label: "＋ Custom — type your own name" },
                  ...configuredCustoms.map((c: any) => ({ value: c.name })),
                ]}
                getPopupContainer={(node) => node.parentElement as HTMLElement}
                filterOption={(input, option) =>
                  option?.value === "__custom__" ||
                  String(option?.value ?? "").toLowerCase().includes(input.toLowerCase())
                }
                onChange={(v) => {
                  // "＋ Custom" pseudo-option — clear the field so the typed
                  // free-text name becomes the deduction's name
                  if (v === "__custom__") {
                    setLineCustomDeductions(
                      lineCustomDeductions.map((d) => (d.key === ded.key ? { ...d, name: "" } : d))
                    );
                    return;
                  }
                  const cfg = configuredCustoms.find((c: any) => c.name === v);
                  setLineCustomDeductions(
                    lineCustomDeductions.map((d) =>
                      d.key === ded.key
                        ? {
                            ...d,
                            name: v,
                            // Prefill the configured amount for known deductions (e.g. a loan)
                            amount:
                              cfg && !d.amount
                                ? cfg.calculation_method === "percentage"
                                  ? 0
                                  : cfg.fixed_amount || 0
                                : d.amount,
                          }
                        : d
                    )
                  );
                }}
              />
            </Col>
            <Col span={8}>
              <InputNumber
                min={0}
                placeholder="Amount"
                value={ded.amount || undefined}
                style={{ width: "100%" }}
                addonBefore="KES"
                onChange={(v) =>
                  setLineCustomDeductions(
                    lineCustomDeductions.map((d) => (d.key === ded.key ? { ...d, amount: v || 0 } : d))
                  )
                }
              />
            </Col>
            <Col span={2}>
              <Button
                type="text"
                danger
                icon={<DeleteOutlined />}
                onClick={() => setLineCustomDeductions(lineCustomDeductions.filter((d) => d.key !== ded.key))}
              />
            </Col>
          </Row>
        ))}
        <Button
          type="dashed"
          size="small"
          icon={<PlusOutlined />}
          onClick={() =>
            setLineCustomDeductions([...lineCustomDeductions, { key: Date.now(), name: "", amount: 0 }])
          }
          block
        >
          Add Custom Deduction
        </Button>
      </Form>
    );
  };

  // Seed item rows from the employee's configured items — only when their sum
  // equals the stored line value. Otherwise the amount was adjusted manually
  // and we can't map it back, so it's kept as a single "Other" row.
  const presetItems = (items: any[], amountField: "amount" | "value", storedTotal: number) => {
    const rows = (items || []).map((it, i) => ({
      key: i,
      name: it.name || it.allowance_type || it.benefit_type || "",
      amount: Number(it[amountField]) || 0,
      basis: it.basis ?? it.basis_value,
      // Items saved before the flag existed were taxed — keep them deductible
      deductible: it.deductible !== false,
    }));
    const sum = rows.reduce((s, it) => s + it.amount, 0);
    // Stored total larger than the named items — keep the leftover as a
    // generic "Other" row so the amount is editable instead of dropped
    const residual = Math.round(((storedTotal || 0) - sum) * 100) / 100;
    if (residual > 0) rows.push({ key: rows.length, name: "Other", amount: residual, basis: undefined, deductible: true });
    return rows;
  };

  // Payrolls whose lines can still take a salary change — not once processed
  // or paid, when accounting entries are posted for their totals
  const SALARY_EDITABLE = ["draft", "pending_approval", "approved"];
  const canEditLineSalary = (payroll: any) =>
    canUpdatePayroll && SALARY_EDITABLE.includes(payroll?.status) && !payroll?.journal_entry_id;

  // Edit salary from a saved payroll — "current" is the salary this period ran with
  const openLineSalary = (payroll: any, line: any) => {
    const emp = line.employee_id || {};
    setLineSalaryTarget({
      payroll,
      lineId: line._id,
      employee: {
        id: emp._id || line.employee_id,
        name: emp.user_id?.fullname || emp.fullname || line.fullname || emp.employee_number || "Employee",
        basic_salary: Number(line.basic_salary) || 0,
        salary_type: emp.salary_type,
      },
    });
  };

  const handleLineSalaryUpdated = async (employeeId: string) => {
    const payrollId = lineSalaryTarget?.payroll?._id;
    setLineSalaryTarget(null);
    queryClient.invalidateQueries({ queryKey: ["payrolls"] });
    queryClient.invalidateQueries({ queryKey: ["employees"] });
    queryClient.invalidateQueries({ queryKey: ["salary-progress", employeeId] });
    queryClient.invalidateQueries({ queryKey: ["payslips"] });
    // Refresh the open payroll so its line and totals show the new pay
    if (selectedPayroll && selectedPayroll._id === payrollId) {
      const fresh = await getPayrollById(payrollId);
      setSelectedPayroll(fresh?.data || selectedPayroll);
    }
  };

  // Open line edit modal (draft payrolls)
  const openLineModal = (line: any) => {
    setEditingLine(line);
    const emp = line.employee_id;
    lineForm.setFieldsValue({
      basic_salary: line.basic_salary,
      overtime_hours: line.overtime_hours,
      overtime_pay: line.overtime_pay,
      pension_contribution: emp?.pension_contribution,
      has_insurance_policy: !!emp?.has_insurance_policy,
      insurance_policy: emp?.insurance_policy
        ? { ...emp.insurance_policy, start_date: emp.insurance_policy.start_date ? dayjs(emp.insurance_policy.start_date) : null }
        : undefined,
    });
    setLineHasInsurance(!!emp?.has_insurance_policy);
    // Prefer the itemized lists saved on the line — they reflect edits,
    // while the employee record may have changed since generation
    setLineAllowanceItems(presetItems(line.allowance_items ?? line.employee_id?.allowances ?? [], "amount", line.allowances));
    setLineBenefitItems(presetItems(line.benefit_items ?? line.employee_id?.benefits ?? [], "value", line.benefits));
    setLineCustomDeductions(
      (line.deductions?.custom || []).map((c: any, i: number) => ({
        key: i,
        name: c.name,
        amount: c.amount,
      }))
    );
    setIsLineModalOpen(true);
  };

  const handleSaveLine = async () => {
    if (!selectedPayroll || !editingLine) return;
    try {
      const values = await lineForm.validateFields();
      updateLineMutation.mutate({
        payrollId: selectedPayroll._id,
        payload: {
          line_id: editingLine._id,
          adjustments: {
            basic_salary: values.basic_salary,
            allowances: lineAllowanceItems.reduce((s, d) => s + (d.amount || 0), 0),
            benefits: lineBenefitItems.reduce((s, d) => s + (d.amount || 0), 0),
            // Itemized lists so the line keeps the item names — the muster
            // roll turns these into one column per name
            allowance_items: lineAllowanceItems
              .filter((d) => d.name && d.amount > 0)
              .map(({ name, amount }) => ({ name, amount })),
            benefit_items: lineBenefitItems
              .filter((d) => d.name && d.amount > 0)
              .map(({ name, amount, deductible }) => ({ name, value: amount, deductible: !!deductible })),
            overtime_hours: values.overtime_hours,
            overtime_pay: values.overtime_pay,
            custom_deductions: lineCustomDeductions
              .filter((d) => d.name && d.amount > 0)
              .map(({ name, amount }) => ({ name, amount })),
            pension_contribution: values.pension_contribution || 0,
            has_insurance_policy: !!values.has_insurance_policy,
            insurance_policy: values.has_insurance_policy
              ? {
                  ...values.insurance_policy,
                  start_date:
                    values.insurance_policy?.start_date && dayjs.isDayjs(values.insurance_policy.start_date)
                      ? values.insurance_policy.start_date.toISOString()
                      : values.insurance_policy?.start_date,
                }
              : undefined,
          },
        },
      });
    } catch (error) {
      console.error("Validation failed:", error);
    }
  };

  // Open preview-line edit modal — overrides are recomputed server-side
  const openPreviewLineModal = (line: any) => {
    const employeeId = String(line.employee_id?._id || line.employee_id);
    const existing = previewOverrides[employeeId];
    setEditingPreviewLine(line);
    // Preview lines carry the bare employee id — resolve the full employee
    // from the fetched list to get its configured allowance/benefit items
    const emp = (employees || []).find((e: any) => String(e._id) === employeeId);
    const existingInsurance = existing?.has_insurance_policy !== undefined ? existing.has_insurance_policy : !!emp?.has_insurance_policy;
    lineForm.setFieldsValue({
      basic_salary: existing?.basic_salary ?? line.basic_salary,
      overtime_hours: existing?.overtime_hours ?? line.overtime_hours,
      overtime_pay: existing?.overtime_pay ?? line.overtime_pay,
      pension_contribution: existing?.pension_contribution ?? emp?.pension_contribution,
      has_insurance_policy: existingInsurance,
      insurance_policy: (() => {
        const p = existing?.insurance_policy ?? emp?.insurance_policy;
        return p ? { ...p, start_date: p.start_date ? dayjs(p.start_date) : null } : undefined;
      })(),
    });
    setLineHasInsurance(!!existingInsurance);
    setLineAllowanceItems(
      presetItems(line.allowance_items ?? emp?.allowances ?? [], "amount", existing?.allowances ?? line.allowances)
    );
    setLineBenefitItems(
      presetItems(line.benefit_items ?? emp?.benefits ?? [], "value", existing?.benefits ?? line.benefits)
    );
    setLineCustomDeductions(
      (existing?.custom_deductions || line.deductions?.custom || []).map((c: any, i: number) => ({
        key: i,
        name: c.name,
        amount: c.amount,
      }))
    );
    setIsPreviewLineModalOpen(true);
  };

  // Review step → Update salary for one employee
  const openSalaryUpdate = (line: any) => {
    const employeeId = String(line.employee_id?._id || line.employee_id);
    const emp = (employees || []).find((e: any) => String(e._id) === employeeId);
    setSalaryTarget({
      id: employeeId,
      name: line.employee_id?.user_id?.fullname || line.employee_id?.fullname || line.fullname
        || emp?.user_id?.fullname || line.employee_number || "Employee",
      // The record's basic (a net-salary line shows the grossed-up figure)
      basic_salary: Number(emp?.basic_salary ?? line.basic_salary) || 0,
      currency: emp?.currency,
      salary_type: emp?.salary_type,
    });
  };

  const handleSalaryUpdated = async (employeeId: string) => {
    setSalaryTarget(null);
    // A basic-salary override for this run would hide the new salary
    let overrides = previewOverrides;
    if (overrides[employeeId]?.basic_salary !== undefined) {
      const rest = { ...overrides[employeeId] };
      delete rest.basic_salary;
      overrides = { ...overrides, [employeeId]: rest };
      setPreviewOverrides(overrides);
    }
    queryClient.invalidateQueries({ queryKey: ["employees"] });
    queryClient.invalidateQueries({ queryKey: ["salary-progress", employeeId] });
    if (pendingGenerateParams) {
      await runPreview({ ...pendingGenerateParams, overrides });
      message.success("Preview updated with the new salary");
    }
  };

  const handleSavePreviewLine = async () => {
    if (!editingPreviewLine || !pendingGenerateParams) return;
    try {
      const values = await lineForm.validateFields();
      const employeeId = String(editingPreviewLine.employee_id?._id || editingPreviewLine.employee_id);
      const overrides = {
        ...previewOverrides,
        [employeeId]: {
          basic_salary: values.basic_salary,
          allowances: lineAllowanceItems.reduce((s, d) => s + (d.amount || 0), 0),
          benefits: lineBenefitItems.reduce((s, d) => s + (d.amount || 0), 0),
          allowance_items: lineAllowanceItems
            .filter((d) => d.name && d.amount > 0)
            .map(({ name, amount }) => ({ name, amount })),
          benefit_items: lineBenefitItems
            .filter((d) => d.name && d.amount > 0)
            .map(({ name, amount, deductible }) => ({ name, value: amount, deductible: !!deductible })),
          overtime_hours: values.overtime_hours,
          overtime_pay: values.overtime_pay,
          custom_deductions: lineCustomDeductions
            .filter((d) => d.name && d.amount > 0)
            .map(({ name, amount }) => ({ name, amount })),
          pension_contribution: values.pension_contribution || 0,
          has_insurance_policy: !!values.has_insurance_policy,
          insurance_policy: values.has_insurance_policy
            ? {
                ...values.insurance_policy,
                start_date:
                  values.insurance_policy?.start_date && dayjs.isDayjs(values.insurance_policy.start_date)
                    ? values.insurance_policy.start_date.toISOString()
                    : values.insurance_policy?.start_date,
              }
            : undefined,
        },
      };
      setPreviewOverrides(overrides);
      setIsPreviewLineModalOpen(false);
      setEditingPreviewLine(null);
      lineForm.resetFields();
      setLineAllowanceItems([]);
      setLineBenefitItems([]);
      setLineCustomDeductions([]);
      setLineHasInsurance(false);
      // Re-run the preview so statutory deductions recompute on the new figures
      await runPreview({ ...pendingGenerateParams, overrides });
      message.success("Preview updated with your changes");
    } catch (error) {
      console.error("Validation failed:", error);
    }
  };

  // View payroll details
  const handleViewDetails = (payroll: Payroll) => {
    setSelectedPayroll(payroll);
    setIsDetailDrawerOpen(true);
  };

  // Table columns
  const columns = [
    {
      title: "Payroll ID",
      dataIndex: "payroll_id",
      key: "payroll_id",
      render: (id: string, record: Payroll) => (
        <Space size={6}>
          <Text style={{ fontSize: 12 }}>{id}</Text>
          {record.supplementary_of && (
            <Tooltip title="Supplementary run — employees added after the main payroll">
              <Tag color="blue" style={{ fontSize: 10, margin: 0 }}>Supp.</Tag>
            </Tooltip>
          )}
        </Space>
      ),
    },
    {
      title: "Period",
      key: "period",
      render: (_: any, record: Payroll) => (
        <Text style={{ fontSize: 12 }}>
          {dayjs(record.period_start).format("MMM D")} - {dayjs(record.period_end).format("MMM D, YYYY")}
        </Text>
      ),
    },
    {
      title: "Department",
      dataIndex: ["department_id", "name"],
      key: "department",
      render: (name: string) => <Text style={{ fontSize: 12 }}>{name}</Text>,
    },
    {
      title: "Gross",
      dataIndex: "total_gross",
      key: "total_gross",
      align: "right" as const,
      render: (amount: number) => (
        <Text style={{ fontSize: 12, fontWeight: 500 }}>
          KES {fmtTableMoney(amount)}
        </Text>
      ),
    },
    ...[
      { title: "PAYE", field: "total_paye" },
      { title: "NSSF", field: "total_nssf" },
      { title: "S.H.I.F.", field: "total_nhif" },
      { title: "Housing Levy", field: "total_housing_levy" },
      { title: "WHT", field: "total_withholding_tax" },
      { title: "NITA (Employer)", field: "total_nita" },
      { title: "Other", field: "total_custom_deductions" },
    ].map(({ title, field }) => ({
      title,
      dataIndex: field,
      key: field,
      align: "right" as const,
      render: (amount: number) => (
        <Text style={{ fontSize: 12, color: "#ef4444" }}>
          {fmtTableMoney(amount)}
        </Text>
      ),
    })),
    {
      title: "Net Pay",
      dataIndex: "total_net",
      key: "total_net",
      align: "right" as const,
      render: (amount: number) => (
        <Text style={{ fontSize: 12, fontWeight: 500, color: "#10b981" }}>
          KES {fmtTableMoney(amount)}
        </Text>
      ),
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (status: string, record: Payroll) => {
        const config = STATUS_CONFIG[status] || { color: "default", label: status };
        return (
          <Space size={4}>
            <Tag color={config.color}>{config.label}</Tag>
            {status === "draft" && record.rejection_reason && (
              <Tooltip title={`Rejected: ${record.rejection_reason}`}>
                <Tag color="red">Rejected</Tag>
              </Tooltip>
            )}
            {record.payslips_generated && (
              <Tooltip title={`Payslips generated${record.payslips_generated_at ? ` on ${dayjs(record.payslips_generated_at).format("DD MMM YYYY HH:mm")}` : ""}`}>
                <Tag color="cyan" icon={<FileTextOutlined />}>Payslips</Tag>
              </Tooltip>
            )}
          </Space>
        );
      },
    },
    {
      title: "",
      key: "actions",
      width: 48,
      align: "center" as const,
      render: (_: any, record: Payroll) => {
        const confirmThen = (title: string, onOk: () => void, danger = false) => () =>
          Modal.confirm({
            title,
            content: danger ? "This action cannot be undone." : "Do you want to continue?",
            okText: danger ? "Delete" : "Confirm",
            okButtonProps: danger ? { danger: true } : undefined,
            onOk,
          });

        const items: any[] = [
          {
            key: "view",
            label: "View",
            icon: <EyeOutlined />,
            onClick: () => handleViewDetails(record),
          },
        ];
        if (canGenerate) {
          items.push({
            key: "duplicate",
            label: "Duplicate",
            icon: <CopyOutlined />,
            onClick: () => openDuplicateModal(record),
          });
        }

        if (record.status === "draft" && canUpdatePayroll) {
          items.push({
            key: "edit",
            label: "Edit Lines",
            icon: <EditOutlined />,
            onClick: () => handleViewDetails(record),
          });
          items.push({
            key: "submit",
            label: isAdminUser ? "Submit & Approve" : "Submit for Approval",
            icon: <SendOutlined />,
            onClick: confirmThen(
              isAdminUser
                ? "Submit and approve this payroll? (admin submissions skip pending approval)"
                : "Submit this payroll for approval?",
              () => submitForApprovalMutation.mutate(record._id)
            ),
          });
        }
        if (record.status === "pending_approval" && canApprovePayroll) {
          items.push({
            key: "approve",
            label: "Approve",
            icon: <CheckCircleOutlined />,
            onClick: confirmThen("Approve this payroll?", () =>
              approveMutation.mutate(record._id)
            ),
          });
          items.push({
            key: "reject",
            label: "Reject to Drafts",
            icon: <CloseCircleOutlined />,
            danger: true,
            onClick: () => handleRejectPayroll(record),
          });
        }
        if (["approved", "processed"].includes(record.status) && canApprovePayroll) {
          items.push({
            key: "revert",
            label: "Return to Drafts",
            icon: <CloseCircleOutlined />,
            danger: true,
            onClick: () => handleRejectPayroll(record),
          });
        }
        if (record.status === "approved" && canProcessPayroll) {
          items.push({
            key: "process",
            label: "Process",
            icon: <SendOutlined />,
            onClick: confirmThen("Process this payroll? (posts accrual to accounting)", () =>
              processMutation.mutate(record._id)
            ),
          });
        }
        if ((record.status === "approved" || record.status === "processed") && canProcessPayroll) {
          items.push({
            key: "paid",
            label: "Mark Paid",
            icon: <PayCircleOutlined />,
            onClick: () => handleMarkPaid(record),
          });
        }
        if (record.status === "paid" && canProcessPayroll) {
          items.push({
            key: "unpaid",
            label: "Mark Unpaid",
            icon: <RollbackOutlined />,
            danger: true,
            onClick: () => confirmMarkUnpaid([record._id]),
          });
        }
        if (["approved", "processed", "paid"].includes(record.status) && canGeneratePayslips) {
          items.push({
            key: "payslips",
            label: "Generate Payslips",
            icon: <FileTextOutlined />,
            onClick: confirmThen("Generate payslips for all employees?", () =>
              generateBatchPayslipsMutation.mutate(record._id)
            ),
          });
        }

        if (canDeletePayroll) {
          items.push({ type: "divider" });
          items.push({
            key: "delete",
            label: "Delete",
            icon: <DeleteOutlined />,
            danger: true,
            onClick: confirmThen(
              "Delete payroll?",
              () => deleteMutation.mutate(record._id),
              true
            ),
          });
        }

        return (
          <div onClick={(e) => e.stopPropagation()}>
            <Dropdown menu={{ items }} trigger={["click"]} placement="bottomRight">
              <Button type="text" size="small" icon={<MoreOutlined />} />
            </Dropdown>
          </div>
        );
      },
    },
  ];

  // Which bulk actions apply to the current selection — branches view selects
  // payrolls directly; employees view selects lines and the parent payrolls
  // are used only to check status (approve/delete/submit act on the selected
  // employee lines themselves, not the whole payroll).
  const selectedPayrolls =
    payrollView === "branches"
      ? filteredPayrolls.filter((p: Payroll) => selectedPayrollIds.includes(p._id))
      : Array.from(
          new Map(
            employeeRows
              .filter((l: any) => selectedLineKeys.includes(lineKey(l)))
              .map((l: any) => [l._payroll._id, l._payroll])
          ).values()
        );
  const allSelectedStatus = (...statuses: string[]) =>
    selectedPayrolls.length > 0 && selectedPayrolls.every((p: Payroll) => statuses.includes(p.status));
  const allSelectedPending = allSelectedStatus("pending_approval");
  const allSelectedRevertible = allSelectedStatus("pending_approval", "approved", "processed");
  const allSelectedDraft = allSelectedStatus("draft");
  const allSelectedProcessable = allSelectedStatus("approved");
  const allSelectedPayable = allSelectedStatus("approved", "processed");
  const allSelectedPaid = allSelectedStatus("paid");
  const allSelectedPayslipable = allSelectedStatus("approved", "processed", "paid");
  // Admins may delete at any step in either view — in Employees view a full
  // selection on a processed/paid payroll deletes the whole payroll (posted
  // accounting entries get reversed), while a partial selection is rejected
  // by the backend with an explanatory error. Non-admins stay limited to
  // un-posted payrolls.
  const allSelectedDeletable =
    isAdminUser || allSelectedStatus("draft", "pending_approval", "approved", "void");

  return (
    <div style={{ padding: isMobile ? 12 : 24 }}>
      {/* ── Header ── */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 24,
          flexWrap: "wrap",
          gap: 16,
        }}
      >
        <Space align="center">
          <div
            style={{
              background: `${primaryColor}15`,
              borderRadius: 10,
              padding: "8px 10px",
              color: primaryColor,
              fontSize: 20,
            }}
          >
            <DollarOutlined />
          </div>
          <div>
            <Title level={4} style={{ margin: 0 }}>
              Payroll Management
            </Title>
            <Text style={{ fontSize: 12, color: "#64748b" }}>
              Generate, approve, and process payroll
            </Text>
          </div>
        </Space>

        <Space wrap>
          <Select
            value={filterDept}
            onChange={setFilterDept}
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="All departments"
            style={{ width: 180 }}
            options={departments.map((d: any) => ({
              value: d._id,
              label: d.code ? `${d.name} (${d.code})` : d.name,
            }))}
          />
          <Tooltip title="Show only employees with any of these allowances, benefits or deductions (e.g. HELB, House Allowance)">
            <Select
              mode="multiple"
              value={filterPayItems}
              onChange={(v) => { setFilterPayItems(v); setSelectedPayrollIds([]); setSelectedLineKeys([]); }}
              allowClear
              showSearch
              optionFilterProp="label"
              maxTagCount="responsive"
              placeholder="All pay items"
              notFoundContent="No allowances, benefits or deductions in these payrolls"
              style={{ width: 240 }}
              options={payItemOptions}
            />
          </Tooltip>
          <Select
            value={filterMonth}
            onChange={setFilterMonth}
            allowClear
            placeholder="All months"
            style={{ width: 130 }}
            options={[
              "January", "February", "March", "April", "May", "June",
              "July", "August", "September", "October", "November", "December",
            ].map((label, i) => ({ value: i + 1, label }))}
          />
          <Select
            value={filterYear}
            onChange={setFilterYear}
            allowClear
            placeholder="All years"
            style={{ width: 110 }}
            options={[0, 1, 2, 3].map((offset) => {
              const y = new Date().getFullYear() - offset;
              return { value: y, label: `${y}` };
            })}
          />
          {canExportPayroll && (
            <Dropdown
              menu={{
                items: [
                  {
                    key: "roundoff",
                    label: "Round off amounts (whole KES)",
                    icon: roundOff ? <CheckCircleOutlined style={{ color: "#10b981" }} /> : <span style={{ display: "inline-block", width: 14 }} />,
                    onClick: () => setRoundOff((v) => !v),
                  },
                  exportTemplateMenuItem(exportTemplate, setExportTemplate),
                  { type: "divider" },
                  {
                    key: "excel",
                    label: `Export to Excel${roundOff ? " — rounded" : ""} (${filteredPayrolls.length} payroll${filteredPayrolls.length === 1 ? "" : "s"})`,
                    icon: <FileExcelOutlined />,
                    children: [
                      {
                        key: "excel-default",
                        label: "Default header",
                        onClick: () => exportPayrollsToExcel(exportPayrolls, { rounded: roundOff }),
                      },
                      {
                        key: "excel-company",
                        label: "Company name header",
                        onClick: () => exportPayrollsToExcel(exportPayrolls, { rounded: roundOff, headerMode: "company" }),
                      },
                      {
                        key: "excel-dept",
                        label: "Department name header",
                        onClick: () => exportPayrollsToExcel(exportPayrolls, { rounded: roundOff, headerMode: "department" }),
                      },
                    ],
                  },
                  {
                    key: "pdf",
                    label: `Export to PDF${roundOff ? " — rounded" : ""} (${filteredPayrolls.length} payroll${filteredPayrolls.length === 1 ? "" : "s"})`,
                    icon: <FilePdfOutlined />,
                    children: [
                      {
                        key: "pdf-default",
                        label: "Default header",
                        onClick: () => exportPayrollsToPDF(exportPayrolls, { rounded: roundOff }),
                      },
                      {
                        key: "pdf-company",
                        label: "Company name header",
                        onClick: () => exportPayrollsToPDF(exportPayrolls, { rounded: roundOff, headerMode: "company" }),
                      },
                      {
                        key: "pdf-dept",
                        label: "Department name header",
                        onClick: () => exportPayrollsToPDF(exportPayrolls, { rounded: roundOff, headerMode: "department" }),
                      },
                    ],
                  },
                ],
              }}
              trigger={["click"]}
              disabled={filteredPayrolls.length === 0 || activeTab === "deductions"}
            >
              <Button icon={<DownloadOutlined />} disabled={filteredPayrolls.length === 0 || activeTab === "deductions"}>
                Export
              </Button>
            </Dropdown>
          )}
          <Button
            icon={<ReloadOutlined />}
            onClick={() => queryClient.invalidateQueries({ queryKey: ["payrolls"] })}
            loading={isLoading}
          >
            Refresh
          </Button>
          {canGenerate && (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => {
                setGenerateStep(0);
                setPreviewData(null);
                setPendingGenerateParams(null);
                setPayrollMode("department");
                setIsGenerateModalOpen(true);
              }}
            >
              Generate Payroll
            </Button>
          )}
        </Space>
      </div>

      {/* ── Tabs ── */}
      <Tabs activeKey={activeTab} onChange={(k) => { setActiveTab(k); setSelectedPayrollIds([]); setSelectedLineKeys([]); }}>
        {[
          { key: "draft", label: "Draft", icon: <FileTextOutlined />, color: "#64748b", countTitle: "Draft Payrolls" },
          { key: "pending_approval", label: "Pending Approval", icon: <ClockCircleOutlined />, color: "#f59e0b", countTitle: "Pending Approval" },
          { key: "approved", label: "Approved", icon: <CheckCircleOutlined />, color: "#10b981", countTitle: "Approved Payrolls" },
          { key: "processed", label: "Processed", icon: <SendOutlined />, color: "#3b82f6", countTitle: "Processed Payrolls" },
          { key: "paid", label: "Paid", icon: <DollarOutlined />, color: "#22c55e", countTitle: "Paid Payrolls" },
        ].map((tab) => (
          <Tabs.TabPane
            key={tab.key}
            tab={
              <Space size={6}>
                {tab.icon}
                {tab.label}
                <span
                  style={{
                    background: `${tab.color}18`,
                    color: tab.color,
                    borderRadius: 10,
                    fontSize: 11,
                    fontWeight: 700,
                    padding: "1px 8px",
                  }}
                >
                  {deptFilteredPayrolls.filter((p: Payroll) => (TAB_STATUS_MAP[tab.key] || [tab.key]).includes(p.status)).length}
                </span>
              </Space>
            }
          >
            {/* ── Summary Stats ── */}
            <Row gutter={12} style={{ marginBottom: 16 }}>
              <Col xs={24} sm={12} md={6}>
                <StatCard
                  title={tab.countTitle}
                  value={filteredPayrolls.length}
                  icon={tab.icon}
                  color={tab.color}
                />
              </Col>
              <Col xs={24} sm={12} md={6}>
                <StatCard
                  title="Total Gross"
                  value={`KES ${statTotals.gross.toLocaleString()}`}
                  icon={<DollarOutlined />}
                  color="#3b82f6"
                />
              </Col>
              <Col xs={24} sm={12} md={6}>
                <StatCard
                  title="Total Net"
                  value={`KES ${statTotals.net.toLocaleString()}`}
                  icon={<CheckCircleOutlined />}
                  color="#10b981"
                />
              </Col>
              <Col xs={24} sm={12} md={6}>
                <StatCard
                  title="Total Deductions"
                  value={`KES ${statTotals.deductions.toLocaleString()}`}
                  icon={<DeleteOutlined />}
                  color="#ef4444"
                />
              </Col>
            </Row>

            {/* ── Payroll Table ── */}
            <div style={{ ...cardStyle, overflow: "hidden" }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "8px 12px",
                  borderBottom: "1px solid #f1f5f9",
                }}
              >
                <Text style={{ fontSize: 12, color: "#64748b" }}>
                  {payrollView === "employees"
                    ? `${employeeRows.length} employee line(s)`
                    : `${filteredPayrolls.length} payroll(s)`}
                </Text>
                <Space size={12}>
                  <Tooltip title="Show amounts rounded off to whole shillings — also applies to muster roll exports">
                    <div
                      role="switch"
                      aria-checked={roundOff}
                      onClick={() => setRoundOff((v) => !v)}
                      style={{
                        position: "relative",
                        display: "inline-flex",
                        alignItems: "center",
                        height: 26,
                        width: 104,
                        borderRadius: 999,
                        cursor: "pointer",
                        userSelect: "none",
                        background: roundOff ? primaryColor : "#e2e8f0",
                        transition: "background 0.25s ease",
                      }}
                    >
                      <span
                        style={{
                          position: "absolute",
                          top: 3,
                          left: 3,
                          width: 20,
                          height: 20,
                          borderRadius: "50%",
                          background: "#fff",
                          boxShadow: "0 1px 3px rgba(15, 23, 42, 0.35)",
                          transform: roundOff ? "translateX(78px)" : "translateX(0)",
                          transition: "transform 0.25s ease",
                        }}
                      />
                      <span
                        style={{
                          flex: 1,
                          textAlign: roundOff ? "left" : "right",
                          padding: roundOff ? "0 10px 0 12px" : "0 12px 0 10px",
                          fontSize: 12,
                          fontWeight: 600,
                          letterSpacing: 0.2,
                          color: roundOff ? "#fff" : "#64748b",
                          transition: "color 0.25s ease",
                        }}
                      >
                        Rounded
                      </span>
                    </div>
                  </Tooltip>
                  <Segmented
                    size="small"
                    value={payrollView}
                    onChange={(v) => {
                      setPayrollView(v as "employees" | "branches");
                      setSelectedPayrollIds([]);
                      setSelectedLineKeys([]);
                    }}
                    options={[
                      { label: "Employees", value: "employees" },
                      { label: "Departments", value: "branches" },
                    ]}
                  />
                </Space>
              </div>
              {(selectedPayrollIds.length > 0 || selectedLineKeys.length > 0) && (
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 8,
                    padding: "8px 12px",
                    background: "#f8fafc",
                    borderBottom: "1px solid #e2e8f0",
                  }}
                >
                  <Text style={{ fontSize: 12 }}>
                    <Text strong style={{ fontSize: 12 }}>
                      {payrollView === "branches" ? selectedPayrollIds.length : selectedLineKeys.length}
                    </Text>
                    {payrollView === "branches" ? " payroll(s) selected" : " employee line(s) selected"}
                    {payrollView === "employees" && (() => {
                      const selLines = employeeRows.filter((l: any) => selectedLineKeys.includes(lineKey(l)));
                      const selGross = selLines.reduce((s: number, l: any) => s + (l.gross_salary || 0), 0);
                      const selDeductions = selLines.reduce((s: number, l: any) => s + (l.deductions?.total || 0), 0);
                      const selNet = selLines.reduce((s: number, l: any) => s + (l.net_pay || 0), 0);
                      return ` — Gross KES ${fmtTableMoney(selGross)} · Deductions KES ${fmtTableMoney(selDeductions)} · Net KES ${fmtTableMoney(selNet)}`;
                    })()}
                  </Text>
                  <Space size={8} wrap>
                    {allSelectedPending && canApprovePayroll && (
                      <Button
                        size="small"
                        type="primary"
                        icon={<CheckCircleOutlined />}
                        loading={bulkBusy}
                        onClick={() =>
                          Modal.confirm({
                            title:
                              payrollView === "employees"
                                ? `Approve ${selectedLineKeys.length} selected employee(s)?`
                                : `Approve ${selectedPayrolls.length} payroll(s)?`,
                            content:
                              payrollView === "employees"
                                ? "Only the selected employees will be approved — if their payroll has other employees, those will be split into their own payroll and left untouched."
                                : undefined,
                            onOk: () =>
                              payrollView === "employees"
                                ? runLineBulk("approve")
                                : runBulk("Approve", approvePayrollRequest),
                          })
                        }
                      >
                        Approve
                      </Button>
                    )}
                    {(payrollView === "employees"
                      ? allSelectedStatus("pending_approval", "approved")
                      : allSelectedRevertible) &&
                      canApprovePayroll && (
                        <Button
                          size="small"
                          danger
                          icon={<CloseCircleOutlined />}
                          loading={bulkBusy}
                          onClick={() =>
                            payrollView === "employees"
                              ? Modal.confirm({
                                  title: `Return ${selectedLineKeys.length} selected employee(s) to drafts?`,
                                  content:
                                    "Only the selected employees will be reverted — if their payroll has other employees, those stay approved and untouched. The reverted employee(s) land in a new draft payroll you can amend and re-approve individually.",
                                  okText: "Return to Drafts",
                                  okButtonProps: { danger: true },
                                  onOk: () => runLineBulk("revert"),
                                })
                              : handleBulkReject()
                          }
                        >
                          Return to Drafts
                        </Button>
                      )}
                    {allSelectedDraft && canUpdatePayroll && (
                      <Button
                        size="small"
                        type="primary"
                        icon={<SendOutlined />}
                        loading={bulkBusy}
                        onClick={() =>
                          Modal.confirm({
                            title:
                              payrollView === "employees"
                                ? `Submit ${selectedLineKeys.length} selected employee(s)${isAdminUser ? " and approve" : " for approval"}?`
                                : `Submit ${selectedPayrolls.length} payroll(s) ${isAdminUser ? "— they will be auto-approved" : "for approval"}?`,
                            onOk: () =>
                              payrollView === "employees"
                                ? runLineBulk("submit")
                                : runBulk("Submit for approval", submitPayrollForApproval),
                          })
                        }
                      >
                        {isAdminUser ? "Submit & Approve" : "Submit for Approval"}
                      </Button>
                    )}
                    {allSelectedProcessable && canProcessPayroll && (
                      <Button
                        size="small"
                        icon={<SendOutlined />}
                        loading={bulkBusy}
                        onClick={() =>
                          Modal.confirm({
                            title: `Process ${selectedPayrolls.length} payroll(s)? (posts accrual to accounting)`,
                            onOk: () => runBulk("Process", processPayrollRequest),
                          })
                        }
                      >
                        Process
                      </Button>
                    )}
                    {allSelectedPayable && canProcessPayroll && (
                      <Button
                        size="small"
                        type="primary"
                        icon={<PayCircleOutlined />}
                        loading={bulkBusy}
                        onClick={() =>
                          Modal.confirm({
                            title: `Mark ${selectedPayrolls.length} payroll(s) as paid?`,
                            onOk: () => runBulk("Mark paid", (id) => markPayrollPaid(id)),
                          })
                        }
                      >
                        Mark Paid
                      </Button>
                    )}
                    {allSelectedPaid && canProcessPayroll && (
                      <Button
                        size="small"
                        danger
                        icon={<RollbackOutlined />}
                        loading={bulkBusy}
                        onClick={() => confirmMarkUnpaid(selectedPayrolls.map((p: Payroll) => p._id))}
                      >
                        Mark Unpaid
                      </Button>
                    )}
                    {allSelectedPayslipable && canGeneratePayslips && (
                      <Button
                        size="small"
                        icon={<FileTextOutlined />}
                        loading={bulkBusy}
                        onClick={() =>
                          Modal.confirm({
                            title: `Generate payslips for ${selectedPayrolls.length} payroll(s)?`,
                            onOk: () => runBulk("Generate payslips", generateBatchPayslips),
                          })
                        }
                      >
                        Generate Payslips
                      </Button>
                    )}
                    {allSelectedDeletable && canDeletePayroll && (
                      <Button
                        size="small"
                        danger
                        icon={<DeleteOutlined />}
                        loading={bulkBusy}
                        onClick={() =>
                          Modal.confirm({
                            title:
                              payrollView === "employees"
                                ? `Remove ${selectedLineKeys.length} selected employee(s) from their payroll(s)?`
                                : `Delete ${selectedPayrolls.length} payroll(s)?`,
                            content:
                              payrollView === "employees"
                                ? "Only the selected employees will be removed — the rest of each payroll's lines stay untouched. If the selection covers every employee on a payroll, the whole payroll is deleted (posted accounting entries are reversed)."
                                : "This action cannot be undone. Posted accounting entries will be reversed.",
                            okText: "Delete",
                            okButtonProps: { danger: true },
                            onOk: () =>
                              payrollView === "employees"
                                ? runLineBulk("delete")
                                : runBulk("Delete", deletePayroll),
                          })
                        }
                      >
                        Delete
                      </Button>
                    )}
                    <Button
                      size="small"
                      type="text"
                      onClick={() => {
                        setSelectedPayrollIds([]);
                        setSelectedLineKeys([]);
                      }}
                    >
                      Clear
                    </Button>
                  </Space>
                </div>
              )}
              <Table
                columns={payrollView === "branches" ? columns : employeeViewColumns}
                dataSource={payrollView === "branches" ? filteredPayrolls : employeeRows}
                rowKey={payrollView === "branches" ? "_id" : lineKey}
                rowSelection={{
                  selectedRowKeys:
                    payrollView === "branches" ? selectedPayrollIds : selectedLineKeys,
                  onChange: (keys) =>
                    payrollView === "branches"
                      ? setSelectedPayrollIds(keys as string[])
                      : setSelectedLineKeys(keys as string[]),
                }}
                onRow={(record: any) => ({
                  onClick: (e: React.MouseEvent) => {
                    // Clicks on the row checkbox (or the actions dropdown in the
                    // departments view) must select/open the menu only — not open
                    // the details drawer.
                    const target = e.target as HTMLElement;
                    if (target.closest(".ant-checkbox-wrapper, .ant-table-selection-column, .ant-dropdown-trigger, .ant-dropdown")) return;
                    handleViewDetails(payrollView === "branches" ? record : record._payroll);
                  },
                  style: { cursor: "pointer" },
                })}
                loading={isLoading}
                pagination={{ pageSize: 10 }}
                size="small"
                scroll={{ x: payrollView === "branches" ? 1350 : 1600 }}
                summary={() => {
                  const cellStyle: React.CSSProperties = { fontSize: 12, fontWeight: 700 };
                  // No rows → no totals row (avoids a "TOTALS 0 0 0…" line on
                  // an empty table).
                  const rows = payrollView === "branches" ? filteredPayrolls : employeeRows;
                  if (!rows.length) return null;
                  // Note: the row-selection checkbox occupies the first column
                  // in the summary row too, so leading colSpans include it.
                  if (payrollView === "branches") {
                    const sum = (field: keyof Payroll) =>
                      filteredPayrolls.reduce((s: number, p: any) => s + (p[field] || 0), 0);
                    return (
                      <Table.Summary.Row style={{ background: "#f8fafc" }}>
                        <Table.Summary.Cell index={0} colSpan={4}>
                          <Text strong style={{ fontSize: 12 }}>TOTALS</Text>
                        </Table.Summary.Cell>
                        <Table.Summary.Cell index={4} align="right">
                          <Text style={cellStyle}>{fmtTableMoney(sum("total_gross"))}</Text>
                        </Table.Summary.Cell>
                        <Table.Summary.Cell index={5} align="right"><Text style={{ ...cellStyle, color: "#ef4444" }}>{fmtTableMoney(sum("total_paye"))}</Text></Table.Summary.Cell>
                        <Table.Summary.Cell index={6} align="right"><Text style={{ ...cellStyle, color: "#ef4444" }}>{fmtTableMoney(sum("total_nssf"))}</Text></Table.Summary.Cell>
                        <Table.Summary.Cell index={7} align="right"><Text style={{ ...cellStyle, color: "#ef4444" }}>{fmtTableMoney(sum("total_nhif"))}</Text></Table.Summary.Cell>
                        <Table.Summary.Cell index={8} align="right"><Text style={{ ...cellStyle, color: "#ef4444" }}>{fmtTableMoney(sum("total_housing_levy"))}</Text></Table.Summary.Cell>
                        <Table.Summary.Cell index={9} align="right"><Text style={{ ...cellStyle, color: "#ef4444" }}>{fmtTableMoney(sum("total_withholding_tax"))}</Text></Table.Summary.Cell>
                        <Table.Summary.Cell index={10} align="right"><Text style={{ ...cellStyle, color: "#ef4444" }}>{fmtTableMoney(sum("total_nita"))}</Text></Table.Summary.Cell>
                        <Table.Summary.Cell index={11} align="right"><Text style={{ ...cellStyle, color: "#ef4444" }}>{fmtTableMoney(sum("total_custom_deductions"))}</Text></Table.Summary.Cell>
                        <Table.Summary.Cell index={12} align="right">
                          <Text style={{ ...cellStyle, color: "#10b981" }}>{fmtTableMoney(sum("total_net"))}</Text>
                        </Table.Summary.Cell>
                        <Table.Summary.Cell index={13} colSpan={2} />
                      </Table.Summary.Row>
                    );
                  }

                  // Employees view — total each money column via its own getter
                  // (custom deduction columns and hidden zero columns line up
                  // automatically since we reuse employeeViewColumns).
                  const cols = employeeViewColumns as any[];
                  const moneyCols = cols.slice(3, cols.length - 1); // between Period and Status
                  return (
                    <Table.Summary.Row style={{ background: "#f8fafc" }}>
                      <Table.Summary.Cell index={0} colSpan={4}>
                        <Text strong style={{ fontSize: 12 }}>TOTALS</Text>
                      </Table.Summary.Cell>
                      {moneyCols.map((c: any, i: number) => (
                        <Table.Summary.Cell key={c.key || i} index={i + 1} align="right">
                          {c.sumFn ? (
                            <Text style={{ ...cellStyle, color: c.sumColor }}>
                              {fmtTableMoney(c.sumFn(employeeRows))}
                            </Text>
                          ) : null}
                        </Table.Summary.Cell>
                      ))}
                      <Table.Summary.Cell index={moneyCols.length + 1} />
                    </Table.Summary.Row>
                  );
                }}
                locale={{
                  emptyText: (
                    <Empty
                      description={`No ${tab.label.toLowerCase()} payrolls`}
                      image={Empty.PRESENTED_IMAGE_SIMPLE}
                      style={{ padding: "32px 0" }}
                    />
                  ),
                }}
              />
            </div>
          </Tabs.TabPane>
        ))}

        <Tabs.TabPane
          tab={
            <Space size={4}>
              <FileExcelOutlined />
              <span>Filing Templates</span>
            </Space>
          }
          key="filing"
        >
          <Card>
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 16 }}
              message="Statutory filing files"
              description="Download NSSF, SHIF (Excel), PAYE and HELB (CSV) filing files — prefilled from the selected approved payrolls (drafts and pending approvals are excluded), ready to update and upload to the respective portals."
            />
            <div style={{ marginBottom: 16, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <Text strong>Departments:</Text>
              <Select
                mode="multiple"
                allowClear
                showSearch
                optionFilterProp="label"
                maxTagCount={2}
                style={{ minWidth: 200, flex: 1, maxWidth: 420 }}
                placeholder="All departments"
                value={filingDeptIds}
                onChange={(v) => { setFilingDeptIds(v); setFilingPayrollIds([]); setFilingEmployeeIds([]); }}
                options={(departments || []).map((d: any) => ({ value: d._id, label: d.name }))}
              />
              <Text strong>Payrolls:</Text>
              <Select
                mode="multiple"
                allowClear
                showSearch
                optionFilterProp="label"
                maxTagCount={3}
                style={{ minWidth: 360, flex: 1, maxWidth: 720 }}
                placeholder="All payrolls"
                value={filingPayrollIds}
                onChange={(v) => setFilingPayrollIds(v)}
                options={(filingDeptIds.length
                  ? approvedPayrolls.filter((p: Payroll) => filingDeptIds.includes(String(p.department_id?._id || p.department_id)))
                  : approvedPayrolls
                ).map((p: Payroll) => ({
                  value: p._id,
                  label: `${p.payroll_id} — ${p.department_id?.name || "—"} — ${p.period_label || ""} — ${STATUS_CONFIG[p.status]?.label || p.status}`,
                }))}
              />
              <Text strong>Employees:</Text>
              <Select
                mode="multiple"
                allowClear
                showSearch
                optionFilterProp="label"
                maxTagCount={2}
                style={{ minWidth: 220, flex: 1, maxWidth: 420 }}
                placeholder="All employees"
                value={filingEmployeeIds}
                onChange={(v) => setFilingEmployeeIds(v)}
                options={filingEmployeeOptions}
              />
            </div>
            <div style={{ marginBottom: 16 }}>
              <Text type="secondary" style={{ fontSize: 12 }}>
                {filingPayrolls.length} payroll(s) ·{" "}
                {filingPayrolls.reduce(
                  (s: number, p: any) =>
                    s +
                    (p.lines || []).filter(
                      (l: any) =>
                        !filingEmployeeIds.length ||
                        filingEmployeeIds.includes(String(l.employee_id?._id || l.employee_id))
                    ).length,
                  0
                )}{" "}
                employee line(s) will be exported
              </Text>
            </div>

            <Row gutter={[16, 16]}>
              {[
                {
                  key: "nssf",
                  title: "NSSF Return",
                  desc: "NSSF by-employer return — payroll no, surname, other names, ID no, KRA PIN, NSSF no, gross pay, voluntary.",
                  color: "#2563eb",
                  onClick: () => exportNssfFiling(filingPayrolls, filingEmployeeIds),
                },
                {
                  key: "shif",
                  title: "SHIF Return",
                  desc: "SHIF by-employer return — payroll no, first/last name, ID type/no, KRA PIN, NHIF no, contribution amount, phone.",
                  color: "#059669",
                  onClick: () => exportShifFiling(filingPayrolls, filingEmployeeIds),
                },
                {
                  key: "paye",
                  title: "PAYE Return",
                  desc: "KRA iTax PAYE return as comma-delimited CSV — PIN, name, salary breakdown and self-assessed PAYE. Fields the KRA portal calculates (gross, NSSF, taxable pay, relief, PAYE tax) are left blank.",
                  color: "#7c3aed",
                  onClick: () => exportPayeFiling(filingPayrolls, filingEmployeeIds),
                  format: "CSV",
                },
                {
                  key: "helb",
                  title: "HELB Remittance",
                  desc: "HELB employer remittance as CSV — ID number, names, staff number and the HELB amount deducted. Only employees with a HELB deduction are listed.",
                  color: "#d97706",
                  onClick: () => exportHelbFiling(filingPayrolls, filingEmployeeIds),
                  format: "CSV",
                },
              ].map((t) => (
                <Col xs={24} md={12} xl={6} key={t.key}>
                  <Card
                    size="small"
                    style={{ borderTop: `3px solid ${t.color}`, height: "100%" }}
                    title={<Text strong style={{ fontSize: 13 }}>{t.title}</Text>}
                  >
                    <Paragraph type="secondary" style={{ fontSize: 12, minHeight: 54, marginBottom: 12 }}>
                      {t.desc}
                    </Paragraph>
                    <Button
                      type="primary"
                      block
                      icon={<DownloadOutlined />}
                      style={{ background: t.color, borderColor: t.color }}
                      disabled={!canExportPayroll || !filingPayrolls.length}
                      onClick={t.onClick}
                    >
                      Download {(t as any).format || "Excel"}
                    </Button>
                  </Card>
                </Col>
              ))}
            </Row>
          </Card>
        </Tabs.TabPane>

        {canUpdatePayroll && (
        <Tabs.TabPane tab="Deduction Settings" key="deductions">
          <Card>
            <div style={{ marginBottom: 16, display: "flex", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}>
              <Button icon={<ThunderboltOutlined />} onClick={autoFillStatutoryRates}>
                Auto-fill Kenyan Rates
              </Button>
              <Popconfirm
                title="Initialize default statutory deductions?"
                description="Creates PAYE, NSSF, SHA and Housing Levy configs with current Kenyan rates (existing configs are kept)."
                onConfirm={() => initializeDefaultsMutation.mutate()}
                okText="Initialize"
              >
                <Button icon={<ReloadOutlined />} loading={initializeDefaultsMutation.isLoading}>
                  Initialize Defaults
                </Button>
              </Popconfirm>
              <Button
                type="primary"
                icon={<SaveOutlined />}
                onClick={handleSaveDeductions}
                loading={saveDeductionMutation.isLoading}
              >
                Save Settings
              </Button>
            </div>
            <Tabs defaultActiveKey="nssf">
              {/* ── NSSF Settings ── */}
              <Tabs.TabPane tab="NSSF" key="nssf">
                <Form form={deductionForm} layout="vertical">
                  <Row gutter={16}>
                    <Col span={12}>
                      <Form.Item
                        name="nssf_enabled"
                        label="Enable NSSF Deduction"
                        valuePropName="checked"
                        initialValue={true}
                      >
                        <Switch />
                      </Form.Item>
                    </Col>
                    <Col span={12}>
                      <Form.Item
                        name="nssf_rate"
                        label="NSSF Rate (%)"
                        initialValue={6}
                        rules={[{ required: true, message: "Required" }]}
                      >
                        <InputNumber
                          min={0}
                          max={100}
                          style={{ width: "100%" }}
                          addonAfter="%"
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                  <Row gutter={16}>
                    <Col span={12}>
                      <Form.Item
                        name="nssf_tier1_limit"
                        label="Tier 1 Upper Limit (KES)"
                        initialValue={6000}
                        rules={[{ required: true, message: "Required" }]}
                      >
                        <InputNumber
                          min={0}
                          style={{ width: "100%" }}
                          addonBefore="KES"
                        />
                      </Form.Item>
                    </Col>
                    <Col span={12}>
                      <Form.Item
                        name="nssf_tier2_limit"
                        label="Tier 2 Upper Limit (KES)"
                        initialValue={18000}
                        rules={[{ required: true, message: "Required" }]}
                      >
                        <InputNumber
                          min={0}
                          style={{ width: "100%" }}
                          addonBefore="KES"
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    NSSF is calculated as 6% of pensionable pay, with tiered limits as per current regulations.
                  </Text>
                </Form>
              </Tabs.TabPane>

              {/* ── PAYE Settings ── */}
              <Tabs.TabPane tab="PAYE" key="paye">
                <Form form={deductionForm} layout="vertical">
                  <Row gutter={16}>
                    <Col span={8}>
                      <Form.Item
                        name="paye_enabled"
                        label="Enable PAYE Deduction"
                        valuePropName="checked"
                        initialValue={true}
                      >
                        <Switch />
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item
                        name="paye_personal_relief"
                        label="Personal Relief (KES)"
                        initialValue={2400}
                        rules={[{ required: true, message: "Required" }]}
                      >
                        <InputNumber
                          min={0}
                          style={{ width: "100%" }}
                          addonBefore="KES"
                        />
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item
                        name="paye_minimum_taxable_income"
                        label="Minimum Taxable Income (KES/month)"
                        initialValue={24001}
                        tooltip="Taxable pay below this amount pays no PAYE (KRA: KES 24,001/month)"
                        rules={[{ required: true, message: "Required" }]}
                      >
                        <InputNumber
                          min={0}
                          style={{ width: "100%" }}
                          addonBefore="KES"
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                  <Divider orientation="left">Tax Brackets</Divider>
                  <Row gutter={16}>
                    <Col span={8}>
                      <Form.Item
                        name="paye_bracket1_limit"
                        label="Bracket 1 Limit (KES)"
                        initialValue={24000}
                        rules={[{ required: true, message: "Required" }]}
                      >
                        <InputNumber
                          min={0}
                          style={{ width: "100%" }}
                          addonBefore="KES"
                        />
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item
                        name="paye_bracket1_rate"
                        label="Bracket 1 Rate (%)"
                        initialValue={10}
                        rules={[{ required: true, message: "Required" }]}
                      >
                        <InputNumber
                          min={0}
                          max={100}
                          style={{ width: "100%" }}
                          addonAfter="%"
                        />
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item
                        name="paye_bracket2_limit"
                        label="Bracket 2 Limit (KES)"
                        initialValue={32333}
                        rules={[{ required: true, message: "Required" }]}
                      >
                        <InputNumber
                          min={0}
                          style={{ width: "100%" }}
                          addonBefore="KES"
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                  <Row gutter={16}>
                    <Col span={8}>
                      <Form.Item
                        name="paye_bracket2_rate"
                        label="Bracket 2 Rate (%)"
                        initialValue={25}
                        rules={[{ required: true, message: "Required" }]}
                      >
                        <InputNumber
                          min={0}
                          max={100}
                          style={{ width: "100%" }}
                          addonAfter="%"
                        />
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item
                        name="paye_bracket3_limit"
                        label="Bracket 3 Limit (KES)"
                        initialValue={500000}
                        rules={[{ required: true, message: "Required" }]}
                      >
                        <InputNumber
                          min={0}
                          style={{ width: "100%" }}
                          addonBefore="KES"
                        />
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item
                        name="paye_bracket3_rate"
                        label="Bracket 3 Rate (%)"
                        initialValue={30}
                        rules={[{ required: true, message: "Required" }]}
                      >
                        <InputNumber
                          min={0}
                          max={100}
                          style={{ width: "100%" }}
                          addonAfter="%"
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                  <Row gutter={16}>
                    <Col span={8}>
                      <Form.Item
                        name="paye_bracket4_limit"
                        label="Bracket 4 Limit (KES)"
                        initialValue={800000}
                        rules={[{ required: true, message: "Required" }]}
                      >
                        <InputNumber
                          min={0}
                          style={{ width: "100%" }}
                          addonBefore="KES"
                        />
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item
                        name="paye_bracket4_rate"
                        label="Bracket 4 Rate (%)"
                        initialValue={32.5}
                        rules={[{ required: true, message: "Required" }]}
                      >
                        <InputNumber
                          min={0}
                          max={100}
                          style={{ width: "100%" }}
                          addonAfter="%"
                        />
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item
                        name="paye_bracket5_rate"
                        label="Bracket 5 Rate (% — above limit)"
                        initialValue={35}
                        rules={[{ required: true, message: "Required" }]}
                      >
                        <InputNumber
                          min={0}
                          max={100}
                          style={{ width: "100%" }}
                          addonAfter="%"
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                  <Row gutter={16}>
                    <Col span={12}>
                      <Form.Item
                        name="paye_pwd_exemption_limit"
                        label="PWD Exemption Limit (KES/month)"
                        initialValue={150000}
                        tooltip="Monthly taxable pay exempted from PAYE for employees with a valid NCPWD certificate. PAYE is only computed on the excess above this amount."
                        rules={[{ required: true, message: "Required" }]}
                      >
                        <InputNumber
                          min={0}
                          style={{ width: "100%" }}
                          addonBefore="KES"
                        />
                      </Form.Item>
                    </Col>
                    <Col span={12}>
                      <Form.Item
                        name="paye_secondary_rate"
                        label="Secondary Employment Rate (%)"
                        initialValue={35}
                        tooltip="Flat PAYE rate applied to taxable pay for employees marked as Secondary — KRA taxes secondary employment at the highest bracket with no personal or insurance relief."
                        rules={[{ required: true, message: "Required" }]}
                      >
                        <InputNumber
                          min={0}
                          max={100}
                          style={{ width: "100%" }}
                          addonAfter="%"
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    Monthly KRA bands: 10% up to 24,000 · 25% on the next 8,333 · 30% on the next 467,667 ·
                    32.5% on the next 300,000 · 35% above 800,000. Personal relief is deducted from the
                    computed tax; taxable pay below the minimum taxable income is untaxed. Employees marked
                    as PWD (with a valid certificate) are exempt from PAYE on the first "PWD Exemption Limit"
                    of taxable pay — tax is computed only on the amount above it. Secondary employees skip
                    the bands entirely — their taxable pay is taxed at the flat Secondary Employment Rate
                    with no personal or insurance relief.
                  </Text>
                </Form>
              </Tabs.TabPane>

              {/* ── SHA Settings ── */}
              <Tabs.TabPane tab="SHA" key="sha">
                <Form form={deductionForm} layout="vertical">
                  <Row gutter={16}>
                    <Col span={12}>
                      <Form.Item
                        name="sha_enabled"
                        label="Enable SHA Deduction"
                        valuePropName="checked"
                        initialValue={true}
                      >
                        <Switch />
                      </Form.Item>
                    </Col>
                    <Col span={12}>
                      <Form.Item
                        name="sha_employee_rate"
                        label="Employee Rate (%)"
                        initialValue={2.75}
                        rules={[{ required: true, message: "Required" }]}
                      >
                        <InputNumber
                          min={0}
                          max={100}
                          step={0.25}
                          style={{ width: "100%" }}
                          addonAfter="%"
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                  <Row gutter={16}>
                    <Col span={12}>
                      <Form.Item
                        name="sha_income_limit"
                        label="Income Limit (KES)"
                        initialValue={100000}
                        rules={[{ required: true, message: "Required" }]}
                      >
                        <InputNumber
                          min={0}
                          style={{ width: "100%" }}
                          addonBefore="KES"
                        />
                      </Form.Item>
                    </Col>
                    <Col span={12}>
                      <Form.Item
                        name="sha_minimum_amount"
                        label="Minimum Contribution (KES)"
                        tooltip="No employee pays less than this — when 2.75% of gross comes out lower, this amount is deducted instead"
                        initialValue={300}
                        rules={[{ required: true, message: "Required" }]}
                      >
                        <InputNumber
                          min={1}
                          style={{ width: "100%" }}
                          addonBefore="KES"
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    SHA (Social Health Insurance) replaces NHIF. Employees contribute 2.75% of gross pay,
                    subject to the minimum contribution above.
                  </Text>
                </Form>
              </Tabs.TabPane>

              {/* ── Housing Levy Settings ── */}
              <Tabs.TabPane tab="Housing Levy" key="housing">
                <Form form={deductionForm} layout="vertical">
                  <Row gutter={16}>
                    <Col span={12}>
                      <Form.Item
                        name="housing_levy_enabled"
                        label="Enable Housing Levy"
                        valuePropName="checked"
                        initialValue={true}
                      >
                        <Switch />
                      </Form.Item>
                    </Col>
                    <Col span={12}>
                      <Form.Item
                        name="housing_levy_rate"
                        label="Housing Levy Rate (%)"
                        initialValue={1.5}
                        rules={[{ required: true, message: "Required" }]}
                      >
                        <InputNumber
                          min={0}
                          max={100}
                          step={0.5}
                          style={{ width: "100%" }}
                          addonAfter="%"
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                  <Row gutter={16}>
                    <Col span={12}>
                      <Form.Item
                        name="housing_levy_income_limit"
                        label="Income Limit (KES)"
                        initialValue={100000}
                        rules={[{ required: true, message: "Required" }]}
                      >
                        <InputNumber
                          min={0}
                          style={{ width: "100%" }}
                          addonBefore="KES"
                        />
                      </Form.Item>
                    </Col>
                    <Col span={12}>
                      <Form.Item
                        name="housing_levy_employee_share"
                        label="Employee Share (%)"
                        initialValue={50}
                        rules={[{ required: true, message: "Required" }]}
                      >
                        <InputNumber
                          min={0}
                          max={100}
                          style={{ width: "100%" }}
                          addonAfter="%"
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    Housing Levy is 1.5% of gross pay, shared equally between employee and employer.
                  </Text>
                </Form>
              </Tabs.TabPane>

              {/* ── NITA Settings ── */}
              <Tabs.TabPane tab="NITA (Employer)" key="nita">
                <Form form={deductionForm} layout="vertical">
                  <Row gutter={16}>
                    <Col span={12}>
                      <Form.Item
                        name="nita_enabled"
                        label="Enable NITA Levy"
                        valuePropName="checked"
                        initialValue={true}
                      >
                        <Switch />
                      </Form.Item>
                    </Col>
                    <Col span={12}>
                      <Form.Item
                        name="nita_amount"
                        label="Employer Amount per Employee (KES)"
                        initialValue={50}
                        rules={[{ required: true, message: "Required" }]}
                      >
                        <InputNumber
                          min={0}
                          style={{ width: "100%" }}
                          addonBefore="KES"
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    NITA (National Industrial Training Authority) is a statutory EMPLOYER levy — KES 50
                    per employee each month. It is recorded under employer contributions and is never
                    deducted from the employee's pay.
                  </Text>
                </Form>
              </Tabs.TabPane>

              {/* ── Withholding Tax Settings ── */}
              <Tabs.TabPane tab="Withholding Tax" key="withholding">
                <Form form={deductionForm} layout="vertical">
                  <Row gutter={16}>
                    <Col span={12}>
                      <Form.Item
                        name="withholding_tax_enabled"
                        label="Enable Withholding Tax"
                        valuePropName="checked"
                        initialValue={true}
                      >
                        <Switch />
                      </Form.Item>
                    </Col>
                    <Col span={12}>
                      <Form.Item
                        name="withholding_tax_rate"
                        label="Resident Rate (%)"
                        initialValue={5}
                        rules={[{ required: true, message: "Required" }]}
                      >
                        <InputNumber
                          min={0}
                          max={100}
                          style={{ width: "100%" }}
                          addonAfter="%"
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                  <Row gutter={16}>
                    <Col span={12}>
                      <Form.Item
                        name="withholding_tax_non_resident_rate"
                        label="Non-Resident Rate (%)"
                        initialValue={20}
                        rules={[{ required: true, message: "Required" }]}
                        tooltip="Applied to consultants whose residential status is Non-Resident (KRA default 20%)"
                      >
                        <InputNumber
                          min={0}
                          max={100}
                          style={{ width: "100%" }}
                          addonAfter="%"
                        />
                      </Form.Item>
                    </Col>
                    <Col span={12}>
                      <Form.Item
                        name="withholding_tax_exempt_below"
                        label="No Deduction Below (Gross Pay)"
                        initialValue={24000}
                        rules={[{ required: true, message: "Required" }]}
                        tooltip="Consultants paid less than this amount have no withholding tax deducted. Set 0 to deduct from everyone."
                      >
                        <InputNumber
                          min={0}
                          style={{ width: "100%" }}
                          addonBefore="KES"
                          formatter={(v) => `${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}
                          parser={(v) => Number((v || "").replace(/,/g, "")) as any}
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    Withholding tax applies to employees with the &quot;Consultant&quot; employment type — it is the only deduction withheld from their pay. The rate is chosen by the consultant&apos;s residential status (5% resident / 20% non-resident by default). Anyone paid below the &quot;No Deduction Below&quot; amount (KES 24,000 by default) has nothing withheld.
                  </Text>
                </Form>
              </Tabs.TabPane>

              {/* ── HELB Settings ── */}
              <Tabs.TabPane tab="HELB" key="helb">
                <Form form={deductionForm} layout="vertical">
                  <Row gutter={16}>
                    <Col span={12}>
                      <Form.Item
                        name="helb_enabled"
                        label="Enable HELB Deduction"
                        valuePropName="checked"
                        initialValue={true}
                      >
                        <Switch />
                      </Form.Item>
                    </Col>
                    <Col span={12}>
                      <Form.Item
                        name="helb_amount"
                        label="Default Amount (KES / month)"
                        initialValue={0}
                        tooltip="Used when the employee has no HELB amount set on their record"
                      >
                        <InputNumber
                          min={0}
                          style={{ width: "100%" }}
                          addonBefore="KES"
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                  <Text type="secondary" style={{ fontSize: 12 }}>
                    HELB student-loan repayments are set per employee (Employees → edit → HELB
                    Deduction) — only employees with an amount are charged. The default amount
                    here applies to anyone without their own. Add a HELB exemption on the
                    employee record to skip them.
                  </Text>
                </Form>
              </Tabs.TabPane>

              {/* ── Custom Deductions ── */}
              <Tabs.TabPane tab="Custom Deductions" key="custom">
                <div style={{ marginBottom: 16 }}>
                  <Button
                    type="dashed"
                    icon={<PlusOutlined />}
                    onClick={addCustomDeduction}
                    block
                  >
                    Add Custom Deduction
                  </Button>
                </div>
                <Table
                  columns={[
                    {
                      title: "Name",
                      dataIndex: "name",
                      key: "name",
                      render: (name: string, record: any) => (
                        <Input
                          value={name}
                          onChange={(e) => updateCustomDeduction(record.id, "name", e.target.value)}
                          placeholder="Deduction name"
                        />
                      ),
                    },
                    {
                      title: "Amount",
                      dataIndex: "amount",
                      key: "amount",
                      render: (amount: number, record: any) => (
                        <InputNumber
                          value={amount}
                          onChange={(value) => updateCustomDeduction(record.id, "amount", value)}
                          placeholder="Amount"
                          style={{ width: "100%" }}
                          addonAfter={record.is_percentage ? "%" : "KES"}
                        />
                      ),
                    },
                    {
                      title: "Type",
                      dataIndex: "is_percentage",
                      key: "is_percentage",
                      render: (isPercentage: boolean, record: any) => (
                        <Switch
                          checked={isPercentage}
                          onChange={(checked) => updateCustomDeduction(record.id, "is_percentage", checked)}
                          checkedChildren="%"
                          unCheckedChildren="KES"
                        />
                      ),
                    },
                    {
                      title: "Ends",
                      dataIndex: "end_date",
                      key: "end_date",
                      render: (endDate: string, record: any) => (
                        <DatePicker
                          picker="month"
                          size="small"
                          placeholder="Runs until…"
                          value={endDate ? dayjs(endDate) : null}
                          onChange={(d) =>
                            updateCustomDeduction(record.id, "end_date", d ? d.endOf("month").toISOString() : null)
                          }
                          allowClear
                          style={{ width: 140 }}
                        />
                      ),
                    },
                    {
                      title: "Actions",
                      key: "actions",
                      render: (_: any, record: any) => (
                        <Button
                          type="link"
                          danger
                          icon={<DeleteOutlined />}
                          onClick={() => removeCustomDeduction(record.id)}
                        >
                          Remove
                        </Button>
                      ),
                    },
                  ]}
                  dataSource={customDeductions}
                  rowKey="id"
                  pagination={false}
                  size="small"
                />
                {customDeductions.length === 0 && (
                  <div style={{ textAlign: "center", padding: 40, color: "#64748b" }}>
                    No custom deductions configured. Click "Add Custom Deduction" to create one
                    — loans, advances, union dues… Set an "Ends" month to stop a loan automatically.
                  </div>
                )}
              </Tabs.TabPane>
            </Tabs>
          </Card>
        </Tabs.TabPane>
        )}
      </Tabs>

      {/* ── Generate Payroll Modal (2 steps: configure → review) ── */}
      <Modal
        title={
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingRight: 28 }}>
            <span>{generateStep === 0 ? "Generate Payroll" : "Review Payroll — Before Running"}</span>
            {generateStep === 1 && !isMobile && (
              <Tooltip title={previewFullScreen ? "Restore size" : "Expand to full width"}>
                <Button
                  type="text"
                  size="small"
                  icon={previewFullScreen ? <CompressOutlined /> : <ExpandOutlined />}
                  onClick={() => setPreviewFullScreen((v) => !v)}
                />
              </Tooltip>
            )}
          </div>
        }
        open={isGenerateModalOpen}
        onCancel={closeGenerateModal}
        afterOpenChange={(open) => {
          if (open && generateStep === 0) {
            // Departments and employees start empty so the user picks them explicitly
            form.setFieldsValue({ department_ids: [], employee_ids: [] });
          }
        }}
        footer={null}
        width={isMobile || previewFullScreen ? "100%" : previewModalWidth}
        style={{
          ...(generateStep === 1 || isMobile ? { top: isMobile || previewFullScreen ? 0 : 24 } : {}),
          ...(previewFullScreen ? { maxWidth: "100vw", paddingBottom: 0 } : {}),
        }}
        styles={{
          body:
            generateStep === 1
              ? previewFullScreen
                ? { height: "calc(100vh - 110px)", overflowY: "auto" }
                : previewHeight != null
                  ? { height: previewHeight, overflowY: "auto" }
                  : { maxHeight: "calc(100vh - 160px)", overflowY: "auto" }
              : undefined,
        }}
        modalRender={(modal) => (
          <div style={{ position: "relative" }}>
            {modal}
            {/* Side-edge + bottom pull handles — resize the preview modal by dragging */}
            {generateStep === 1 && !isMobile && !previewFullScreen && (
              <>
                <div
                  onMouseDown={(e) => startPreviewResize(e, "left")}
                  style={{
                    position: "absolute",
                    top: 0,
                    bottom: -28,
                    left: `calc(50% - ${previewModalWidth / 2 + 10}px)`,
                    width: 14,
                    cursor: "ew-resize",
                    zIndex: 5,
                  }}
                />
                <div
                  onMouseDown={(e) => startPreviewResize(e, "right")}
                  style={{
                    position: "absolute",
                    top: 0,
                    bottom: -28,
                    left: `calc(50% + ${previewModalWidth / 2 - 4}px)`,
                    width: 14,
                    cursor: "ew-resize",
                    zIndex: 5,
                  }}
                />
                <div
                  onMouseDown={startPreviewResizeY}
                  title="Drag down to expand height"
                  style={{
                    position: "absolute",
                    bottom: -30,
                    left: `calc(50% - ${previewModalWidth / 2}px)`,
                    width: previewModalWidth,
                    height: 30,
                    cursor: "ns-resize",
                    zIndex: 5,
                    display: "flex",
                    alignItems: "flex-start",
                    justifyContent: "center",
                    paddingTop: 6,
                  }}
                >
                  <div
                    style={{
                      width: 80,
                      height: 6,
                      borderRadius: 3,
                      background: "#94a3b8",
                      boxShadow: "0 1px 3px rgba(15, 23, 42, 0.25)",
                    }}
                  />
                </div>
              </>
            )}
          </div>
        )}
      >
        <Steps
          current={generateStep}
          size="small"
          style={{ marginBottom: 20 }}
          items={[{ title: "Configure" }, { title: "Review & Generate" }]}
        />
        <Form form={form} layout="vertical" style={{ display: generateStep === 0 ? "block" : "none" }}>
          <Form.Item label="Payroll Generation Mode">
            <Radio.Group
              value={payrollMode}
              onChange={(e) => {
                setPayrollMode(e.target.value);
                form.resetFields(["department_ids", "employee_ids"]);
              }}
            >
              <Radio.Button value="department">By Department</Radio.Button>
              <Radio.Button value="employee">By Employee</Radio.Button>
            </Radio.Group>
          </Form.Item>

          {payrollMode === "department" && (
            <Form.Item
              name="department_ids"
              label="Departments"
              rules={[{ required: true, message: "Please select at least one department" }]}
            >
              <Select
                mode="multiple"
                placeholder="Search or select departments"
                style={{ width: "100%" }}
                showSearch
                allowClear
                // The typed search text clears once a department is picked
                // (only the selected tag stays)
                autoClearSearchValue
                maxTagCount="responsive"
                filterOption={(input, option) =>
                  String(option?.label ?? "").toLowerCase().includes(input.trim().toLowerCase())
                }
                notFoundContent="No matching department"
                options={departments.map((d: any) => ({
                  label: d.name,
                  value: d._id,
                }))}
              />
            </Form.Item>
          )}

          {payrollMode === "employee" && (
            <Form.Item
              name="employee_ids"
              label="Employees"
              rules={[{ required: true, message: "Please select at least one employee" }]}
            >
              <Select
                mode="multiple"
                placeholder="Select employees"
                style={{ width: "100%" }}
                showSearch
                optionFilterProp="children"
                filterOption={(input, option) =>
                  String(option?.label ?? "").toLowerCase().includes(input.toLowerCase())
                }
                options={employees.map((e: any) => ({
                  label: `${e.user_id?.fullname || e.fullname || e.employee_number} (${e.employee_number})`,
                  value: e._id,
                }))}
              />
            </Form.Item>
          )}

          <Form.Item label="Payroll Month" tooltip="Sets the label and period dates for the selected month">
            <DatePicker
              picker="month"
              style={{ width: "100%" }}
              defaultValue={dayjs()}
              onChange={(d) => {
                if (!d) return;
                form.setFieldsValue({
                  period_label: d.format("MMMM YYYY"),
                  period_start: d.startOf("month"),
                  period_end: d.endOf("month"),
                });
              }}
            />
          </Form.Item>
          <Form.Item
            name="period_label"
            label="Period Label"
            rules={[{ required: true, message: "Please enter a period label" }]}
            initialValue={dayjs().format("MMMM YYYY")}
          >
            <Input placeholder="e.g., July 2026" />
          </Form.Item>
          <Form.Item
            name="period_start"
            label="Period Start"
            rules={[{ required: true, message: "Please select start date" }]}
            initialValue={dayjs().startOf("month")}
          >
            <DatePicker style={{ width: "100%" }} />
          </Form.Item>
          <Form.Item
            name="period_end"
            label="Period End"
            rules={[{ required: true, message: "Please select end date" }]}
            initialValue={dayjs().endOf("month")}
          >
            <DatePicker style={{ width: "100%" }} />
          </Form.Item>
        </Form>

        {/* ── Step 2: Review computed payroll before running ── */}
        {generateStep === 1 && previewData && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {previewData.conflicts.length > 0 && (
              <Alert
                type="warning"
                showIcon
                message={`${previewData.conflicts.length} selection(s) will be skipped`}
                description={
                  <ul style={{ margin: 0, paddingLeft: 18 }}>
                    {previewData.conflicts.map((c, i) => (
                      <li key={i} style={{ fontSize: 12 }}>
                        {c.department_name || c.department_id}: {c.reason}
                        {c.payroll_id ? ` (${c.payroll_id})` : ""}
                      </li>
                    ))}
                  </ul>
                }
                style={{ borderRadius: 8 }}
              />
            )}

            {exemptedEmployeeIds.length > 0 && (
              <Alert
                type="info"
                showIcon
                message={`${exemptedEmployeeIds.length} employee(s) exempted from this run`}
                action={
                  <Button
                    size="small"
                    onClick={() => {
                      setExemptedEmployeeIds([]);
                      setSelectedPreviewIds([]);
                      if (pendingGenerateParams) {
                        runPreview({ ...pendingGenerateParams, overrides: previewOverrides }, new Set());
                      }
                    }}
                  >
                    Restore
                  </Button>
                }
                style={{ borderRadius: 8 }}
              />
            )}

            {selectedPreviewIds.length > 0 && (
              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <Popconfirm
                  title={`Exempt ${selectedPreviewIds.length} selected employee(s)?`}
                  description="They will be removed from this payroll run."
                  okText="Exempt"
                  okButtonProps={{ danger: true }}
                  onConfirm={() => exemptPreviewEmployees(selectedPreviewIds)}
                >
                  <Button danger icon={<DeleteOutlined />}>
                    Exempt selected ({selectedPreviewIds.length})
                  </Button>
                </Popconfirm>
              </div>
            )}

            {previewData.previews.length === 0 ? (
              <Empty
                description="Nothing to generate — review your selections"
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                style={{ padding: "24px 0" }}
              />
            ) : (
              previewData.previews.map((group) => (
                <div key={group.department_id || "custom"} style={{ ...cardStyle, overflow: "hidden" }}>
                  {/* Group header */}
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "10px 14px",
                      borderBottom: "1px solid #e2e8f0",
                      background: "#f8fafc",
                      flexWrap: "wrap",
                      gap: 8,
                    }}
                  >
                    <Space size={8}>
                      <Text strong style={{ fontSize: 13 }}>
                        {group.department_name}
                      </Text>
                      <Tag style={{ margin: 0, fontSize: 11 }}>{group.employee_count} employees</Tag>
                    </Space>
                    <Space size={12}>
                      <Text style={{ fontSize: 12, color: "#64748b" }}>
                        Gross <Text strong>KES {(group.total_gross ?? 0).toLocaleString()}</Text>
                      </Text>
                      <Text style={{ fontSize: 12, color: "#64748b" }}>
                        Deductions <Text strong style={{ color: "#ef4444" }}>KES {(group.total_deductions ?? 0).toLocaleString()}</Text>
                      </Text>
                      <Text style={{ fontSize: 12, color: "#64748b" }}>
                        Net <Text strong style={{ color: "#10b981" }}>KES {(group.total_net ?? 0).toLocaleString()}</Text>
                      </Text>
                    </Space>
                  </div>

                  <Table
                    dataSource={group.lines}
                    rowKey={(l: any) => String(l.employee_id?._id || l.employee_id)}
                    size="small"
                    pagination={false}
                    scroll={{ x: 1520, y: 300 }}
                    rowSelection={{
                      selectedRowKeys: group.lines
                        .map((l: any) => String(l.employee_id?._id || l.employee_id))
                        .filter((id: string) => selectedPreviewIds.includes(id)),
                      onChange: (keys: React.Key[]) => {
                        const groupIds = new Set(
                          group.lines.map((l: any) => String(l.employee_id?._id || l.employee_id))
                        );
                        setSelectedPreviewIds((prev) => [
                          ...prev.filter((id) => !groupIds.has(id)),
                          ...keys.map(String),
                        ]);
                      },
                    }}
                    expandable={{
                      expandedRowRender: (line: any) =>
                        renderLineResults(line, previewData?.period_label || pendingGenerateParams?.period_label),
                      expandRowByClick: true,
                    }}
                    columns={[
                      ...payrollLineColumns(true, group.lines),
                      {
                        title: "",
                        key: "preview-actions",
                        width: 116,
                        render: (_: any, line: any) => (
                          <Space size={0}>
                            <Tooltip title="Update salary — saves to the employee and their salary progress">
                              <Button
                                type="text"
                                size="small"
                                icon={<RiseOutlined />}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openSalaryUpdate(line);
                                }}
                              />
                            </Tooltip>
                            <Tooltip title="Edit this line (this run only)">
                              <Button
                                type="text"
                                size="small"
                                icon={<EditOutlined />}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openPreviewLineModal(line);
                                }}
                              />
                            </Tooltip>
                            <Popconfirm
                              title="Exempt this employee?"
                              description="They will be removed from this payroll run."
                              okText="Exempt"
                              okButtonProps={{ danger: true }}
                              onConfirm={() => exemptPreviewEmployee(line)}
                            >
                              <Tooltip title="Exempt from this run">
                                <Button
                                  type="text"
                                  size="small"
                                  danger
                                  icon={<DeleteOutlined />}
                                  onClick={(e) => e.stopPropagation()}
                                />
                              </Tooltip>
                            </Popconfirm>
                          </Space>
                        ),
                      },
                    ]}
                  />
                </div>
              ))
            )}

            {/* Grand totals */}
            {previewData.previews.length > 1 && (
              <div
                style={{
                  ...cardStyle,
                  padding: "10px 14px",
                  display: "flex",
                  justifyContent: "flex-end",
                  gap: 16,
                  background: "#f8fafc",
                }}
              >
                <Text style={{ fontSize: 12 }}>
                  Total Gross: <Text strong>KES {previewData.previews.reduce((s, g) => s + (g.total_gross || 0), 0).toLocaleString()}</Text>
                </Text>
                <Text style={{ fontSize: 12 }}>
                  Total Deductions: <Text strong style={{ color: "#ef4444" }}>KES {previewData.previews.reduce((s, g) => s + (g.total_deductions || 0), 0).toLocaleString()}</Text>
                </Text>
                <Text style={{ fontSize: 12 }}>
                  Total Net: <Text strong style={{ color: "#10b981" }}>KES {previewData.previews.reduce((s, g) => s + (g.total_net || 0), 0).toLocaleString()}</Text>
                </Text>
              </div>
            )}
          </div>
        )}

        {/* Preview compile progress — chunked per department / employee batch */}
        {isPreviewing && previewProgress && (
          <div style={{ marginTop: 16 }}>
            <Progress
              percent={Math.round((previewProgress.done / previewProgress.total) * 100)}
              status="active"
            />
            <Text type="secondary" style={{ fontSize: 12 }}>
              Compiling payroll preview… {previewProgress.done} of {previewProgress.total}{" "}
              {pendingGenerateParams?.department_ids?.length ? "department(s)" : "batch(es)"}
            </Text>
          </div>
        )}

        {/* Generation progress */}
        {isGenerating && generateProgress && (
          <div style={{ marginTop: 16 }}>
            <Progress
              percent={Math.round((generateProgress.done / generateProgress.total) * 100)}
              status="active"
            />
            <Text type="secondary" style={{ fontSize: 12 }}>
              Generating payroll… {generateProgress.done} of {generateProgress.total}{" "}
              {generateProgress.total === 1 ? "batch" : "department(s)"}
            </Text>
          </div>
        )}

        {/* Footer */}
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 20 }}>
          {generateStep === 1 ? (
            <Button onClick={() => setGenerateStep(0)} disabled={isGenerating}>
              ← Back
            </Button>
          ) : (
            <span />
          )}
          <Space>
            <Button onClick={closeGenerateModal} disabled={isPreviewing || isGenerating}>
              Cancel
            </Button>
            {generateStep === 0 ? (
              <Button type="primary" onClick={handlePreviewPayroll} loading={isPreviewing}>
                Review →
              </Button>
            ) : (
              <>
                <Button
                  icon={<SaveOutlined />}
                  onClick={() => handleGeneratePayroll(false)}
                  loading={isGenerating}
                  disabled={!previewData || previewData.previews.length === 0}
                >
                  Save as Draft
                </Button>
                <Button
                  type="primary"
                  icon={<SendOutlined />}
                  onClick={() => handleGeneratePayroll(true)}
                  loading={isGenerating}
                  disabled={!previewData || previewData.previews.length === 0}
                >
                  {isAdminUser ? "Submit & Approve" : "Submit for Approval"}
                </Button>
              </>
            )}
          </Space>
        </div>
      </Modal>

      {/* ── Duplicate Payroll Modal ── */}
      <Modal
        title={`Duplicate Payroll — ${duplicateTarget?.payroll_id || ""}`}
        open={isDuplicateModalOpen}
        onCancel={() => {
          setIsDuplicateModalOpen(false);
          setDuplicateTarget(null);
          duplicateForm.resetFields();
        }}
        onOk={handleDuplicatePayroll}
        okText="Duplicate as Draft"
        confirmLoading={duplicateMutation.isLoading}
        width={isMobile ? "92%" : 480}
      >
        <Alert
          type="info"
          showIcon
          message="A new draft payroll will be created for the new period with the same employees and amounts. You can review and edit lines before submitting."
          style={{ borderRadius: 8, marginBottom: 16 }}
        />
        <Form form={duplicateForm} layout="vertical">
          <Form.Item
            name="period_label"
            label="New Period Label"
            rules={[{ required: true, message: "Please enter a period label" }]}
          >
            <Input placeholder="e.g., August 2026" />
          </Form.Item>
          <Form.Item
            name="period_start"
            label="Period Start"
            rules={[{ required: true, message: "Please select start date" }]}
          >
            <DatePicker style={{ width: "100%" }} />
          </Form.Item>
          <Form.Item
            name="period_end"
            label="Period End"
            rules={[{ required: true, message: "Please select end date" }]}
          >
            <DatePicker style={{ width: "100%" }} />
          </Form.Item>
        </Form>
      </Modal>

      {/* ── Edit Payroll Line Modal ── */}
      <Modal
        title={`Edit Line — ${editingLine?.employee_id?.employee_number || ""}`}
        open={isLineModalOpen}
        onCancel={() => {
          setIsLineModalOpen(false);
          setEditingLine(null);
          lineForm.resetFields();
          setLineAllowanceItems([]);
          setLineBenefitItems([]);
          setLineCustomDeductions([]);
          setLineHasInsurance(false);
        }}
        onOk={handleSaveLine}
        okText="Save Line"
        confirmLoading={updateLineMutation.isLoading}
        width={isMobile ? "94%" : 760}
      >
        <Alert
          type="info"
          showIcon
          message="Gross pay and statutory deductions (PAYE, NSSF, SHA, Housing Levy) are recalculated automatically when you change salary or overtime."
          style={{ borderRadius: 8, marginBottom: 16 }}
        />
        {renderLineEditForm()}
      </Modal>

      {/* ── Update salary (Review Payroll — Before Running) ── */}
      <UpdateSalaryModal
        employee={salaryTarget}
        payrollPeriod={pendingGenerateParams?.period_label}
        onClose={() => setSalaryTarget(null)}
        onUpdated={handleSalaryUpdated}
      />

      {/* ── Edit salary (saved draft / pending / approved payroll) ── */}
      <UpdateSalaryModal
        employee={lineSalaryTarget?.employee || null}
        payrollPeriod={lineSalaryTarget?.payroll?.period_label}
        payrollLine={lineSalaryTarget ? { payrollId: lineSalaryTarget.payroll._id, lineId: lineSalaryTarget.lineId } : null}
        onClose={() => setLineSalaryTarget(null)}
        onUpdated={handleLineSalaryUpdated}
      />

      {/* ── Edit Preview Line Modal (before generate) ── */}
      <Modal
        title={`Edit Line — ${editingPreviewLine?.fullname || editingPreviewLine?.employee_number || ""}`}
        open={isPreviewLineModalOpen}
        onCancel={() => {
          setIsPreviewLineModalOpen(false);
          setEditingPreviewLine(null);
          lineForm.resetFields();
          setLineAllowanceItems([]);
          setLineBenefitItems([]);
          setLineCustomDeductions([]);
          setLineHasInsurance(false);
        }}
        onOk={handleSavePreviewLine}
        okText="Apply & Re-run Preview"
        confirmLoading={isPreviewing}
        width={isMobile ? "94%" : 760}
      >
        <Alert
          type="info"
          showIcon
          message="Changes are applied as overrides and the preview is recomputed — statutory deductions and custom loans/advances update automatically."
          style={{ borderRadius: 8, marginBottom: 16 }}
        />
        {renderLineEditForm()}
      </Modal>

      {/* ── Payroll Details Drawer ── */}
      <Drawer
        title="Payroll Details"
        placement="right"
        width={isMobile ? "100%" : Math.min(1280, window.innerWidth * 0.92)}
        open={isDetailDrawerOpen}
        onClose={() => setIsDetailDrawerOpen(false)}
        styles={{ body: { background: "#f8fafc", padding: 16 } }}
      >
        {selectedPayroll && (
          <div>
            {/* Header card */}
            <div
              style={{
                ...cardStyle,
                padding: "14px 16px",
                marginBottom: 14,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
                flexWrap: "wrap",
              }}
            >
              <div>
                <Text strong style={{ fontSize: 14, display: "block" }}>
                  {selectedPayroll.payroll_id}
                </Text>
                <Text style={{ fontSize: 12, color: "#64748b" }}>
                  {selectedPayroll.department_id?.name} · {dayjs(selectedPayroll.period_start).format("MMM D")} –{" "}
                  {dayjs(selectedPayroll.period_end).format("MMM D, YYYY")}
                </Text>
              </div>
              <Space size={8}>
                  <Tooltip title="Download payroll (Muster Roll) as Excel">
                    <Dropdown
                      trigger={["click"]}
                      menu={{
                        items: [
                          exportTemplateMenuItem(exportTemplate, setExportTemplate),
                          { type: "divider" },
                          { key: "x-default", label: "Default header", onClick: () => exportPayrollToExcel(selectedPayroll, { rounded: roundOff }) },
                          { key: "x-company", label: "Company name header", onClick: () => exportPayrollToExcel(selectedPayroll, { rounded: roundOff, headerMode: "company" }) },
                          { key: "x-dept", label: "Department name header", onClick: () => exportPayrollToExcel(selectedPayroll, { rounded: roundOff, headerMode: "department" }) },
                        ],
                      }}
                    >
                      <Button size="small" icon={<FileExcelOutlined />}>Excel</Button>
                    </Dropdown>
                  </Tooltip>
                  <Tooltip title="Download payroll (Muster Roll) as PDF">
                    <Dropdown
                      trigger={["click"]}
                      menu={{
                        items: [
                          exportTemplateMenuItem(exportTemplate, setExportTemplate),
                          { type: "divider" },
                          { key: "p-default", label: "Default header", onClick: () => exportPayrollToPDF(selectedPayroll, { rounded: roundOff }) },
                          { key: "p-company", label: "Company name header", onClick: () => exportPayrollToPDF(selectedPayroll, { rounded: roundOff, headerMode: "company" }) },
                          { key: "p-dept", label: "Department name header", onClick: () => exportPayrollToPDF(selectedPayroll, { rounded: roundOff, headerMode: "department" }) },
                        ],
                      }}
                    >
                      <Button size="small" icon={<FilePdfOutlined />}>PDF</Button>
                    </Dropdown>
                  </Tooltip>
                  <Tag color={STATUS_CONFIG[selectedPayroll.status]?.color} style={{ margin: 0 }}>
                    {STATUS_CONFIG[selectedPayroll.status]?.label}
                  </Tag>
                </Space>
            </div>

            {/* Totals */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr 1fr",
                gap: 10,
                marginBottom: 14,
              }}
            >
              <StatCard
                title="Gross"
                value={`KES ${fmtTableMoney(selectedPayroll.total_gross)}`}
                icon={<DollarOutlined />}
                color="#3b82f6"
              />
              <StatCard
                title="Deductions"
                value={`KES ${fmtTableMoney(selectedPayroll.total_deductions)}`}
                icon={<DeleteOutlined />}
                color="#ef4444"
              />
              <StatCard
                title="Net Pay"
                value={`KES ${fmtTableMoney(selectedPayroll.total_net)}`}
                icon={<CheckCircleOutlined />}
                color="#10b981"
              />
            </div>

            {/* Deduction breakdown */}
            <div style={{ ...cardStyle, padding: "12px 16px", marginBottom: 14 }}>
              <Text
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  color: "#64748b",
                  textTransform: "uppercase",
                  letterSpacing: "0.5px",
                  display: "block",
                  marginBottom: 10,
                }}
              >
                Deduction Breakdown
              </Text>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {(() => {
                  // Employer-side sums from the lines (fallback = matched 1:1)
                  const erSum = (key: string, eeKey: string) =>
                    (selectedPayroll.lines || []).reduce(
                      (s: number, l: any) => s + (l.deductions?.[key] || l.deductions?.[eeKey] || 0),
                      0
                    );
                  const nssfEr = erSum("employer_nssf", "nssf");
                  const housingEr = erSum("employer_housing_levy", "housing_levy");
                  const nitaEr = erSum("employer_nita", "nita");
                  return [
                    { label: "PAYE", value: selectedPayroll.total_paye },
                    {
                      label: "NSSF",
                      value: (selectedPayroll.total_nssf || 0) + nssfEr,
                      sub: `EE ${fmtTableMoney(selectedPayroll.total_nssf)} · ER ${fmtTableMoney(nssfEr)}`,
                    },
                    { label: "SHA", value: selectedPayroll.total_nhif },
                    {
                      label: "Housing Levy",
                      value: (selectedPayroll.total_housing_levy || 0) + housingEr,
                      sub: `EE ${fmtTableMoney(selectedPayroll.total_housing_levy)} · ER ${fmtTableMoney(housingEr)}`,
                    },
                    { label: "WHT", value: (selectedPayroll as any).total_withholding_tax },
                    {
                      label: "NITA (Employer)",
                      value: nitaEr || selectedPayroll.total_nita,
                    },
                    { label: "Custom", value: selectedPayroll.total_custom_deductions },
                  ];
                })().map((d: any) => (
                  <div
                    key={d.label}
                    style={{
                      background: "#f8fafc",
                      border: "1px solid #e2e8f0",
                      borderRadius: 8,
                      padding: "6px 12px",
                      minWidth: 100,
                    }}
                  >
                    <Text style={{ fontSize: 10, color: "#94a3b8", display: "block" }}>{d.label}</Text>
                    <Text style={{ fontSize: 13, fontWeight: 600 }}>
                      KES {fmtTableMoney(d.value)}
                    </Text>
                    {d.sub && (
                      <Text style={{ fontSize: 10, color: "#64748b", display: "block" }}>{d.sub}</Text>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Lines */}
            <div style={{ ...cardStyle, padding: "12px 16px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                <Text
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    color: "#64748b",
                    textTransform: "uppercase",
                    letterSpacing: "0.5px",
                  }}
                >
                  Payroll Lines ({selectedPayroll.lines?.length || 0})
                </Text>
                <Space size={8}>
                  <Radio.Group
                    size="small"
                    optionType="button"
                    value={showEmployeeNames ? "name" : "number"}
                    onChange={(e) => setShowEmployeeNames(e.target.value === "name")}
                    options={[
                      { label: "Name", value: "name" },
                      { label: "Emp No.", value: "number" },
                    ]}
                  />
                  {selectedPayroll.status === "draft" && (
                    <Text style={{ fontSize: 11, color: "#94a3b8" }}>Draft — lines can be edited</Text>
                  )}
                </Space>
              </div>
              <Table
                dataSource={selectedPayroll.lines || []}
                rowKey={(record: any) => record._id || record.employee_id?._id}
                size="small"
                pagination={false}
                scroll={{ x: 1520, y: 320 }}
                expandable={{
                  expandedRowRender: (line: any) =>
                    renderLineResults(line, selectedPayroll?.period_label),
                  expandRowByClick: true,
                }}
                columns={[
                  ...payrollLineColumns(showEmployeeNames, selectedPayroll?.lines),
                  ...(selectedPayroll.status === "draft" && canUpdatePayroll
                    ? [
                        {
                          title: "",
                          key: "edit",
                          width: 70,
                          render: (_: any, line: any) => (
                            <Space size={0}>
                              <Tooltip title="Edit line — salary, allowances, deductions">
                                <Button
                                  type="text"
                                  size="small"
                                  icon={<EditOutlined style={{ color: primaryColor }} />}
                                  onClick={() => openLineModal(line)}
                                />
                              </Tooltip>
                              <Tooltip title="Edit employee record — department, job title">
                                <Button
                                  type="text"
                                  size="small"
                                  icon={<UserOutlined style={{ color: primaryColor }} />}
                                  onClick={() => openEmployeeQuickEdit(line)}
                                />
                              </Tooltip>
                            </Space>
                          ),
                        },
                      ]
                    : []),
                  ...(canEditLineSalary(selectedPayroll)
                    ? [
                        {
                          title: "",
                          key: "salary",
                          width: 40,
                          render: (_: any, line: any) => (
                            <Tooltip title="Edit salary — updates the employee and recalculates this period's pay and payslip">
                              <Button
                                type="text"
                                size="small"
                                icon={<DollarOutlined style={{ color: primaryColor }} />}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openLineSalary(selectedPayroll, line);
                                }}
                              />
                            </Tooltip>
                          ),
                        },
                      ]
                    : []),
                  ...(["pending_approval", "approved"].includes(selectedPayroll.status) && canApprovePayroll
                    ? [
                        {
                          title: "",
                          key: "revert",
                          width: 40,
                          render: (_: any, line: any) => (
                            <Tooltip title="Return just this employee to drafts">
                              <Button
                                type="text"
                                danger
                                size="small"
                                icon={<CloseCircleOutlined />}
                                loading={bulkBusy}
                                onClick={() => {
                                  const employeeId = String(line.employee_id?._id || line.employee_id);
                                  const empName =
                                    line.employee_id?.user_id?.fullname ||
                                    line.employee_id?.fullname ||
                                    line.employee_id?.employee_number ||
                                    "this employee";
                                  let reason = "";
                                  Modal.confirm({
                                    title: `Return ${empName} to drafts?`,
                                    content: (
                                      <div>
                                        <Text type="secondary" style={{ fontSize: 12 }}>
                                          Only this employee is reverted — the rest of this payroll stays
                                          approved. They land in a new draft payroll you can amend and
                                          re-approve individually.
                                        </Text>
                                        <Input.TextArea
                                          rows={2}
                                          placeholder="Reason (optional)"
                                          style={{ marginTop: 8 }}
                                          onChange={(e) => { reason = e.target.value; }}
                                        />
                                      </div>
                                    ),
                                    okText: "Return to Drafts",
                                    okButtonProps: { danger: true },
                                    onOk: async () => {
                                      setBulkBusy(true);
                                      try {
                                        await payrollLineAction(
                                          selectedPayroll._id,
                                          [employeeId],
                                          "revert",
                                          reason.trim() || undefined
                                        );
                                        const fresh = await getPayrollById(selectedPayroll._id);
                                        setSelectedPayroll(fresh?.data || null);
                                        queryClient.invalidateQueries({ queryKey: ["payrolls"] });
                                      } finally {
                                        setBulkBusy(false);
                                      }
                                    },
                                  });
                                }}
                              />
                            </Tooltip>
                          ),
                        },
                      ]
                    : []),
                ]}
              />
            </div>
          </div>
        )}
      </Drawer>

      {/* ── Quick Employee-Record Edit (Department / Job Title) ── */}
      <Modal
        title={`Edit Employee — ${quickEditEmployee?.fullname || quickEditEmployee?.employee_number || ""}`}
        open={isEmployeeQuickEditOpen}
        onCancel={() => {
          setIsEmployeeQuickEditOpen(false);
          setQuickEditEmployee(null);
          employeeQuickEditForm.resetFields();
        }}
        onOk={handleSaveEmployeeQuickEdit}
        okText="Save"
        confirmLoading={updateEmployeeQuickMutation.isLoading}
        destroyOnClose
      >
        <Text type="secondary" style={{ fontSize: 12, display: "block", marginBottom: 12 }}>
          Updates the employee's own record — not just this payroll. Changing the department
          here does not move this employee's line between payrolls; it only takes effect on
          future payroll runs.
        </Text>
        <Form form={employeeQuickEditForm} layout="vertical">
          <Form.Item name="department_id" label="Department">
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder="Select department"
              options={departments.map((d: any) => ({
                value: d._id,
                label: d.code ? `${d.name} (${d.code})` : d.name,
              }))}
            />
          </Form.Item>
          <Form.Item name="job_title" label="Job Title">
            <Input placeholder="e.g., Accountant" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};

export default PayrollManagement;
