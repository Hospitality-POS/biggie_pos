import axiosInstance from '@services/request';
import { BASE_URL, POS_API_KEY } from '@utils/config';
import { getValidShopId } from '@utils/shopValidator';

export const DALA_API_URL = `${BASE_URL}/api/dala`;

export const getDalaHeaders = () => {
  try {
    const user = JSON.parse(localStorage.getItem('user') || '{}');
    return {
      'x-pos-request': 'true',
      'x-pos-api-key': POS_API_KEY,
      'x-user-id': user?._id || user?.id || 'pos-system',
      'x-user-name': user?.name || user?.username || 'POS User',
      'x-user-email': user?.email || 'pos@system.local',
    };
  } catch {
    return {
      'x-pos-request': 'true',
      'x-pos-api-key': POS_API_KEY,
    };
  }
};

/**
 * The branch Dala pages work in. Same key the rest of the app (and the axios
 * interceptor) uses; `shop_id` is only a fallback for older sessions.
 */
export const getDalaShopId = (): string => {
  const legacy = localStorage.getItem('shop_id');
  return getValidShopId() || (legacy && legacy !== 'undefined' && legacy !== 'null' ? legacy : '');
};

/** The message the API sent with a failed request, or a fallback. */
export const apiError = (error: any, fallback: string): string =>
  error?.response?.data?.message || error?.response?.data?.error || error?.message || fallback;

/** Open a PDF the API serves (auth headers included) in a new tab. */
export const openDalaPdf = async (path: string, params?: Record<string, any>) => {
  const response = await axiosInstance.get(`${DALA_API_URL}${path}`, {
    params,
    headers: getDalaHeaders(),
    responseType: 'blob',
  });
  const url = URL.createObjectURL(new Blob([response.data], { type: 'application/pdf' }));
  window.open(url, '_blank');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
};

export { axiosInstance };
