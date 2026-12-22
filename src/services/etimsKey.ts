import { BASE_URL } from "@utils/config";
import axiosInstance from "./request";

/** What the API shows about the business's DigiTax key. The key itself never leaves the server. */
export interface DigiTaxKeyStatus {
  configured: boolean;
  key_hint?: string | null;
  tax_pin?: string | null;
  business_id?: string | null;
  branch_id?: string | null;
  branch_office_id?: string | null;
  branch_office_name?: string | null;
  verified_at?: string | null;
  updated_at?: string | null;
  message?: string;
}

const url = `${BASE_URL}/etims/digitax-key`;

/** The API's reason for a failed request, for showing to the user */
export const digiTaxKeyErrorMessage = (error: any, fallback: string): string =>
  error?.response?.data?.message || fallback;

export const fetchDigiTaxKeyStatus = async (): Promise<DigiTaxKeyStatus> => {
  const { data } = await axiosInstance.get(url);
  return data;
};

/** Checks the key with DigiTax (its KRA PIN must be the business's) and saves it. Throws on rejection. */
export const saveDigiTaxKey = async (apiKey: string): Promise<DigiTaxKeyStatus> => {
  const shop_id = localStorage.getItem("shopId") || undefined;
  const { data } = await axiosInstance.put(url, { api_key: apiKey, shop_id });
  return data;
};

export const removeDigiTaxKey = async (): Promise<DigiTaxKeyStatus> => {
  const { data } = await axiosInstance.delete(url);
  return data;
};
