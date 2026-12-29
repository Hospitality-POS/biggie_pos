import React, { useEffect, useState } from "react";
import { Alert, Button, InputNumber, Space, Spin, Switch, Typography, message } from "antd";
import { ProCard } from "@ant-design/pro-components";
import { CarOutlined } from "@ant-design/icons";
import { useQueryClient } from "@tanstack/react-query";
import { DISPATCH_CONFIG_QUERY_KEY } from "@hooks/useDispatchConfig";
import { fetchSystemSetupDetailsById, updateSystemSetup } from "../../../services/systemsetup";
import { THEME_C } from "../../../utils/getPrimaryColor";

const { Text } = Typography;

interface DispatchSettingsState {
  ambulance_enabled: boolean;
  delivery_enabled: boolean;
  ambulance_accept_seconds: number;
  delivery_accept_seconds: number;
  offer_others: boolean;
}

// Mirrors the API defaults
const DEFAULTS: DispatchSettingsState = {
  ambulance_enabled: false,
  delivery_enabled: false,
  ambulance_accept_seconds: 60,
  delivery_accept_seconds: 300,
  offer_others: true,
};

const Row: React.FC<{ title: string; description: string; children: React.ReactNode }> = ({ title, description, children }) => (
  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12, padding: "14px 0", borderBottom: "1px solid #eef2f7" }}>
    <div style={{ flex: "1 1 260px" }}>
      <Text strong style={{ display: "block" }}>{title}</Text>
      <Text style={{ fontSize: 12.5, color: THEME_C.subText }}>{description}</Text>
    </div>
    {children}
  </div>
);

const DispatchSettings: React.FC = () => {
  const queryClient = useQueryClient();
  const [settings, setSettings] = useState<DispatchSettingsState>(DEFAULTS);
  const [draft, setDraft] = useState<DispatchSettingsState>(DEFAULTS);
  const [systemSettingsId, setSystemSettingsId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const data = await fetchSystemSetupDetailsById(true);
        const next = { ...DEFAULTS, ...(data?.dispatch_settings ?? {}) };
        setSystemSettingsId(data?._id || null);
        setSettings(next);
        setDraft(next);
      } catch {
        message.error("Couldn't load the Dispatch settings");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const save = async (patch: Partial<DispatchSettingsState>, done: string) => {
    if (!systemSettingsId) {
      message.error("System settings not found");
      return;
    }
    setSaving(Object.keys(patch)[0]);
    try {
      // updateSystemSetup shows its own error and returns undefined
      const result = await updateSystemSetup({ _id: systemSettingsId, data: { dispatch_settings: patch } });
      if (!result) return;
      setSettings((prev) => ({ ...prev, ...patch }));
      queryClient.invalidateQueries({ queryKey: [DISPATCH_CONFIG_QUERY_KEY] });
      message.success(done);
    } finally {
      setSaving(null);
    }
  };

  if (loading) {
    return (
      <div style={{ textAlign: "center", padding: 40 }}>
        <Spin size="large" />
      </div>
    );
  }

  const toggle = (key: "ambulance_enabled" | "delivery_enabled" | "offer_others", name: string, disabled = false) => (
    <Switch
      aria-label={name}
      checked={settings[key]}
      loading={saving === key}
      disabled={disabled}
      onChange={(on) => save({ [key]: on }, `${name} turned ${on ? "on" : "off"}`)}
    />
  );
  const seconds = (key: "ambulance_accept_seconds" | "delivery_accept_seconds", name: string, disabled: boolean) => (
    <Space>
      <InputNumber
        aria-label={name}
        min={15}
        max={3600}
        precision={0}
        addonAfter="seconds"
        style={{ width: 160 }}
        value={draft[key]}
        disabled={disabled}
        onChange={(v) => setDraft((prev) => ({ ...prev, [key]: v ?? settings[key] }))}
      />
      <Button
        disabled={disabled || draft[key] === settings[key]}
        loading={saving === key}
        onClick={() => save({ [key]: draft[key] }, "Time to accept saved")}
      >
        Save
      </Button>
    </Space>
  );
  const anyOn = settings.ambulance_enabled || settings.delivery_enabled;

  return (
    <ProCard
      bordered
      title={
        <Space>
          <CarOutlined style={{ color: THEME_C.primary }} />
          <Text strong>Dispatch</Text>
        </Space>
      }
      bodyStyle={{ padding: "4px 16px 16px" }}
    >
      <Row title="Vehicle trips" description="Send a vehicle and crew to pick someone or something up, ambulances included. In hospital mode this adds a Vehicle trips tab next to the queue.">
        {toggle("ambulance_enabled", "Vehicle trips")}
      </Row>
      <Row title="Time for a crew to accept" description="Their phones ring every 20 seconds until someone accepts or this time runs out.">
        {seconds("ambulance_accept_seconds", "Time for a crew to accept", !settings.ambulance_enabled)}
      </Row>
      <Row title="Deliveries" description="Send riders and drivers with customer orders and other goods.">
        {toggle("delivery_enabled", "Deliveries")}
      </Row>
      <Row title="Time for a rider to accept" description="Their phones ring every minute until someone accepts or this time runs out.">
        {seconds("delivery_accept_seconds", "Time for a rider to accept", !settings.delivery_enabled)}
      </Row>
      <Row
        title="Then offer it to everyone else on duty"
        description="When nobody accepts in time, ask the others who are free, and tell the dispatcher. When off, only the dispatcher is told."
      >
        {toggle("offer_others", "Offering to others", !anyOn)}
      </Row>
      <Alert
        type="info"
        showIcon
        style={{ marginTop: 16 }}
        message="Crew and riders are staff users"
        description="Add them in Staff Management with a role that has Dispatch crew & riders permissions. They sign in to Base One App, go on duty in Dispatch, and jobs you send ring on their phone. Dispatchers need the Dispatch board permissions."
      />
    </ProCard>
  );
};

export default DispatchSettings;
