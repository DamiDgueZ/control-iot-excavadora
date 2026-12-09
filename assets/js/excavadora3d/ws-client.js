import { CONFIG } from './config.js';

export class WsClient {
    constructor(wsBaseUrl = CONFIG.WS_BASE_URL) {
        this.wsBaseUrl = wsBaseUrl.replace(/\/+$/, '');
        this.ws = null;
        this.vehicleId = null;
        this.shouldReconnect = false;
        this.reconnectAttempts = 0;
        this.reconnectTimer = null;

        this._connectedAtMs = 0;
        this._recentKeys = new Map();
        this._lastSeq = null;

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
            return Number.isInteger(num) && Object.prototype.hasOwnProperty.call(CONFIG.COMMANDS, num)
                ? num
                : null;
        }
        return null;
    }

    _extractEventType(payload) {
        if (!payload || typeof payload !== 'object') return 'comando';
        const rawType = String(
            payload.tipo ??
            payload.event_type ??
            payload.evento ??
            payload.type ??
            'comando'
        ).toLowerCase().trim();

        const allowedTypes = new Set([
            'comando',
            'command',
            'movimiento',
            'estado',
            'ejecucion',
            'telemetria',
            'telemetry'
        ]);
        return allowedTypes.has(rawType) ? rawType : null;
    }

    _extractTimestampMs(payload) {
        if (!payload || typeof payload !== 'object') return null;
        const rawTs = payload.timestamp ?? payload.ts ?? payload.fecha_hora ?? payload.created_at ?? null;
        if (rawTs === null || rawTs === undefined) return null;
        if (typeof rawTs === 'number' && Number.isFinite(rawTs)) {
            return rawTs < 1e12 ? rawTs * 1000 : rawTs;
        }
        const parsedDate = Date.parse(String(rawTs));
        return Number.isNaN(parsedDate) ? null : parsedDate;
    }

    _isDuplicateOrStale(payload, code, receivedAtMs) {
        if (!payload || typeof payload !== 'object') return false;

        // 1. Validar secuencia si existe
        const seqRaw = payload.seq ?? payload.secuencia ?? payload.sequence ?? null;
        const seq = seqRaw !== null && seqRaw !== undefined ? Number(seqRaw) : null;
        if (seq !== null && Number.isFinite(seq)) {
            if (this._lastSeq !== null && seq <= this._lastSeq) {
                return true;
            }
            this._lastSeq = seq;
        }

        // 2. Validar antigüedad del evento (evita reproducir órdenes viejas tras reconectar)
        const eventTs = this._extractTimestampMs(payload);
        if (eventTs !== null) {
            const age = receivedAtMs - eventTs;
            if (age > CONFIG.STALE_EVENT_MAX_AGE_MS) {
                return true;
            }
            if (this._connectedAtMs > 0 && eventTs < this._connectedAtMs - 1500) {
                return true;
            }
        }

        // 3. Deduplicación por ID de evento o firma (código + ts + seq)
        const eventId = payload.id_evento ?? payload.event_id ?? payload.id ?? null;
        const dedupKey = eventId !== null
            ? `id:${eventId}`
            : `sig:${code}:${seq ?? 'na'}:${eventTs ?? Math.floor(receivedAtMs / CONFIG.DUPLICATE_WINDOW_MS)}`;

        // Limpiar entradas expiradas
        for (const [key, expTime] of this._recentKeys.entries()) {
            if (expTime <= receivedAtMs) {
                this._recentKeys.delete(key);
            }
        }

        if (this._recentKeys.has(dedupKey)) {
            return true;
        }
        this._recentKeys.set(dedupKey, receivedAtMs + CONFIG.DUPLICATE_WINDOW_MS);
        return false;
    }

    connect(vehicleId = CONFIG.DEFAULT_VEHICLE_ID) {
        const id = Number(vehicleId);
        if (!Number.isInteger(id) || id <= 0) return;

        this.vehicleId = id;
        this.shouldReconnect = true;
        this._lastSeq = null;
        this._recentKeys.clear();
        this.clearReconnectTimer();
        this.closeSocket(true);

        this.setStatus('reconectando');
        const url = `${this.wsBaseUrl}/ws/vehiculos/${this.vehicleId}`;
        this.ws = new WebSocket(url);

        this.ws.onopen = () => {
            this.reconnectAttempts = 0;
            this._connectedAtMs = Date.now();
            this.setStatus('conectado');
        };

        this.ws.onmessage = (event) => {
            const receivedAtMs = performance.now();
            const wallNowMs = Date.now();

            if (typeof this.onRawMessage === 'function') {
                this.onRawMessage(event.data);
            }

            let parsed = event.data;
            try {
                parsed = JSON.parse(event.data);
            } catch (_) {}

            if (parsed && typeof parsed === 'object') {
                const msgVehId =
                    parsed.id_vehiculo ??
                    parsed.id_vehiculo_iot ??
                    parsed.vehiculo_id ??
                    null;

                if (msgVehId !== null && Number(msgVehId) !== this.vehicleId) {
                    return;
                }

                const eventType = this._extractEventType(parsed);
                if (!eventType) return;
            }

            const code = this.extractCommandCode(parsed);
            if (code === null) return;

            if (this._isDuplicateOrStale(parsed, code, wallNowMs)) {
                return;
            }

            const eventTs = this._extractTimestampMs(parsed);
            const latencyMs = eventTs !== null
                ? Math.max(0, Math.round(wallNowMs - eventTs))
                : Math.max(0, Math.round(performance.now() - receivedAtMs));

            if (typeof this.onCommand === 'function') {
                this.onCommand(code, parsed, {
                    latencyMs,
                    eventType: this._extractEventType(parsed) || 'comando',
                    hasTelemetrySensors: Boolean(parsed && typeof parsed === 'object' && parsed.telemetria_sensores === true)
                });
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
        this.ws.send(JSON.stringify({
            tipo: 'comando',
            codigo: Number(code),
            id_comando: Number(code),
            timestamp: Date.now(),
            origen: 'Gemelo 3D'
        }));
        return true;
    }
}