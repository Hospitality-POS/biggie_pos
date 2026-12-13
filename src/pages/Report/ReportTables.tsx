import React, { useState, useRef, useContext, createContext } from "react";
import {
    Table, Tag, Typography, Space, Alert,
    Divider, Button, Dropdown, MenuProps, Segmented, Descriptions, Tooltip,
} from "antd";
import {
    FileExcelOutlined, FilePdfOutlined, DownloadOutlined,
    PrinterOutlined, UnorderedListOutlined, AppstoreOutlined,
    UserOutlined,
} from "@ant-design/icons";
import {
    TrialBalanceResponse, ProfitAndLossResponse, BalanceSheetResponse, BalanceSheetRow,
    GeneralLedgerResponse, VATReportResponse, CashFlowResponse,
    AccountBalancesResponse, CustomerStatementResponse, SupplierStatementResponse,
    ARAgingResponse, ARAgingCustomer, APAgingResponse, APAgingSupplier, TrialBalanceRow, GeneralLedgerAccount,
} from "@services/accounting/reports";
import { usePrimaryColor } from "@context/PrimaryColorContext";
import { getPrimaryColor } from "@utils/getPrimaryColor";
import { escapeHtml } from "@utils/escapeHtml";
import useSystemDetails from "@hooks/useSystemDetails";
import dayjs from "dayjs";

const { Text, Title } = Typography;

const fmt = (v: number) =>
    (v || 0).toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const LedgerContext = createContext<{ openLedger: (accountCode: string) => void } | null>(null);
export const useLedger = () => useContext(LedgerContext) ?? { openLedger: (_code: string) => { /* no-op */ } };

const TYPE_COLORS: Record<string, string> = {
    ASSET: "blue", LIABILITY: "red", EQUITY: "purple", REVENUE: "green", EXPENSE: "orange",
};
const SOURCE_COLORS: Record<string, string> = {
    manual: "default", journal: "magenta", pos_sale: "blue", pos_subscription: "cyan",
    invoice: "green", bill: "orange", payment: "purple", reconciliation: "geekblue",
    bank_upload: "gold", income: "green", expense: "orange", payroll: "purple",
    credit_note: "cyan", debit_note: "blue", note_void: "red",
};

// ── Report templates ───────────────────────────────────────────────────────────
// One choice drives every report on the page: how it looks on screen and how
// Print / PDF / Excel come out. "standard" is the original look and the default.
// "detailed" (account codes + % of income) only applies to the P&L; elsewhere it
// falls back to "classic".
export type ReportTemplate = "standard" | "classic" | "compact" | "detailed";
export const REPORT_TEMPLATES: { value: ReportTemplate; label: string; plOnly?: boolean }[] = [
    { value: "standard", label: "Standard" },
    { value: "classic", label: "Classic" },
    { value: "compact", label: "Compact" },
    { value: "detailed", label: "Detailed (% of Income)", plOnly: true },
];
const REPORT_TEMPLATE_KEY = "pesa-report-template";
export const readReportTemplate = (): ReportTemplate => {
    try {
        const v = localStorage.getItem(REPORT_TEMPLATE_KEY) as ReportTemplate | null;
        return v && REPORT_TEMPLATES.some((t) => t.value === v) ? v : "standard";
    } catch { return "standard"; }
};
export const saveReportTemplate = (t: ReportTemplate) => {
    try { localStorage.setItem(REPORT_TEMPLATE_KEY, t); } catch { /* ignore */ }
};

const REPORT_LOGO_KEY = "pesa-report-show-logo";
export const readReportShowLogo = (): boolean => {
    try { return localStorage.getItem(REPORT_LOGO_KEY) !== "false"; } catch { return true; }
};
export const saveReportShowLogo = (v: boolean) => {
    try { localStorage.setItem(REPORT_LOGO_KEY, String(v)); } catch { /* ignore */ }
};
/** The business logo URL (kept on the tenant record in localStorage). */
const getTenantLogoUrl = (): string | undefined => {
    try { return JSON.parse(localStorage.getItem("tenant") || "null")?.tenant_logo?.url || undefined; } catch { return undefined; }
};

const ReportTemplateContext = createContext<{ template: ReportTemplate; showLogo: boolean }>({ template: "standard", showLogo: true });
export const useReportTemplate = () => useContext(ReportTemplateContext).template;
/** Logo URL to show on report headers, or undefined when the logo is switched off or not set. */
const useReportLogo = () => (useContext(ReportTemplateContext).showLogo ? getTenantLogoUrl() : undefined);

// The export helpers below are plain functions called from many reports; they
// read the template / logo choice the provider last rendered with.
let exportTemplate: ReportTemplate = "standard";
let exportShowLogo = true;
const exportLogoUrl = () => (exportShowLogo ? getTenantLogoUrl() : undefined);
type BaseTemplate = Exclude<ReportTemplate, "detailed">;
const baseTemplate = (): BaseTemplate => (exportTemplate === "detailed" ? "classic" : exportTemplate);

const SCREEN_TEMPLATE_CSS = `
.rpt-tpl-classic .ant-table-thead > tr > th {
    background: transparent !important; color: #595959 !important; font-size: 12px;
    font-weight: 600; text-transform: uppercase; border-bottom: 1px solid #e5e7eb !important;
}
.rpt-tpl-classic .ant-table-thead > tr > th::before { display: none; }
.rpt-tpl-classic .ant-table-tbody > tr > td { border-bottom: none !important; padding: 12px 16px !important; font-size: 14px; }
.rpt-tpl-classic .ant-table-summary td, .rpt-tpl-classic .ant-table-summary tr {
    background: transparent !important; border-top: 1px solid #e5e7eb; font-weight: 700;
}
.rpt-tpl-classic .ant-table .ant-typography { color: inherit !important; }
.rpt-tpl-classic .ant-table .ant-typography code { background: none; border: none; color: #8c8c8c; }
.rpt-tpl-classic .ant-table-row[style*="cursor: pointer"] > td { color: #2563eb; }
.rpt-tpl-classic .ant-table .ant-tag { background: transparent !important; border: none !important; color: #595959 !important; padding: 0; }

.rpt-tpl-compact .ant-table-cell { padding: 3px 8px !important; font-size: 12px; }
.rpt-tpl-compact .ant-table-tbody > tr > td, .rpt-tpl-compact .ant-table-thead > tr > th { border: 1px solid #f0f0f0 !important; }
.rpt-tpl-compact .ant-table .ant-tag { font-size: 10px; line-height: 16px; padding: 0 4px; margin: 0; }
.rpt-tpl-compact .ant-table .ant-typography code { font-size: 10px; }
`;

/** Wraps the report body: centres it, applies the template's screen styling and points exports at it. */
export const ReportTemplateProvider: React.FC<{ template: ReportTemplate; showLogo: boolean; children: React.ReactNode }> = ({ template, showLogo, children }) => {
    exportTemplate = template;
    exportShowLogo = showLogo;
    return (
        <ReportTemplateContext.Provider value={{ template, showLogo }}>
            <style>{SCREEN_TEMPLATE_CSS}</style>
            <div className={`rpt-tpl rpt-tpl-${template === "detailed" ? "classic" : template}`}>
                {children}
            </div>
        </ReportTemplateContext.Provider>
    );
};

const PRINT_TEMPLATE_CSS: Record<BaseTemplate, string> = {
    standard: "",
    classic: `
        body { color: #000; font-size: 12px; }
        th { background: #fff !important; color: #000 !important; border-bottom: 2px solid #000; text-transform: uppercase; font-size: 10px; }
        td { border-bottom: none; padding: 7px 8px; font-size: 11px; }
        tr:nth-child(even) td { background: #fff; }
        .total-row td { background: #fff !important; border-top: 1px solid #000; }
        .section-header td { background: #fff !important; color: #000 !important; font-size: 12px; }
        .dr, .cr, .balanced, .unbalanced { color: #000 !important; }
        .header-block { border-bottom: 1px solid #000; text-align: center; }
        .company { color: #000 !important; }
        .summary-box { border-color: #000; }
        code { background: none !important; color: #666; }
        td[style], tr[style] { background: #fff !important; }
        td[style*="color"] { color: #000 !important; }`,
    compact: `
        body { font-size: 9px; padding: 10px; }
        h2 { font-size: 11px; margin: 8px 0 4px; }
        th { padding: 3px 5px; font-size: 8px; }
        td { padding: 2px 5px; font-size: 8px; border: 1px solid #ddd; }
        .header-block { margin-bottom: 8px; padding-bottom: 6px; }
        .summary-box { padding: 5px 8px; margin-bottom: 8px; }
        .summary-value { font-size: 10px; }`,
};

// ── Print helper ───────────────────────────────────────────────────────────────
const printSection = (html: string, title: string) => {
    const primaryColor = getPrimaryColor();
    const tplCss = PRINT_TEMPLATE_CSS[baseTemplate()];
    const logoUrl = exportLogoUrl();
    const logoBlock = logoUrl
        ? `<div style="text-align:center;margin-bottom:10px">
            <img src="${escapeHtml(logoUrl)}" alt="" style="max-height:56px;max-width:180px;object-fit:contain"></div>`
        : "";
    const w = window.open("", "_blank");
    if (!w) return;
    w.document.write(`<!DOCTYPE html><html><head><title>${escapeHtml(title)}</title>
    <style>
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { font-family: 'Segoe UI', Arial, sans-serif; font-size: 11px; color: #1a1a2e; padding: 20px; }
        h1 { font-size: 18px; font-weight: 700; margin-bottom: 2px; color: #1a1a2e; }
        h2 { font-size: 14px; font-weight: 600; margin: 16px 0 6px; color: #333; border-bottom: 2px solid ${escapeHtml(primaryColor)}; padding-bottom: 4px; }
        .subtitle { font-size: 11px; color: #555; margin-bottom: 16px; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
        th { background: ${escapeHtml(primaryColor)}; color: white; padding: 6px 8px; text-align: left; font-size: 10px; font-weight: 600; }
        th.num, td.num { text-align: right; }
        td { padding: 5px 8px; border-bottom: 1px solid #e8e8e8; font-size: 10px; }
        tr:nth-child(even) td { background: #f8f8f8; }
        .total-row td { font-weight: 700; background: #f0f0f0 !important; border-top: 2px solid ${escapeHtml(primaryColor)}; }
        .section-header td { font-weight: 700; background: #f5f0f0 !important; color: ${escapeHtml(primaryColor)}; font-size: 11px; }
        .summary-box { border: 1px solid #ddd; border-radius: 4px; padding: 10px 14px; margin-bottom: 14px; display: flex; gap: 24px; flex-wrap: wrap; }
        .summary-item { display: flex; flex-direction: column; }
        .summary-label { font-size: 9px; color: #888; text-transform: uppercase; letter-spacing: .5px; }
        .summary-value { font-size: 13px; font-weight: 700; color: #1a1a2e; }
        .check-row td { font-weight: 700; font-size: 11px; }
        .balanced { color: #389e0d; } .unbalanced { color: #cf1322; }
        .dr { color: #cf1322; } .cr { color: #389e0d; }
        .header-block { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 20px; padding-bottom: 12px; border-bottom: 3px solid ${escapeHtml(primaryColor)}; }
        .company { font-size: 15px; font-weight: 800; color: ${escapeHtml(primaryColor)}; }
        .meta { text-align: right; font-size: 10px; color: #555; }
        @media print { body { padding: 10px; } }
        ${tplCss}
    </style></head><body>${logoBlock}${html}<script>window.onload=()=>window.print();</script></body></html>`);
    w.document.close();
};

// ── Export helpers ─────────────────────────────────────────────────────────────
const exportToExcel = async (filename: string, rows: Record<string, any>[], options?: { title?: string; subtitle?: string; period?: string; boldRows?: number[] }) => {
    const mod: any = await import("xlsx-js-style");
    const XLSX = mod.default ?? mod;
    const { title, subtitle, period, boldRows } = options || {};
    const tpl = baseTemplate();
    const keys = Object.keys(rows[0] || {});

    // Title block, then the column header row, then the data rows
    const aoa: any[][] = [];
    if (title) aoa.push([title]);
    if (subtitle) aoa.push([subtitle]);
    if (period) aoa.push([period]);
    if (aoa.length) aoa.push([]);
    const headRow = aoa.length;
    aoa.push(keys);
    rows.forEach((r) => aoa.push(keys.map((k) => r[k] ?? "")));
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = keys.map((k) => ({
        wch: Math.max(k.length, ...rows.map((r) => String(r[k] ?? "").length)) + 2,
    }));

    // Rows to emphasise: the caller's list, else any row labelled Total / Net / Gross
    const bold = new Set<number>(boldRows ?? rows
        .map((r, i) => (/^\s*(total|totals|net|gross|summary)\b/i.test(String(r[keys[0]] ?? "")) ? i : -1))
        .filter((i) => i >= 0));

    const hex = (getPrimaryColor() || "#6C1C2C").replace("#", "").slice(0, 6).toUpperCase();
    const thin = (rgb: string) => ({ style: "thin", color: { rgb } });
    const fontSz = tpl === "compact" ? 9 : 11;

    const setStyle = (r: number, c: number, s: any) => {
        const ref = XLSX.utils.encode_cell({ r, c });
        if (!ws[ref]) ws[ref] = { t: "s", v: "" };
        ws[ref].s = { ...(ws[ref].s || {}), ...s, font: { sz: fontSz, ...(ws[ref].s?.font || {}), ...(s.font || {}) } };
        if (typeof ws[ref].v === "number") ws[ref].z = "#,##0.00";
    };

    if (title) setStyle(0, 0, { font: { bold: true, sz: 14 } });
    if (subtitle) setStyle(title ? 1 : 0, 0, { font: { bold: true, sz: 12 } });
    if (period) setStyle((title ? 1 : 0) + (subtitle ? 1 : 0), 0, { font: { italic: true } });

    keys.forEach((_, c) => {
        if (tpl === "standard") setStyle(headRow, c, { font: { bold: true, color: { rgb: "FFFFFF" } }, fill: { fgColor: { rgb: hex } } });
        else if (tpl === "classic") setStyle(headRow, c, { font: { bold: true }, border: { bottom: thin("000000") } });
        else setStyle(headRow, c, { font: { bold: true }, fill: { fgColor: { rgb: "EEEEEE" } }, border: { top: thin("BFBFBF"), bottom: thin("BFBFBF"), left: thin("BFBFBF"), right: thin("BFBFBF") } });
    });
    rows.forEach((_, i) => {
        const r = headRow + 1 + i;
        const isBold = bold.has(i);
        keys.forEach((__, c) => {
            const s: any = {};
            if (tpl === "compact") s.border = { top: thin("D9D9D9"), bottom: thin("D9D9D9"), left: thin("D9D9D9"), right: thin("D9D9D9") };
            if (isBold) {
                s.font = { bold: true };
                if (tpl === "standard") s.fill = { fgColor: { rgb: "F0F0F0" } };
                if (tpl === "classic") s.border = { top: thin("000000") };
            }
            setStyle(r, c, s);
        });
    });

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Report");
    XLSX.writeFile(wb, `${filename}_${dayjs().format("YYYYMMDD")}.xlsx`);
};

const exportToPdf = async (
    filename: string, title: string, subtitle: string,
    head: string[], body: (string | number | object)[][]
) => {
    const { default: jsPDF } = await import("jspdf");
    const { default: autoTable } = await import("@utils/autoTable");
    const { loadLogo } = await import("@utils/financeDocPdf");
    const tpl = baseTemplate();
    const doc = new jsPDF({ orientation: tpl === "classic" ? "portrait" : "landscape", unit: "mm", format: "a4" });
    const pageW = doc.internal.pageSize.getWidth();

    // Logo centred at the top (skipped when switched off, unset, or the image can't be
    // loaded); the title block moves down below it.
    const logo = await loadLogo(exportLogoUrl());
    let top = 0;
    if (logo) {
        const maxH = 16, maxW = 50;
        const scale = Math.min(maxW / logo.w, maxH / logo.h);
        const lw = logo.w * scale, lh = logo.h * scale;
        doc.addImage(logo.data, "PNG", (pageW - lw) / 2, 6, lw, lh);
        top = lh + 4;
    }
    // With a logo the whole header is centred under it; without one the template decides
    const centred = !!logo || tpl === "classic";
    const x = centred ? pageW / 2 : 14;
    const align = centred ? { align: "center" as const } : undefined;

    doc.setFont("helvetica", "bold"); doc.setFontSize(tpl === "compact" ? 11 : 13);
    doc.text(title, x, top + 14, align);
    doc.setFont("helvetica", "normal"); doc.setFontSize(tpl === "compact" ? 8 : 9); doc.setTextColor(120);
    if (subtitle) doc.text(subtitle, x, top + 20, align);
    doc.text(`Generated: ${dayjs().format("DD MMM YYYY HH:mm")}`, x, top + (subtitle ? 25 : 20), align);
    doc.setTextColor(0);

    const primary = getPrimaryColor() || "#6C1C2C";
    const rgb = (h: string): [number, number, number] => {
        const m = h.replace("#", "").match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i);
        return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [108, 28, 44];
    };

    const byTemplate: Record<BaseTemplate, any> = {
        standard: {
            styles: { fontSize: 8, cellPadding: 2 },
            headStyles: { fillColor: rgb(primary), textColor: 255, fontStyle: "bold" },
            alternateRowStyles: { fillColor: [248, 250, 255] },
        },
        classic: {
            theme: "plain",
            styles: { fontSize: 9, cellPadding: 2.4, textColor: 20 },
            headStyles: { fillColor: [255, 255, 255], textColor: 0, fontStyle: "bold", lineWidth: { bottom: 0.4 }, lineColor: [0, 0, 0] },
            // statement look: black text, no fills
            didParseCell: (d: any) => {
                if (d.section !== "body") return;
                d.cell.styles.textColor = 20;
                d.cell.styles.fillColor = [255, 255, 255];
                if (d.cell.styles.fontStyle === "bold") { d.cell.styles.lineWidth = { top: 0.2 }; d.cell.styles.lineColor = [0, 0, 0]; }
            },
        },
        compact: {
            theme: "grid",
            styles: { fontSize: 6.5, cellPadding: 1, lineColor: [210, 210, 210], lineWidth: 0.1 },
            headStyles: { fillColor: [238, 238, 238], textColor: 0, fontStyle: "bold" },
        },
    };

    autoTable(doc, {
        startY: top + (subtitle ? 30 : 26), head: [head], body: body as any,
        ...byTemplate[tpl],
    });
    const pageCount = (doc as any).internal.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
        doc.setPage(i); doc.setFontSize(8); doc.setTextColor(160);
        doc.text(`Page ${i} of ${pageCount}`, doc.internal.pageSize.getWidth() - 30, doc.internal.pageSize.getHeight() - 5);
    }
    doc.save(`${filename}_${dayjs().format("YYYYMMDD")}.pdf`);
};

const ExportDropdown: React.FC<{ onExcel: () => void; onPdf: () => void; onPrint?: () => void; disabled?: boolean }> = ({ onExcel, onPdf, onPrint, disabled }) => {
    const items: MenuProps["items"] = [
        { key: "excel", icon: <FileExcelOutlined style={{ color: "#217346" }} />, label: "Export to Excel (.xlsx)", onClick: onExcel },
        { key: "pdf", icon: <FilePdfOutlined style={{ color: "#e53935" }} />, label: "Export to PDF", onClick: onPdf },
        ...(onPrint ? [{ key: "print", icon: <PrinterOutlined style={{ color: "#1890ff" }} />, label: "Print", onClick: onPrint }] : []),
    ];
    return (
        <Dropdown menu={{ items }} placement="bottomRight" disabled={disabled}>
            <Button icon={<DownloadOutlined />} size="small">Export</Button>
        </Dropdown>
    );
};

const BLANK_ROW = (keys: string[]) => Object.fromEntries(keys.map((k) => [k, ""]));

