import { useCallback, useEffect, useState } from "react";
import dayjs from "dayjs";
import { useQuery } from "@tanstack/react-query";
import { fetchAllInventory } from "@services/inventory";
import { useAppDispatch, useAppSelector } from "src/store";
import { useRetailQueue } from "@context/RetailQueueContext";
import { getAllTables } from "@services/tables";
import { addItemToCart, createCart, getCart, updateCart } from "../../features/Cart/CartActions";
import { escapeHtml } from "@utils/escapeHtml";
import { makePermissionChecker } from "@utils/accessControl";
import type { CartDetailsInterface } from "src/interfaces/CartDetailsTypes";
import type { PatientCustomer, PrescriptionItem, VisitStage } from "@services/healthcare";

/** `value`, once it has stopped changing for `delay` ms (for search boxes). */
export const useDebounced = <T,>(value: T, delay = 300): T => {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return settled;
};

// ─── Access ──────────────────────────────────────────────────────────────────

/** What this user may do in Healthcare (admins may do everything). */
export const useHealthcareAccess = () => {
  const { user } = useAppSelector((state) => state.auth);
  const u = user as { rolePermissions?: string[]; permissions?: string[]; role?: string } | null;
  const can = makePermissionChecker(u?.rolePermissions ?? u?.permissions ?? [], u?.role === "admin");
  return {
    viewPatients: can("HEALTHCARE_PATIENTS_VIEW"),
    managePatients: can("HEALTHCARE_PATIENTS_MANAGE"),
    viewVisits: can("HEALTHCARE_VISITS_VIEW"),
    manageVisits: can("HEALTHCARE_VISITS_MANAGE"),
    triage: can("HEALTHCARE_TRIAGE"),
    clinicalNotes: can("HEALTHCARE_CLINICAL_NOTES"),
    prescribe: can("HEALTHCARE_PRESCRIBE"),
    viewPrescriptions: can("HEALTHCARE_PRESCRIPTIONS_VIEW"),
    dispense: can("HEALTHCARE_DISPENSE"),
    viewBatches: can("HEALTHCARE_BATCHES_VIEW"),
    manageBatches: can("HEALTHCARE_BATCHES_MANAGE"),
    orderLab: can("HEALTHCARE_LAB_ORDER"),
    viewLab: can("HEALTHCARE_LAB_VIEW"),
    labWork: can("HEALTHCARE_LAB_WORK"),
    labSetup: can("HEALTHCARE_LAB_SETUP"),
    viewClaims: can("HEALTHCARE_CLAIMS_VIEW"),
    manageClaims: can("HEALTHCARE_CLAIMS_MANAGE"),
    managePayers: can("HEALTHCARE_PAYERS_MANAGE"),
    viewReports: can("HEALTHCARE_REPORTS_VIEW"),
    viewInpatients: can("HEALTHCARE_INPATIENT_VIEW"),
    admit: can("HEALTHCARE_ADMIT"),
    inpatientCare: can("HEALTHCARE_INPATIENT_CARE"),
    manageWards: can("HEALTHCARE_WARDS_MANAGE"),
    deposits: can("HEALTHCARE_DEPOSITS"),
    viewAccessLog: can("HEALTHCARE_ACCESS_LOG_VIEW"),
  };
};

export type HealthcareAccess = ReturnType<typeof useHealthcareAccess>;

/** The search permission this user holds, for the patient picker. */
export const searchPermissionFor = (a: HealthcareAccess) =>
  a.viewPatients
    ? "HEALTHCARE_PATIENTS_VIEW"
    : a.manageVisits
      ? "HEALTHCARE_VISITS_MANAGE"
      : a.prescribe
        ? "HEALTHCARE_PRESCRIBE"
        : "HEALTHCARE_DISPENSE";

// ─── Stages ──────────────────────────────────────────────────────────────────

export const STAGES: { key: VisitStage; label: string; color: string }[] = [
  { key: "waiting", label: "Waiting", color: "#64748b" },
  { key: "triage", label: "Triage", color: "#e11d48" },
  { key: "consultation", label: "Doctor", color: "#7c3aed" },
  { key: "lab", label: "Lab", color: "#0891b2" },
  { key: "pharmacy", label: "Pharmacy", color: "#16a34a" },
  { key: "billing", label: "Billing", color: "#f59e0b" },
];

