import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActionType,
  type ProColumns,
  ProFormInstance,
  ProTable,
} from "@ant-design/pro-components";
import ExpandedRowContent from "./ExpandableInvoice";
import {
  Button, DatePicker, Drawer, Form, Input, InputNumber,
  Modal, Select, App, Tooltip, Typography, Dropdown, Tag, Divider,
} from "antd";
import {
  DollarOutlined, EditOutlined, FileDoneOutlined,
  FileTextOutlined, FilePdfOutlined, MoreOutlined,
  PrinterOutlined, UserOutlined, SafetyCertificateOutlined,
  DeleteOutlined, PlusOutlined, CopyOutlined, StopOutlined, SettingOutlined, NumberOutlined,
  EyeOutlined, ReloadOutlined, CheckCircleOutlined, FileSearchOutlined,
} from "@ant-design/icons";
import { patchInvoice, verifyDigiTax } from "@services/accounting/invoice";
import { refreshInvoiceEtr } from "@services/accounting/digiTax";
import InvoiceAppearanceSettings from "@pages/Settings/systemSetup/InvoiceAppearanceSettings";
import { getAllInvoices } from "@services/cart";
import { fetchAllCustomers } from "@services/customers";
import { convertQuoteToInvoice, recordInvoicePayment, deleteInvoice, duplicateInvoice, voidInvoice, postInvoice } from "@services/accounting/invoice";
import { fetchAllPaymentMethods } from "@services/paymentMethod";
import { getAllAccounts } from "@services/accounting/accounts";
import { generateTaxInvoice } from "@services/accounting/digiTax";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import useSystemDetails from "@hooks/useSystemDetails";
import { useTenantModules } from "@hooks/useTenantModules";
import { Template6Clean, displayStatus } from "./InvoiceTemplates";
import ManualInvoiceModal from "./ManualInvoiceModal";
import EditInvoiceNumberModal from "./EditInvoiceNumberModal";
import NoteDetailDrawer from "../NoteDetailDrawer";
import NoteFormDrawer from "../NoteFormDrawer";
import ProjectTagCell from "@components/accounting/ProjectTagCell";
import AccountFormDrawer from "@pages/ChartOfAccounts/AccountFormDrawer";
import dayjs from "dayjs";
import { THEME_C } from "@utils/getPrimaryColor";
import { inlineImages } from "@utils/inlineImages";
import { saveCanvasAsA4Pdf } from "@utils/invoicePdf";
import PeriodFilter, { defaultPeriod, periodRange, isDefaultPeriod, type PeriodValue } from "@components/PeriodFilter";
import { SearchOutlined } from "@ant-design/icons";

const { Text } = Typography;

// ── Palette ────────────────────────────────────────────────────────────────
const C = THEME_C;

/** Round to cents: float subtraction leaves values like 0.009999999776. */
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** "12345.6" → "12,345.6": commas in the whole part only, never in the decimals. */
const moneyFormatter = (v?: string | number) => {
  if (v === undefined || v === null || v === "") return "";
  const [whole, dec] = String(v).split(".");
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (dec !== undefined ? `.${dec}` : "");
};

const fmt = (v: number) =>
  (v || 0).toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ── Mobile hook ────────────────────────────────────────────────────────────
const useIsMobile = () => {
  const [v, setV] = useState(window.innerWidth < 768);
  useEffect(() => {
    const h = () => setV(window.innerWidth < 768);
    window.addEventListener("resize", h);
    return () => window.removeEventListener("resize", h);
  }, []);
  return v;
};

// ── Payment terms ──────────────────────────────────────────────────────────
const PAYMENT_TERMS = [
  "Due on Receipt", "Net 7", "Net 14", "Net 30",
  "Net 60", "Net 90", "50% Upfront", "Cash on Delivery",
].map((v) => ({ label: v, value: v }));

// ── Status tags ────────────────────────────────────────────────────────────
const STATUS_CFG: Record<string, { bg: string; color: string; border: string; dot: string }> = {
  Draft: { bg: "#fffbeb", color: "#d97706", border: "#fde68a", dot: "#f59e0b" },
  Pending: { bg: "#eff6ff", color: "#2563eb", border: "#bfdbfe", dot: "#3b82f6" },
  Partially_Paid: { bg: "#fff7ed", color: "#ea580c", border: "#fed7aa", dot: "#f97316" },
  // Older partly paid invoices were saved as "Partial"
  Partial: { bg: "#fff7ed", color: "#ea580c", border: "#fed7aa", dot: "#f97316" },
  Paid: { bg: "#f0fdf4", color: "#059669", border: "#bbf7d0", dot: "#10b981" },
  Overdue: { bg: "#fef2f2", color: "#dc2626", border: "#fecaca", dot: "#ef4444" },
  Voided: { bg: C.bg, color: C.subText, border: C.border, dot: "#94a3b8" },
  Cancelled: { bg: C.bg, color: C.subText, border: C.border, dot: "#94a3b8" },
};

/** Balance left after payments and sales receipts. */
const balanceDue = (r: any) => {
  const paid = (r.payments || r.payment_ids || []).reduce((s: number, p: any) => s + (p.amount || 0), 0);
  const receipts = (r.salesReceipts || []).reduce((s: number, x: any) => s + (x.grand_total || 0), 0);
  return round2(Math.max(0, (r.grand_total || 0) - paid - receipts));
};

/** Open for payment: not a quote, not voided / cancelled, and money still owed. */
const isPayable = (r: any) =>
  ["Pending", "Partially_Paid", "Partial", "Overdue"].includes(r.status) ||
  (!["Draft", "Voided", "Cancelled"].includes(r.status) && balanceDue(r) > 0.001);

const StatusTag = ({ status }: { status?: string }) => {
  if (!status) return null;
  const s = STATUS_CFG[status] ?? STATUS_CFG.Voided;
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 5,
      borderRadius: 20, padding: "3px 10px",
      fontSize: 11, fontWeight: 600, letterSpacing: "0.2px",
      background: s.bg, color: s.color, border: `1px solid ${s.border}`,
    }}>
      <span style={{
        width: 6, height: 6, borderRadius: "50%", background: s.dot, flexShrink: 0,
      }} />
      {status === "Draft" ? "Quote" : status.replace("_", " ")}
    </span>
  );
};

const ClosedByTag = ({ username }: { username?: string }) =>
  username ? (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 4,
      borderRadius: 20, padding: "3px 10px",
      fontSize: 11, fontWeight: 600, background: "#f0fdf4",
      color: C.green, border: "1px solid #bbf7d0",
    }}>
      <UserOutlined style={{ fontSize: 10 }} />{username}
    </span>
  ) : (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 4,
      borderRadius: 20, padding: "3px 10px",
      fontSize: 11, fontWeight: 600, background: "#fef2f2",
      color: C.red, border: "1px solid #fecaca",
    }}>
      Deleted
    </span>
  );

// ── Modal helpers ──────────────────────────────────────────────────────────
const modalTitle = (icon: React.ReactNode, iconColor: string, label: string) => (
  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
    <div style={{
      background: C.primaryLight, borderRadius: 7,
      padding: "4px 6px", color: iconColor, fontSize: 14, lineHeight: 1,
    }}>
      {icon}
    </div>
    <Text strong style={{ fontSize: 14, color: C.darkText }}>{label}</Text>
  </div>
);

const modalFooter = (
  onCancel: () => void, onOk: () => void,
  loading: boolean, okLabel: string, okColor = C.primary,
) => [
    <Button key="cancel" onClick={onCancel} style={{ borderRadius: 8 }}>Cancel</Button>,
    <Button key="submit" type="primary" loading={loading} onClick={onOk}
      style={{ background: okColor, borderColor: okColor, borderRadius: 8 }}>
      {okLabel}
    </Button>,
  ];

// ── Filters (same layout as Bills / Expenses / Sales Receipts) ───────────────
const QUICK_FILTER_OPTIONS = [
  { label: "Not Posted", value: "not_posted" },
  { label: "Due (Pending / Partial / Overdue)", value: "due" },
  { label: "Pending", value: "pending" },
  { label: "Paid", value: "paid" },
  { label: "Overdue", value: "overdue" },
];

// Quick filter → API status / posted params (quotes are always Drafts)
const statusParamsFor = (quotesOnly: boolean, quickFilter?: string): Record<string, string> => {
  if (quotesOnly) return { status: "Draft" };
  if (quickFilter === "not_posted") return { posted: "false" };
  if (quickFilter === "due") return { status: "Pending,Partially_Paid,Partial,Overdue" };
  if (quickFilter === "pending") return { status: "Pending" };
  if (quickFilter === "paid") return { status: "Paid" };
  if (quickFilter === "overdue") return { status: "Overdue" };
  return {};
};

