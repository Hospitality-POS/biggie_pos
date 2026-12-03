import React, { useState } from 'react';
import { Table, Button, Space, Tag, Input, Select, Card, Row, Col, Typography, Modal, message, Tooltip, Statistic } from 'antd';
import { EyeOutlined, DeleteOutlined, ReloadOutlined, HomeOutlined, PlusOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { fetchUnits, deleteUnit } from '@services/dala';
import { useDalaProperties } from '@dala/hooks/useDalaQueries';
import { getDalaShopId } from '../../services/client';

const { Title, Text } = Typography;

const STATUS_COLORS: Record<string, string> = {
  available: 'green', vacant: 'green', occupied: 'blue', reserved: 'orange', sold: 'purple', under_construction: 'default',
};
const label = (s?: string) => (s ? s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : '—');
const money = (n?: number) => `KES ${Number(n || 0).toLocaleString()}`;

const UnitsList: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const prefix = window.location.pathname.startsWith('/admin') ? '/admin' : '';
  const shopId = prefix ? undefined : getDalaShopId() || undefined;
  const properties = useDalaProperties();

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<string | undefined>();
  const [propertyId, setPropertyId] = useState<string | undefined>();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const params = {
    shop_id: shopId,
    property_id: propertyId,
    status,
    search: search || undefined,
    page,
    limit: pageSize,
    withProperty: true,
  };
  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['dala-units', params],
    queryFn: () => fetchUnits(params),
    keepPreviousData: true,
  });
  const units = data?.data || [];

  const remove = useMutation({
    mutationFn: deleteUnit,
    onSuccess: () => {
      message.success('Unit deleted');
      queryClient.invalidateQueries(['dala-units']);
    },
    onError: (error: any) => message.error(error?.response?.data?.message || 'Failed to delete unit'),
  });

  const askDelete = (u: any) => Modal.confirm({
    title: `Delete unit ${u.unitNumber || u.name}?`,
    content: 'This cannot be undone.',
    okText: 'Delete',
    okType: 'danger',
    onOk: () => remove.mutateAsync(u._id),
  });

  const columns = [
    {
      title: 'Unit',
      key: 'unit',
      render: (_: any, u: any) => (
        <Space>
          <HomeOutlined />
          <div>
            <Text strong>{u.unitNumber || u.name}</Text>
            {u.unitNumber && u.name && u.name !== u.unitNumber && <div><Text type="secondary" style={{ fontSize: 12 }}>{u.name}</Text></div>}
          </div>
        </Space>
      ),
    },
    {
      title: 'Property',
      key: 'property',
      render: (_: any, u: any) => (u.property
        ? <Button type="link" style={{ padding: 0 }} onClick={() => navigate(`${prefix}/dala/properties/${u.propertyId}`)}>{u.property.name}</Button>
        : '—'),
    },
    { title: 'Block / floor', key: 'loc', render: (_: any, u: any) => [u.blockDetails?.name, u.floorDetails?.name].filter(Boolean).join(' · ') || '—' },
    { title: 'Type', dataIndex: 'unitType', render: (t: string) => label(t) },
    { title: 'Area', dataIndex: 'areaSqm', render: (a: number, u: any) => (a ? `${a} ${u.areaUnit || 'sqm'}` : '—') },
    {
      title: 'Price / rent',
      key: 'price',
      align: 'right' as const,
      render: (_: any, u: any) => (u.monthlyRent
        ? <span>{money(u.monthlyRent)}<Text type="secondary"> /mo</Text></span>
        : money(u.listPrice || u.pricing?.basePrice)),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      render: (s: string, u: any) => (
        <Space size={4}>
          <Tag color={STATUS_COLORS[s] || 'default'}>{label(s)}</Tag>
          {u.totalUnits > 1 && <Text type="secondary" style={{ fontSize: 12 }}>{u.availableUnits}/{u.totalUnits} free</Text>}
        </Space>
      ),
    },
    {
      title: '',
      key: 'actions',
      width: 90,
      render: (_: any, u: any) => (
        <Space size={0}>
          <Tooltip title="Open"><Button type="text" icon={<EyeOutlined />} onClick={() => navigate(`${prefix}/dala/units/${u._id}`)} /></Tooltip>
          <Tooltip title="Delete"><Button type="text" danger icon={<DeleteOutlined />} onClick={() => askDelete(u)} /></Tooltip>
        </Space>
      ),
    },
  ];

  const pageStats = units.reduce((acc: Record<string, number>, u: any) => {
    acc[u.status] = (acc[u.status] || 0) + 1;
    return acc;
  }, {});

  return (
    <div style={{ padding: 24 }}>
      <Row justify="space-between" align="middle" style={{ marginBottom: 16 }} gutter={[12, 12]}>
        <Col>
          <Title level={2} style={{ margin: 0 }}>Units</Title>
          <Text type="secondary">Every unit and plot across your properties</Text>
        </Col>
        <Col>
          <Space>
            <Button icon={<ReloadOutlined />} onClick={() => refetch()} loading={isFetching} />
            <Tooltip title="Units are added from the property">
              <Button type="primary" icon={<PlusOutlined />} onClick={() => navigate(`${prefix}/dala/properties`)}>Add units</Button>
            </Tooltip>
          </Space>
        </Col>
      </Row>

      <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
        <Col xs={12} md={6}><Card size="small"><Statistic title="Units" value={data?.pagination?.total || 0} /></Card></Col>
        <Col xs={12} md={6}><Card size="small"><Statistic title="Occupied (this page)" value={pageStats.occupied || 0} /></Card></Col>
        <Col xs={12} md={6}><Card size="small"><Statistic title="Free (this page)" value={(pageStats.available || 0) + (pageStats.vacant || 0)} /></Card></Col>
        <Col xs={12} md={6}><Card size="small"><Statistic title="Sold / reserved (this page)" value={(pageStats.sold || 0) + (pageStats.reserved || 0)} /></Card></Col>
      </Row>

      <Card>
        <Row gutter={[12, 12]} style={{ marginBottom: 12 }}>
          <Col xs={24} md={8}>
            <Input.Search allowClear placeholder="Unit number, name or occupant" onSearch={(v) => { setSearch(v.trim()); setPage(1); }} />
          </Col>
          <Col xs={12} md={8}>
            <Select allowClear showSearch optionFilterProp="label" placeholder="All properties" style={{ width: '100%' }} value={propertyId}
              onChange={(v) => { setPropertyId(v); setPage(1); }}
              options={(properties || []).map((p: any) => ({ value: p._id, label: p.name }))} />
          </Col>
          <Col xs={12} md={8}>
            <Select allowClear placeholder="Any status" style={{ width: '100%' }} value={status}
              onChange={(v) => { setStatus(v); setPage(1); }}
              options={['available', 'vacant', 'occupied', 'reserved', 'sold', 'under_construction'].map((s) => ({ value: s, label: label(s) }))} />
          </Col>
        </Row>
        <Table
          rowKey="_id"
          loading={isLoading}
          columns={columns}
          dataSource={units}
          scroll={{ x: 900 }}
          onRow={(u: any) => ({ onDoubleClick: () => navigate(`${prefix}/dala/units/${u._id}`) })}
          pagination={{
            current: page,
            pageSize,
            total: data?.pagination?.total || 0,
            showSizeChanger: true,
            showTotal: (t) => `${t} units`,
            onChange: (p, s) => { setPage(p); setPageSize(s); },
          }}
        />
      </Card>
    </div>
  );
};

export default UnitsList;