export const STAGE_LABEL: Record<VisitStage, string> = {
  waiting: "Waiting",
  triage: "Triage",
  consultation: "Doctor",
  lab: "Lab",
  pharmacy: "Pharmacy",
  billing: "Billing",
  admitted: "Admitted",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const PRIORITY_COLOR = { normal: "default", urgent: "orange", emergency: "red" } as const;

export const VISIT_TYPE_LABEL = {
  outpatient: "Outpatient",
  walk_in_pharmacy: "Pharmacy walk-in",
  follow_up: "Follow-up",
  emergency: "Emergency",
} as const;

export const RX_STATUS = {
  pending: { label: "Pending", color: "blue" },
  partially_dispensed: { label: "Part dispensed", color: "orange" },
  dispensed: { label: "Dispensed", color: "green" },
  cancelled: { label: "Cancelled", color: "default" },
} as const;

// ─── Formatting ──────────────────────────────────────────────────────────────

export const patientName = (c?: PatientCustomer | null) => c?.customer_name || "Unnamed patient";

export const ageOf = (dob?: string) => {
  if (!dob) return "";
  const years = dayjs().diff(dayjs(dob), "year");
  return Number.isFinite(years) && years >= 0 ? `${years} yrs` : "";
};

export const waitedFor = (since: string) => {
  const mins = dayjs().diff(dayjs(since), "minute");
  if (mins < 60) return `${mins} min`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
};

export const bmiOf = (weightKg?: number | null, heightCm?: number | null) => {
  if (!weightKg || !heightCm) return null;
  const m = heightCm / 100;
  return Math.round((weightKg / (m * m)) * 10) / 10;
};

// ─── Medicines ───────────────────────────────────────────────────────────────

export interface MedicineOption {
  _id: string;
  name: string;
  quantity: number;
  price: number;
}

/** The shop's stock items, for choosing medicines and pricing the bill. */
export const useMedicineOptions = (enabled = true) =>
  useQuery({
    queryKey: ["healthcare-medicine-options", localStorage.getItem("shopId")],
    queryFn: async (): Promise<MedicineOption[]> => {
      const res = await fetchAllInventory({ shop_id: localStorage.getItem("shopId") });
      const rows = (Array.isArray(res) ? res : res?.data ?? []) as Partial<MedicineOption>[];
      return rows.map((r) => ({ _id: String(r._id), name: r.name ?? "", quantity: r.quantity ?? 0, price: r.price ?? 0 }));
    },
    enabled,
    staleTime: 60_000,
  });

// ─── Billing ─────────────────────────────────────────────────────────────────

export interface BillLine {
  product_id: string;
  name: string;
  quantity: number;
  price: number;
  /** Medicine is stock (default); lab tests are usually services */
  product_type?: "Product" | "Product_Inventory";
}

type OpenCart = { _id?: string; pending_print?: boolean; customer_id?: string | { _id?: string } | null; items?: unknown[] } | undefined;

/**
 * Opens a patient's own bill on the POS and puts lines on it, the same way
 * tapping the item does, so stock and payment work as usual. Never uses a
 * slot that holds someone else's bill.
 */
export const usePatientBill = () => {
  const dispatch = useAppDispatch();
  const { activeTable, setActiveTable } = useRetailQueue();
  const { user } = useAppSelector((state) => state.auth);
  const userId = (user as { id?: string; _id?: string } | null)?.id || (user as { _id?: string } | null)?._id || "";

  /** The slot with this patient's bill: the one already open, else a free one. */
  const openBill = useCallback(
    async (customer: { _id: string; name: string }, knownTableId?: string | null) => {
      // Ask again: the loaded list doesn't know about bills paid since
      const slots = (await getAllTables({})) as (NonNullable<typeof activeTable> & { isOccupied?: boolean; status?: string })[];
      const known = slots.find((t) => t._id === knownTableId);
      const free = slots.filter((t) => t._id !== activeTable?._id && !t.isOccupied && t.status !== "occupied");
      const candidates = [known, activeTable, ...free].filter((t): t is NonNullable<typeof t> => !!t);

      for (const slot of candidates) {
        const cart = (await dispatch(getCart(slot._id))).payload as OpenCart;
        const owner = typeof cart?.customer_id === "object" ? cart?.customer_id?._id : cart?.customer_id;
        const theirs = owner === customer._id;
        const empty = !cart?._id || (!owner && !cart.items?.length);
        // A paid bill waiting to be printed can't take more
        if (cart?.pending_print || (!theirs && !empty)) continue;

        if (slot._id !== activeTable?._id) setActiveTable(slot);
        let cartId = cart?._id;
        if (!cartId) {
          const created = await dispatch(
            createCart({ table_id: slot._id, created_by: userId, customer_id: customer._id } as unknown as CartDetailsInterface)
          );
          cartId = (created.payload as OpenCart)?._id;
          if (!cartId) throw new Error("Couldn't open a bill for this patient");
        }
        if (!theirs) {
          const named = await dispatch(
            updateCart({ cart: { _id: cartId, table_id: { _id: slot._id } }, data: { customer_id: customer._id, client_name: customer.name } } as never)
          );
          if (updateCart.rejected.match(named)) throw new Error("Couldn't put the patient's name on the bill");
        }
        return { cartId, tableId: slot._id, slotName: slot.name || "" };
      }
      // Leave the screen on the bill it was on
      if (activeTable) dispatch(getCart(activeTable._id));
      throw new Error(
        slots.length ? "Every slot has another patient's bill on it. Finish or clear one first." : "Add a slot in the shop's table settings first, then bill the patient."
      );
    },
    [activeTable, dispatch, setActiveTable, userId]
  );

  /** Puts lines on an open bill. Returns the ones that couldn't be added. */
  const addLines = useCallback(
    async (bill: { cartId: string; tableId: string }, lines: BillLine[]) => {
      const failed: BillLine[] = [];
      for (const line of lines) {
        const result = await dispatch(
          addItemToCart({
            cart_id: bill.cartId,
            product_id: line.product_id,
            product_type: line.product_type ?? "Product_Inventory",
            price: line.price,
            created_by: userId,
            quantity: line.quantity,
            desc: line.name,
            table_id: bill.tableId,
          })
        );
        if (addItemToCart.rejected.match(result)) failed.push(line);
      }
      return failed;
    },
    [dispatch, userId]
  );

  return { openBill, addLines };
};

// ─── Dispensing labels ───────────────────────────────────────────────────────

/** Prints one small label per medicine: patient, drug, how to take it. */
export const printDispensingLabels = (opts: {
  shopName?: string;
  patient: string;
  patientNumber?: string;
  items: Pick<PrescriptionItem, "name" | "dose" | "frequency" | "duration" | "route" | "instructions">[];
  quantities: Record<string, number>;
  dispensedBy?: string;
}) => {
  const date = dayjs().format("DD MMM YYYY");
  const labels = opts.items
    .filter((item) => (opts.quantities[item.name] ?? 0) > 0)
    .map(
      (item) => `
      <div class="label">
        <div class="shop">${escapeHtml(opts.shopName || "")}</div>
        <div class="drug">${escapeHtml(item.name)} &times; ${escapeHtml(opts.quantities[item.name])}</div>
        <div class="how">${escapeHtml([item.dose, item.frequency, item.duration].filter(Boolean).join(" · "))}</div>
        ${item.route ? `<div>Route: ${escapeHtml(item.route)}</div>` : ""}
        ${item.instructions ? `<div class="inst">${escapeHtml(item.instructions)}</div>` : ""}
        <div class="foot">${escapeHtml(opts.patient)}${opts.patientNumber ? ` (${escapeHtml(opts.patientNumber)})` : ""} · ${escapeHtml(date)}${
          opts.dispensedBy ? ` · ${escapeHtml(opts.dispensedBy)}` : ""
        }</div>
        <div class="warn">Keep out of reach of children</div>
      </div>`
    )
    .join("");
  if (!labels) return;

  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Labels</title><style>
    @page { size: 72mm auto; margin: 3mm; }
    body { font-family: Arial, sans-serif; font-size: 11px; margin: 0; }
    .label { border: 1px dashed #000; padding: 6px; margin-bottom: 6px; page-break-inside: avoid; }
    .shop { font-weight: bold; text-align: center; font-size: 10px; }
    .drug { font-weight: bold; font-size: 13px; margin: 4px 0; }
    .how { font-size: 12px; }
    .inst { margin-top: 2px; font-style: italic; }
    .foot { margin-top: 4px; font-size: 10px; }
    .warn { font-size: 9px; text-align: center; margin-top: 3px; }
  </style></head><body>${labels}</body></html>`;

  const frame = document.createElement("iframe");
  frame.style.position = "fixed";
  frame.style.width = "0";
  frame.style.height = "0";
  frame.style.border = "0";
  document.body.appendChild(frame);
  const doc = frame.contentWindow?.document;
  if (!doc) return;
  doc.open();
  doc.write(html);
  doc.close();
  setTimeout(() => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 1000);
  }, 200);
};

// ─── Lab ─────────────────────────────────────────────────────────────────────

export const LAB_STATUS_TAG = {
  ordered: { label: "Ordered", color: "blue" },
  sample_collected: { label: "Sample taken", color: "geekblue" },
  in_progress: { label: "In progress", color: "orange" },
  completed: { label: "Results ready", color: "green" },
  cancelled: { label: "Cancelled", color: "default" },
} as const;

export const money = (n?: number | null) =>
  (n ?? 0).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/** Opens a print dialog for a small HTML document (reports, claim forms). */
export const printHtml = (title: string, body: string) => {
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
    body { font-family: Arial, sans-serif; font-size: 12px; color: #111; margin: 16px; }
    h1 { font-size: 16px; margin: 0 0 4px; } h2 { font-size: 13px; margin: 16px 0 6px; }
    table { width: 100%; border-collapse: collapse; margin-top: 6px; }
    th, td { border: 1px solid #ccc; padding: 4px 6px; text-align: left; vertical-align: top; }
    th { background: #f3f4f6; } .muted { color: #555; } .flag { font-weight: bold; color: #b91c1c; }
    .right { text-align: right; } .sign { margin-top: 32px; display: flex; gap: 48px; }
  </style></head><body>${body}</body></html>`;
  const frame = document.createElement("iframe");
  frame.style.position = "fixed";
  frame.style.width = "0";
  frame.style.height = "0";
  frame.style.border = "0";
  document.body.appendChild(frame);
  const doc = frame.contentWindow?.document;
  if (!doc) return;
  doc.open();
  doc.write(html);
  doc.close();
  setTimeout(() => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 1000);
  }, 200);
};