const SummaryCard: React.FC<{ label: string; value: string; sub?: string; color: string; bg: string }> = ({
  label, value, sub, color, bg,
}) => (
  <div style={{
    flex: "1 1 150px", background: bg,
    border: `1px solid ${color}20`, borderLeft: `3px solid ${color}`,
    borderRadius: 8, padding: "10px 14px",
  }}>
    <Text style={{
      fontSize: 10, color: C.subText, textTransform: "uppercase",
      letterSpacing: "0.4px", fontWeight: 700, display: "block", marginBottom: 4,
    }}>{label}</Text>
    <Text strong style={{ fontSize: 14, color }}>{value}</Text>
    {sub && <Text style={{ fontSize: 11, color: C.subText, display: "block" }}>{sub}</Text>}
  </div>
);

// Cards computed from the loaded invoices — the list endpoint returns every match
const InvoiceSummaryCards: React.FC<{ rows: any[]; quotesOnly: boolean }> = ({ rows, quotesOnly }) => {
  if (quotesOnly) {
    const value = rows.reduce((s, r) => s + (Number(r.grand_total) || 0), 0);
    return (
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <SummaryCard label="Quotes" value={String(rows.length)} color="#8b5cf6" bg="#f5f3ff" />
        <SummaryCard label="Quoted Value" value={`KES ${fmt(value)}`} color="#0E388A" bg="#eff6ff" />
      </div>
    );
  }
  const live = rows.filter((r) => !["Voided", "Draft", "Cancelled"].includes(r.status));
  const invoiced = live.reduce((s, r) => s + (Number(r.grand_total) || 0), 0);
  const paid = live.reduce((s, r) => s + (Number(r.amount_paid) || 0), 0);
  const outstanding = live.filter(isPayable).reduce((s, r) => s + (Number(r.amount_due) || 0), 0);
  const overdue = live.filter((r) =>
    r.status === "Overdue" || (isPayable(r) && r.due_date && dayjs(r.due_date).isBefore(dayjs(), "day"))
  );
  return (
    <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
      <SummaryCard label="Total Invoiced" value={`KES ${fmt(invoiced)}`} sub={`${live.length} invoices`} color="#0E388A" bg="#eff6ff" />
      <SummaryCard label="Paid" value={`KES ${fmt(paid)}`} color="#16a34a" bg="#f0fdf4" />
      <SummaryCard label="Outstanding" value={`KES ${fmt(outstanding)}`} color="#ef4444" bg="#fef2f2" />
      <SummaryCard label="Overdue" value={String(overdue.length)} sub={`KES ${fmt(overdue.reduce((s, r) => s + (Number(r.amount_due) || 0), 0))}`} color="#f59e0b" bg="#fffbeb" />
    </div>
  );
};

// ── Zoho-style Mobile Invoice Card (entire card clickable) ─────────────────
// Matches the API's rules (PATCH /accounting/invoices/:id with order_no):
// not POS sales, voided/cancelled invoices, or ones already on eTIMS
const canRenumber = (record: any) => {
  const dt = record?.digitax || {};
  return record?.source !== "pos"
    && !["Voided", "Cancelled"].includes(record?.status)
    && !dt.sale_id
    && !["Verified", "COMPLETED", "Submitted"].includes(dt.submission_status);
};

const MobileInvoiceCard: React.FC<{
  record: any;
  onConvert: (r: any) => void;
  onPay: (r: any) => void;
  onEdit: (r: any) => void;
  onRenumber: (r: any) => void;
  onExpand: (r: any) => void;
  onOpenNote: (noteId: string) => void;
  onEtr: (r: any) => void;
  onDelete: (r: any) => void;
  onPaymentsChanged?: () => void;
  expanded: boolean;
  isAdmin: boolean;
}> = ({ record, onConvert, onPay, onEdit, onRenumber, onExpand, onOpenNote, onEtr, onDelete, onPaymentsChanged, expanded, isAdmin }) => {
  const isDraft = record.status === "Draft";
  const payable = isPayable(record);
  const needsEtr = !isDraft && !record.etr_enabled;

  const actionItems = [
    ...(isDraft ? [
      { key: "print", label: "Print Quote", icon: <PrinterOutlined /> },
      { key: "convert", label: "Convert to Invoice", icon: <FileDoneOutlined /> },
    ] : []),
    ...(payable ? [{ key: "pay", label: "Make Payment", icon: <DollarOutlined /> }] : []),
    ...(needsEtr ? [{ key: "etr", label: "Submit Etims", icon: <SafetyCertificateOutlined /> }] : []),
    { key: "edit", label: "Edit", icon: <EditOutlined /> },
    ...(canRenumber(record) ? [{ key: "renumber", label: isDraft ? "Edit Quote No." : "Edit Invoice No.", icon: <NumberOutlined /> }] : []),
    ...(isAdmin && !record.etr_enabled ? [{ key: "delete", label: "Delete", icon: <DeleteOutlined />, danger: true }] : []),
  ];

  const handleMenuClick = ({ key }: { key: string }) => {
    if (key === "print") printQuote(record);
    if (key === "convert") onConvert(record);
    if (key === "pay") onPay(record);
    if (key === "edit") onEdit(record);
    if (key === "renumber") onRenumber(record);
    if (key === "etr") onEtr(record);
    if (key === "delete") onDelete(record);
  };

  return (
    <div
      onClick={() => onExpand(record)}
      style={{
        background: "#fff",
        border: `1px solid ${expanded ? C.primary : C.border}`,
        borderLeft: `3px solid ${expanded ? C.primary : STATUS_CFG[record.status]?.dot || "#94a3b8"}`,
        borderRadius: 10,
        padding: "12px 14px",
        marginBottom: 8,
        cursor: "pointer",
        transition: "all 0.15s ease",
        boxShadow: expanded ? `0 2px 12px rgba(108,28,44,0.08)` : "none",
      }}
    >
      {/* Top row */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 6 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {isDraft
            ? <FileTextOutlined style={{ color: C.orange, fontSize: 13 }} />
            : <FileDoneOutlined style={{ color: C.blue, fontSize: 13 }} />}
          <Text strong style={{ fontSize: 13, color: C.darkText }}>{record.order_no}</Text>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <StatusTag status={record.status} />
          {record.status !== "Draft" && record.status !== "Voided" && (
            record.journal_entry_id ? (
              <Tag color="green" style={{ fontSize: 9, borderRadius: 4 }}>
                Posted
              </Tag>
            ) : (
              <Tag color="red" style={{ fontSize: 9, borderRadius: 4 }}>
                Not Posted
              </Tag>
            )
          )}
          {record.status !== "Draft" && (
            record.etr_enabled ? (
              <Tag color="green" style={{ fontSize: 9, borderRadius: 4 }}>
                ETR
              </Tag>
            ) : (
              <Tag color="orange" style={{ fontSize: 9, borderRadius: 4 }}>
                No ETR
              </Tag>
            )
          )}
          <Dropdown
            menu={{ items: actionItems, onClick: handleMenuClick }}
            trigger={["click"]}
          >
            <Button
              size="small"
              icon={<MoreOutlined />}
              style={{ borderRadius: 6, border: `1px solid ${C.border}` }}
              onClick={(e) => e.stopPropagation()}
            />
          </Dropdown>
        </div>
      </div>

      {/* Customer & amount */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
        <Text style={{ fontSize: 12, color: C.darkText, fontWeight: 500 }}>
          {record.customer_id?.company_name || record.customer_id?.customer_name || record.customer_id?.name || record.counterparty_name || "—"}
        </Text>
        <Text strong style={{ fontSize: 13, color: C.primary }}>
          {record.grand_total ? `KES ${fmt(record.grand_total)}` : "—"}
        </Text>
      </div>

      {/* Meta row */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={{ fontSize: 11, color: C.subText }}>
          {record.createdAt ? dayjs(record.createdAt).format("DD MMM YYYY") : "—"}
          {record.table_id?.name ? ` · ${record.table_id.name}` : ""}
        </Text>
        {record.status !== "Draft" && (() => {
          // Calculate amount due including sales receipts
          const regularPayments = (record.payments || record.payment_ids || []).reduce((s: number, p: any) => s + (p.amount || 0), 0);
          const salesReceiptsTotal = (record.salesReceipts || []).reduce((s: number, r: any) => s + (r.grand_total || 0), 0);
          const calculatedAmountDue = Math.max(0, (record.grand_total || 0) - regularPayments - salesReceiptsTotal);
          if (calculatedAmountDue > 0) {
            return (
              <Text style={{ fontSize: 11, color: C.orange, fontWeight: 600 }}>
                Due: KES {fmt(calculatedAmountDue)}
              </Text>
            );
          }
          return null;
        })()}
      </div>

      {/* Expanded details */}
      {expanded && (
        <div
          style={{ marginTop: 12, paddingTop: 12, borderTop: `1px solid ${C.border}` }}
          onClick={(e) => e.stopPropagation()}
        >
          <ExpandedRowContent record={record} onOpenNote={onOpenNote} onPaymentsChanged={onPaymentsChanged} />
        </div>
      )}
    </div>
  );
};

// ── Convert modal ──────────────────────────────────────────────────────────
const ConvertModal: React.FC<{
  invoice: any; open: boolean; onClose: () => void; onSuccess: () => void;
}> = ({ invoice, open, onClose, onSuccess }) => {
  const [form] = Form.useForm();
  const { message } = App.useApp();
  const mutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) => convertQuoteToInvoice(id, data),
    onSuccess: () => {
      message.success("Quote converted to invoice");
      form.resetFields(); onSuccess(); onClose();
    },
  });
  const handleOk = async () => {
    const v = await form.validateFields();
    mutation.mutate({ id: invoice._id, data: { due_date: v.due_date?.toISOString(), notes: v.notes, terms: v.terms } });
  };
  return (
    <Modal open={open} onCancel={onClose} destroyOnClose
      style={{ top: 20 }} width="min(480px, 96vw)"
      styles={{ body: { padding: "20px 24px" } }}
      title={modalTitle(<FileDoneOutlined />, C.blue, `Convert Quote — ${invoice?.order_no}`)}
      footer={modalFooter(onClose, handleOk, mutation.isPending, "Convert to Invoice", C.blue)}
    >
      <Form form={form} layout="vertical">
        <Form.Item name="due_date" label="Due Date" rules={[{ required: true, message: "Due date required" }]}>
          <DatePicker style={{ width: "100%", borderRadius: 8 }} format="DD MMM YYYY" />
        </Form.Item>
        <Form.Item name="terms" label="Payment Terms">
          <Select placeholder="Select payment terms" allowClear options={PAYMENT_TERMS} style={{ borderRadius: 8 }} />
        </Form.Item>
        <Form.Item name="notes" label="Notes">
          <Input.TextArea rows={2} style={{ borderRadius: 8 }} />
        </Form.Item>
      </Form>
    </Modal>
  );
};

