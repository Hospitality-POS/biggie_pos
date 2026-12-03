import React, { useState } from 'react';
import { Table, Card, Row, Col, Statistic, Select, Typography, Button } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { fetchRentArrears } from '../services/rent.api';
import { useDalaProperties } from '@dala/hooks/useDalaQueries';
import { money, day, LeaseStatusTag } from './rentUi';

const { Text } = Typography;

const BUCKETS: Array<[string, string]> = [
  ['current', 'Not yet due'],
  ['d1_30', '1–30 days'],
  ['d31_60', '31–60 days'],
  ['d61_90', '61–90 days'],
  ['d90_plus', '90+ days'],
];

/** Who owes what, and for how long. */
const ArrearsTab: React.FC<{ shopId: string }> = ({ shopId }) => {
  const navigate = useNavigate();
  const prefix = window.location.pathname.startsWith('/admin') ? '/admin' : '';
  const [propertyId, setPropertyId] = useState<string | undefined>();
  const { data: properties } = useDalaProperties();
  const { data, isLoading } = useQuery({
    queryKey: ['dala-rent-arrears', shopId, propertyId],
    queryFn: () => fetchRentArrears({ shop_id: shopId, property_id: propertyId }),
    enabled: !!shopId,
  });
  const totals = data?.data?.totals || {};
  const rows = data?.data?.rows || [];

  return (
    <div>
      <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
        {BUCKETS.map(([k, t]) => (
          <Col key={k} xs={12} sm={4}>
            <Card size="small">
              <Statistic title={t} value={totals[k] || 0} precision={0} prefix="KES" valueStyle={{ fontSize: 18, color: k === 'd90_plus' && totals[k] > 0 ? '#cf1322' : undefined }} />
            </Card>
          </Col>
        ))}
        <Col xs={24} sm={4}>
          <Card size="small"><Statistic title="Total owed" value={totals.total || 0} precision={0} prefix="KES" valueStyle={{ fontSize: 18 }} /></Card>
        </Col>
      </Row>
      <Select
        allowClear
        placeholder="All properties"
        style={{ width: 260, marginBottom: 12 }}
        value={propertyId}
        onChange={setPropertyId}
        options={(properties || []).map((p: any) => ({ value: p._id, label: p.name }))}
      />
      <Table
        rowKey={(r: any) => String(r.leaseId)}
        loading={isLoading}
        dataSource={rows}
        pagination={{ pageSize: 25 }}
        scroll={{ x: 1000 }}
        columns={[
          {
            title: 'Tenant',
            key: 'tenant',
            fixed: 'left' as const,
            render: (_: any, r: any) => (
              <div>
                <Button type="link" style={{ padding: 0 }} onClick={() => navigate(`${prefix}/dala/leases/${r.leaseId}`)}>{r.customer || '—'}</Button>
                <div><Text type="secondary" style={{ fontSize: 12 }}>{[r.accountNumber, r.phone].filter(Boolean).join(' · ')}</Text></div>
              </div>
            ),
          },
          { title: 'Unit', key: 'unit', render: (_: any, r: any) => [r.property, r.unit].filter(Boolean).join(' · ') },
          { title: 'Lease', dataIndex: 'leaseStatus', render: (s: string) => <LeaseStatusTag status={s} /> },
          { title: 'Oldest due', dataIndex: 'oldestDue', render: (d: string) => day(d) },
          ...BUCKETS.map(([k, t]) => ({ title: t, dataIndex: k, align: 'right' as const, render: (n: number) => (n ? money(n) : '—') })),
          { title: 'Total', dataIndex: 'total', align: 'right' as const, render: (n: number) => <Text strong>{money(n)}</Text> },
          { title: 'Deposit held', dataIndex: 'depositHeld', align: 'right' as const, render: (n: number) => money(n) },
        ]}
      />
    </div>
  );
};

export default ArrearsTab;
