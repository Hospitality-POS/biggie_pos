import { BASE_URL } from "@utils/config";
import axiosInstance from "./request";

const url = (path: string) => `${BASE_URL}/dispatch${path}`;
// Name the permission each call needs, so the request guard doesn't guess from the URL
const as = (permission: string) => ({ headers: { "x-permission": permission } });
const unwrap = <T>(res: { data: { data: T } }) => res.data.data;

/** The API's message, for showing to the user. */
export const dispatchError = (error: unknown, fallback: string): string =>
  (error as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback;

export type DispatchType = "ambulance" | "delivery";
export type DispatchPriority = "normal" | "urgent" | "emergency";
export type VehicleKind = "ambulance" | "motorbike" | "bicycle" | "car" | "van" | "truck" | "other";

export interface DispatchStep {
  key: string;
  label: string;
}

export interface DispatchTypeConfig {
  key: DispatchType;
  label: string;
  crew_label: string;
  steps: DispatchStep[];
  dropoff_required: boolean;
  can_view: boolean;
  can_manage: boolean;
  works_on: boolean;
}

export interface DispatchConfig {
  types: DispatchTypeConfig[];
  can_manage_vehicles: boolean;
  push_enabled: boolean;
}

export interface Vehicle {
  _id: string;
  name: string;
  plate: string;
  kind: VehicleKind;
  is_active: boolean;
}

export interface CrewMember {
  _id: string;
  name: string;
  phone: string;
  on_duty: boolean;
  on_duty_since: string | null;
  has_phone: boolean;
  jobs: { _id: string; job_number: string }[];
}

export interface Place {
  address: string;
  lat?: number | null;
  lng?: number | null;
}

export interface DispatchJob {
  _id: string;
  type: DispatchType;
  job_number: string;
  priority: DispatchPriority;
  /** pending, offered, accepted, one of the type's steps, failed or cancelled */
  status: string;
  contact_name?: string;
  contact_phone?: string;
  pickup: Place;
  dropoff: Place;
  notes?: string;
  vehicle_id?: string | null;
  vehicle: Pick<Vehicle, "_id" | "name" | "plate" | "kind"> | null;
  crew: { user_id: string; name: string; response: "pending" | "accepted" | "declined"; round: 1 | 2; reason?: string }[];
  alert: { round: number; count: number; unanswered: boolean };
  next_step: DispatchStep | null;
  closed_at?: string | null;
  closed_reason?: string;
  createdAt: string;
  /** Only on a single job */
  history?: { event: string; by_name?: string; at: string; notes?: string; lat?: number | null; lng?: number | null }[];
}

export interface JobInput {
  type: DispatchType;
  priority: DispatchPriority;
  contact_name?: string;
  contact_phone?: string;
  pickup: Place;
  dropoff: Place;
  notes?: string;
  vehicle_id?: string | null;
  user_ids?: string[];
}

/** A sent-out job, and what the dispatcher should know (a phone that can't ring…). */
export interface SentJob {
  data: DispatchJob;
  warnings: string[];
}

export const viewPermission = (type: DispatchTypeConfig) =>
  type.can_manage ? managePermission(type.key) : `DISPATCH_${type.key.toUpperCase()}_VIEW`;
const managePermission = (type: DispatchType) => `DISPATCH_${type.toUpperCase()}_MANAGE`;

export const fetchDispatchConfig = async (): Promise<DispatchConfig> => unwrap(await axiosInstance.get(url("/config")));

export const fetchCrew = async (type: DispatchTypeConfig): Promise<CrewMember[]> =>
  unwrap(await axiosInstance.get(url("/crew"), { params: { type: type.key }, ...as(viewPermission(type)) }));

export const fetchJobs = async (type: DispatchTypeConfig, open: boolean): Promise<DispatchJob[]> =>
  unwrap(await axiosInstance.get(url("/jobs"), { params: { type: type.key, open: String(open) }, ...as(viewPermission(type)) }));

export const fetchJob = async (type: DispatchTypeConfig, id: string): Promise<DispatchJob> =>
  unwrap(await axiosInstance.get(url(`/jobs/${id}`), as(viewPermission(type))));

export const createJob = async (input: JobInput): Promise<SentJob> =>
  (await axiosInstance.post(url("/jobs"), input, as(managePermission(input.type)))).data;

export const assignJob = async (job: DispatchJob, user_ids: string[], vehicle_id: string | null): Promise<SentJob> =>
  (await axiosInstance.post(url(`/jobs/${job._id}/assign`), { user_ids, vehicle_id }, as(managePermission(job.type)))).data;

export const alertCrewAgain = async (job: DispatchJob): Promise<DispatchJob> =>
  unwrap(await axiosInstance.post(url(`/jobs/${job._id}/alert`), {}, as(managePermission(job.type))));

export const setJobStatus = async (job: DispatchJob, status: string, reason?: string): Promise<DispatchJob> =>
  unwrap(await axiosInstance.post(url(`/jobs/${job._id}/status`), { status, reason }, as(managePermission(job.type))));

export const cancelJob = async (job: DispatchJob, reason: string): Promise<DispatchJob> =>
  unwrap(await axiosInstance.post(url(`/jobs/${job._id}/cancel`), { reason }, as(managePermission(job.type))));

export const setJobVehicle = async (job: DispatchJob, vehicle_id: string | null): Promise<DispatchJob> =>
  unwrap(await axiosInstance.patch(url(`/jobs/${job._id}`), { vehicle_id }, as(managePermission(job.type))));

export const fetchVehicles = async (permission: string): Promise<Vehicle[]> =>
  unwrap(await axiosInstance.get(url("/vehicles"), as(permission)));

export const saveVehicle = async (vehicle: Partial<Vehicle>): Promise<Vehicle> => {
  const { _id, ...fields } = vehicle;
  const auth = as("DISPATCH_VEHICLES_MANAGE");
  return unwrap(
    _id ? await axiosInstance.patch(url(`/vehicles/${_id}`), fields, auth) : await axiosInstance.post(url("/vehicles"), fields, auth)
  );
};

export interface CrewRole {
  _id: string;
  role_type: string;
  permissions: string[];
}

export interface NewCrewMember {
  fullname: string;
  email: string;
  phone?: string;
  pin: string;
  roleId: string;
}

const workPermission = (type: DispatchType) => `DISPATCH_${type.toUpperCase()}_WORK`;

/** Every role of the business, and whether it can take this kind of job. */
export const fetchRoles = async (): Promise<CrewRole[]> =>
  (await axiosInstance.get(`${BASE_URL}/users/fetch-role-type/all`, as("ROLES_VIEW"))).data;

export const canTake = (role: CrewRole, type: DispatchType) => !!role.permissions?.includes(workPermission(type));

/** A role that takes this kind of job in Base One App and does nothing else. */
export const createCrewRole = async (type: DispatchTypeConfig, name: string): Promise<CrewRole> =>
  (
    await axiosInstance.post(
      `${BASE_URL}/users/new-role-type`,
      {
        role_type: name,
        description: `${type.crew_label}: takes jobs in Base One App`,
        permissions: [workPermission(type.key), "NOTIFICATIONS_VIEW_MY", "NOTIFICATIONS_MARK_READ"],
        modules: ["dispatch"],
      },
      as("ROLES_CREATE")
    )
  ).data;

/** Adds a staff member of this branch who signs in with a PIN. */
export const createCrewMember = async (member: NewCrewMember): Promise<{ user: { _id: string; fullname: string } }> =>
  (
    await axiosInstance.post(
      `${BASE_URL}/users/register`,
      { ...member, username: member.email, preferredAuthMethod: "pin", shop_id: localStorage.getItem("shopId") },
      as("USERS_CREATE")
    )
  ).data;