/** A lab or imaging report for the patient's file. */
export const printLabReport = (opts: {
  shopName?: string;
  order: {
    order_number: string;
    department: "lab" | "radiology";
    ordered_by_name?: string;
    sample_collected_at?: string | null;
    completed_at?: string | null;
    clinical_notes?: string;
    items: { name: string; status: string; results: { parameter: string; value: string; unit?: string; ref_range?: string; flag?: string }[]; report?: string; completed_by_name?: string }[];
  };
  patient: string;
  patientNumber?: string;
  ageGender?: string;
}) => {
  const { order } = opts;
  const e = escapeHtml;
  const tests = order.items
    .filter((i) => i.status === "completed")
    .map((i) => {
      const rows = i.results.length
        ? `<table><tr><th>Test</th><th>Result</th><th>Unit</th><th>Reference range</th><th></th></tr>${i.results
            .map(
              (r) =>
                `<tr><td>${e(r.parameter)}</td><td class="${r.flag ? "flag" : ""}">${e(r.value)}</td><td>${e(r.unit)}</td><td>${e(r.ref_range)}</td><td class="flag">${e(
                  r.flag === "high" ? "H" : r.flag === "low" ? "L" : r.flag ? "*" : ""
                )}</td></tr>`
            )
            .join("")}</table>`
        : "";
      const report = i.report ? `<p>${e(i.report).replace(/\n/g, "<br>")}</p>` : "";
      return `<h2>${e(i.name)}</h2>${rows}${report}<div class="muted">Reported by ${e(i.completed_by_name || "—")}</div>`;
    })
    .join("");
  printHtml(
    `${order.order_number} report`,
    `<h1>${e(opts.shopName || "")}</h1>
     <div><b>${order.department === "radiology" ? "Imaging" : "Laboratory"} report</b> · ${e(order.order_number)}</div>
     <table><tr><td><b>Patient</b> ${e(opts.patient)}${opts.patientNumber ? ` (${e(opts.patientNumber)})` : ""}</td><td>${e(opts.ageGender || "")}</td></tr>
     <tr><td><b>Requested by</b> ${e(order.ordered_by_name || "—")}</td><td><b>Sample</b> ${e(
       order.sample_collected_at ? dayjs(order.sample_collected_at).format("DD MMM YYYY HH:mm") : "—"
     )} · <b>Reported</b> ${e(order.completed_at ? dayjs(order.completed_at).format("DD MMM YYYY HH:mm") : "—")}</td></tr></table>
     ${order.clinical_notes ? `<p class="muted"><b>Clinical notes:</b> ${e(order.clinical_notes)}</p>` : ""}
     ${tests}
     <div class="sign"><div>Verified by: ____________________</div><div>Signature: ____________________</div></div>`
  );
};

