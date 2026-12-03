import React, { useState } from 'react';
import {
  Table, Button, Space, Input, Select, DatePicker, Row, Col, Card, Statistic, Dropdown, Modal, Drawer,
  Descriptions, Typography, Tooltip, Empty,
} from 'antd';
import type { MenuProps } from 'antd';
import {
  MoreOutlined, FilePdfOutlined, SendOutlined, CheckCircleOutlined, StopOutlined, DollarOutlined,
  DeleteOutlined, EyeOutlined, ReloadOutlined, ThunderboltOutlined,
} from '@ant-design/icons';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import {
  fetchRentInvoices, fetchRentInvoice, issueRentInvoice, waiveRentInvoice, cancelRentInvoice,
  remindRentInvoice, deleteRentInvoice, openRentInvoicePdf, runRentBilling,
} from '../services/rent.api';
import AddEditRentPaymentModal from './AddEditRentPaymentModal';
import { InvoiceStatusTag, PaymentStatusTag, MethodTag, money, day, label } from './rentUi';

const { Text } = Typography;
const { RangePicker } = DatePicker;

interface InvoicesTableProps {
  shopId: string;
  /** Show one lease's invoices only (lease page) */
  leaseId?: string;
  /** Hide the summary cards and the "run billing" button */
  compact?: boolean;
}

/** Ask for a reason, then run the action. */
const withReason = (title: string, okText: string, run: (reason: string) => void, danger = false) => {
  let reason = '';
  Modal.confirm({
    title,
    okText,
    okButtonProps: { danger },
    content: <Input.TextArea rows={2} placeholder="Reason (shown on the tenant statement)" onChange={(e) => { reason = e.target.value; }} />,
    onOk: () => run(reason),
  });
};

