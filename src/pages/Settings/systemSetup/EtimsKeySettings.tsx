import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Card, Descriptions, Form, Input, Popconfirm, Skeleton, Space, Typography, message } from "antd";
import { SafetyCertificateOutlined, KeyOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import {
  digiTaxKeyErrorMessage,
  fetchDigiTaxKeyStatus,
  removeDigiTaxKey,
  saveDigiTaxKey,
} from "@services/etimsKey";

const { Title, Paragraph, Text } = Typography;

const QUERY_KEY = ["etims-digitax-key"];

/**
 * The business's own DigiTax API key. eTIMS invoices and POS bills are signed
 * with it, so they go on this business's KRA PIN. The server checks the key's
 * DigiTax business has the Business KRA PIN from System Profile before saving.
 */
function EtimsKeySettings({ isAdmin }: { isAdmin: boolean }) {
  const [form] = Form.useForm<{ api_key: string }>();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);

  const { data, isLoading, isError } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: fetchDigiTaxKeyStatus,
  });

  const save = useMutation({
    mutationFn: (apiKey: string) => saveDigiTaxKey(apiKey),
    onSuccess: (status) => {
      queryClient.setQueryData(QUERY_KEY, status);
      message.success(status.message || "DigiTax key saved");
      form.resetFields();
      setEditing(false);
    },
    onError: (error: any) => {
      form.setFields([
        { name: "api_key", errors: [digiTaxKeyErrorMessage(error, "Couldn't save the DigiTax key")] },
      ]);
    },
  });

  const remove = useMutation({
    mutationFn: removeDigiTaxKey,
    onSuccess: (status) => {
      queryClient.setQueryData(QUERY_KEY, status);
      message.success(status.message || "DigiTax key removed");
    },
    onError: (error: any) => message.error(digiTaxKeyErrorMessage(error, "Couldn't remove the DigiTax key")),
  });

  if (isLoading) return <Skeleton active />;

  const configured = !!data?.configured;
  const showForm = isAdmin && (!configured || editing);

  return (
    <Card
      title={
        <Title level={4}>
          <SafetyCertificateOutlined /> KRA eTIMS
        </Title>
      }
      style={{ maxWidth: "1500px", margin: "0 auto", borderRadius: "8px" }}
      bodyStyle={{ padding: "24px" }}
    >
      <Paragraph type="secondary" style={{ maxWidth: 720 }}>
        Invoices and POS bills are signed on KRA eTIMS through DigiTax, under this business's own KRA PIN.
        Create a business for this KRA PIN in DigiTax, then paste the API key from its <Text strong>Integrations</Text> menu.
        The key must belong to the Business KRA PIN set in System Profile.
      </Paragraph>

      {isError && (
        <Alert type="error" showIcon style={{ marginBottom: 16 }} message="Couldn't load the DigiTax key status." />
      )}

      {!isError && !configured && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message="No DigiTax key yet"
          description="Invoices and POS bills can't be sent to KRA eTIMS until this business's own DigiTax key is saved."
        />
      )}

      {configured && (
        <Descriptions column={{ xs: 1, md: 2 }} bordered size="small" style={{ marginBottom: 16 }}>
          <Descriptions.Item label="Key">{data?.key_hint}</Descriptions.Item>
          <Descriptions.Item label="KRA PIN">{data?.tax_pin}</Descriptions.Item>
          <Descriptions.Item label="DigiTax branch">
            {data?.branch_office_name || "—"}
            {data?.branch_office_id ? ` (${data.branch_office_id})` : ""}
          </Descriptions.Item>
          <Descriptions.Item label="Checked with DigiTax">
            {data?.verified_at ? dayjs(data.verified_at).format("D MMM YYYY, HH:mm") : "—"}
          </Descriptions.Item>
        </Descriptions>
      )}

      {!isAdmin && (
        <Text type="secondary">Only an admin can add or change the DigiTax key.</Text>
      )}

      {showForm && (
        <Form
          form={form}
          layout="vertical"
          style={{ maxWidth: 520 }}
          onFinish={({ api_key }) => save.mutate(api_key.trim())}
        >
          <Form.Item
            name="api_key"
            label={configured ? "New DigiTax API key" : "DigiTax API key"}
            rules={[{ required: true, whitespace: true, message: "Paste the DigiTax API key" }]}
          >
            <Input.Password
              size="large"
              prefix={<KeyOutlined />}
              placeholder="api_key_…"
              autoComplete="off"
              disabled={save.isLoading}
            />
          </Form.Item>
          <Space>
            <Button type="primary" htmlType="submit" loading={save.isLoading}>
              Check & save
            </Button>
            {configured && (
              <Button onClick={() => { form.resetFields(); setEditing(false); }} disabled={save.isLoading}>
                Cancel
              </Button>
            )}
          </Space>
        </Form>
      )}

      {isAdmin && configured && !editing && (
        <Space>
          <Button onClick={() => setEditing(true)}>Replace key</Button>
          <Popconfirm
            title="Remove the DigiTax key?"
            description="Invoices and POS bills can't be sent to KRA eTIMS until a key is saved again."
            okText="Remove"
            okButtonProps={{ danger: true }}
            onConfirm={() => remove.mutate()}
          >
            <Button danger loading={remove.isLoading}>
              Remove key
            </Button>
          </Popconfirm>
        </Space>
      )}
    </Card>
  );
}

export default EtimsKeySettings;