// ─── Claims ──────────────────────────────────────────────────────────────────

export const CLAIM_STATUS_TAG: Record<"draft" | "submitted" | "approved" | "partially_paid" | "paid" | "rejected", { label: string; color: string }> = {
  draft: { label: "Draft", color: "default" },
  submitted: { label: "Submitted", color: "blue" },
  approved: { label: "Approved", color: "geekblue" },
  partially_paid: { label: "Part paid", color: "orange" },
  paid: { label: "Paid", color: "green" },
  rejected: { label: "Rejected", color: "red" },
};

/** The visit stages this branch uses (a diagnostic centre has no doctor or pharmacy step). */
export const visibleStages = (
  settings: { triage: boolean; clinicalNotes: boolean; prescriptions: boolean; diagnostics: boolean },
  inUse: string[] = []
) =>
  STAGES.filter((s) => {
    // Keep a column while anyone is still in it after its feature is switched off
    if (inUse.includes(s.key)) return true;
    if (s.key === "triage") return settings.triage;
    if (s.key === "consultation") return settings.clinicalNotes || settings.prescriptions;
    if (s.key === "lab") return settings.diagnostics;
    if (s.key === "pharmacy") return settings.prescriptions;
    return true;
  });

// ─── Inpatient ───────────────────────────────────────────────────────────────

