import React, { useEffect, useState } from "react";
import {
  ApartmentOutlined,
  LockOutlined,
  SafetyCertificateOutlined,
  TeamOutlined,
  UserOutlined,
} from "@ant-design/icons";
import { Typography } from "antd";
import UsersTable from "./UsersTable";
import RoleSettings from "./RoleSettings";
import PermissionSettings from "./PermissionSettings";
import HRAnalytics from "./HRAnalytics";
import Departments from "./Departments";
import { usePrimaryColor } from "@context/PrimaryColorContext";
import { getPrimaryColor } from "../../../utils/getPrimaryColor";
import { HScroll } from "@modules/mteja/pages/omnichannel/shared/ui";
import { useTenantModules } from "@hooks/useTenantModules";
import { useAppSelector } from "src/store";
import { makePermissionChecker } from "@utils/accessControl";

const { Text } = Typography;

const useIsMobile = () => {
  const [v, setV] = useState(window.innerWidth < 768);
  useEffect(() => {
    const h = () => setV(window.innerWidth < 768);
    window.addEventListener("resize", h);
    return () => window.removeEventListener("resize", h);
  }, []);
  return v;
};

type TabKey = "users" | "roles" | "permissions" | "departments";

function UsersMainSettings() {
  const isMobile = useIsMobile();
  const rawPrimary = usePrimaryColor();
  const primary = typeof rawPrimary === "string" && rawPrimary ? rawPrimary : getPrimaryColor();
  const [activeTab, setActiveTab] = useState<TabKey>("users");
  // Departments belong to Bandu (HR & payroll): hide the tab without it
  const { hasHR } = useTenantModules();

  // Roles / Permissions / Departments each need their own permission (admins see all);
  // without it the tab is simply hidden.
  const { user } = useAppSelector((state) => state.auth);
  const rolePermissions: string[] =
    (user as any)?.rolePermissions ?? (user as any)?.permissions ?? [];
  const can = makePermissionChecker(rolePermissions, user?.role === "admin");

  const ALL_TABS: { key: TabKey; label: string; hint: string; icon: React.ReactNode; allowed: boolean }[] = [
    { key: "users", label: "Staff", hint: "Add people, set their role, branch and status", icon: <UserOutlined />, allowed: true },
    { key: "roles", label: "Roles", hint: "Create roles such as cashier, waiter or manager", icon: <SafetyCertificateOutlined />, allowed: can("STAFF_ROLES_VIEW") },
    { key: "permissions", label: "Permissions", hint: "Choose exactly what each role can see and do", icon: <LockOutlined />, allowed: can("STAFF_PERMISSIONS_VIEW") },
    { key: "departments", label: "Departments", hint: "Group staff into teams", icon: <ApartmentOutlined />, allowed: hasHR && can("STAFF_DEPARTMENTS_VIEW") },
  ];
  const NAV_TABS = ALL_TABS.filter((t) => t.allowed);

  // Open tab no longer allowed (Bandu switched off, permission removed): go back to Staff
  const allowedKeys = NAV_TABS.map((t) => t.key).join(",");
  useEffect(() => {
    if (!allowedKeys.split(",").includes(activeTab)) setActiveTab("users");
  }, [allowedKeys, activeTab]);

  const active = NAV_TABS.find((t) => t.key === activeTab) || NAV_TABS[0];

  return (
    <div style={{ padding: isMobile ? "0 0 80px" : 0 }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: isMobile ? 12 : 16 }}>
        <div
          style={{
            width: 40,
            height: 40,
            borderRadius: 10,
            background: `${primary}14`,
            color: primary,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 18,
            flexShrink: 0,
          }}
        >
          <TeamOutlined />
        </div>
        <div style={{ minWidth: 0 }}>
          <Text strong style={{ fontSize: isMobile ? 17 : 19, color: "#0f172a", display: "block", lineHeight: 1.2 }}>
            Staff management
          </Text>
          <Text style={{ fontSize: 12.5, color: "#64748b" }}>
            Your team, what they can access, and how they're organised
          </Text>
        </div>
      </div>

      {/* Attendance KPI strip (Bandu / payroll module only). The attendance API is
          admin-only, so other roles don't load it (it would fail with "Admins only"). */}
      {user?.role === "admin" && <HRAnalytics />}

      <div
        style={{
          background: "#fff",
          border: "1px solid #e2e8f0",
          borderRadius: 12,
          overflow: "hidden",
        }}
      >
        {/* Section switcher */}
        <div style={{ padding: isMobile ? "10px 10px 0" : "12px 16px 0", borderBottom: "1px solid #f1f5f9" }}>
          <HScroll gap={6} padding="0 0 10px">
            {NAV_TABS.map((tab) => {
              const isActive = active.key === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  style={{
                    flexShrink: 0,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "7px 14px",
                    borderRadius: 999,
                    border: `1px solid ${isActive ? primary : "#e2e8f0"}`,
                    background: isActive ? `${primary}12` : "#fff",
                    color: isActive ? primary : "#475569",
                    fontWeight: isActive ? 600 : 500,
                    fontSize: 13,
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  <span style={{ display: "flex", fontSize: 13 }}>{tab.icon}</span>
                  {tab.label}
                </button>
              );
            })}
          </HScroll>
          {!isMobile && (
            <Text style={{ fontSize: 12, color: "#94a3b8", display: "block", paddingBottom: 10, marginTop: -2 }}>
              {active.hint}
            </Text>
          )}
        </div>

        {/* Section content */}
        <div style={{ minHeight: 420, background: activeTab === "users" ? "#fff" : "#fafafa" }}>
          {active.key === "users" && <UsersTable />}
          {active.key === "roles" && <RoleSettings />}
          {active.key === "permissions" && <PermissionSettings />}
          {active.key === "departments" && <Departments />}
        </div>
      </div>
    </div>
  );
}

export default UsersMainSettings;
