import { CONFIG } from './config.js';
import { createNeutralOrientationCalibration, calibrateOrientation, evaluateOrientation } from './orientation-engine.js';
import { ShakeDetector } from './shake-engine.js';

export const SYSTEM_STATES = Object.freeze({
    DISARMED: 'DESARMADO',
    LOCAL: 'LOCAL',
    ARMED: 'ARMADO',
    SENDING: 'ENVIANDO',
    ERROR: 'ERROR'
});

const MOVEMENT_KEYS = new Set([
    'ADELANTE',
    'ATRAS',
    'GIRO_IZQUIERDA',
    'GIRO_DERECHA',
    'IZQUIERDA',
    'DERECHA',
    'GARRA_ARRIBA',
    'GARRA_ABAJO'
]);

export class CommandController {
    constructor({
        config = CONFIG,
        onSendCommand = null,
        onStateChange = null,
        onTelemetryChange = null,
        onLog = null
    } = {}) {
        this.config = config;
        this.onSendCommand = onSendCommand;
        this.onStateChange = onStateChange;
        this.onTelemetryChange = onTelemetryChange;
        this.onLog = onLog;

        this.shakeDetector = new ShakeDetector(config);
        this.calibration = createNeutralOrientationCalibration();

        this.running = false;
        this.state = SYSTEM_STATES.DISARMED;
        this.localMode = true;
        this.holdActive = false;
        this.requireNeutralBeforeArm = false;

        this.lastGesture = 'NEUTRAL';
        this.candidateGesture = null;
        this.candidateSince = 0;

        this.activeCommandKey = null;
        this.lastSentCommandKey = null;
        this.lastSentAt = 0;
        this.inFlight = false;
        this.epoch = 0; // Incrementa al desarmar/detener para ignorar respuestas tardías
    }

    log(level, message) {
        if (typeof this.onLog === 'function') {
            this.onLog(level, message);
        }
    }

    setState(nextState, reason = '') {
        const prev = this.state;
        this.state = nextState;
        if (typeof this.onStateChange === 'function') {
            this.onStateChange(nextState, prev, reason);
        }
    }

    emitTelemetry(payload) {
        if (typeof this.onTelemetryChange === 'function') {
            this.onTelemetryChange(payload);
        }
    }

    start() {
        this.running = true;
        this.shakeDetector.reset();
        this.candidateGesture = null;
        this.candidateSince = 0;
        this.activeCommandKey = null;
        if (this.state !== SYSTEM_STATES.ERROR) {
            this.setState(this.localMode ? SYSTEM_STATES.LOCAL : SYSTEM_STATES.DISARMED, 'Controlador iniciado');
        }
    }

    stop() {
        this.running = false;
        this.holdActive = false;
        this.candidateGesture = null;
        this.candidateSince = 0;
        this.activeCommandKey = null;
        this.shakeDetector.reset();
    }

    setLocalMode(enabled, hasNetworkChannel = true) {
        this.localMode = Boolean(enabled);
        if (this.localMode) {
            this.holdActive = false;
            this.activeCommandKey = null;
            this.candidateGesture = null;
            this.setState(SYSTEM_STATES.LOCAL, 'Modo Local activado');
        } else {
            this.disarm('Cambio a modo remoto (inicia desarmado)', hasNetworkChannel, false);
        }
    }

    calibrate(snapshot) {
        const ori = snapshot?.orientation;
        if (!ori || !snapshot?.orientationFresh) {
            this.log('warn', 'No se puede calibrar sin lecturas frescas de orientación.');
            return false;
        }
        this.calibration = calibrateOrientation(ori, this.calibration);
        this.requireNeutralBeforeArm = false;
        this.log('info', `Calibración neutral guardada (α=${this.calibration.alpha?.toFixed(1) ?? 'N/A'}°, β=${this.calibration.beta.toFixed(1)}°, γ=${this.calibration.gamma.toFixed(1)}°).`);
        return true;
    }

    /**
     * Intenta armar el envío remoto. Exige estar fuera de modo local, tener lecturas válidas,
     * conexión WSS activa y que la orientación actual esté en zona neutral.
     */
    arm(snapshot, { hasSensors = true, hasWss = true } = {}) {
        if (this.localMode) {
            this.log('warn', 'Desactiva el Modo Local para armar el envío remoto.');
            return false;
        }
        if (!hasSensors || !snapshot?.orientationFresh) {
            this.log('warn', 'No se puede armar sin lecturas válidas de sensores.');
            return false;
        }
        if (!hasWss) {
            this.log('warn', 'No se puede armar sin conexión WSS activa.');
            return false;
        }

        const evalOri = evaluateOrientation({
            orientation: snapshot.orientation,
            calibration: this.calibration,
            config: this.config,
            previousGesture: 'NEUTRAL',
            suspended: false
        });

        if (!evalOri.isNeutral || evalOri.conflict) {
            this.log('warn', 'Coloca el teléfono en posición neutral antes de armar.');
            return false;
        }

        this.holdActive = true;
        this.requireNeutralBeforeArm = false;
        this.setState(SYSTEM_STATES.ARMED, 'Sistema armado y en posición neutral');
        this.log('ok', 'Sistema ARMADO. Inclina o gira el teléfono para mover.');
        return true;
    }