// ── Payment modal ──────────────────────────────────────────────────────────
const PaymentModal: React.FC<{
  invoice: any; open: boolean; onClose: () => void; onSuccess: () => void;
}> = ({ invoice, open, onClose, onSuccess }) => {
  const [form] = Form.useForm();
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const [addDepositAccountOpen, setAddDepositAccountOpen] = useState(false);
  
  const storedTenant = localStorage.getItem("tenant");
  const tenant = storedTenant ? JSON.parse(storedTenant) : null;
  const shopId = tenant?.shop_id || "";
  
  const { data: methodsData } = useQuery({
    queryKey: ["payment-methods"], queryFn: () => fetchAllPaymentMethods({}), enabled: open,
  });
  
     const { data: accountsData } = useQuery({
         queryKey: ["chart-of-accounts"],
         queryFn: () => getAllAccounts({}),
         enabled: open,
     });
     
  const allAccounts = accountsData?.accounts || [];

     const assetAccounts = allAccounts.filter(
        (a: any) => a.account_type === "ASSET" && a.is_active
    );
  const assetAccountOptions = assetAccounts.map((a: any) => ({
    label: `${a.account_code} — ${a.account_name}`,
    value: a._id,
  }));
  
  const methodOptions = (methodsData || []).map((m: any) => ({ label: m.name, value: m._id }));
  
  // ── Helper: dropdown footer factory ─────────────────────────────────────────
  const dropdownFooter = (label: string, onAdd: () => void) => (
    <>
      <Divider style={{ margin: "4px 0" }} />
      <Button
        type="link"
        icon={<PlusOutlined />}
        style={{ width: "100%", textAlign: "left", padding: "4px 8px" }}
        onMouseDown={(e) => {
          e.preventDefault();
          onAdd();
        }}
      >
        {label}
      </Button>
    </>
  );
  
  const handleAccountAdded = () => {
    queryClient.invalidateQueries({ queryKey: ["chart-of-accounts"] });
  };
  
  // Calculate amount due including sales receipts
  const regularPayments = (invoice?.payments || invoice?.payment_ids || []).reduce((s: number, p: any) => s + (p.amount || 0), 0);
  const salesReceiptsTotal = (invoice?.salesReceipts || []).reduce((s: number, r: any) => s + (r.grand_total || 0), 0);
  const amountDue = round2(Math.max(0, (invoice?.grand_total || 0) - regularPayments - salesReceiptsTotal));
  const mutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) => recordInvoicePayment(id, data),
    onSuccess: () => {
      message.success("Payment recorded successfully");
      form.resetFields(); onSuccess(); onClose();
    },
  });
  const handleOk = async () => {
    const v = await form.validateFields();
    mutation.mutate({ 
      id: invoice._id, 
      data: { 
        amount: v.amount, 
        method_id: v.method_id, 
        account_id: v.account_id,
        reference: v.reference, 
        notes: v.notes,
        payment_date: v.payment_date ? dayjs(v.payment_date).toISOString() : undefined,
      } 
    });
  };
  return (
    <>
    <Modal open={open} onCancel={onClose} destroyOnClose
      style={{ top: 20 }} width="min(480px, 96vw)"
      styles={{ body: { padding: "20px 24px" } }}
      title={modalTitle(<DollarOutlined />, C.green, `Make Payment — ${invoice?.order_no}`)}
      footer={modalFooter(onClose, handleOk, mutation.isLoading, "Record Payment", C.green)}
    >
      <div style={{
        background: "#f0fdf4", border: "1px solid #bbf7d0",
        borderRadius: 8, padding: "10px 14px", marginBottom: 16,
        display: "flex", justifyContent: "space-between", alignItems: "center",
      }}>
        <Text style={{ fontSize: 12, color: C.subText }}>Balance Due</Text>
        <Text strong style={{ fontSize: 15, color: C.green }}>KES {fmt(amountDue)}</Text>
      </div>
      <Form form={form} layout="vertical" initialValues={{ amount: amountDue, payment_date: dayjs() }}>
        <Form.Item name="method_id" label="Payment Method" rules={[{ required: true }]}>
          <Select showSearch placeholder="M-Pesa / Bank / Cash"
            options={methodOptions} optionFilterProp="label" style={{ borderRadius: 8 }} />
        </Form.Item>
        <Form.Item 
          name="account_id" 
          label="Deposit Account"
          rules={[{ required: true, message: "Select the account receiving payment" }]}
          tooltip="Choose the cash or bank account where this payment is deposited."
        >
          <Select 
            showSearch 
            placeholder="e.g. Cash on Hand, Bank, M-Pesa Float"
            optionFilterProp="label"
            options={assetAccountOptions}
            notFoundContent="No asset accounts found — add them in Chart of Accounts"
            allowClear
            style={{ borderRadius: 8 }} 
            dropdownRender={(menu) => (
              <>
                {menu}
                {dropdownFooter("Add Asset Account", () => setAddDepositAccountOpen(true))}
              </>
            )}
          />
        </Form.Item>
        <Form.Item name="amount" label="Amount (KES)"
          rules={[{ required: true }, { type: "number", min: 0.01, max: amountDue }]}>
          <InputNumber style={{ width: "100%", borderRadius: 8 }}
            min={0.01} max={amountDue} precision={2}
            formatter={moneyFormatter}
            parser={(v) => v!.replace(/,/g, "") as any} />
        </Form.Item>
        <Form.Item
          name="payment_date"
          label="Payment Date"
          rules={[{ required: true, message: "Pick the date the money was received" }]}
          tooltip="Backdate it if the money came in earlier. The journal entry uses this date."
        >
          <DatePicker
            showTime={{ format: "HH:mm" }}
            format="DD MMM YYYY HH:mm"
            disabledDate={(d) => d.isAfter(dayjs(), "day")}
            style={{ width: "100%", borderRadius: 8 }}
          />
        </Form.Item>
        <Form.Item name="reference" label="Reference / Transaction Code">
          <Input placeholder="M-Pesa code, cheque no..." style={{ borderRadius: 8 }} />
        </Form.Item>
        <Form.Item name="notes" label="Notes">
          <Input placeholder="Optional" style={{ borderRadius: 8 }} />
        </Form.Item>
      </Form>
    </Modal>

    <AccountFormDrawer
      open={addDepositAccountOpen}
      onClose={() => setAddDepositAccountOpen(false)}
      onSuccess={() => {
        setAddDepositAccountOpen(false);
        handleAccountAdded();
      }}
      accounts={allAccounts}
      shopId={shopId}
    />
    </>
  );
};

