import React, { useEffect, useRef, useState } from "react";
import { Alert, Button, Popconfirm, Space, Tag, Tooltip, Typography } from "antd";
import {
  CheckCircleFilled,
  ReloadOutlined,
  SafetyCertificateOutlined,
  SyncOutlined,
} from "@ant-design/icons";
import {
  refreshCartEtims,
  signCartEtims,
  type CartEtimsFields,
} from "@services/cart";
import { fmtN } from "./printHelpers";

const { Text } = Typography;

const pick = (r: CartEtimsFields): CartEtimsFields => ({
  etr_enabled: !!r.etr_enabled,
  digitax: r.digitax ?? null,
  etims_signed_total: r.etims_signed_total ?? null,
  etims_signed_fingerprint: r.etims_signed_fingerprint ?? null,
  etims_last_error: r.etims_last_error ?? null,
  etims_last_error_at: r.etims_last_error_at ?? null,
});

const regenerateFailed = (reason?: string | null) =>
  `Couldn't regenerate the ETR: ${reason || "DigiTax did not return a reason."} The ETR generated earlier still stands.`;

export interface UseEtimsSigningArgs {
  cartId: string;
  fields: CartEtimsFields;
  /** True when the bill's lines or discount changed after it was signed */
  billChanged: boolean;
  onChange: (fields: CartEtimsFields) => void;
}

/**
 * "Generate ETR" on KRA eTIMS for tenants with eTIMS activated. Sends the bill to
 * DigiTax and keeps the Control Unit response; when DigiTax fails the error is
 * kept so the cashier can retry. The signed details print on the bill and are
 * copied onto the invoice when the order is paid.
 *
 * The print modal shows the action button (next to Download PDF) and the
 * status (above the bill preview) from the same state.
 */
export const useEtimsSigning = ({ cartId, fields, billChanged, onChange }: UseEtimsSigningArgs) => {
  const [busy, setBusy] = useState<"sign" | "refresh" | null>(null);
  // Errors that left nothing stored on the cart (e.g. network, eTIMS off)
  const [requestError, setRequestError] = useState<string | null>(null);
  // The API refused to reuse the ETR because its bill no longer matches
  // (409 ETR_OUTDATED), even if the bill in this modal still did
  const [staleOnServer, setStaleOnServer] = useState(false);
  useEffect(() => setStaleOnServer(false), [cartId]);

  const dt = fields.digitax || {};
  const failed = dt.submission_status === "Failed" || dt.submission_status === "FAILED";
  const signed = !!fields.etr_enabled && !!dt.sale_id && !failed;
  const verified = dt.submission_status === "Verified";
  // KRA hasn't confirmed the sale yet: no KRA verification link / not verified
  const awaitingQr = signed && !dt.etims_url && !dt.offline_url;
  const awaitingKra = signed && (dt.submission_status !== "Verified" || !dt.etims_url);

  const run = async (kind: "sign" | "refresh", force = false) => {
    setBusy(kind);
    setRequestError(null);
    try {
      const r = kind === "sign" ? await signCartEtims(cartId, force) : await refreshCartEtims(cartId);
      if (kind === "sign" && force && r.signed !== false) setStaleOnServer(false);
      onChange(pick(r));
      // A failed regenerate keeps the earlier ETR, so the reply looks signed:
      // say that the new one wasn't generated.
      if (kind === "sign" && "signed" in r && r.signed === false && r.etr_enabled) {
        setRequestError(regenerateFailed(r.etims_last_error || r.message));
      }
    } catch (e: any) {
      if (kind === "sign" && e?.code === "ETR_OUTDATED") {
        // The status says the bill changed; the button offers "Regenerate ETR"
        setStaleOnServer(true);
        return;
      }
      setRequestError(e?.message || (kind === "sign" ? "Failed to generate the ETR" : "Failed to refresh eTIMS details"));
    } finally {
      setBusy(null);
    }
  };

  // Keep checking with DigiTax while KRA processes the sale (every 5s, up to
  // ~2 minutes while the modal is open) so the bill prints KRA's verified
  // details and QR. "ETR Generated" still checks on demand after that.
  const autoChecks = useRef(0);
  const [checkTick, setCheckTick] = useState(0);
  // The modal rebuilds onChange every render — read the latest one from a ref
  // so re-renders don't restart the timer.
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  useEffect(() => { autoChecks.current = 0; }, [cartId]);
  useEffect(() => {
    if (!cartId || !awaitingKra || busy || autoChecks.current >= 24) return;
    const t = setTimeout(async () => {
      autoChecks.current += 1;
      try {
        onChangeRef.current(pick(await refreshCartEtims(cartId)));
      } catch {
        /* silent — the cashier can check again with "ETR Generated" */
      }
      setCheckTick((n) => n + 1);
    }, 5000);
    return () => clearTimeout(t);
  }, [cartId, awaitingKra, busy, checkTick]);

  return {
    fields,
    dt,
    busy,
    requestError,
    failed,
    signed,
    verified,
    awaitingQr,
    awaitingKra,
    billChanged: signed && (billChanged || staleOnServer),
    // A regenerate that failed earlier (e.g. before the modal was reopened)
    regenerateError: signed && (billChanged || staleOnServer) && fields.etims_last_error ? regenerateFailed(fields.etims_last_error) : null,
    errorText: requestError || (failed ? dt.error_message || "DigiTax did not return a reason." : null),
    sign: (force = false) => run("sign", force),
    refresh: () => run("refresh"),
  };
};

