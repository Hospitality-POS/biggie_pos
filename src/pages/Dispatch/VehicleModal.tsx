import React from "react";
import { Form, Input, Modal, Select, message } from "antd";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { dispatchError, saveVehicle, type Vehicle } from "@services/dispatch";
import { VEHICLE_KINDS } from "./shared";

/** Adds a vehicle, or edits the one given (one with an _id). */
const VehicleModal: React.FC<{ vehicle: Partial<Vehicle>; onClose: () => void; onSaved?: (vehicle: Vehicle) => void }> = ({
  vehicle,
  onClose,
  onSaved,
}) => {
  const queryClient = useQueryClient();
  const [form] = Form.useForm<Partial<Vehicle>>();
  const save = useMutation({
    mutationFn: saveVehicle,
    onSuccess: (saved) => {
      // In the list at once, so a form can select it before the reload
      queryClient.setQueryData<Vehicle[]>(["dispatch-vehicles"], (old = []) => [...old.filter((v) => v._id !== saved._id), saved]);
      queryClient.invalidateQueries({ queryKey: ["dispatch-vehicles"] });
      onSaved?.(saved);
      onClose();
    },
    onError: (error) => message.error(dispatchError(error, "Couldn't save the vehicle")),
  });

  return (
    <Modal
      title={vehicle._id ? "Edit vehicle" : "Add vehicle"}
      open
      onCancel={onClose}
      okText="Save"
      onOk={() => form.submit()}
      confirmLoading={save.isPending}
      destroyOnClose
    >
      <Form form={form} layout="vertical" preserve={false} initialValues={vehicle} onFinish={(v) => save.mutate({ ...v, _id: vehicle._id })}>
        <Form.Item name="name" label="Name" rules={[{ required: true, whitespace: true, message: "Give the vehicle a name" }]}>
          <Input placeholder="Van 1" maxLength={80} autoFocus />
        </Form.Item>
        <Form.Item name="plate" label="Number plate" rules={[{ required: true, whitespace: true, message: "Enter the number plate" }]}>
          <Input placeholder="KDA 123A" maxLength={20} />
        </Form.Item>
        <Form.Item name="kind" label="Type">
          <Select options={VEHICLE_KINDS} />
        </Form.Item>
      </Form>
    </Modal>
  );
};

export default VehicleModal;