// ── 1. Trial Balance — NO pagination, show all ────────────────────────────────
export const TrialBalanceTable: React.FC<{ data: TrialBalanceResponse }> = ({ data }) => {
    const { openLedger } = useLedger();
    const onAccountRow = (record: any) =>
        record?._id ? { onClick: () => openLedger(record._id), style: { cursor: "pointer" } } : {};

    const columns = [
        { title: "Code", dataIndex: "account_code", key: "code", width: 90, render: (v: string) => <Text code style={{ fontSize: 11 }}>{v}</Text> },
        {
            title: "Account", dataIndex: "account_name", key: "name", render: (v: string, r: TrialBalanceRow) => (
                <Space size={4}><Text>{v}</Text><Tag color={TYPE_COLORS[r.account_type]} style={{ fontSize: 10, padding: "0 4px" }}>{r.account_type}</Tag></Space>
            )
        },
        { title: "Closing Debit", dataIndex: "closing_debit", key: "cd", width: 120, align: "right" as const, render: (v: number) => v > 0 ? <Text strong style={{ color: "#cf1322" }}>{fmt(v)}</Text> : "—" },
        { title: "Closing Credit", dataIndex: "closing_credit", key: "cc", width: 120, align: "right" as const, render: (v: number) => v > 0 ? <Text strong style={{ color: "#389e0d" }}>{fmt(v)}</Text> : "—" },
    ];

    const COLS = ["Code", "Account", "Type", "Closing Debit", "Closing Credit"];

    const handlePrint = () => {
        const rows = data.rows.map((r) => `
            <tr>
                <td><code>${escapeHtml(r.account_code)}</code></td>
                <td>${escapeHtml(r.account_name)} <small>[${escapeHtml(r.account_type)}]</small></td>
                <td class="num dr">${r.closing_debit > 0 ? fmt(r.closing_debit) : "—"}</td>
                <td class="num cr">${r.closing_credit > 0 ? fmt(r.closing_credit) : "—"}</td>
            </tr>`).join("");
        const html = `
            <div class="header-block">
                <div><div class="company">Trial Balance</div><div class="subtitle">Period: ${escapeHtml(data.period?.from || "all time")} to ${escapeHtml(data.period?.to || "all time")}</div></div>
                <div class="meta">Generated: ${dayjs().format("DD MMM YYYY HH:mm")}</div>
            </div>
            <div class="summary-box">
                <div class="summary-item"><span class="summary-label">Total Debit</span><span class="summary-value dr">KES ${fmt(data.totals.total_debit)}</span></div>
                <div class="summary-item"><span class="summary-label">Total Credit</span><span class="summary-value cr">KES ${fmt(data.totals.total_credit)}</span></div>
                <div class="summary-item"><span class="summary-label">Status</span><span class="summary-value ${data.is_balanced ? "balanced" : "unbalanced"}">${data.is_balanced ? "✓ Balanced" : "✗ Diff: KES " + fmt(data.totals.difference)}</span></div>
            </div>
            <table>
                <thead><tr>
                    <th>Code</th><th>Account</th>
                    <th class="num">Closing DR</th><th class="num">Closing CR</th>
                </tr></thead>
                <tbody>${rows}</tbody>
                <tfoot><tr class="total-row">
                    <td colspan="2">Totals</td>
                    <td class="num dr">${fmt(data.totals.total_debit)}</td>
                    <td class="num cr">${fmt(data.totals.total_credit)}</td>
                </tr></tfoot>
            </table>`;
        printSection(html, "Trial Balance");
    };

    const handleExcel = () => {
        const period = data.period?.from && data.period?.to 
            ? `${dayjs(data.period.from).format("DD MMM YYYY")} - ${dayjs(data.period.to).format("DD MMM YYYY")}`
            : "All time";
        exportToExcel("trial_balance", [
            ...data.rows.map((r) => ({ "Code": r.account_code, "Account": r.account_name, "Type": r.account_type, "Closing Debit": r.closing_debit, "Closing Credit": r.closing_credit })),
            BLANK_ROW(COLS),
            { "Code": "TOTALS", "Account": data.is_balanced ? "Balanced" : `Unbalanced — Diff: KES ${fmt(data.totals.difference)}`, "Type": "", "Closing Debit": data.totals.total_debit, "Closing Credit": data.totals.total_credit },
        ], {
            title: "Trial Balance",
            period: period,
            boldRows: [data.rows.length + 1] // Totals row
        });
    };

    const handlePdf = () => {
        exportToPdf("trial_balance", "Trial Balance",
            `Period: ${data.period?.from || "all time"} to ${data.period?.to || "all time"}  |  DR: KES ${fmt(data.totals.total_debit)}  |  CR: KES ${fmt(data.totals.total_credit)}`,
            ["Code", "Account", "Type", "Closing DR", "Closing CR"],
            [
                ...data.rows.map((r) => [r.account_code, r.account_name, r.account_type, fmt(r.closing_debit), fmt(r.closing_credit)]),
                [{ content: "TOTALS", styles: { fontStyle: "bold" } }, { content: data.is_balanced ? "Balanced" : `Diff: KES ${fmt(data.totals.difference)}`, styles: { fontStyle: "bold", textColor: data.is_balanced ? [56, 158, 13] : [207, 19, 34] } }, "", { content: fmt(data.totals.total_debit), styles: { fontStyle: "bold", textColor: [207, 19, 34] } }, { content: fmt(data.totals.total_credit), styles: { fontStyle: "bold", textColor: [56, 158, 13] } }],
            ]
        );
    };

    return (
        <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <Space size={6}>
                    <Tag color={data.is_balanced ? "success" : "error"} style={{ fontSize: 12, padding: "2px 10px" }}>
                        {data.is_balanced ? "✓ Balanced" : "✗ Unbalanced"}
                    </Tag>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                        Total DR: <Text strong style={{ color: "#cf1322" }}>KES {fmt(data.totals.total_debit)}</Text>
                        {" · "}Total CR: <Text strong style={{ color: "#389e0d" }}>KES {fmt(data.totals.total_credit)}</Text>
                        {" · "}Diff: <Text strong>KES {fmt(data.totals.difference)}</Text>
                    </Text>
                </Space>
                <ExportDropdown onExcel={handleExcel} onPdf={handlePdf} onPrint={handlePrint} disabled={!data.rows.length} />
            </div>
            {/* ✅ pagination={false} — show ALL accounts */}
            <Table rowKey={(r) => r.account_code} dataSource={data.rows} columns={columns}
                size="small" pagination={false} scroll={{ x: 1050 }} onRow={onAccountRow}
                summary={() => (
                    <Table.Summary fixed>
                        <Table.Summary.Row style={{ background: "#fafafa" }}>
                            <Table.Summary.Cell index={0} colSpan={2}><Text strong>Totals</Text></Table.Summary.Cell>
                            <Table.Summary.Cell index={3} align="right"><Text strong style={{ color: "#cf1322" }}>{fmt(data.totals.total_debit)}</Text></Table.Summary.Cell>
                            <Table.Summary.Cell index={4} align="right"><Text strong style={{ color: "#389e0d" }}>{fmt(data.totals.total_credit)}</Text></Table.Summary.Cell>
                        </Table.Summary.Row>
                    </Table.Summary>
                )}
            />
        </>
    );
};

// ── 2. Profit & Loss (Enhanced with COGS, Operating/Non-Operating splits) ───
/**
 * Splits a P&L response into the sections the report shows: Income, Cost of
 * Goods Sold, Operating Expense, Non Operating Income/Expense, plus their
 * totals. Shared by the standard P&L and the comparative P&L so both group
 * accounts identically.
 */
export const splitProfitAndLoss = (data: ProfitAndLossResponse) => {
    const revenueRows: any[] = (data.revenue?.accounts || []).map((a) => ({ ...a }));
    const expenseRows: any[] = (data.expenses?.accounts || []).map((a) => ({ ...a }));
    const isCogsAccount = (a: any) =>
        /cost of goods sold/i.test(a.account_subtype || "") ||
        (a.account_type || "").toLowerCase().includes("cogs") ||
        /cost of (sales|goods)|purchases/i.test(a.account_name || "");
    const rawCogsRows: any[] = [...((data as any).cogs?.accounts || []), ...expenseRows.filter(isCogsAccount)];
    const cogsRows = rawCogsRows.filter((a, i, arr) => arr.findIndex((b) => b.account_code === a.account_code) === i);
    const nonCogsExpenses = expenseRows.filter((a) => !isCogsAccount(a));
    const opExpRows = nonCogsExpenses.filter((a: any) => !a.is_non_operating);
    const nonOpExpRows = nonCogsExpenses.filter((a: any) => a.is_non_operating);
    const opIncRows = revenueRows.filter((a: any) => !a.is_non_operating);
    const nonOpIncRows = revenueRows.filter((a: any) => a.is_non_operating);
    const sum = (rows: any[]) => rows.reduce((s, a) => s + (a.amount || 0), 0);
    const totalRevenue = data.revenue?.total_revenue ?? sum(revenueRows);
    const totalCogs = sum(cogsRows);
    const grossProfit = totalRevenue - totalCogs;
    const totalOpExp = sum(opExpRows);
    return {
        revenueRows, expenseRows, cogsRows, opExpRows, nonOpExpRows, opIncRows, nonOpIncRows,
        // displayed lists (fallbacks match the original report)
        incomeRows: opIncRows.length ? opIncRows : revenueRows,
        opExpenseRows: opExpRows.length ? opExpRows : expenseRows,
        totalRevenue,
        totalOpInc: sum(opIncRows) || totalRevenue,
        totalCogs,
        grossProfit,
        totalOpExp,
        totalNonOpInc: sum(nonOpIncRows),
        totalNonOpExp: sum(nonOpExpRows),
        opProfit: grossProfit - totalOpExp,
        netProfit: data.net_profit ?? 0,
    };
};

// ── P&L statement templates ──────────────────────────────────────────────────
// "standard" keeps the original colour-coded layout. The others render the
// P&L as one statement: Classic (plain, indented accounts, bold totals),
// Compact (same, dense) and Detailed (adds account code and % of income).
type PLLine =
    | { kind: "section"; label: string }
    | { kind: "account"; label: string; code?: string; id?: string; amount: number }
    | { kind: "total"; label: string; amount: number }
    | { kind: "profit"; label: string; amount: number; grand?: boolean };

const buildPLLines = (data: ProfitAndLossResponse): { lines: PLLine[]; income: number } => {
    const s = splitProfitAndLoss(data);
    const lines: PLLine[] = [];
    const block = (label: string, rows: any[], total: number) => {
        lines.push({ kind: "section", label });
        rows.forEach((a) => lines.push({ kind: "account", label: a.account_name, code: a.account_code, id: a._id, amount: a.amount || 0 }));
        lines.push({ kind: "total", label: `Total for ${label}`, amount: total });
    };
    block("Operating Income", s.incomeRows, s.totalOpInc);
    block("Cost of Goods Sold", s.cogsRows, s.totalCogs);
    lines.push({ kind: "profit", label: "Gross Profit", amount: s.grossProfit });
    block("Operating Expense", s.opExpenseRows, s.totalOpExp);
    lines.push({ kind: "profit", label: "Operating Profit", amount: s.opProfit });
    if (s.nonOpIncRows.length) block("Non Operating Income", s.nonOpIncRows, s.totalNonOpInc);
    if (s.nonOpExpRows.length) block("Non Operating Expense", s.nonOpExpRows, s.totalNonOpExp);
    lines.push({ kind: "profit", label: "Net Profit/Loss", amount: s.netProfit, grand: true });
    return { lines, income: s.totalOpInc };
};

const signed = (v: number) => (v < 0 ? `(${fmt(Math.abs(v))})` : fmt(v));
const plPct = (v: number, income: number) => (income ? `${((v / income) * 100).toFixed(1)}%` : "—");
const plPeriodLabel = (period?: { from?: string; to?: string }) =>
    period?.from && period?.to
        ? `From ${dayjs(period.from).format("DD/MM/YYYY")} To ${dayjs(period.to).format("DD/MM/YYYY")}`
        : "";

/** Print / Excel / PDF for the statement-style P&L templates, laid out like the screen. */
const exportPLStatement = (
    kind: "print" | "excel" | "pdf",
    data: ProfitAndLossResponse,
    template: Exclude<ReportTemplate, "standard">,
    companyName: string,
    period?: { from?: string; to?: string },
) => {
    const { lines, income } = buildPLLines(data);
    const detailed = template === "detailed";
    const periodLabel = plPeriodLabel(period) || dayjs().format("MMM YYYY");
    const isBold = (l: PLLine) => l.kind !== "account";

    if (kind === "print") {
        const body = lines.map((l) => {
            const code = detailed ? `<td style="color:#888;font-family:monospace">${l.kind === "account" ? escapeHtml(l.code || "") : ""}</td>` : "";
            if (l.kind === "section") return `<tr>${code}<td colspan="${detailed ? 3 : 2}" style="font-weight:700">${escapeHtml(l.label)}</td></tr>`;
            const amt = "amount" in l ? l.amount : 0;
            const grand = l.kind === "profit" && l.grand;
            const style = l.kind === "account"
                ? "padding-left:28px;color:#2563eb"
                : `font-weight:700;${grand ? "border-top:2px solid #000;font-size:13px" : "border-bottom:1px solid #ddd"}`;
            const pctTd = detailed ? `<td class="num" style="color:#888">${plPct(amt, income)}</td>` : "";
            return `<tr>${code}<td style="${style}">${escapeHtml(l.label)}</td><td class="num" style="${l.kind === "account" ? "color:#2563eb" : style}">${signed(amt)}</td>${pctTd}</tr>`;
        }).join("");
        const html = `
            <div class="header-block" style="display:block;text-align:center">
                <div style="font-size:13px;color:#555">${escapeHtml(companyName)}</div>
                <div style="font-size:18px;font-weight:600;margin:2px 0">Profit and Loss</div>
                <div class="subtitle">${escapeHtml(periodLabel)}</div>
            </div>
            <table>
                <thead><tr>${detailed ? "<th>Code</th>" : ""}<th>Account</th><th class="num">Total</th>${detailed ? '<th class="num">% of Income</th>' : ""}</tr></thead>
                <tbody>${body}</tbody>
            </table>
            <div style="font-size:9px;color:#999">**Amount is displayed in your base currency KES</div>`;
        printSection(html, "Profit and Loss");
        return;
    }

    if (kind === "excel") {
        const rows = lines.map((l) => {
            const amt = l.kind === "section" ? "" : l.amount;
            const label = l.kind === "account" ? `    ${l.label}` : l.label;
            return detailed
                ? { Code: l.kind === "account" ? l.code || "" : "", Account: label, Total: amt, "% of Income": l.kind === "section" ? "" : plPct(l.amount, income) }
                : { Account: label, Total: amt };
        });
        exportToExcel("profit_loss", rows, {
            title: companyName, subtitle: "Profit and Loss", period: periodLabel,
            boldRows: lines.map((l, i) => (isBold(l) ? i : -1)).filter((i) => i >= 0),
        });
        return;
    }

    const body = lines.map((l) => {
        const bold = isBold(l) ? { fontStyle: "bold" } : {};
        if (l.kind === "section") return [{ content: l.label, colSpan: detailed ? 4 : 2, styles: { fontStyle: "bold" } }];
        const label = { content: l.kind === "account" ? `    ${l.label}` : l.label, styles: bold };
        const amt = { content: signed(l.amount), styles: { ...bold, halign: "right" } };
        return detailed
            ? [l.kind === "account" ? l.code || "" : "", label, amt, { content: plPct(l.amount, income), styles: { halign: "right" } }]
            : [label, amt];
    });
    exportToPdf("profit_loss", companyName, `Profit and Loss  |  ${periodLabel}`,
        detailed ? ["Code", "Account", "Total (KES)", "% of Income"] : ["Account", "Total (KES)"], body);
};

const PLStatementView: React.FC<{
    data: ProfitAndLossResponse;
    template: Exclude<ReportTemplate, "standard">;
    period?: { from?: string; to?: string };
}> = ({ data, template, period }) => {
    const { openLedger } = useLedger();
    const sys = useSystemDetails();
    const logoUrl = useReportLogo();
    const { lines, income } = buildPLLines(data);
    const detailed = template === "detailed";
    const compact = template === "compact";
    const LINK = "#2563eb";
    const pct = (v: number) => plPct(v, income);
    const periodLabel = plPeriodLabel(period);

    const row: React.CSSProperties = compact
        ? { display: "flex", alignItems: "center", padding: "4px 12px", fontSize: 12, borderBottom: "1px solid #f0f0f0" }
        : { display: "flex", alignItems: "center", padding: "14px 30px", fontSize: 15 };
    const amountCell: React.CSSProperties = { marginLeft: "auto", textAlign: "right", minWidth: 160, fontVariantNumeric: "tabular-nums" };
    const pctCell: React.CSSProperties = { textAlign: "right", width: 90, color: "#8c8c8c", fontSize: 13, fontVariantNumeric: "tabular-nums" };

    return (
        <div style={{ maxWidth: 1010, margin: "0 auto", background: "#fff", color: "#000" }}>
            <div style={{ textAlign: "center", padding: "18px 0 22px" }}>
                {logoUrl && <img src={logoUrl} alt="" style={{ maxHeight: 56, maxWidth: 180, objectFit: "contain", marginBottom: 8 }} />}
                <div style={{ fontSize: 14, color: "#595959" }}>{sys.BRAND_NAME1 || "Business"}</div>
                <div style={{ fontSize: 20, fontWeight: 600, margin: "2px 0" }}>Profit and Loss</div>
                {periodLabel && <div style={{ fontSize: 13, color: "#595959" }}>{periodLabel}</div>}
            </div>

            <div style={{ ...row, borderTop: "1px solid #e5e7eb", borderBottom: "1px solid #e5e7eb", fontSize: 12, fontWeight: 600, color: "#595959", textTransform: "uppercase", padding: "10px 30px" }}>
                {detailed && <span style={{ width: 90 }}>Code</span>}
                <span>Account</span>
                <span style={amountCell}>Total</span>
                {detailed && <span style={pctCell}>% of Income</span>}
            </div>

            {lines.map((l, i) => {
                if (l.kind === "section") {
                    return <div key={i} style={{ ...row, fontWeight: 700 }}>{detailed && <span style={{ width: 90 }} />}{l.label}</div>;
                }
                if (l.kind === "account") {
                    return (
                        <div
                            key={i}
                            onClick={l.id ? () => openLedger(l.id!) : undefined}
                            style={{ ...row, color: LINK, cursor: l.id ? "pointer" : "default" }}
                        >
                            {detailed && <span style={{ width: 90, color: "#8c8c8c", fontSize: 12, fontFamily: "monospace" }}>{l.code}</span>}
                            <span style={{ paddingLeft: 24 }}>{l.label}</span>
                            <span style={amountCell}>{signed(l.amount)}</span>
                            {detailed && <span style={pctCell}>{pct(l.amount)}</span>}
                        </div>
                    );
                }
                const grand = l.kind === "profit" && l.grand;
                return (
                    <div
                        key={i}
                        style={{
                            ...row,
                            fontWeight: 700,
                            borderBottom: "1px solid #e5e7eb",
                            ...(grand ? { borderTop: "2px solid #000", fontSize: 16, color: l.amount < 0 ? "#cf1322" : "#000" } : {}),
                        }}
                    >
                        {detailed && <span style={{ width: 90 }} />}
                        <span>{l.label}</span>
                        <span style={{ ...amountCell, fontWeight: grand ? 700 : 400 }}>{signed(l.amount)}</span>
                        {detailed && <span style={pctCell}>{pct(l.amount)}</span>}
                    </div>
                );
            })}
            <Text type="secondary" style={{ fontSize: 10, display: "block", padding: "8px 30px" }}>
                **Amount is displayed in your base currency KES
            </Text>
        </div>
    );
};