    setHoldActive(pressed, snapshot = null, context = {}) {
        if (!pressed) {
            if (!this.localMode && (this.state === SYSTEM_STATES.ARMED || this.state === SYSTEM_STATES.SENDING)) {
                this.disarm('Desarmado por usuario', context.canSendStop ?? true, true);
            } else if (this.activeCommandKey && MOVEMENT_KEYS.has(this.activeCommandKey)) {
                this.activeCommandKey = null;
            }
            return;
        }

        if (!this.localMode && this.state !== SYSTEM_STATES.ARMED && this.state !== SYSTEM_STATES.SENDING) {
            this.arm(snapshot, context);
        }
    }

    /**
     * Desarma de forma segura, invalida respuestas pendientes y solicita DETENER si procede.
     */
    disarm(reason = 'Desarmado por seguridad', canSendStop = true, requestStop = true) {
        this.epoch += 1;
        this.holdActive = false;
        this.candidateGesture = null;
        this.candidateSince = 0;
        this.activeCommandKey = null;
        this.lastSentCommandKey = null;
        this.shakeDetector.reset();

        if (!this.localMode) {
            this.setState(SYSTEM_STATES.DISARMED, reason);
        } else {
            this.setState(SYSTEM_STATES.LOCAL, reason);
        }

        if (requestStop && !this.localMode && canSendStop) {
            this._dispatchCommand('DETENER', reason, { force: true, fromSafety: true });
        }
    }

    triggerFatalError(reason, canSendStop = false) {
        this.disarm(reason, canSendStop, canSendStop);
        this.setState(SYSTEM_STATES.ERROR, reason);
        this.log('error', reason);
    }

    /**
     * Envía un comando discreto (por ejemplo, botones táctiles de mecanismos restantes o DETENER).
     */
    async triggerManualCommand(commandKey, reason = 'Control táctil', { canSendRemote = true } = {}) {
        if (!commandKey) return;

        if (commandKey === 'DETENER') {
            this.epoch += 1;
            this.activeCommandKey = null;
            this.lastSentCommandKey = 'DETENER';
            this.candidateGesture = null;
            this.candidateSince = 0;
            this.shakeDetector.reset();
            this.emitTelemetry({
                gesture: 'MANUAL_STOP',
                commandKey: 'DETENER',
                score: 1
            });
            if (!this.localMode && canSendRemote) {
                await this._dispatchCommand('DETENER', reason, { force: true, fromSafety: true });
            } else {
                this.log('warn', `DETENER ejecutado en modo local (${reason}).`);
            }
            return;
        }

        if (this.localMode) {
            this.log('info', `[LOCAL] Comando táctil ${commandKey} (${reason}).`);
            return;
        }

        if (!canSendRemote || (this.state !== SYSTEM_STATES.ARMED && this.state !== SYSTEM_STATES.SENDING)) {
            this.log('warn', `Comando ${commandKey} bloqueado: el sistema no está ARMADO.`);
            return;
        }

        await this._dispatchCommand(commandKey, reason, { force: false, fromSafety: false });
    }

