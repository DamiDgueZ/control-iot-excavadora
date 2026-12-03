import { CONFIG } from './config.js';

export class ApiClient {
    constructor(baseUrl = CONFIG.API_BASE_URL, timeoutMs = CONFIG.REQUEST_TIMEOUT_MS) {
        this.baseUrl = baseUrl.replace(/\/+$/, '');
        this.timeoutMs = timeoutMs;
    }

    buildHeaders(extra = {}) {
        const token = localStorage.getItem('iot_token');
        const headers = {
            'Content-Type': 'application/json',
            'ngrok-skip-browser-warning': 'true',
            ...extra
        };
        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }
        return headers;
    }

    async request(path, { method = 'GET', body = null, signal = null } = {}) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), this.timeoutMs);

        const onAbortExternal = () => controller.abort();
        if (signal) {
            if (signal.aborted) controller.abort();
            signal.addEventListener('abort', onAbortExternal, { once: true });
        }

        try {
            const options = {
                method,
                headers: this.buildHeaders(),
                signal: controller.signal
            };
            if (body !== null && method !== 'GET') {
                options.body = JSON.stringify(body);
            }

            const res = await fetch(`${this.baseUrl}${path}`, options);
            let payload = null;
            const text = await res.text();
            if (text) {
                try {
                    payload = JSON.parse(text);
                } catch {
                    throw new Error(`Respuesta JSON inválida (HTTP ${res.status})`);
                }
            }

            if (!res.ok) {
                const msg = (payload && (payload.detail || payload.message)) || `Error HTTP ${res.status}`;
                const err = new Error(msg);
                err.status = res.status;
                throw err;
            }

            return { status: res.status, data: payload };
        } catch (err) {
            if (err.name === 'AbortError') {
                const timeoutErr = new Error('Tiempo de espera agotado o solicitud cancelada');
                timeoutErr.code = 'ABORT_OR_TIMEOUT';
                throw timeoutErr;
            }
            throw err;
        } finally {
            clearTimeout(timer);
            if (signal) {
                signal.removeEventListener('abort', onAbortExternal);
            }
        }
    }

    async checkHealth() {
        return this.request('/', { method: 'GET' });
    }

    async getVehicleCommands(vehicleId, signal = null) {
        const id = Number(vehicleId);
        if (!Number.isInteger(id) || id <= 0) {
            throw new Error('ID de vehículo inválido');
        }
        return this.request(`/vehiculos/${id}/comandos`, { method: 'GET', signal });
    }

    async getVehicleState(vehicleId, signal = null) {
        const id = Number(vehicleId);
        if (!Number.isInteger(id) || id <= 0) {
            throw new Error('ID de vehículo inválido');
        }
        return this.request(`/vehiculos/${id}/estado`, { method: 'GET', signal });
    }

    async sendMoveCommand(vehicleId, idComando, origen = 'CV Visión Hand Landmarker', signal = null) {
        const id = Number(vehicleId);
        const cmdId = Number(idComando);
        if (!Number.isInteger(id) || id <= 0) {
            throw new Error('ID de vehículo inválido para envío');
        }
        if (!Number.isInteger(cmdId) || cmdId <= 0) {
            throw new Error('ID de comando inválido para envío');
        }
        return this.request(`/vehiculos/${id}/mover`, {
            method: 'POST',
            body: {
                id_comando: cmdId,
                origen: String(origen)
            },
            signal
        });
    }
}