export const BED_STATUS_STYLE = {
  available: { label: "Free", color: "#16a34a", bg: "#f0fdf4" },
  occupied: { label: "Occupied", color: "#2563eb", bg: "#eff6ff" },
  cleaning: { label: "Cleaning", color: "#d97706", bg: "#fffbeb" },
  out_of_service: { label: "Out of service", color: "#94a3b8", bg: "#f1f5f9" },
} as const;

export const DISCHARGE_CONDITION_LABEL = {
  recovered: "Recovered",
  improved: "Improved",
  unchanged: "Unchanged",
  referred: "Referred elsewhere",
  against_advice: "Left against medical advice",
  died: "Died",
} as const;

/** Days since admission, counting a part day as a day (as the bill does). */
export const daysAdmitted = (from: string, to?: string | null) =>
  Math.max(1, Math.ceil((dayjs(to ?? undefined).valueOf() - dayjs(from).valueOf()) / 86_400_000));

interface PrintPatient {
  shopName?: string;
  patient: string;
  patientNumber?: string;
  ageGender?: string;
}

/** The running (interim) or final inpatient bill. */
export const printInpatientBill = (
  opts: PrintPatient & {
    admissionNumber: string;
    ward: string;
    admittedAt: string;
    dischargedAt?: string | null;
    lines: { description: string; quantity: number; unit_price: number; amount: number }[];
    total: number;
    deposits: number;
    balance: number;
  }
) => {
  const e = escapeHtml;
  printHtml(
    `${opts.admissionNumber} bill`,
    `<h1>${e(opts.shopName || "")}</h1>
     <div><b>${opts.dischargedAt ? "Final" : "Interim"} inpatient bill</b> · ${e(opts.admissionNumber)} · ${e(dayjs().format("DD MMM YYYY HH:mm"))}</div>
     <table>
       <tr><td><b>Patient</b> ${e(opts.patient)}${opts.patientNumber ? ` (${e(opts.patientNumber)})` : ""}</td><td>${e(opts.ageGender || "")}</td></tr>
       <tr><td><b>Ward</b> ${e(opts.ward)}</td><td><b>Admitted</b> ${e(dayjs(opts.admittedAt).format("DD MMM YYYY HH:mm"))}${
         opts.dischargedAt ? ` · <b>Discharged</b> ${e(dayjs(opts.dischargedAt).format("DD MMM YYYY HH:mm"))}` : ""
       }</td></tr>
     </table>
     <h2>Charges</h2>
     <table><tr><th>Item</th><th class="right">Qty</th><th class="right">Price</th><th class="right">Amount</th></tr>
     ${opts.lines
       .map(
         (l) =>
           `<tr><td>${e(l.description)}</td><td class="right">${e(l.quantity)}</td><td class="right">${e(money(l.unit_price))}</td><td class="right">${e(money(l.amount))}</td></tr>`
       )
       .join("")}
     <tr><td colspan="3" class="right"><b>Total</b></td><td class="right"><b>${e(money(opts.total))}</b></td></tr>
     <tr><td colspan="3" class="right">Deposits paid</td><td class="right">${e(money(opts.deposits))}</td></tr>
     <tr><td colspan="3" class="right"><b>Balance due</b></td><td class="right"><b>${e(money(opts.balance))}</b></td></tr></table>`
  );
};

