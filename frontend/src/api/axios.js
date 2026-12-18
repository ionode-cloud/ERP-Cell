import axios from 'axios';

const baseURL = import.meta.env.VITE_API_URL || (
    import.meta.env.MODE === 'development'
        ? 'http://localhost:5000/api'
        : 'https://erp-cell.api.ionode.cloud/api'
);

const api = axios.create({
    baseURL,
    withCredentials: true,
    timeout: 15000,
});

// Keep CSRF token strictly in memory (never in localStorage)
let csrfToken = null;
let csrfPromise = null;
let refreshPromise = null;

export function clearSecurityState() {
    csrfToken = null;
}

async function ensureCsrfToken() {
    if (csrfToken) return csrfToken;
    if (!csrfPromise) {
        csrfPromise = axios
            .get(`${baseURL}/auth/csrf-token`, { withCredentials: true, timeout: 10000 })
            .then((res) => {
                csrfToken = res.data?.csrfToken || null;
                return csrfToken;
            })
            .finally(() => {
                csrfPromise = null;
            });
    }
    return csrfPromise;
}

api.interceptors.request.use(async (config) => {
    const method = (config.method || 'get').toLowerCase();
    if (['post', 'put', 'patch', 'delete'].includes(method)) {
        const token = await ensureCsrfToken();
        if (token) {
            config.headers['X-CSRF-Token'] = token;
        }
    }
    return config;
});

api.interceptors.response.use(
    (response) => {
        if (response.data?.csrfToken) {
            csrfToken = response.data.csrfToken;
        }
        return response;
    },
    async (error) => {
        const originalRequest = error.config;
        const status = error.response?.status;
        const url = originalRequest?.url || '';

        const isAuthEndpoint =
            url.includes('/auth/login') ||
            url.includes('/auth/mfa/verify') ||
            url.includes('/auth/refresh') ||
            url.includes('/auth/logout') ||
            url.includes('/auth/me');

        if (status === 401 && originalRequest && !originalRequest._retry && !isAuthEndpoint) {
            originalRequest._retry = true;
            try {
                if (!refreshPromise) {
                    const token = await ensureCsrfToken();
                    refreshPromise = axios
                        .post(
                            `${baseURL}/auth/refresh`,
                            {},
                            {
                                withCredentials: true,
                                timeout: 10000,
                                headers: token ? { 'X-CSRF-Token': token } : {},
                            }
                        )
                        .then((res) => {
                            if (res.data?.csrfToken) {
                                csrfToken = res.data.csrfToken;
                            }
                            return res;
                        })
                        .finally(() => {
                            refreshPromise = null;
                        });
                }
                await refreshPromise;
                return api(originalRequest);
            } catch {
                return Promise.reject(error);
            }
        }

        // If CSRF cookie rotated/expired, refresh token once and retry state-changing request
        if (status === 403 && originalRequest && !originalRequest._csrfRetry &&
            String(error.response?.data?.message || '').toLowerCase().includes('csrf')) {
            originalRequest._csrfRetry = true;
            csrfToken = null;
            const fresh = await ensureCsrfToken();
            if (fresh) {
                originalRequest.headers['X-CSRF-Token'] = fresh;
            }
            return api(originalRequest);
        }

        return Promise.reject(error);
    }
);

export default api;
