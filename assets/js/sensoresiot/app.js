import { CONFIG } from './config.js';
import { ApiClient } from './api-client.js';
import { WsClient } from './ws-client.js';
import { SensorManager } from './sensor-manager.js';
import { CommandController, SYSTEM_STATES } from './command-controller.js';
import { evaluateOrientation } from './orientation-engine.js';
import { ShakeDetector } from './shake-engine.js';
import { UiController } from './ui.js';

class SensorIotApp {
    constructor() {
        this.vehicleId = CONFIG.DEFAULT_VEHICLE_ID;
        this.commandCatalog = new Map();
        this.simShakeDetector = new ShakeDetector(CONFIG);

        this.ui = new UiController();
        this.api = new ApiClient(CONFIG.API_BASE_URL, CONFIG.REQUEST_TIMEOUT_MS);

        this.ws = new WsClient({
            wsBaseUrl: CONFIG.WS_BASE_URL,
            onStatusChange: (status, detail) => this._handleWsStatus(status, detail),
            onEvent: (payload) => this._handleWsEvent(payload),
            onError: (err) => this.ui.appendLog('error', `WSS: ${err?.message || err}`)
        });

        this.sensors = new SensorManager({
            staleMs: CONFIG.STALE_SENSOR_MS,
            onReading: (snapshot) => this._handleSensorSnapshot(snapshot),
            onStatusChange: (status, message) => {
                this.ui.setSensorBadge(status);
                if (message) this.ui.appendLog('info', message);
            },
            onError: (err) => {
                this.ui.appendLog('error', `Sensores: ${err?.message || err}`);
            }
        });

        this.controller = new CommandController({
            config: CONFIG,
            onSendCommand: (commandKey, meta) => this._sendCommandToApi(commandKey, meta),
            onStateChange: (nextState, prevState, reason) => {
                this.ui.setSystemStateBadge(nextState);
                this._syncActionButtons();
                if (reason && nextState !== prevState) {
                    this.ui.appendLog('info', `Estado ${nextState}: ${reason}`);
                }
            },
            onTelemetryChange: (telemetry) => {
                this.ui.updateGestureTelemetry(telemetry);
            },
            onLog: (level, msg) => this.ui.appendLog(level, msg)
        });

        this.btnSensores = document.getElementById('btn-sensores');
        this.btnCalibrar = document.getElementById('btn-calibrar');
        this.btnModoLocal = document.getElementById('btn-modo-local');
        this.btnHoldArmar = document.getElementById('btn-hold-armar');
        this.btnDetener = document.getElementById('btn-detener');
        this.btnAplicarVehiculo = document.getElementById('btn-aplicar-vehiculo');
        this.inputVehiculoId = document.getElementById('input-vehiculo-id');
        this.btnLimpiarLog = document.getElementById('btn-limpiar-log');

        // Simulación local (solo escritorio / pruebas sin hardware)
        this.simAlpha = document.getElementById('sim-alpha');
        this.simBeta = document.getElementById('sim-beta');
        this.simGamma = document.getElementById('sim-gamma');
        this.btnSimShakeUp = document.getElementById('btn-sim-shake-up');
        this.btnSimShakeDown = document.getElementById('btn-sim-shake-down');
        this.btnSimNeutral = document.getElementById('btn-sim-neutral');
    }

    async init() {
        this._bindEvents();
        this.controller.start();
        this.ui.setRdsBadge('unknown', 'RDS: Sin verificar');
        this.ui.setSensorBadge('inactive', 'Sensores: Inactivos');
        this.ui.setWssBadge('disconnected', 'WSS: Desconectado');
        this._syncActionButtons();

        this.ui.appendLog('info', `Iniciando aplicación en vehículo #${this.vehicleId} (DESARMADO / Modo Local).`);
        await this._checkBackendAndCatalog(this.vehicleId);
    }

