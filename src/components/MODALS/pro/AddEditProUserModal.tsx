import React, { useEffect, useRef, useState } from "react";
import {
  Avatar,
  Button,
  Checkbox,
  Col,
  Drawer,
  Empty,
  Form,
  Input,
  InputNumber,
  Row,
  Segmented,
  Select,
  Skeleton,
  Space,
  Switch,
  Typography,
  Upload,
  message,
} from "antd";
import { useLocation } from "react-router-dom";
import { ModalForm } from "@ant-design/pro-components";
import {
  CameraOutlined,
  EditOutlined,
  PlusOutlined,
  ThunderboltOutlined,
  UserOutlined,
  UsergroupAddOutlined,
} from "@ant-design/icons";
import useAddEditUserModal from "../Hooks/useAddEditUserModal";
import { fetchUserRoles, updateUsers } from "@services/users";
import { fetchAllCategories } from "@services/categories";
import ShowConfirm from "@utils/ConfirmUtil";
import { User } from "src/interfaces/User";
import { PhoneInput } from "@components/PhoneNumber/PhoneNumber";
import { getPhoneNumber } from "@components/PhoneNumber/utils/formatPhoneNumberUtil";
import { reversePhoneNumber } from "@components/PhoneNumber/utils/reversePhoneNumberFormat";
import { useAppSelector } from "src/store";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchAllShops } from "@services/shops";
import { RcFile } from "antd/lib/upload";
import { UploadFile, UploadProps } from "antd/lib";

import { THEME_C } from "@utils/getPrimaryColor";

const { Text } = Typography;

// ── Palette (Dynamic Getters) ─────────────────────────────────────────────────
const C = THEME_C;

// ── Mobile hook ───────────────────────────────────────────────────────────────
const useIsMobile = () => {
  const [v, setV] = useState(
    typeof window !== "undefined" ? window.innerWidth < 768 : false
  );
  useEffect(() => {
    const h = () => setV(window.innerWidth < 768);
    window.addEventListener("resize", h);
    return () => window.removeEventListener("resize", h);
  }, []);
  return v;
};

// ── Types ─────────────────────────────────────────────────────────────────────
interface AddEditProUserModalProps {
  onAddUser?: (user: User) => void;
  actionRef?: any;
  edit?: boolean;
  data?: any;
  isProfile?: boolean;
  userId?: string;
  onUserSaved?: () => void;
  onModalClose?: () => void;
  onSuccess?: () => void;
}

// ── Category card ─────────────────────────────────────────────────────────────
const CategoryCard: React.FC<{
  category: any;
  checked: boolean;
  onChange: (id: string, checked: boolean) => void;
}> = ({ category, checked, onChange }) => (
  <label
    style={{
      padding: "10px 12px",
      border: `2px solid ${checked ? C.primary : C.border}`,
      borderRadius: 9,
      background: checked ? `${C.primary}12` : "#fff",
      cursor: "pointer",
      display: "flex",
      alignItems: "center",
      gap: 9,
      transition: "border-color 0.2s, background 0.2s",
    }}
  >
    <Checkbox
      checked={checked}
      onChange={(e) => onChange(category._id, e.target.checked)}
    />
    <Text
      style={{
        fontSize: 12,
        fontWeight: checked ? 600 : 400,
        color: checked ? C.primary : C.darkText,
        lineHeight: 1.3,
      }}
    >
      {category.name}
    </Text>
  </label>
);

// ── Photo picker — a round avatar with Upload / Change / Remove ─────────────────
const PhotoPicker: React.FC<{
  fileList: UploadFile[];
  previewImage: string | null;
  beforeUpload: (file: RcFile) => boolean;
  handleUploadChange: UploadProps["onChange"];
  name?: string;
}> = ({ fileList, previewImage, beforeUpload, handleUploadChange, name }) => {
  const initials = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 18 }}>
      <Avatar
        size={64}
        src={previewImage || undefined}
        icon={!previewImage && !initials ? <UserOutlined /> : undefined}
        style={{ background: previewImage ? undefined : `${C.primary}1a`, color: C.primary, fontWeight: 600, flexShrink: 0 }}
      >
        {!previewImage && initials}
      </Avatar>
      <div style={{ minWidth: 0 }}>
        <Space size={8} wrap>
          <Upload
            fileList={fileList}
            beforeUpload={beforeUpload}
            onChange={handleUploadChange}
            maxCount={1}
            showUploadList={false}
            accept="image/*"
            customRequest={({ onSuccess }) => setTimeout(() => onSuccess?.("ok"), 0)}
          >
            <Button size="small" icon={<CameraOutlined />} style={{ borderRadius: 7 }}>
              {previewImage ? "Change photo" : "Upload photo"}
            </Button>
          </Upload>
          {previewImage && (
            <Button
              size="small"
              type="text"
              danger
              onClick={() => handleUploadChange?.({ fileList: [], file: {} as any })}
            >
              Remove
            </Button>
          )}
        </Space>
        <Text style={{ fontSize: 11.5, color: C.subText, display: "block", marginTop: 4 }}>
          Optional · JPG or PNG, up to 5 MB
        </Text>
      </div>
    </div>
  );
};

