import axios from 'axios';
import toast from 'react-hot-toast';

const api = axios.create({
  baseURL: '/api',
  timeout: 30000,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const noResponse = !error.response;
    const isNetwork =
      noResponse &&
      (error.code === 'ERR_NETWORK' ||
        error.message === 'Network Error' ||
        String(error.message || '').includes('ECONNREFUSED'));
    const msg = isNetwork
      ? `无法连接后端（${import.meta.env.VITE_DEV_BACKEND_URL || 'http://127.0.0.1:6666'}）。请先在 backend 目录运行 Go 服务，并核对 frontend/.env.development 里 VITE_DEV_BACKEND_URL 与后端 PORT 一致。`
      : error.response?.data?.error || error.message || 'Request failed';
    toast.error(typeof msg === 'string' ? msg : 'Request failed');
    return Promise.reject(error);
  }
);

export default api;
