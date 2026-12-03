import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Card, Typography, Button, Space, Row, Col, Statistic, Tabs, Descriptions, Table, DatePicker, Spin, Result, Tag } from 'antd';
import { ArrowLeftOutlined, FilePdfOutlined, PlusOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { fetchLease, fetchLeaseStatement, openLeaseStatementPdf } from './services/lease.api';
import LeaseActions from './components/LeaseActions';
import { getDalaShopId } from '../../services/client';
import InvoicesTable from '../rent/components/InvoicesTable';
import PaymentsTable from '../rent/components/PaymentsTable';
import MeterReadingsTab from '../rent/components/MeterReadingsTab';
import AddEditRentPaymentModal from '../rent/components/AddEditRentPaymentModal';
import { money, day, label, LeaseStatusTag } from '../rent/components/rentUi';

const { Title, Text } = Typography;
const { RangePicker } = DatePicker;

const StatementTab: React.FC<{ leaseId: string }> = ({ leaseId }) => {
  const [range, setRange] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(null);
  const params = { from: range?.[0]?.format('YYYY-MM-DD'), to: range?.[1]?.format('YYYY-MM-DD') };
  const { data, isLoading } = useQuery({
    queryKey: ['dala-lease-statement', leaseId, params],
    queryFn: () => fetchLeaseStatement(leaseId, params),
  });
  const st = data?.data;

  return (
    <div>
      <Space style={{ marginBottom: 12 }} wrap>
        <RangePicker value={range as any} onChange={(v) => setRange(v as any)} />
        <Button icon={<FilePdfOutlined />} onClick={() => openLeaseStatementPdf(leaseId, params)}>Download PDF</Button>
      </Space>
      <Table
        rowKey={(r: any) => `${r.ref}-${r.date}-${r.balance}-${r.description}`}
        size="small"
        loading={isLoading}
        pagination={false}
        dataSource={st ? [{ date: st.from, description: 'Opening balance', ref: '', debit: 0, credit: 0, balance: st.opening, opening: true }, ...st.rows] : []}
        columns={[
          { title: 'Date', dataIndex: 'date', render: (d: string) => (d ? day(d) : '') },
          { title: 'Ref', dataIndex: 'ref' },
          { title: 'Description', dataIndex: 'description', render: (t: string, r: any) => (r.opening ? <Text strong>{t}</Text> : t) },
          { title: 'Charges', dataIndex: 'debit', align: 'right' as const, render: (n: number) => (n ? money(n) : '') },
          { title: 'Paid', dataIndex: 'credit', align: 'right' as const, render: (n: number) => (n ? money(n) : '') },
          { title: 'Balance', dataIndex: 'balance', align: 'right' as const, render: (n: number) => <Text strong>{money(n)}</Text> },
        ]}
        summary={() => (st ? (
          <Table.Summary.Row>
            <Table.Summary.Cell index={0} colSpan={3}><Text strong>Closing balance</Text></Table.Summary.Cell>
            <Table.Summary.Cell index={3} align="right">{money(st.totals?.charges)}</Table.Summary.Cell>
            <Table.Summary.Cell index={4} align="right">{money(st.totals?.payments)}</Table.Summary.Cell>
            <Table.Summary.Cell index={5} align="right"><Text strong>{money(st.closing)}</Text></Table.Summary.Cell>
          </Table.Summary.Row>
        ) : null)}
      />
      {st?.creditBalance > 0 && <Text type="secondary">Credit on account (used on the next invoice): {money(st.creditBalance)}</Text>}
    </div>
  );
};

const LeaseDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const shopId = getDalaShopId();
  const prefix = window.location.pathname.startsWith('/admin') ? '/admin' : '';
  const [paymentOpen, setPaymentOpen] = useState(false);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['dala-lease', id],
    queryFn: () => fetchLease(id as string),
    enabled: !!id,
  });
  const lease = data?.data;

  if (isLoading) return <div style={{ padding: 48, textAlign: 'center' }}><Spin /></div>;
  if (isError || !lease) {
    return <Result status="404" title="Lease not found" extra={<Button onClick={() => navigate(`${prefix}/dala/leases`)}>Back to leases</Button>} />;
  }

  const tenant = lease.occupant?.customer_name || '—';
  const mo = lease.moveOut;

  return (
    <div style={{ padding: 24 }}>
      <Button icon={<ArrowLeftOutlined />} type="text" onClick={() => navigate(`${prefix}/dala/leases`)} style={{ marginBottom: 8 }}>Leases</Button>
      <Row justify="space-between" align="middle" gutter={[12, 12]} style={{ marginBottom: 16 }}>
        <Col>
          <Space align="center">
            <Title level={3} style={{ margin: 0 }}>{tenant}</Title>
            <LeaseStatusTag status={lease.status} />
          </Space>
          <div>
            <Text type="secondary">
              {[lease.property?.name, lease.unit?.unitNumber && `Unit ${lease.unit.unitNumber}`].filter(Boolean).join(' · ')}
              {' · '}M-Pesa account <Text copyable strong>{lease.accountNumber}</Text>
            </Text>
          </div>
        </Col>
        <Col>
          <Space>
            {['active', 'notice', 'pending'].includes(lease.status) && (
              <Button type="primary" icon={<PlusOutlined />} onClick={() => setPaymentOpen(true)}>Record payment</Button>
            )}
            <LeaseActions lease={lease} asButton hideOpen />
          </Space>
        </Col>
      </Row>

      <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
        <Col xs={12} md={6}><Card size="small"><Statistic title={`Rent (${label(lease.rentFrequency)})`} value={lease.rentAmount || 0} prefix="KES" /></Card></Col>
        <Col xs={12} md={6}><Card size="small"><Statistic title="Owed now" value={lease.arrears || 0} prefix="KES" valueStyle={{ color: lease.arrears > 0 ? '#cf1322' : undefined }} /></Card></Col>
        <Col xs={12} md={6}><Card size="small"><Statistic title="Credit on account" value={lease.creditBalance || 0} prefix="KES" /></Card></Col>
        <Col xs={12} md={6}><Card size="small"><Statistic title={`Deposit held (of ${money(lease.depositAmount)})`} value={lease.depositHeld || 0} prefix="KES" /></Card></Col>
      </Row>

      <Card>
        <Tabs
          destroyInactiveTabPane
          items={[
            { key: 'invoices', label: 'Invoices', children: <InvoicesTable shopId={shopId} leaseId={lease._id} compact /> },
            { key: 'payments', label: 'Payments', children: <PaymentsTable shopId={shopId} leaseId={lease._id} compact /> },
            { key: 'statement', label: 'Statement', children: <StatementTab leaseId={lease._id} /> },
            { key: 'meters', label: 'Meter readings', children: <MeterReadingsTab shopId={shopId} leaseId={lease._id} /> },
            {
              key: 'terms',
              label: 'Terms',
              children: (
                <Descriptions bordered size="small" column={{ xs: 1, md: 2 }}>
                  <Descriptions.Item label="Start">{day(lease.startDate)}</Descriptions.Item>
                  <Descriptions.Item label="End">{lease.endDate ? day(lease.endDate) : 'Open-ended'}</Descriptions.Item>
                  <Descriptions.Item label="Rent due on day">{lease.rentDueDay || 1}</Descriptions.Item>
                  <Descriptions.Item label="Billing">{lease.autoInvoice === false ? 'Manual only' : 'Automatic'}</Descriptions.Item>
                  <Descriptions.Item label="Service charge">
                    {lease.serviceChargeAmount ? `${money(lease.serviceChargeAmount)} ${label(lease.serviceChargeFrequency)}` : '—'}
                  </Descriptions.Item>
                  <Descriptions.Item label="Billed up to">{lease.lastInvoicedPeriodEnd ? day(lease.lastInvoicedPeriodEnd) : 'Not billed yet'}</Descriptions.Item>
                  <Descriptions.Item label="Escalations" span={2}>
                    {(lease.rentEscalations || []).length
                      ? lease.rentEscalations.map((e: any, i: number) => (
                        <div key={i}>{day(e.effectiveDate)} → {money(e.newRentAmount)} {e.applied && <Tag color="green">applied</Tag>}</div>
                      ))
                      : '—'}
                  </Descriptions.Item>
                  {lease.noticeDate && <Descriptions.Item label="Notice given">{day(lease.noticeDate)}</Descriptions.Item>}
                  {lease.vacateDate && <Descriptions.Item label="Vacate date">{day(lease.vacateDate)}</Descriptions.Item>}
                  {lease.terminationDate && <Descriptions.Item label="Terminated" span={2}>{day(lease.terminationDate)} {lease.terminationReason && `— ${lease.terminationReason}`}</Descriptions.Item>}
                  {lease.renewedFromLeaseId && (
                    <Descriptions.Item label="Renewed from" span={2}>
                      <Button type="link" style={{ padding: 0 }} onClick={() => navigate(`${prefix}/dala/leases/${lease.renewedFromLeaseId}`)}>Previous lease</Button>
                    </Descriptions.Item>
                  )}
                  {lease.depositTransferredToLeaseId && (
                    <Descriptions.Item label="Renewed as" span={2}>
                      <Button type="link" style={{ padding: 0 }} onClick={() => navigate(`${prefix}/dala/leases/${lease.depositTransferredToLeaseId}`)}>New lease</Button>
                    </Descriptions.Item>
                  )}
                  {mo?.completedAt && (
                    <Descriptions.Item label="Move-out" span={2}>
                      <div>Inspected {day(mo.inspectionDate)}{mo.inspectionNotes && ` — ${mo.inspectionNotes}`}</div>
                      {(mo.deductions || []).map((d: any, i: number) => <div key={i}>{d.description}: {money(d.amount)}</div>)}
                      {mo.arrearsDeducted > 0 && <div>Unpaid rent from deposit: {money(mo.arrearsDeducted)}</div>}
                      <div><Text strong>Refunded: {money(mo.refundAmount)}</Text> {mo.refundMethod && `(${label(mo.refundMethod)}${mo.refundReference ? ` ${mo.refundReference}` : ''})`}</div>
                    </Descriptions.Item>
                  )}
                </Descriptions>
              ),
            },
          ]}
        />
      </Card>

      <AddEditRentPaymentModal visible={paymentOpen} leaseId={lease._id} onCancel={() => setPaymentOpen(false)} onSubmit={() => setPaymentOpen(false)} />
    </div>
  );
};

export default LeaseDetail;