// ── Section heading inside the form ────────────────────────────────────────────
const FieldGroup: React.FC<{ title: string; hint?: string; children: React.ReactNode }> = ({ title, hint, children }) => (
  <div style={{ marginBottom: 6 }}>
    <div style={{ marginBottom: 10, paddingTop: 4, borderTop: `1px solid ${C.border}` }}>
      <Text strong style={{ fontSize: 13, color: C.darkText, display: "block", marginTop: 12 }}>
        {title}
      </Text>
      {hint && <Text style={{ fontSize: 12, color: C.subText }}>{hint}</Text>}
    </div>
    {children}
  </div>
);

// ── How staff sign in ─────────────────────────────────────────────────────────
// PIN: a 4-digit PIN for the POS (and username for the dashboard).
// Password: email + password; the username is their email.
// OTP: email only; a one-time code is emailed each time they sign in.
// A new staff member defaults to PIN when Duka (POS) is active, else password.
type LoginMode = "pin" | "password" | "otp";

const LOGIN_MODE_OPTIONS: { value: LoginMode; label: string }[] = [
  { value: "pin", label: "PIN" },
  { value: "password", label: "Password" },
  { value: "otp", label: "OTP (email code)" },
];

const LOGIN_MODE_HINT: Record<LoginMode, string> = {
  pin: "They sign in with a 4-digit PIN on the POS, or their username on the dashboard",
  password: "They sign in to the dashboard with their email and password",
  otp: "They sign in with their email; a one-time code is emailed to them each time",
};

// Random credentials from the browser's crypto RNG. The API still rejects a
// PIN another staff member already uses — generate again if that happens.
const randomInt = (max: number) => {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] % max;
};
const randomPin = () => String(randomInt(10000)).padStart(4, "0");
// No look-alike characters (0/O, 1/l/I) so it's easy to read out or type
const PASSWORD_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
const randomPassword = (length = 10) =>
  Array.from({ length }, () => PASSWORD_CHARS[randomInt(PASSWORD_CHARS.length)]).join("");
const getDefaultLoginMode = (): LoginMode => {
  try {
    const tenant = JSON.parse(localStorage.getItem("tenant") || "null");
    return tenant?.pos_integration?.enabled === true ? "pin" : "password";
  } catch {
    return "pin";
  }
};

// The sign-in method an existing staff member was set up with
const getUserLoginMode = (user: any): LoginMode => {
  const preferred = user?.preferredAuthMethod;
  if (preferred === "pin" || preferred === "password" || preferred === "otp") return preferred;
  if (user?.passwordEnabled) return "password";
  if (user?.otpEnabled) return "otp";
  return getDefaultLoginMode();
};

