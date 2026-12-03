import React, { useState } from 'react';
import { Button, Space, Tabs, Typography } from 'antd';
import { PlusOutlined, SettingOutlined } from '@ant-design/icons';
import { useSearchParams } from 'react-router-dom';
import { getDalaShopId } from '../../services/client';
import {
  AddEditRentPaymentModal,
  InvoicesTable,
  PaymentsTable,
  MpesaInboxTab,
  MeterReadingsTab,
  ArrearsTab,
  RentSettingsDrawer,
} from './components';

const { Title, Text } = Typography;

const TABS = ['invoices', 'payments', 'mpesa', 'meters', 'arrears'];

/** Rent: invoices, payments, unmatched paybill payments, meter readings and arrears. */
const RentCollection: React.FC = () => {
  const shopId = getDalaShopId();
  const [params, setParams] = useSearchParams();
  const tab = TABS.includes(params.get('tab') || '') ? (params.get('tab') as string) : 'invoices';
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  if (!shopId) {
    return <div style={{ padding: 24 }}><Text type="secondary">Pick a branch first.</Text></div>;
  }

  return (
    <div style={{ padding: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 8 }}>
        <div>
          <Title level={2} style={{ margin: 0 }}>Rent</Title>
          <Text type="secondary">Invoices, payments and arrears for every lease</Text>
        </div>
        <Space>
          <Button icon={<SettingOutlined />} onClick={() => setSettingsOpen(true)}>Settings</Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setPaymentOpen(true)}>Record payment</Button>
        </Space>
      </div>

      <Tabs
        activeKey={tab}
        onChange={(k) => setParams({ tab: k }, { replace: true })}
        destroyInactiveTabPane
        items={[
          { key: 'invoices', label: 'Invoices', children: <InvoicesTable shopId={shopId} /> },
          { key: 'payments', label: 'Payments', children: <PaymentsTable shopId={shopId} /> },
          { key: 'mpesa', label: 'M-Pesa inbox', children: <MpesaInboxTab shopId={shopId} /> },
          { key: 'meters', label: 'Meter readings', children: <MeterReadingsTab shopId={shopId} /> },
          { key: 'arrears', label: 'Arrears', children: <ArrearsTab shopId={shopId} /> },
        ]}
      />

      <AddEditRentPaymentModal visible={paymentOpen} onCancel={() => setPaymentOpen(false)} onSubmit={() => setPaymentOpen(false)} />
      <RentSettingsDrawer shopId={shopId} open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
};

export default RentCollection;
