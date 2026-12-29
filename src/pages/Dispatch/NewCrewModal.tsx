import React, { useEffect } from "react";
import { Alert, Button, Form, Input, Modal, Select, message } from "antd";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PhoneInput } from "@components/PhoneNumber/PhoneNumber";
import { getPhoneNumber } from "@components/PhoneNumber/utils/formatPhoneNumberUtil";
import { getPermissionChecker } from "@utils/getPermissionChecker";
import { canTake, createCrewMember, createCrewRole, dispatchError, fetchRoles, type CrewRole, type DispatchTypeConfig } from "@services/dispatch";

const NEW_ROLE = "new";
const ROLES_KEY = ["dispatch-roles"];

interface Values {
  fullname: string;
  email: string;
  phoneNumber?: unknown;
  pin: string;
  role: string;
  role_name?: string;
}

const randomPin = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 10_000).padStart(4, "0");

/** Adds a staff member who takes this kind of job, with an existing crew role or a new one. */
const NewCrewModal: React.FC<{ type: DispatchTypeConfig; onClose: () => void; onAdded: (name: string, pin: string) => void }> = ({
  type,
  onClose,
  onAdded,
}) => {
  const [form] = Form.useForm<Values>();
  const queryClient = useQueryClient();
  const role = Form.useWatch("role", form);
  const canCreateRole = getPermissionChecker()("ROLES_CREATE");
  const { data: roles, isLoading, isError } = useQuery({ queryKey: ROLES_KEY, queryFn: fetchRoles });
  const crewRoles = (roles ?? []).filter((r) => canTake(r, type.key));
  const firstRole = crewRoles[0]?._id ?? (canCreateRole ? NEW_ROLE : undefined);

  useEffect(() => {
    if (roles && !form.getFieldValue("role")) form.setFieldValue("role", firstRole);
  }, [roles, firstRole, form]);

  const add = useMutation({
    mutationFn: async (v: Values) => {
      let roleId = v.role;
      if (roleId === NEW_ROLE) {
        const created = await createCrewRole(type, (v.role_name ?? "").trim());
        roleId = created._id;
        // If adding the person fails next (say, the email is taken), trying
        // again must use this role and not make a second one
        queryClient.setQueryData<CrewRole[]>(ROLES_KEY, (old = []) => [...old, created]);
        form.setFieldValue("role", roleId);
        queryClient.invalidateQueries({ queryKey: ["roles"] });
      }
      await createCrewMember({
        fullname: v.fullname.trim(),
        email: v.email.trim(),
        phone: getPhoneNumber(v.phoneNumber) || undefined,
        pin: v.pin,
        roleId,
      });
    },
    onSuccess: (_, v) => {
      queryClient.invalidateQueries({ queryKey: ["dispatch-crew"] });
      queryClient.invalidateQueries({ queryKey: ["users"] });
      onAdded(v.fullname.trim(), v.pin);
      onClose();
    },
    onError: (error) => {
      const field = (error as { response?: { data?: { field?: string } } })?.response?.data?.field;
      const text = dispatchError(error, "Couldn't add this person");
      if (field === "pin" || field === "email") form.setFields([{ name: field, errors: [text] }]);
      else message.error(text);
    },
  });

  return (
    <Modal
      title={`Add ${type.crew_label.toLowerCase()}`}
      open
      width={600}
      onCancel={onClose}
      okText="Add"
      onOk={() => form.submit()}
      okButtonProps={{ disabled: !roles }}
      confirmLoading={add.isPending}
      maskClosable={false}
      destroyOnClose
    >
      {isError && <Alert type="error" showIcon message="Couldn't load the roles. Close this and try again." style={{ marginBottom: 16 }} />}
      <Form<Values>
        form={form}
        layout="vertical"
        preserve={false}
        onFinish={(v) => add.mutate(v)}
        initialValues={{ pin: randomPin(), role_name: type.crew_label }}
      >
        <Form.Item name="fullname" label="Full name" rules={[{ required: true, whitespace: true, message: "Enter their full name" }]}>
          <Input autoFocus maxLength={120} />
        </Form.Item>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0 12px" }}>
          <div style={{ flex: "1 1 240px" }}>
            <Form.Item name="email" label="Email" rules={[{ required: true, pattern: /^\s*\S+@\S+\.\S+\s*$/, message: "Enter a valid email" }]}>
              <Input type="email" />
            </Form.Item>
          </div>
          <div style={{ flex: "1 1 240px" }}>
            <PhoneInput label="Phone" owner="phoneNumber" required={false} />
          </div>
        </div>
        <Form.Item label="4-digit PIN" required tooltip="They sign in to Base One App with your company code and this PIN">
          <div style={{ display: "flex", gap: 8 }}>
            <Form.Item name="pin" noStyle rules={[{ required: true, pattern: /^[0-9]{4}$/, message: "The PIN must be 4 digits" }]}>
              <Input maxLength={4} inputMode="numeric" autoComplete="off" aria-label="4-digit PIN" />
            </Form.Item>
            <Button onClick={() => form.setFields([{ name: "pin", value: randomPin(), errors: [] }])}>New PIN</Button>
          </div>
        </Form.Item>
        <Form.Item name="role" label="Role" rules={[{ required: true, message: "Choose a role" }]}>
          <Select
            loading={isLoading}
            placeholder="Choose a role"
            notFoundContent={isLoading ? "Loading…" : "No crew role yet. Ask an admin to create one."}
            options={[
              ...crewRoles.map((r) => ({ value: r._id, label: r.role_type })),
              ...(canCreateRole && roles ? [{ value: NEW_ROLE, label: "+ Create a new role" }] : []),
            ]}
          />
        </Form.Item>
        {role === NEW_ROLE && (
          <Form.Item
            name="role_name"
            label="New role name"
            extra="It can only take these jobs in Base One App. You can change that later in the role settings."
            rules={[
              { required: true, whitespace: true, message: "Name the role" },
              {
                validator: (_, name?: string) =>
                  roles?.some((r) => r.role_type.trim().toLowerCase() === name?.trim().toLowerCase())
                    ? Promise.reject(new Error("There is already a role with this name"))
                    : Promise.resolve(),
              },
            ]}
          >
            <Input maxLength={60} />
          </Form.Item>
        )}
      </Form>
    </Modal>
  );
};

export default NewCrewModal;