// ── All staff fields — used by the desktop modal and the mobile sheet ──────────
const StaffFields: React.FC<{
  loginMode: LoginMode;
  onLoginModeChange: (mode: LoginMode) => void;
  isEdit: boolean;
  isMobile: boolean;
  isAdmin: boolean;
  isProfile: boolean;
  isEditingOwnProfile: boolean;
  showBranch: boolean;
  fileList: UploadFile[];
  previewImage: string | null;
  beforeUpload: (file: RcFile) => boolean;
  handleUploadChange: UploadProps["onChange"];
  shops: any[];
  userRoles: any[];
  handleShopChange: (id: string) => void;
  showCategories: boolean;
  limitCategories: boolean;
  onLimitCategoriesChange: (limit: boolean) => void;
  categoriesLoading: boolean;
  categoriesData: any[];
  selectedCategories: string[];
  onCategoryChange: (id: string, checked: boolean) => void;
  onSelectAllCategories: (all: boolean) => void;
  watchedName?: string;
}> = (p) => {
  const span = p.isMobile ? 24 : 12;
  const label = (text: string) => <Text style={{ fontSize: 12.5, color: C.darkText }}>{text}</Text>;
  const item = { style: { marginBottom: 14 } };

  // Generated credentials are shown in plain text so they can be shared
  const form = Form.useFormInstance();
  const [pinVisible, setPinVisible] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);

  const generatePin = () => {
    form.setFieldsValue({ pin: randomPin() });
    form.validateFields(["pin"]).catch(() => undefined);
    setPinVisible(true);
  };
  const generatePassword = () => {
    const pwd = randomPassword();
    form.setFieldsValue({ password: pwd, confirmPassword: pwd });
    form.validateFields(["password", "confirmPassword"]).catch(() => undefined);
    setPasswordVisible(true);
  };
  const generateButton = (onClick: () => void) => (
    <Button size="small" type="link" icon={<ThunderboltOutlined />} onClick={onClick} style={{ padding: 0, height: "auto", fontSize: 12 }}>
      Generate
    </Button>
  );
  // Label with a "Generate" link on the right
  const labelWithGenerate = (text: string, onClick: () => void) => (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%", gap: 8 }}>
      {label(text)}
      {generateButton(onClick)}
    </div>
  );

  return (
    <>
      <PhotoPicker
        fileList={p.fileList}
        previewImage={p.previewImage}
        beforeUpload={p.beforeUpload}
        handleUploadChange={p.handleUploadChange}
        name={p.watchedName}
      />

      <FieldGroup title="Personal details">
        <Row gutter={16}>
          <Col span={span}>
            <Form.Item name="fullname" label={label("Full name")} rules={[{ required: true, message: "Enter their full name" }]} {...item}>
              <Input placeholder="e.g. Mercy Atieno" />
            </Form.Item>
          </Col>
          <Col span={span}>
            <Form.Item name="idNumber" label={label("National ID")} {...item}>
              <InputNumber placeholder="Optional" style={{ width: "100%" }} controls={false} />
            </Form.Item>
          </Col>
          <Col span={span}>
            <PhoneInput label={label("Phone")} owner="phoneNumber" required={false} />
          </Col>
        </Row>
      </FieldGroup>

      <FieldGroup title="Login details" hint={LOGIN_MODE_HINT[p.loginMode]}>
        {/* How they sign in: chosen when the staff member is created */}
        {!p.isEdit && (
          <Form.Item label={label("Sign-in method")} {...item}>
            <Segmented
              block={p.isMobile}
              value={p.loginMode}
              onChange={(v) => p.onLoginModeChange(v as LoginMode)}
              options={LOGIN_MODE_OPTIONS}
            />
          </Form.Item>
        )}
        <Row gutter={16}>
          {p.loginMode === "pin" ? (
            <>
              <Col span={span}>
                <Form.Item name="username" label={label("Username")} rules={[{ required: true, message: "Choose a username" }]} {...item}>
                  <Input placeholder="e.g. mercy" autoComplete="off" />
                </Form.Item>
              </Col>
              <Col span={span}>
                <Form.Item
                  name="email"
                  label={label("Email")}
                  rules={[{ required: true, pattern: /^\S+@\S+\.\S+$/, message: "Enter a valid email" }]}
                  {...item}
                >
                  <Input placeholder="name@example.com" autoComplete="off" />
                </Form.Item>
              </Col>
              <Col span={span}>
                <Form.Item
                  name="pin"
                  label={labelWithGenerate("4-digit PIN", generatePin)}
                  tooltip="Used for quick sign-in on the POS"
                  rules={[{ required: true, pattern: /^[0-9]{4}$/, message: "The PIN must be 4 digits" }]}
                  {...item}
                >
                  <Input.Password
                    placeholder="••••" maxLength={4} inputMode="numeric" autoComplete="new-password"
                    visibilityToggle={{ visible: pinVisible, onVisibleChange: setPinVisible }}
                  />
                </Form.Item>
              </Col>
            </>
          ) : (
            <>
              <Col span={span}>
                <Form.Item
                  name="email"
                  label={label("Email")}
                  tooltip={p.loginMode === "otp" ? "Their sign-in codes are sent here" : undefined}
                  rules={[{ required: true, pattern: /^\S+@\S+\.\S+$/, message: "Enter a valid email" }]}
                  {...item}
                >
                  <Input placeholder="name@example.com" autoComplete="off" />
                </Form.Item>
              </Col>
              <Col span={span}>
                {/* Filled from the email — kept in sync by the parent */}
                <Form.Item name="username" label={label("Username")} tooltip="Same as their email" {...item}>
                  <Input placeholder="Filled from the email" disabled />
                </Form.Item>
              </Col>
              {p.loginMode === "password" && !p.isEdit && (
                <>
                  <Col span={span}>
                    <Form.Item
                      name="password"
                      label={labelWithGenerate("Password", generatePassword)}
                      rules={[{ required: true, min: 6, message: "At least 6 characters" }]}
                      {...item}
                    >
                      <Input.Password
                        placeholder="At least 6 characters" autoComplete="new-password"
                        visibilityToggle={{ visible: passwordVisible, onVisibleChange: setPasswordVisible }}
                      />
                    </Form.Item>
                  </Col>
                  <Col span={span}>
                    <Form.Item
                      name="confirmPassword"
                      label={label("Confirm password")}
                      dependencies={["password"]}
                      rules={[
                        { required: true, message: "Re-enter the password" },
                        ({ getFieldValue }) => ({
                          validator: (_, value) =>
                            !value || value === getFieldValue("password")
                              ? Promise.resolve()
                              : Promise.reject(new Error("The passwords don't match")),
                        }),
                      ]}
                      {...item}
                    >
                      <Input.Password
                        placeholder="Re-enter the password" autoComplete="new-password"
                        visibilityToggle={{ visible: passwordVisible, onVisibleChange: setPasswordVisible }}
                      />
                    </Form.Item>
                  </Col>
                </>
              )}
            </>
          )}
        </Row>
      </FieldGroup>

      {(p.isAdmin || p.showBranch) && (
        <FieldGroup title="Role and branch">
          <Row gutter={16}>
            {p.isAdmin && (
              <Col span={span}>
                <Form.Item name="roleId" label={label("Role")} rules={[{ required: true, message: "Choose a role" }]} {...item}>
                  <Select
                    placeholder="Choose a role"
                    disabled={p.isProfile || p.isEditingOwnProfile}
                    showSearch
                    optionFilterProp="label"
                    options={(p.userRoles || []).map((r: any) => ({ label: r.role_type, value: r._id }))}
                  />
                </Form.Item>
              </Col>
            )}
            {p.showBranch && (
              <Col span={span}>
                <Form.Item name="shop_id" label={label("Branch")} rules={[{ required: true, message: "Choose a branch" }]} {...item}>
                  <Select
                    placeholder="Choose a branch"
                    showSearch
                    optionFilterProp="label"
                    onChange={p.handleShopChange}
                    options={(p.shops || []).map((s: any) => ({ label: s.name, value: s._id }))}
                  />
                </Form.Item>
              </Col>
            )}
          </Row>
        </FieldGroup>
      )}

      {/* Off: they can sell every category in the branch. On: pick the categories */}
      {p.showCategories && (
        <FieldGroup title="What they can sell">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 12 }}>
            <div style={{ minWidth: 0 }}>
              <Text style={{ fontSize: 12.5, color: C.darkText, display: "block" }}>Limit what they can sell</Text>
              <Text style={{ fontSize: 12, color: C.subText }}>
                {p.limitCategories
                  ? "They can only sell the categories you pick below"
                  : "They can sell every category in this branch"}
              </Text>
            </div>
            <Switch checked={p.limitCategories} onChange={p.onLimitCategoriesChange} />
          </div>
          {!p.limitCategories ? null : p.categoriesLoading ? (
            <Skeleton active paragraph={{ rows: 2 }} title={false} />
          ) : p.categoriesData.length === 0 ? (
            <Empty description="No categories in this branch yet" image={Empty.PRESENTED_IMAGE_SIMPLE} style={{ margin: "8px 0 16px" }} />
          ) : (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <Text style={{ fontSize: 12, color: p.selectedCategories.length ? C.primary : C.subText, fontWeight: 600 }}>
                  {p.selectedCategories.length
                    ? `${p.selectedCategories.length} of ${p.categoriesData.length} selected`
                    : "Pick at least one category"}
                </Text>
                <Space size={4}>
                  <Button size="small" type="link" onClick={() => p.onSelectAllCategories(true)} style={{ padding: "0 4px" }}>
                    Select all
                  </Button>
                  {p.selectedCategories.length > 0 && (
                    <Button size="small" type="link" onClick={() => p.onSelectAllCategories(false)} style={{ padding: "0 4px" }}>
                      Clear
                    </Button>
                  )}
                </Space>
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: `repeat(auto-fill, minmax(${p.isMobile ? 130 : 150}px, 1fr))`,
                  gap: 8,
                  marginBottom: 14,
                }}
              >
                {p.categoriesData.map((cat: any) => (
                  <CategoryCard
                    key={cat._id}
                    category={cat}
                    checked={p.selectedCategories.includes(cat._id)}
                    onChange={p.onCategoryChange}
                  />
                ))}
              </div>
            </>
          )}
        </FieldGroup>
      )}
    </>
  );
};

