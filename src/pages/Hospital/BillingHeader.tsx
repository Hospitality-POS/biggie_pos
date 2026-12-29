import React from "react";
import { Button } from "antd";
import { ScanOutlined, SyncOutlined } from "@ant-design/icons";
import { useNetworkStatus } from "../../services/offlineSync";

interface Item {
  _id: string;
  name: string;
}

interface BillingHeaderProps {
  primaryColor: string;
  scanning: boolean;
  onScanningChange: (scanning: boolean) => void;
  departments: Item[];
  departmentId: string;
  onDepartment: (id: string) => void;
  sections: Item[];
  sectionId: string;
  onSection: (id: string) => void;
}

const row: React.CSSProperties = { display: "flex", gap: 6, overflowX: "auto", scrollbarWidth: "none", flex: 1, minWidth: 0 };

/** Departments, and the sections of the chosen one, for the hospital billing screen. */
const BillingHeader: React.FC<BillingHeaderProps> = ({
  primaryColor,
  scanning,
  onScanningChange,
  departments,
  departmentId,
  onDepartment,
  sections,
  sectionId,
  onSection,
}) => {
  const { isOnline, pendingCount, isSyncing, triggerSync } = useNetworkStatus();
  const choice = (item: Item, on: boolean, onClick: () => void, small = false) => (
    <button
      key={item._id}
      type="button"
      aria-pressed={on}
      onClick={onClick}
      style={{
        flexShrink: 0,
        border: "none",
        borderRadius: 8,
        cursor: "pointer",
        font: "inherit",
        whiteSpace: "nowrap",
        padding: small ? "4px 10px" : "7px 14px",
        fontSize: small ? 13 : 14,
        fontWeight: on ? 600 : 500,
        background: on ? (small ? "#e2e8f0" : primaryColor) : "transparent",
        color: on ? (small ? "#0f172a" : "#fff") : "#475569",
      }}
    >
      {item.name}
    </button>
  );

  return (
    <div style={{ flexShrink: 0, padding: "10px 12px", borderBottom: "1px solid #eef2f7", background: "#fff" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <div style={row}>{!scanning && departments.map((d) => choice(d, d._id === departmentId, () => onDepartment(d._id)))}</div>
        {(!isOnline || pendingCount > 0) && (
          <Button size="small" danger={!isOnline} disabled={!isOnline || isSyncing} icon={isSyncing ? <SyncOutlined spin /> : undefined} onClick={triggerSync}>
            {isOnline ? `Sync ${pendingCount} offline` : `Offline${pendingCount ? ` · ${pendingCount} saved` : ""}`}
          </Button>
        )}
        <Button icon={scanning ? undefined : <ScanOutlined />} onClick={() => onScanningChange(!scanning)}>
          {scanning ? "Back to items" : "Scan"}
        </Button>
      </div>
      {!scanning && sections.length > 1 && (
        <div style={{ ...row, marginTop: 8 }}>{sections.map((s) => choice(s, s._id === sectionId, () => onSection(s._id), true))}</div>
      )}
    </div>
  );
};

export default BillingHeader;
