import React, { useState } from 'react';
import { Select, DatePicker, Space, Card, Row, Col, Statistic, Table, Typography, Empty, Descriptions } from 'antd';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useDalaProperties } from '@dala/hooks/useDalaQueries';
import { fetchOwnerStatement } from '../../rent/services/rent.api';

const { Text } = Typography;
const { RangePicker } = DatePicker;
const money = (n?: number) => `KES ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

/** What was collected for a landlord's property, less the management fee and repairs: the amount to remit. */
const OwnerStatement: React.FC = () => {
  const { data: properties } = useDalaProperties();
  const [propertyId, setPropertyId] = useState<string | undefined>();
  const [range, setRange] = useState<[dayjs.Dayjs, dayjs.Dayjs]>([dayjs().startOf('month'), dayjs().endOf('month')]);
  const params = { property_id: propertyId as string, startDate: range?.[0]?.format('YYYY-MM-DD'), endDate: range?.[1]?.format('YYYY-MM-DD') };
  const { data, isFetching } = useQuery({
    queryKey: ['dala-owner-statement', params],
    queryFn: () => fetchOwnerStatement(params),
    enabled: !!propertyId,
  });
  const st = data?.data;
  const owner = st?.property?.owner || {};

  return (
    <div>
      <Space wrap style={{ marginBottom: 16 }}>
        <Select
          showSearch
          optionFilterProp="label"
          placeholder="Pick a property"
          style={{ width: 280 }}
          value={propertyId}
          onChange={setPropertyId}
          options={(properties || []).map((p: any) => ({ value: p._id, label: p.name }))}
        />
        <RangePicker value={range} onChange={(v) => v && setRange(v as any)} allowClear={false} />
      </Space>

      {!propertyId ? <Empty description="Pick a property to see what's due to its owner" /> : (
        <>
          <Descriptions size="small" column={{ xs: 1, md: 3 }} style={{ marginBottom: 16 }}>
            <Descriptions.Item label="Owner">{owner.name || <Text type="secondary">Not set — add it on the property</Text>}</Descriptions.Item>
            <Descriptions.Item label="Phone">{owner.phone || '—'}</Descriptions.Item>
            <Descriptions.Item label="Pay to">{[owner.bankName, owner.bankAccount].filter(Boolean).join(' ') || owner.mpesaNumber || '—'}</Descriptions.Item>
          </Descriptions>
          <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
            <Col xs={12} md={6}><Card size="small" loading={isFetching}><Statistic title="Rent collected" value={st?.summary?.collected || 0} prefix="KES" /></Card></Col>
            <Col xs={12} md={6}><Card size="small" loading={isFetching}><Statistic title={`Management fee (${st?.property?.managementFeePercent || 0}%)`} value={st?.summary?.managementFee || 0} prefix="KES" /></Card></Col>
            <Col xs={12} md={6}><Card size="small" loading={isFetching}><Statistic title="Repairs & maintenance" value={st?.summary?.maintenance || 0} prefix="KES" /></Card></Col>
            <Col xs={12} md={6}><Card size="small" loading={isFetching}><Statistic title="Due to owner" value={st?.summary?.dueToOwner || 0} prefix="KES" valueStyle={{ color: '#389e0d' }} /></Card></Col>
          </Row>
          <Text strong>Collections</Text>
          <Table
            size="small"
            rowKey={(r: any) => `${r.receiptNumber}-${r.date}`}
            loading={isFetching}
            dataSource={st?.collections || []}
            pagination={{ pageSize: 20 }}
            style={{ marginBottom: 16 }}
            columns={[
              { title: 'Date', dataIndex: 'date', render: (d: string) => dayjs(d).format('DD MMM YYYY') },
              { title: 'Receipt', dataIndex: 'receiptNumber' },
              { title: 'Unit', dataIndex: 'unit' },
              { title: 'Method', dataIndex: 'method' },
              { title: 'Reference', dataIndex: 'reference' },
              { title: 'Amount', dataIndex: 'amount', align: 'right' as const, render: (n: number) => money(n) },
            ]}
          />
          <Text strong>Repairs & maintenance</Text>
          <Table
            size="small"
            rowKey={(r: any) => `${r.ticket}-${r.date}-${r.amount}`}
            loading={isFetching}
            dataSource={st?.expenses || []}
            pagination={false}
            columns={[
              { title: 'Date', dataIndex: 'date', render: (d: string) => dayjs(d).format('DD MMM YYYY') },
              { title: 'Ticket', dataIndex: 'ticket' },
              { title: 'Description', dataIndex: 'description' },
              { title: 'Vendor', dataIndex: 'vendor' },
              { title: 'Amount', dataIndex: 'amount', align: 'right' as const, render: (n: number) => money(n) },
            ]}
          />
        </>
      )}
    </div>
  );
};

export default OwnerStatement;