// ── Main component ────────────────────────────────────────────────────────────
const AddEditProUserModal: React.FC<AddEditProUserModalProps> = ({
  onAddUser,
  actionRef,
  edit,
  data,
  isProfile,
  userId,
  onUserSaved,
  onModalClose,
  onSuccess,
}) => {
  const [form] = Form.useForm();
  const formRef = useRef<any>();
  const [open, setOpen] = useState(false);
  const isMobile = useIsMobile();
  const { user } = useAppSelector((state) => state.auth);
  const isAdmin = user?.role === "admin";
  const isEditingOwnProfile = edit && data?._id === userId;
  // New staff: chosen in the form. Existing staff: the method they were set up with
  const [loginMode, setLoginMode] = useState<LoginMode>(() =>
    edit ? getUserLoginMode(data) : getDefaultLoginMode()
  );
  const queryClient = useQueryClient();
  const location = useLocation();

  // Check if we're on shop-level staff-management route
  const isShopLevelStaffManagement = location.pathname === "/staff-management";
  const currentShopId = localStorage.getItem("shopId");

  // Image upload state
  const [fileList, setFileList] = useState<UploadFile[]>([]);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);

  // Categories state — limitCategories off means they can sell everything
  const [limitCategories, setLimitCategories] = useState(false);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [selectedShopId, setSelectedShopId] = useState<string | null>(null);
  const [categoriesData, setCategoriesData] = useState<any[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(false);

  // ── Queries ─────────────────────────────────────────────────────────────────
  const { data: userRoles } = useQuery({
    queryKey: ["userRoles"],
    queryFn: fetchUserRoles,
    retry: 3,
    networkMode: "always",
  });

  const { data: shops } = useQuery({
    queryKey: ["shops"],
    queryFn: fetchAllShops,
    retry: 3,
    networkMode: "always",
  });

  // ── Populate on open ─────────────────────────────────────────────────────────
  useEffect(() => {
    if (!open) return;

    // Always reset shop/categories state when opening
    setSelectedShopId(null);
    setCategoriesData([]);
    setSelectedCategories([]);
    setLimitCategories(false);
    setLoginMode(edit ? getUserLoginMode(data) : getDefaultLoginMode());

    // For create mode on shop-level route, auto-set shop_id
    if (!edit && isShopLevelStaffManagement && currentShopId) {
      form.setFieldsValue({ shop_id: currentShopId });
      setSelectedShopId(currentShopId);
    }

    if (!data) return;

    // Guard: typeof null === "object" in JS, so check for null explicitly
    const rawShopId = data?.shop_id;
    const shopId: string | null =
      rawShopId == null
        ? null
        : typeof rawShopId === "object"
          ? (rawShopId._id || null)
          : (rawShopId as string) || null;
    setSelectedShopId(shopId);

    form.setFieldsValue({
      ...data,
      phoneNumber: reversePhoneNumber(data?.phone),
      roleId: data?.role?._id,
      shop_id: shopId || undefined,
    });

    if (data?.categories?.length) {
      setLimitCategories(true);
      setSelectedCategories(
        data.categories.map((c: any) => (typeof c === "string" ? c : c._id))
      );
    }

    if (data?.thumbnail) {
      setPreviewImage(data.thumbnail);
      setFileList([{ uid: "-1", name: "profile.png", status: "done", url: data.thumbnail }]);
    }
  }, [open, data, form, edit, isShopLevelStaffManagement, currentShopId]);

  // ── Fetch categories when shop changes ────────────────────────────────────
  useEffect(() => {
    const shopIdToUse = isShopLevelStaffManagement ? currentShopId : selectedShopId;
    if (!shopIdToUse) {
      setCategoriesData([]);
      return;
    }
    const load = async () => {
      setCategoriesLoading(true);
      try {
        const result = await fetchAllCategories({
          name: "",
          state: "all",
          shop_id: String(shopIdToUse).trim(),
        });
        const all = Array.isArray(result) ? result : [];
        // Client-side filter: only show categories belonging to this shop
        const forShop = all.filter((cat: any) =>
          !cat.shop_id || String(cat.shop_id).trim() === String(shopIdToUse).trim()
        );
        setCategoriesData(forShop);
      } catch {
        message.error("Failed to load categories");
        setCategoriesData([]);
      } finally {
        setCategoriesLoading(false);
      }
    };
    load();
  }, [selectedShopId, isShopLevelStaffManagement, currentShopId]);

  // ── Helpers ────────────────────────────────────────────────────────────────
  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) {
      form.resetFields();
      setFileList([]);
      setPreviewImage(null);
      setUploadedFile(null);
      setSelectedCategories([]);
      setLimitCategories(false);
      setSelectedShopId(null);
      setCategoriesData([]);
      onModalClose?.();
    }
  };

  const { handleConfirmAddUser } = useAddEditUserModal({ onAddUser });

  const beforeUpload = (file: RcFile) => {
    if (!file.type.startsWith("image/")) { message.error("Images only"); return false; }
    if (file.size / 1024 / 1024 > 5) { message.error("Max 5 MB"); return false; }
    setUploadedFile(file);
    return false;
  };

  const handleUploadChange: UploadProps["onChange"] = ({ fileList: next }) => {
    const first = next[0];
    if (first?.originFileObj) {
      setUploadedFile(first.originFileObj);
      setPreviewImage(URL.createObjectURL(first.originFileObj));
    } else if (first?.url) {
      setPreviewImage(first.url);
    } else {
      setPreviewImage(null);
      setUploadedFile(null);
    }
    setFileList(next);
  };

  const handleShopChange = (value: any) => {
    const shopId = typeof value === "object" ? value.value : value;
    setSelectedShopId(shopId);
    setSelectedCategories([]);
    setCategoriesData([]);
  };

  const handleCategoryChange = (id: string, checked: boolean) => {
    setSelectedCategories((prev) =>
      checked ? [...prev, id] : prev.filter((x) => x !== id)
    );
  };

  const buildPayload = (values: any) => {
    const phoneNumber = getPhoneNumber(values?.phoneNumber);
    const { confirmPassword, ...rest } = values || {};
    const payload: any = { ...rest, phone: phoneNumber };
    if (loginMode === "pin") {
      if (!edit) payload.preferredAuthMethod = "pin";
    } else {
      // Email sign-in (password or OTP): username mirrors the email, and the
      // API assigns a hidden PIN since these staff don't use the POS PIN pad
      payload.username = values.email;
      delete payload.pin;
      if (!edit) {
        // Only send flags that are on: as form data "false" reads as true
        if (loginMode === "password") payload.passwordEnabled = true;
        if (loginMode === "otp") payload.otpEnabled = true;
        payload.preferredAuthMethod = loginMode;
      }
    }
    if (uploadedFile) payload.imageFile = uploadedFile;
    if (limitCategories && selectedCategories.length > 0) {
      payload.categories = selectedCategories;
    } else if (edit && !limitCategories && data?.categories?.length) {
      // Limit switched off: clear their category list so they can sell everything
      payload.categories = [];
    }
    // Add company code to prevent logout
    const companyCode = localStorage.getItem("companyCode");
    if (companyCode) {
      payload.companyCode = companyCode;
      payload.tenant_code = companyCode;
    }
    // For shop-level route, ensure shop_id is included from localStorage
    if (isShopLevelStaffManagement && currentShopId) {
      payload.shop_id = currentShopId;
    }
    return payload;
  };

  // Map a backend field error onto the matching form control
  const setFieldError = (field?: string, msg?: string) => {
    if (!field) return;
    try {
      form.setFields([{ name: field, errors: [msg || "Invalid value"] }]);
    } catch {
      // form instance may not be mounted (e.g. modal closed)
    }
  };

  const submitPayload = async (payload: any) => {
    try {
      if (edit) {
        await updateUsers({ value: payload, _id: data._id });
        if (isProfile) await queryClient.invalidateQueries(["user", userId]);
      } else {
        const result = await handleConfirmAddUser(payload);
        if (!result?.success) {
          setFieldError(result?.field, result?.message);
          message.error(result?.message || "Failed to add a new user");
          return false;
        }
      }
    } catch (error: any) {
      const msg =
        error?.response?.data?.message || error?.message || "Failed to save user";
      setFieldError(error?.response?.data?.field || error?.field, msg);
      message.error(msg);
      return false;
    }

    message.success(edit ? "User updated successfully" : "User added successfully");

    // Post-update operations (non-critical)
    try {
      actionRef.current?.reload();
      onUserSaved?.();
      onSuccess?.();
    } catch (error) {
      console.error("Post-update operations failed:", error);
    }

    return true;
  };

  // Limit switched on with nothing picked would quietly allow everything
  const categoriesValid = () => {
    if (limitCategories && effectiveShopId && selectedCategories.length === 0) {
      message.error("Pick at least one category they can sell, or switch off the limit");
      return false;
    }
    return true;
  };

  // ── Desktop onFinish (used by ModalForm) ───────────────────────────────────
  const onFinish = async (values: any) => {
    if (!categoriesValid()) return false;
    const confirmed = await ShowConfirm({
      title: `${edit ? "Update" : "Add"} ${isProfile ? "profile" : "user"}?`,
      position: true,
    });
    if (!confirmed) return false;
    return submitPayload(buildPayload(values));
  };

  // ── Mobile submit ──────────────────────────────────────────────────────────
  const handleMobileSubmit = async () => {
    try {
      const values = await form.validateFields();
      if (!categoriesValid()) return;
      const confirmed = await ShowConfirm({
        title: `${edit ? "Update" : "Add"} ${isProfile ? "profile" : "user"}?`,
        position: true,
      });
      if (!confirmed) return;
      const ok = await submitPayload(buildPayload(values));
      if (ok) handleOpenChange(false);
    } catch {
      // validation errors shown inline
    }
  };

  // ── Computed shop ID used for categories ──────────────────────────────────
  // Only truthy when modal is open AND a shop has actually been selected.
  // The `open` guard prevents stale selectedShopId from a previous session.
  const effectiveShopId = open
    ? (isShopLevelStaffManagement ? currentShopId : selectedShopId) || null
    : null;

  const handleSelectAllCategories = (all: boolean) =>
    setSelectedCategories(all ? categoriesData.map((c: any) => c._id) : []);

  const showBranch =
    user?.role !== "cashier" && (!isAdmin || !isEditingOwnProfile) && !isShopLevelStaffManagement;

  const watchedName = Form.useWatch("fullname", form);

  // Password and OTP sign-in: the username is always the email
  const watchedEmail = Form.useWatch("email", form);
  useEffect(() => {
    if (loginMode !== "pin" && open) form.setFieldsValue({ username: watchedEmail || "" });
  }, [loginMode, open, watchedEmail, form]);

  const handleLoginModeChange = (mode: LoginMode) => {
    setLoginMode(mode);
    // Switching to PIN: clear the email-copied username so they choose one
    if (mode === "pin" && form.getFieldValue("username") === form.getFieldValue("email")) {
      form.setFieldsValue({ username: undefined });
    }
  };

  const fields = (
    <StaffFields
      loginMode={loginMode}
      onLoginModeChange={handleLoginModeChange}
      isEdit={!!edit}
      isMobile={isMobile}
      isAdmin={isAdmin}
      isProfile={!!isProfile}
      isEditingOwnProfile={!!isEditingOwnProfile}
      showBranch={showBranch}
      fileList={fileList}
      previewImage={previewImage}
      beforeUpload={beforeUpload}
      handleUploadChange={handleUploadChange}
      shops={shops || []}
      userRoles={userRoles || []}
      handleShopChange={handleShopChange}
      showCategories={!!effectiveShopId}
      limitCategories={limitCategories}
      onLimitCategoriesChange={setLimitCategories}
      categoriesLoading={categoriesLoading}
      categoriesData={categoriesData}
      selectedCategories={selectedCategories}
      onCategoryChange={handleCategoryChange}
      onSelectAllCategories={handleSelectAllCategories}
      watchedName={watchedName}
    />
  );

  // ── Modal title ────────────────────────────────────────────────────────────
  const modalTitle = (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <div
        style={{
          width: 34,
          height: 34,
          borderRadius: 9,
          background: C.primaryLight,
          color: C.primary,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 15,
          flexShrink: 0,
        }}
      >
        {edit ? <EditOutlined /> : <UsergroupAddOutlined />}
      </div>
      <div style={{ minWidth: 0 }}>
        <Text strong style={{ fontSize: 15, color: C.darkText, display: "block", lineHeight: 1.25 }}>
          {edit ? (isProfile ? "Edit your profile" : `Edit ${data?.fullname || "staff member"}`) : "Add a staff member"}
        </Text>
        <Text style={{ fontSize: 12, color: C.subText, fontWeight: 400 }}>
          {edit
            ? "Update their details, login and access"
            : "Their details, how they sign in, and what they can sell"}
        </Text>
      </div>
    </div>
  );

  // ── Trigger button ─────────────────────────────────────────────────────────
  const triggerButton = edit ? (
    <Button
      size="small"
      icon={<EditOutlined style={{ color: C.primary }} />}
      style={{ borderRadius: 7 }}
      onClick={() => setOpen(true)}
    >
      Edit
    </Button>
  ) : (
    <Button type="primary" icon={<PlusOutlined />} style={{ borderRadius: 7, fontWeight: 500 }} onClick={() => setOpen(true)}>
      {isMobile ? "Add" : "New Staff"}
    </Button>
  );

  const submitText = edit ? "Save changes" : "Add staff member";

  // ── Render ─────────────────────────────────────────────────────────────────

  // Mobile → bottom sheet with the same fields in one column
  if (isMobile) {
    return (
      <>
        {triggerButton}
        <Drawer
          open={open}
          onClose={() => handleOpenChange(false)}
          placement="bottom"
          height="92vh"
          destroyOnClose
          title={modalTitle}
          styles={{
            header: { padding: "12px 14px" },
            body: { padding: "14px 16px 24px", overflowY: "auto", overflowX: "hidden" },
            footer: { padding: "12px 14px", borderTop: `1px solid ${C.border}`, background: "#fff" },
          }}
          footer={
            <div style={{ display: "flex", gap: 10 }}>
              <Button block onClick={() => handleOpenChange(false)} style={{ borderRadius: 8, height: 44 }}>
                Cancel
              </Button>
              <Button block type="primary" onClick={handleMobileSubmit} style={{ borderRadius: 8, height: 44, fontWeight: 600 }}>
                {submitText}
              </Button>
            </div>
          }
        >
          <Form form={form} layout="vertical" requiredMark={false}>
            {fields}
          </Form>
        </Drawer>
      </>
    );
  }

  // Desktop → ModalForm, two columns
  return (
    <ModalForm
      form={form}
      open={open}
      onOpenChange={handleOpenChange}
      formRef={formRef}
      title={modalTitle}
      requiredMark={false}
      initialValues={
        edit
          ? {
              ...data,
              phoneNumber: reversePhoneNumber(data?.phone),
              roleId: data?.role?._id,
              shop_id: typeof data?.shop_id === "object" ? data?.shop_id?._id : data?.shop_id,
            }
          : {}
      }
      trigger={triggerButton}
      autoFocusFirstInput
      modalProps={{
        destroyOnClose: true,
        centered: true,
        width: "min(760px, 96vw)",
        styles: {
          header: { paddingBottom: 12, borderBottom: `1px solid ${C.border}`, marginBottom: 0 },
          body: { maxHeight: "72vh", overflowY: "auto", overflowX: "hidden", padding: "18px 8px 4px" },
          footer: { borderTop: `1px solid ${C.border}`, paddingTop: 12, marginTop: 4 },
        },
      }}
      onFinish={onFinish}
      submitter={{
        searchConfig: { resetText: "Cancel", submitText },
        submitButtonProps: { style: { borderRadius: 7, fontWeight: 500 } },
        resetButtonProps: { style: { borderRadius: 7 } },
      }}
    >
      {fields}
    </ModalForm>
  );
};

export default AddEditProUserModal;
