import React, { useMemo, useState } from "react";
import {
    Collapse,
    Empty,
    Input,
    Select,
    Tooltip,
    Typography,
} from "antd";
import {
    LockOutlined,
    SearchOutlined,
} from "@ant-design/icons";
import {
    Permission,
    ActionType,
    ModuleScope,
    getPermissionsForTenant,
    getPermissionScopes,
} from "@utils/accessControl";
import { useTenantModules } from "@hooks/useTenantModules";
import { THEME_C } from "@utils/getPrimaryColor";

const { Text } = Typography;

// ── Palette ───────────────────────────────────────────────────────────────────
const C = THEME_C;

// ── Action config ─────────────────────────────────────────────────────────────
const ACTION_CFG: Record<ActionType, { color: string; dot: string; label: string }> = {
    create: { color: C.blue,   dot: C.blue,   label: "CREATE" },
    read:   { color: C.green,  dot: C.green,  label: "READ"   },
    update: { color: C.orange, dot: C.orange, label: "UPDATE" },
    delete: { color: C.red,    dot: C.red,    label: "DELETE" },
    special:{ color: C.purple, dot: C.purple, label: "ACTION" },
};

// ── Module scope config ───────────────────────────────────────────────────────
const SCOPE_CFG: Record<ModuleScope, { color: string; bg: string; label: string }> = {
    core:       { color: C.indigo, bg: "#eef2ff", label: "Core"       },
    pos:        { color: C.indigo, bg: "#eef2ff", label: "POS"        },
    hr:         { color: C.blue,   bg: "#eff6ff", label: "HR"         },
    accounting: { color: C.purple, bg: "#faf5ff", label: "Accounting" },
    crm:        { color: C.green,  bg: "#f0fdf4", label: "CRM"        },
    dala:       { color: "#0ea5e9", bg: "#f0f9ff", label: "Dala"      },
    signature:  { color: C.primary, bg: C.primaryLight, label: "Signature" },
    dispatch:   { color: "#ea580c", bg: "#fff7ed", label: "Dispatch"  },
};

// ── Permission chip ───────────────────────────────────────────────────────────
const PermChip: React.FC<{ perm: Permission }> = ({ perm }) => {
    const ac = ACTION_CFG[perm.action] ?? ACTION_CFG.special;
    return (
        <Tooltip
            title={
                <div style={{ fontSize: 11 }}>
                    <div style={{ fontFamily: "monospace", color: "#a5f3fc", marginBottom: 3 }}>{perm.key}</div>
                    <span style={{ background: ac.color + "33", color: ac.color, borderRadius: 3, padding: "1px 5px", fontSize: 10, fontWeight: 700 }}>
                        {ac.label}
                    </span>
                </div>
            }
            placement="top"
        >
            <div style={{
                display: "inline-flex", alignItems: "center", gap: 5,
                background: "#fff", border: `1px solid ${C.border}`,
                borderRadius: 6, padding: "4px 9px", cursor: "default",
                fontSize: 12, color: C.darkText, lineHeight: 1.3,
                transition: "border-color 0.15s",
            }}>
                <span style={{
                    width: 7, height: 7, borderRadius: "50%",
                    background: ac.dot, flexShrink: 0,
                }} />
                {perm.label}
            </div>
        </Tooltip>
    );
};