export const ProfitAndLossTable: React.FC<{ data: ProfitAndLossResponse; period?: { from?: string; to?: string } }> = ({ data, period }) => {
    const template = useReportTemplate();
    const logoUrl = useReportLogo();
    const { openLedger } = useLedger();
    const primaryColor = usePrimaryColor();
    const onAccountRow = (record: any) =>
        record?._id ? { onClick: () => openLedger(record._id), style: { cursor: "pointer" } } : {};
    const amountCols = (color: string) => [
        { title: "Code", dataIndex: "account_code", width: 90, render: (v: string) => <Text code style={{ fontSize: 11 }}>{v}</Text> },
        { title: "Account", dataIndex: "account_name" },
        { title: "Amount (KES)", dataIndex: "amount", align: "right" as const, width: 150, render: (v: number) => <Text strong style={{ color }}>{fmt(v)}</Text> },
    ];

    const revenueRows = data.revenue.accounts.map((a) => ({ ...a }));
    const expenseRows = data.expenses.accounts.map((a) => ({ ...a }));

    // Treat any Cost of Sales / COGS / Purchases accounts as COGS, not operating expenses.
    // The account's Detail Type (account_subtype) decides first, so a COGS
    // account with any name (e.g. "Stock") lands under Cost of Goods Sold.
    const isCogsAccount = (a: any) =>
      /cost of goods sold/i.test(a.account_subtype || "") ||
      (a.account_type || "").toLowerCase().includes("cogs") ||
      /cost of (sales|goods)|purchases/i.test(a.account_name || "");

    const cogsFromExpenses = expenseRows.filter(isCogsAccount);
    const nonCogsExpenses = expenseRows.filter((a) => !isCogsAccount(a));
    const rawCogsRows: any[] = [...((data as any).cogs?.accounts || []), ...cogsFromExpenses];
    const cogsRows = rawCogsRows.filter(
      (a, i, arr) => arr.findIndex((b) => b.account_code === a.account_code) === i
    );
    const totalCogs: number = cogsRows.reduce((s, a) => s + (a.amount || 0), 0);
    const grossProfit = data.revenue.total_revenue - totalCogs;

    // Split operating vs non-operating if the data carries that flag
    const opExpRows = nonCogsExpenses.filter((a: any) => !a.is_non_operating);
    const nonOpExpRows = nonCogsExpenses.filter((a: any) => a.is_non_operating);
    const opIncRows = revenueRows.filter((a: any) => !a.is_non_operating);
    const nonOpIncRows = revenueRows.filter((a: any) => a.is_non_operating);

    const totalOpInc = opIncRows.reduce((s, a) => s + (a.amount || 0), 0) || data.revenue.total_revenue;
    const totalOpExp = opExpRows.reduce((s, a) => s + (a.amount || 0), 0);
    const totalNonOpInc = nonOpIncRows.reduce((s, a) => s + a.amount, 0);
    const totalNonOpExp = nonOpExpRows.reduce((s, a) => s + a.amount, 0);
    const opProfit = grossProfit - totalOpExp;
    const netProfit = data.net_profit;
    const sys = useSystemDetails();
    const companyName = sys.BRAND_NAME1 || "Business";

    const PL_COLS = ["", "Total"];

    // ── Print ────────────────────────────────────────────────────────────────
    const handlePrint = () => {
        const periodLabel = period?.from && period?.to
            ? `${dayjs(period.from).format("DD MMM YYYY")} – ${dayjs(period.to).format("DD MMM YYYY")}`
            : dayjs().format("MMM YYYY");

        const profitColor = (v: number) => v >= 0 ? "#389e0d" : "#cf1322";
        const profitSign = (v: number) => v < 0 ? `(${fmt(Math.abs(v))})` : fmt(v);

        const accountRows = (accounts: any[]) =>
            accounts.length
                ? accounts.map((a) => `
                    <tr>
                        <td style="padding-left:24px">
                            <span style="font-family:monospace;font-size:10px;background:#f5f5f5;
                                  padding:1px 5px;border-radius:3px;margin-right:6px">${escapeHtml(a.account_code)}</span>
                            ${escapeHtml(a.account_name)}
                        </td>
                        <td class="num">${fmt(a.amount)}</td>
                    </tr>`).join("")
                : `<tr><td colspan="2" style="padding-left:24px;color:#aaa;font-style:italic">—</td></tr>`;

        const html = `
            <div class="header-block">
                <div>
                    <div class="company" style="font-size:18px;font-weight:700">${escapeHtml(companyName)}</div>
                    <div style="font-size:15px;font-weight:600;margin:4px 0">Profit and Loss (Beta)</div>
                    <div class="subtitle">${escapeHtml(periodLabel)}</div>
                </div>
                <div class="meta">Generated: ${dayjs().format("DD MMM YYYY HH:mm")}</div>
            </div>

            <table>
                <colgroup><col style="width:65%"><col style="width:35%"></colgroup>
                <thead>
                    <tr><th>Account</th><th class="num">Total (KES)</th></tr>
                </thead>
                <tbody>

                    <!-- Income -->
                    <tr class="section-header"><td colspan="2">Income</td></tr>
                    ${accountRows(opIncRows.length ? opIncRows : revenueRows)}
                    <tr class="total-row">
                        <td>Total for Income</td>
                        <td class="num cr">${fmt(totalOpInc)}</td>
                    </tr>

                    <!-- Cost of Goods Sold -->
                    <tr class="section-header"><td colspan="2">Cost of Goods Sold</td></tr>
                    ${cogsRows.length ? accountRows(cogsRows) : `<tr><td colspan="2" style="padding-left:24px;color:#aaa;font-style:italic">—</td></tr>`}
                    <tr class="total-row">
                        <td>Total for Cost of Goods Sold</td>
                        <td class="num dr">${fmt(totalCogs)}</td>
                    </tr>

                    <!-- Gross Profit -->
                    <tr style="background:#dbeafe;border-top:2px solid #3b82f6">
                        <td style="font-weight:800;font-size:12px;padding:8px 6px">Gross Profit</td>
                        <td class="num" style="font-weight:800;font-size:12px;color:${profitColor(grossProfit)};padding:8px 6px">
                            ${profitSign(grossProfit)}
                        </td>
                    </tr>

                    <!-- Operating Expense -->
                    <tr class="section-header"><td colspan="2">Operating Expense</td></tr>
                    ${accountRows(opExpRows.length ? opExpRows : expenseRows)}
                    <tr class="total-row">
                        <td>Total for Operating Expense</td>
                        <td class="num dr">${fmt(totalOpExp)}</td>
                    </tr>

                    <!-- Operating Profit -->
                    <tr style="background:${escapeHtml(primaryColor)}18;border-top:2px solid ${escapeHtml(primaryColor)}">
                        <td style="font-weight:800;font-size:12px;padding:8px 6px">Operating Profit</td>
                        <td class="num" style="font-weight:800;font-size:12px;color:${profitColor(opProfit)};padding:8px 6px">
                            ${profitSign(opProfit)}
                        </td>
                    </tr>

                    <!-- Non-Income -->
                    <tr class="section-header"><td colspan="2">Non Operating Income</td></tr>
                    ${accountRows(nonOpIncRows)}
                    <tr class="total-row">
                        <td>Total for Non Operating Income</td>
                        <td class="num cr">${fmt(totalNonOpInc)}</td>
                    </tr>

                    <!-- Non-Operating Expense -->
                    <tr class="section-header"><td colspan="2">Non Operating Expense</td></tr>
                    ${accountRows(nonOpExpRows)}
                    <tr class="total-row">
                        <td>Total for Non Operating Expense</td>
                        <td class="num dr">${fmt(totalNonOpExp)}</td>
                    </tr>

                </tbody>
                <tfoot>
                    <!-- Net Profit / Loss -->
                    <tr style="background:${netProfit >= 0 ? "#f0fdf4" : "#fff2f0"};
                                border-top:3px solid ${profitColor(netProfit)}">
                        <td style="font-weight:800;font-size:14px;padding:10px 6px">
                            ${netProfit >= 0 ? "Net Profit/Loss" : "Net Profit/Loss"}
                        </td>
                        <td class="num" style="font-weight:800;font-size:14px;
                                color:${profitColor(netProfit)};padding:10px 6px">
                            ${profitSign(netProfit)}
                        </td>
                    </tr>
                    <tr>
                        <td colspan="2" style="font-size:9px;color:#aaa;padding:6px">
                            **Amount is displayed in your base currency KES
                        </td>
                    </tr>
                </tfoot>
            </table>`;

        printSection(html, "Profit and Loss");
    };

    // ── Excel ────────────────────────────────────────────────────────────────
    const handleExcel = () => {
        const periodLabel = period?.from && period?.to
            ? `${dayjs(period.from).format("DD MMM YYYY")} – ${dayjs(period.to).format("DD MMM YYYY")}`
            : dayjs().format("MMM YYYY");
        
        const sectionHeader = (label: string) => ({ "": label, "Total": "" });
        const accountRow = (r: any) => ({ "": `  ${r.account_name}`, "Total": r.amount });
        const totalRow = (label: string, value: number) => ({ "": label, "Total": value });

        const rows = [
            sectionHeader("Income"),
            ...(opIncRows.length ? opIncRows : revenueRows).map(accountRow),
            totalRow("Total for Income", totalOpInc),
            BLANK_ROW(PL_COLS),
            sectionHeader("Cost of Goods Sold"),
            ...cogsRows.map(accountRow),
            totalRow("Total for Cost of Goods Sold", totalCogs),
            totalRow("Gross Profit", grossProfit),
            BLANK_ROW(PL_COLS),
            sectionHeader("Expenses"),
            ...(opExpRows.length ? opExpRows : expenseRows).map(accountRow),
            totalRow("Total for Expenses", totalOpExp),
            BLANK_ROW(PL_COLS),
            sectionHeader("Non Operating Income"),
            ...nonOpIncRows.map(accountRow),
            totalRow("Total for Non Operating Income", totalNonOpInc),
            BLANK_ROW(PL_COLS),
            sectionHeader("Non Operating Expense"),
            ...nonOpExpRows.map(accountRow),
            totalRow("Total for Non Operating Expense", totalNonOpExp),
            BLANK_ROW(PL_COLS),
            totalRow(netProfit >= 0 ? "NET PROFIT" : "NET LOSS", netProfit),
        ];
        
        // Calculate indices for bold rows (all total/profit rows)
        const boldRows = [];
        let currentIndex = 1; // Start after section header

        // Total for Income
        currentIndex += (opIncRows.length ? opIncRows : revenueRows).length;
        boldRows.push(currentIndex);
        currentIndex += 2; // Skip blank row

        // Total for Cost of Goods Sold + Gross Profit
        currentIndex += cogsRows.length;
        boldRows.push(currentIndex); // Total for COGS
        boldRows.push(currentIndex + 1); // Gross Profit
        currentIndex += 3; // Skip blank row

        // Total for Expenses
        currentIndex += (opExpRows.length ? opExpRows : expenseRows).length;
        boldRows.push(currentIndex);
        currentIndex += 2; // Skip blank row

        // Total for Non Operating Income
        currentIndex += nonOpIncRows.length;
        boldRows.push(currentIndex);
        currentIndex += 2; // Skip blank row

        // Total for Non Operating Expense
        currentIndex += nonOpExpRows.length;
        boldRows.push(currentIndex);
        currentIndex += 2; // Skip blank row

        // Net Profit/Loss
        boldRows.push(currentIndex);

        exportToExcel("profit_loss", rows, {
            title: companyName,
            subtitle: "Profit and Loss (Beta)",
            period: periodLabel,
            boldRows: boldRows
        });
    };

    // ── PDF ──────────────────────────────────────────────────────────────────
    const handlePdf = () => {
        const periodLabel = period?.from && period?.to
            ? `${dayjs(period.from).format("DD MMM YYYY")} – ${dayjs(period.to).format("DD MMM YYYY")}`
            : dayjs().format("MMM YYYY");
            
        const accountRows = (accounts: any[]) =>
            accounts.length
                ? accounts.map((r) => [`  ${r.account_name}`, fmt(r.amount)])
                : [["—", ""]];

        const section = (label: string) => [{ content: label, colSpan: 2, styles: { fontStyle: "bold", fillColor: [230, 230, 230] } }];
        const total = (label: string, value: number) => [
            { content: label, styles: { fontStyle: "bold" } },
            { content: fmt(value), styles: { fontStyle: "bold" } },
        ];

        return exportToPdf(
            "profit_loss",
            companyName,
            `Profit and Loss (Beta)  |  ${periodLabel}`,
            ["", "Total (KES)"],
            [
                section("Income"),
                ...accountRows(opIncRows.length ? opIncRows : revenueRows),
                total("Total for Income", totalOpInc),
                ["", ""],
                section("Cost of Goods Sold"),
                ...accountRows(cogsRows),
                total("Total for Cost of Goods Sold", totalCogs),
                total("Gross Profit", grossProfit),
                ["", ""],
                section("Expenses"),
                ...accountRows(opExpRows.length ? opExpRows : expenseRows),
                total("Total for Expenses", totalOpExp),
                ["", ""],
                section("Non Operating Income"),
                ...accountRows(nonOpIncRows),
                total("Total for Non Operating Income", totalNonOpInc),
                ["", ""],
                section("Non Operating Expense"),
                ...accountRows(nonOpExpRows),
                total("Total for Non Operating Expense", totalNonOpExp),
                ["", ""],
                [{ content: netProfit >= 0 ? "NET PROFIT" : "NET LOSS", styles: { fontStyle: "bold", fontSize: 11 } }, { content: fmt(Math.abs(netProfit)), styles: { fontStyle: "bold", fontSize: 11 } }],
            ]
        );
    };

    // ── Render ───────────────────────────────────────────────────────────────
    return (
        <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <Space size={6} wrap>
                    <Tag color="green" style={{ fontSize: 12, padding: "2px 10px" }}>Revenue: KES {fmt(data.revenue.total_revenue)}</Tag>
                    {totalCogs > 0 && <Tag color="orange" style={{ fontSize: 12, padding: "2px 10px" }}>COGS: KES {fmt(totalCogs)}</Tag>}
                    <Tag color={grossProfit >= 0 ? "blue" : "error"} style={{ fontSize: 12, padding: "2px 10px" }}>Gross Profit: KES {fmt(grossProfit)}</Tag>
                    <Tag color="red" style={{ fontSize: 12, padding: "2px 10px" }}>Op. Expenses: KES {fmt(totalOpExp)}</Tag>
                    <Tag color={data.is_profit ? "success" : "error"} style={{ fontSize: 12, padding: "2px 10px" }}>
                        {data.is_profit ? "Net Profit" : "Net Loss"}: KES {fmt(Math.abs(netProfit))}
                    </Tag>
                </Space>
                {template === "standard"
                    ? <ExportDropdown onExcel={handleExcel} onPdf={handlePdf} onPrint={handlePrint} />
                    : <ExportDropdown
                        onExcel={() => exportPLStatement("excel", data, template, companyName, period)}
                        onPdf={() => exportPLStatement("pdf", data, template, companyName, period)}
                        onPrint={() => exportPLStatement("print", data, template, companyName, period)}
                    />}
            </div>

            {template !== "standard" ? <PLStatementView data={data} template={template} period={period} /> : <div style={{ maxWidth: 1010, margin: "0 auto" }}>
            {logoUrl && <img src={logoUrl} alt="" style={{ display: "block", maxHeight: 56, maxWidth: 180, objectFit: "contain", margin: "0 auto 12px" }} />}
            {/* Income */}
            <Text strong style={{ fontSize: 13, display: "block", marginBottom: 6, color: "#389e0d" }}>Income</Text>
            <Table rowKey="account_code" dataSource={opIncRows.length ? opIncRows : revenueRows} pagination={false} size="small" style={{ marginBottom: 8 }} columns={amountCols("#389e0d")} onRow={onAccountRow}
                summary={() => (<Table.Summary.Row style={{ background: "#f6ffed" }}><Table.Summary.Cell index={0} colSpan={2}><Text strong>Total for Income</Text></Table.Summary.Cell><Table.Summary.Cell index={2} align="right"><Text strong style={{ color: "#389e0d" }}>{fmt(totalOpInc)}</Text></Table.Summary.Cell></Table.Summary.Row>)}
            />

            {/* COGS */}
            <Text strong style={{ fontSize: 13, display: "block", margin: "16px 0 6px", color: "#fa8c16" }}>Cost of Goods Sold</Text>
            <Table rowKey="account_code" dataSource={cogsRows} pagination={false} size="small" style={{ marginBottom: 8 }} columns={amountCols("#fa8c16")} onRow={onAccountRow}
                summary={() => (<Table.Summary.Row style={{ background: "#fff7e6" }}><Table.Summary.Cell index={0} colSpan={2}><Text strong>Total for Cost of Goods Sold</Text></Table.Summary.Cell><Table.Summary.Cell index={2} align="right"><Text strong style={{ color: "#fa8c16" }}>{fmt(totalCogs)}</Text></Table.Summary.Cell></Table.Summary.Row>)}
            />

            {/* Gross Profit line */}
            <div style={{ background: "#dbeafe", border: "1px solid #93c5fd", borderRadius: 6, padding: "10px 16px", display: "flex", justifyContent: "space-between", margin: "8px 0 16px" }}>
                <Text strong style={{ fontSize: 13 }}>Gross Profit</Text>
                <Text strong style={{ fontSize: 14, color: grossProfit >= 0 ? "#1d4ed8" : "#cf1322" }}>KES {fmt(grossProfit)}</Text>
            </div>

            {/* Operating Expense */}
            <Text strong style={{ fontSize: 13, display: "block", marginBottom: 6, color: "#cf1322" }}>Operating Expense</Text>
            <Table rowKey="account_code" dataSource={opExpRows.length ? opExpRows : expenseRows} pagination={false} size="small" style={{ marginBottom: 8 }} columns={amountCols("#cf1322")} onRow={onAccountRow}
                summary={() => (<Table.Summary.Row style={{ background: "#fff2f0" }}><Table.Summary.Cell index={0} colSpan={2}><Text strong>Total for Operating Expense</Text></Table.Summary.Cell><Table.Summary.Cell index={2} align="right"><Text strong style={{ color: "#cf1322" }}>{fmt(totalOpExp)}</Text></Table.Summary.Cell></Table.Summary.Row>)}
            />

            {/* Operating Profit line */}
            <div style={{ background: opProfit >= 0 ? "#f0fdf4" : "#fff2f0", border: `1px solid ${opProfit >= 0 ? "#86efac" : "#fca5a5"}`, borderRadius: 6, padding: "10px 16px", display: "flex", justifyContent: "space-between", margin: "8px 0 16px" }}>
                <Text strong style={{ fontSize: 13 }}>Operating Profit</Text>
                <Text strong style={{ fontSize: 14, color: opProfit >= 0 ? "#15803d" : "#cf1322" }}>KES {opProfit < 0 ? `(${fmt(Math.abs(opProfit))})` : fmt(opProfit)}</Text>
            </div>

            {/* Non-Operating (only show if data has them) */}
            {(nonOpIncRows.length > 0 || nonOpExpRows.length > 0) && (
                <>
                    {nonOpIncRows.length > 0 && (
                        <>
                            <Text strong style={{ fontSize: 13, display: "block", marginBottom: 6, color: "#10b981" }}>Non Operating Income</Text>
                            <Table rowKey="account_code" dataSource={nonOpIncRows} pagination={false} size="small" style={{ marginBottom: 8 }} columns={amountCols("#10b981")} onRow={onAccountRow}
                                summary={() => (<Table.Summary.Row style={{ background: "#f0fdf4" }}><Table.Summary.Cell index={0} colSpan={2}><Text strong>Total for Non Operating Income</Text></Table.Summary.Cell><Table.Summary.Cell index={2} align="right"><Text strong style={{ color: "#10b981" }}>{fmt(totalNonOpInc)}</Text></Table.Summary.Cell></Table.Summary.Row>)}
                            />
                        </>
                    )}
                    {nonOpExpRows.length > 0 && (
                        <>
                            <Text strong style={{ fontSize: 13, display: "block", margin: "16px 0 6px", color: "#ef4444" }}>Non Operating Expense</Text>
                            <Table rowKey="account_code" dataSource={nonOpExpRows} pagination={false} size="small" style={{ marginBottom: 8 }} columns={amountCols("#ef4444")} onRow={onAccountRow}
                                summary={() => (<Table.Summary.Row style={{ background: "#fef2f2" }}><Table.Summary.Cell index={0} colSpan={2}><Text strong>Total for Non Operating Expense</Text></Table.Summary.Cell><Table.Summary.Cell index={2} align="right"><Text strong style={{ color: "#ef4444" }}>{fmt(totalNonOpExp)}</Text></Table.Summary.Cell></Table.Summary.Row>)}
                            />
                        </>
                    )}
                </>
            )}

            {/* Net Profit / Loss */}
            <div style={{
                background: netProfit >= 0 ? "#f0fdf4" : "#fff2f0",
                border: `2px solid ${netProfit >= 0 ? "#16a34a" : "#dc2626"}`,
                borderRadius: 8,
                padding: "14px 16px",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginTop: 16,
            }}>
                <Text strong style={{ fontSize: 15 }}>Net Profit/Loss</Text>
                <Text strong style={{ fontSize: 18, color: netProfit >= 0 ? "#16a34a" : "#dc2626" }}>
                    {netProfit < 0 ? `(KES ${fmt(Math.abs(netProfit))})` : `KES ${fmt(netProfit)}`}
                </Text>
            </div>
            <Text type="secondary" style={{ fontSize: 10, display: "block", marginTop: 6 }}>
                **Amount is displayed in your base currency KES
            </Text>
            </div>}
        </>
    );
};

