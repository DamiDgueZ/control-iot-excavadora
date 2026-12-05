import { CONFIG } from './config.js';

export class WsClient {
    constructor(wsBaseUrl = CONFIG.WS_BASE_URL) {
        this.wsBaseUrl = wsBaseUrl.replace(/\/+$/, '');
        this.ws = null;
        this.vehicleId = null;
        this.shouldReconnect = false;
        this.reconnectAttempts = 0;
        this.reconnectTimer = null;

        this.onStatusChange = null;
        this.onCommand = null;
        this.onRawMessage = null;
    }

    setStatus(status) {
        if (typeof this.onStatusChange === 'function') {
            this.onStatusChange(status);
        }
    }

    extractCommandCode(payload) {
        if (typeof payload === 'number' && Number.isInteger(payload)) {
            return payload;
        }
        if (typeof payload === 'string') {
            const trimmed = payload.trim();
            if (/^\d+$/.test(trimmed)) return Number(trimmed);
            try {
                return this.extractCommandCode(JSON.parse(trimmed));
            } catch (_) {
                return null;
            }
        }
        if (payload && typeof payload === 'object') {
            const candidate =
                payload.codigo ??
                payload.id_comando ??
                payload.comando_id ??
                payload.cmd ??
                payload.data?.codigo ??
                payload.data?.id_comando ??
                null;
            const num = Number(candidate);
            return Number.isInteger(num) && num > 0 ? num : null;
        }
        return null;
    }

    connect(vehicleId = CONFIG.DEFAULT_VEHICLE_ID) {
        const id = Number(vehicleId);
        if (!Number.isInteger(id) || id <= 0) return;

        this.vehicleId = id;
        this.shouldReconnect = true;
        this.clearReconnectTimer();
        this.closeSocket(true);

        this.setStatus('reconectando');
        const url = `${this.wsBaseUrl}/ws/vehiculos/${this.vehicleId}`;
        this.ws = new WebSocket(url);

        this.ws.onopen = () => {
            this.reconnectAttempts = 0;
            this.setStatus('conectado');
        };

        this.ws.onmessage = (event) => {
            if (typeof this.onRawMessage === 'function') {
                this.onRawMessage(event.data);
            }

            let parsed = event.data;
            try {
                parsed = JSON.parse(event.data);
            } catch (_) {}

            const msgVehId =
                parsed?.id_vehiculo ??
                parsed?.id_vehiculo_iot ??
                parsed?.vehiculo_id ??
                null;

            if (msgVehId !== null && Number(msgVehId) !== this.vehicleId) {
                return;
            }

            const code = this.extractCommandCode(parsed);
            if (code !== null && typeof this.onCommand === 'function') {
                this.onCommand(code, parsed);
            }
        };

        this.ws.onclose = () => {
            this.setStatus('desconectado');
            if (this.shouldReconnect) {
                this.scheduleReconnect();
            }
        };

        this.ws.onerror = () => {
            this.setStatus('desconectado');
        };
    }

    scheduleReconnect() {
        if (!this.shouldReconnect) return;
        if (this.reconnectAttempts >= CONFIG.WS_MAX_RECONNECT_ATTEMPTS) {
            this.setStatus('desconectado');
            return;
        }
        const delay = Math.min(
            CONFIG.WS_RECONNECT_BASE_MS * (2 ** this.reconnectAttempts),
            CONFIG.WS_RECONNECT_MAX_MS
        );
        this.reconnectAttempts += 1;
        this.setStatus('reconectando');
        this.clearReconnectTimer();
        this.reconnectTimer = setTimeout(() => {
            if (this.shouldReconnect && this.vehicleId) {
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

    closeSocket(silent = false) {
        if (this.ws) {
            if (silent) {
                this.ws.onopen = null;
                this.ws.onmessage = null;
                this.ws.onclose = null;
                this.ws.onerror = null;
            }
            try {
                this.ws.close();
            } catch (_) {}
            this.ws = null;
        }
    }

    sendTestCommand(code) {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
        this.ws.send(JSON.stringify({ codigo: Number(code), id_comando: Number(code), origen: 'Simulador 3D' }));
        return true;
    }
}