export type EtimsSigning = ReturnType<typeof useEtimsSigning>;

const btnStyle = (color: string): React.CSSProperties => ({ borderColor: color, color, borderRadius: 7 });

/** The modal-footer action: Sign bill → Retry signing / Sign again / Signed (refresh). */
export const EtimsSignButton: React.FC<{ s: EtimsSigning; disabled?: boolean }> = ({ s, disabled }) => {
  if (s.billChanged) {
    return (
      <Popconfirm
        title="Regenerate the ETR?"
        description="The bill changed after its ETR was generated. This sends the updated bill to KRA as a new sale."
        okText="Regenerate ETR"
        onConfirm={() => s.sign(true)}
      >
        <Button icon={<SafetyCertificateOutlined />} loading={s.busy === "sign"} disabled={disabled || !!s.busy} style={btnStyle("#d48806")}>
          Regenerate ETR
        </Button>
      </Popconfirm>
    );
  }
  if (s.signed) {
    const canRefresh = s.awaitingKra;
    return (
      <Tooltip title={canRefresh ? "ETR generated on KRA eTIMS — click to fetch the latest KRA details" : "ETR generated and verified by KRA"}>
        <Button
          icon={s.busy === "refresh" ? <SyncOutlined spin /> : <CheckCircleFilled />}
          disabled={disabled || !canRefresh || !!s.busy}
          onClick={canRefresh ? s.refresh : undefined}
          style={btnStyle("#389e0d")}
        >
          ETR Generated
        </Button>
      </Tooltip>
    );
  }
  if (s.errorText) {
    return (
      <Button icon={<ReloadOutlined />} danger loading={s.busy === "sign"} disabled={disabled} onClick={() => s.sign(false)} style={{ borderRadius: 7 }}>
        Retry ETR
      </Button>
    );
  }
  return (
    <Button icon={<SafetyCertificateOutlined />} loading={s.busy === "sign"} disabled={disabled} onClick={() => s.sign(false)} style={btnStyle("#389e0d")}>
      Generate ETR
    </Button>
  );
};

/** Status above the bill preview — shown once signed, or when signing failed. */
export const EtimsSignStatus: React.FC<{ s: EtimsSigning }> = ({ s }) => {
  const { dt, fields } = s;
  if (s.signed) {
    return (
      <Alert
        type={s.billChanged ? "warning" : "success"}
        showIcon
        icon={<SafetyCertificateOutlined />}
        style={{ marginBottom: 16, borderRadius: 8 }}
        message={
          <Space size={8} wrap>
            <span style={{ fontWeight: 600 }}>ETR generated on KRA eTIMS</span>
            <Tag color={s.verified ? "green" : "gold"} style={{ margin: 0 }}>
              {s.verified ? "Verified by KRA" : "Awaiting KRA verification"}
            </Tag>
          </Space>
        }
        description={
          <div style={{ fontSize: 13 }}>
            <div>
              {dt.serial_number && <>CU serial: <Text strong>{dt.serial_number}</Text>&nbsp;&nbsp;</>}
              {dt.receipt_number ? <>Receipt no: <Text strong>{dt.receipt_number}</Text>&nbsp;&nbsp;</> : null}
              {fields.etims_signed_total != null && <>ETR amount: <Text strong>KES {fmtN(fields.etims_signed_total)}</Text></>}
            </div>
            {s.awaitingKra && (
              <div style={{ marginTop: 4 }}>
                KRA is still processing this sale — checking automatically. Print once it shows "Verified by KRA" so the QR opens KRA's record.
              </div>
            )}
            {s.billChanged && (
              <div style={{ marginTop: 4 }}>
                The bill changed after its ETR was generated, so the KRA receipt no longer matches it. Use "Regenerate ETR" before printing.
              </div>
            )}
            {(s.requestError || s.regenerateError) && (
              <div style={{ marginTop: 4, color: "#cf1322" }}>{s.requestError || s.regenerateError}</div>
            )}
          </div>
        }
      />
    );
  }
  if (s.errorText) {
    return (
      <Alert
        type="error"
        showIcon
        style={{ marginBottom: 16, borderRadius: 8 }}
        message="Couldn't generate the ETR"
        description={<span style={{ fontSize: 13 }}>{s.errorText} Use "Retry ETR" below to try again.</span>}
      />
    );
  }
  return null;
};
