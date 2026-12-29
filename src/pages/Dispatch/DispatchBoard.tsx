import React, { useState } from "react";
import { Alert, Button, Card, Empty, Segmented, Space, Spin, Table, Tag, Typography } from "antd";
import { PlusOutlined, ReloadOutlined, WarningOutlined } from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import dayjs from "dayjs";
import { fetchCrew, fetchJobs, type DispatchJob, type DispatchTypeConfig } from "@services/dispatch";
import JobDrawer from "./JobDrawer";
import NewJobModal from "./NewJobModal";
import { PRIORITY_TAG, WORDS, ago, boardColumns, columnOf, statusLabel } from "./shared";

const { Text } = Typography;
const RANK = { emergency: 0, urgent: 1, normal: 2 };

/** The live board for one kind of job: what needs a crew, who is out, and what's done. */
const DispatchBoard: React.FC<{ type: DispatchTypeConfig; pushEnabled: boolean }> = ({ type, pushEnabled }) => {
  const [view, setView] = useState<"open" | "closed">("open");
  const [creating, setCreating] = useState(false);
  const [openJob, setOpenJob] = useState<string | null>(null);
  const words = WORDS[type.key];

  const { data: jobs = [], isLoading, isFetching, isError, refetch } = useQuery({
    queryKey: ["dispatch-jobs", type.key, view],
    queryFn: () => fetchJobs(type, view === "open"),
    // The board is how the dispatcher learns a crew accepted or nobody did
    refetchInterval: view === "open" ? 5_000 : 60_000,
  });
  const { data: crew = [] } = useQuery({ queryKey: ["dispatch-crew", type.key], queryFn: () => fetchCrew(type), refetchInterval: 30_000 });
  const onDuty = crew.filter((m) => m.on_duty);
  const free = onDuty.filter((m) => !m.jobs.length).length;

  return (
    <Space direction="vertical" size={14} style={{ width: "100%" }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
        <div style={{ flex: "1 1 220px" }}>
          <Text strong style={{ fontSize: 16, display: "block" }}>
            {type.key === "ambulance" ? "Vehicle trips" : "Deliveries"}
          </Text>
          <Text type="secondary" style={{ fontSize: 12.5 }}>
            {onDuty.length} on duty · {free} free
          </Text>
        </div>
        <Segmented
          value={view}
          onChange={(v) => setView(v as "open" | "closed")}
          options={[
            { value: "open", label: "Now" },
            { value: "closed", label: "Finished" },
          ]}
        />
        <Button icon={<ReloadOutlined spin={isFetching} />} onClick={() => refetch()} aria-label="Refresh" />
        {type.can_manage && (
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreating(true)}>
            {words.create}
          </Button>
        )}
      </div>

      {!pushEnabled && <Alert type="warning" showIcon message="Phone alerts are not set up on the server. Call the crew when you send a job." />}
      {isError && (
        <Alert
          type="error"
          showIcon
          message="This board is not up to date. Check your connection."
          action={<Button size="small" onClick={() => refetch()}>Try again</Button>}
        />
      )}

      {isLoading ? (
        <div style={{ textAlign: "center", padding: 40 }}>
          <Spin />
        </div>
      ) : view === "closed" ? (
        <Table<DispatchJob>
          rowKey="_id"
          size="small"
          dataSource={jobs}
          scroll={{ x: 720 }}
          onRow={(j) => ({ onClick: () => setOpenJob(j._id), style: { cursor: "pointer" } })}
          locale={{ emptyText: "Nothing finished yet" }}
          columns={[
            { title: "Number", dataIndex: "job_number" },
            { title: "Finished", dataIndex: "closed_at", render: (d) => (d ? dayjs(d).format("DD MMM, HH:mm") : "") },
            { title: "From", dataIndex: ["pickup", "address"], ellipsis: true },
            { title: "To", dataIndex: ["dropoff", "address"], ellipsis: true },
            { title: type.crew_label, key: "crew", render: (_, j) => j.crew.filter((c) => c.response === "accepted").map((c) => c.name).join(", ") },
            {
              title: "Result",
              dataIndex: "status",
              render: (s) => <Tag color={s === "completed" ? "green" : s === "failed" ? "red" : "default"}>{statusLabel(type, s)}</Tag>,
            },
          ]}
        />
      ) : !jobs.length ? (
        !isError && <Empty description={`No ${words.job === "trip" ? "trips" : "deliveries"} right now`} image={Empty.PRESENTED_IMAGE_SIMPLE} style={{ padding: "40px 0" }} />
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 12 }}>
          {boardColumns(type).map((column) => {
            const list = jobs
              .filter((j) => columnOf(j) === column.key)
              .sort((a, b) => RANK[a.priority] - RANK[b.priority] || a.createdAt.localeCompare(b.createdAt));
            return (
              <div key={column.key} style={{ background: "#f8fafc", border: "1px solid #eef2f7", borderRadius: 12, padding: 10, minHeight: 160 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
                  <span style={{ width: 8, height: 8, borderRadius: 4, background: column.color }} />
                  <Text strong>{column.label}</Text>
                  <Text type="secondary" style={{ marginLeft: "auto", fontSize: 12 }}>
                    {list.length}
                  </Text>
                </div>
                <Space direction="vertical" size={8} style={{ width: "100%" }}>
                  {list.map((j) => (
                    <JobCard key={j._id} job={j} color={column.color} onOpen={() => setOpenJob(j._id)} />
                  ))}
                </Space>
              </div>
            );
          })}
        </div>
      )}

      {creating && <NewJobModal type={type} open onClose={() => setCreating(false)} />}
      <JobDrawer type={type} jobId={openJob} onClose={() => setOpenJob(null)} />
    </Space>
  );
};

const JobCard: React.FC<{ job: DispatchJob; color: string; onOpen: () => void }> = ({ job, color, onOpen }) => {
  const going = job.crew.filter((c) => c.response !== "declined");
  return (
    <Card
      size="small"
      hoverable
      tabIndex={0}
      role="button"
      onClick={onOpen}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onOpen()}
      style={{ borderLeft: `3px solid ${color}`, borderRadius: 8 }}
      bodyStyle={{ padding: "8px 10px" }}
    >
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "2px 6px" }}>
        <Text strong style={{ whiteSpace: "nowrap" }}>{job.job_number}</Text>
        {job.priority !== "normal" && <Tag color={PRIORITY_TAG[job.priority]} style={{ marginRight: 0 }}>{job.priority}</Tag>}
      </div>
      <Text ellipsis style={{ display: "block", fontSize: 13 }}>{job.pickup.address}</Text>
      <Text type="secondary" ellipsis style={{ display: "block", fontSize: 12 }}>
        {going.length ? going.map((c) => c.name).join(", ") : "Nobody assigned"}
      </Text>
      <Text type="secondary" style={{ fontSize: 12 }}>{ago(job.createdAt)}</Text>
      {job.alert.unanswered && (
        <Text type="danger" style={{ display: "block", fontSize: 12 }}>
          <WarningOutlined /> Nobody accepted
        </Text>
      )}
    </Card>
  );
};

export default DispatchBoard;