// ── 3. Balance Sheet — Print-ready layout ─────────────────────────────────────

type BsAccount = BalanceSheetRow & { _id?: string; is_synthetic?: boolean };

interface BsSubtypeGroup {
    subtype: string;
    accounts: BsAccount[];
    total: number;
}

/**
 * Accounts of one account type (Assets, Liabilities, Equity) grouped by their
 * account subtype — e.g. Cash & Bank, Accounts Receivable, Inventory under
 * Assets — in the order the subtypes first appear. Accounts without a
 * subtype go under "Other <type>".
 */
const groupBySubtype = (accounts: BsAccount[], typeLabel: string): BsSubtypeGroup[] => {
    const groups = new Map<string, BsSubtypeGroup>();
    for (const a of accounts) {
        const subtype = a.account_subtype?.trim() || `Other ${typeLabel}`;
        const g = groups.get(subtype) ?? { subtype, accounts: [], total: 0 };
        g.accounts.push(a);
        g.total += a.balance || 0;
        groups.set(subtype, g);
    }
    return [...groups.values()].map((g) => ({ ...g, total: parseFloat(g.total.toFixed(2)) }));
};

/** Table rows for one section: subtype heading, its accounts, then its subtotal. */
type BsDisplayRow =
    | { key: string; kind: "group"; label: string }
    | { key: string; kind: "account"; account: BsAccount }
    | { key: string; kind: "subtotal"; label: string; total: number };

const bsDisplayRows = (groups: BsSubtypeGroup[]): BsDisplayRow[] =>
    groups.flatMap((g) => [
        { key: `group-${g.subtype}`, kind: "group" as const, label: g.subtype },
        ...g.accounts.map((a, i) => ({ key: `acct-${a._id ?? a.account_code}-${i}`, kind: "account" as const, account: a })),
        { key: `subtotal-${g.subtype}`, kind: "subtotal" as const, label: `Total ${g.subtype}`, total: g.total },
    ]);

