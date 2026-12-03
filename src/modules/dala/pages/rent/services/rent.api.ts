import { message } from 'antd';
import { axiosInstance, DALA_API_URL, getDalaHeaders, apiError, openDalaPdf } from '../../../services/client';

export interface RentPaymentParams {
  page?: number;
  limit?: number;
  leaseId?: string;
  invoiceId?: string;
  propertyId?: string;
  status?: string;
  paymentMethod?: string;
  paymentType?: string;
  startDate?: string;
  endDate?: string;
  shop_id?: string;
}

export interface RecordRentPaymentData {
  leaseId: string;
  invoiceId?: string;
  paymentDate: string;
  amount: number;
  paymentMethod: string;
  mpesaCode?: string;
  bankReference?: string;
  chequeNumber?: string;
  paymentType?: string;
  periodCovered?: string;
  notes?: string;
  receiptNumber?: string;
  shop_id?: string;
  [key: string]: any;
}

export interface RentInvoiceParams {
  leaseId?: string;
  propertyId?: string;
  occupantId?: string;
  status?: string;
  search?: string;
  startDate?: string;
  endDate?: string;
  shop_id?: string;
  page?: number;
  limit?: number;
}

export interface CreateRentInvoiceData {
  leaseId: string;
  periodStart: string;
  periodEnd: string;
  dueDate: string;
  lines?: Array<{
    description: string;
    lineType: string;
    quantity?: number;
    unitPrice: number;
    amount: number;
    taxRate?: number;
    taxAmount?: number;
  }>;
  notes?: string;
  status?: 'draft' | 'issued';
  shop_id?: string;
  [key: string]: any;
}

export interface GenerateBulkInvoicesData {
  propertyId?: string;
  /** Bill every period that starts on or before this day (YYYY-MM-DD) */
  periodEnd: string;
  /** Issue the new invoices straight away (otherwise they're drafts) */
  issue?: boolean;
  shop_id?: string;
  [key: string]: any;
}

export interface DalaRentSettings {
  autoInvoice: boolean;
  invoiceLeadDays: number;
  autoIssue: boolean;
  prorate: boolean;
  lateFee: { type: 'none' | 'fixed' | 'percentage'; value: number; graceDays: number };
  reminders: { enabled: boolean; onIssue: boolean; daysBeforeDue: number; daysAfterDue: number };
  mpesa: { shortCode?: string };
  postToLedger: boolean;
  rentIncomeAccountCode: string;
  depositLiabilityAccountCode: string;
}

const headers = () => ({ headers: getDalaHeaders() });

/** POST/PUT/DELETE with a success toast and the API's own error message on failure. */
async function act<T = any>(run: () => Promise<{ data: T }>, ok: string | null, fallback: string): Promise<T> {
  try {
    const response = await run();
    if (ok) message.success(ok);
    return response.data;
  } catch (error: any) {
    message.error(apiError(error, fallback));
    throw error;
  }
}

// ── Rent Payments ─────────────────────────────────────────────────────────────

export const fetchRentPayments = async (params?: RentPaymentParams) => {
  const response = await axiosInstance.get(`${DALA_API_URL}/rent-payments`, { params, ...headers() });
  return response.data;
};

export const recordRentPayment = (data: RecordRentPaymentData) =>
  act(() => axiosInstance.post(`${DALA_API_URL}/rent-payments`, data, headers()), 'Payment recorded', 'Failed to record payment');

export const reverseRentPayment = (id: string, reversalReason?: string) =>
  act(() => axiosInstance.post(`${DALA_API_URL}/rent-payments/${id}/reverse`, { reversalReason }, headers()), 'Payment reversed', 'Failed to reverse payment');

export const fetchMpesaInbox = async (params: { shop_id?: string; status?: string; page?: number; limit?: number }) => {
  const response = await axiosInstance.get(`${DALA_API_URL}/rent-payments/mpesa-inbox`, { params, ...headers() });
  return response.data;
};

export const assignMpesaPayment = (id: string, data: { leaseId?: string; paymentType?: string; ignore?: boolean }) =>
  act(() => axiosInstance.post(`${DALA_API_URL}/rent-payments/mpesa-inbox/${id}/assign`, data, headers()),
    data.ignore ? 'Payment ignored' : 'Payment assigned to lease', 'Failed to assign payment');

// ── Rent Invoices ─────────────────────────────────────────────────────────────

export const fetchRentInvoices = async (params?: RentInvoiceParams) => {
  const response = await axiosInstance.get(`${DALA_API_URL}/rent-invoices`, { params, ...headers() });
  return response.data;
};

