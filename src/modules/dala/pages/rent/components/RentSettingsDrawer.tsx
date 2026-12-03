import React, { useEffect } from 'react';
import { Drawer, Form, Switch, InputNumber, Select, Input, Button, Divider, Typography, Alert, Space, Row, Col, Popconfirm } from 'antd';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { fetchRentSettings, updateRentSettings } from '../services/rent.api';

const { Text, Paragraph } = Typography;

/** Branch-level rent settings: automatic billing, late fees, SMS reminders, paybill and ledger. */
const RentSettingsDrawer: React.FC<{ shopId: string; open: boolean; onClose: () => void }> = ({ shopId, open, onClose }) => {
  const [form] = Form.useForm();
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['dala-rent-settings', shopId],
    queryFn: () => fetchRentSettings(shopId),
    enabled: open && !!shopId,
  });
  const lateFeeType = Form.useWatch(['lateFee', 'type'], form);

  useEffect(() => {
    if (data?.data) form.setFieldsValue(data.data);
  }, [data, form]);

  const save = useMutation({
    mutationFn: (body: any) => updateRentSettings({ ...body, shop_id: shopId }),
    onSuccess: () => queryClient.invalidateQueries(['dala-rent-settings', shopId]),
  });

  const c2b = data?.c2b;

  return (
    <Drawer
      title="Rent settings"
      width={560}
      open={open}
      onClose={onClose}
      extra={<Button type="primary" loading={save.isLoading} onClick={() => form.submit()}>Save</Button>}
    >
      <Form form={form} layout="vertical" disabled={isLoading} onFinish={(v) => save.mutate(v)}>
        <Divider orientation="left" plain>Billing</Divider>
        <Form.Item name="autoInvoice" label="Create rent invoices automatically" valuePropName="checked"
          extra="Runs every morning at 06:00 for active leases.">
          <Switch />
        </Form.Item>
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item name="invoiceLeadDays" label="Days before the period starts">
              <InputNumber min={0} max={31} style={{ width: '100%' }} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="autoIssue" label="Issue straight away (not draft)" valuePropName="checked">
              <Switch />
            </Form.Item>
          </Col>
        </Row>
        <Form.Item name="prorate" label="Prorate the first and last month" valuePropName="checked">
          <Switch />
        </Form.Item>

        <Divider orientation="left" plain>Late fees</Divider>
        <Row gutter={12}>
          <Col span={8}>
            <Form.Item name={['lateFee', 'type']} label="Type">
              <Select options={[{ value: 'none', label: 'None' }, { value: 'fixed', label: 'Fixed amount' }, { value: 'percentage', label: '% of balance' }]} />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item name={['lateFee', 'value']} label={lateFeeType === 'percentage' ? 'Percent' : 'Amount (KES)'}>
              <InputNumber min={0} style={{ width: '100%' }} disabled={lateFeeType === 'none'} />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item name={['lateFee', 'graceDays']} label="Grace days">
              <InputNumber min={0} style={{ width: '100%' }} disabled={lateFeeType === 'none'} />
            </Form.Item>
          </Col>
        </Row>

        <Divider orientation="left" plain>SMS reminders</Divider>
        <Form.Item name={['reminders', 'enabled']} label="Send rent SMS to tenants" valuePropName="checked"
          extra="Uses the branch's default SMS sender.">
          <Switch />
        </Form.Item>
        <Row gutter={12}>
          <Col span={8}>
            <Form.Item name={['reminders', 'onIssue']} label="When issued" valuePropName="checked"><Switch /></Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item name={['reminders', 'daysBeforeDue']} label="Days before due"><InputNumber min={0} style={{ width: '100%' }} /></Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item name={['reminders', 'daysAfterDue']} label="Days after due"><InputNumber min={0} style={{ width: '100%' }} /></Form.Item>
          </Col>
        </Row>

        <Divider orientation="left" plain>M-Pesa paybill</Divider>
        <Form.Item name={['mpesa', 'shortCode']} label="Paybill number">
          <Input placeholder="e.g. 400200" />
        </Form.Item>
        {c2b ? (
          <Alert
            type="success"
            message="Register these URLs for the paybill on Daraja (C2B Register URL)"
            description={(
              <div>
                <Text type="secondary">Confirmation URL</Text>
                <Paragraph copyable style={{ fontSize: 12, wordBreak: 'break-all' }}>{c2b.confirmationUrl}</Paragraph>
                <Text type="secondary">Validation URL</Text>
                <Paragraph copyable style={{ fontSize: 12, wordBreak: 'break-all' }}>{c2b.validationUrl}</Paragraph>
                <Popconfirm title="The old URLs stop working. Re-register the new ones on Daraja." onConfirm={() => save.mutate({ rotateC2bKey: true })}>
                  <Button size="small">Change key</Button>
                </Popconfirm>
              </div>
            )}
          />
        ) : (
          <Space direction="vertical">
            <Text type="secondary">Get the callback URLs to receive paybill payments automatically.</Text>
            <Button onClick={() => save.mutate({ generateC2bKey: true })} loading={save.isLoading}>Generate callback URLs</Button>
          </Space>
        )}

        <Divider orientation="left" plain>Accounting</Divider>
        <Form.Item name="postToLedger" label="Post rent, property sales and maintenance to the general ledger" valuePropName="checked"
          extra="Only when Pesa (accounting) is on. Rent and sales go to income, repairs to expenses.">
          <Switch />
        </Form.Item>
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item name="rentIncomeAccountCode" label="Rent income account"><Input /></Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="depositLiabilityAccountCode" label="Deposits held account"><Input /></Form.Item>
          </Col>
        </Row>
      </Form>
    </Drawer>
  );
};

export default RentSettingsDrawer;