export const BalanceSheetTable: React.FC<{ data: BalanceSheetResponse }> = ({ data }) => {
    const { openLedger } = useLedger();
    const onAccountRow = (record: BsDisplayRow) =>
        record.kind === "account" && record.account._id
            ? { onClick: () => openLedger(record.account._id!), style: { cursor: "pointer" } }
            : record.kind === "group"
                ? { style: { background: "#fafafa" } }
                : {};
    const primaryColor = usePrimaryColor();

    const assetGroups = groupBySubtype(data.assets.accounts, "Assets");
    const liabilityGroups = groupBySubtype(data.liabilities.accounts, "Liabilities");
    const equityGroups = groupBySubtype(data.equity.accounts, "Equity");

    // Subtype headings span the whole row; subtotals span Code + Account
    const bsCols = (color: string) => [
        {
            title: "Code", key: "code", width: 90,
            onCell: (r: BsDisplayRow) => ({ colSpan: r.kind === "group" ? 3 : r.kind === "subtotal" ? 2 : 1 }),
            render: (_: unknown, r: BsDisplayRow) => {
                if (r.kind === "group") return <Text strong style={{ fontSize: 12, color: "#434343" }}>{r.label}</Text>;
                if (r.kind === "subtotal") return <Text strong style={{ fontSize: 12, color: "#595959", paddingLeft: 16 }}>{r.label}</Text>;
                return r.account.account_code === "NET-INCOME"
                    ? <Tag color="purple" style={{ fontSize: 10 }}>AUTO</Tag>
                    : <Text code style={{ fontSize: 11, marginLeft: 12 }}>{r.account.account_code}</Text>;
            },
        },
        {
            title: "Account", key: "account",
            onCell: (r: BsDisplayRow) => ({ colSpan: r.kind === "account" ? 1 : 0 }),
            render: (_: unknown, r: BsDisplayRow) =>
                r.kind !== "account" ? null : r.account.is_synthetic
                    ? <Text italic style={{ color: "#722ed1" }}>{r.account.account_name}</Text>
                    : <Text>{r.account.account_name}</Text>,
        },
        {
            title: "Balance (KES)", key: "balance", align: "right" as const, width: 160,
            onCell: (r: BsDisplayRow) => ({ colSpan: r.kind === "group" ? 0 : 1 }),
            render: (_: unknown, r: BsDisplayRow) => {
                if (r.kind === "subtotal") {
                    return <Text strong style={{ color: r.total < 0 ? "#cf1322" : color, borderTop: "1px solid #d9d9d9", paddingTop: 2 }}>{fmt(r.total)}</Text>;
                }
                if (r.kind !== "account") return null;
                const v = r.account.balance;
                return <Text style={{ color: v < 0 ? "#cf1322" : color, fontWeight: 600 }}>{fmt(v)}</Text>;
            },
        },
    ];

    const sectionTable = (title: string, groups: BsSubtypeGroup[], total: number, color: string) => (
        <div style={{ marginBottom: 24 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8, padding: "6px 12px", background: `${color}12`, borderLeft: `4px solid ${color}`, borderRadius: "0 6px 6px 0" }}>
                <Text strong style={{ fontSize: 13, color }}>{title}</Text>
            </div>
            <Table<BsDisplayRow> rowKey="key" dataSource={bsDisplayRows(groups)} pagination={false} size="small" columns={bsCols(color)} onRow={onAccountRow}
                summary={() => (
                    <Table.Summary.Row style={{ background: `${color}08` }}>
                        <Table.Summary.Cell index={0} colSpan={2}>
                            <Text strong style={{ color }}>Total {title}</Text>
                        </Table.Summary.Cell>
                        <Table.Summary.Cell index={2} align="right">
                            <Text strong style={{ color, fontSize: 13 }}>KES {fmt(total)}</Text>
                        </Table.Summary.Cell>
                    </Table.Summary.Row>
                )}
            />
        </div>
    );

    const handlePrint = () => {
        const groupRows = (groups: BsSubtypeGroup[], color: string) =>
            groups
                .map(
                    (g) => `
                    <tr><td colspan="3" style="background:#fafafa;font-weight:600">${escapeHtml(g.subtype)}</td></tr>
                    ${g.accounts.map((r) => `<tr><td style="padding-left:18px">${r.account_code === "NET-INCOME" ? "AUTO" : `<code>${escapeHtml(r.account_code)}</code>`}</td><td>${r.is_synthetic ? `<em>${escapeHtml(r.account_name)}</em>` : escapeHtml(r.account_name)}</td><td class="num" style="color:${r.balance < 0 ? "#cf1322" : color}">${fmt(r.balance)}</td></tr>`).join("")}
                    <tr><td colspan="2" style="padding-left:18px;font-weight:600;color:#595959">Total ${escapeHtml(g.subtype)}</td><td class="num" style="font-weight:600;border-top:1px solid #d9d9d9;color:${g.total < 0 ? "#cf1322" : color}">${fmt(g.total)}</td></tr>`
                )
                .join("");
        const section = (title: string, groups: BsSubtypeGroup[], total: number, color: string) => `
            <h2>${escapeHtml(title)}</h2>
            <table>
                <thead><tr><th>Code</th><th>Account</th><th class="num">Balance (KES)</th></tr></thead>
                <tbody>${groupRows(groups, color)}</tbody>
                <tfoot><tr class="total-row"><td colspan="2">Total ${escapeHtml(title)}</td><td class="num" style="color:${color}">KES ${fmt(total)}</td></tr></tfoot>
            </table>`;
        const html = `
            <div class="header-block">
                <div><div class="company">Balance Sheet</div><div class="subtitle">As of ${dayjs(data.as_of).format("DD MMM YYYY")}</div></div>
                <div class="meta">Generated: ${dayjs().format("DD MMM YYYY HH:mm")}</div>
            </div>
            <div class="summary-box">
                <div class="summary-item"><span class="summary-label">Total Assets</span><span class="summary-value" style="color:#1d39c4">KES ${fmt(data.totals.total_assets)}</span></div>
                <div class="summary-item"><span class="summary-label">Total Liabilities + Equity</span><span class="summary-value" style="color:#722ed1">KES ${fmt(data.totals.total_liabilities_and_equity)}</span></div>
                <div class="summary-item"><span class="summary-label">Status</span><span class="summary-value ${data.is_balanced ? "balanced" : "unbalanced"}">${data.is_balanced ? "" : "✗ Diff: KES " + fmt(data.totals.difference)}</span></div>
                ${data.current_net_income !== undefined ? `<div class="summary-item"><span class="summary-label">Net Income</span><span class="summary-value" style="color:#722ed1">KES ${fmt(data.current_net_income)}</span></div>` : ""}
            </div>
            ${section("Assets", assetGroups, data.assets.total_assets, "#1d39c4")}
            ${section("Liabilities", liabilityGroups, data.liabilities.total_liabilities, "#cf1322")}
            <h2>Equity</h2>
            <table>
                <thead><tr><th>Code</th><th>Account</th><th class="num">Balance (KES)</th></tr></thead>
                <tbody>${groupRows(equityGroups, "#722ed1")}</tbody>
                <tfoot><tr class="total-row"><td colspan="2">Total Equity</td><td class="num" style="color:#722ed1">KES ${fmt(data.equity.total_equity)}</td></tr></tfoot>
            </table>
            <table><tbody>
                <tr class="total-row" style="border-top:2px solid #722ed1"><td colspan="2"><strong>Total Liabilities + Equity</strong></td><td class="num" style="color:#722ed1"><strong>KES ${fmt(data.totals.total_liabilities_and_equity)}</strong></td></tr>
                <tr class="check-row"><td colspan="2"><strong>Total Assets</strong></td><td class="num" style="color:#1d39c4"><strong>KES ${fmt(data.totals.total_assets)}</strong></td></tr>
                <tr class="check-row"><td colspan="2"><strong>Balance Check</strong></td><td class="num ${data.is_balanced ? "balanced" : "unbalanced"}"><strong>${data.is_balanced ? "" : "✗ KES " + fmt(data.totals.difference) + " off"}</strong></td></tr>
            </tbody></table>`;
        printSection(html, "Balance Sheet");
    };

    const BS_COLS = ["Section", "Code", "Account", "Balance (KES)"];
    const handleExcel = () => {
        type XlsRow = Record<(typeof BS_COLS)[number], string | number>;
        const rows: XlsRow[] = [];
        // Section headers, subtype headings and every total row are bold
        const boldRows: number[] = [];
        const push = (row: XlsRow, bold = false) => {
            if (bold) boldRows.push(rows.length);
            rows.push(row);
        };
        const section = (title: string, groups: BsSubtypeGroup[]) => {
            push({ Section: title, Code: "Code", Account: "Account", "Balance (KES)": "Balance (KES)" }, true);
            for (const g of groups) {
                push({ Section: "", Code: "", Account: g.subtype, "Balance (KES)": "" }, true);
                g.accounts.forEach((a) => push({ Section: "", Code: a.account_code, Account: `   ${a.account_name}`, "Balance (KES)": a.balance }));
                push({ Section: "", Code: "", Account: `Total ${g.subtype}`, "Balance (KES)": g.total }, true);
            }
        };

        section("Assets", assetGroups);
        push({ Section: "", Code: "", Account: "Total Assets", "Balance (KES)": data.assets.total_assets }, true);
        push(BLANK_ROW(BS_COLS) as XlsRow);
        section("Liabilities", liabilityGroups);
        push({ Section: "", Code: "", Account: "Total Liabilities", "Balance (KES)": data.liabilities.total_liabilities }, true);
        push(BLANK_ROW(BS_COLS) as XlsRow);
        section("Equity", equityGroups);
        push({ Section: "", Code: "", Account: "Total Equity", "Balance (KES)": data.equity.total_equity }, true);
        push({ Section: "", Code: "", Account: "Total Liabilities + Equity", "Balance (KES)": data.totals.total_liabilities_and_equity }, true);
        push(BLANK_ROW(BS_COLS) as XlsRow);
        push({ Section: "", Code: "", Account: "Total Assets:", "Balance (KES)": `KES ${fmt(data.totals.total_assets)}` }, true);

        exportToExcel("balance_sheet", rows, {
            title: "Balance Sheet",
            period: `As of ${dayjs(data.as_of).format("DD MMM YYYY")}`,
            boldRows: boldRows
        });
    };
    const handlePdf = () => {
        // Convert hex color to RGB for PDF
        const hexToRgb = (hex: string) => {
            const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
            return result ? [
                parseInt(result[1], 16),
                parseInt(result[2], 16),
                parseInt(result[3], 16)
            ] : [0, 0, 0];
        };
        
        const primaryRgb = hexToRgb(primaryColor);

        // Subtype heading, its accounts (indented), then the subtype subtotal
        const pdfGroupRows = (groups: BsSubtypeGroup[]) =>
            groups.flatMap((g) => [
                [{ content: g.subtype, colSpan: 3, styles: { fontStyle: "bold", fillColor: [245, 245, 245] } }],
                ...g.accounts.map((a) => [
                    { content: a.account_code === "NET-INCOME" ? "AUTO" : a.account_code, styles: { cellPadding: { left: 10, top: 2, bottom: 2, right: 2 } } },
                    a.account_name,
                    { content: fmt(a.balance), styles: { halign: "right" } },
                ]),
                [
                    { content: `Total ${g.subtype}`, colSpan: 2, styles: { fontStyle: "bold", textColor: [89, 89, 89] } },
                    { content: fmt(g.total), styles: { fontStyle: "bold", halign: "right" } },
                ],
            ]);

        exportToPdf("balance_sheet", "Balance Sheet",
            `As of: ${dayjs(data.as_of).format("DD MMM YYYY")}${data.is_balanced ? "" : "  |  UNBALANCED — Diff: KES " + fmt(data.totals.difference)}`,
            ["Code", "Account", "Balance (KES)"],
            [
                // Assets section header
                [{ content: "Assets", colSpan: 3, styles: { fontStyle: "bold", fillColor: [...primaryRgb.map(c => Math.round(c * 0.9)), 255], textColor: [255, 255, 255] } }],
                // Assets column headers
                [{ content: "Code", styles: { fontStyle: "bold", fillColor: primaryRgb, textColor: 255 } }, 
                 { content: "Account", styles: { fontStyle: "bold", fillColor: primaryRgb, textColor: 255 } }, 
                 { content: "Balance (KES)", styles: { fontStyle: "bold", fillColor: primaryRgb, textColor: 255, halign: "right" } }],
                // Assets data
                ...pdfGroupRows(assetGroups),
                // Assets total
                [{ content: "Total Assets", colSpan: 2, styles: { fontStyle: "bold" } }, { content: fmt(data.assets.total_assets), styles: { fontStyle: "bold", textColor: primaryRgb, halign: "right" } }],
                // Empty row separator
                ["", "", ""],
                // Liabilities section header
                [{ content: "Liabilities", colSpan: 3, styles: { fontStyle: "bold", fillColor: [...primaryRgb.map(c => Math.round(c * 0.9)), 255], textColor: [255, 255, 255] } }],
                // Liabilities column headers
                [{ content: "Code", styles: { fontStyle: "bold", fillColor: primaryRgb, textColor: 255 } }, 
                 { content: "Account", styles: { fontStyle: "bold", fillColor: primaryRgb, textColor: 255 } }, 
                 { content: "Balance (KES)", styles: { fontStyle: "bold", fillColor: primaryRgb, textColor: 255, halign: "right" } }],
                // Liabilities data
                ...pdfGroupRows(liabilityGroups),
                // Liabilities total
                [{ content: "Total Liabilities", colSpan: 2, styles: { fontStyle: "bold" } }, { content: fmt(data.liabilities.total_liabilities), styles: { fontStyle: "bold", textColor: primaryRgb, halign: "right" } }],
                // Empty row separator
                ["", "", ""],
                // Equity section header
                [{ content: "Equity", colSpan: 3, styles: { fontStyle: "bold", fillColor: [...primaryRgb.map(c => Math.round(c * 0.9)), 255], textColor: [255, 255, 255] } }],
                // Equity column headers
                [{ content: "Code", styles: { fontStyle: "bold", fillColor: primaryRgb, textColor: 255 } }, 
                 { content: "Account", styles: { fontStyle: "bold", fillColor: primaryRgb, textColor: 255 } }, 
                 { content: "Balance (KES)", styles: { fontStyle: "bold", fillColor: primaryRgb, textColor: 255, halign: "right" } }],
                // Equity data
                ...pdfGroupRows(equityGroups),
                // Equity totals
                [{ content: "Total Equity", colSpan: 2, styles: { fontStyle: "bold" } }, { content: fmt(data.equity.total_equity), styles: { fontStyle: "bold", textColor: primaryRgb, halign: "right" } }],
                [{ content: "Total Liabilities + Equity", colSpan: 2, styles: { fontStyle: "bold" } }, { content: fmt(data.totals.total_liabilities_and_equity), styles: { fontStyle: "bold", textColor: primaryRgb, halign: "right" } }],
                // Empty row separator
                ["", "", ""],
                // Final summary
                [{ content: "Total Assets:", colSpan: 2, styles: { fontStyle: "bold" } }, { content: `KES ${fmt(data.totals.total_assets)}`, styles: { fontStyle: "bold", textColor: primaryRgb, halign: "right" } }],
            ]
        );
    };

    return (
        <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                <Space size={6} wrap>
                    <Tag color="blue" style={{ fontSize: 12, padding: "2px 10px" }}>Assets: KES {fmt(data.totals.total_assets)}</Tag>
                    <Tag color="default" style={{ fontSize: 12, padding: "2px 10px" }}>Liab+Equity: KES {fmt(data.totals.total_liabilities_and_equity)}</Tag>
                    <Tag color={data.is_balanced ? "success" : "error"} style={{ fontSize: 12, padding: "2px 10px" }}>
                        {data.is_balanced ? "" : `✗ Diff: KES ${fmt(data.totals.difference)}`}
                    </Tag>
                    {data.current_net_income !== undefined && (
                        <Tag color="purple" style={{ fontSize: 12, padding: "2px 10px" }}>Net Income: KES {fmt(data.current_net_income)}</Tag>
                    )}
                </Space>
                <ExportDropdown onExcel={handleExcel} onPdf={handlePdf} onPrint={handlePrint} />
            </div>
            {!data.is_balanced && (
                <Alert type="warning" showIcon style={{ marginBottom: 16 }}
                    message="Balance Sheet is unbalanced"
                    description={`Difference of KES ${fmt(data.totals.difference)}. Check for uncategorised accounts or missing journal entries.`}
                />
            )}
            {sectionTable("Assets", assetGroups, data.assets.total_assets, "#1d39c4")}
            {sectionTable("Liabilities", liabilityGroups, data.liabilities.total_liabilities, "#cf1322")}
            <div style={{ marginBottom: 24 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8, padding: "6px 12px", background: "#722ed112", borderLeft: "4px solid #722ed1", borderRadius: "0 6px 6px 0" }}>
                    <Text strong style={{ fontSize: 13, color: "#722ed1" }}>Equity</Text>
                </div>
                <Table<BsDisplayRow> rowKey="key" dataSource={bsDisplayRows(equityGroups)} pagination={false} size="small" columns={bsCols("#722ed1")} onRow={onAccountRow}
                    summary={() => (
                        <Table.Summary fixed>
                            <Table.Summary.Row style={{ background: "#722ed108" }}>
                                <Table.Summary.Cell index={0} colSpan={2}>
                                    <Text strong style={{ color: "#722ed1" }}>Total Equity</Text>
                                </Table.Summary.Cell>
                                <Table.Summary.Cell index={2} align="right">
                                    <Text strong style={{ color: "#722ed1", fontSize: 13 }}>KES {fmt(data.equity.total_equity)}</Text>
                                </Table.Summary.Cell>
                            </Table.Summary.Row>
                            <Table.Summary.Row style={{ background: "#f0f0f0", borderTop: "2px solid #722ed1" }}>
                                <Table.Summary.Cell index={0} colSpan={2}>
                                    <Text strong style={{ color: "#722ed1", fontSize: 14 }}>Total Liabilities + Equity</Text>
                                </Table.Summary.Cell>
                                <Table.Summary.Cell index={2} align="right">
                                    <Text strong style={{ color: "#722ed1", fontSize: 14 }}>KES {fmt(data.totals.total_liabilities_and_equity)}</Text>
                                </Table.Summary.Cell>
                            </Table.Summary.Row>
                        </Table.Summary>
                    )}
                />
            </div>
            <div style={{ background: data.is_balanced ? "#f6ffed" : "#fff2f0", border: `1px solid ${data.is_balanced ? "#b7eb8f" : "#ffa39e"}`, borderRadius: 8, padding: "12px 16px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <Text strong>Total Assets: <Text strong style={{ color: "#1d39c4", fontSize: 14 }}>KES {fmt(data.totals.total_assets)}</Text></Text>
                <Tag color={data.is_balanced ? "success" : "error"} style={{ fontSize: 12 }}>{data.is_balanced ? "" : `✗ KES ${fmt(data.totals.difference)} off`}</Tag>
            </div>
        </>
    );
};

// ── 4. General Ledger ─────────────────────────────────────────────────────────
export const GeneralLedgerTable: React.FC<{ data: GeneralLedgerResponse; period?: { from: string; to: string } }> = ({ data, period }) => {
    const [exporting, setExporting] = useState(false);
    const grandTotalDebit = data.accounts.reduce((s, acc) => s + (acc.total_debit || 0), 0);
    const grandTotalCredit = data.accounts.reduce((s, acc) => s + (acc.total_credit || 0), 0);
    const grandDiff = parseFloat((grandTotalDebit - grandTotalCredit).toFixed(2));
    const isGlBalanced = Math.abs(grandDiff) < 0.01;
    const lineColumns = [
        { title: "Date", dataIndex: "entry_date", width: 100, render: (d: string) => dayjs(d).format("DD MMM YYYY") },
        { title: "Entry No.", dataIndex: "entry_no", width: 120, render: (v: string) => <Text code style={{ fontSize: 11 }}>{v}</Text> },
        { title: "Description", dataIndex: "description", ellipsis: true },
        { title: "Reference", dataIndex: "reference", width: 110, render: (v: string) => <Text type="secondary" style={{ fontSize: 12 }}>{v || "—"}</Text> },
        { title: "Source", dataIndex: "source", width: 120, render: (s: string) => <Tag color={SOURCE_COLORS[s] || "default"} style={{ fontSize: 10 }}>{s?.replace(/_/g, " ").toUpperCase()}</Tag> },
        { title: "Debit", dataIndex: "debit", width: 110, align: "right" as const, render: (v: number) => v > 0 ? <Text style={{ color: "#cf1322", fontSize: 12 }}>{fmt(v)}</Text> : "—" },
        { title: "Credit", dataIndex: "credit", width: 110, align: "right" as const, render: (v: number) => v > 0 ? <Text style={{ color: "#389e0d", fontSize: 12 }}>{fmt(v)}</Text> : "—" },
        { title: "Balance", dataIndex: "balance", width: 120, align: "right" as const, render: (v: number) => <Text strong style={{ color: v >= 0 ? "#1d39c4" : "#cf1322", fontSize: 12 }}>{fmt(Math.abs(v))}</Text> },
    ];
    const GL_COLS = ["Account", "Date", "Entry No.", "Description", "Source", "Debit (KES)", "Credit (KES)", "Balance (KES)"];
    const handleExcel = async () => {
        setExporting(true);
        try {
            const rows: Record<string, any>[] = [];
            for (const acc of data.accounts) {
                rows.push({ "Account": `${acc.account_code} — ${acc.account_name}`, "Date": "", "Entry No.": "", "Description": `Opening: KES ${fmt(acc.opening_balance)}`, "Source": "", "Debit (KES)": "", "Credit (KES)": "", "Balance (KES)": acc.opening_balance });
                for (const l of acc.lines) rows.push({ "Account": "", "Date": dayjs(l.entry_date).format("DD MMM YYYY"), "Entry No.": l.entry_no, "Description": l.description || "", "Source": l.source || "", "Debit (KES)": l.debit || 0, "Credit (KES)": l.credit || 0, "Balance (KES)": l.balance });
                rows.push({ "Account": "Account Totals", "Date": "", "Entry No.": "", "Description": `Closing: KES ${fmt(acc.closing_balance)}`, "Source": "", "Debit (KES)": acc.total_debit, "Credit (KES)": acc.total_credit, "Balance (KES)": acc.closing_balance });
                rows.push(BLANK_ROW(GL_COLS));
            }
            // Calculate indices for bold rows (opening and closing balances for each account)
            const boldRows = [];
            let currentIndex = 0;
            for (const acc of data.accounts) {
                boldRows.push(currentIndex); // Opening balance
                currentIndex += acc.lines.length + 1; // Skip all lines
                boldRows.push(currentIndex); // Closing balance
                currentIndex += 2; // Skip blank row
            }
            
            await exportToExcel("general_ledger", rows, {
                title: "General Ledger",
                period: period ? `${dayjs(period.from).format("DD MMM YYYY")} - ${dayjs(period.to).format("DD MMM YYYY")}` : "All time",
                boldRows: boldRows
            });
        } finally { setExporting(false); }
    };
    const handlePdf = async () => {
        setExporting(true);
        try {
            const body: any[] = [];
            for (const acc of data.accounts) {
                body.push([{ content: `${acc.account_code} — ${acc.account_name}  |  Opening: KES ${fmt(acc.opening_balance)}  |  Closing: KES ${fmt(acc.closing_balance)}`, colSpan: 8, styles: { fontStyle: "bold", fillColor: [240, 245, 255] } }]);
                for (const l of acc.lines) body.push([dayjs(l.entry_date).format("DD MMM YY"), l.entry_no, l.description || "", l.reference || "", (l.source || "").replace(/_/g, " ").toUpperCase(), l.debit > 0 ? fmt(l.debit) : "—", l.credit > 0 ? fmt(l.credit) : "—", fmt(l.balance)]);
                body.push([{ content: "Totals", styles: { fontStyle: "bold" } }, "", "", "", "", { content: fmt(acc.total_debit), styles: { fontStyle: "bold", textColor: [207, 19, 34] } }, { content: fmt(acc.total_credit), styles: { fontStyle: "bold", textColor: [56, 158, 13] } }, { content: fmt(acc.closing_balance), styles: { fontStyle: "bold", textColor: [29, 57, 196] } }]);
            }
            await exportToPdf("general_ledger", "General Ledger", period ? `Period: ${dayjs(period.from).format("DD MMM YYYY")} to ${dayjs(period.to).format("DD MMM YYYY")}` : "", ["Date", "Entry No.", "Description", "Ref", "Source", "Debit", "Credit", "Balance"], body);
        } finally { setExporting(false); }
    };
    return (
        <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <Space size={6} wrap>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                        Total DR: <Text strong style={{ color: "#cf1322" }}>KES {fmt(grandTotalDebit)}</Text>
                        {" · "}Total CR: <Text strong style={{ color: "#389e0d" }}>KES {fmt(grandTotalCredit)}</Text>
                        {" · "}Diff: <Text strong>KES {fmt(grandDiff)}</Text>
                    </Text>
                    <Tag color={isGlBalanced ? "success" : "error"} style={{ fontSize: 12, padding: "2px 10px" }}>
                        {isGlBalanced ? "✓ Balanced" : "✗ Unbalanced"}
                    </Tag>
                </Space>
                <ExportDropdown onExcel={handleExcel} onPdf={handlePdf} disabled={exporting || !data.accounts.length} />
            </div>
            {data.accounts.map((acc: GeneralLedgerAccount) => (
                <div key={acc.account_code} style={{ marginBottom: 28 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                        <Space size={4} wrap>
                            <Text code style={{ fontSize: 12 }}>{acc.account_code}</Text>
                            <Text strong style={{ fontSize: 13 }}>{acc.account_name}</Text>
                            <Tag color={TYPE_COLORS[acc.account_type]}>{acc.account_type}</Tag>
                        </Space>
                        <Space size={6}>
                            <Tag>Opening: KES {fmt(acc.opening_balance)}</Tag>
                            <Tag color="blue">Closing: KES {fmt(acc.closing_balance)}</Tag>
                            <Tag color="red">DR: {fmt(acc.total_debit)}</Tag>
                            <Tag color="green">CR: {fmt(acc.total_credit)}</Tag>
                        </Space>
                    </div>
                    <Table rowKey={(r, i) => `${r.entry_no}-${i}`} dataSource={acc.lines} columns={lineColumns} pagination={false} size="small" scroll={{ x: 800 }} />
                    <Divider style={{ margin: "8px 0" }} />
                </div>
            ))}
        </>
    );
};

// ── 5. VAT Report ─────────────────────────────────────────────────────────────
export const VATReportTable: React.FC<{ data: VATReportResponse }> = ({ data }) => {
    const { summary, by_source, transactions } = data;
    const sourceRows = Object.entries(by_source).map(([src, vals]) => ({ source: src, collected: vals.collected, paid: vals.paid, net: vals.collected - vals.paid }));
    const VAT_COLS = ["Date", "Entry No.", "Description", "Source", "VAT Collected", "VAT Paid"];
    const handleExcel = () => {
        const rows = [...transactions.map((t) => ({ "Date": dayjs(t.entry_date).format("DD MMM YYYY"), "Entry No.": t.entry_no, "Description": t.description || "", "Source": t.source || "", "VAT Collected": t.vat_collected, "VAT Paid": t.vat_paid })), BLANK_ROW(VAT_COLS), { "Date": "TOTALS", "Entry No.": "", "Description": "", "Source": "", "VAT Collected": summary.vat_collected, "VAT Paid": summary.vat_paid }, { "Date": "NET VAT PAYABLE", "Entry No.": "", "Description": "", "Source": "", "VAT Collected": summary.net_vat_payable, "VAT Paid": "" }];
        
        exportToExcel("vat_report", rows, {
            title: "VAT Report",
            period: `Period: ${dayjs(transactions[0]?.entry_date || new Date()).format("DD MMM YYYY")} - ${dayjs(transactions[transactions.length - 1]?.entry_date || new Date()).format("DD MMM YYYY")}`,
            boldRows: [transactions.length + 1, transactions.length + 2] // TOTALS and NET VAT PAYABLE rows
        });
    };
    const handlePdf = () => exportToPdf("vat_report", "VAT Report", `Collected: KES ${fmt(summary.vat_collected)}  |  Paid: KES ${fmt(summary.vat_paid)}  |  Net Payable: KES ${fmt(summary.net_vat_payable)}`, ["Date", "Entry No.", "Description", "Source", "VAT Collected", "VAT Paid"], [...transactions.map((t) => [dayjs(t.entry_date).format("DD MMM YYYY"), t.entry_no, t.description || "", t.source || "", fmt(t.vat_collected), fmt(t.vat_paid)]), [{ content: "TOTALS", styles: { fontStyle: "bold" } }, "", "", "", { content: fmt(summary.vat_collected), styles: { fontStyle: "bold", textColor: [56, 158, 13] } }, { content: fmt(summary.vat_paid), styles: { fontStyle: "bold", textColor: [250, 140, 22] } }]]);
    return (
        <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <Space size={6} wrap>
                    <Tag color="green" style={{ fontSize: 12, padding: "2px 10px" }}>Collected: KES {fmt(summary.vat_collected)}</Tag>
                    <Tag color="orange" style={{ fontSize: 12, padding: "2px 10px" }}>Paid: KES {fmt(summary.vat_paid)}</Tag>
                    <Tag color={summary.net_vat_payable >= 0 ? "red" : "green"} style={{ fontSize: 12, padding: "2px 10px" }}>Net Payable: KES {fmt(Math.abs(summary.net_vat_payable))}{summary.net_vat_payable < 0 ? " (Refund)" : ""}</Tag>
                    <Text type="secondary" style={{ fontSize: 12 }}>VAT Account: <Text code>{summary.vat_account_code}</Text></Text>
                </Space>
                <ExportDropdown onExcel={handleExcel} onPdf={handlePdf} />
            </div>
            <Text strong style={{ fontSize: 13, display: "block", marginBottom: 6 }}>By Source</Text>
            <Table rowKey="source" dataSource={sourceRows} pagination={false} size="small" style={{ marginBottom: 20 }} columns={[{ title: "Source", dataIndex: "source", render: (s: string) => <Tag color={SOURCE_COLORS[s] || "default"}>{s.replace(/_/g, " ").toUpperCase()}</Tag> }, { title: "Collected", dataIndex: "collected", align: "right" as const, render: (v: number) => <Text style={{ color: "#389e0d" }}>{fmt(v)}</Text> }, { title: "Paid", dataIndex: "paid", align: "right" as const, render: (v: number) => <Text style={{ color: "#fa8c16" }}>{fmt(v)}</Text> }, { title: "Net", dataIndex: "net", align: "right" as const, render: (v: number) => <Text strong style={{ color: v >= 0 ? "#cf1322" : "#389e0d" }}>{fmt(Math.abs(v))}</Text> }]} />
            <Text strong style={{ fontSize: 13, display: "block", marginBottom: 6 }}>Transactions</Text>
            <Table rowKey="entry_no" dataSource={transactions} pagination={{ pageSize: 20, showSizeChanger: true }} size="small" scroll={{ x: 700 }} columns={[{ title: "Date", dataIndex: "entry_date", width: 110, render: (d: string) => dayjs(d).format("DD MMM YYYY") }, { title: "Entry No.", dataIndex: "entry_no", width: 120, render: (v: string) => <Text code style={{ fontSize: 11 }}>{v}</Text> }, { title: "Description", dataIndex: "description", ellipsis: true }, { title: "Source", dataIndex: "source", width: 120, render: (s: string) => <Tag color={SOURCE_COLORS[s] || "default"} style={{ fontSize: 10 }}>{s.replace(/_/g, " ").toUpperCase()}</Tag> }, { title: "VAT Collected", dataIndex: "vat_collected", align: "right" as const, width: 120, render: (v: number) => v > 0 ? <Text style={{ color: "#389e0d" }}>{fmt(v)}</Text> : "—" }, { title: "VAT Paid", dataIndex: "vat_paid", align: "right" as const, width: 110, render: (v: number) => v > 0 ? <Text style={{ color: "#fa8c16" }}>{fmt(v)}</Text> : "—" }]} />
        </>
    );
};

// ── 6. Cash Flow ──────────────────────────────────────────────────────────────
export const CashFlowTable: React.FC<{ data: CashFlowResponse }> = ({ data }) => {
    const { openLedger } = useLedger();
    const onAccountRow = (record: any) =>
        record?._id ? { onClick: () => openLedger(record._id), style: { cursor: "pointer" } } : {};
    const CF_COLS = ["Code", "Account", "Opening (KES)", "Inflows (KES)", "Outflows (KES)", "Net Cash Flow (KES)", "Closing (KES)"];
    const handleExcel = () => {
        const rows = [...data.accounts.map((a) => ({ "Code": a.account_code, "Account": a.account_name, "Opening (KES)": a.opening_balance, "Inflows (KES)": a.inflows, "Outflows (KES)": a.outflows, "Net Cash Flow (KES)": a.net_cash_flow, "Closing (KES)": a.closing_balance })), BLANK_ROW(CF_COLS), { "Code": "TOTALS", "Account": "", "Opening (KES)": "", "Inflows (KES)": data.totals.total_inflows, "Outflows (KES)": data.totals.total_outflows, "Net Cash Flow (KES)": data.totals.net_cash_flow, "Closing (KES)": "" }];
        
        exportToExcel("cash_flow", rows, {
            title: "Cash Flow Summary",
            period: `Period: ${dayjs().format("DD MMM YYYY")}`,
            boldRows: [data.accounts.length + 1] // TOTALS row
        });
    };
    const handlePdf = () => exportToPdf("cash_flow", "Cash Flow Summary", `Inflows: KES ${fmt(data.totals.total_inflows)}  |  Outflows: KES ${fmt(data.totals.total_outflows)}  |  Net: KES ${fmt(data.totals.net_cash_flow)}`, ["Code", "Account", "Opening", "Inflows", "Outflows", "Net", "Closing"], [...data.accounts.map((a) => [a.account_code, a.account_name, fmt(a.opening_balance), fmt(a.inflows), fmt(a.outflows), fmt(a.net_cash_flow), fmt(a.closing_balance)]), [{ content: "TOTALS", styles: { fontStyle: "bold" } }, "", "", { content: fmt(data.totals.total_inflows), styles: { fontStyle: "bold", textColor: [56, 158, 13] } }, { content: fmt(data.totals.total_outflows), styles: { fontStyle: "bold", textColor: [207, 19, 34] } }, { content: fmt(data.totals.net_cash_flow), styles: { fontStyle: "bold" } }, ""]]);
    return (
        <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <Space size={6}>
                    <Tag color="green" style={{ fontSize: 12, padding: "2px 10px" }}>Inflows: KES {fmt(data.totals.total_inflows)}</Tag>
                    <Tag color="red" style={{ fontSize: 12, padding: "2px 10px" }}>Outflows: KES {fmt(data.totals.total_outflows)}</Tag>
                    <Tag color={data.totals.net_cash_flow >= 0 ? "success" : "error"} style={{ fontSize: 12, padding: "2px 10px" }}>Net: KES {fmt(Math.abs(data.totals.net_cash_flow))} {data.totals.net_cash_flow < 0 ? "(Outflow)" : "(Inflow)"}</Tag>
                </Space>
                <ExportDropdown onExcel={handleExcel} onPdf={handlePdf} />
            </div>
            <Table rowKey="account_code" dataSource={data.accounts} pagination={false} size="small" scroll={{ x: 800 }} onRow={onAccountRow} columns={[{ title: "Code", dataIndex: "account_code", width: 90, render: (v: string) => <Text code style={{ fontSize: 11 }}>{v}</Text> }, { title: "Account", dataIndex: "account_name" }, { title: "Opening", dataIndex: "opening_balance", width: 120, align: "right" as const, render: (v: number) => fmt(v) }, { title: "Inflows", dataIndex: "inflows", width: 120, align: "right" as const, render: (v: number) => <Text style={{ color: "#389e0d" }}>{fmt(v)}</Text> }, { title: "Outflows", dataIndex: "outflows", width: 120, align: "right" as const, render: (v: number) => <Text style={{ color: "#cf1322" }}>{fmt(v)}</Text> }, { title: "Net Cash Flow", dataIndex: "net_cash_flow", width: 130, align: "right" as const, render: (v: number) => <Text strong style={{ color: v >= 0 ? "#389e0d" : "#cf1322" }}>{fmt(Math.abs(v))}</Text> }, { title: "Closing", dataIndex: "closing_balance", width: 120, align: "right" as const, render: (v: number) => <Text strong style={{ color: "#1d39c4" }}>{fmt(v)}</Text> }]} />
        </>
    );
};

// ── 7. Account Balances ───────────────────────────────────────────────────────
export const AccountBalancesTable: React.FC<{ data: AccountBalancesResponse }> = ({ data }) => {
    const { openLedger } = useLedger();
    const onAccountRow = (record: any) =>
        record?._id ? { onClick: () => openLedger(record._id), style: { cursor: "pointer" } } : {};
    const handleExcel = () => exportToExcel("account_balances", data.accounts.map((a) => ({ Code: a.account_code, Account: a.account_name, Type: a.account_type, Normal: a.normal_balance, "Opening (KES)": a.opening_balance, "Total DR (KES)": a.total_debit, "Total CR (KES)": a.total_credit, "Balance (KES)": a.balance })), {
        title: "Account Balances",
        period: `As of ${dayjs().format("DD MMM YYYY")}`
    });
    const handlePdf = () => exportToPdf("account_balances", "Account Balances", `As of: ${dayjs().format("DD MMM YYYY")}`, ["Code", "Account", "Type", "Opening", "DR", "CR", "Balance"], data.accounts.map((a) => [a.account_code, a.account_name, a.account_type, fmt(a.opening_balance), fmt(a.total_debit), fmt(a.total_credit), fmt(a.balance)]));
    return (
        <>
            <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
                <ExportDropdown onExcel={handleExcel} onPdf={handlePdf} />
            </div>
            <Table rowKey="account_code" dataSource={data.accounts} pagination={{ pageSize: 30, showSizeChanger: true }} size="small" scroll={{ x: 800 }} onRow={onAccountRow} columns={[{ title: "Code", dataIndex: "account_code", width: 90, render: (v: string) => <Text code style={{ fontSize: 11 }}>{v}</Text> }, { title: "Account", dataIndex: "account_name" }, { title: "Type", dataIndex: "account_type", width: 100, render: (v: string) => <Tag color={TYPE_COLORS[v]}>{v}</Tag> }, { title: "Normal", dataIndex: "normal_balance", width: 80, render: (v: string) => <Tag color={v === "DEBIT" ? "blue" : "green"} style={{ fontSize: 10 }}>{v}</Tag> }, { title: "Opening", dataIndex: "opening_balance", width: 110, align: "right" as const, render: (v: number) => fmt(v) }, { title: "Total DR", dataIndex: "total_debit", width: 110, align: "right" as const, render: (v: number) => <Text style={{ color: "#cf1322" }}>{fmt(v)}</Text> }, { title: "Total CR", dataIndex: "total_credit", width: 110, align: "right" as const, render: (v: number) => <Text style={{ color: "#389e0d" }}>{fmt(v)}</Text> }, { title: "Balance", dataIndex: "balance", width: 120, align: "right" as const, render: (v: number) => <Text strong style={{ color: "#1d39c4" }}>{fmt(v)}</Text> }]} />
        </>
    );
};

// ── 8. Customer Statement ─────────────────────────────────────────────────────
export const CustomerStatementTable: React.FC<{ data: CustomerStatementResponse }> = ({ data }) => {
    const { customer, summary, transactions } = data;
    const TXN_COLORS: Record<string, string> = { Invoice: "blue", Payment: "green", "Credit Note": "cyan", Expense: "red" };
    const CS_COLS = ["Date", "Type", "Reference", "Description", "Debit (KES)", "Credit (KES)", "Balance (KES)"];

    // Group transactions by type for visual separation
    const invoiceTransactions = transactions.filter(t => t.type === "Invoice" || t.type === "Credit Note");
    const expenseTransactions = transactions.filter(t => t.type === "Expense");
    const paymentTransactions = transactions.filter(t => t.type === "Payment");

    const handleExcel = () => {
        const excelRows: any[] = [];
        
        // Invoices Section
        if (invoiceTransactions.length > 0) {
            excelRows.push({ "Date": "INVOICES & CREDIT NOTES", "Type": "", "Reference": "", "Description": "", "Debit (KES)": "", "Credit (KES)": "", "Balance (KES)": "" });
            invoiceTransactions.forEach(t => {
                excelRows.push({
                    "Date": dayjs(t.date).format("DD MMM YYYY"),
                    "Type": t.type,
                    "Reference": t.reference,
                    "Description": t.description,
                    "Debit (KES)": t.debit,
                    "Credit (KES)": t.credit,
                    "Balance (KES)": t.balance
                });
            });
            excelRows.push(BLANK_ROW(CS_COLS));
        }

        // Expenses Section
        if (expenseTransactions.length > 0) {
            excelRows.push({ "Date": "EXPENSES", "Type": "", "Reference": "", "Description": "", "Debit (KES)": "", "Credit (KES)": "", "Balance (KES)": "" });
            expenseTransactions.forEach(t => {
                excelRows.push({
                    "Date": dayjs(t.date).format("DD MMM YYYY"),
                    "Type": t.type,
                    "Reference": t.reference,
                    "Description": t.description,
                    "Debit (KES)": t.debit,
                    "Credit (KES)": t.credit,
                    "Balance (KES)": t.balance
                });
            });
            excelRows.push(BLANK_ROW(CS_COLS));
        }

        // Payments Section
        if (paymentTransactions.length > 0) {
            excelRows.push({ "Date": "PAYMENTS", "Type": "", "Reference": "", "Description": "", "Debit (KES)": "", "Credit (KES)": "", "Balance (KES)": "" });
            paymentTransactions.forEach(t => {
                excelRows.push({
                    "Date": dayjs(t.date).format("DD MMM YYYY"),
                    "Type": t.type,
                    "Reference": t.reference,
                    "Description": t.description,
                    "Debit (KES)": t.debit,
                    "Credit (KES)": t.credit,
                    "Balance (KES)": t.balance
                });
            });
            excelRows.push(BLANK_ROW(CS_COLS));
        }

        // Summary
        excelRows.push({ "Date": "SUMMARY", "Type": "", "Reference": "", "Description": "Total Invoiced", "Debit (KES)": summary.total_invoiced, "Credit (KES)": "", "Balance (KES)": "" });
        excelRows.push({ "Date": "", "Type": "", "Reference": "", "Description": "Total Paid", "Debit (KES)": "", "Credit (KES)": summary.total_paid, "Balance (KES)": "" });
        excelRows.push({ "Date": "", "Type": "", "Reference": "", "Description": "Total Expenses", "Debit (KES)": summary.total_expenses || 0, "Credit (KES)": "", "Balance (KES)": "" });
        excelRows.push({ "Date": "", "Type": "", "Reference": "", "Description": summary.balance_label, "Debit (KES)": "", "Credit (KES)": "", "Balance (KES)": summary.closing_balance });

        exportToExcel("customer_statement", excelRows);
    };

    const handlePdf = () => {
        const pdfBody: any[][] = [];
        
        // Invoices Section
        if (invoiceTransactions.length > 0) {
            pdfBody.push([{ content: "INVOICES & CREDIT NOTES", colSpan: 7, styles: { fontStyle: "bold", fillColor: [230, 247, 255] } }]);
            invoiceTransactions.forEach(t => {
                pdfBody.push([
                    dayjs(t.date).format("DD MMM YYYY"),
                    t.type,
                    t.reference,
                    t.description,
                    fmt(t.debit),
                    fmt(t.credit),
                    fmt(t.balance)
                ]);
            });
            pdfBody.push(BLANK_ROW(CS_COLS));
        }

        // Expenses Section
        if (expenseTransactions.length > 0) {
            pdfBody.push([{ content: "EXPENSES", colSpan: 7, styles: { fontStyle: "bold", fillColor: [255, 241, 240] } }]);
            expenseTransactions.forEach(t => {
                pdfBody.push([
                    dayjs(t.date).format("DD MMM YYYY"),
                    t.type,
                    t.reference,
                    t.description,
                    fmt(t.debit),
                    fmt(t.credit),
                    fmt(t.balance)
                ]);
            });
            pdfBody.push(BLANK_ROW(CS_COLS));
        }

        // Payments Section
        if (paymentTransactions.length > 0) {
            pdfBody.push([{ content: "PAYMENTS", colSpan: 7, styles: { fontStyle: "bold", fillColor: [246, 255, 237] } }]);
            paymentTransactions.forEach(t => {
                pdfBody.push([
                    dayjs(t.date).format("DD MMM YYYY"),
                    t.type,
                    t.reference,
                    t.description,
                    fmt(t.debit),
                    fmt(t.credit),
                    fmt(t.balance)
                ]);
            });
            pdfBody.push(BLANK_ROW(CS_COLS));
        }

        // Summary
        pdfBody.push([{ content: "SUMMARY", colSpan: 4, styles: { fontStyle: "bold" } }, { content: fmt(summary.total_invoiced), styles: { fontStyle: "bold", textColor: [207, 19, 34] } }, "", { content: "", styles: { fontStyle: "bold" } }]);
        pdfBody.push(["", "", { content: "Total Paid", styles: { fontStyle: "bold" } }, "", { content: fmt(summary.total_paid), styles: { fontStyle: "bold", textColor: [56, 158, 13] } }, "", ""]);
        pdfBody.push(["", "", { content: "Total Expenses", styles: { fontStyle: "bold" } }, { content: fmt(summary.total_expenses || 0), styles: { fontStyle: "bold", textColor: [207, 19, 34] } }, "", "", ""]);
        pdfBody.push(["", "", { content: summary.balance_label, styles: { fontStyle: "bold" } }, "", "", "", { content: fmt(Math.abs(summary.closing_balance)), styles: { fontStyle: "bold", textColor: summary.closing_balance > 0 ? [207, 19, 34] : [56, 158, 13] } }]);

        exportToPdf("customer_statement", `Customer Statement — ${customer.customer_name}`, `Invoiced: KES ${fmt(summary.total_invoiced)}  |  Paid: KES ${fmt(summary.total_paid)}  |  Expenses: KES ${fmt(summary.total_expenses || 0)}  |  ${summary.balance_label}: KES ${fmt(Math.abs(summary.closing_balance))}`, ["Date", "Type", "Reference", "Description", "Debit", "Credit", "Balance"], pdfBody);
    };

    const columns = [
        { title: "Date", dataIndex: "date", width: 110, render: (d: string) => dayjs(d).format("DD MMM YYYY") },
        { title: "Type", dataIndex: "type", width: 110, render: (v: string) => <Tag color={TXN_COLORS[v] || "default"} style={{ fontSize: 10 }}>{v}</Tag> },
        { title: "Reference", dataIndex: "reference", width: 120 },
        { title: "Description", dataIndex: "description", ellipsis: true },
        { title: "Debit", dataIndex: "debit", width: 110, align: "right" as const, render: (v: number) => v > 0 ? <Text style={{ color: "#cf1322" }}>{fmt(v)}</Text> : "—" },
        { title: "Credit", dataIndex: "credit", width: 110, align: "right" as const, render: (v: number) => v > 0 ? <Text style={{ color: "#389e0d" }}>{fmt(v)}</Text> : "—" },
        { title: "Balance", dataIndex: "balance", width: 120, align: "right" as const, render: (v: number) => <Text strong style={{ color: v > 0 ? "#cf1322" : "#389e0d" }}>{fmt(Math.abs(v))}</Text> }
    ];

    return (
        <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <Space size={6} wrap>
                    <Text strong style={{ fontSize: 14 }}>{customer.customer_name}</Text>
                    {customer.email && <Text type="secondary">{customer.email}</Text>}
                    <Tag color="blue">Invoiced: KES {fmt(summary.total_invoiced)}</Tag>
                    <Tag color="green">Paid: KES {fmt(summary.total_paid)}</Tag>
                    {(summary.total_expenses || 0) > 0 && <Tag color="red">Expenses: KES {fmt(summary.total_expenses || 0)}</Tag>}
                    <Tag color={summary.closing_balance > 0 ? "red" : "green"}>{summary.balance_label}: KES {fmt(Math.abs(summary.closing_balance))}</Tag>
                </Space>
                <ExportDropdown onExcel={handleExcel} onPdf={handlePdf} />
            </div>

            {/* Invoices Section */}
            {invoiceTransactions.length > 0 && (
                <>
                    <div style={{ background: "#e6f7ff", padding: "8px 12px", borderRadius: 6, marginBottom: 8, marginTop: 8 }}>
                        <Text strong style={{ color: "#1890ff", fontSize: 13 }}>Invoices & Credit Notes</Text>
                    </div>
                    <Table
                        rowKey={(r, i) => `invoice-${r.document_id}-${i}`}
                        dataSource={invoiceTransactions}
                        pagination={false}
                        size="small"
                        scroll={{ x: 700 }}
                        columns={columns}
                        style={{ marginBottom: 16 }}
                    />
                </>
            )}

            {/* Expenses Section */}
            {expenseTransactions.length > 0 && (
                <>
                    <div style={{ background: "#fff1f0", padding: "8px 12px", borderRadius: 6, marginBottom: 8, marginTop: 8 }}>
                        <Text strong style={{ color: "#cf1322", fontSize: 13 }}>Expenses</Text>
                    </div>
                    <Table
                        rowKey={(r, i) => `expense-${r.document_id}-${i}`}
                        dataSource={expenseTransactions}
                        pagination={false}
                        size="small"
                        scroll={{ x: 700 }}
                        columns={columns}
                        style={{ marginBottom: 16 }}
                    />
                </>
            )}

            {/* Payments Section */}
            {paymentTransactions.length > 0 && (
                <>
                    <div style={{ background: "#f6ffed", padding: "8px 12px", borderRadius: 6, marginBottom: 8, marginTop: 8 }}>
                        <Text strong style={{ color: "#52c41a", fontSize: 13 }}>Payments</Text>
                    </div>
                    <Table
                        rowKey={(r, i) => `payment-${r.document_id}-${i}`}
                        dataSource={paymentTransactions}
                        pagination={false}
                        size="small"
                        scroll={{ x: 700 }}
                        columns={columns}
                    />
                </>
            )}

            {transactions.length === 0 && (
                <div style={{ textAlign: "center", padding: 24, color: "#999" }}>No transactions found</div>
            )}
        </>
    );
};

// ── 9. Supplier Statement ─────────────────────────────────────────────────────
export const SupplierStatementTable: React.FC<{ data: SupplierStatementResponse }> = ({ data }) => {
    const { supplier, summary, transactions } = data;
    const TXN_COLORS: Record<string, string> = { Bill: "orange", Payment: "green", "Debit Note": "red" };
    const SS_COLS = ["Date", "Type", "Reference", "Description", "Debit (KES)", "Credit (KES)", "Balance (KES)"];
    const handleExcel = () => exportToExcel("supplier_statement", [...transactions.map((t) => ({ "Date": dayjs(t.date).format("DD MMM YYYY"), "Type": t.type, "Reference": t.reference, "Description": t.description, "Debit (KES)": t.debit, "Credit (KES)": t.credit, "Balance (KES)": t.balance })), BLANK_ROW(SS_COLS), { "Date": "SUMMARY", "Type": "", "Reference": "", "Description": "Total Billed", "Debit (KES)": "", "Credit (KES)": summary.total_billed, "Balance (KES)": "" }, { "Date": "", "Type": "", "Reference": "", "Description": "Total Paid", "Debit (KES)": summary.total_paid, "Credit (KES)": "", "Balance (KES)": "" }, { "Date": "", "Type": "", "Reference": "", "Description": summary.balance_label, "Debit (KES)": "", "Credit (KES)": "", "Balance (KES)": summary.closing_balance }]);
    const handlePdf = () => exportToPdf("supplier_statement", `Supplier Statement — ${supplier.name}`, `Billed: KES ${fmt(summary.total_billed)}  |  Paid: KES ${fmt(summary.total_paid)}  |  ${summary.balance_label}: KES ${fmt(Math.abs(summary.closing_balance))}`, ["Date", "Type", "Reference", "Description", "Debit", "Credit", "Balance"], transactions.map((t) => [dayjs(t.date).format("DD MMM YYYY"), t.type, t.reference, t.description, fmt(t.debit), fmt(t.credit), fmt(t.balance)]));
    return (
        <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <Space size={6} wrap>
                    <Text strong style={{ fontSize: 14 }}>{supplier.name}</Text>
                    {supplier.email && <Text type="secondary">{supplier.email}</Text>}
                    <Tag color="orange">Billed: KES {fmt(summary.total_billed)}</Tag>
                    <Tag color="green">Paid: KES {fmt(summary.total_paid)}</Tag>
                    <Tag color={summary.closing_balance > 0 ? "orange" : "green"}>{summary.balance_label}: KES {fmt(Math.abs(summary.closing_balance))}</Tag>
                </Space>
                <ExportDropdown onExcel={handleExcel} onPdf={handlePdf} />
            </div>
            <Table rowKey={(r, i) => `${r.document_id}-${i}`} dataSource={transactions} pagination={{ pageSize: 20, showSizeChanger: true }} size="small" scroll={{ x: 700 }} columns={[{ title: "Date", dataIndex: "date", width: 110, render: (d: string) => dayjs(d).format("DD MMM YYYY") }, { title: "Type", dataIndex: "type", width: 110, render: (v: string) => <Tag color={TXN_COLORS[v] || "default"} style={{ fontSize: 10 }}>{v}</Tag> }, { title: "Reference", dataIndex: "reference", width: 120 }, { title: "Description", dataIndex: "description", ellipsis: true }, { title: "Debit", dataIndex: "debit", width: 110, align: "right" as const, render: (v: number) => v > 0 ? <Text style={{ color: "#cf1322" }}>{fmt(v)}</Text> : "—" }, { title: "Credit", dataIndex: "credit", width: 110, align: "right" as const, render: (v: number) => v > 0 ? <Text style={{ color: "#389e0d" }}>{fmt(v)}</Text> : "—" }, { title: "Balance", dataIndex: "balance", width: 120, align: "right" as const, render: (v: number) => <Text strong style={{ color: v > 0 ? "#fa8c16" : "#389e0d" }}>{fmt(Math.abs(v))}</Text> }]} />
        </>
    );
};

// ══════════════════════════════════════════════════════════════════════════════
// ── Shared by AR / AP aging ───────────────────────────────────────────────────
// ══════════════════════════════════════════════════════════════════════════════

// Bucket colour: green when current, warming to deep red for the oldest bucket
const AGE_COLORS = ["#16a34a", "#ca8a04", "#ea580c", "#dc2626", "#b91c1c", "#7f1d1d"];
const agingBucketColor = (i: number, bucketCount: number) =>
    AGE_COLORS[Math.min(AGE_COLORS.length - 1, Math.round((i / Math.max(1, bucketCount - 1)) * (AGE_COLORS.length - 1)))];
const agingDaysColor = (d: number) => (d > 90 ? "red" : d > 30 ? "orange" : d > 0 ? "gold" : "green");

// Name with code / contact / phone underneath — the party cell in aging summaries
const AgingPartyCell: React.FC<{ name: string; sub: (string | undefined | null)[] }> = ({ name, sub }) => {
    const bits = sub.filter(Boolean);
    return (
        <div style={{ lineHeight: 1.3 }}>
            <Text strong style={{ fontSize: 13.5, color: "#0f172a" }}>{name}</Text>
            {bits.length > 0 && <div><Text type="secondary" style={{ fontSize: 11.5 }}>{bits.join(" · ")}</Text></div>}
        </div>
    );
};

// Headline cards + the age-bucket split bar above an aging table
const AgingOverview: React.FC<{
    labels: string[];
    totals: Record<string, number>;
    partyLabel: string;
    partyCount: number;
    docLabel: string;
    docCount: number;
    oldestDays: number;
    overdueLabel?: string;
}> = ({ labels, totals, partyLabel, partyCount, docLabel, docCount, oldestDays, overdueLabel = "Overdue" }) => {
    const current = totals[labels[0]] || 0;
    const overdue = Math.max(0, (totals.total || 0) - current);
    const cards = [
        { label: "Total Outstanding", value: `KES ${fmt(totals.total || 0)}`, color: "#0f172a" },
        { label: overdueLabel, value: `KES ${fmt(overdue)}`, color: overdue > 0 ? "#b91c1c" : "#16a34a" },
        { label: "Not Yet Due", value: `KES ${fmt(current)}`, color: "#16a34a" },
        { label: partyLabel, value: String(partyCount), color: "#0f172a" },
        { label: docLabel, value: String(docCount), color: "#0f172a" },
        { label: "Oldest Overdue", value: oldestDays > 0 ? `${oldestDays} days` : "—", color: oldestDays > 90 ? "#b91c1c" : "#0f172a" },
    ];
    return (
        <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12, marginBottom: 14 }}>
                {cards.map((k) => (
                    <div key={k.label} style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 10, padding: "10px 14px" }}>
                        <Text type="secondary" style={{ fontSize: 11.5, textTransform: "uppercase", letterSpacing: 0.4 }}>{k.label}</Text>
                        <div style={{ fontSize: 18, fontWeight: 600, color: k.color, marginTop: 2 }}>{k.value}</div>
                    </div>
                ))}
            </div>
            {(totals.total || 0) > 0 && (
                <div style={{ marginBottom: 14 }}>
                    <div style={{ display: "flex", height: 10, borderRadius: 6, overflow: "hidden", background: "#f1f5f9" }}>
                        {labels.map((lbl, i) => (totals[lbl] || 0) > 0 && (
                            <Tooltip key={lbl} title={`${lbl}: KES ${fmt(totals[lbl])} (${((totals[lbl] / totals.total) * 100).toFixed(1)}%)`}>
                                <div style={{ width: `${(totals[lbl] / totals.total) * 100}%`, background: agingBucketColor(i, labels.length) }} />
                            </Tooltip>
                        ))}
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 16px", marginTop: 6 }}>
                        {labels.map((lbl, i) => (
                            <span key={lbl} style={{ fontSize: 12, color: "#475569", display: "inline-flex", alignItems: "center", gap: 6 }}>
                                <span style={{ width: 9, height: 9, borderRadius: 2, background: agingBucketColor(i, labels.length), display: "inline-block" }} />
                                {lbl}: <b style={{ color: (totals[lbl] || 0) > 0 ? agingBucketColor(i, labels.length) : "#94a3b8" }}>{fmt(totals[lbl] || 0)}</b>
                            </span>
                        ))}
                    </div>
                </div>
            )}
        </>
    );
};

