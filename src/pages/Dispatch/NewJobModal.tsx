import React, { useState } from "react";
import { Button, Form, Input, Modal, Radio, Steps, message } from "antd";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createJob, dispatchError, type DispatchPriority, type DispatchTypeConfig } from "@services/dispatch";
import CrewFields from "./CrewFields";
import { PRIORITY_OPTIONS, WORDS, parsePin } from "./shared";
import { showWarnings } from "./warnings";

interface Values {
  priority: DispatchPriority;
  contact_name?: string;
  contact_phone?: string;
  pickup: string;
  pickup_pin?: string;
  dropoff?: string;
  dropoff_pin?: string;
  notes?: string;
  user_ids?: string[];
  vehicle_id?: string;
}

const PIN_RULE = {
  validator: (_: unknown, value?: string) =>
    !value?.trim() || parsePin(value) ? Promise.resolve() : Promise.reject(new Error("No location in that. Paste coordinates such as -1.2921, 36.8219")),
};

/** The fields checked before leaving each step. */
const STEP_FIELDS: (keyof Values)[][] = [["contact_phone", "contact_name", "notes"], ["pickup", "pickup_pin", "dropoff", "dropoff_pin"], []];

const NewJobModal: React.FC<{ type: DispatchTypeConfig; open: boolean; onClose: () => void }> = ({ type, open, onClose }) => {
  const [form] = Form.useForm<Values>();
  const queryClient = useQueryClient();
  const words = WORDS[type.key];
  const [step, setStep] = useState(0);
  const last = step === STEP_FIELDS.length - 1;
  const chosen = Form.useWatch("user_ids", form);
  const next = () => form.validateFields(STEP_FIELDS[step]).then(() => setStep(step + 1), () => undefined);
  // Every step stays mounted, so going back and forth keeps what was typed
  const shown = (n: number): React.CSSProperties => ({ display: step === n ? "block" : "none" });

  const create = useMutation({
    mutationFn: (v: Values) =>
      createJob({
        type: type.key,
        priority: v.priority,
        contact_name: v.contact_name,
        contact_phone: v.contact_phone,
        pickup: { address: v.pickup, ...parsePin(v.pickup_pin) },
        dropoff: { address: v.dropoff ?? "", ...parsePin(v.dropoff_pin) },
        notes: v.notes,
        user_ids: v.user_ids,
        vehicle_id: v.vehicle_id ?? null,
      }),
    onSuccess: ({ data, warnings }) => {
      queryClient.invalidateQueries({ queryKey: ["dispatch-jobs"] });
      queryClient.invalidateQueries({ queryKey: ["dispatch-crew"] });
      message.success(data.status === "offered" ? `${data.job_number} sent to ${data.crew.map((c) => c.name).join(", ")}` : `${data.job_number} created`);
      showWarnings(warnings);
      onClose();
    },
    onError: (error) => message.error(dispatchError(error, `Couldn't create the ${words.job}`)),
  });

  return (
    <Modal
      title={words.create}
      open={open}
      onCancel={onClose}
      width={760}
      footer={
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <Button onClick={step ? () => setStep(step - 1) : onClose} disabled={create.isPending}>
            {step ? "Back" : "Cancel"}
          </Button>
          <Button type="primary" onClick={last ? () => form.submit() : next} loading={create.isPending}>
            {!last ? "Next" : chosen?.length ? "Send" : "Save and assign later"}
          </Button>
        </div>
      }
      maskClosable={false}
      destroyOnClose
    >
      <Steps
        size="small"
        responsive={false}
        labelPlacement="vertical"
        current={step}
        // Going back is a click away; going on checks the step first
        onChange={(n) => n < step && setStep(n)}
        items={[{ title: "Details" }, { title: "Route" }, { title: type.key === "ambulance" ? "Crew & vehicle" : "Rider & vehicle" }]}
        style={{ margin: "16px 0 24px" }}
      />
      <Form<Values>
        form={form}
        layout="vertical"
        preserve={false}
        onFinish={(v) => create.mutate(v)}
        initialValues={{ priority: "normal" }}
      >
        <div style={shown(0)}>
          <Form.Item name="priority" label="Priority">
            <Radio.Group optionType="button" options={PRIORITY_OPTIONS} />
          </Form.Item>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0 12px" }}>
            <Form.Item name="contact_phone" label="Phone to call" style={{ flex: "1 1 180px" }}>
              <Input type="tel" autoFocus maxLength={30} />
            </Form.Item>
            <Form.Item name="contact_name" label="Name" style={{ flex: "1 1 180px" }}>
              <Input maxLength={120} />
            </Form.Item>
          </div>
          <Form.Item name="notes" label="Notes">
            <Input.TextArea rows={3} placeholder={words.notes} maxLength={1000} />
          </Form.Item>
        </div>
        <div style={shown(1)}>
          <Form.Item name="pickup" label={words.pickup} rules={[{ required: true, whitespace: true, message: "Enter the pickup location" }]}>
            <Input placeholder="Building, street, area" maxLength={300} />
          </Form.Item>
          <Form.Item name="pickup_pin" label="Map location (optional)" rules={[PIN_RULE]}>
            <Input placeholder="Paste coordinates or a full Google Maps link" />
          </Form.Item>
          <Form.Item
            name="dropoff"
            label={words.dropoff}
            rules={type.dropoff_required ? [{ required: true, whitespace: true, message: "Enter where it is going" }] : []}
          >
            <Input placeholder={type.dropoff_required ? "Building, street, area" : "This branch, unless you enter somewhere else"} maxLength={300} />
          </Form.Item>
          {type.dropoff_required && (
            <Form.Item name="dropoff_pin" label="Map location (optional)" rules={[PIN_RULE]}>
              <Input placeholder="Paste coordinates or a full Google Maps link" />
            </Form.Item>
          )}
        </div>
        <div style={{ ...shown(2), minHeight: 180 }}>
          <CrewFields type={type} />
        </div>
      </Form>
    </Modal>
  );
};

export default NewJobModal;
