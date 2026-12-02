import { CONFIG } from './config.js';

export class ApiClient {
    constructor(baseUrl = CONFIG.API_BASE_URL, timeoutMs = CONFIG.REQUEST_TIMEOUT_MS) {
        this.baseUrl = String(baseUrl || '').replace(/\/+$/, '');
        this.timeoutMs = timeoutMs;
    }

    buildHeaders(extraHeaders = {}) {
        const headers = {
            'Content-Type': 'application/json',
            'ngrok-skip-browser-warning': 'true',
            ...extraHeaders
        };

        try {
            const token = localStorage.getItem('iot_token');
            if (token && !headers.Authorization) {
                headers.Authorization = `Bearer ${token}`;
            }
        } catch (_) {}

        return headers;
    }

    async request(path, { method = 'GET', body = null, headers = {}, signal = null } = {}) {
        const cleanPath = path.startsWith('/') ? path : `/${path}`;
        const url = `${this.baseUrl}${cleanPath}`;
        const upperMethod = String(method || 'GET').toUpperCase();

        const timeoutController = new AbortController();
        const timerId = setTimeout(() => timeoutController.abort(), this.timeoutMs);

        const onExternalAbort = () => timeoutController.abort();
        if (signal) {
            if (signal.aborted) {
                clearTimeout(timerId);
                throw new DOMException('La solicitud fue abortada.', 'AbortError');
            }
            signal.addEventListener('abort', onExternalAbort, { once: true });
        }

        try {
            const fetchOptions = {
                method: upperMethod,
                headers: this.buildHeaders(headers),
                signal: timeoutController.signal
            };

            if (body !== null && upperMethod !== 'GET' && upperMethod !== 'HEAD') {
                fetchOptions.body = typeof body === 'string' ? body : JSON.stringify(body);
            }

            const response = await fetch(url, fetchOptions);
            const rawText = await response.text();

            let data = null;
            if (rawText) {
                try {
                    data = JSON.parse(rawText);
                } catch (_) {
                    if (response.ok) {
                        throw new Error('La respuesta del servidor no contiene JSON válido.');
                    }
                    data = { detail: rawText };
                }
            }

            if (!response.ok) {
                const detail = data?.detail || data?.message || `HTTP ${response.status}`;
                throw new Error(`${detail} (HTTP ${response.status})`);
            }

            return {
                status: response.status,
                data
            };
        } catch (err) {
            if (err?.name === 'AbortError') {
                throw new Error(`Tiempo de espera agotado o solicitud cancelada (${this.timeoutMs} ms).`);
            }
            throw err;
        } finally {
            clearTimeout(timerId);
            if (signal) {
                signal.removeEventListener('abort', onExternalAbort);
            }
        }
    }

    async checkHealth(signal = null) {
        return this.request('/', { method: 'GET', signal });
    }

    async getVehicle(vehicleId, signal = null) {
        const id = Number(vehicleId);
        if (!Number.isInteger(id) || id <= 0) {
            throw new Error('ID de vehículo inválido.');
        }
        return this.request(`/vehiculos/${id}`, { method: 'GET', signal });
    }

    async getVehicleCommands(vehicleId, signal = null) {
        const id = Number(vehicleId);
        if (!Number.isInteger(id) || id <= 0) {
            throw new Error('ID de vehículo inválido.');
        }
        return this.request(`/vehiculos/${id}/comandos`, { method: 'GET', signal });
    }

    async sendMoveCommand(vehicleId, commandId, origen = 'Sensores Móviles', signal = null) {
        const id = Number(vehicleId);
        const cmdId = Number(commandId);
        if (!Number.isInteger(id) || id <= 0) {
            throw new Error('ID de vehículo inválido.');
        }
        if (!Number.isInteger(cmdId) || cmdId <= 0) {
            throw new Error('ID de comando inválido.');
        }

        return this.request(`/vehiculos/${id}/mover`, {
            method: 'POST',
            body: {
                id_comando: cmdId,
                origen: String(origen || 'Sensores Móviles')
            },
            signal
        });
    }
}