// Invoice / bill rows behind a party (expanded summary rows and the per-party view)
const agingDocColumns = (noTitle: string, extra: any[] = []) => [
    { title: noTitle, dataIndex: "invoice_no", width: 150, render: (v: string) => <Text strong style={{ color: "#1d4ed8" }}>{v}</Text> },
    ...extra,
    { title: "Issue Date", dataIndex: "issue_date", width: 110, render: (d: string) => dayjs(d).format("DD/MM/YYYY") },
    { title: "Due Date", dataIndex: "due_date", width: 110, render: (d: string) => d ? dayjs(d).format("DD/MM/YYYY") : <Text type="secondary">No due date</Text> },
    { title: "Amount", dataIndex: "grand_total", width: 130, align: "right" as const, render: (v: number) => fmt(v) },
    { title: "Paid", dataIndex: "amount_paid", width: 120, align: "right" as const, render: (v: number) => v > 0 ? <Text style={{ color: "#16a34a" }}>{fmt(v)}</Text> : <Text type="secondary">—</Text> },
    { title: "Balance Due", dataIndex: "amount_due", width: 130, align: "right" as const, render: (v: number) => <Text strong style={{ color: "#b91c1c" }}>{fmt(v)}</Text> },
    { title: "Overdue", dataIndex: "days_overdue", width: 110, align: "right" as const, render: (v: number) => <Tag color={agingDaysColor(v)} style={{ margin: 0 }}>{v > 0 ? `${v} days` : "Not due"}</Tag> },
    { title: "Bucket", dataIndex: "bucket", width: 140, render: (v: string) => <Text type="secondary" style={{ fontSize: 12 }}>{v}</Text> },
    { title: "Status", dataIndex: "status", width: 120, render: (v: string) => <Tag color={v === "Overdue" ? "error" : v === "Partially_Paid" ? "processing" : "default"} style={{ fontSize: 11, margin: 0 }}>{(v || "").replace(/_/g, " ")}</Tag> },
];