// ── Module panel header ───────────────────────────────────────────────────────
const ModulePanelHeader: React.FC<{
    module: string;
    perms: Permission[];
    scope: ModuleScope;
}> = ({ module, perms, scope }) => {
    const sc = SCOPE_CFG[scope];
    const counts = perms.reduce<Record<string, number>>((acc, p) => {
        acc[p.action] = (acc[p.action] || 0) + 1;
        return acc;
    }, {});

    return (
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <Text strong style={{ fontSize: 13, color: C.darkText, minWidth: 120 }}>{module}</Text>

            {/* count badge */}
            <span style={{
                background: C.primaryLight, color: C.primary,
                borderRadius: 10, fontSize: 10, fontWeight: 700,
                padding: "1px 7px", border: `1px solid ${C.primary}25`,
            }}>
                {perms.length}
            </span>

            {/* scope badge */}
            <span style={{
                background: sc.bg, color: sc.color,
                borderRadius: 4, fontSize: 10, fontWeight: 600,
                padding: "2px 6px",
            }}>
                {sc.label}
            </span>

            {/* action dots */}
            <div style={{ display: "flex", gap: 4, marginLeft: "auto" }}>
                {(Object.entries(counts) as [ActionType, number][]).map(([action, cnt]) => {
                    const ac = ACTION_CFG[action];
                    return (
                        <Tooltip key={action} title={`${cnt} ${ac.label}`}>
                            <span style={{
                                display: "inline-flex", alignItems: "center", gap: 3,
                                background: ac.color + "15", color: ac.color,
                                borderRadius: 4, fontSize: 10, fontWeight: 600,
                                padding: "2px 6px",
                            }}>
                                <span style={{ width: 5, height: 5, borderRadius: "50%", background: ac.color }} />
                                {cnt}
                            </span>
                        </Tooltip>
                    );
                })}
            </div>
        </div>
    );
};

