import { Platform } from 'react-native';

const configuredUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
export const API_BASE_URL = (configuredUrl || (Platform.OS === 'web' ? 'http://localhost:4000' : 'http://10.0.2.2:4000')).replace(/\/$/, '');

export class ApiError extends Error {
  code?: string;
  status: number;
  developmentLink?: string;
  details: Record<string, unknown>;

  constructor(message: string, status: number, code?: string, developmentLink?: string, details: Record<string, unknown> = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.developmentLink = developmentLink;
    this.details = details;
  }
}

export type ApiOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  token?: string | null;
};

export async function apiRequest<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (Platform.OS !== 'web') headers['X-Simpel-Client'] = 'native';
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: options.method || 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      credentials: 'include',
    });
  } catch {
    throw new ApiError('Tidak dapat terhubung ke server SIMPEL. Periksa jaringan atau alamat server.', 0, 'network_error');
  }
  const result = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) {
    throw new ApiError(
      String(result.error || 'Permintaan tidak berhasil.'),
      response.status,
      typeof result.code === 'string' ? result.code : undefined,
      typeof result.developmentLink === 'string' ? result.developmentLink : undefined,
      result,
    );
  }
  return result as T;
}
