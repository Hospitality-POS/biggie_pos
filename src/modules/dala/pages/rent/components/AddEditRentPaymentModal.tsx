import React, { useEffect, useMemo } from 'react';
import { Modal, Form, Input, Select, InputNumber, Row, Col, DatePicker, Alert, Typography } from 'antd';
import { useMutation, useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { fetchLeases } from '../../leases/services/lease.api';
import { fetchRentInvoices, recordRentPayment } from '../services/rent.api';
import { getDalaShopId } from '../../../services/client';
import { leaseLabel, money, day } from './rentUi';

const { Option } = Select;
const { TextArea } = Input;
const { Text } = Typography;

interface RecordRentPaymentModalProps {
  visible: boolean;
  onCancel: () => void;
  /** Called after the payment is saved */
  onSubmit?: (payment: any) => void;
  /** Pre-select a lease (e.g. from the lease page) */
  leaseId?: string;
  /** Pre-select an invoice to settle first */
  invoice?: any;
}

/**
 * Record money received for a lease. The API settles the chosen invoice first,
 * then the oldest open invoices; anything left over becomes the tenant's
 * credit and is used on the next invoice. Deposits go to the lease deposit.
 * Payments can't be edited: reverse a wrong one and record it again.
 */
const AddEditRentPaymentModal: React.FC<RecordRentPaymentModalProps> = ({ visible, onCancel, onSubmit, leaseId, invoice }) => {
  const [form] = Form.useForm();
  const shopId = getDalaShopId();
  const selectedLeaseId = Form.useWatch('leaseId', form);
  const paymentMethod = Form.useWatch('paymentMethod', form);
  const paymentType = Form.useWatch('paymentType', form);
  const amount = Form.useWatch('amount', form);

  const { data: leasesData, isLoading: leasesLoading } = useQuery({
    queryKey: ['dala-leases-live', shopId],
    queryFn: () => fetchLeases({ shop_id: shopId, limit: 500 }),
    enabled: visible,
  });
  const leases = (leasesData?.data || []).filter((l: any) => ['active', 'notice', 'pending'].includes(l.status) || l._id === leaseId);

  const { data: openData } = useQuery({
    queryKey: ['dala-open-invoices', selectedLeaseId],
    queryFn: () => fetchRentInvoices({ leaseId: selectedLeaseId, status: 'draft,issued,partially_paid,overdue', limit: 100 }),
    enabled: visible && !!selectedLeaseId,
  });
  const openInvoices = useMemo(
    () => (openData?.data || []).filter((i: any) => i.balance > 0).sort((a: any, b: any) => dayjs(a.dueDate).diff(dayjs(b.dueDate))),
    [openData]
  );
  const owed = openInvoices.reduce((s: number, i: any) => s + (i.balance || 0), 0);
  const lease = leases.find((l: any) => l._id === selectedLeaseId);

  useEffect(() => {
    if (!visible) return;
    form.resetFields();
    form.setFieldsValue({
      leaseId: invoice?.leaseId || leaseId,
      invoiceId: invoice?._id,
      amount: invoice?.balance,
      paymentDate: dayjs(),
      paymentMethod: 'mpesa',
      paymentType: 'rent',
    });
  }, [visible, leaseId, invoice, form]);

  const mutation = useMutation({
    mutationFn: recordRentPayment,
    onSuccess: (res: any) => {
      onSubmit?.(res?.data);
      onCancel();
    },
  });

  const handleOk = async () => {
    const v = await form.validateFields();
    mutation.mutate({
      ...v,
      shop_id: shopId,
      paymentDate: v.paymentDate.toISOString(),
      invoiceId: v.paymentType === 'deposit' ? undefined : v.invoiceId,
    });
  };

  const surplus = paymentType !== 'deposit' && amount > owed ? amount - owed : 0;

  return (
    <Modal
      title="Record payment"
      open={visible}
      onCancel={onCancel}
      onOk={handleOk}
      okText="Record payment"
      confirmLoading={mutation.isLoading}
      width={680}
      destroyOnClose
    >
      <Form form={form} layout="vertical">
        <Form.Item name="leaseId" label="Lease" rules={[{ required: true, message: 'Pick the lease this payment is for' }]}>
          <Select
            showSearch
            loading={leasesLoading}
            placeholder="Search by account, tenant, unit or property"
            optionFilterProp="label"
            options={leases.map((l: any) => ({ value: l._id, label: leaseLabel(l) || l._id }))}
            onChange={() => form.setFieldsValue({ invoiceId: undefined })}
          />
        </Form.Item>

        {lease && (
          <Alert
            style={{ marginBottom: 16 }}
            type={owed > 0 ? 'warning' : 'info'}
            showIcon
            message={
              <span>
                Owed: <Text strong>{money(owed)}</Text> on {openInvoices.length} open invoice(s)
                {lease.creditBalance > 0 && <> · Credit on account: <Text strong>{money(lease.creditBalance)}</Text></>}
                {lease.depositAmount > 0 && <> · Deposit paid {money(lease.depositPaid)} of {money(lease.depositAmount)}</>}
              </span>
            }
          />
        )}

        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="paymentType" label="Payment for" rules={[{ required: true }]}>
              <Select>
                <Option value="rent">Rent and charges</Option>
                <Option value="deposit">Deposit</Option>
                <Option value="advance">Advance (credit for future rent)</Option>
              </Select>
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item
              name="invoiceId"
              label="Settle this invoice first"
              tooltip="Optional. Without one, the payment clears the oldest invoices first."
            >
              <Select allowClear placeholder="Oldest first" disabled={paymentType === 'deposit' || !selectedLeaseId}>
                {openInvoices.map((i: any) => (
                  <Option key={i._id} value={i._id}>
                    {i.invoiceNumber} · due {day(i.dueDate)} · {money(i.balance)}
                  </Option>
                ))}
              </Select>
            </Form.Item>
          </Col>
        </Row>

        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="amount" label="Amount (KES)" rules={[{ required: true, message: 'Enter the amount' }]}>
              <InputNumber min={1} style={{ width: '100%' }} formatter={(v) => `${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',')} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="paymentDate" label="Date received" rules={[{ required: true }]}>
              <DatePicker style={{ width: '100%' }} disabledDate={(d) => d && d.isAfter(dayjs().endOf('day'))} />
            </Form.Item>
          </Col>
        </Row>

        {surplus > 0 && (
          <Alert style={{ marginBottom: 16 }} type="info" showIcon message={`${money(surplus)} more than is owed. It will be kept as credit and used on the next invoice.`} />
        )}

        <Row gutter={16}>
          <Col span={12}>
            <Form.Item name="paymentMethod" label="Method" rules={[{ required: true }]}>
              <Select>
                <Option value="mpesa">M-Pesa</Option>
                <Option value="cash">Cash</Option>
                <Option value="bank_transfer">Bank transfer</Option>
                <Option value="cheque">Cheque</Option>
                <Option value="card">Card</Option>
                <Option value="other">Other</Option>
              </Select>
            </Form.Item>
          </Col>
          <Col span={12}>
            {paymentMethod === 'mpesa' && (
              <Form.Item name="mpesaCode" label="M-Pesa code" rules={[{ required: true, message: 'Enter the M-Pesa transaction code' }]} normalize={(v) => v?.toUpperCase().trim()}>
                <Input placeholder="e.g. SFL2XXXXXX" maxLength={20} />
              </Form.Item>
            )}
            {paymentMethod === 'bank_transfer' && (
              <Form.Item name="bankReference" label="Bank reference">
                <Input />
              </Form.Item>
            )}
            {paymentMethod === 'cheque' && (
              <Form.Item name="chequeNumber" label="Cheque number">
                <Input />
              </Form.Item>
            )}
          </Col>
        </Row>

        <Form.Item name="notes" label="Notes">
          <TextArea rows={2} />
        </Form.Item>
      </Form>
    </Modal>
  );
};

export default AddEditRentPaymentModal;
