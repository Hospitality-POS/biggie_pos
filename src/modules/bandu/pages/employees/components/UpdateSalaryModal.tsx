import React, { useEffect, useState } from "react";
import { Alert, DatePicker, Form, Input, InputNumber, Modal, Select, Typography, message } from "antd";
import dayjs from "dayjs";
import { updateEmployeeSalary, type SalaryChangeType } from "../services/employee.api";
import { patchPayrollLineSalary } from "../../payroll/services/payroll.api";

const { Text } = Typography;

const CHANGE_TYPES: { value: SalaryChangeType; label: string }[] = [
    { value: "increment", label: "Increment / raise" },
    { value: "promotion", label: "Promotion" },
    { value: "adjustment", label: "Adjustment / correction" },
    { value: "decrement", label: "Reduction" },
];

const fmt = (n?: number | null) => (Number(n) || 0).toLocaleString("en-KE", { maximumFractionDigits: 2 });

export interface SalaryEmployee {
    id: string;
    name: string;
    basic_salary: number;
    currency?: string;
    salary_type?: "gross" | "net";
}

/**
 * Updates an employee's basic salary on their record (later payrolls use it)
 * and logs it in their salary progress. Used from Payroll → Review Payroll,
 * and from a saved payroll (`payrollLine`), where it also recalculates the
 * employee's line and payslip in that payroll only.
 */
const UpdateSalaryModal: React.FC<{
    employee: SalaryEmployee | null;
    /** e.g. "November 2026" — noted on the history entry */
    payrollPeriod?: string;
    /** Saved draft / pending / approved payroll the change is made from */
    payrollLine?: { payrollId: string; lineId: string } | null;
    onClose: () => void;
    onUpdated: (employeeId: string, newBasic: number) => void;
}> = ({ employee, payrollPeriod, payrollLine, onClose, onUpdated }) => {
    const [form] = Form.useForm();
    const [saving, setSaving] = useState(false);
    const newBasic = Form.useWatch("basic_salary", form);

    useEffect(() => {
        if (employee) {
            form.setFieldsValue({
                basic_salary: employee.basic_salary,
                change_type: "increment",
                effective_date: dayjs(),
                reason: "",
            });
        }
    }, [employee, form]);

    const current = employee?.basic_salary ?? 0;
    const diff = (Number(newBasic) || 0) - current;
    const pct = current > 0 ? (diff / current) * 100 : null;

    const save = async () => {
        if (!employee) return;
        const values = await form.validateFields();
        if (Number(values.basic_salary) === current) {
            message.info("The salary is the same as now");
            return;
        }
        setSaving(true);
        try {
            if (payrollLine) {
                const res = await patchPayrollLineSalary(payrollLine.payrollId, {
                    line_id: payrollLine.lineId,
                    basic_salary: Number(values.basic_salary),
                    change_type: values.change_type,
                    effective_date: values.effective_date?.toISOString(),
                    reason: values.reason?.trim() || undefined,
                });
                message.success(
                    `${employee.name}'s salary updated — ${payrollPeriod || "this period's"} pay${res?.payslip_updated ? " and payslip" : ""} recalculated`
                );
            } else {
                await updateEmployeeSalary(employee.id, {
                    basic_salary: Number(values.basic_salary),
                    change_type: values.change_type,
                    effective_date: values.effective_date?.toISOString(),
                    reason: values.reason?.trim() || undefined,
                    source: "payroll_review",
                    payroll_period: payrollPeriod,
                });
                message.success(`${employee.name}'s salary updated`);
            }
            onUpdated(employee.id, Number(values.basic_salary));
        } catch {
            // updateEmployeeSalary already showed the error
        } finally {
            setSaving(false);
        }
    };

    return (
        <Modal
            open={!!employee}
            title={employee ? `Update salary — ${employee.name}` : ""}
            okText="Update salary"
            confirmLoading={saving}
            onOk={save}
            onCancel={onClose}
            destroyOnHidden
        >
            <Alert
                type="info"
                showIcon
                style={{ marginBottom: 14 }}
                message="This changes the employee's record"
                description={payrollLine
                    ? `The new basic salary is saved on the employee and added to their salary progress. Their pay — PAYE, NSSF, SHIF, housing levy, net pay — and payslip are recalculated for ${payrollPeriod || "this payroll"} only; other payroll periods are not changed. Later payrolls use the new salary.`
                    : "The new basic salary is saved on the employee, used for this payroll and every one after it, and added to their salary progress."}
            />
            <Form form={form} layout="vertical">
                <Form.Item label="Current basic salary">
                    <Text strong>
                        {employee?.currency || "KES"} {fmt(current)}
                        {employee?.salary_type === "net" ? " (net / take-home)" : ""}
                    </Text>
                </Form.Item>
                <Form.Item
                    label="New basic salary"
                    name="basic_salary"
                    rules={[{ required: true, message: "Enter the new basic salary" }]}
                    extra={diff !== 0 && newBasic != null
                        ? <Text type={diff > 0 ? "success" : "danger"}>
                            {diff > 0 ? "+" : "−"}{fmt(Math.abs(diff))}{pct != null ? ` (${diff > 0 ? "+" : "−"}${Math.abs(pct).toFixed(1)}%)` : ""}
                        </Text>
                        : undefined}
                >
                    <InputNumber<number>
                        min={0}
                        style={{ width: "100%" }}
                        addonBefore={employee?.currency || "KES"}
                        formatter={(v) => `${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}
                        parser={(v) => Number((v || "").replace(/,/g, ""))}
                    />
                </Form.Item>
                <Form.Item label="Type of change" name="change_type">
                    <Select options={CHANGE_TYPES} />
                </Form.Item>
                <Form.Item label="Effective from" name="effective_date">
                    <DatePicker style={{ width: "100%" }} format="DD MMM YYYY" allowClear={false} />
                </Form.Item>
                <Form.Item label="Reason (optional)" name="reason">
                    <Input.TextArea autoSize={{ minRows: 2 }} maxLength={500} placeholder="e.g. Annual review 2026" />
                </Form.Item>
            </Form>
        </Modal>
    );
};

export default UpdateSalaryModal;
