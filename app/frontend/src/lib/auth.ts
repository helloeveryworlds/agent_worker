import axios, { AxiosInstance } from 'axios';
import { getAPIBaseURL } from './config';

const TOKEN_KEY = 'token';

class RPApi {
  private client: AxiosInstance;

  constructor() {
    this.client = axios.create({
      headers: { 'Content-Type': 'application/json' },
    });

    this.client.interceptors.request.use((config) => {
      const token = localStorage.getItem(TOKEN_KEY);
      if (token) {
        config.headers['Authorization'] = `Bearer ${token}`;
      }
      return config;
    });
  }

  private baseURL() {
    return getAPIBaseURL();
  }

  async getCurrentUser() {
    try {
      const response = await this.client.get(`${this.baseURL()}/api/v1/auth/me`);
      return response.data;
    } catch (error: any) {
      if (error.response?.status === 401) return null;
      throw new Error(error.response?.data?.detail || 'Failed to get user info');
    }
  }

  async emailLogin(email: string): Promise<void> {
    const response = await this.client.post(`${this.baseURL()}/api/v1/auth/email-login`, { email });
    localStorage.setItem(TOKEN_KEY, response.data.token);
  }

  async apiGet(path: string, params?: Record<string, any>) {
    const response = await this.client.get(`${this.baseURL()}${path}`, { params });
    return response.data;
  }

  async apiPost(path: string, body?: any) {
    const response = await this.client.post(`${this.baseURL()}${path}`, body);
    return response.data;
  }

  async apiPatch(path: string, body?: any) {
    const response = await this.client.patch(`${this.baseURL()}${path}`, body);
    return response.data;
  }

  async apiDelete(path: string) {
    const response = await this.client.delete(`${this.baseURL()}${path}`);
    return response.data;
  }

  baseURLPublic() {
    return this.baseURL();
  }

  async getApiKeyStatus(): Promise<{ is_set: boolean; masked_key?: string }> {
    const response = await this.client.get(`${this.baseURL()}/api/v1/users/api-key/status`);
    return response.data;
  }

  async saveApiKey(apiKey: string): Promise<void> {
    await this.client.put(`${this.baseURL()}/api/v1/users/api-key`, { api_key: apiKey });
  }

  async deleteApiKey(): Promise<void> {
    await this.client.delete(`${this.baseURL()}/api/v1/users/api-key`);
  }

  logout() {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export const authApi = new RPApi();
