import React, { useState } from 'react';
import { Table, Button, Select, DatePicker, Row, Col, Input, Modal, Drawer, Descriptions, Typography, Tooltip, Space } from 'antd';
import { EyeOutlined, RollbackOutlined, ReloadOutlined } from '@ant-design/icons';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { fetchRentPayments, reverseRentPayment } from '../services/rent.api';
import { PaymentStatusTag, MethodTag, money, day, label } from './rentUi';

const { Text } = Typography;
const { RangePicker } = DatePicker;

interface PaymentsTableProps {
  shopId: string;
  leaseId?: string;
  compact?: boolean;
}

const PaymentsTable: React.FC<PaymentsTableProps> = ({ shopId, leaseId, compact }) => {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [status, setStatus] = useState<string | undefined>();
  const [method, setMethod] = useState<string | undefined>();
  const [range, setRange] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(null);
  const [selected, setSelected] = useState<any>(null);

  const params = {
    shop_id: leaseId ? undefined : shopId,
    leaseId,
    status,
    paymentMethod: method,
    startDate: range?.[0]?.format('YYYY-MM-DD'),
    endDate: range?.[1]?.format('YYYY-MM-DD'),
    page,
    limit: pageSize,
  };
  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['dala-rent-payments', params],
    queryFn: () => fetchRentPayments(params),
    keepPreviousData: true,
  });

  const reverse = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => reverseRentPayment(id, reason),
    onSuccess: () => {
      setSelected(null);
      ['dala-rent-payments', 'dala-rent-invoices', 'dala-rent-invoice', 'dala-leases', 'dala-lease'].forEach((k) => queryClient.invalidateQueries([k]));
    },
  });

  const askReverse = (p: any) => {
    let reason = '';
    Modal.confirm({
      title: `Reverse ${money(p.amount)} (${p.receiptNumber})?`,
      content: (
        <div>
          <p>The invoices it paid become unpaid again and any credit it created is removed.</p>
          <Input.TextArea rows={2} placeholder="Reason" onChange={(e) => { reason = e.target.value; }} />
        </div>
      ),
      okText: 'Reverse payment',
      okButtonProps: { danger: true },
      onOk: () => reverse.mutateAsync({ id: p._id, reason }),
    });
  };

  const columns: any[] = [
    { title: 'Date', dataIndex: 'paymentDate', render: (d: string) => day(d) },
    { title: 'Receipt', dataIndex: 'receiptNumber', render: (r: string) => <Text strong>{r}</Text> },
    !leaseId && {
      title: 'Tenant',
      key: 'tenant',
      render: (_: any, r: any) => (
        <div>
          <div>{r.occupant?.customer_name || r.payerName || '—'}</div>
          <Text type="secondary" style={{ fontSize: 12 }}>
            {[r.property?.name, r.unit?.unitNumber && `Unit ${r.unit.unitNumber}`].filter(Boolean).join(' · ')}
          </Text>
        </div>
      ),
    },
    { title: 'Amount', dataIndex: 'amount', align: 'right', render: (n: number, r: any) => money(n, r.currency) },
    { title: 'Method', dataIndex: 'paymentMethod', render: (m: string, r: any) => <span><MethodTag method={m} />{r.mpesaCode && <Text type="secondary" style={{ fontSize: 12 }}>{r.mpesaCode}</Text>}</span> },
    { title: 'For', dataIndex: 'paymentType', render: (t: string) => label(t) },
    {
      title: 'Applied to',
      key: 'applied',
      render: (_: any, r: any) => (
        <Text style={{ fontSize: 12 }}>
          {(r.allocations || []).map((a: any) => a.invoiceNumber).join(', ') || (r.paymentType === 'deposit' ? 'Deposit' : '—')}
          {r.creditedAmount > 0 && ` · ${money(r.creditedAmount)} to credit`}
        </Text>
      ),
    },
    { title: 'Status', dataIndex: 'status', render: (s: string) => <PaymentStatusTag status={s} /> },
    {
      title: '',
      key: 'actions',
      width: 90,
      render: (_: any, r: any) => (
        <Space size={0}>
          <Tooltip title="Details"><Button type="text" icon={<EyeOutlined />} onClick={() => setSelected(r)} /></Tooltip>
          {r.status === 'confirmed' && (
            <Tooltip title="Reverse"><Button type="text" danger icon={<RollbackOutlined />} onClick={() => askReverse(r)} /></Tooltip>
          )}
        </Space>
      ),
    },
  ].filter(Boolean);

  return (
    <div>
      <Row gutter={[12, 12]} style={{ marginBottom: 12 }}>
        <Col xs={12} sm={5}>
          <Select allowClear placeholder="Any status" style={{ width: '100%' }} value={status} onChange={(v) => { setStatus(v); setPage(1); }}
            options={[{ value: 'confirmed', label: 'Confirmed' }, { value: 'reversed', label: 'Reversed' }]} />
        </Col>
        <Col xs={12} sm={5}>
          <Select allowClear placeholder="Any method" style={{ width: '100%' }} value={method} onChange={(v) => { setMethod(v); setPage(1); }}
            options={[
              { value: 'mpesa', label: 'M-Pesa' }, { value: 'cash', label: 'Cash' }, { value: 'bank_transfer', label: 'Bank transfer' },
              { value: 'cheque', label: 'Cheque' }, { value: 'card', label: 'Card' }, { value: 'credit', label: 'Credit applied' }, { value: 'other', label: 'Other' },
            ]} />
        </Col>
        <Col xs={20} sm={8}>
          <RangePicker style={{ width: '100%' }} value={range as any} onChange={(v) => { setRange(v as any); setPage(1); }} />
        </Col>
        <Col xs={4} sm={6} style={{ textAlign: 'right' }}>
          <Button icon={<ReloadOutlined />} onClick={() => refetch()} loading={isFetching} />
        </Col>
      </Row>

      <Table
        rowKey="_id"
        size={compact ? 'small' : 'middle'}
        loading={isLoading}
        columns={columns}
        dataSource={data?.data || []}
        pagination={{
          current: page,
          pageSize,
          total: data?.pagination?.total || 0,
          showSizeChanger: true,
          showTotal: (t) => `${t} payments`,
          onChange: (p, s) => { setPage(p); setPageSize(s); },
        }}
        scroll={{ x: 900 }}
      />

      <Drawer title={selected ? `Payment ${selected.receiptNumber}` : 'Payment'} width={560} open={!!selected} onClose={() => setSelected(null)}
        extra={selected?.status === 'confirmed' && <Button danger icon={<RollbackOutlined />} onClick={() => askReverse(selected)}>Reverse</Button>}>
        {selected && (
          <Descriptions column={1} bordered size="small">
            <Descriptions.Item label="Amount">{money(selected.amount, selected.currency)}</Descriptions.Item>
            <Descriptions.Item label="Status"><PaymentStatusTag status={selected.status} /></Descriptions.Item>
            <Descriptions.Item label="Date">{dayjs(selected.paymentDate).format('DD MMM YYYY HH:mm')}</Descriptions.Item>
            <Descriptions.Item label="Method"><MethodTag method={selected.paymentMethod} /></Descriptions.Item>
            {selected.mpesaCode && <Descriptions.Item label="M-Pesa code">{selected.mpesaCode}</Descriptions.Item>}
            {selected.bankReference && <Descriptions.Item label="Bank reference">{selected.bankReference}</Descriptions.Item>}
            {selected.chequeNumber && <Descriptions.Item label="Cheque">{selected.chequeNumber}</Descriptions.Item>}
            <Descriptions.Item label="For">{label(selected.paymentType)}</Descriptions.Item>
            <Descriptions.Item label="Tenant">{selected.occupant?.customer_name || selected.payerName || '—'}</Descriptions.Item>
            <Descriptions.Item label="Property / unit">{[selected.property?.name, selected.unit?.unitNumber].filter(Boolean).join(' · ') || '—'}</Descriptions.Item>
            <Descriptions.Item label="Applied to">
              {(selected.allocations || []).length
                ? selected.allocations.map((a: any) => <div key={a.invoiceId}>{a.invoiceNumber}: {money(a.amount)}</div>)
                : '—'}
              {selected.creditedAmount > 0 && <div>Credit on account: {money(selected.creditedAmount)}</div>}
            </Descriptions.Item>
            {selected.status === 'reversed' && (
              <Descriptions.Item label="Reversed">{day(selected.reversedDate)} {selected.reversalReason && `— ${selected.reversalReason}`}</Descriptions.Item>
            )}
            <Descriptions.Item label="Notes">{selected.notes || '—'}</Descriptions.Item>
          </Descriptions>
        )}
      </Drawer>
    </div>
  );
};

export default PaymentsTable;
