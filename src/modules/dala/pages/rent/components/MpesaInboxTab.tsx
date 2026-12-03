import React, { useState } from 'react';
import { Table, Button, Select, Modal, Space, Typography, Alert, Segmented } from 'antd';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { fetchMpesaInbox, assignMpesaPayment } from '../services/rent.api';
import { fetchLeases } from '../../leases/services/lease.api';
import { money, leaseLabel } from './rentUi';

const { Text } = Typography;

/**
 * Paybill payments Daraja sent that couldn't be matched to a lease by account
 * number, unit number or phone. Assign each to the right lease (or ignore it).
 */
const MpesaInboxTab: React.FC<{ shopId: string }> = ({ shopId }) => {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<string>('unmatched');
  const [assigning, setAssigning] = useState<any>(null);
  const [leaseId, setLeaseId] = useState<string | undefined>();

  const { data, isLoading } = useQuery({
    queryKey: ['dala-mpesa-inbox', shopId, status],
    queryFn: () => fetchMpesaInbox({ shop_id: shopId, status, limit: 100 }),
    enabled: !!shopId,
  });
  const { data: leasesData } = useQuery({
    queryKey: ['dala-leases-live', shopId],
    queryFn: () => fetchLeases({ shop_id: shopId, limit: 500 }),
    enabled: !!assigning,
  });
  const leases = (leasesData?.data || []).filter((l: any) => ['active', 'notice'].includes(l.status));

  const assign = useMutation({
    mutationFn: ({ id, body }: { id: string; body: any }) => assignMpesaPayment(id, body),
    onSuccess: () => {
      setAssigning(null);
      setLeaseId(undefined);
      ['dala-mpesa-inbox', 'dala-rent-payments', 'dala-rent-invoices', 'dala-leases'].forEach((k) => queryClient.invalidateQueries([k]));
    },
  });

  return (
    <div>
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message="Paybill payments are matched automatically when the tenant uses their lease account number (shown on each lease) as the M-Pesa account. Payments that couldn't be matched wait here."
      />
      <Segmented
        style={{ marginBottom: 12 }}
        value={status}
        onChange={(v) => setStatus(v as string)}
        options={[{ value: 'unmatched', label: 'Unmatched' }, { value: 'matched', label: 'Matched' }, { value: 'ignored', label: 'Ignored' }]}
      />
      <Table
        rowKey="_id"
        loading={isLoading}
        dataSource={data?.data || []}
        pagination={{ pageSize: 20 }}
        columns={[
          { title: 'Received', dataIndex: 'transTime', render: (d: string) => (d ? dayjs(d).format('DD MMM YYYY HH:mm') : '—') },
          { title: 'Code', dataIndex: 'transId', render: (c: string) => <Text strong>{c}</Text> },
          { title: 'Amount', dataIndex: 'amount', align: 'right' as const, render: (n: number) => money(n) },
          { title: 'Account entered', dataIndex: 'billRefNumber', render: (r: string) => r || '—' },
          { title: 'Payer', key: 'payer', render: (_: any, r: any) => [r.payerName, r.msisdn].filter(Boolean).join(' · ') || '—' },
          status === 'matched'
            ? { title: 'Matched by', dataIndex: 'matchedBy' }
            : {
              title: '',
              key: 'actions',
              render: (_: any, r: any) => status === 'unmatched' && (
                <Space>
                  <Button size="small" type="primary" onClick={() => setAssigning(r)}>Assign to lease</Button>
                  <Button size="small" onClick={() => assign.mutate({ id: r._id, body: { ignore: true } })}>Ignore</Button>
                </Space>
              ),
            },
        ]}
      />

      <Modal
        title={assigning ? `Assign ${assigning.transId} (${money(assigning.amount)})` : ''}
        open={!!assigning}
        onCancel={() => { setAssigning(null); setLeaseId(undefined); }}
        okText="Assign"
        okButtonProps={{ disabled: !leaseId }}
        confirmLoading={assign.isLoading}
        onOk={() => assign.mutate({ id: assigning._id, body: { leaseId } })}
      >
        <p>Account entered: <Text strong>{assigning?.billRefNumber || '—'}</Text></p>
        <Select
          showSearch
          style={{ width: '100%' }}
          placeholder="Pick the lease"
          optionFilterProp="label"
          value={leaseId}
          onChange={setLeaseId}
          options={leases.map((l: any) => ({ value: l._id, label: leaseLabel(l) || l._id }))}
        />
      </Modal>
    </div>
  );
};

export default MpesaInboxTab;