// ── Print quote ────────────────────────────────────────────────────────────
const printQuote = (record: any) => {
  const lines = record.items || [];
  const html = `<!DOCTYPE html>
<html>
<head>
  <title>Quote ${record.order_no}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Arial, sans-serif; padding: 32px; font-size: 13px; color: #222; }
    h2 { font-size: 22px; margin-bottom: 2px; letter-spacing: 1px; }
    .badge { display: inline-block; background: #f59e0b; color: #fff; font-size: 11px; padding: 2px 8px; border-radius: 4px; margin-bottom: 16px; }
    .meta { color: #555; margin-bottom: 24px; line-height: 1.8; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
    th { background: #f5f5f5; text-align: left; padding: 8px 10px; border-bottom: 2px solid #ddd; font-size: 12px; }
    td { padding: 8px 10px; border-bottom: 1px solid #eee; }
    .totals-wrap { display: flex; justify-content: flex-end; }
    .totals { width: 280px; }
    .totals tr td { border: none; padding: 4px 6px; }
    .totals tr td:first-child { color: #555; }
    .totals tr td:last-child { text-align: right; font-weight: 500; }
    .grand td { font-weight: bold; font-size: 15px; border-top: 2px solid #222; padding-top: 8px !important; }
    .footer { margin-top: 40px; color: #aaa; font-size: 11px; border-top: 1px solid #eee; padding-top: 12px; }
  </style>
</head>
<body>
  <h2>QUOTE</h2>
  <div class="badge">Draft — Not a Tax Invoice</div>
  <div class="meta">
    <strong>Quote No:</strong> ${record.order_no || "—"}<br/>
    <strong>Date:</strong> ${record.issue_date ? new Date(record.issue_date).toLocaleDateString("en-KE", { day: "2-digit", month: "short", year: "numeric" }) : "—"}<br/>
    <strong>Customer:</strong> ${record.counterparty_name || record.customer_id?.customer_name || "—"}<br/>
    ${record.notes ? `<strong>Notes:</strong> ${record.notes}<br/>` : ""}
    ${record.terms ? `<strong>Terms:</strong> ${record.terms}` : ""}
  </div>
  <table>
    <thead>
      <tr><th>#</th><th>Description</th><th>Qty</th><th>Unit Price (KES)</th><th>VAT (KES)</th><th>Total (KES)</th></tr>
    </thead>
    <tbody>
      ${lines.length
      ? lines.map((l: any, i: number) => `<tr>
            <td>${i + 1}</td><td>${l.description || "—"}</td><td>${l.quantity}</td>
            <td style="text-align:right">${fmt(l.price || 0)}</td>
            <td style="text-align:right">${fmt(l.vat_amount || 0)}</td>
            <td style="text-align:right">${fmt((l.price * l.quantity) + (l.vat_amount || 0))}</td>
          </tr>`).join("")
      : `<tr><td colspan="6" style="text-align:center;color:#999;padding:16px">No line items</td></tr>`}
    </tbody>
  </table>
  <div class="totals-wrap">
    <table class="totals">
      <tr><td>Subtotal</td><td>KES ${fmt(record.subtotal || 0)}</td></tr>
      <tr><td>VAT</td><td>KES ${fmt(record.total_vat_amount || 0)}</td></tr>
      <tr class="grand"><td>Grand Total</td><td>KES ${fmt(record.grand_total || 0)}</td></tr>
    </table>
  </div>
  <div class="footer">This is a quotation only and does not constitute a tax invoice.</div>
</body>
</html>`;
  const iframe = document.createElement("iframe");
  iframe.style.cssText = "position:fixed;top:0;left:0;width:0;height:0;border:none;opacity:0;";
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc) return;
  doc.open(); doc.write(html); doc.close();
  iframe.onload = () => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => document.body.removeChild(iframe), 1000);
  };
};

