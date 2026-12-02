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
        this.onEvent = null;
        this.onError = null;
    }

    setStatus(status) {
        if (typeof this.onStatusChange === 'function') {
            this.onStatusChange(status);
        }
    }

    connect(vehicleId) {
        const id = Number(vehicleId);
        if (!Number.isInteger(id) || id <= 0) return;

        this.vehicleId = id;
        this.shouldReconnect = true;
        this.clearReconnectTimer();
        this.closeSocket(true);

        this.setStatus('reconectando');
        const url = `${this.wsBaseUrl}/ws/vehiculos/${this.vehicleId}`;

        try {
            this.ws = new WebSocket(url);
        } catch (err) {
            this.setStatus('desconectado');
            if (typeof this.onError === 'function') this.onError(err);
            this.scheduleReconnect();
            return;
        }

        this.ws.onopen = () => {
            this.reconnectAttempts = 0;
            this.setStatus('conectado');
        };

        this.ws.onmessage = (event) => {
            try {
                const parsed = JSON.parse(event.data);
                if (parsed && parsed.id_vehiculo && Number(parsed.id_vehiculo) !== this.vehicleId) {
                    return;
                }
                if (typeof this.onEvent === 'function') {
                    this.onEvent({
                        raw: event.data,
                        data: parsed,
                        receivedAt: new Date().toISOString()
                    });
                }
            } catch {
                if (typeof this.onEvent === 'function') {
                    this.onEvent({
                        raw: event.data,
                        data: { raw_text: event.data },
                        receivedAt: new Date().toISOString()
                    });
                }
            }
        };

        this.ws.onerror = (err) => {
            if (typeof this.onError === 'function') {
                this.onError(err);
            }
        };

        this.ws.onclose = () => {
            this.setStatus('desconectado');
            if (this.shouldReconnect) {
                this.scheduleReconnect();
            }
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
                this.ws.onerror = null;
                this.ws.onclose = null;
            }
            try {
                this.ws.close();
            } catch (_) {}
            this.ws = null;
        }
    }

    disconnect() {
        this.shouldReconnect = false;
        this.clearReconnectTimer();
        this.closeSocket(true);
        this.setStatus('desconectado');
    }

    sendCommand(idComando, origen = 'CV Visión WSS') {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
            return false;
        }
        this.ws.send(JSON.stringify({
            id_comando: Number(idComando),
            origen: String(origen)
        }));
        return true;
    }
}