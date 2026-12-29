import React, { useState } from "react";
import { Button, Switch, Table, message } from "antd";
import { PlusOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { dispatchError, fetchVehicles, saveVehicle, type Vehicle } from "@services/dispatch";
import VehicleModal from "./VehicleModal";
import { VEHICLE_KINDS } from "./shared";

const VehiclesPanel: React.FC = () => {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Partial<Vehicle> | null>(null);
  const { data: vehicles = [], isLoading } = useQuery({
    queryKey: ["dispatch-vehicles"],
    queryFn: () => fetchVehicles("DISPATCH_VEHICLES_MANAGE"),
  });
  const save = useMutation({
    mutationFn: saveVehicle,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["dispatch-vehicles"] }),
    onError: (error) => message.error(dispatchError(error, "Couldn't save the vehicle")),
  });

  return (
    <>
      <div style={{ textAlign: "right", marginBottom: 12 }}>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setEditing({ kind: "car" })}>
          Add vehicle
        </Button>
      </div>
      <Table<Vehicle>
        rowKey="_id"
        size="small"
        loading={isLoading}
        dataSource={vehicles}
        pagination={false}
        scroll={{ x: 480 }}
        locale={{ emptyText: "No vehicles yet. Add the ones your crew and riders use." }}
        columns={[
          { title: "Name", dataIndex: "name" },
          { title: "Number plate", dataIndex: "plate" },
          { title: "Type", dataIndex: "kind", render: (kind) => VEHICLE_KINDS.find((k) => k.value === kind)?.label },
          {
            title: "In use",
            dataIndex: "is_active",
            render: (on: boolean, v) => (
              <Switch size="small" checked={on} aria-label={`${v.name} in use`} onChange={(is_active) => save.mutate({ _id: v._id, is_active })} />
            ),
          },
          { title: "", key: "edit", align: "right", render: (_, v) => <Button type="link" size="small" onClick={() => setEditing(v)}>Edit</Button> },
        ]}
      />
      {editing && <VehicleModal vehicle={editing} onClose={() => setEditing(null)} />}
    </>
  );
};

export default VehiclesPanel;