export const fetchRentInvoice = async (id: string) => {
  const response = await axiosInstance.get(`${DALA_API_URL}/rent-invoices/${id}`, headers());
  return response.data;
};

export const createRentInvoice = (data: CreateRentInvoiceData) =>
  act(() => axiosInstance.post(`${DALA_API_URL}/rent-invoices`, data, headers()), 'Invoice created', 'Failed to create invoice');

export const issueRentInvoice = (id: string) =>
  act(() => axiosInstance.post(`${DALA_API_URL}/rent-invoices/${id}/issue`, {}, headers()), 'Invoice issued', 'Failed to issue invoice');

export const waiveRentInvoice = (id: string, reason?: string) =>
  act(() => axiosInstance.post(`${DALA_API_URL}/rent-invoices/${id}/waive`, { reason }, headers()), 'Balance waived', 'Failed to waive invoice');

export const cancelRentInvoice = (id: string, reason?: string) =>
  act(() => axiosInstance.post(`${DALA_API_URL}/rent-invoices/${id}/cancel`, { reason }, headers()), 'Invoice cancelled', 'Failed to cancel invoice');

export const remindRentInvoice = (id: string) =>
  act(() => axiosInstance.post(`${DALA_API_URL}/rent-invoices/${id}/remind`, {}, headers()), 'Reminder sent', 'Reminder not sent');

export const deleteRentInvoice = (id: string) =>
  act(() => axiosInstance.delete(`${DALA_API_URL}/rent-invoices/${id}`, headers()), 'Invoice deleted', 'Failed to delete invoice');

export const generateBulkInvoices = (data: GenerateBulkInvoicesData) =>
  act(() => axiosInstance.post(`${DALA_API_URL}/rent-invoices/generate`, data, headers()), null, 'Failed to generate invoices');

export const runRentBilling = (shop_id: string) =>
  act(() => axiosInstance.post(`${DALA_API_URL}/rent-invoices/run-billing`, { shop_id }, headers()), null, 'Billing run failed');

export const openRentInvoicePdf = async (id: string) => {
  try {
    await openDalaPdf(`/rent-invoices/${id}/pdf`);
  } catch (error: any) {
    message.error(apiError(error, 'Could not open the invoice'));
  }
};

// ── Meter readings ────────────────────────────────────────────────────────────

export const fetchMeterReadings = async (params: Record<string, any>) => {
  const response = await axiosInstance.get(`${DALA_API_URL}/meter-readings`, { params, ...headers() });
  return response.data;
};

export const fetchLastMeterReading = async (leaseId: string, utility: string) => {
  const response = await axiosInstance.get(`${DALA_API_URL}/meter-readings/last`, { params: { leaseId, utility }, ...headers() });
  return response.data?.data || null;
};

export const createMeterReading = (data: Record<string, any>) =>
  act(() => axiosInstance.post(`${DALA_API_URL}/meter-readings`, data, headers()), 'Reading saved', 'Failed to save reading');

export const deleteMeterReading = (id: string) =>
  act(() => axiosInstance.delete(`${DALA_API_URL}/meter-readings/${id}`, headers()), 'Reading deleted', 'Failed to delete reading');

// ── Settings ──────────────────────────────────────────────────────────────────

export const fetchRentSettings = async (shop_id: string) => {
  const response = await axiosInstance.get(`${DALA_API_URL}/settings`, { params: { shop_id }, ...headers() });
  return response.data as { data: DalaRentSettings; c2b: { confirmationUrl: string; validationUrl: string } | null };
};

export const updateRentSettings = (data: Partial<DalaRentSettings> & { shop_id: string; generateC2bKey?: boolean; rotateC2bKey?: boolean }) =>
  act(() => axiosInstance.put(`${DALA_API_URL}/settings`, data, headers()), 'Settings saved', 'Failed to save settings');

// ── Rent reports ──────────────────────────────────────────────────────────────

export const fetchRentArrears = async (params: { shop_id?: string; property_id?: string; asOf?: string; dueFrom?: string; dueTo?: string }) => {
  const response = await axiosInstance.get(`${DALA_API_URL}/reports/rent-arrears`, { params, ...headers() });
  return response.data;
};

export const fetchOwnerStatement = async (params: { property_id: string; startDate?: string; endDate?: string }) => {
  const response = await axiosInstance.get(`${DALA_API_URL}/reports/owner-statement`, { params, ...headers() });
  return response.data;
};
