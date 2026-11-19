import axios from 'axios';

const API = axios.create({ baseURL: '/api', timeout: 125000 });

API.interceptors.request.use(config => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export function errorMessage(error) {
  return error.response?.data?.message || (error.response?.status === 401 ? 'Sign in again to continue.' : 'The request could not be completed. Check the service and try again.');
}

export async function download(request, filename) {
  const response = await request;
  const url = URL.createObjectURL(response.data);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default API;
