import React, { useEffect, useState } from "react";
import { Alert, Button, InputNumber, Segmented, Slider, Space, Spin, Typography, message } from "antd";
import { AimOutlined, EnvironmentOutlined } from "@ant-design/icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchShop, updateShop } from "@services/shops";
import { SectionLabel, ToggleRow } from "./PrivacySettings";

const { Text } = Typography;

const DEFAULT_RADIUS = 500;
const PRESETS = [200, 500, 1000, 2000];
const readable = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(m % 1000 ? 1 : 0)} km` : `${m} m`);

/**
 * System Setup → Clock-in Geofence: HR clock in/out (web HR dashboard and
 * Base One App) only within a radius of this branch's map location.
 * Saved on the branch as clock_in_geofence { enabled, radius_m }.
 */
const ClockInGeofenceSettings: React.FC = () => {
    const queryClient = useQueryClient();
    const shopId = localStorage.getItem("shopId");
    const { data: shop, isLoading } = useQuery({
        queryKey: ["shop", shopId],
        queryFn: () => fetchShop(shopId as string),
        enabled: !!shopId,
    });

    const saved = shop?.clock_in_geofence || {};
    const enabled = saved.enabled !== false;
    const savedRadius = Number(saved.radius_m) > 0 ? Number(saved.radius_m) : DEFAULT_RADIUS;
    const [radius, setRadius] = useState<number>(DEFAULT_RADIUS);
    const [saving, setSaving] = useState<"toggle" | "radius" | null>(null);

    useEffect(() => {
        setRadius(savedRadius);
    }, [savedRadius]);

    const lat = Number(shop?.location?.lat);
    const lng = Number(shop?.location?.lng);
    const hasLocation = Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0) && shop?.location?.lat != null;
    const mapsUrl = shop?.location?.maps_url || (hasLocation ? `https://www.google.com/maps?q=${lat},${lng}` : null);

    const save = async (patch: { enabled?: boolean; radius_m?: number }, which: "toggle" | "radius") => {
        if (!shopId) { message.error("Shop not found"); return; }
        setSaving(which);
        try {
            await updateShop({ _id: shopId, clock_in_geofence: patch });
            await queryClient.invalidateQueries({ queryKey: ["shop", shopId] });
            message.success(
                which === "toggle"
                    ? patch.enabled ? "Clock-in geofence turned on" : "Clock-in geofence turned off"
                    : `Staff can now clock in within ${readable(patch.radius_m as number)} of the branch`,
            );
        } catch (err) {
            console.error("Failed to update clock_in_geofence:", err);
        } finally {
            setSaving(null);
        }
    };

    if (isLoading) {
        return <div style={{ display: "flex", justifyContent: "center", padding: 40 }}><Spin size="large" /></div>;
    }

    return (
        <Space direction="vertical" size={12} style={{ width: "100%" }}>
            <SectionLabel text="Clock-in Geofence" />
            <ToggleRow
                icon={<AimOutlined />}
                color="#0f766e"
                bg="#ccfbf1"
                title={enabled ? "Clock In Only at the Branch" : "Clock In From Anywhere"}
                description={`When on, staff can only clock in and out (HR dashboard and Base One App) within ${readable(savedRadius)} of this branch. Their phone or browser shares its location, and anyone too far away is told to go to the branch.`}
                checked={enabled}
                onChange={(on) => save({ enabled: on }, "toggle")}
                loading={saving === "toggle"}
            />

            {enabled && (
                <div style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: 16, background: "#fff" }}>
                    <Text strong style={{ display: "block", marginBottom: 2 }}>Allowed distance from the branch</Text>
                    <Text type="secondary" style={{ display: "block", fontSize: 12, marginBottom: 12 }}>
                        Indoors, phone GPS can be off by 20–100 m, so very small distances may block staff who are at the branch.
                    </Text>
                    <Segmented
                        value={PRESETS.includes(radius) ? radius : "custom"}
                        onChange={(v) => v !== "custom" && setRadius(Number(v))}
                        options={[...PRESETS.map((p) => ({ label: readable(p), value: p })), { label: "Custom", value: "custom" }]}
                        style={{ marginBottom: 12 }}
                    />
                    <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
                        <Slider
                            min={50}
                            max={5000}
                            step={50}
                            value={Math.min(radius, 5000)}
                            onChange={(v) => setRadius(v)}
                            style={{ flex: "1 1 240px", minWidth: 200 }}
                            tooltip={{ formatter: (v) => readable(Number(v)) }}
                        />
                        <InputNumber<number>
                            min={50}
                            max={20000}
                            step={50}
                            value={radius}
                            onChange={(v) => v != null && setRadius(v)}
                            addonAfter="m"
                            style={{ width: 150 }}
                        />
                        <Button
                            type="primary"
                            disabled={radius === savedRadius || radius < 50 || radius > 20000}
                            loading={saving === "radius"}
                            onClick={() => save({ radius_m: radius }, "radius")}
                        >
                            Save
                        </Button>
                    </div>
                </div>
            )}

            {enabled && (hasLocation ? (
                <Alert
                    type="success"
                    showIcon
                    icon={<EnvironmentOutlined />}
                    message="Branch location is set"
                    description={
                        <span>
                            Distances are measured from {shop?.location?.formatted_address || shop?.location?.address || "the branch's map pin"}.{" "}
                            {mapsUrl && <a href={mapsUrl} target="_blank" rel="noreferrer">Check it on the map</a>}
                        </span>
                    }
                />
            ) : (
                <Alert
                    type="warning"
                    showIcon
                    message="This branch has no map location yet"
                    description={
                        <span>
                            Until it has one, the geofence can't be checked and staff can clock in from anywhere. Set the branch address
                            (pick it from the Google suggestions so it gets a map pin) in{" "}
                            <a href="/admin/shop-management">Shop management</a>.
                        </span>
                    }
                />
            ))}
        </Space>
    );
};

export default ClockInGeofenceSettings;
