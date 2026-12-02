import { CONFIG } from './config.js';

export class WsClient {
    constructor({
        wsBaseUrl = CONFIG.WS_BASE_URL,
        reconnectBaseMs = CONFIG.WS_RECONNECT_BASE_MS,
        reconnectMaxMs = CONFIG.WS_RECONNECT_MAX_MS,
        maxReconnectAttempts = CONFIG.WS_MAX_RECONNECT_ATTEMPTS,
        onStatusChange = null,
        onEvent = null,
        onError = null
    } = {}) {
        this.wsBaseUrl = String(wsBaseUrl || '').replace(/\/+$/, '');
        this.reconnectBaseMs = reconnectBaseMs;
        this.reconnectMaxMs = reconnectMaxMs;
        this.maxReconnectAttempts = maxReconnectAttempts;

        this.onStatusChange = onStatusChange;
        this.onEvent = onEvent;
        this.onError = onError;

        this.socket = null;
        this.vehicleId = CONFIG.DEFAULT_VEHICLE_ID;
        this.shouldReconnect = false;
        this.reconnectAttempts = 0;
        this.reconnectTimer = null;
        this.status = 'disconnected'; // disconnected | connecting | connected | error
    }

    setStatus(nextStatus, detail = '') {
        this.status = nextStatus;
        if (typeof this.onStatusChange === 'function') {
            this.onStatusChange(nextStatus, detail);
        }
    }

    buildUrl(vehicleId) {
        const id = Number(vehicleId);
        let url = `${this.wsBaseUrl}/ws/vehiculos/${id}`;

        try {
            const token = localStorage.getItem('iot_token');
            if (token) {
                const sep = url.includes('?') ? '&' : '?';
                url = `${url}${sep}token=${encodeURIComponent(token)}`;
            }
        } catch (_) {}

        return url;
    }

    connect(vehicleId = this.vehicleId) {
        const id = Number(vehicleId);
        if (!Number.isInteger(id) || id <= 0) {
            this.setStatus('error', 'ID de vehículo inválido para WSS.');
            return;
        }

        this.clearReconnectTimer();
        this.vehicleId = id;
        this.shouldReconnect = true;

        this.closeSocketOnly();
        this.setStatus('connecting', `Conectando a vehículo #${id}...`);

        let ws;
        try {
            ws = new WebSocket(this.buildUrl(id));
        } catch (err) {
            this.setStatus('error', err?.message || 'Error al crear WebSocket.');
            this.scheduleReconnect();
            return;
        }

        this.socket = ws;

        ws.addEventListener('open', () => {
            if (this.socket !== ws) return;
            this.reconnectAttempts = 0;
            this.setStatus('connected', `Conectado al canal WSS del vehículo #${id}.`);
        });

        ws.addEventListener('message', (event) => {
            if (this.socket !== ws) return;
            let payload = null;
            try {
                payload = JSON.parse(event.data);
            } catch (_) {
                payload = { raw: String(event.data || '') };
            }

            const msgVehicleId = payload?.id_vehiculo ?? payload?.vehiculo_id ?? payload?.vehicle_id ?? null;
            if (msgVehicleId !== null && Number(msgVehicleId) !== Number(this.vehicleId)) {
                return;
            }

            if (typeof this.onEvent === 'function') {
                this.onEvent(payload, {
                    receivedAt: performance.now(),
                    timestampIso: new Date().toISOString()
                });
            }
        });

        ws.addEventListener('error', () => {
            if (this.socket !== ws) return;
            this.setStatus('error', 'Error de comunicación en el socket WSS.');
            if (typeof this.onError === 'function') {
                this.onError(new Error('Error en la conexión WebSocket.'));
            }
        });

        ws.addEventListener('close', (event) => {
            if (this.socket !== ws) return;
            this.socket = null;

            const reason = event?.reason || `Código ${event?.code ?? 1006}`;
            if (!this.shouldReconnect) {
                this.setStatus('disconnected', `Desconectado (${reason}).`);
                return;
            }

            this.setStatus('disconnected', `Conexión WSS cerrada (${reason}).`);
            this.scheduleReconnect();
        });
    }

    scheduleReconnect() {
        this.clearReconnectTimer();

        if (!this.shouldReconnect) return;

        if (this.reconnectAttempts >= this.maxReconnectAttempts) {
            this.shouldReconnect = false;
            this.setStatus('error', `Límite de reconexiones (${this.maxReconnectAttempts}) alcanzado.`);
            if (typeof this.onError === 'function') {
                this.onError(new Error('Se agotaron los reintentos automáticos de WSS.'));
            }
            return;
        }

        this.reconnectAttempts += 1;
        const delay = Math.min(
            this.reconnectMaxMs,
            this.reconnectBaseMs * Math.pow(2, this.reconnectAttempts - 1)
        );

        this.reconnectTimer = setTimeout(() => {
            if (this.shouldReconnect) {
                this.connect(this.vehicleId);
            }
        }, delay);
    }

    clearReconnectTimer() {
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
    }

    closeSocketOnly() {
        if (this.socket) {
            const current = this.socket;
            this.socket = null;
            try {
                current.close(1000, 'Reconexión o cierre solicitado');
            } catch (_) {}
        }
    }

    disconnect() {
        this.shouldReconnect = false;
        this.clearReconnectTimer();
        this.closeSocketOnly();
        this.setStatus('disconnected', 'Desconectado manualmente.');
    }
}