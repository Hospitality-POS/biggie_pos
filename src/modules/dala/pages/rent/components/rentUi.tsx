import React from 'react';
import { Tag } from 'antd';
import dayjs from 'dayjs';

export const money = (n: number | undefined | null, currency = 'KES') =>
  `${currency} ${Math.round(Number(n) || 0).toLocaleString()}`;

export const day = (d?: string | Date | null) => (d ? dayjs(d).format('DD MMM YYYY') : '—');

export const label = (s?: string) => (s || '').replace(/_/g, ' ');

const INVOICE_COLORS: Record<string, string> = {
  draft: 'default',
  issued: 'blue',
  partially_paid: 'gold',
  overdue: 'red',
  paid: 'green',
  waived: 'purple',
  cancelled: 'default',
};

const PAYMENT_COLORS: Record<string, string> = { confirmed: 'green', pending: 'orange', reversed: 'red' };

const METHOD_COLORS: Record<string, string> = {
  cash: 'green',
  mpesa: 'orange',
  bank_transfer: 'blue',
  cheque: 'purple',
  card: 'cyan',
  credit: 'geekblue',
  other: 'default',
};

const LEASE_COLORS: Record<string, string> = {
  pending: 'default',
  active: 'green',
  notice: 'orange',
  expired: 'default',
  terminated: 'red',
  vacated: 'purple',
};

export const InvoiceStatusTag: React.FC<{ status?: string }> = ({ status }) => (
  <Tag color={INVOICE_COLORS[status || ''] || 'default'}>{label(status).toUpperCase()}</Tag>
);

export const PaymentStatusTag: React.FC<{ status?: string }> = ({ status }) => (
  <Tag color={PAYMENT_COLORS[status || ''] || 'default'}>{label(status).toUpperCase()}</Tag>
);

export const MethodTag: React.FC<{ method?: string }> = ({ method }) => (
  <Tag color={METHOD_COLORS[method || ''] || 'default'}>{method === 'mpesa' ? 'M-PESA' : label(method).toUpperCase()}</Tag>
);

export const LeaseStatusTag: React.FC<{ status?: string }> = ({ status }) => (
  <Tag color={LEASE_COLORS[status || ''] || 'default'}>{label(status).toUpperCase()}</Tag>
);

/** "Jane Doe · Unit A4 · Riverside" for pickers. */
export const leaseLabel = (lease: any) =>
  [
    lease.accountNumber,
    lease.occupant?.customer_name,
    lease.unit?.unitNumber ? `Unit ${lease.unit.unitNumber}` : null,
    lease.property?.name,
  ]
    .filter(Boolean)
    .join(' · ');