    _bindEvents() {
        this.btnSensores?.addEventListener('click', () => this._toggleSensors());
        this.btnCalibrar?.addEventListener('click', () => this._calibrateNow());
        this.btnModoLocal?.addEventListener('click', () => this._toggleLocalMode());
        this.btnDetener?.addEventListener('click', () => this._emergencyStop('Botón DETENER'));
        this.btnAplicarVehiculo?.addEventListener('click', () => this._applyVehicleId());
        this.btnLimpiarLog?.addEventListener('click', () => this.ui.clearLog());

        // Armado / desarmado de un solo clic (modo interruptor sin mantener presionado)
        this.btnHoldArmar?.addEventListener('click', () => {
            const isArmed =
                this.controller.state === SYSTEM_STATES.ARMED ||
                this.controller.state === SYSTEM_STATES.SENDING;

            if (isArmed) {
                this.controller.disarm('Desarmado por usuario', this.ws.status === 'connected', true);
            } else {
                const snap = this.sensors.getSnapshot();
                this.controller.setHoldActive(true, snap, {
                    hasSensors: this.sensors.active && snap.orientationFresh,
                    hasWss: this.ws.status === 'connected',
                    canSendStop: this.ws.status === 'connected'
                });
            }
            this._syncActionButtons();
        });

        // Controles táctiles de mecanismos restantes del catálogo
        document.querySelectorAll('[data-cmd-key]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const cmdKey = btn.getAttribute('data-cmd-key');
                this.controller.triggerManualCommand(cmdKey, 'Botón táctil de catálogo', {
                    canSendRemote: this.ws.status === 'connected'
                });
            });
        });

        // Controles de simulación local (solo en modo local)
        const onSimChange = () => this._applyDesktopSimulation();
        this.simAlpha?.addEventListener('input', onSimChange);
        this.simBeta?.addEventListener('input', onSimChange);
        this.simGamma?.addEventListener('input', onSimChange);

        this.btnSimShakeUp?.addEventListener('click', () => this._triggerSimulatedShake('UP'));
        this.btnSimShakeDown?.addEventListener('click', () => this._triggerSimulatedShake('DOWN'));
        this.btnSimNeutral?.addEventListener('click', () => {
            if (this.simAlpha) this.simAlpha.value = '0';
            if (this.simBeta) this.simBeta.value = '0';
            if (this.simGamma) this.simGamma.value = '0';
            this.simShakeDetector.reset();
            onSimChange();
        });

        // Seguridad al ocultar pantalla o perder foco
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
                this.controller.disarm('Pantalla oculta o en segundo plano', this.ws.status === 'connected', true);
                this._syncActionButtons();
            }
        });
    }

    async _checkBackendAndCatalog(vehicleId) {
        try {
            await this.api.checkHealth();
            this.ui.setApiBadge('ok', 'API AWS: En línea');
        } catch (err) {
            this.ui.setApiBadge('error', 'API AWS: Error');
            this.ui.appendLog('warn', `No se pudo verificar salud de API: ${err?.message || err}`);
        }

        this._loadFallbackCatalog();

        try {
            const res = await this.api.getVehicleCommands(vehicleId);
            const items = Array.isArray(res?.data) ? res.data : (Array.isArray(res?.data?.comandos) ? res.data.comandos : []);
            if (items.length > 0) {
                this._applyRemoteCatalog(items);
                this.ui.appendLog('ok', `Catálogo cargado para vehículo #${vehicleId} (${items.length} comandos).`);
            } else {
                this.ui.appendLog('warn', `Vehículo #${vehicleId}: catálogo vacío o formato distinto; usando respaldo.`);
            }
        } catch (err) {
            this.ui.appendLog('warn', `Catálogo remoto no disponible para vehículo #${vehicleId}; usando respaldo (${err?.message || err}).`);
        }
    }

    _loadFallbackCatalog() {
        this.commandCatalog.clear();
        for (const [key, id] of Object.entries(CONFIG.FALLBACK_COMMANDS)) {
            this.commandCatalog.set(key, id);
        }
    }

    _applyRemoteCatalog(items) {
        for (const item of items) {
            if (item && item.activo === false) continue;
            const rawKey = String(item?.codigo || item?.nombre || '').trim().toUpperCase();
            const cmdId = Number(item?.id_comando ?? item?.id);
            if (!rawKey || !Number.isInteger(cmdId) || cmdId <= 0) continue;

            this.commandCatalog.set(rawKey, cmdId);

            if (rawKey.includes('PALA') && rawKey.includes('SUB')) this.commandCatalog.set('GARRA_ARRIBA', cmdId);
            if (rawKey.includes('PALA') && rawKey.includes('BAJ')) this.commandCatalog.set('GARRA_ABAJO', cmdId);
            if (rawKey === 'AVANZAR') this.commandCatalog.set('ADELANTE', cmdId);
            if (rawKey === 'RETROCEDER') this.commandCatalog.set('ATRAS', cmdId);
        }
    }

    resolveCommandId(commandKey) {
        const key = String(commandKey || '').toUpperCase();
        if (this.commandCatalog.has(key)) {
            return this.commandCatalog.get(key);
        }
        return CONFIG.FALLBACK_COMMANDS[key] ?? null;
    }

    async _toggleSensors() {
        if (this.sensors.active) {
            this.sensors.stop();
            this.controller.disarm('Sensores desactivados por el usuario', this.ws.status === 'connected', true);
            this._syncActionButtons();
            return;
        }

        const started = await this.sensors.start();
        if (started) {
            this._syncActionButtons();
        }
    }

    _calibrateNow() {
        const snap = this.sensors.getSnapshot();
        this.controller.calibrate(snap);
    }

    _toggleLocalMode() {
        const nextLocal = !this.controller.localMode;
        this.controller.setLocalMode(nextLocal, this.ws.status === 'connected');

        if (this.btnModoLocal) {
            this.btnModoLocal.classList.toggle('active', nextLocal);
            this.btnModoLocal.setAttribute('aria-pressed', String(nextLocal));
            this.btnModoLocal.textContent = nextLocal ? 'Modo Local: ON' : 'Modo Local: OFF';
        }

        if (!nextLocal) {
            this.ws.connect(this.vehicleId);
        } else {
            this.ws.disconnect();
        }

        this._syncActionButtons();
    }

    async _applyVehicleId() {
        const raw = Number(this.inputVehiculoId?.value);
        if (!Number.isInteger(raw) || raw <= 0) {
            this.ui.appendLog('warn', 'Ingresa un ID de vehículo válido (entero mayor a 0).');
            return;
        }

        if (raw === this.vehicleId) {
            await this._checkBackendAndCatalog(this.vehicleId);
            return;
        }

        this.controller.disarm('Cambio de vehículo seleccionado', this.ws.status === 'connected', true);
        this.vehicleId = raw;
        this.ui.appendLog('info', `Vehículo activo cambiado a #${this.vehicleId}.`);
        await this._checkBackendAndCatalog(this.vehicleId);

        if (!this.controller.localMode) {
            this.ws.connect(this.vehicleId);
        }
        this._syncActionButtons();
    }

    _emergencyStop(reason) {
        this.controller.triggerManualCommand('DETENER', reason, {
            canSendRemote: this.ws.status === 'connected'
        });
        this._syncActionButtons();
    }

    _handleSensorSnapshot(snapshot) {
        const evalPreview = evaluateOrientation({
            orientation: snapshot.orientation,
            calibration: this.controller.calibration,
            config: CONFIG,
            previousGesture: this.controller.lastGesture,
            suspended: false
        });

        this.ui.updateSensorReadings(snapshot, evalPreview.deltas);
        this.controller.update(snapshot, { hasWss: this.ws.status === 'connected' });
        this._syncActionButtons();
    }

    _applyDesktopSimulation() {
        if (!this.controller.localMode) {
            this.ui.appendLog('warn', 'La simulación local solo está disponible en Modo Local.');
            return;
        }

        const now = performance.now();
        const alpha = Number(this.simAlpha?.value ?? 0);
        const beta = Number(this.simBeta?.value ?? 0);
        const gamma = Number(this.simGamma?.value ?? 0);

        const simSnapshot = {
            timestamp: now,
            active: true,
            orientationFresh: true,
            motionFresh: true,
            orientation: {
                alpha,
                beta,
                gamma,
                screenAngle: 0,
                timestamp: now,
                valid: true,
                fresh: true,
                ageMs: 0
            },
            motion: {
                ax: 0,
                ay: 0,
                az: 0,
                verticalAcc: 0,
                isEstimated: false,
                motionReliable: true,
                timestamp: now,
                valid: true,
                fresh: true,
                ageMs: 0
            }
        };

        this._handleSensorSnapshot(simSnapshot);
    }

    _triggerSimulatedShake(direction) {
        if (!this.controller.localMode) {
            this.ui.appendLog('warn', 'La sacudida simulada solo está disponible en Modo Local.');
            return;
        }

        const t0 = performance.now();
        const sign = direction === 'UP' ? 1 : -1;

        this.simShakeDetector.update({
            motion: { verticalAcc: sign * 7.5, fresh: true, motionReliable: true },
            timestamp: t0,
            enabled: true
        });

        const shakeRes = this.simShakeDetector.update({
            motion: { verticalAcc: -sign * 6.5, fresh: true, motionReliable: true },
            timestamp: t0 + 160,
            enabled: true
        });

        const cmdKey = shakeRes.commandKey || (direction === 'UP' ? 'GARRA_ARRIBA' : 'GARRA_ABAJO');
        this.ui.updateGestureTelemetry({
            gesture: direction === 'UP' ? 'SHAKE_UP (SIM)' : 'SHAKE_DOWN (SIM)',
            commandKey: cmdKey,
            score: 0.9
        });
        this.ui.appendLog('info', `[SIM LOCAL] Sacudida ${direction} -> ${cmdKey} (pulso ${CONFIG.SHAKE_PULSE_MS} ms).`);
    }

    async _sendCommandToApi(commandKey, meta = {}) {
        const cmdId = this.resolveCommandId(commandKey);
        if (!cmdId) {
            throw new Error(`No existe id_comando mapeado para ${commandKey}`);
        }

        if (this.controller.localMode) {
            this.ui.setHttpStatus(`LOCAL (${commandKey} #${cmdId})`);
            return;
        }

        const res = await this.api.sendMoveCommand(
            this.vehicleId,
            cmdId,
            `Sensores Móviles (${meta.reason || 'gesto'})`
        );

        const httpLabel = `HTTP ${res.status} · ${commandKey} (#${cmdId})`;
        this.ui.setHttpStatus(httpLabel);
        this.ui.appendLog('ok', `REST aceptado: ${httpLabel}`);
    }

    _handleWsStatus(status, detail) {
        this.ui.setWssBadge(status);
        if (detail) {
            this.ui.appendLog(status === 'error' ? 'error' : 'info', `WSS: ${detail}`);
        }

        if ((status === 'error' || status === 'disconnected') && !this.controller.localMode) {
            if (this.controller.state === SYSTEM_STATES.ARMED || this.controller.state === SYSTEM_STATES.SENDING) {
                this.controller.disarm('Pérdida de canal WSS', false, false);
            }
        }
        this._syncActionButtons();
    }

    _handleWsEvent(payload) {
        this.ui.setWssEvent(payload);
        const summary = JSON.stringify(payload);
        this.ui.appendLog('info', `Evento WSS veh#${this.vehicleId}: ${summary}`);
    }

    _syncActionButtons() {
        const isLocal = this.controller.localMode;
        const wssConnected = this.ws.status === 'connected';
        const sensorsReady = this.sensors.active && this.sensors.getSnapshot().orientationFresh;
        const isArmed =
            this.controller.state === SYSTEM_STATES.ARMED ||
            this.controller.state === SYSTEM_STATES.SENDING;

        if (this.btnSensores) {
            this.btnSensores.textContent = this.sensors.active ? 'Desactivar sensores' : 'Activar sensores';
        }
        if (this.btnCalibrar) {
            this.btnCalibrar.disabled = !sensorsReady;
        }
        if (this.btnHoldArmar) {
            this.btnHoldArmar.disabled = isLocal || !wssConnected || !sensorsReady;
            this.btnHoldArmar.textContent = isArmed ? 'Desarmar sistema' : 'Armar sistema';
            this.btnHoldArmar.className = isArmed ? 'btn btn-success fw-bold' : 'btn btn-outline-success';
        }

        const inlineState = document.getElementById('inline-estado-armado');
        if (inlineState) {
            inlineState.textContent = this.controller.state;
            inlineState.className = 'badge px-2 py-2 align-self-center ' + (
                isArmed
                    ? 'bg-success text-dark'
                    : this.controller.state === SYSTEM_STATES.LOCAL
                        ? 'bg-primary text-light'
                        : 'bg-warning text-dark'
            );
        }

        document.querySelectorAll('[data-cmd-key]').forEach((btn) => {
            btn.disabled = isLocal || !wssConnected;
        });
    }
}

document.addEventListener('DOMContentLoaded', () => {
    const app = new SensorIotApp();
    app.init();
});