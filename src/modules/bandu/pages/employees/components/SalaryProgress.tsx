import React from "react";
import { Card, Empty, Spin, Statistic, Tag, Timeline, Typography } from "antd";
import { FallOutlined, RiseOutlined } from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import dayjs from "dayjs";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { getSalaryProgress, type SalaryChange, type SalaryChangeType } from "../services/employee.api";

const { Text } = Typography;

const TYPE: Record<SalaryChangeType, { label: string; color: string }> = {
    starting: { label: "Starting salary", color: "blue" },
    increment: { label: "Increment", color: "green" },
    promotion: { label: "Promotion", color: "purple" },
    adjustment: { label: "Adjustment", color: "gold" },
    decrement: { label: "Reduction", color: "red" },
    allowance_change: { label: "Allowances changed", color: "cyan" },
};

const SOURCE: Record<string, string> = {
    employee_form: "Employee record",
    payroll_review: "Payroll review",
    import: "Excel import",
    salary_update: "Salary update",
};

const fmt = (n?: number | null) => (Number(n) || 0).toLocaleString("en-KE", { maximumFractionDigits: 2 });

/** Employees → drawer → Salary progress: how the employee's pay has changed */
const SalaryProgress: React.FC<{ employeeId: string }> = ({ employeeId }) => {
    const { data, isLoading, isError } = useQuery({
        queryKey: ["salary-progress", employeeId],
        queryFn: () => getSalaryProgress(employeeId),
        enabled: !!employeeId,
    });

    if (isLoading) return <div style={{ padding: 40, textAlign: "center" }}><Spin /></div>;
    if (isError || !data) return <Empty description="Couldn't load salary progress" />;

    const cur = data.current.currency || "KES";
    // Oldest first for the chart; each change plots the gross it set
    const points = [...data.history].reverse().map((h) => ({
        date: dayjs(h.effective_date).format("MMM YY"),
        gross: h.new_gross,
    }));
    if (points.length && data.history[data.history.length - 1]?.previous_gross != null) {
        const first = data.history[data.history.length - 1];
        points.unshift({ date: "Before", gross: first.previous_gross as number });
    }
    const up = data.total_change >= 0;

    return (
        <div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10, marginBottom: 14 }}>
                <Card size="small">
                    <Statistic title="Basic salary" value={data.current.basic} precision={0} prefix={cur} />
                    {data.current.salary_type === "net" && <Text type="secondary" style={{ fontSize: 11 }}>Net / take-home</Text>}
                </Card>
                <Card size="small">
                    <Statistic title="Monthly allowances" value={data.current.allowances} precision={0} prefix={cur} />
                </Card>
                <Card size="small">
                    <Statistic title="Gross (basic + allowances)" value={data.current.gross} precision={0} prefix={cur} />
                </Card>
                <Card size="small">
                    <Statistic
                        title={data.tracked_since ? `Change since ${dayjs(data.tracked_since).format("MMM YYYY")}` : "Change"}
                        value={Math.abs(data.total_change)}
                        precision={0}
                        prefix={data.total_change === 0 ? cur : up ? <RiseOutlined /> : <FallOutlined />}
                        suffix={data.total_change_percent != null ? `(${up ? "+" : "−"}${Math.abs(data.total_change_percent).toFixed(1)}%)` : undefined}
                        valueStyle={{ color: data.total_change === 0 ? undefined : up ? "#16a34a" : "#dc2626", fontSize: 20 }}
                    />
                </Card>
            </div>

            {points.length >= 2 && (
                <Card size="small" title="Gross pay over time" style={{ marginBottom: 14 }}>
                    <div style={{ width: "100%", height: 200 }}>
                        <ResponsiveContainer>
                            <LineChart data={points} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                                <YAxis tick={{ fontSize: 11 }} width={70} tickFormatter={(v) => fmt(v)} />
                                <Tooltip formatter={(v) => [`${cur} ${fmt(Number(v))}`, "Gross"]} />
                                <Line type="stepAfter" dataKey="gross" stroke="#2563eb" strokeWidth={2} dot />
                            </LineChart>
                        </ResponsiveContainer>
                    </div>
                </Card>
            )}

            {data.history.length ? (
                <Timeline
                    items={data.history.map((h: SalaryChange) => {
                        const t = TYPE[h.change_type] || TYPE.adjustment;
                        const basicChanged = h.previous_basic_salary != null && h.previous_basic_salary !== h.new_basic_salary;
                        return {
                            color: h.change_amount > 0 ? "green" : h.change_amount < 0 ? "red" : "blue",
                            children: (
                                <div>
                                    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                                        <Text strong>{dayjs(h.effective_date).format("DD MMM YYYY")}</Text>
                                        <Tag color={t.color}>{t.label}</Tag>
                                        {h.change_percent != null && h.change_amount !== 0 && (
                                            <Text type={h.change_amount > 0 ? "success" : "danger"}>
                                                {h.change_amount > 0 ? "+" : "−"}{cur} {fmt(Math.abs(h.change_amount))} ({h.change_amount > 0 ? "+" : "−"}{Math.abs(h.change_percent).toFixed(1)}%)
                                            </Text>
                                        )}
                                    </div>
                                    <div style={{ fontSize: 13, marginTop: 2 }}>
                                        {h.change_type === "starting"
                                            ? <>Basic {cur} {fmt(h.new_basic_salary)}{h.new_allowances ? ` + allowances ${fmt(h.new_allowances)}` : ""}</>
                                            : basicChanged
                                                ? <>Basic {cur} {fmt(h.previous_basic_salary)} → {fmt(h.new_basic_salary)}</>
                                                : <>Allowances {cur} {fmt(h.previous_allowances)} → {fmt(h.new_allowances)}</>}
                                    </div>
                                    {h.reason && <div style={{ fontSize: 12, color: "#475569" }}>{h.reason}</div>}
                                    <Text type="secondary" style={{ fontSize: 11 }}>
                                        {SOURCE[h.source || ""] || "Update"}
                                        {h.payroll_period ? ` · ${h.payroll_period}` : ""}
                                        {h.changed_by_name ? ` · by ${h.changed_by_name}` : ""}
                                    </Text>
                                </div>
                            ),
                        };
                    })}
                />
            ) : (
                <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description="No salary changes recorded yet. Changes are tracked from now on: raises on the employee form or from Payroll's review step will show here."
                />
            )}
        </div>
    );
};

export default SalaryProgress;