const InvoicesTable: React.FC<InvoicesTableProps> = ({ shopId, leaseId, compact }) => {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [status, setStatus] = useState<string | undefined>();
  const [search, setSearch] = useState('');
  const [range, setRange] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(null);
  const [viewId, setViewId] = useState<string | null>(null);
  const [payInvoice, setPayInvoice] = useState<any>(null);

  const params = {
    shop_id: leaseId ? undefined : shopId,
    leaseId,
    status,
    search: search || undefined,
    startDate: range?.[0]?.format('YYYY-MM-DD'),
    endDate: range?.[1]?.format('YYYY-MM-DD'),
    page,
    limit: pageSize,
  };
  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['dala-rent-invoices', params],
    queryFn: () => fetchRentInvoices(params),
    keepPreviousData: true,
  });
  const invoices = data?.data || [];
  const totals = data?.totals || { billed: 0, paid: 0, balance: 0 };

  const { data: detail, isLoading: detailLoading } = useQuery({
    queryKey: ['dala-rent-invoice', viewId],
    queryFn: () => fetchRentInvoice(viewId as string),
    enabled: !!viewId,
  });

  const refresh = () => {
    queryClient.invalidateQueries(['dala-rent-invoices']);
    queryClient.invalidateQueries(['dala-rent-invoice']);
    queryClient.invalidateQueries(['dala-rent-payments']);
    queryClient.invalidateQueries(['dala-leases']);
    queryClient.invalidateQueries(['dala-lease']);
  };
  const run = useMutation({ mutationFn: (fn: () => Promise<any>) => fn(), onSuccess: refresh });

  const billing = useMutation({
    mutationFn: () => runRentBilling(shopId),
    onSuccess: (res: any) => {
      const s = res?.data || {};
      Modal.info({
        title: 'Billing run finished',
        content: (
          <div>
            <div>{s.invoices || 0} invoice(s) raised</div>
            <div>{s.overdue || 0} marked overdue</div>
            <div>{s.lateFees || 0} late fee(s) added</div>
            <div>{s.reminders || 0} reminder(s) sent</div>
            {s.errors?.length > 0 && <Text type="danger">{s.errors.length} lease(s) failed: {s.errors[0].error}</Text>}
          </div>
        ),
      });
      refresh();
    },
  });

  const menuFor = (inv: any): MenuProps['items'] => {
    const open = ['issued', 'partially_paid', 'overdue'].includes(inv.status);
    return [
      { key: 'view', icon: <EyeOutlined />, label: 'View', onClick: () => setViewId(inv._id) },
      { key: 'pdf', icon: <FilePdfOutlined />, label: 'PDF', onClick: () => openRentInvoicePdf(inv._id) },
      inv.status === 'draft' && { key: 'issue', icon: <CheckCircleOutlined />, label: 'Issue to tenant', onClick: () => run.mutate(() => issueRentInvoice(inv._id)) },
      inv.balance > 0 && !['waived', 'cancelled'].includes(inv.status) && {
        key: 'pay', icon: <DollarOutlined />, label: 'Record payment', onClick: () => setPayInvoice(inv),
      },
      open && inv.balance > 0 && { key: 'remind', icon: <SendOutlined />, label: 'Send SMS reminder', onClick: () => run.mutate(() => remindRentInvoice(inv._id)) },
      { type: 'divider' as const },
      (open || inv.status === 'draft') && inv.balance > 0 && {
        key: 'waive', icon: <StopOutlined />, label: 'Waive balance',
        onClick: () => withReason(`Waive ${money(inv.balance)} on ${inv.invoiceNumber}?`, 'Waive', (r) => run.mutate(() => waiveRentInvoice(inv._id, r))),
      },
      !(inv.paidAmount > 0) && !['cancelled', 'waived'].includes(inv.status) && {
        key: 'cancel', icon: <StopOutlined />, label: 'Cancel invoice', danger: true,
        onClick: () => withReason(`Cancel ${inv.invoiceNumber}?`, 'Cancel invoice', (r) => run.mutate(() => cancelRentInvoice(inv._id, r)), true),
      },
      ['draft', 'cancelled'].includes(inv.status) && !(inv.paidAmount > 0) && {
        key: 'delete', icon: <DeleteOutlined />, label: 'Delete', danger: true,
        onClick: () => Modal.confirm({ title: `Delete ${inv.invoiceNumber}?`, okButtonProps: { danger: true }, okText: 'Delete', onOk: () => run.mutate(() => deleteRentInvoice(inv._id)) }),
      },
    ].filter(Boolean) as MenuProps['items'];
  };

  const columns: any[] = [
    {
      title: 'Invoice',
      dataIndex: 'invoiceNumber',
      render: (n: string, r: any) => (
        <Button type="link" style={{ padding: 0 }} onClick={() => setViewId(r._id)}>{n}</Button>
      ),
    },
    !leaseId && {
      title: 'Tenant',
      key: 'tenant',
      render: (_: any, r: any) => (
        <div>
          <div>{r.occupant?.customer_name || '—'}</div>
          <Text type="secondary" style={{ fontSize: 12 }}>
            {[r.property?.name, r.unit?.unitNumber && `Unit ${r.unit.unitNumber}`].filter(Boolean).join(' · ')}
          </Text>
        </div>
      ),
    },
    { title: 'Period', key: 'period', render: (_: any, r: any) => `${day(r.periodStart)} – ${day(r.periodEnd)}` },
    {
      title: 'Due',
      dataIndex: 'dueDate',
      render: (d: string, r: any) => (
        <Text type={r.status === 'overdue' ? 'danger' : undefined}>{day(d)}</Text>
      ),
    },
    { title: 'Total', dataIndex: 'totalAmount', align: 'right', render: (n: number, r: any) => money(n, r.currency) },
    { title: 'Balance', dataIndex: 'balance', align: 'right', render: (n: number, r: any) => <Text strong={n > 0}>{money(n, r.currency)}</Text> },
    { title: 'Status', dataIndex: 'status', render: (s: string) => <InvoiceStatusTag status={s} /> },
    {
      title: '',
      key: 'actions',
      width: 56,
      render: (_: any, r: any) => (
        <Dropdown menu={{ items: menuFor(r) }} trigger={['click']}>
          <Button type="text" icon={<MoreOutlined />} aria-label="Invoice actions" />
        </Dropdown>
      ),
    },
  ].filter(Boolean);

  const inv = detail?.data;

  return (
    <div>
      {!compact && (
        <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
          <Col xs={24} sm={8}><Card size="small"><Statistic title="Billed" value={totals.billed} prefix="KES" precision={0} /></Card></Col>
          <Col xs={24} sm={8}><Card size="small"><Statistic title="Collected" value={totals.paid} prefix="KES" precision={0} valueStyle={{ color: '#389e0d' }} /></Card></Col>
          <Col xs={24} sm={8}><Card size="small"><Statistic title="Outstanding" value={totals.balance} prefix="KES" precision={0} valueStyle={{ color: totals.balance > 0 ? '#cf1322' : undefined }} /></Card></Col>
        </Row>
      )}

      <Row gutter={[12, 12]} style={{ marginBottom: 12 }} align="middle">
        <Col xs={24} sm={7}>
          <Input.Search allowClear placeholder="Invoice number" onSearch={(v) => { setSearch(v); setPage(1); }} />
        </Col>
        <Col xs={12} sm={5}>
          <Select
            allowClear
            placeholder="Any status"
            style={{ width: '100%' }}
            value={status}
            onChange={(v) => { setStatus(v); setPage(1); }}
            options={[
              { value: 'issued,partially_paid,overdue', label: 'Unpaid' },
              { value: 'overdue', label: 'Overdue' },
              { value: 'draft', label: 'Draft' },
              { value: 'issued', label: 'Issued' },
              { value: 'partially_paid', label: 'Partially paid' },
              { value: 'paid', label: 'Paid' },
              { value: 'waived', label: 'Waived' },
              { value: 'cancelled', label: 'Cancelled' },
            ]}
          />
        </Col>
        <Col xs={12} sm={7}>
          <RangePicker style={{ width: '100%' }} value={range as any} onChange={(v) => { setRange(v as any); setPage(1); }} placeholder={['Due from', 'Due to']} />
        </Col>
        <Col xs={24} sm={5} style={{ textAlign: 'right' }}>
          <Space>
            <Tooltip title="Refresh"><Button icon={<ReloadOutlined />} onClick={() => refetch()} loading={isFetching} /></Tooltip>
            {!compact && (
              <Tooltip title="Raise due invoices, mark overdue, add late fees and send reminders now">
                <Button icon={<ThunderboltOutlined />} onClick={() => billing.mutate()} loading={billing.isLoading} disabled={!shopId}>
                  Run billing
                </Button>
              </Tooltip>
            )}
          </Space>
        </Col>
      </Row>

      <Table
        rowKey="_id"
        size={compact ? 'small' : 'middle'}
        loading={isLoading}
        columns={columns}
        dataSource={invoices}
        locale={{ emptyText: <Empty description="No invoices yet. Leases are billed automatically, or use Run billing." /> }}
        pagination={{
          current: page,
          pageSize,
          total: data?.pagination?.total || 0,
          showSizeChanger: true,
          showTotal: (t) => `${t} invoices`,
          onChange: (p, s) => { setPage(p); setPageSize(s); },
        }}
        scroll={{ x: 900 }}
      />

      <Drawer
        title={inv ? `Invoice ${inv.invoiceNumber}` : 'Invoice'}
        width={640}
        open={!!viewId}
        onClose={() => setViewId(null)}
        extra={inv && (
          <Space>
            <Button icon={<FilePdfOutlined />} onClick={() => openRentInvoicePdf(inv._id)}>PDF</Button>
            {inv.balance > 0 && !['waived', 'cancelled'].includes(inv.status) && (
              <Button type="primary" icon={<DollarOutlined />} onClick={() => setPayInvoice(inv)}>Record payment</Button>
            )}
          </Space>
        )}
      >
        {detailLoading || !inv ? null : (
          <>
            <Descriptions column={2} size="small" bordered>
              <Descriptions.Item label="Status" span={2}><InvoiceStatusTag status={inv.status} /></Descriptions.Item>
              <Descriptions.Item label="Tenant" span={2}>{inv.occupant?.customer_name || '—'}</Descriptions.Item>
              <Descriptions.Item label="Property">{inv.property?.name || '—'}</Descriptions.Item>
              <Descriptions.Item label="Unit">{inv.unit?.unitNumber || '—'}</Descriptions.Item>
              <Descriptions.Item label="Period" span={2}>{day(inv.periodStart)} – {day(inv.periodEnd)}</Descriptions.Item>
              <Descriptions.Item label="Issued">{day(inv.issuedDate)}</Descriptions.Item>
              <Descriptions.Item label="Due">{day(inv.dueDate)}</Descriptions.Item>
              {inv.waivedReason && <Descriptions.Item label="Waived because" span={2}>{inv.waivedReason}</Descriptions.Item>}
              {inv.cancelledReason && <Descriptions.Item label="Cancelled because" span={2}>{inv.cancelledReason}</Descriptions.Item>}
            </Descriptions>

            <Table
              style={{ marginTop: 16 }}
              size="small"
              rowKey="_id"
              pagination={false}
              dataSource={inv.lines || []}
              columns={[
                { title: 'Item', dataIndex: 'description' },
                { title: 'Type', dataIndex: 'lineType', render: (t: string) => label(t) },
                { title: 'Amount', dataIndex: 'amount', align: 'right' as const, render: (n: number) => money(n, inv.currency) },
              ]}
              summary={() => (
                <>
                  <Table.Summary.Row>
                    <Table.Summary.Cell index={0} colSpan={2}><Text strong>Total</Text></Table.Summary.Cell>
                    <Table.Summary.Cell index={1} align="right"><Text strong>{money(inv.totalAmount, inv.currency)}</Text></Table.Summary.Cell>
                  </Table.Summary.Row>
                  <Table.Summary.Row>
                    <Table.Summary.Cell index={0} colSpan={2}>Paid</Table.Summary.Cell>
                    <Table.Summary.Cell index={1} align="right">{money(inv.paidAmount, inv.currency)}</Table.Summary.Cell>
                  </Table.Summary.Row>
                  <Table.Summary.Row>
                    <Table.Summary.Cell index={0} colSpan={2}><Text strong>Balance</Text></Table.Summary.Cell>
                    <Table.Summary.Cell index={1} align="right"><Text strong type={inv.balance > 0 ? 'danger' : undefined}>{money(inv.balance, inv.currency)}</Text></Table.Summary.Cell>
                  </Table.Summary.Row>
                </>
              )}
            />

            <Typography.Title level={5} style={{ marginTop: 24 }}>Payments</Typography.Title>
            <Table
              size="small"
              rowKey="_id"
              pagination={false}
              dataSource={inv.payments || []}
              locale={{ emptyText: 'No payments yet' }}
              columns={[
                { title: 'Date', dataIndex: 'paymentDate', render: (d: string) => day(d) },
                { title: 'Receipt', dataIndex: 'receiptNumber' },
                { title: 'Method', dataIndex: 'paymentMethod', render: (m: string) => <MethodTag method={m} /> },
                {
                  title: 'On this invoice',
                  key: 'applied',
                  align: 'right' as const,
                  render: (_: any, p: any) => {
                    const a = (p.allocations || []).find((x: any) => x.invoiceId === inv._id);
                    return money(a ? a.amount : p.amount, inv.currency);
                  },
                },
                { title: 'Status', dataIndex: 'status', render: (s: string) => <PaymentStatusTag status={s} /> },
              ]}
            />

            {(inv.reminders || []).length > 0 && (
              <>
                <Typography.Title level={5} style={{ marginTop: 24 }}>Reminders</Typography.Title>
                {(inv.reminders || []).map((r: any, i: number) => (
                  <div key={i}>
                    <Text type={r.ok ? undefined : 'danger'}>
                      {dayjs(r.sentAt).format('DD MMM YYYY HH:mm')} · {label(r.stage)} · {r.ok ? 'sent' : `not sent: ${r.error}`}
                    </Text>
                  </div>
                ))}
              </>
            )}
          </>
        )}
      </Drawer>

      <AddEditRentPaymentModal
        visible={!!payInvoice}
        invoice={payInvoice}
        onCancel={() => setPayInvoice(null)}
        onSubmit={refresh}
      />
    </div>
  );
};

export default InvoicesTable;