// ── Main ──────────────────────────────────────────────────────────────────────
function PermissionSettings() {
    const { hasHR, hasAccounting, hasMteja, hasDala, hasPOS, hasSignature, hasDispatch } = useTenantModules();

    const [search, setSearch] = useState("");
    const [filterAction, setFilterAction] = useState<ActionType | "all">("all");
    const [filterScope, setFilterScope] = useState<ModuleScope | "all">("all");

    // All permissions scoped to this tenant's enabled modules
    const tenantPerms = useMemo(
        () => getPermissionsForTenant({ hasHR, hasAccounting, hasCRM: hasMteja, hasDala, hasPOS, hasSignature, hasDispatch }),
        [hasHR, hasAccounting, hasMteja, hasDala, hasPOS, hasSignature, hasDispatch]
    );

    // A shared permission is badged with the first of its scopes this tenant
    // has on — Suppliers reads "Accounting" for a Pesa-only tenant, not "POS".
    const enabledScopes = useMemo(() => {
        const on = new Set<ModuleScope>(["core"]);
        if (hasPOS) on.add("pos");
        if (hasHR) on.add("hr");
        if (hasAccounting) on.add("accounting");
        if (hasMteja) on.add("crm");
        if (hasDala) on.add("dala");
        if (hasSignature) on.add("signature");
        if (hasDispatch) on.add("dispatch");
        return on;
    }, [hasHR, hasAccounting, hasMteja, hasDala, hasPOS, hasSignature, hasDispatch]);

    const displayScope = (p: Permission): ModuleScope =>
        getPermissionScopes(p).find((s) => enabledScopes.has(s)) ?? p.moduleScope;

    // Filtered list
    const filtered = useMemo(() =>
        tenantPerms.filter((p) => {
            const q = search.toLowerCase();
            const matchSearch = !q || p.label.toLowerCase().includes(q) || p.key.toLowerCase().includes(q) || p.module.toLowerCase().includes(q);
            const matchAction = filterAction === "all" || p.action === filterAction;
            const matchScope  = filterScope  === "all" || getPermissionScopes(p).includes(filterScope);
            return matchSearch && matchAction && matchScope;
        }),
        [tenantPerms, search, filterAction, filterScope]
    );

    // Group by module
    const grouped = useMemo(() =>
        filtered.reduce<Record<string, Permission[]>>((acc, p) => {
            if (!acc[p.module]) acc[p.module] = [];
            acc[p.module].push(p);
            return acc;
        }, {}),
        [filtered]
    );

    const moduleKeys = Object.keys(grouped);

    // Scope filter options
    const scopeOptions = useMemo(() => {
        const opts: { label: string; value: string }[] = [
            { label: "All Scopes", value: "all" },
            { label: "Core",       value: "core" },
        ];
        if (hasPOS)        opts.push({ label: "POS",         value: "pos"        });
        if (hasHR)         opts.push({ label: "HR",          value: "hr"         });
        if (hasAccounting) opts.push({ label: "Accounting",  value: "accounting" });
        if (hasMteja)      opts.push({ label: "CRM",         value: "crm"        });
        if (hasDala)       opts.push({ label: "Dala",        value: "dala"       });
        if (hasSignature)  opts.push({ label: "Signature",   value: "signature"  });
        if (hasDispatch)   opts.push({ label: "Dispatch",    value: "dispatch"   });
        return opts;
    }, [hasHR, hasAccounting, hasMteja, hasDala, hasPOS, hasSignature, hasDispatch]);

    const totalModules  = new Set(tenantPerms.map((p) => p.module)).size;

    return (
        <div style={{ padding: "16px 16px 24px" }}>

            {/* ── Compact toolbar ──────────────────────────────────────────── */}
            <div style={{
                background: "#fff", border: `1px solid ${C.border}`,
                borderRadius: 10, padding: "10px 14px", marginBottom: 14,
                display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center",
            }}>
                {/* Icon + title */}
                <div style={{
                    background: C.primaryLight, borderRadius: 7,
                    padding: "5px 7px", color: C.primary, fontSize: 14, lineHeight: 1,
                }}>
                    <LockOutlined />
                </div>
                <div style={{ marginRight: 4 }}>
                    <Text strong style={{ fontSize: 13, color: C.darkText, display: "block", lineHeight: 1.2 }}>
                        Permission Matrix
                    </Text>
                    <Text style={{ fontSize: 11, color: C.subText }}>
                        {tenantPerms.length} permissions · {totalModules} modules
                        {hasPOS && " · POS"}
                        {hasHR && " · HR"}
                        {hasAccounting && " · Accounting"}
                        {hasMteja && " · CRM"}
                        {hasDala && " · Dala"}
                        {hasSignature && " · Signature"}
                    </Text>
                </div>

                {/* Spacer */}
                <div style={{ flex: 1 }} />

                {/* Search */}
                <Input
                    prefix={<SearchOutlined style={{ color: "#94a3b8", fontSize: 12 }} />}
                    placeholder="Search permissions…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    allowClear
                    style={{ width: 200, borderRadius: 7, fontSize: 12 }}
                    size="small"
                />

                {/* Action filter */}
                <Select
                    size="small"
                    value={filterAction}
                    onChange={setFilterAction}
                    style={{ width: 130 }}
                    options={[
                        { label: "All Actions", value: "all"     },
                        { label: "Read",        value: "read"    },
                        { label: "Create",      value: "create"  },
                        { label: "Update",      value: "update"  },
                        { label: "Delete",      value: "delete"  },
                        { label: "Special",     value: "special" },
                    ]}
                />

                {/* Scope filter */}
                <Select
                    size="small"
                    value={filterScope}
                    onChange={(v) => setFilterScope(v as ModuleScope | "all")}
                    style={{ width: 130 }}
                    options={scopeOptions}
                />

                {/* Result count */}
                <Text style={{ fontSize: 11, color: C.subText, flexShrink: 0 }}>
                    {filtered.length}/{tenantPerms.length}
                </Text>
            </div>

            {/* ── Module accordion ─────────────────────────────────────────── */}
            {moduleKeys.length === 0 ? (
                <Empty
                    description="No permissions match your filter"
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    style={{ padding: "40px 0" }}
                />
            ) : (
                <Collapse
                    ghost
                    defaultActiveKey={moduleKeys.slice(0, 1)}
                    style={{ background: "transparent" }}
                    items={moduleKeys.map((mod) => {
                        const perms = grouped[mod];
                        const scope = displayScope(perms[0]);
                        return {
                            key: mod,
                            style: {
                                marginBottom: 6,
                                background: "#fff",
                                border: `1px solid ${C.border}`,
                                borderRadius: 10,
                                overflow: "hidden",
                            },
                            label: (
                                <ModulePanelHeader
                                    module={mod}
                                    perms={perms}
                                    scope={scope}
                                />
                            ),
                            children: (
                                <div style={{
                                    display: "flex", flexWrap: "wrap", gap: 6,
                                    padding: "4px 4px 10px",
                                    borderTop: `1px solid ${C.border}`,
                                    background: C.bg,
                                }}>
                                    {perms.map((perm) => (
                                        <PermChip key={perm.key} perm={perm} />
                                    ))}
                                </div>
                            ),
                        };
                    })}
                />
            )}
        </div>
    );
}

export default PermissionSettings;
