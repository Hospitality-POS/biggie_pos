import React, { useState } from "react";
import { Alert, Button, Form, Select, Tag } from "antd";
import { PlusOutlined } from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import { fetchCrew, fetchVehicles, viewPermission, type CrewMember, type DispatchTypeConfig } from "@services/dispatch";
import { useDispatchConfig } from "@hooks/useDispatchConfig";
import { getPermissionChecker } from "@utils/getPermissionChecker";
import NewCrewModal from "./NewCrewModal";
import VehicleModal from "./VehicleModal";
import { WORDS } from "./shared";

const busyWith = (m: CrewMember, exceptJobId?: string) => m.jobs.filter((j) => j._id !== exceptJobId);

const note = (m: CrewMember, exceptJobId?: string) => {
  if (!m.on_duty) return <Tag style={{ marginRight: 0 }}>Off duty</Tag>;
  const jobs = busyWith(m, exceptJobId);
  if (jobs.length) return <Tag color="orange" style={{ marginRight: 0 }}>{jobs.length === 1 ? `On ${jobs[0].job_number}` : `${jobs.length} jobs`}</Tag>;
  return m.has_phone ? <Tag color="green" style={{ marginRight: 0 }}>Free</Tag> : <Tag color="gold" style={{ marginRight: 0 }}>Free · phone not signed in</Tag>;
};

/** Who goes, and in what: the "user_ids" and "vehicle_id" fields of a form. */
const CrewFields: React.FC<{ type: DispatchTypeConfig; required?: boolean; exceptJobId?: string }> = ({ type, required, exceptJobId }) => {
  const { data: crew = [], isLoading, isError } = useQuery({
    queryKey: ["dispatch-crew", type.key],
    queryFn: () => fetchCrew(type),
    refetchInterval: 15_000,
  });
  const { data: vehicles = [] } = useQuery({ queryKey: ["dispatch-vehicles"], queryFn: () => fetchVehicles(viewPermission(type)) });
  const words = WORDS[type.key];
  const form = Form.useFormInstance();
  const { canManageVehicles } = useDispatchConfig();
  const can = getPermissionChecker();
  const canAddCrew = can("USERS_CREATE") && can("ROLES_VIEW");
  const [adding, setAdding] = useState<"crew" | "vehicle" | null>(null);
  const [added, setAdded] = useState<{ name: string; pin: string } | null>(null);
  // A crew does one trip at a time; a rider can carry several deliveries
  const blocked = (m: CrewMember) => !m.on_duty || (type.key === "ambulance" && busyWith(m, exceptJobId).length > 0);

  return (
    <>
      {isError && <Alert type="error" showIcon message={`Couldn't load the ${words.crew} list. Close this and try again.`} style={{ marginBottom: 16 }} />}
      {!isLoading && !isError && !crew.length && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message={`No ${type.crew_label.toLowerCase()} yet`}
          description={
            canAddCrew
              ? "Use the + button to add someone."
              : `Ask an admin to add them with a role that has "Take ${type.key === "ambulance" ? "Vehicle Trips" : "Deliveries"} in Base One App".`
          }
        />
      )}
      {added && (
        <Alert
          type="success"
          showIcon
          closable
          onClose={() => setAdded(null)}
          style={{ marginBottom: 16 }}
          message={`${added.name} was added`}
          description={`They sign in to Base One App with your company code and PIN ${added.pin}, then go on duty. You can choose them here as soon as they do.`}
        />
      )}
      <Form.Item
        label={type.key === "ambulance" ? "Crew" : "Rider"}
        required={required}
        extra={required ? undefined : "Leave empty to assign later."}
      >
        <div style={{ display: "flex", gap: 8 }}>
          <Form.Item name="user_ids" noStyle rules={required ? [{ required: true, message: "Choose who to send" }] : []}>
            <Select
              mode="multiple"
              aria-label={type.key === "ambulance" ? "Crew" : "Rider"}
              loading={isLoading}
              placeholder="Choose who to send"
              optionFilterProp="title"
              optionLabelProp="title"
              options={crew.map((m) => ({
                value: m._id,
                title: m.name,
                disabled: blocked(m),
                label: (
                  <span style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    {m.name} {note(m, exceptJobId)}
                  </span>
                ),
              }))}
            />
          </Form.Item>
          {canAddCrew && <Button icon={<PlusOutlined />} onClick={() => setAdding("crew")} aria-label={`Add ${type.crew_label.toLowerCase()}`} title={`Add ${type.crew_label.toLowerCase()}`} />}
        </div>
      </Form.Item>
      <Form.Item label="Vehicle">
        <div style={{ display: "flex", gap: 8 }}>
          <Form.Item name="vehicle_id" noStyle>
            <Select
              aria-label="Vehicle"
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder={vehicles.some((v) => v.is_active) ? "Choose a vehicle" : "No vehicles added yet"}
              options={vehicles.filter((v) => v.is_active).map((v) => ({ value: v._id, label: `${v.name} · ${v.plate}` }))}
            />
          </Form.Item>
          {canManageVehicles && <Button icon={<PlusOutlined />} onClick={() => setAdding("vehicle")} aria-label="Add vehicle" title="Add vehicle" />}
        </div>
      </Form.Item>
      {adding === "crew" && <NewCrewModal type={type} onClose={() => setAdding(null)} onAdded={(name, pin) => setAdded({ name, pin })} />}
      {adding === "vehicle" && (
        <VehicleModal
          vehicle={{ kind: type.key === "ambulance" ? "car" : "motorbike" }}
          onClose={() => setAdding(null)}
          onSaved={(v) => form.setFieldValue("vehicle_id", v._id)}
        />
      )}
    </>
  );
};

export default CrewFields;