// ── Main ───────────────────────────────────────────────────────────────────
const InvoicesTable = ({ quotesOnly = false }: { quotesOnly?: boolean }) => {
  const isMobile = useIsMobile();
  const actionRef = useRef<ActionType>();
  const formRef = useRef<ProFormInstance>();
  const queryClient = useQueryClient();
  const { message } = App.useApp();

  // Check if Pesa (accounting) is enabled
  const storedTenant = localStorage.getItem("tenant");
  const tenant = storedTenant ? JSON.parse(storedTenant) : null;
  const hasPesa = !!(tenant?.accounting_database?.enabled || tenant?.modules?.accounting);
  const shopId = tenant?.shop_id || "";

  // Check if user is admin
  const storedUser = localStorage.getItem("user");
  const user = storedUser ? JSON.parse(storedUser) : null;
  const isAdmin = user?.role === "admin";

  const [convertTarget, setConvertTarget] = useState<any>(null);
  const [payTarget, setPayTarget] = useState<any>(null);
  const [editTarget, setEditTarget] = useState<any>(null);
  const [renumberTarget, setRenumberTarget] = useState<any>(null);
  const [deleteTarget, setDeleteTarget] = useState<any>(null);
  const [voidTarget, setVoidTarget] = useState<any>(null);
  const [voidReason, setVoidReason] = useState("");
  const [creditNoteTarget, setCreditNoteTarget] = useState<any>(null);
  // Invoice opened from the ⋮ menu in a side drawer, on the chosen tab
  const [viewTarget, setViewTarget] = useState<{ record: any; tab: string } | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [expandedRowKeys, setExpandedRowKeys] = useState<React.Key[]>([]);
  const [mobileData, setMobileData] = useState<any[]>([]);
  const [mobileLoading, setMobileLoading] = useState(false);
  const [mobilePage, setMobilePage] = useState(1);
  const [mobileTotal, setMobileTotal] = useState(0);
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [noteDetailOpen, setNoteDetailOpen] = useState(false);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [etrSubmitting, setEtrSubmitting] = useState<string | null>(null);
  const [pdfRecord, setPdfRecord] = useState<any>(null);
  const pdfRef = useRef<HTMLDivElement>(null);
  const sys = useSystemDetails();
  const { hasPOS } = useTenantModules();

  // ── Filters (shared by desktop and mobile) ──────────────────────────────
  const [period, setPeriod] = useState<PeriodValue>(defaultPeriod);
  const [quickFilter, setQuickFilter] = useState<string | undefined>();
  const [customerFilter, setCustomerFilter] = useState<string | undefined>();
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  // Everything the list returned for the current filters — feeds the cards
  const [loadedInvoices, setLoadedInvoices] = useState<any[]>([]);

  // Debounce the free-text search so each keystroke doesn't refetch
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  const filterParams = useMemo(() => {
    const [start, end] = periodRange(period);
    return {
      start_date: start.startOf("day").toISOString(),
      end_date: end.endOf("day").toISOString(),
      customer_id: customerFilter,
      search: search || undefined,
      ...statusParamsFor(quotesOnly, quickFilter),
    };
  }, [period, customerFilter, search, quickFilter, quotesOnly]);

  const filtersActive = !!(quickFilter || customerFilter || search) || !isDefaultPeriod(period);
  const clearFilters = () => {
    setQuickFilter(undefined);
    setCustomerFilter(undefined);
    setSearchInput("");
    setSearch("");
    setPeriod(defaultPeriod());
  };

  const { data: filterCustomersRaw } = useQuery({
    queryKey: ["customers-select-invoices-filter"],
    queryFn: () => fetchAllCustomers({ limit: 1000 }),
    staleTime: 60_000,
  });
  const filterCustomers: any[] = Array.isArray(filterCustomersRaw)
    ? filterCustomersRaw
    : (filterCustomersRaw as any)?.customers || (filterCustomersRaw as any)?.data || [];
  const customerOptions = filterCustomers.map((c: any) => ({
    label: c.customer_name || c.company_name || c.code,
    value: c._id,
  }));

  const filterBar = (
    <div style={{
      background: "#fff", border: `1px solid ${C.border}`, borderRadius: 10,
      padding: "12px 14px", marginBottom: 12, display: "flex", flexDirection: "column", gap: 10,
    }}>
      <PeriodFilter value={period} onChange={setPeriod} />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        {!quotesOnly && (
          <Select
            allowClear
            placeholder="All statuses"
            value={quickFilter}
            onChange={setQuickFilter}
            style={{ width: 230 }}
            options={QUICK_FILTER_OPTIONS}
          />
        )}
        <Select
          allowClear
          showSearch
          placeholder="All customers"
          value={customerFilter}
          onChange={setCustomerFilter}
          options={customerOptions}
          optionFilterProp="label"
          style={{ width: 220 }}
        />
        <Input
          allowClear
          prefix={<SearchOutlined style={{ color: C.subText }} />}
          placeholder={quotesOnly ? "Quote no or customer" : "Invoice no, order no or customer"}
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          style={{ width: 260, borderRadius: 8 }}
        />
        {filtersActive && (
          <Button type="link" onClick={clearFilters} style={{ paddingInline: 4 }}>
            Clear filters
          </Button>
        )}
      </div>
      <InvoiceSummaryCards rows={loadedInvoices} quotesOnly={quotesOnly} />
    </div>
  );

  useEffect(() => {
    if (!pdfRecord || !pdfRef.current) return;
    const capture = async () => {
      try {
        const html2canvas = (await import("html2canvas")).default;
        // Logos are cross-origin — inline them so they aren't dropped from the capture
        await inlineImages(pdfRef.current!);
        const canvas = await html2canvas(pdfRef.current!, { scale: 2, useCORS: true, allowTaint: true });
        await saveCanvasAsA4Pdf(canvas, `Invoice-${pdfRecord.order_no || pdfRecord.invoice_no}_${dayjs().format("YYYYMMDD")}.pdf`);
      } catch (e) {
        console.error("PDF download failed", e);
        message.error("Failed to download PDF");
      } finally {
        setPdfRecord(null);
      }
    };
    const timer = setTimeout(capture, 250);
    return () => clearTimeout(timer);
  }, [pdfRecord]);

  // Client-side paging of the loaded list; a filter change goes back to page 1
  const [queryParams, setQueryParams] = useState({ page: 1, limit: 10 });
  useEffect(() => {
    setQueryParams((p) => ({ ...p, page: 1 }));
  }, [filterParams]);

  const handleOpenNote = (noteId: string) => {
    setSelectedNoteId(noteId);
    setNoteDetailOpen(true);
  };

  const refreshTable = () => {
    queryClient.invalidateQueries({ queryKey: ["invoices-unsettled"] });
    if (isMobile) {
      loadMobileData();
    } else {
      actionRef.current?.reload();
    }
  };

  // The list endpoint returns every match at once (no server paging), so
  // mobile loads the lot and shows it in slices
  const loadMobileData = async () => {
    setMobileLoading(true);
    try {
      const data = await getAllInvoices({ ...filterParams, shop_id: shopId });
      const rows = Array.isArray(data) ? data : [];
      setMobileData(rows);
      setMobileTotal(rows.length);
      setMobilePage(1);
      setLoadedInvoices(rows);
    } finally {
      setMobileLoading(false);
    }
  };

  useEffect(() => {
    if (isMobile) loadMobileData();
  }, [isMobile, filterParams]);

  const MOBILE_PAGE = 20;
  const handleLoadMore = () => setMobilePage((p) => p + 1);

  const handleEtrSubmit = async (record: any) => {
    setEtrSubmitting(record._id);
    try {
      const result = await generateTaxInvoice(record._id, true);
      if (result.success) {
        message.success(`ETR submitted successfully! Receipt: ${result.taxReceiptNumber}`);
        refreshTable();
        // Invalidate specific invoice query to refresh expanded view
        queryClient.invalidateQueries({ queryKey: ["invoice", record._id] });
      } else {
        message.error(result.error || 'Failed to submit Etims');
      }
    } catch (error) {
      message.error('Failed to submit Etims to KRA');
    } finally {
      setEtrSubmitting(null);
    }
  };

  // ── eTIMS actions (same as the ETR / DigiTax tab in the expanded row) ──
  const afterEtrChange = (record: any) => {
    queryClient.invalidateQueries({ queryKey: ["invoice", record._id] });
    refreshTable();
  };
  const handleEtrRefresh = async (record: any) => {
    const hide = message.loading("Refreshing eTIMS status…", 0);
    try {
      const res = await refreshInvoiceEtr(record._id);
      if (res.success) message.success("eTIMS status refreshed");
      else message.error(res.error || "eTIMS refresh failed");
      afterEtrChange(record);
    } finally {
      hide();
    }
  };
  const handleEtrVerify = async (record: any) => {
    const hide = message.loading("Verifying with KRA…", 0);
    try {
      const res = await verifyDigiTax(record._id);
      if (res?.verified) message.success("Invoice verified with KRA");
      else message.warning("KRA hasn't confirmed this invoice yet. Try again shortly.");
      afterEtrChange(record);
    } catch (e: any) {
      message.error(e?.response?.data?.message || "Failed to verify with KRA");
    } finally {
      hide();
    }
  };
  const handleEtrRetry = async (record: any) => {
    const hide = message.loading("Re-sending to eTIMS…", 0);
    try {
      await patchInvoice(record._id, { etr_enabled: true });
      message.success("Sent to eTIMS again");
      afterEtrChange(record);
    } catch (e: any) {
      message.error(e?.response?.data?.message || "Failed to re-send to eTIMS");
    } finally {
      hide();
    }
  };

  // eTIMS state of a row, from its stored DigiTax response
  const etrState = (record: any): "none" | "verified" | "failed" | "pending" => {
    if (!record.etr_enabled) return "none";
    const st = record.digitax?.submission_status;
    if (st === "Verified" || st === "COMPLETED") return "verified";
    if (st === "Failed" || st === "FAILED") return "failed";
    return "pending";
  };

  // Row action menu for desktop: view first, then eTIMS, then edit / money / danger
  const getRowActionItems = (record: any) => {
    const isQuote = record.status === "Draft";
    const etr = etrState(record);
    const view = [
      { key: "view:receipt", label: isQuote ? "View quote" : "View invoice", icon: <EyeOutlined /> },
      ...(!isQuote ? [{ key: "view:payments", label: "Payments", icon: <DollarOutlined /> }] : []),
      { key: "view:notes", label: "Credit / debit notes", icon: <FileSearchOutlined /> },
      ...(etr !== "none" ? [{ key: "view:etr", label: "eTIMS details", icon: <SafetyCertificateOutlined /> }] : []),
    ];
    // Verify only reads from KRA, so it's offered whenever the sale has a
    // Control Unit receipt, including to re-check a verified one
    const canVerify = etr !== "failed" && !!record.digitax?.serial_number && !!record.digitax?.receipt_number;
    const etims = etr === "none" ? [] : [
      ...(etr === "pending" ? [{ key: "etr-refresh", label: "Refresh eTIMS status", icon: <ReloadOutlined /> }] : []),
      ...(canVerify ? [{ key: "etr-verify", label: "Verify with KRA", icon: <CheckCircleOutlined /> }] : []),
      ...(etr === "failed" ? [{ key: "etr-retry", label: "Retry eTIMS", icon: <ReloadOutlined /> }] : []),
    ];
    return [
      { type: "group" as const, label: "View", children: view },
      ...(etims.length ? [{ type: "divider" as const }, { type: "group" as const, label: "KRA eTIMS", children: etims }] : []),
      { type: "divider" as const },
      ...getEditActionItems(record),
    ];
  };

  const getEditActionItems = (record: any) => [
    { key: "edit", label: "Edit", icon: <EditOutlined /> },
    ...(canRenumber(record) ? [{ key: "renumber", label: quotesOnly || record.status === "Draft" ? "Edit Quote No." : "Edit Invoice No.", icon: <NumberOutlined /> }] : []),
    ...(record.status !== "Voided" ? [{ key: "duplicate", label: "Duplicate", icon: <CopyOutlined /> }] : []),
    ...(record.status === "Draft" ? [
      { key: "print", label: "Print Quote", icon: <PrinterOutlined /> },
      { key: "convert", label: "Convert to Invoice", icon: <FileDoneOutlined /> },
    ] : []),
    ...(record.status !== "Draft" && record.status !== "Voided" && !record.journal_entry_id ? [
      { key: "post", label: "Post to Accounting", icon: <FileDoneOutlined /> },
    ] : []),
    ...(isPayable(record) ? [
      { key: "pay", label: "Make Payment", icon: <DollarOutlined /> },
    ] : []),
    ...(record.status !== "Draft" && record.status !== "Voided" ? [
      { key: "credit-note", label: "Create Credit Note", icon: <FileTextOutlined /> },
      { key: "download-pdf", label: "Download PDF", icon: <FilePdfOutlined /> },
    ] : []),
    ...(record.status !== "Draft" && record.status !== "Voided" && !record.etr_enabled ? [
      { key: "void", label: "Void Invoice", icon: <StopOutlined />, danger: true },
    ] : []),
    ...(record.status !== "Draft" && record.status !== "Voided" && !record.etr_enabled ? [
      { key: "etr", label: "Submit Etims", icon: <SafetyCertificateOutlined /> },
    ] : []),
    ...(isAdmin && !record.etr_enabled ? [{ key: "delete", label: "Delete", icon: <DeleteOutlined />, danger: true }] : []),
  ];

  const handleRowMenuClick = (key: any, record: any) => {
    if (typeof key === "string" && key.startsWith("view:")) setViewTarget({ record, tab: key.slice(5) });
    if (key === "etr-refresh") handleEtrRefresh(record);
    if (key === "etr-verify") handleEtrVerify(record);
    if (key === "etr-retry") handleEtrRetry(record);
    if (key === "edit") setEditTarget(record);
    if (key === "renumber") setRenumberTarget(record);
    if (key === "duplicate") handleDuplicate(record);
    if (key === "print") printQuote(record);
    if (key === "convert") setConvertTarget(record);
    if (key === "post") handlePostToAccounting(record);
    if (key === "pay") setPayTarget(record);
    if (key === "credit-note") setCreditNoteTarget(record);
    if (key === "download-pdf") setPdfRecord(record);
    if (key === "void") setVoidTarget(record);
    if (key === "etr") handleEtrSubmit(record);
    if (key === "delete") setDeleteTarget(record);
  };

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteInvoice(id),
    onSuccess: () => {
      message.success("Invoice deleted successfully");
      setDeleteTarget(null);
      refreshTable();
    },
  });

  // Void mutation
  const voidMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => voidInvoice(id, reason),
    onSuccess: () => {
      message.success("Invoice voided successfully");
      setVoidTarget(null);
      setVoidReason("");
      refreshTable();
    },
  });

  // Duplicate mutation
  const duplicateMutation = useMutation({
    mutationFn: (id: string) => duplicateInvoice(id),
    onSuccess: (data) => {
      refreshTable();
    },
  });

  const handleDuplicate = (record: any) => {
    duplicateMutation.mutate(record._id);
  };

  // Post to accounting mutation
  const postMutation = useMutation({
    mutationFn: (id: string) => postInvoice(id),
    onSuccess: () => {
      message.success("Invoice posted to accounting");
      refreshTable();
    },
  });

  const handlePostToAccounting = (record: any) => {
    postMutation.mutate(record._id);
  };

  const desktopColumns = [
    {
      title: "Invoice / Quote", dataIndex: "order_no", key: "order_no",
      hideInSearch: false, copyable: true,
      render: (text: any, record: any) => (
        <div style={{ display: "flex", alignItems: "center", gap: 7, whiteSpace: "nowrap" }}>
          {record.status === "Draft"
            ? <FileTextOutlined style={{ color: C.orange, fontSize: 13 }} />
            : <FileDoneOutlined style={{ color: C.blue, fontSize: 13 }} />}
          <Text style={{ fontSize: 12, color: C.primary, fontWeight: 600 }}>{text}</Text>
        </div>
      ),
    },
    {
      // One status pill; the small notes below it only flag what needs
      // attention (not posted, eTIMS failed) or confirm eTIMS is on.
      title: "Status", dataIndex: "status", key: "status", hideInSearch: true,
      render: (status: any, record: any) => {
        const live = record.status !== "Draft" && record.status !== "Voided";
        const etr = etrState(record);
        const note = (text: string, color: string, title?: string) => (
          <Tooltip title={title}>
            <span style={{ fontSize: 11, color, fontWeight: 500, whiteSpace: "nowrap" }}>{text}</span>
          </Tooltip>
        );
        return (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 3 }}>
            <StatusTag status={status} />
            {(live && !record.journal_entry_id) || etr !== "none" ? (
              <div style={{ display: "flex", gap: 8, paddingLeft: 2 }}>
                {live && !record.journal_entry_id && note("Not posted", C.red, "Not posted to accounting yet")}
                {etr === "verified" && note("✓ eTIMS", C.green, "Verified on KRA eTIMS")}
                {etr === "pending" && note("eTIMS pending", C.orange, "Sent to KRA eTIMS, waiting for confirmation")}
                {etr === "failed" && note("eTIMS failed", C.red, record.digitax?.error_message || "KRA eTIMS rejected this invoice")}
              </div>
            ) : null}
          </div>
        );
      },
    },
    {
      title: "Customer", dataIndex: ["customer_id", "customer_name"], key: "customer", hideInSearch: true,
      render: (name: any, record: any) => {
        const customerName = record.customer_id?.company_name || record.customer_id?.customer_name || record.customer_id?.name || record.counterparty_name || name;
        return customerName
          ? <Text style={{ fontSize: 12, fontWeight: 500 }}>{customerName}</Text>
          : <Text style={{ color: C.subText }}>—</Text>;
      },
    },
    {
      title: "Customer", dataIndex: "customer_id", hideInTable: true,
      valueType: "select",
      fieldProps: {
        showSearch: true,
        placeholder: "Type to search customer",
        allowClear: true,
        optionFilterProp: "label",
      },
      request: async () => {
        try {
          const res = await fetchAllCustomers({ limit: 1000 });
          const customers = Array.isArray(res) ? res : res?.data || [];
          return customers.map((c: any) => ({
            label: c.company_name || c.customer_name || c.name || c.code || c._id,
            value: c._id,
          }));
        } catch {
          return [];
        }
      },
    },
    {
      title: "Address", dataIndex: ["customer_id", "address"], key: "address", hideInSearch: true,
      render: (address: any, record: any) => {
        const addr = address || record.customer_id?.address;
        if (!addr) return <Text style={{ color: C.subText }}>—</Text>;
        
        return (
          <div style={{ fontSize: 12 }}>
            <div style={{ color: C.darkText }}>{addr.street || "—"}</div>
            <div style={{ color: C.subText, fontSize: 11 }}>
              {addr.city || ""}{addr.city && addr.county ? ", " : ""}{addr.county || ""}
            </div>
          </div>
        );
      },
    },
    {
      title: "Issued", dataIndex: "issue_date", key: "issue_date", hideInSearch: true, valueType: "dateTime",
      render: (_: any, record: any) => {
        const date = record.issue_date ? dayjs(record.issue_date) : null;
        return (
          <Text style={{ fontSize: 12, color: C.subText, whiteSpace: "nowrap" }}>
            {date?.isValid() ? date.format("DD MMM YYYY") : "—"}
          </Text>
        );
      },
      sorter: (a: any, b: any) => new Date(a.issue_date || 0).getTime() - new Date(b.issue_date || 0).getTime(),
    },
    {
      // Due date, with how overdue it is underneath (was its own column)
      title: "Due", dataIndex: "due_date", key: "due_date", hideInSearch: true, valueType: "dateTime",
      render: (_: any, record: any) => {
        const date = record.due_date ? dayjs(record.due_date) : null;
        if (!date?.isValid()) return <Text style={{ color: C.subText }}>—</Text>;

        const days = dayjs().startOf("day").diff(date.startOf("day"), "day");
        const overdue = days > 0 && isPayable(record) && balanceDue(record) > 0.001;
        return (
          <div style={{ display: "flex", flexDirection: "column", whiteSpace: "nowrap" }}>
            <Text style={{ fontSize: 12, color: overdue ? C.red : C.subText }}>{date.format("DD MMM YYYY")}</Text>
            {overdue && (
              <Text style={{ fontSize: 11, color: C.red, fontWeight: 600 }}>
                {days} {days === 1 ? "day" : "days"} overdue
              </Text>
            )}
          </div>
        );
      },
      sorter: (a: any, b: any) => new Date(a.due_date || 0).getTime() - new Date(b.due_date || 0).getTime(),
    },
    {
      title: "Table", dataIndex: ["table_id", "name"], key: "table",
      hideInTable: !hasPOS, hideInSearch: !hasPOS, fieldProps: { placeholder: "Enter table name" },
      render: (text: string) => <Text style={{ fontSize: 12 }}>{text || "—"}</Text>,
    },
    {
      title: "ETR Status", dataIndex: "etr_enabled", key: "etr_status",
      hideInTable: true, valueEnum: {
        true: { text: "With ETR" },
        false: { text: "Without ETR" },
      },
    },
    {
      title: "Closed By", dataIndex: ["served_by", "username"], key: "closed-by", hideInSearch: true,
      render: (text: string) => <ClosedByTag username={text} />,
    },
    {
      // Currency is in the header, so amounts stay on one line
      title: "Amount (KES)", dataIndex: "grand_total", key: "grand_total", hideInSearch: true, align: "right" as const,
      render: (v: number) => <Text strong style={{ fontSize: 12, whiteSpace: "nowrap" }}>{v ? fmt(v) : "—"}</Text>,
    },
    {
      title: "Balance (KES)", dataIndex: "amount_due", key: "amount_due", hideInSearch: true, align: "right" as const,
      render: (_: number, record: any) => {
        if (record.status === "Draft" || record.status === "Voided") return <Text style={{ color: C.subText }}>—</Text>;
        const due = balanceDue(record);
        return due > 0.001
          ? <Text strong style={{ fontSize: 12, color: C.orange, whiteSpace: "nowrap" }}>{fmt(due)}</Text>
          : <Text strong style={{ fontSize: 12, color: C.green }}>Paid</Text>;
      },
    },
    {
      title: "Created", dataIndex: "createdAt", key: "createdAt", hideInSearch: true, valueType: "dateTime",
      render: (_: any, record: any) => {
        const date = record.createdAt ? dayjs(record.createdAt) : null;
        return (
          <Text style={{ fontSize: 12, color: C.subText, whiteSpace: "nowrap" }}>
            {date?.isValid() ? date.format("DD MMM YYYY HH:mm") : "—"}
          </Text>
        );
      },
      sorter: (a: any, b: any) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime(),
    },
    {
      title: "Project", hideInSearch: true, key: "project", width: 180,
      render: (_: any, record: any) =>
        record.status === "Draft" ? null : (
          <ProjectTagCell
            docType="invoice"
            docId={record._id}
            value={record.project_id}
            disabled={["Voided", "Cancelled"].includes(record.status)}
            invalidate={["journal-entries"]}
          />
        ),
    },
    {
      title: "", hideInSearch: true, key: "action", width: 56, fixed: "right" as const, align: "center" as const,
      render: (_: any, record: any) => (
        <div onClick={(e) => e.stopPropagation()}>
          <Dropdown
            menu={{
              items: getRowActionItems(record),
              onClick: ({ key }) => handleRowMenuClick(key, record),
            }}
            trigger={["click"]}
          >
            <Button
              size="small"
              icon={<MoreOutlined />}
              style={{ borderRadius: 6, border: `1px solid ${C.border}` }}
              onClick={(e) => e.stopPropagation()}
            />
          </Dropdown>
        </div>
      ),
    },
  ];

  // ── Mobile render ──────────────────────────────────────────────────────
  if (isMobile) {
    return (
      <>
        <div style={{
          background: "#fff", border: `1px solid ${C.border}`, borderRadius: 12,
          overflow: "hidden", marginBottom: 12,
        }}>
          <div style={{
            display: "flex", alignItems: "center", justifyContent: "space-between",
            padding: "12px 14px", background: C.bg, borderBottom: `1px solid ${C.border}`,
          }}>
            <Text strong style={{ fontSize: 14, color: C.darkText }}>{quotesOnly ? "Quotes" : "Invoices & Quotes"}</Text>
          </div>
          <div style={{ padding: "8px 14px", borderBottom: `1px solid ${C.border}` }}>
            <Text style={{ fontSize: 11, color: C.subText }}>
              {mobileTotal} {quotesOnly ? "quote" : "invoice"}{mobileTotal !== 1 ? "s" : ""} found
            </Text>
          </div>
        </div>

        {filterBar}

        {mobileLoading ? (
          <div style={{ textAlign: "center", padding: "40px 0", color: C.subText }}>Loading…</div>
        ) : mobileData.length === 0 ? (
          <div style={{ textAlign: "center", padding: "40px 0", color: C.subText }}>{quotesOnly ? "No quotes found." : "No invoices found."}</div>
        ) : (
          <>
            {mobileData.slice(0, mobilePage * MOBILE_PAGE).map((record) => (
              <MobileInvoiceCard
                key={record._id}
                record={record}
                onConvert={setConvertTarget}
                onPay={setPayTarget}
                onEdit={setEditTarget}
                onRenumber={setRenumberTarget}
                expanded={expandedId === record._id}
                onExpand={(r) => setExpandedId(expandedId === r._id ? null : r._id)}
                onOpenNote={handleOpenNote}
                onEtr={handleEtrSubmit}
                onDelete={setDeleteTarget}
                onPaymentsChanged={refreshTable}
                isAdmin={isAdmin}
              />
            ))}
            {mobilePage * MOBILE_PAGE < mobileTotal && (
              <Button block onClick={handleLoadMore}
                style={{ borderRadius: 8, marginBottom: 16 }}>
                Load More ({Math.min(mobilePage * MOBILE_PAGE, mobileTotal)} / {mobileTotal})
              </Button>
            )}
          </>
        )}

        {convertTarget && (
          <ConvertModal invoice={convertTarget} open={!!convertTarget}
            onClose={() => setConvertTarget(null)} onSuccess={refreshTable} />
        )}
        {payTarget && (
          <PaymentModal invoice={payTarget} open={!!payTarget}
            onClose={() => setPayTarget(null)} onSuccess={refreshTable} />
        )}
        <ManualInvoiceModal open={manualModalOpen} onClose={() => setManualModalOpen(false)} onSuccess={refreshTable} quoteOnly={quotesOnly} />
      </>
    );
  }

  // ── Desktop render ─────────────────────────────────────────────────────
  return (
    <>
      <style>{`
        .invoice-row { cursor: pointer; transition: background 0.12s; }
        .invoice-row:hover td { background: #fdf8f9 !important; }
        .invoice-row.row-quote:hover td { background: #fffcf0 !important; }
        .ant-pro-table-search { background: #fff; border-radius: 10px; border: 1px solid ${C.border}; margin-bottom: 12px; }
      `}</style>
      {pdfRecord && (
        <div ref={pdfRef} style={{ position: "fixed", top: -9999, left: -9999, width: 730 }}>
          <Template6Clean inv={pdfRecord} sys={sys} />
        </div>
      )}
      {filterBar}
      <ProTable
        rowKey="_id"
        cardBordered
        formRef={formRef}
        actionRef={actionRef}
        // Filters live in the bar above; `params` refetches when they change
        params={filterParams}
        search={false}
        toolBarRender={() => (quotesOnly || hasPesa ? [
            ...(quotesOnly ? [] : [
              <Button
                key="invoice-settings"
                icon={<SettingOutlined />}
                onClick={() => setSettingsOpen(true)}
                style={{ borderRadius: 8 }}
              >
                Invoice Settings
              </Button>,
            ]),
            <Button
              key="new-invoice"
              type="primary"
              icon={<FileDoneOutlined />}
              onClick={() => setManualModalOpen(true)}
              style={{ background: C.primary, borderColor: C.primary, borderRadius: 8 }}
            >
              {quotesOnly ? "New Quote" : "New Invoice"}
            </Button>,
          ] : [])}
        pagination={{
          pageSize: queryParams.limit, current: queryParams.page,
          showQuickJumper: true, showSizeChanger: true,
          onChange: (page, pageSize) => setQueryParams({ page, limit: pageSize }),
        }}
        columns={desktopColumns as ProColumns<any>[]}
        // Less-used columns start hidden; the ⚙ column settings bring them back
        // (the choice is remembered on this device)
        columnsState={{
          persistenceKey: quotesOnly ? "pesa-quotes-columns-v2" : "pesa-invoices-columns-v2",
          persistenceType: "localStorage",
          defaultValue: {
            address: { show: false },
            "closed-by": { show: false },
            createdAt: { show: false },
          },
        }}
        request={async () => {
          // The endpoint returns every match (no server paging) — the table
          // pages it client-side and the summary cards total it
          try {
            const data = await getAllInvoices({ ...filterParams, shop_id: shopId });
            // Invoices saved as "Overdue" while still due today are on time
            const rows = (Array.isArray(data) ? data : []).map((r: any) => ({
              ...r, status: displayStatus(r.status, r.due_date),
            }));
            setLoadedInvoices(rows);
            return { data: rows, success: true, total: rows.length };
          } catch {
            setLoadedInvoices([]);
            return { data: [], success: false, total: 0 };
          }
        }}
        tableAlertRender={({ selectedRowKeys }) => <p>You have selected {selectedRowKeys?.length}</p>}
        rowSelection={{ alwaysShowAlert: false, selections: false }}
        scroll={{ x: "inherit" }}
        toolbar={{ title: quotesOnly ? "Quotes" : "Invoices & Quotes", tooltip: quotesOnly ? "Quote Management" : "Invoice Management" }}
        options={{ fullScreen: true }}
        expandable={{
          // ── Invoice/receipt FIRST, then details ──
          expandedRowRender: (record) => (
            <div onClick={(e) => e.stopPropagation()}>
              <ExpandedRowContent record={record} defaultTab="receipt" onOpenNote={handleOpenNote} onPaymentsChanged={refreshTable} />
            </div>
          ),
          defaultExpandAllRows: false,
          expandIconColumnIndex: 1,
          columnTitle: " ",
          expandedRowKeys: expandedRowKeys,
          onExpandedRowsChange: (keys) => setExpandedRowKeys(keys),
        }}
        onRow={(record) => ({
          onClick: (e) => {
            // Don't expand if the click came from an action or interactive element
            const target = e.target as HTMLElement;
            const interactive = target.closest(
              '.ant-dropdown-trigger, .ant-dropdown-menu, .ant-btn, button, a, input, textarea, .ant-picker, .ant-select, .ant-select-dropdown, .ant-table-row-expand-icon'
            );
            if (interactive) return;
            // Toggle expansion
            setExpandedRowKeys((prev) =>
              prev.includes(record._id)
                ? prev.filter((k) => k !== record._id)
                : [...prev, record._id]
            );
          },
          style: { cursor: 'pointer' },
        })}
        dateFormatter="string"
        rowClassName={(record) => record.status === "Draft" ? "row-quote" : ""}
      />

      <Drawer
        title={viewTarget ? `${viewTarget.record.status === "Draft" ? "Quote" : "Invoice"} ${viewTarget.record.order_no || ""}` : ""}
        open={!!viewTarget}
        onClose={() => setViewTarget(null)}
        width="min(96vw, 1040px)"
        destroyOnHidden
        styles={{ body: { padding: 0 } }}
      >
        {viewTarget && (
          <ExpandedRowContent
            key={`${viewTarget.record._id}:${viewTarget.tab}`}
            record={viewTarget.record}
            defaultTab={viewTarget.tab}
            onOpenNote={handleOpenNote}
            onPaymentsChanged={refreshTable}
            inDrawer
          />
        )}
      </Drawer>

      <Drawer
        title="Invoice Settings"
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        width={820}
        destroyOnHidden
      >
        <InvoiceAppearanceSettings embedded />
      </Drawer>

      {convertTarget && (
        <ConvertModal invoice={convertTarget} open={!!convertTarget}
          onClose={() => setConvertTarget(null)} onSuccess={refreshTable} />
      )}
      {payTarget && (
        <PaymentModal invoice={payTarget} open={!!payTarget}
          onClose={() => setPayTarget(null)} onSuccess={refreshTable} />
      )}
      <ManualInvoiceModal
        open={manualModalOpen}
        onClose={() => setManualModalOpen(false)}
        onSuccess={refreshTable}
        quoteOnly={quotesOnly}
      />

      {editTarget && (
        <ManualInvoiceModal
          open={!!editTarget}
          onClose={() => setEditTarget(null)}
          onSuccess={refreshTable}
          invoiceToEdit={editTarget}
        />
      )}

      {renumberTarget && (
        <EditInvoiceNumberModal
          open={!!renumberTarget}
          invoice={renumberTarget}
          onClose={() => setRenumberTarget(null)}
          onSuccess={refreshTable}
        />
      )}

      <NoteDetailDrawer
        open={noteDetailOpen}
        onClose={() => { setNoteDetailOpen(false); setSelectedNoteId(null); }}
        noteId={selectedNoteId}
        onSuccess={() => undefined} // No refresh needed for notes from invoice view
        onOpenInvoice={() => undefined} // No need to navigate back to invoice from here
      />

      {/* Delete Confirmation Modal */}
      <Modal
        open={!!deleteTarget}
        onCancel={() => setDeleteTarget(null)}
        title={modalTitle(<DeleteOutlined />, C.red, "Delete Invoice")}
        okText="Delete"
        okButtonProps={{ danger: true, style: { background: C.red, borderColor: C.red } }}
        onOk={() => deleteTarget && deleteMutation.mutate(deleteTarget._id)}
        confirmLoading={deleteMutation.isLoading}
        destroyOnClose
      >
        <div style={{ padding: "16px 0" }}>
          <p style={{ marginBottom: 12 }}>
            Are you sure you want to delete invoice <strong>{deleteTarget?.order_no}</strong>?
          </p>
          <p style={{ fontSize: 12, color: C.subText, marginBottom: 8 }}>
            This action will:
          </p>
          <ul style={{ fontSize: 12, color: C.subText, paddingLeft: 20, marginBottom: 12 }}>
            <li>Delete all invoice items</li>
            <li>Reverse stock updates</li>
            <li>Delete the journal entry</li>
            <li>Delete associated payments</li>
            <li>Delete the invoice record</li>
          </ul>
          <p style={{ fontSize: 12, color: C.red, fontWeight: 500 }}>
            This action cannot be undone.
          </p>
        </div>
      </Modal>

      {/* Void Invoice Modal */}
      <Modal
        open={!!voidTarget}
        onCancel={() => { setVoidTarget(null); setVoidReason(""); }}
        title={modalTitle(<StopOutlined />, C.red, "Void Invoice")}
        okText="Void Invoice"
        okButtonProps={{ danger: true, style: { background: C.red, borderColor: C.red } }}
        onOk={() => voidTarget && voidMutation.mutate({ id: voidTarget._id, reason: voidReason })}
        confirmLoading={voidMutation.isLoading}
        destroyOnClose
      >
        <div style={{ padding: "16px 0" }}>
          <p style={{ marginBottom: 12 }}>
            Are you sure you want to void invoice <strong>{voidTarget?.order_no}</strong>?
          </p>
          <p style={{ fontSize: 12, color: C.subText, marginBottom: 8 }}>
            This action will:
          </p>
          <ul style={{ fontSize: 12, color: C.subText, paddingLeft: 20, marginBottom: 12 }}>
            <li>Set invoice status to "Voided"</li>
            <li>Void the associated journal entry</li>
            <li>Add void reason to internal notes</li>
          </ul>
          <div style={{ marginTop: 16 }}>
            <label style={{ display: "block", marginBottom: 8, fontWeight: 600 }}>
              Void Reason <span style={{ color: C.red }}>*</span>
            </label>
            <Input.TextArea
              placeholder="Enter the reason for voiding this invoice..."
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              rows={4}
              maxLength={500}
              showCount
            />
          </div>
        </div>
      </Modal>

      <NoteFormDrawer
        open={!!creditNoteTarget}
        onClose={() => setCreditNoteTarget(null)}
        onSuccess={refreshTable}
        shopId={shopId}
        noteType="CREDIT_NOTE"
        readonlyFields={true}
        editingNote={creditNoteTarget ? {
          _id: "",
          note_no: "",
          note_type: "CREDIT_NOTE",
          direction: creditNoteTarget.direction === "supplier" ? "supplier" : "customer",
          original_invoice_id: creditNoteTarget._id,
          original_invoice_no: creditNoteTarget.order_no,
          customer_id: creditNoteTarget.customer_id,
          supplier_id: creditNoteTarget.supplier_id,
          issue_date: new Date().toISOString(),
          lines: [],
          subtotal: 0,
          total_vat: 0,
          total_discount: 0,
          grand_total: 0,
          status: "Draft",
          reason: "",
          shop_id: shopId,
        } as any : undefined}
      />
    </>
  );
};

export default InvoicesTable;