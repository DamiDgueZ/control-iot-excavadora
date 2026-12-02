import { CONFIG } from './config.js';

export const SYSTEM_STATES = Object.freeze({
    DESARMADO: 'DESARMADO',
    LOCAL: 'LOCAL',
    ARMADO: 'ARMADO',
    ENVIANDO: 'ENVIANDO',
    ERROR: 'ERROR'
});

/**
 * Controlador determinista de estabilidad temporal, arbitraje y seguridad.
 * Sin dependencia directa del DOM.
 */
export class CommandController {
    constructor({ config = CONFIG, onDispatchCommand = null, onStateChange = null, onLog = null } = {}) {
        this.config = config;
        this.onDispatchCommand = onDispatchCommand;
        this.onStateChange = onStateChange;
        this.onLog = onLog;

        this.state = SYSTEM_STATES.DESARMADO;
        this.mode = 'LOCAL'; // 'LOCAL' | 'REMOTE'
        this.armed = false;
        this.running = false;

        this.commandCatalog = { ...config.FALLBACK_COMMANDS };

        this.candidateGesture = 'NEUTRAL';
        this.candidateSinceMs = 0;
        this.stableGesture = 'NEUTRAL';
        this.activeCommandKey = null;
        this.lastDispatchedKey = null;

        this.lossOrAmbiguousSinceMs = null;
        this.stopSentForCurrentLoss = false;
        this.requestEpoch = 0;
    }

    log(level, message) {
        if (typeof this.onLog === 'function') {
            this.onLog({ level, message, timestamp: new Date().toISOString() });
        }
    }

    setState(newState, reason = '') {
        if (this.state === newState && !reason) return;
        this.state = newState;
        if (typeof this.onStateChange === 'function') {
            this.onStateChange({
                state: this.state,
                mode: this.mode,
                armed: this.armed,
                activeCommandKey: this.activeCommandKey,
                reason
            });
        }
    }

    setCatalog(catalogMap) {
        this.commandCatalog = {
            ...this.config.FALLBACK_COMMANDS,
            ...(catalogMap || {})
        };
    }

    start() {
        this.running = true;
        this.resetTracking();
        this.setState(this.armed ? SYSTEM_STATES.ARMADO : (this.mode === 'LOCAL' ? SYSTEM_STATES.LOCAL : SYSTEM_STATES.DESARMADO));
    }

    stop(reason = 'Control detenido') {
        this.running = false;
        this.requestEpoch += 1;
        this.resetTracking();
        this.setState(SYSTEM_STATES.DESARMADO, reason);
    }

    resetTracking() {
        this.candidateGesture = 'NEUTRAL';
        this.candidateSinceMs = 0;
        this.stableGesture = 'NEUTRAL';
        this.activeCommandKey = null;
        this.lastDispatchedKey = null;
        this.lossOrAmbiguousSinceMs = null;
        this.stopSentForCurrentLoss = false;
    }

    setLocalMode(enabled) {
        this.mode = enabled ? 'LOCAL' : 'REMOTE';
        this.armed = false;
        this.requestEpoch += 1;
        this.resetTracking();
        this.setState(enabled ? SYSTEM_STATES.LOCAL : SYSTEM_STATES.DESARMADO, enabled ? 'Modo local activado' : 'Modo remoto seleccionado (desarmado)');
    }

    arm() {
        if (this.mode === 'LOCAL') {
            this.armed = true;
            this.setState(SYSTEM_STATES.LOCAL, 'Simulación local armada');
            return true;
        }
        this.armed = true;
        this.resetTracking();
        this.setState(SYSTEM_STATES.ARMADO, 'Envío remoto armado');
        this.log('WARN', 'Envío remoto ARMADO. Los gestos estables enviarán comandos al backend.');
        return true;
    }

    disarm(reason = 'Desarmado por seguridad', sendStop = false) {
        const wasArmed = this.armed;
        this.armed = false;
        this.requestEpoch += 1;
        this.resetTracking();

        if (sendStop && wasArmed && this.mode === 'REMOTE') {
            this.dispatchImmediateStop(reason);
        }
        this.setState(this.mode === 'LOCAL' ? SYSTEM_STATES.LOCAL : SYSTEM_STATES.DESARMADO, reason);
    }

    handleFault(reason = 'Fallo de comunicación', tryRemoteStop = false) {
        this.armed = false;
        this.requestEpoch += 1;
        this.resetTracking();
        if (tryRemoteStop && this.mode === 'REMOTE') {
            this.dispatchImmediateStop(reason);
        }
        this.setState(SYSTEM_STATES.ERROR, reason);
        this.log('ERROR', `${reason}. Sistema desarmado; requiere rearme manual.`);
    }

