import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE_URL, REQUEST_TIMEOUT_MS, STORAGE_KEYS } from '../config';
export class ApiError extends Error {
  status;
  data;
  requiresVerification;
  retryAfterSeconds;
  constructor(message, status, data = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
    if (data && typeof data === 'object') {
      if (typeof data.requiresVerification === 'boolean') {
        this.requiresVerification = data.requiresVerification;
      }
      if (typeof data.retryAfterSeconds === 'number') {
        this.retryAfterSeconds = data.retryAfterSeconds;
      }
    }
  }
}
let inMemoryToken = null;
let unauthorizedHandler = null;
export function setApiToken(token) {
  inMemoryToken = token;
}
export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}
async function resolveToken(explicitToken) {
  if (explicitToken !== undefined) {
    return explicitToken;
  }
  if (inMemoryToken) {
    return inMemoryToken;
  }
  try {
    const stored = await AsyncStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);
    inMemoryToken = stored;
    return stored;
  } catch {
    return null;
  }
}
function buildUrl(path) {
  if (path.startsWith('http://') || path.startsWith('https://')) {
    return path;
  }
  const base = API_BASE_URL.replace(/\/+$/, '');
  const suffix = path.startsWith('/') ? path : `/${path}`;
  return `${base}${suffix}`;
}
function parseErrorMessage(data, fallback) {
  if (typeof data === 'string' && data.trim()) {
    return data.trim();
  }
  if (data && typeof data === 'object') {
    const candidates = [data.message, data.error, data.details];
    for (const c of candidates) {
      if (typeof c === 'string' && c.trim()) {
        return c.trim();
      }
    }
    if (Array.isArray(data.errors) && data.errors.length > 0) {
      const first = data.errors[0];
      if (typeof first === 'string') {
        return first;
      }
      if (first && typeof first.msg === 'string') {
        return first.msg;
      }
      if (first && typeof first.message === 'string') {
        return first.message;
      }
    }
  }
  return fallback;
}
function isFormDataBody(body) {
  return typeof FormData !== 'undefined' && body instanceof FormData;
}
export async function apiRequest(path, options = {}) {
  const {
    method = 'GET',
    body,
    headers: customHeaders = {},
    token: explicitToken,
    skipAuth = false,
    skipUnauthorizedHandler = false,
    timeoutMs = REQUEST_TIMEOUT_MS,
  } = options;
  const headers = {
    Accept: 'application/json',
    ...customHeaders,
  };
  if (!skipAuth) {
    const token = await resolveToken(explicitToken);
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }
  let requestBody;
  if (body !== undefined && body !== null) {
    if (isFormDataBody(body)) {
      // Do NOT manually set Content-Type for FormData so React Native adds the multipart boundary.
      delete headers['Content-Type'];
      delete headers['content-type'];
      requestBody = body;
    } else if (typeof body === 'string') {
      if (!headers['Content-Type'] && !headers['content-type']) {
        headers['Content-Type'] = 'application/json';
      }
      requestBody = body;
    } else {
      if (!headers['Content-Type'] && !headers['content-type']) {
        headers['Content-Type'] = 'application/json';
      }
      requestBody = JSON.stringify(body);
    }
  }
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  try {
    response = await fetch(buildUrl(path), {
      method,
      headers,
      body: method === 'GET' ? undefined : requestBody,
      signal: controller.signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new ApiError(
        'Request timed out. Please check your connection and backend server.',
        408,
      );
    }
    throw new ApiError(
      'Unable to reach server. Make sure the BoomChat backend is running and API_BASE_URL is correct.',
      0,
    );
  } finally {
    clearTimeout(timeoutId);
  }
  const rawText = await response.text();
  let parsed = null;
  if (rawText) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = rawText;
    }
  }
  if (!response.ok) {
    const fallback = `Request failed (${response.status})`;
    const message = parseErrorMessage(parsed, fallback);
    if (
      response.status === 401 &&
      !skipAuth &&
      !skipUnauthorizedHandler &&
      unauthorizedHandler
    ) {
      unauthorizedHandler();
    }
    throw new ApiError(message, response.status, parsed);
  }
  return {
    data: parsed,
    status: response.status,
  };
}
export const apiClient = {
  get: async (path, options) => {
    const res = await apiRequest(path, {
      ...options,
      method: 'GET',
    });
    return res.data;
  },
  post: async (path, body, options) => {
    const res = await apiRequest(path, {
      ...options,
      method: 'POST',
      body,
    });
    return res.data;
  },
  postWithStatus: async (path, body, options) =>
    apiRequest(path, {
      ...options,
      method: 'POST',
      body,
    }),
  put: async (path, body, options) => {
    const res = await apiRequest(path, {
      ...options,
      method: 'PUT',
      body,
    });
    return res.data;
  },
  patch: async (path, body, options) => {
    const res = await apiRequest(path, {
      ...options,
      method: 'PATCH',
      body,
    });
    return res.data;
  },
  delete: async (path, options) => {
    const res = await apiRequest(path, {
      ...options,
      method: 'DELETE',
    });
    return res.data;
  },
};
