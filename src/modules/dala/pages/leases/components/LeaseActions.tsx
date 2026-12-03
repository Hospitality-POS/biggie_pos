import React, { useState } from 'react';
import { Dropdown, Button, Modal, Form, DatePicker, Input, InputNumber, Switch, Select, Space, Typography, Alert } from 'antd';
import type { MenuProps } from 'antd';
import { MoreOutlined, PlusOutlined, MinusCircleOutlined } from '@ant-design/icons';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import {
  activateLease,
  noticeLease,
  terminateLease,
  renewLease,
  moveOutLease,
  billLease,
  openLeaseStatementPdf,
} from '../services/lease.api';

const { Text } = Typography;

type ActionKey = 'notice' | 'renew' | 'terminate' | 'moveOut';

const money = (n?: number) => `KES ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const iso = (d: any) => (d ? dayjs(d).format('YYYY-MM-DD') : undefined);

interface LeaseActionsProps {
  lease: any;
  /** Show as a button with text instead of the "more" icon */
  asButton?: boolean;
  /** Hide "Open lease page" (when already on it) */
  hideOpen?: boolean;
  onChanged?: (lease?: any) => void;
}

/** Everything you can do to a lease after it's created: activate, notice, renew, terminate, move out, bill, statement. */
const LeaseActions: React.FC<LeaseActionsProps> = ({ lease, asButton, hideOpen, onChanged }) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [form] = Form.useForm();
  const [action, setAction] = useState<ActionKey | null>(null);
  const prefix = window.location.pathname.startsWith('/admin') ? '/admin' : '';

  const refresh = (data?: any) => {
    ['dala-leases', 'dala-lease', 'dala-leases-live', 'dala-rent-invoices', 'dala-rent-payments', 'dala-lease-statement', 'dala-units']
      .forEach((k) => queryClient.invalidateQueries([k]));
    onChanged?.(data?.data);
  };

  const run = useMutation({
    mutationFn: async ({ key, values }: { key: string; values?: any }) => {
      switch (key) {
        case 'activate': return activateLease(lease._id);
        case 'bill': return billLease(lease._id, {});
        case 'notice': return noticeLease(lease._id, { noticeDate: iso(values.noticeDate), vacateDate: iso(values.vacateDate) });
        case 'terminate': return terminateLease(lease._id, { terminationDate: iso(values.terminationDate), terminationReason: values.terminationReason });
        case 'renew': return renewLease(lease._id, { startDate: iso(values.startDate), endDate: iso(values.endDate), leaseAmount: values.leaseAmount });
        case 'moveOut': return moveOutLease(lease._id, {
          inspectionDate: iso(values.inspectionDate),
          inspectionNotes: values.inspectionNotes,
          deductions: values.deductions || [],
          settleArrears: values.settleArrears,
          refundMethod: values.refundMethod,
          refundReference: values.refundReference,
          vacateDate: iso(values.vacateDate),
        });
        default: return null;
      }
    },
    onSuccess: (data, { key }) => {
      setAction(null);
      form.resetFields();
      refresh(data);
      if (key === 'moveOut' && data?.summary) {
        const s = data.summary;
        Modal.success({
          title: 'Move-out done',
          content: (
            <div>
              <div>Deductions: {money(s.deductions)}</div>
              <div>Unpaid rent taken from deposit: {money(s.arrearsDeducted)}</div>
              <div><Text strong>Refund to tenant: {money(s.refund)}</Text></div>
            </div>
          ),
        });
      }
      if (key === 'renew' && data?.data?._id) navigate(`${prefix}/dala/leases/${data.data._id}`);
    },
  });

  const open = (key: ActionKey) => {
    form.resetFields();
    const today = dayjs();
    if (key === 'notice') form.setFieldsValue({ noticeDate: today, vacateDate: today.add(1, 'month') });
    if (key === 'terminate') form.setFieldsValue({ terminationDate: today });
    if (key === 'renew') form.setFieldsValue({
      startDate: lease.endDate ? dayjs(lease.endDate).add(1, 'day') : today,
      endDate: lease.endDate ? dayjs(lease.endDate).add(1, 'year') : today.add(1, 'year'),
      leaseAmount: lease.rentAmount,
    });
    if (key === 'moveOut') form.setFieldsValue({ inspectionDate: today, vacateDate: lease.vacateDate ? dayjs(lease.vacateDate) : today, settleArrears: true, deductions: [] });
    setAction(key);
  };

  const s = lease?.status;
  const moved = !!lease?.moveOut?.completedAt;
  const items: MenuProps['items'] = [
    !hideOpen && { key: 'open', label: 'Open lease page' },
    s === 'pending' && { key: 'activate', label: 'Activate' },
    ['active', 'notice'].includes(s) && { key: 'bill', label: 'Bill now' },
    { key: 'statement', label: 'Statement (PDF)' },
    { type: 'divider' as const },
    s === 'active' && { key: 'notice', label: 'Give notice' },
    ['active', 'notice', 'expired'].includes(s) && !lease?.depositTransferredToLeaseId && { key: 'renew', label: 'Renew' },
    ['active', 'notice', 'pending'].includes(s) && { key: 'terminate', label: 'Terminate', danger: true },
    !moved && ['active', 'notice', 'terminated', 'expired'].includes(s) && !lease?.depositTransferredToLeaseId && { key: 'moveOut', label: 'Move out & settle deposit' },
  ].filter(Boolean) as MenuProps['items'];

  const onClick: MenuProps['onClick'] = ({ key, domEvent }) => {
    domEvent.stopPropagation();
    if (key === 'open') navigate(`${prefix}/dala/leases/${lease._id}`);
    else if (key === 'statement') openLeaseStatementPdf(lease._id);
    else if (key === 'activate') Modal.confirm({ title: 'Activate this lease?', content: 'The unit is marked occupied and billing starts.', onOk: () => run.mutateAsync({ key }) });
    else if (key === 'bill') run.mutate({ key });
    else open(key as ActionKey);
  };

  const depositHeld = (lease?.depositPaid || 0) - (lease?.depositRefunded || 0) - (lease?.depositDeductions || 0);
  const titles: Record<ActionKey, string> = { notice: 'Give notice', renew: 'Renew lease', terminate: 'Terminate lease', moveOut: 'Move out' };

  return (
    <>
      <Dropdown menu={{ items, onClick }} trigger={['click']}>
        {asButton
          ? <Button loading={run.isLoading}>Actions <MoreOutlined /></Button>
          : <Button type="text" icon={<MoreOutlined />} loading={run.isLoading} onClick={(e) => e.stopPropagation()} />}
      </Dropdown>

      <Modal
        title={action ? titles[action] : ''}
        open={!!action}
        onCancel={() => setAction(null)}
        onOk={() => form.submit()}
        okText={action === 'moveOut' ? 'Complete move-out' : 'Save'}
        okButtonProps={{ danger: action === 'terminate' }}
        confirmLoading={run.isLoading}
        width={action === 'moveOut' ? 640 : 480}
        destroyOnClose
      >
        <Form form={form} layout="vertical" onFinish={(values) => action && run.mutate({ key: action, values })}>
          {action === 'notice' && (
            <>
              <Form.Item name="noticeDate" label="Notice given on"><DatePicker style={{ width: '100%' }} /></Form.Item>
              <Form.Item name="vacateDate" label="Tenant leaves on" rules={[{ required: true }]} extra="Billing stops after this date.">
                <DatePicker style={{ width: '100%' }} />
              </Form.Item>
            </>
          )}
          {action === 'terminate' && (
            <>
              <Alert type="warning" showIcon style={{ marginBottom: 12 }} message="The unit is freed and no more rent is billed. Use Move out afterwards to settle the deposit." />
              <Form.Item name="terminationDate" label="Termination date" rules={[{ required: true }]}><DatePicker style={{ width: '100%' }} /></Form.Item>
              <Form.Item name="terminationReason" label="Reason"><Input.TextArea rows={2} /></Form.Item>
            </>
          )}
          {action === 'renew' && (
            <>
              <Text type="secondary">A new lease starts with the same tenant and unit. The deposit held ({money(depositHeld)}), any credit and the M-Pesa account number move across.</Text>
              <Form.Item name="startDate" label="New start date" style={{ marginTop: 12 }}><DatePicker style={{ width: '100%' }} /></Form.Item>
              <Form.Item name="endDate" label="New end date"><DatePicker style={{ width: '100%' }} /></Form.Item>
              <Form.Item name="leaseAmount" label="Rent (KES)"><InputNumber min={0} style={{ width: '100%' }} /></Form.Item>
            </>
          )}
          {action === 'moveOut' && (
            <>
              <Alert type="info" showIcon style={{ marginBottom: 12 }} message={`Deposit held: ${money(depositHeld)}`}
                description="Deductions come out of the deposit first, then any unpaid rent (if ticked). The rest is the refund." />
              <Space style={{ width: '100%' }} size={12}>
                <Form.Item name="inspectionDate" label="Inspected on"><DatePicker /></Form.Item>
                <Form.Item name="vacateDate" label="Left on"><DatePicker /></Form.Item>
              </Space>
              <Form.Item name="inspectionNotes" label="Inspection notes"><Input.TextArea rows={2} /></Form.Item>
              <Text strong>Deductions</Text>
              <Form.List name="deductions">
                {(fields, { add, remove }) => (
                  <div style={{ marginTop: 8 }}>
                    {fields.map((f) => (
                      <Space key={f.key} align="baseline" style={{ display: 'flex' }}>
                        <Form.Item name={[f.name, 'description']} rules={[{ required: true, message: 'What for?' }]}>
                          <Input placeholder="e.g. Broken window" style={{ width: 300 }} />
                        </Form.Item>
                        <Form.Item name={[f.name, 'amount']} rules={[{ required: true, message: 'Amount' }]}>
                          <InputNumber min={0} placeholder="KES" style={{ width: 150 }} />
                        </Form.Item>
                        <MinusCircleOutlined onClick={() => remove(f.name)} />
                      </Space>
                    ))}
                    <Button type="dashed" icon={<PlusOutlined />} onClick={() => add()} style={{ marginBottom: 12 }}>Add deduction</Button>
                  </div>
                )}
              </Form.List>
              <Form.Item name="settleArrears" label="Take unpaid rent out of the deposit" valuePropName="checked"><Switch /></Form.Item>
              <Space style={{ width: '100%' }} size={12}>
                <Form.Item name="refundMethod" label="Refund paid by">
                  <Select style={{ width: 180 }} allowClear options={[
                    { value: 'mpesa', label: 'M-Pesa' }, { value: 'bank_transfer', label: 'Bank transfer' },
                    { value: 'cash', label: 'Cash' }, { value: 'cheque', label: 'Cheque' },
                  ]} />
                </Form.Item>
                <Form.Item name="refundReference" label="Reference"><Input style={{ width: 220 }} /></Form.Item>
              </Space>
            </>
          )}
        </Form>
      </Modal>
    </>
  );
};

export default LeaseActions;
