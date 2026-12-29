import React from "react";
import { Empty, Spin, Tabs } from "antd";
import { useSearchParams } from "react-router-dom";
import { useDispatchConfig } from "@hooks/useDispatchConfig";
import DispatchBoard from "./DispatchBoard";
import VehiclesPanel from "./VehiclesPanel";

/** /dispatch — a board for each kind of job the branch runs, and its vehicles. */
const DispatchPage: React.FC = () => {
  const { types, enabled, canManageVehicles, pushEnabled, isLoading } = useDispatchConfig();
  const [params, setParams] = useSearchParams();

  if (isLoading) {
    return (
      <div style={{ textAlign: "center", padding: 60 }}>
        <Spin />
      </div>
    );
  }
  if (!enabled) {
    return <Empty style={{ padding: 60 }} description="Dispatch is not switched on for this branch. An admin can turn it on in System Setup → Dispatch." />;
  }

  const items = [
    ...types.map((type) => ({
      key: type.key as string,
      label: type.key === "ambulance" ? "Vehicle trips" : "Deliveries",
      children: <DispatchBoard type={type} pushEnabled={pushEnabled} />,
    })),
    ...(canManageVehicles ? [{ key: "vehicles", label: "Vehicles", children: <VehiclesPanel /> }] : []),
  ];
  const requested = params.get("tab");
  return (
    <div style={{ padding: "0 4px 24px" }}>
      <Tabs
        activeKey={items.some((i) => i.key === requested) ? (requested as string) : items[0].key}
        onChange={(tab) => setParams({ tab }, { replace: true })}
        // Boards poll every few seconds: only the open one should
        destroyInactiveTabPane
        items={items}
      />
    </div>
  );
};

export default DispatchPage;
