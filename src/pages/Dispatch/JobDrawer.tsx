import React, { useState } from "react";
import { Alert, Button, Descriptions, Drawer, Form, Input, Modal, Select, Space, Spin, Tag, Timeline, Typography, message } from "antd";
import { BellOutlined, EnvironmentOutlined, PhoneOutlined, SwapOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import {
  alertCrewAgain,
  assignJob,
  cancelJob,
  dispatchError,
  fetchJob,
  fetchVehicles,
  setJobStatus,
  setJobVehicle,
  viewPermission,
  type DispatchJob,
  type DispatchTypeConfig,
  type Place,
} from "@services/dispatch";
import CrewFields from "./CrewFields";
import { PRIORITY_TAG, WORDS, eventLabel, mapUrl, statusLabel } from "./shared";
import { showWarnings } from "./warnings";

const { Text } = Typography;
const CLOSED = ["completed", "failed", "cancelled"];

const PlaceLink: React.FC<{ place: Place }> = ({ place }) =>
  place.address ? (
    <a href={mapUrl(place)} target="_blank" rel="noreferrer">
      <EnvironmentOutlined /> {place.address}
    </a>
  ) : (
    <Text type="secondary">Not given</Text>
  );

const JobDrawer: React.FC<{ type: DispatchTypeConfig; jobId: string | null; onClose: () => void }> = ({ type, jobId, onClose }) => {
  const queryClient = useQueryClient();
  const [assigning, setAssigning] = useState(false);
  const [reasonFor, setReasonFor] = useState<"cancel" | "failed" | null>(null);
  const words = WORDS[type.key];

  const { data: job, isError, refetch } = useQuery({
    queryKey: ["dispatch-job", jobId],
    queryFn: () => fetchJob(type, jobId as string),
    enabled: !!jobId,
    refetchInterval: 5_000,
  });
  const { data: vehicles = [] } = useQuery({
    queryKey: ["dispatch-vehicles"],
    queryFn: () => fetchVehicles(viewPermission(type)),
    enabled: !!jobId,
  });

  const changed = () => {
    queryClient.invalidateQueries({ queryKey: ["dispatch-job", jobId] });
    queryClient.invalidateQueries({ queryKey: ["dispatch-jobs"] });
    queryClient.invalidateQueries({ queryKey: ["dispatch-crew"] });
  };
  const act = useMutation({
    mutationFn: (run: () => Promise<DispatchJob>) => run(),
    onSuccess: () => setReasonFor(null),
    onError: (error) => message.error(dispatchError(error, "That didn't work. Try again.")),
    onSettled: changed,
  });

  const open = !!job && !CLOSED.includes(job.status);
  const canAct = type.can_manage && open;
  const underway = open && !["pending", "offered"].includes(job.status);
  const waiting = !!job?.crew.some((c) => c.response === "pending");

  return (
    <Drawer
      title={
        job ? (
          <Space>
            {job.job_number}
            {job.priority !== "normal" && <Tag color={PRIORITY_TAG[job.priority]}>{job.priority}</Tag>}
          </Space>
        ) : (
          "Job"
        )
      }
      open={!!jobId}
      onClose={onClose}
      width={Math.min(520, window.innerWidth)}
    >
      {isError ? (
        <Alert type="error" showIcon message="Couldn't load this job" action={<Button size="small" onClick={() => refetch()}>Try again</Button>} />
      ) : !job ? (
        <div style={{ textAlign: "center", padding: 40 }}>
          <Spin />
        </div>
      ) : (
        <Space direction="vertical" size={16} style={{ width: "100%" }}>
          {open && job.alert.unanswered && (
            <Alert type="error" showIcon message="Nobody has accepted" description="Call the crew, alert them again, or send someone else." />
          )}
          {job.status === "offered" && !job.alert.unanswered && (
            <Alert
              type="warning"
              showIcon
              message={job.alert.round === 2 ? "No answer yet, so everyone else on duty has been asked" : "Alerting the crew until someone accepts"}
            />
          )}

          <Descriptions column={1} size="small" bordered>
            <Descriptions.Item label="Status">{statusLabel(type, job.status)}</Descriptions.Item>
            {!!job.closed_reason && <Descriptions.Item label="Reason">{job.closed_reason}</Descriptions.Item>}
            <Descriptions.Item label="Contact">
              {job.contact_name} {job.contact_phone && <a href={`tel:${job.contact_phone}`}><PhoneOutlined /> {job.contact_phone}</a>}
              {!job.contact_name && !job.contact_phone && <Text type="secondary">Not given</Text>}
            </Descriptions.Item>
            <Descriptions.Item label="From"><PlaceLink place={job.pickup} /></Descriptions.Item>
            <Descriptions.Item label="To"><PlaceLink place={job.dropoff} /></Descriptions.Item>
            {!!job.notes && <Descriptions.Item label="Notes">{job.notes}</Descriptions.Item>}
            <Descriptions.Item label={type.key === "ambulance" ? "Crew" : "Rider"}>
              {job.crew.length ? (
                <Space direction="vertical" size={2}>
                  {job.crew.map((c) => (
                    <span key={c.user_id}>
                      {c.name}{" "}
                      <Tag color={{ accepted: "green", pending: "gold", declined: "default" }[c.response]}>
                        {{ accepted: "Accepted", pending: "No answer yet", declined: "Declined" }[c.response]}
                      </Tag>
                      {c.reason && <Text type="secondary">{c.reason}</Text>}
                    </span>
                  ))}
                </Space>
              ) : (
                <Text type="secondary">Nobody yet</Text>
              )}
            </Descriptions.Item>
            <Descriptions.Item label="Vehicle">
              {canAct && job.crew.length ? (
                <Select
                  allowClear
                  size="small"
                  style={{ minWidth: 200 }}
                  placeholder="Choose a vehicle"
                  value={job.vehicle?._id}
                  onChange={(id?: string) => act.mutate(() => setJobVehicle(job, id ?? null))}
                  options={vehicles
                    .filter((v) => v.is_active || v._id === job.vehicle?._id)
                    .map((v) => ({ value: v._id, label: `${v.name} · ${v.plate}` }))}
                />
              ) : job.vehicle ? (
                `${job.vehicle.name} · ${job.vehicle.plate}`
              ) : (
                <Text type="secondary">None</Text>
              )}
            </Descriptions.Item>
          </Descriptions>

          {canAct && (
            <Space wrap>
              {underway && job.next_step && (
                <Button type="primary" loading={act.isPending} onClick={() => act.mutate(() => setJobStatus(job, job.next_step!.key))}>
                  Mark as {job.next_step.label.toLowerCase()}
                </Button>
              )}
              {!underway && (
                <Button type={job.status === "pending" || job.alert.unanswered ? "primary" : "default"} icon={<SwapOutlined />} onClick={() => setAssigning(true)}>
                  {job.crew.length ? "Send someone else" : `Choose ${words.crew}`}
                </Button>
              )}
              {job.status === "offered" && waiting && (
                <>
                  <Button icon={<BellOutlined />} loading={act.isPending} onClick={() => act.mutate(() => alertCrewAgain(job))}>
                    Alert again
                  </Button>
                  <Button onClick={() => act.mutate(() => setJobStatus(job, "accepted"))}>They accepted by phone</Button>
                </>
              )}
              {underway && <Button icon={<SwapOutlined />} onClick={() => setAssigning(true)}>Send someone else</Button>}
              {underway && <Button onClick={() => setReasonFor("failed")}>Couldn't be completed</Button>}
              <Button danger onClick={() => setReasonFor("cancel")}>Cancel {words.job}</Button>
            </Space>
          )}

          <div>
            <Text strong style={{ display: "block", marginBottom: 12 }}>What happened</Text>
            <Timeline
              items={[...(job.history ?? [])].reverse().map((h, i) => ({
                key: i,
                children: (
                  <>
                    <Text>{eventLabel(type, h.event)}</Text>
                    {h.notes && <Text type="secondary"> {h.notes}</Text>}
                    <Text type="secondary" style={{ display: "block", fontSize: 12 }}>
                      {dayjs(h.at).format("DD MMM, HH:mm:ss")}
                      {h.by_name && ` · ${h.by_name}`}
                      {h.lat != null && h.lng != null && (
                        <>
                          {" · "}
                          <a href={mapUrl({ address: "", lat: h.lat, lng: h.lng })} target="_blank" rel="noreferrer">
                            where they were
                          </a>
                        </>
                      )}
                    </Text>
                  </>
                ),
              }))}
            />
          </div>

          <AssignModal type={type} job={job} open={assigning} onClose={() => setAssigning(false)} onDone={changed} />
          <ReasonModal
            title={reasonFor === "cancel" ? `Cancel ${job.job_number}?` : `Why couldn't ${job.job_number} be completed?`}
            open={!!reasonFor}
            saving={act.isPending}
            onClose={() => setReasonFor(null)}
            onSave={(reason) => act.mutate(() => (reasonFor === "cancel" ? cancelJob(job, reason) : setJobStatus(job, "failed", reason)))}
          />
        </Space>
      )}
    </Drawer>
  );
};

const AssignModal: React.FC<{ type: DispatchTypeConfig; job: DispatchJob; open: boolean; onClose: () => void; onDone: () => void }> = ({
  type,
  job,
  open,
  onClose,
  onDone,
}) => {
  const [form] = Form.useForm<{ user_ids: string[]; vehicle_id?: string }>();
  const assign = useMutation({
    mutationFn: (v: { user_ids: string[]; vehicle_id?: string }) => assignJob(job, v.user_ids, v.vehicle_id ?? null),
    onSuccess: ({ warnings }) => {
      message.success(`${job.job_number} sent`);
      showWarnings(warnings);
      onClose();
    },
    onError: (error) => message.error(dispatchError(error, "Couldn't send the job")),
    onSettled: onDone,
  });
  return (
    <Modal
      title={`Who should take ${job.job_number}?`}
      open={open}
      onCancel={onClose}
      okText="Send"
      onOk={() => form.submit()}
      confirmLoading={assign.isPending}
      destroyOnClose
    >
      {job.crew.some((c) => c.response === "accepted") && (
        <Alert type="warning" showIcon style={{ marginBottom: 16 }} message="Someone is already on this. They will be told it was given to someone else." />
      )}
      <Form form={form} layout="vertical" preserve={false} onFinish={(v) => assign.mutate(v)} initialValues={{ vehicle_id: job.vehicle?._id }}>
        <CrewFields type={type} required exceptJobId={job._id} />
      </Form>
    </Modal>
  );
};

const ReasonModal: React.FC<{ title: string; open: boolean; saving: boolean; onClose: () => void; onSave: (reason: string) => void }> = ({
  title,
  open,
  saving,
  onClose,
  onSave,
}) => {
  const [form] = Form.useForm<{ reason: string }>();
  return (
    <Modal title={title} open={open} onCancel={onClose} cancelText="Go back" okText="Save" onOk={() => form.submit()} confirmLoading={saving} destroyOnClose>
      <Form form={form} layout="vertical" preserve={false} onFinish={(v) => onSave(v.reason.trim())}>
        <Form.Item name="reason" label="Reason" rules={[{ required: true, whitespace: true, message: "Give a reason" }]}>
          <Input.TextArea rows={2} maxLength={300} autoFocus />
        </Form.Item>
      </Form>
    </Modal>
  );
};

export default JobDrawer;
