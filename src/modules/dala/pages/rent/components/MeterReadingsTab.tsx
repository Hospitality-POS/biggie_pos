import React, { useEffect, useState } from 'react';
import { Table, Button, Modal, Form, Select, InputNumber, DatePicker, Input, Row, Col, Tag, Space, Typography, Popconfirm } from 'antd';
import { PlusOutlined, DeleteOutlined } from '@ant-design/icons';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { fetchMeterReadings, fetchLastMeterReading, createMeterReading, deleteMeterReading } from '../services/rent.api';
import { fetchLeases } from '../../leases/services/lease.api';
import { money, day, leaseLabel } from './rentUi';

const { Text } = Typography;

/**
 * Utility meter readings. Each unbilled reading is added to the lease's next
 * rent invoice as a water/electricity/gas line, then shows as billed.
 */
const MeterReadingsTab: React.FC<{ shopId: string; leaseId?: string }> = ({ shopId, leaseId }) => {
  const queryClient = useQueryClient();
  const [form] = Form.useForm();
  const [open, setOpen] = useState(false);
  const [billed, setBilled] = useState<string | undefined>();
  const formLease = Form.useWatch('leaseId', form);
  const formUtility = Form.useWatch('utility', form);
  const current = Form.useWatch('currentReading', form);
  const previous = Form.useWatch('previousReading', form);
  const rate = Form.useWatch('rate', form);
  const fixed = Form.useWatch('fixedCharge', form);

  const params = { shop_id: leaseId ? undefined : shopId, leaseId, billed, limit: 200 };
  const { data, isLoading } = useQuery({ queryKey: ['dala-meter-readings', params], queryFn: () => fetchMeterReadings(params) });
  const { data: leasesData } = useQuery({
    queryKey: ['dala-leases-live', shopId],
    queryFn: () => fetchLeases({ shop_id: shopId, limit: 500 }),
    enabled: open && !leaseId,
  });
  const leases = (leasesData?.data || []).filter((l: any) => ['active', 'notice'].includes(l.status));

  // Start from the meter's last reading
  useEffect(() => {
    const id = leaseId || formLease;
    if (!open || !id || !formUtility) return;
    fetchLastMeterReading(id, formUtility).then((last) => {
      form.setFieldsValue({ previousReading: last ? last.currentReading : 0, ...(last ? { rate: last.rate, fixedCharge: last.fixedCharge } : {}) });
    }).catch(() => undefined);
  }, [open, leaseId, formLease, formUtility, form]);

  const create = useMutation({
    mutationFn: createMeterReading,
    onSuccess: () => {
      setOpen(false);
      form.resetFields();
      queryClient.invalidateQueries(['dala-meter-readings']);
    },
  });
  const remove = useMutation({
    mutationFn: deleteMeterReading,
    onSuccess: () => queryClient.invalidateQueries(['dala-meter-readings']),
  });

  const units = Math.max(0, (Number(current) || 0) - (Number(previous) || 0));
  const preview = units * (Number(rate) || 0) + (Number(fixed) || 0);

  return (
    <div>
      <Row justify="space-between" style={{ marginBottom: 12 }}>
        <Col>
          <Select allowClear placeholder="All readings" style={{ width: 180 }} value={billed} onChange={setBilled}
            options={[{ value: 'false', label: 'Not billed yet' }, { value: 'true', label: 'Billed' }]} />
        </Col>
        <Col>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => { form.resetFields(); form.setFieldsValue({ leaseId, utility: 'water', readingDate: dayjs() }); setOpen(true); }}>
            Add reading
          </Button>
        </Col>
      </Row>
      <Table
        rowKey="_id"
        size={leaseId ? 'small' : 'middle'}
        loading={isLoading}
        dataSource={data?.data || []}
        pagination={{ pageSize: 20 }}
        columns={[
          { title: 'Date', dataIndex: 'readingDate', render: (d: string) => day(d) },
          !leaseId && { title: 'Unit', key: 'unit', render: (_: any, r: any) => [r.property?.name, r.unit?.unitNumber].filter(Boolean).join(' · ') },
          { title: 'Utility', dataIndex: 'utility', render: (u: string) => <Tag>{u}</Tag> },
          { title: 'Reading', key: 'reading', render: (_: any, r: any) => `${r.previousReading} → ${r.currentReading}` },
          { title: 'Units', dataIndex: 'unitsConsumed' },
          { title: 'Amount', dataIndex: 'amount', align: 'right' as const, render: (n: number) => money(n) },
          { title: 'Billed', dataIndex: 'billed', render: (b: boolean) => (b ? <Tag color="green">On invoice</Tag> : <Tag>Next invoice</Tag>) },
          {
            title: '',
            key: 'actions',
            render: (_: any, r: any) => !r.billed && (
              <Popconfirm title="Delete this reading?" onConfirm={() => remove.mutate(r._id)}>
                <Button type="text" danger icon={<DeleteOutlined />} />
              </Popconfirm>
            ),
          },
        ].filter(Boolean) as any}
      />

      <Modal title="Add meter reading" open={open} onCancel={() => setOpen(false)} onOk={() => form.submit()} confirmLoading={create.isLoading} okText="Save reading">
        <Form
          form={form}
          layout="vertical"
          onFinish={(v) => create.mutate({ ...v, leaseId: leaseId || v.leaseId, readingDate: v.readingDate?.toISOString() })}
        >
          {!leaseId && (
            <Form.Item name="leaseId" label="Lease" rules={[{ required: true }]}>
              <Select showSearch optionFilterProp="label" options={leases.map((l: any) => ({ value: l._id, label: leaseLabel(l) || l._id }))} />
            </Form.Item>
          )}
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item name="utility" label="Utility" rules={[{ required: true }]}>
                <Select options={[{ value: 'water', label: 'Water' }, { value: 'electricity', label: 'Electricity' }, { value: 'gas', label: 'Gas' }]} />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="readingDate" label="Date read" rules={[{ required: true }]}>
                <DatePicker style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="previousReading" label="Previous reading" tooltip="Filled from the meter's last reading">
                <InputNumber min={0} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item
                name="currentReading"
                label="Current reading"
                rules={[
                  { required: true },
                  { validator: (_, v) => (v === undefined || v >= (form.getFieldValue('previousReading') || 0) ? Promise.resolve() : Promise.reject(new Error('Lower than the previous reading'))) },
                ]}
              >
                <InputNumber min={0} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="rate" label="Rate per unit (KES)" rules={[{ required: true }]}>
                <InputNumber min={0} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="fixedCharge" label="Fixed charge (KES)">
                <InputNumber min={0} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="notes" label="Notes">
            <Input />
          </Form.Item>
          <Space>
            <Text type="secondary">{units} units</Text>
            <Text strong>{money(preview)} on the next invoice</Text>
          </Space>
        </Form>
      </Modal>
    </div>
  );
};

export default MeterReadingsTab;