    triggerPriorityStop(reason = 'DETENER prioritario activado') {
        this.requestEpoch += 1;
        this.candidateGesture = 'OPEN_PALM_STOP';
        this.stableGesture = 'OPEN_PALM_STOP';
        this.activeCommandKey = 'DETENER';

        if (this.lastDispatchedKey !== 'DETENER') {
            this.lastDispatchedKey = 'DETENER';
            this.dispatch('DETENER', reason, true);
        }
    }

    dispatchImmediateStop(reason) {
        this.lastDispatchedKey = 'DETENER';
        this.dispatch('DETENER', reason, true);
    }

    /**
     * Evalúa el resultado del motor de gestos en cada fotograma procesado.
     */
    update(evaluation, timestampMs) {
        if (!this.running) return;

        const gesture = evaluation?.gesture || 'NO_HANDS';
        const commandKey = evaluation?.commandKey || null;
        const isLossOrAmbiguous = gesture === 'NO_HANDS' || gesture === 'AMBIGUOUS' || gesture === 'CONFLICT_BOTH_ACTIVE' || evaluation?.ambiguous;

        // 1. Prioridad inmediata: palma abierta -> DETENER
        if (gesture === 'OPEN_PALM_STOP') {
            this.lossOrAmbiguousSinceMs = null;
            this.stopSentForCurrentLoss = false;
            this.triggerPriorityStop('Palma abierta detectada -> DETENER');
            return;
        }

        // 2. Pérdida de seguimiento o gesto ambiguo durante >= LOSS_GRACE_MS (200 ms) -> DETENER
        if (isLossOrAmbiguous) {
            if (this.lossOrAmbiguousSinceMs === null) {
                this.lossOrAmbiguousSinceMs = timestampMs;
            }
            const elapsedLoss = timestampMs - this.lossOrAmbiguousSinceMs;
            if (elapsedLoss >= this.config.LOSS_GRACE_MS && !this.stopSentForCurrentLoss) {
                this.stopSentForCurrentLoss = true;
                this.candidateGesture = gesture;
                this.stableGesture = gesture;
                this.activeCommandKey = 'DETENER';
                if (this.lastDispatchedKey !== 'DETENER') {
                    this.lastDispatchedKey = 'DETENER';
                    this.dispatch('DETENER', `Pérdida/ambigüedad (${Math.round(elapsedLoss)} ms) -> DETENER`, true);
                }
            }
            return;
        }

        this.lossOrAmbiguousSinceMs = null;
        this.stopSentForCurrentLoss = false;

        // 3. Filtro de estabilidad temporal (250 ms) para evitar falsos positivos
        if (gesture !== this.candidateGesture) {
            this.candidateGesture = gesture;
            this.candidateSinceMs = timestampMs;
            return;
        }

        const holdDuration = timestampMs - this.candidateSinceMs;
        if (holdDuration < this.config.GESTURE_HOLD_MS) {
            return;
        }

        // 4. Transición estable confirmada
        if (this.stableGesture !== gesture) {
            this.stableGesture = gesture;

            if (gesture === 'NEUTRAL') {
                this.activeCommandKey = 'DETENER';
                if (this.lastDispatchedKey !== null && this.lastDispatchedKey !== 'DETENER') {
                    this.lastDispatchedKey = 'DETENER';
                    this.dispatch('DETENER', 'Mano en reposo (puño) -> DETENER', false);
                }
                return;
            }

            if (commandKey) {
                this.activeCommandKey = commandKey;
                if (this.lastDispatchedKey !== commandKey) {
                    this.lastDispatchedKey = commandKey;
                    this.dispatch(commandKey, `Gesto estable (${gesture})`, false);
                }
            }
        }
    }

    dispatch(commandKey, reason, isPriorityStop = false) {
        const commandId = this.commandCatalog[commandKey] ?? this.config.FALLBACK_COMMANDS[commandKey] ?? 13;
        const epoch = this.requestEpoch;

        if (this.mode === 'LOCAL') {
            this.setState(SYSTEM_STATES.LOCAL, reason);
            if (typeof this.onDispatchCommand === 'function') {
                this.onDispatchCommand({
                    simulated: true,
                    commandKey,
                    commandId,
                    reason,
                    isPriorityStop,
                    epoch
                });
            }
            return;
        }

        if (!this.armed && !isPriorityStop) {
            return;
        }

        this.setState(SYSTEM_STATES.ENVIANDO, reason);
        if (typeof this.onDispatchCommand === 'function') {
            this.onDispatchCommand({
                simulated: false,
                commandKey,
                commandId,
                reason,
                isPriorityStop,
                epoch
            });
        }
    }
}