// ══════════════════════════════════════════════════════════════════════════════
// ── 10. AR AGING — Summary + Detailed views (matching reference screenshots) ──
// ══════════════════════════════════════════════════════════════════════════════
export const ARAgingTable: React.FC<{ data: ARAgingResponse }> = ({ data }) => {
    const [view, setView] = useState<"summary" | "detailed" | "per-client">("summary");

    // ── derive bucket columns dynamically ────────────────────────────────────
    const allBucketLabels = data.buckets || ["Current (not yet due)", "1–30 days", "31–60 days", "61–90 days", "91–120 days", "121+ days"];

    // Stable key per customer — customer_id is null when grouped by counterparty name
    const custKey = (c: ARAgingCustomer, i: number) => c.customer_id || `name-${i}-${c.customer_name}`;

    // Build summary rows — one row per customer with bucket columns
    const summaryRows = data.customers.map((c, i) => {
        const row: any = { key: custKey(c, i), customer: c, customer_id: c.customer_id, customer_name: c.customer_name, total: c.total };
        allBucketLabels.forEach((lbl) => { row[lbl] = c.buckets?.[lbl] || 0; });
        return row;
    });
    const summaryTotals: Record<string, number> = { total: summaryRows.reduce((s, r) => s + r.total, 0) };
    allBucketLabels.forEach((lbl) => { summaryTotals[lbl] = summaryRows.reduce((s, r) => s + (r[lbl] || 0), 0); });

    // Headline figures for the strip above the table
    const invoiceCount = data.customers.reduce((s, c) => s + (c.invoice_count ?? c.invoices.length), 0);
    const oldestDays = data.customers.reduce(
        (m, c) => Math.max(m, c.oldest_days_overdue ?? c.invoices.reduce((x, inv) => Math.max(x, inv.days_overdue), 0)),
        0
    );
    const bucketColor = (i: number) => agingBucketColor(i, allBucketLabels.length);
    const daysColor = agingDaysColor;

    // ── Summary columns ───────────────────────────────────────────────────────
    const summaryColumns = [
        {
            title: "Customer", dataIndex: "customer_name", key: "name", fixed: "left" as const, width: 260,
            render: (_: string, r: any) => {
                const c: ARAgingCustomer = r.customer;
                return <AgingPartyCell name={c.customer_name} sub={[c.code, c.contact_person !== c.customer_name ? c.contact_person : "", c.phone || c.email]} />;
            },
        },
        {
            title: "Invoices", key: "count", width: 90, align: "center" as const,
            render: (_: any, r: any) => <Tag style={{ margin: 0 }}>{r.customer.invoice_count ?? r.customer.invoices.length}</Tag>,
        },
        ...allBucketLabels.map((lbl, i) => ({
            title: lbl, dataIndex: lbl, key: lbl, align: "right" as const, width: 130,
            render: (v: number) => v > 0
                ? <Text style={{ color: bucketColor(i), fontWeight: 500 }}>{fmt(v)}</Text>
                : <Text type="secondary">—</Text>,
        })),
        {
            title: "Total (KES)", dataIndex: "total", key: "total", align: "right" as const, width: 150,
            render: (v: number) => <Text strong style={{ color: "#0f172a" }}>{fmt(v)}</Text>,
        },
    ];

    // Invoices behind a customer row (expanded in the summary, and the Per Client view)
    const invoiceColumns = agingDocColumns("Invoice No.");

    // ── Detailed view — flat table grouped by customer (like image 3) ─────────
    type DetailRow = { key: string; isGroup?: boolean; isBucket?: boolean; customer_name?: string; customer_total?: number; bucket_label?: string; bucket_total?: number; invoice_no?: string; issue_date?: string; due_date?: string; amount?: number; amount_due?: number; days_overdue?: number; status?: string };
    const detailRows: DetailRow[] = [];
    data.customers.forEach((c, ci) => {
        const ck = custKey(c, ci);
        detailRows.push({ key: `grp-${ck}`, isGroup: true, customer_name: c.customer_name, customer_total: c.total });
        // group by bucket
        const byBucket: Record<string, typeof c.invoices> = {};
        for (const inv of c.invoices) { if (!byBucket[inv.bucket]) byBucket[inv.bucket] = []; byBucket[inv.bucket].push(inv); }
        for (const [bkt, invs] of Object.entries(byBucket)) {
            detailRows.push({ key: `bkt-${ck}-${bkt}`, isBucket: true, bucket_label: bkt, bucket_total: invs.reduce((s, i) => s + i.amount_due, 0) });
            for (const inv of invs) detailRows.push({ key: `inv-${ck}-${inv.invoice_no}`, customer_name: c.customer_name, invoice_no: inv.invoice_no, issue_date: inv.issue_date, due_date: inv.due_date, amount: inv.grand_total, amount_due: inv.amount_due, days_overdue: inv.days_overdue, status: inv.status });
        }
    });

    const detailColumns = [
        {
            title: "Date", dataIndex: "issue_date", key: "date", width: 110,
            render: (_: any, r: DetailRow) => {
                if (r.isGroup) return <Text strong style={{ fontSize: 13 }}>{r.customer_name}</Text>;
                if (r.isBucket) return <Text type="secondary" style={{ fontSize: 11, paddingLeft: 12 }}>{">"} {r.bucket_label}</Text>;
                return <Text style={{ paddingLeft: 24 }}>{dayjs(r.issue_date).format("DD/MM/YYYY")}</Text>;
            },
        },
        { title: "Transaction #", dataIndex: "invoice_no", key: "inv", width: 140, render: (_: any, r: DetailRow) => r.invoice_no ? <Text style={{ color: "#1890ff", paddingLeft: 24 }}>{r.invoice_no}</Text> : null },
        { title: "Type", key: "type", width: 90, render: (_: any, r: DetailRow) => r.invoice_no ? <Text>Invoice</Text> : null },
        { title: "Status", dataIndex: "status", key: "status", width: 100, render: (_: any, r: DetailRow) => r.status ? <Tag color={r.status === "Overdue" ? "error" : "default"} style={{ fontSize: 10 }}>{r.status}</Tag> : null },
        { title: "Customer Name", key: "cname", width: 180, render: (_: any, r: DetailRow) => r.invoice_no ? <Text type="secondary" style={{ fontSize: 12 }}>{r.customer_name}</Text> : null },
        { title: "Age", dataIndex: "days_overdue", key: "age", width: 90, align: "right" as const, render: (_: any, r: DetailRow) => r.invoice_no ? <Text>{r.days_overdue}  Days</Text> : (r.isBucket ? null : r.isGroup ? <Text strong style={{ color: "#cf1322" }}>KES{fmt(r.customer_total || 0)}</Text> : null) },
        { title: "Amount (KES)", dataIndex: "amount", key: "amount", align: "right" as const, render: (_: any, r: DetailRow) => r.invoice_no ? <Text style={{ color: "#1890ff" }}>KES{fmt(r.amount || 0)}</Text> : r.isBucket ? <Text type="secondary">KES{fmt(r.bucket_total || 0)}</Text> : null },
        { title: "Balance Due", dataIndex: "amount_due", key: "due", align: "right" as const, render: (_: any, r: DetailRow) => r.invoice_no ? <Text strong style={{ color: "#cf1322" }}>KES{fmt(r.amount_due || 0)}</Text> : r.isBucket ? <Text strong>KES{fmt(r.bucket_total || 0)}</Text> : null },
    ];

    const handlePrint = (mode: "summary" | "detailed") => {
        if (mode === "summary") {
            const bucketHeads = allBucketLabels.map((l) => `<th class="num">${escapeHtml(l)}</th>`).join("");
            const rows = summaryRows.map((r) => `<tr><td>${escapeHtml(r.customer_name)}</td>${allBucketLabels.map((l) => `<td class="num" style="color:${r[l] > 0 ? "#1890ff" : "#aaa"}">${r[l] > 0 ? "KES" + fmt(r[l]) : "KES0.00"}</td>`).join("")}<td class="num" style="color:#1890ff;font-weight:700">KES${fmt(r.total)}</td></tr>`).join("");
            const totRow = `<tr class="total-row"><td>TOTALS</td>${allBucketLabels.map((l) => `<td class="num">KES${fmt(summaryTotals[l])}</td>`).join("")}<td class="num">KES${fmt(summaryTotals.total)}</td></tr>`;
            const html = `<div class="header-block"><div><div class="company">AR Aging Summary By Invoice Date</div><div class="subtitle">As of ${dayjs(data.as_of).format("DD/MM/YYYY")}</div></div><div class="meta">Generated: ${dayjs().format("DD MMM YYYY HH:mm")}</div></div>
            <div class="summary-box"><div class="summary-item"><span class="summary-label">Total AR Outstanding</span><span class="summary-value" style="color:#cf1322">KES ${fmt(data.summary?.grand_total || 0)}</span></div><div class="summary-item"><span class="summary-label">Customers</span><span class="summary-value">${escapeHtml(data.total_customers_with_outstanding)}</span></div></div>
            <table><thead><tr><th>Customer Name</th>${bucketHeads}<th class="num">Total</th></tr></thead><tbody>${rows}</tbody><tfoot>${totRow}</tfoot></table>`;
            printSection(html, "AR Aging Summary");
        } else {
            const rows = data.customers.map((c) => {
                const invRows = c.invoices.map((inv) => `<tr><td style="padding-left:32px">${dayjs(inv.issue_date).format("DD/MM/YYYY")}</td><td style="padding-left:32px;color:#1890ff">${escapeHtml(inv.invoice_no)}</td><td>Invoice</td><td><span style="color:${inv.status === "Overdue" ? "#cf1322" : "#666"}">${escapeHtml(inv.status)}</span></td><td class="num">${escapeHtml(inv.days_overdue)} Days</td><td class="num" style="color:#1890ff">KES${fmt(inv.grand_total)}</td><td class="num dr">KES${fmt(inv.amount_due)}</td></tr>`).join("");
                return `<tr class="section-header"><td colspan="7">${escapeHtml(c.customer_name)} — KES${fmt(c.total)}</td></tr>${invRows}`;
            }).join("");
            const html = `<div class="header-block"><div><div class="company">AR Aging Details By Invoice Due Date</div><div class="subtitle">As of ${dayjs(data.as_of).format("DD/MM/YYYY")}</div></div><div class="meta">Generated: ${dayjs().format("DD MMM YYYY HH:mm")}</div></div>
            <table><thead><tr><th>Date</th><th>Transaction #</th><th>Type</th><th>Status</th><th class="num">Age</th><th class="num">Amount</th><th class="num">Balance Due</th></tr></thead><tbody>${rows}</tbody></table>`;
            printSection(html, "AR Aging Details");
        }
    };

    const handleExcel = () => exportToExcel("ar_aging_summary", summaryRows.map((r) => {
        const c: ARAgingCustomer = r.customer;
        const row: any = { "Customer": r.customer_name, "Code": c.code || "", "Phone": c.phone || "", "Email": c.email || "", "Invoices": c.invoice_count ?? c.invoices.length };
        allBucketLabels.forEach((l) => { row[l] = r[l]; });
        row["Total"] = r.total;
        return row;
    }));
    const handlePdf = () => exportToPdf("ar_aging", "AR Aging Report", `As of: ${dayjs(data.as_of).format("DD MMM YYYY")}  |  Total: KES ${fmt(data.summary?.grand_total || 0)}`, ["Customer", ...allBucketLabels, "Total"], summaryRows.map((r) => [r.customer_name, ...allBucketLabels.map((l) => fmt(r[l])), fmt(r.total)]));

    return (
        <>
            {/* ── Headline figures + age-bucket split ── */}
            <AgingOverview
                labels={allBucketLabels}
                totals={summaryTotals}
                partyLabel="Customers"
                partyCount={data.total_customers_with_outstanding}
                docLabel="Open Invoices"
                docCount={invoiceCount}
                oldestDays={oldestDays}
            />

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
                <Text type="secondary" style={{ fontSize: 12.5 }}>
                    As of {dayjs(data.as_of).format("DD MMM YYYY")} · amounts in KES · aged by due date
                </Text>
                <Space wrap>
                    <Segmented
                        size="small"
                        value={view}
                        onChange={(v) => setView(v as any)}
                        options={[
                            { label: "Summary", value: "summary", icon: <AppstoreOutlined /> },
                            { label: "Detailed", value: "detailed", icon: <UnorderedListOutlined /> },
                            { label: "Per Client", value: "per-client", icon: <UserOutlined /> },
                        ]}
                    />
                    <ExportDropdown
                        onExcel={handleExcel}
                        onPdf={handlePdf}
                        onPrint={() => handlePrint(view === "detailed" || view === "per-client" ? "detailed" : "summary")}
                    />
                </Space>
            </div>

            {/* ── SUMMARY VIEW — expand a customer to see its invoices ── */}
            {view === "summary" && (
                <Table
                    rowKey="key"
                    dataSource={summaryRows}
                    columns={summaryColumns}
                    size="middle"
                    pagination={false}
                    scroll={{ x: "max-content" }}
                    locale={{ emptyText: "No outstanding customer invoices as of this date" }}
                    expandable={{
                        expandRowByClick: true,
                        expandedRowRender: (r: any) => (
                            <Table
                                rowKey={(inv: any) => `${r.key}-${inv.invoice_no}`}
                                dataSource={r.customer.invoices}
                                columns={invoiceColumns}
                                size="small"
                                pagination={false}
                                style={{ margin: "4px 0" }}
                            />
                        ),
                    }}
                    summary={() => summaryRows.length > 0 ? (
                        <Table.Summary fixed>
                            <Table.Summary.Row style={{ background: "#f8fafc" }}>
                                {/* index 0 is the expand-icon column */}
                                <Table.Summary.Cell index={0} />
                                <Table.Summary.Cell index={1}><Text strong>Totals</Text></Table.Summary.Cell>
                                <Table.Summary.Cell index={2} align="center"><Text strong>{invoiceCount}</Text></Table.Summary.Cell>
                                {allBucketLabels.map((lbl, i) => (
                                    <Table.Summary.Cell key={lbl} index={i + 3} align="right">
                                        <Text strong style={{ color: summaryTotals[lbl] > 0 ? bucketColor(i) : "#94a3b8" }}>{summaryTotals[lbl] > 0 ? fmt(summaryTotals[lbl]) : "—"}</Text>
                                    </Table.Summary.Cell>
                                ))}
                                <Table.Summary.Cell index={allBucketLabels.length + 3} align="right">
                                    <Text strong style={{ color: "#b91c1c" }}>{fmt(summaryTotals.total)}</Text>
                                </Table.Summary.Cell>
                            </Table.Summary.Row>
                        </Table.Summary>
                    ) : null}
                />
            )}

            {/* ── DETAILED VIEW (like image 3) ── */}
            {view === "detailed" && (
                <Table
                    rowKey="key"
                    dataSource={detailRows}
                    columns={detailColumns}
                    size="small"
                    pagination={false}
                    scroll={{ x: 900 }}
                    rowClassName={(r: DetailRow) => r.isGroup ? "aging-group-row" : r.isBucket ? "aging-bucket-row" : ""}
                    style={{ "--aging-group-bg": "#f5f0f5" } as any}
                />
            )}

            {/* ── PER CLIENT VIEW ── */}
            {view === "per-client" && data.customers.map((cust, ci) => {
                const details: [string, React.ReactNode][] = [
                    ["Code", cust.code],
                    ["Contact", cust.contact_person],
                    ["Phone", cust.phone],
                    ["Email", cust.email],
                    ["KRA PIN", cust.kra_pin],
                    ["Payment Terms", cust.payment_terms ? `${cust.payment_terms} days` : ""],
                    ["Credit Limit", cust.credit_limit ? `KES ${fmt(cust.credit_limit)}` : ""],
                ].filter(([, v]) => !!v) as [string, React.ReactNode][];
                const oldest = cust.oldest_days_overdue ?? cust.invoices.reduce((m, i) => Math.max(m, i.days_overdue), 0);
                return (
                    <div key={custKey(cust, ci)} style={{ marginBottom: 20, border: "1px solid #e2e8f0", borderRadius: 10, overflow: "hidden", background: "#fff" }}>
                        <div style={{ padding: "12px 16px", display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap", borderBottom: "1px solid #e2e8f0", background: "#f8fafc" }}>
                            <div style={{ minWidth: 0 }}>
                                <Text strong style={{ fontSize: 15, color: "#0f172a" }}>{cust.customer_name}</Text>
                                {cust.company_name && cust.company_name !== cust.customer_name && (
                                    <Text type="secondary" style={{ fontSize: 12, marginLeft: 8 }}>{cust.company_name}</Text>
                                )}
                                {details.length > 0 && (
                                    <div style={{ display: "flex", flexWrap: "wrap", gap: "2px 16px", marginTop: 4 }}>
                                        {details.map(([k, v]) => (
                                            <span key={k} style={{ fontSize: 12, color: "#475569" }}>
                                                <span style={{ color: "#94a3b8" }}>{k}:</span> {v}
                                            </span>
                                        ))}
                                    </div>
                                )}
                            </div>
                            <Space size={6} wrap>
                                <Tag style={{ margin: 0 }}>{cust.invoice_count ?? cust.invoices.length} invoices</Tag>
                                {oldest > 0 && <Tag color={daysColor(oldest)} style={{ margin: 0 }}>Oldest {oldest} days</Tag>}
                                <Tag color="red" style={{ margin: 0, fontSize: 13, padding: "2px 10px" }}>Outstanding KES {fmt(cust.total)}</Tag>
                            </Space>
                        </div>
                        <Table rowKey={(inv: any) => `${custKey(cust, ci)}-${inv.invoice_no}`} dataSource={cust.invoices} pagination={false} size="small"
                            scroll={{ x: "max-content" }} columns={invoiceColumns} />
                    </div>
                );
            })}

            <style>{`
                .aging-group-row td { background: #f9f0f2 !important; font-weight: 700; }
                .aging-bucket-row td { background: #fafafa !important; color: #666; font-style: italic; }
            `}</style>
        </>
    );
};

// ══════════════════════════════════════════════════════════════════════════════
// ── 11. AP AGING — Summary + Detailed views (mirrors AR aging) ────────────────
// ══════════════════════════════════════════════════════════════════════════════
export const APAgingTable: React.FC<{ data: APAgingResponse }> = ({ data }) => {
    const [view, setView] = useState<"summary" | "detailed" | "per-supplier">("summary");
    const allBucketLabels = data.buckets || ["Current (not yet due)", "1–30 days", "31–60 days", "61–90 days", "91–120 days", "121+ days"];

    // Stable key per supplier — supplier_id is null when grouped by counterparty name
    const supKey = (s: APAgingSupplier, i: number) => s.supplier_id || `name-${i}-${s.supplier_name}`;

    const summaryRows = data.suppliers.map((s, i) => {
        const row: any = { key: supKey(s, i), supplier: s, supplier_id: s.supplier_id, supplier_name: s.supplier_name, total: s.total };
        allBucketLabels.forEach((lbl) => { row[lbl] = s.buckets?.[lbl] || 0; });
        return row;
    });
    const summaryTotals: Record<string, number> = { total: summaryRows.reduce((s, r) => s + r.total, 0) };
    allBucketLabels.forEach((lbl) => { summaryTotals[lbl] = summaryRows.reduce((s, r) => s + (r[lbl] || 0), 0); });

    const billCount = data.suppliers.reduce((s, sup) => s + (sup.bill_count ?? sup.bills.length), 0);
    const oldestDays = data.suppliers.reduce(
        (m, sup) => Math.max(m, sup.oldest_days_overdue ?? sup.bills.reduce((x, b) => Math.max(x, b.days_overdue), 0)),
        0
    );
    const bucketColor = (i: number) => agingBucketColor(i, allBucketLabels.length);

    // ── Summary columns ───────────────────────────────────────────────────────
    const summaryColumns = [
        {
            title: "Supplier", dataIndex: "supplier_name", key: "name", fixed: "left" as const, width: 260,
            render: (_: string, r: any) => {
                const s: APAgingSupplier = r.supplier;
                return <AgingPartyCell name={s.supplier_name} sub={[s.phone || s.email, s.kra_pin ? `PIN ${s.kra_pin}` : ""]} />;
            },
        },
        {
            title: "Bills", key: "count", width: 90, align: "center" as const,
            render: (_: any, r: any) => <Tag style={{ margin: 0 }}>{r.supplier.bill_count ?? r.supplier.bills.length}</Tag>,
        },
        ...allBucketLabels.map((lbl, i) => ({
            title: lbl, dataIndex: lbl, key: lbl, align: "right" as const, width: 130,
            render: (v: number) => v > 0
                ? <Text style={{ color: bucketColor(i), fontWeight: 500 }}>{fmt(v)}</Text>
                : <Text type="secondary">—</Text>,
        })),
        {
            title: "Total (KES)", dataIndex: "total", key: "total", align: "right" as const, width: 150,
            render: (v: number) => <Text strong style={{ color: "#0f172a" }}>{fmt(v)}</Text>,
        },
    ];

    // Bills behind a supplier row — the supplier's own invoice no. is shown too
    const billColumns = agingDocColumns("Bill No.", [
        { title: "Supplier Ref", dataIndex: "supplier_ref", width: 130, render: (v: string) => v || <Text type="secondary">—</Text> },
    ]);

    // ── Detailed view — flat table grouped by supplier ────────────────────────
    type DetailRow = { key: string; isGroup?: boolean; isBucket?: boolean; supplier_name?: string; supplier_total?: number; bucket_label?: string; bucket_total?: number; invoice_no?: string; supplier_ref?: string; issue_date?: string; due_date?: string; amount?: number; amount_due?: number; days_overdue?: number; status?: string };
    const detailRows: DetailRow[] = [];
    data.suppliers.forEach((s, si) => {
        const sk = supKey(s, si);
        detailRows.push({ key: `grp-${sk}`, isGroup: true, supplier_name: s.supplier_name, supplier_total: s.total });
        const byBucket: Record<string, typeof s.bills> = {};
        for (const b of s.bills) { if (!byBucket[b.bucket]) byBucket[b.bucket] = []; byBucket[b.bucket].push(b); }
        for (const [bkt, bills] of Object.entries(byBucket)) {
            detailRows.push({ key: `bkt-${sk}-${bkt}`, isBucket: true, bucket_label: bkt, bucket_total: bills.reduce((sum, b) => sum + b.amount_due, 0) });
            for (const b of bills) detailRows.push({ key: `bill-${sk}-${b.bill_id || b.invoice_no}`, supplier_name: s.supplier_name, invoice_no: b.invoice_no, supplier_ref: b.supplier_ref, issue_date: b.issue_date, due_date: b.due_date, amount: b.grand_total, amount_due: b.amount_due, days_overdue: b.days_overdue, status: b.status });
        }
    });

    const detailColumns = [
        {
            title: "Date", key: "date", width: 110,
            render: (_: any, r: DetailRow) => {
                if (r.isGroup) return <Text strong style={{ fontSize: 13 }}>{r.supplier_name}</Text>;
                if (r.isBucket) return <Text type="secondary" style={{ fontSize: 11, paddingLeft: 12 }}>{">"} {r.bucket_label}</Text>;
                return <Text style={{ paddingLeft: 24 }}>{dayjs(r.issue_date).format("DD/MM/YYYY")}</Text>;
            },
        },
        { title: "Bill #", dataIndex: "invoice_no", key: "bill", width: 140, render: (_: any, r: DetailRow) => r.invoice_no ? <Text style={{ color: "#1d4ed8", paddingLeft: 24 }}>{r.invoice_no}</Text> : null },
        { title: "Supplier Ref", key: "ref", width: 120, render: (_: any, r: DetailRow) => r.invoice_no ? (r.supplier_ref || <Text type="secondary">—</Text>) : null },
        { title: "Status", dataIndex: "status", key: "status", width: 110, render: (_: any, r: DetailRow) => r.status ? <Tag color={r.status === "Overdue" ? "error" : "default"} style={{ fontSize: 10 }}>{r.status.replace(/_/g, " ")}</Tag> : null },
        { title: "Supplier", key: "sname", width: 180, render: (_: any, r: DetailRow) => r.invoice_no ? <Text type="secondary" style={{ fontSize: 12 }}>{r.supplier_name}</Text> : null },
        { title: "Age", dataIndex: "days_overdue", key: "age", align: "right" as const, width: 90, render: (_: any, r: DetailRow) => r.invoice_no ? <Text>{r.days_overdue} Days</Text> : (r.isGroup ? <Text strong style={{ color: "#b91c1c" }}>KES{fmt(r.supplier_total || 0)}</Text> : null) },
        { title: "Amount (KES)", dataIndex: "amount", key: "amount", align: "right" as const, render: (_: any, r: DetailRow) => r.invoice_no ? <Text>{fmt(r.amount || 0)}</Text> : r.isBucket ? <Text type="secondary">{fmt(r.bucket_total || 0)}</Text> : null },
        { title: "Balance Due", dataIndex: "amount_due", key: "due", align: "right" as const, render: (_: any, r: DetailRow) => r.invoice_no ? <Text strong style={{ color: "#b91c1c" }}>{fmt(r.amount_due || 0)}</Text> : r.isBucket ? <Text strong>{fmt(r.bucket_total || 0)}</Text> : null },
    ];

    const handlePrint = (mode: "summary" | "detailed") => {
        if (mode === "summary") {
            const bh = allBucketLabels.map((l) => `<th class="num">${escapeHtml(l)}</th>`).join("");
            const rows = summaryRows.map((r) => `<tr><td>${escapeHtml(r.supplier_name)}</td>${allBucketLabels.map((l) => `<td class="num" style="color:${r[l] > 0 ? "#fa8c16" : "#aaa"}">${r[l] > 0 ? "KES" + fmt(r[l]) : "KES0.00"}</td>`).join("")}<td class="num" style="color:#fa8c16;font-weight:700">KES${fmt(r.total)}</td></tr>`).join("");
            const totRow = `<tr class="total-row"><td>TOTALS</td>${allBucketLabels.map((l) => `<td class="num">KES${fmt(summaryTotals[l])}</td>`).join("")}<td class="num">KES${fmt(summaryTotals.total)}</td></tr>`;
            const html = `<div class="header-block"><div><div class="company">AP Aging Summary</div><div class="subtitle">As of ${dayjs(data.as_of).format("DD/MM/YYYY")}</div></div><div class="meta">Generated: ${dayjs().format("DD MMM YYYY HH:mm")}</div></div>
            <table><thead><tr><th>Supplier Name</th>${bh}<th class="num">Total</th></tr></thead><tbody>${rows}</tbody><tfoot>${totRow}</tfoot></table>`;
            printSection(html, "AP Aging Summary");
        } else {
            const rows = data.suppliers.map((s) => {
                const billRows = s.bills.map((b) => `<tr><td style="padding-left:32px">${dayjs(b.issue_date).format("DD/MM/YYYY")}</td><td style="padding-left:32px;color:#fa8c16">${escapeHtml(b.invoice_no)}</td><td>${escapeHtml(b.supplier_ref || "")}</td><td><span style="color:${b.status === "Overdue" ? "#cf1322" : "#666"}">${escapeHtml(b.status)}</span></td><td class="num">${escapeHtml(b.days_overdue)} Days</td><td class="num" style="color:#fa8c16">KES${fmt(b.grand_total)}</td><td class="num" style="color:#fa8c16">KES${fmt(b.amount_due)}</td></tr>`).join("");
                return `<tr class="section-header"><td colspan="7">${escapeHtml(s.supplier_name)} — KES${fmt(s.total)}</td></tr>${billRows}`;
            }).join("");
            const html = `<div class="header-block"><div><div class="company">AP Aging Details</div><div class="subtitle">As of ${dayjs(data.as_of).format("DD/MM/YYYY")}</div></div><div class="meta">Generated: ${dayjs().format("DD MMM YYYY HH:mm")}</div></div>
            <table><thead><tr><th>Date</th><th>Bill #</th><th>Supplier Ref</th><th>Status</th><th class="num">Age</th><th class="num">Amount</th><th class="num">Balance Due</th></tr></thead><tbody>${rows}</tbody></table>`;
            printSection(html, "AP Aging Details");
        }
    };

    const handleExcel = () => exportToExcel("ap_aging_summary", summaryRows.map((r) => {
        const s: APAgingSupplier = r.supplier;
        const row: any = { "Supplier": r.supplier_name, "Phone": s.phone || "", "Email": s.email || "", "KRA PIN": s.kra_pin || "", "Bills": s.bill_count ?? s.bills.length };
        allBucketLabels.forEach((l) => { row[l] = r[l]; });
        row["Total"] = r.total;
        return row;
    }));
    const handlePdf = () => exportToPdf("ap_aging", "AP Aging Report", `As of: ${dayjs(data.as_of).format("DD MMM YYYY")}  |  Total: KES ${fmt(data.summary?.grand_total || 0)}`, ["Supplier", ...allBucketLabels, "Total"], summaryRows.map((r) => [r.supplier_name, ...allBucketLabels.map((l) => fmt(r[l])), fmt(r.total)]));

    return (
        <>
            {/* ── Headline figures + age-bucket split ── */}
            <AgingOverview
                labels={allBucketLabels}
                totals={summaryTotals}
                partyLabel="Suppliers"
                partyCount={data.total_suppliers_with_outstanding}
                docLabel="Open Bills"
                docCount={billCount}
                oldestDays={oldestDays}
            />

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
                <Text type="secondary" style={{ fontSize: 12.5 }}>
                    As of {dayjs(data.as_of).format("DD MMM YYYY")} · amounts in KES · aged by due date
                </Text>
                <Space wrap>
                    <Segmented
                        size="small"
                        value={view}
                        onChange={(v) => setView(v as any)}
                        options={[
                            { label: "Summary", value: "summary", icon: <AppstoreOutlined /> },
                            { label: "Detailed", value: "detailed", icon: <UnorderedListOutlined /> },
                            { label: "Per Supplier", value: "per-supplier", icon: <UserOutlined /> },
                        ]}
                    />
                    <ExportDropdown
                        onExcel={handleExcel}
                        onPdf={handlePdf}
                        onPrint={() => handlePrint(view === "detailed" || view === "per-supplier" ? "detailed" : "summary")}
                    />
                </Space>
            </div>

            {/* ── SUMMARY VIEW — expand a supplier to see its bills ── */}
            {view === "summary" && (
                <Table
                    rowKey="key"
                    dataSource={summaryRows}
                    columns={summaryColumns}
                    size="middle"
                    pagination={false}
                    scroll={{ x: "max-content" }}
                    locale={{ emptyText: "No outstanding supplier bills as of this date" }}
                    expandable={{
                        expandRowByClick: true,
                        expandedRowRender: (r: any) => (
                            <Table
                                rowKey={(b: any) => `${r.key}-${b.bill_id || b.invoice_no}`}
                                dataSource={r.supplier.bills}
                                columns={billColumns}
                                size="small"
                                pagination={false}
                                style={{ margin: "4px 0" }}
                            />
                        ),
                    }}
                    summary={() => summaryRows.length > 0 ? (
                        <Table.Summary fixed>
                            <Table.Summary.Row style={{ background: "#f8fafc" }}>
                                {/* index 0 is the expand-icon column */}
                                <Table.Summary.Cell index={0} />
                                <Table.Summary.Cell index={1}><Text strong>Totals</Text></Table.Summary.Cell>
                                <Table.Summary.Cell index={2} align="center"><Text strong>{billCount}</Text></Table.Summary.Cell>
                                {allBucketLabels.map((lbl, i) => (
                                    <Table.Summary.Cell key={lbl} index={i + 3} align="right">
                                        <Text strong style={{ color: summaryTotals[lbl] > 0 ? bucketColor(i) : "#94a3b8" }}>{summaryTotals[lbl] > 0 ? fmt(summaryTotals[lbl]) : "—"}</Text>
                                    </Table.Summary.Cell>
                                ))}
                                <Table.Summary.Cell index={allBucketLabels.length + 3} align="right">
                                    <Text strong style={{ color: "#b91c1c" }}>{fmt(summaryTotals.total)}</Text>
                                </Table.Summary.Cell>
                            </Table.Summary.Row>
                        </Table.Summary>
                    ) : null}
                />
            )}

            {/* ── DETAILED VIEW ── */}
            {view === "detailed" && (
                <Table rowKey="key" dataSource={detailRows} columns={detailColumns} size="small" pagination={false} scroll={{ x: 1000 }}
                    rowClassName={(r: DetailRow) => r.isGroup ? "aging-group-row-ap" : r.isBucket ? "aging-bucket-row" : ""}
                />
            )}

            {/* ── PER SUPPLIER VIEW ── */}
            {view === "per-supplier" && data.suppliers.map((sup, si) => {
                const details: [string, React.ReactNode][] = [
                    ["Phone", sup.phone],
                    ["Email", sup.email],
                    ["KRA PIN", sup.kra_pin],
                    ["Payment Terms", sup.payment_terms ? `${sup.payment_terms} days` : ""],
                    ["Credit Limit", sup.credit_limit ? `KES ${fmt(sup.credit_limit)}` : ""],
                ].filter(([, v]) => !!v) as [string, React.ReactNode][];
                const oldest = sup.oldest_days_overdue ?? sup.bills.reduce((m, b) => Math.max(m, b.days_overdue), 0);
                return (
                    <div key={supKey(sup, si)} style={{ marginBottom: 20, border: "1px solid #e2e8f0", borderRadius: 10, overflow: "hidden", background: "#fff" }}>
                        <div style={{ padding: "12px 16px", display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap", borderBottom: "1px solid #e2e8f0", background: "#f8fafc" }}>
                            <div style={{ minWidth: 0 }}>
                                <Text strong style={{ fontSize: 15, color: "#0f172a" }}>{sup.supplier_name}</Text>
                                {details.length > 0 && (
                                    <div style={{ display: "flex", flexWrap: "wrap", gap: "2px 16px", marginTop: 4 }}>
                                        {details.map(([k, v]) => (
                                            <span key={k} style={{ fontSize: 12, color: "#475569" }}>
                                                <span style={{ color: "#94a3b8" }}>{k}:</span> {v}
                                            </span>
                                        ))}
                                    </div>
                                )}
                            </div>
                            <Space size={6} wrap>
                                <Tag style={{ margin: 0 }}>{sup.bill_count ?? sup.bills.length} bills</Tag>
                                {oldest > 0 && <Tag color={agingDaysColor(oldest)} style={{ margin: 0 }}>Oldest {oldest} days</Tag>}
                                <Tag color="red" style={{ margin: 0, fontSize: 13, padding: "2px 10px" }}>Owed KES {fmt(sup.total)}</Tag>
                            </Space>
                        </div>
                        <Table rowKey={(b: any) => `${supKey(sup, si)}-${b.bill_id || b.invoice_no}`} dataSource={sup.bills} pagination={false} size="small"
                            scroll={{ x: "max-content" }} columns={billColumns} />
                    </div>
                );
            })}

            <style>{`
                .aging-group-row-ap td { background: #fff7e6 !important; font-weight: 700; }
                .aging-bucket-row td { background: #fafafa !important; color: #888; font-style: italic; }
            `}</style>
        </>
    );
};