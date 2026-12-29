import React, { useState } from "react";
import { Button, Modal, Space, Tag, Typography, message } from "antd";
import { CheckOutlined, RightOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BILLS_QUERY_KEY,
  fetchBills,
  finishBillVisit,
  healthcareError,
  linkBill,
  returnBill,
  takeBill,
  type PatientBill,
} from "@services/healthcare";
import { money, patientName, usePatientBill, waitedFor } from "./shared";

const { Text } = Typography;

/** Patients with something to bill, or sent to billing. */
export const useBills = (enabled: boolean) =>
  useQuery({
    queryKey: [BILLS_QUERY_KEY, localStorage.getItem("shopId")],
    queryFn: fetchBills,
    enabled,
    refetchInterval: 20_000,
    // An API without the billing list answers 404: the POS works as before
    retry: false,
  });

/** Height of the strip with its margin, so the POS below still fits the window. */
export const BILLING_QUEUE_SPACE = 66;

const stateOf = (b: PatientBill) =>
  b.lines.length ? `${money(b.total)} to bill` : b.visit?.paid ? "Paid" : "Ready to pay";

/** The patients waiting at Billing, above the POS. Choosing one shows what they owe. */
const BillingQueue: React.FC<{ bills: PatientBill[] }> = ({ bills }) => {
  const queryClient = useQueryClient();
  const { openBill, addLines } = usePatientBill();
  const [openId, setOpenId] = useState<string | null>(null);
  const bill = bills.find((b) => b.customer_id === openId);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: [BILLS_QUERY_KEY] });
    queryClient.invalidateQueries({ queryKey: ["healthcare-visits"] });
    queryClient.invalidateQueries({ queryKey: ["healthcare-lab-orders"] });
    queryClient.invalidateQueries({ queryKey: ["healthcare-prescription"] });
  };

  const add = useMutation({
    mutationFn: async (b: PatientBill) => {
      const cart = await openBill({ _id: b.customer_id, name: patientName(b.customer) }, b.table_id);
      const failed: string[] = [];
      if (!b.lines.length) {
        if (b.visit) await linkBill(b.customer_id, cart.cartId);
        return { slotName: cart.slotName, failed };
      }
      for (const charge of await takeBill(b.customer_id, cart.cartId)) {
        const left = await addLines(cart, charge.lines);
        if (!left.length) continue;
        failed.push(...left.map((l) => l.name));
        // A test order goes back whole, so only when none of it was added
        if (charge.kind === "medicine" || left.length === charge.lines.length) {
          await returnBill([{ ...charge, lines: charge.lines.filter((l) => left.some((x) => x.product_id === l.product_id)) }]);
        }
      }
      return { slotName: cart.slotName, failed };
    },
    onSuccess: ({ slotName, failed }, b) => {
      if (failed.length) message.error(`Couldn't add ${failed.join(", ")}. Check the bill and try again.`, 8);
      else message.success(`${patientName(b.customer)}'s bill is open${slotName ? ` on ${slotName}` : ""}`);
      setOpenId(null);
    },
    onError: (error) => message.error(healthcareError(error, (error as Error).message || "Couldn't open the bill"), 6),
    onSettled: refresh,
  });

  const finish = useMutation({
    mutationFn: (visitId: string) => finishBillVisit(visitId),
    onSuccess: () => {
      message.success("Visit finished");
      setOpenId(null);
    },
    onError: (error) => message.error(healthcareError(error, "Couldn't finish the visit")),
    onSettled: refresh,
  });

  if (!bills.length) return null;
  return (
    <>
      <div
        aria-label="Patients to bill"
        style={{ display: "flex", gap: 8, height: BILLING_QUEUE_SPACE - 10, marginBottom: 10, overflowX: "auto", scrollbarWidth: "none" }}
      >
        {bills.map((b) => (
          <button
            key={b.customer_id}
            type="button"
            onClick={() => setOpenId(b.customer_id)}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              flex: "0 0 auto",
              minWidth: 180,
              padding: "0 14px",
              border: "1px solid #e2e8f0",
              borderRadius: 10,
              background: "#fff",
              cursor: "pointer",
              font: "inherit",
              textAlign: "left",
            }}
          >
            <span style={{ flex: 1, lineHeight: 1.35 }}>
              <Text strong style={{ display: "block", fontSize: 14 }}>
                {patientName(b.customer)}
              </Text>
              <Text style={{ fontSize: 12.5, color: b.lines.length ? "#b45309" : b.visit?.paid ? "#15803d" : "#64748b" }}>{stateOf(b)}</Text>
            </span>
            <RightOutlined style={{ fontSize: 11, color: "#94a3b8" }} />
          </button>
        ))}
      </div>

      <Modal
        open={!!bill}
        title={bill && patientName(bill.customer)}
        onCancel={() => setOpenId(null)}
        width={460}
        footer={
          bill && (
            <Space>
              {!bill.lines.length && bill.visit && (
                <Button
                  type={bill.visit.paid ? "primary" : "default"}
                  icon={<CheckOutlined />}
                  loading={finish.isLoading}
                  onClick={() => finish.mutate(bill.visit!._id)}
                >
                  Finish visit
                </Button>
              )}
              {!(bill.visit?.paid && !bill.lines.length) && (
                <Button type="primary" loading={add.isLoading} onClick={() => add.mutate(bill)}>
                  {bill.lines.length ? "Add to bill" : "Open bill"}
                </Button>
              )}
            </Space>
          )
        }
      >
        {bill && (
          <>
            <Space size={6} wrap style={{ marginBottom: 12 }}>
              <Text type="secondary">{[bill.patient_number, `waiting ${waitedFor(bill.since)}`].filter(Boolean).join(" · ")}</Text>
              {bill.visit && bill.visit.payer !== "cash" && <Tag style={{ marginRight: 0, textTransform: "capitalize" }}>{bill.visit.payer}</Tag>}
            </Space>
            {bill.lines.length ? (
              <>
                {bill.lines.map((l, i) => (
                  <div key={i} style={{ display: "flex", gap: 12, padding: "8px 0", borderBottom: "1px solid #f1f5f9" }}>
                    <span style={{ flex: 1 }}>
                      {l.name}
                      {l.quantity !== 1 && <Text type="secondary"> × {l.quantity}</Text>}
                    </span>
                    <span>{money(l.quantity * l.price)}</span>
                  </div>
                ))}
                <div style={{ display: "flex", paddingTop: 12, fontWeight: 600 }}>
                  <span style={{ flex: 1 }}>Total</span>
                  <span>{money(bill.total)}</span>
                </div>
              </>
            ) : (
              <Text type="secondary">
                {bill.visit?.paid ? "The bill is paid. Finish the visit to take them off the list." : "No medicine or tests left to add. Open the bill to add other charges or take payment."}
              </Text>
            )}
          </>
        )}
      </Modal>
    </>
  );
};

export default BillingQueue;
