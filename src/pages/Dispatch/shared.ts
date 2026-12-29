import dayjs from "dayjs";
import type { DispatchJob, DispatchType, DispatchTypeConfig, Place, VehicleKind } from "@services/dispatch";

export const PRIORITY_TAG = { normal: "default", urgent: "orange", emergency: "red" } as const;

export const PRIORITY_OPTIONS = [
  { value: "normal", label: "Normal" },
  { value: "urgent", label: "Urgent" },
  { value: "emergency", label: "Emergency" },
];

export const VEHICLE_KINDS: { value: VehicleKind; label: string }[] = [
  { value: "ambulance", label: "Ambulance" },
  { value: "motorbike", label: "Motorbike" },
  { value: "bicycle", label: "Bicycle" },
  { value: "car", label: "Car" },
  { value: "van", label: "Van" },
  { value: "truck", label: "Truck" },
  { value: "other", label: "Other" },
];

/** What each kind of job calls things. */
export const WORDS: Record<DispatchType, { job: string; create: string; pickup: string; dropoff: string; crew: string; notes: string }> = {
  ambulance: {
    job: "trip",
    create: "New vehicle trip",
    pickup: "Pick up from",
    dropoff: "Take to",
    crew: "crew",
    notes: "What it is for, and how to find them",
  },
  delivery: { job: "delivery", create: "New delivery", pickup: "Pick up from", dropoff: "Deliver to", crew: "rider", notes: "What to carry, and how to find them" },
};

/** The board's columns: needing a crew, waiting for an answer, then the type's own steps. */
export const boardColumns = (type: DispatchTypeConfig) => {
  const colors = ["#0ea5e9", "#7c3aed", "#0891b2"];
  return [
    { key: "pending", label: `Needs a ${WORDS[type.key].crew}`, color: "#dc2626" },
    { key: "offered", label: "Waiting for an answer", color: "#f59e0b" },
    { key: "accepted", label: "Accepted", color: "#16a34a" },
    ...type.steps.slice(0, -1).map((s, i) => ({ ...s, color: colors[i % colors.length] })),
  ];
};

/** Where a job sits on the board. One that nobody answered needs a crew again. */
export const columnOf = (job: DispatchJob) => (job.status === "offered" && job.alert.unanswered ? "pending" : job.status);

export const statusLabel = (type: DispatchTypeConfig, status: string) =>
  ({ pending: "Not assigned", offered: "Waiting for an answer", accepted: "Accepted", failed: "Not completed", cancelled: "Cancelled" })[status] ??
  type.steps.find((s) => s.key === status)?.label ??
  status;

const EVENT_LABEL: Record<string, string> = {
  created: "Created",
  edited: "Details changed",
  offered: "Sent to",
  offered_to_others: "No answer. Also sent to",
  alerted_again: "Alerted again",
  unanswered: "Nobody accepted",
  declined: "Declined",
};
export const eventLabel = (type: DispatchTypeConfig, event: string) => EVENT_LABEL[event] ?? statusLabel(type, event);

/** Coordinates from "-1.29, 36.82" or a pasted Google Maps link, if it holds any. */
export const parsePin = (text?: string): { lat: number; lng: number } | null => {
  let source = (text ?? "").trim();
  try {
    source = decodeURIComponent(source);
  } catch {
    // Not URL-encoded: read it as it is
  }
  const pair = "(-?\\d{1,2}(?:\\.\\d+)?)\\s*,\\s*\\+?(-?\\d{1,3}(?:\\.\\d+)?)";
  // !3d…!4d… is the place itself; @… is only where the map was centred
  const match =
    source.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/) ??
    source.match(new RegExp(`[?&](?:q|query|ll|destination)=(?:loc:)?${pair}`)) ??
    source.match(new RegExp(`@${pair}`)) ??
    source.match(new RegExp(`^${pair}$`));
  if (!match) return null;
  const [lat, lng] = [Number(match[1]), Number(match[2])];
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
};

export const mapUrl = (place: Place) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    place.lat != null && place.lng != null ? `${place.lat},${place.lng}` : place.address
  )}`;

export const ago = (date: string) => {
  const minutes = Math.max(0, dayjs().diff(dayjs(date), "minute"));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours} h ${minutes % 60} min` : dayjs(date).format("DD MMM, HH:mm");
};