    /**
     * Actualización principal por muestra de sensores (tiempo monotónico en ms).
     */
    update(snapshot, { hasWss = true } = {}) {
        if (!this.running) return;
        const now = typeof snapshot?.timestamp === 'number' ? snapshot.timestamp : performance.now();

        const sensorsOk = Boolean(snapshot?.active && snapshot?.orientationFresh);
        if (!sensorsOk) {
            if (!this.localMode && (this.state === SYSTEM_STATES.ARMED || this.state === SYSTEM_STATES.SENDING)) {
                this.disarm('Pérdida o caducidad de lecturas de sensores', hasWss, true);
            }
            this.candidateGesture = null;
            this.candidateSince = 0;
            this.activeCommandKey = null;
            this.emitTelemetry({
                gesture: 'NO_SENSORS',
                commandKey: this.localMode ? null : 'DETENER',
                score: 0
            });
            return;
        }

        if (!this.localMode && this.state !== SYSTEM_STATES.ARMED && this.state !== SYSTEM_STATES.SENDING) {
            this.emitTelemetry({
                gesture: 'DISARMED',
                commandKey: null,
                score: 0
            });
            return;
        }

        const shakeRes = this.shakeDetector.update({
            motion: snapshot.motion,
            timestamp: now,
            enabled: true,
            config: this.config
        });

        const orientationSuspended = Boolean(shakeRes.pulseActive || this.shakeDetector.pendingPulse);

        const oriRes = evaluateOrientation({
            orientation: snapshot.orientation,
            calibration: this.calibration,
            config: this.config,
            previousGesture: this.lastGesture,
            suspended: orientationSuspended
        });

        let rawGesture = 'NEUTRAL';
        let rawCommand = 'DETENER';
        let score = oriRes.score ?? 0;

        if (shakeRes.pulseActive && shakeRes.commandKey) {
            rawGesture = shakeRes.gesture;
            rawCommand = shakeRes.commandKey;
            score = shakeRes.score;
        } else if (oriRes.conflict || oriRes.commandKey === 'DETENER') {
            rawGesture = oriRes.gesture;
            rawCommand = 'DETENER';
            score = oriRes.score;
        } else if (oriRes.active && oriRes.commandKey) {
            rawGesture = oriRes.gesture;
            rawCommand = oriRes.commandKey;
            score = oriRes.score;
        }

        const holdMs = this.config.GESTURE_HOLD_MS ?? 250;
        let stableGesture = this.lastGesture;
        let stableCommand = rawCommand === 'DETENER' ? 'DETENER' : this.activeCommandKey;

        if (rawCommand === 'DETENER') {
            this.candidateGesture = null;
            this.candidateSince = 0;
            stableGesture = rawGesture;
            stableCommand = 'DETENER';
            this.lastGesture = stableGesture;
        } else if (rawGesture === this.lastGesture) {
            this.candidateGesture = null;
            this.candidateSince = 0;
            stableGesture = rawGesture;
            stableCommand = rawCommand;
        } else {
            if (this.candidateGesture !== rawGesture) {
                this.candidateGesture = rawGesture;
                this.candidateSince = now;
            } else if ((now - this.candidateSince) >= holdMs) {
                this.lastGesture = rawGesture;
                this.candidateGesture = null;
                this.candidateSince = 0;
                stableGesture = rawGesture;
                stableCommand = rawCommand;
            }
        }

        if (
            stableCommand &&
            MOVEMENT_KEYS.has(stableCommand) &&
            this.activeCommandKey &&
            MOVEMENT_KEYS.has(this.activeCommandKey) &&
            this.activeCommandKey !== stableCommand
        ) {
            stableCommand = 'DETENER';
            stableGesture = 'TRANSITION_STOP';
        }

        this.emitTelemetry({
            gesture: stableGesture,
            commandKey: stableCommand,
            score
        });

        if (this.localMode) {
            this.activeCommandKey = stableCommand === 'DETENER' ? null : stableCommand;
            return;
        }

        const canSendMove = this.state === SYSTEM_STATES.ARMED || this.state === SYSTEM_STATES.SENDING;
        if (!canSendMove) return;

        if (stableCommand === 'DETENER') {
            if (this.activeCommandKey !== null || this.lastSentCommandKey !== 'DETENER') {
                this.activeCommandKey = null;
                this._dispatchCommand('DETENER', `Estado/gesto ${stableGesture}`, { force: false, fromSafety: true });
            }
            return;
        }

        if (stableCommand && stableCommand !== this.activeCommandKey && stableCommand !== this.lastSentCommandKey) {
            this.activeCommandKey = stableCommand;
            this._dispatchCommand(stableCommand, `Gesto ${stableGesture}`, { force: false, fromSafety: false });
        }
    }

    async _dispatchCommand(commandKey, reason, { force = false, fromSafety = false } = {}) {
        const currentEpoch = this.epoch;
        const now = performance.now();

        if (!force && commandKey === this.lastSentCommandKey && (now - this.lastSentAt) < 180) {
            return;
        }

        this.lastSentCommandKey = commandKey;
        this.lastSentAt = now;

        if (typeof this.onSendCommand !== 'function') return;

        this.inFlight = true;
        if (!fromSafety) {
            this.setState(SYSTEM_STATES.SENDING, `Enviando ${commandKey}`);
        }

        try {
            await this.onSendCommand(commandKey, {
                reason,
                fromSafety,
                epoch: currentEpoch
            });

            if (currentEpoch !== this.epoch) {
                return;
            }

            if (!this.localMode && this.state === SYSTEM_STATES.SENDING) {
                this.setState(SYSTEM_STATES.ARMED, `Enviado ${commandKey}`);
            }
        } catch (err) {
            if (currentEpoch !== this.epoch) {
                return;
            }
            this.log('error', `Error al enviar ${commandKey}: ${err?.message || err}`);
            if (!fromSafety && !this.localMode) {
                this.setState(SYSTEM_STATES.ARMED, 'Reintento disponible tras error');
            }
        } finally {
            if (currentEpoch === this.epoch) {
                this.inFlight = false;
            }
        }
    }
}