/** The discharge summary for the patient and their next doctor. */
export const printDischargeSummary = (
  opts: PrintPatient & {
    admissionNumber: string;
    admittedAt: string;
    dischargedAt?: string | null;
    ward: string;
    doctor?: string;
    reason?: string;
    discharge: { condition?: string; summary?: string; diagnoses?: string; medications?: string; follow_up?: string; instructions?: string; by_name?: string };
  }
) => {
  const e = escapeHtml;
  const block = (title: string, text?: string) => (text ? `<h2>${e(title)}</h2><div>${e(text).replace(/\n/g, "<br>")}</div>` : "");
  const condition = DISCHARGE_CONDITION_LABEL[opts.discharge.condition as keyof typeof DISCHARGE_CONDITION_LABEL] ?? opts.discharge.condition ?? "";
  printHtml(
    `${opts.admissionNumber} discharge summary`,
    `<h1>${e(opts.shopName || "")}</h1>
     <div><b>Discharge summary</b> · ${e(opts.admissionNumber)}</div>
     <table>
       <tr><td><b>Patient</b> ${e(opts.patient)}${opts.patientNumber ? ` (${e(opts.patientNumber)})` : ""}</td><td>${e(opts.ageGender || "")}</td></tr>
       <tr><td><b>Admitted</b> ${e(dayjs(opts.admittedAt).format("DD MMM YYYY"))}</td><td><b>Discharged</b> ${e(
         opts.dischargedAt ? dayjs(opts.dischargedAt).format("DD MMM YYYY") : "—"
       )}</td></tr>
       <tr><td><b>Ward</b> ${e(opts.ward)}</td><td><b>Doctor</b> ${e(opts.doctor || "—")}</td></tr>
       <tr><td colspan="2"><b>Condition on discharge</b> ${e(condition)}</td></tr>
     </table>
     ${block("Reason for admission", opts.reason)}
     ${block("Diagnoses", opts.discharge.diagnoses)}
     ${block("Summary of care", opts.discharge.summary)}
     ${block("Medicines to continue", opts.discharge.medications)}
     ${block("Instructions", opts.discharge.instructions)}
     ${block("Follow-up", opts.discharge.follow_up)}
     <div class="sign"><div>Discharged by: ${e(opts.discharge.by_name || "")}</div><div>Signature &amp; stamp: ____________________</div></div>`
  );
};

/** A referral letter to another doctor or facility. */
export const printReferralLetter = (
  opts: PrintPatient & { to: string; reason: string; summary?: string; diagnoses?: string; treatment?: string; from?: string }
) => {
  const e = escapeHtml;
  const block = (title: string, text?: string) => (text ? `<h2>${e(title)}</h2><div>${e(text).replace(/\n/g, "<br>")}</div>` : "");
  printHtml(
    "Referral letter",
    `<h1>${e(opts.shopName || "")}</h1>
     <div class="muted">${e(dayjs().format("DD MMMM YYYY"))}</div>
     <p><b>To:</b> ${e(opts.to)}</p>
     <p><b>Re:</b> ${e(opts.patient)}${opts.patientNumber ? ` (${e(opts.patientNumber)})` : ""}${opts.ageGender ? ` · ${e(opts.ageGender)}` : ""}</p>
     ${block("Reason for referral", opts.reason)}
     ${block("Diagnosis", opts.diagnoses)}
     ${block("Clinical summary", opts.summary)}
     ${block("Treatment given", opts.treatment)}
     <p>Thank you for seeing this patient.</p>
     <div class="sign"><div>${e(opts.from || "")}</div><div>Signature &amp; stamp: ____________________</div></div>`
  );
};
