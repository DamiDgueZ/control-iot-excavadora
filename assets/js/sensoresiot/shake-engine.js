import { CONFIG } from './config.js';

export class ShakeDetector {
    constructor(config = CONFIG) {
        this.config = config;
        this.reset();
    }

    reset() {
        this.pendingPulse = null; // { direction: 'UP'|'DOWN', commandKey: string, startedAt: number, oppositeSeen: boolean, score: number }
        this.activePulse = null;  // { gesture: string, commandKey: string, startedAt: number, expiresAt: number, score: number }
        this.lockoutUntil = 0;
    }

    /**
     * Evalúa una muestra de movimiento con marca de tiempo monotónica (ms).
     * Devuelve el estado actual de sacudida y si acaba de dispararse un pulso nuevo.
     */
    update({ motion = null, timestamp = 0, enabled = true, config = this.config } = {}) {
        const threshold = config.SHAKE_THRESHOLD_MPS2 ?? 5.0;
        const minWindow = config.SHAKE_MIN_WINDOW_MS ?? 100;
        const maxWindow = config.SHAKE_MAX_WINDOW_MS ?? 300;
        const lockoutMs = config.SHAKE_LOCKOUT_MS ?? 800;
        const pulseMs = config.SHAKE_PULSE_MS ?? 500;

        if (!enabled) {
            this.pendingPulse = null;
            this.activePulse = null;
            return {
                triggered: false,
                pulseActive: false,
                gesture: null,
                commandKey: null,
                lockedOut: timestamp < this.lockoutUntil,
                score: 0
            };
        }

        // Expirar pulso activo anterior si ya cumplió su duración (ej. 500 ms)
        if (this.activePulse && timestamp >= this.activePulse.expiresAt) {
            this.activePulse = null;
        }

        // Expirar ventana pendiente si excedió el tiempo máximo (ej. 300 ms)
        if (this.pendingPulse && (timestamp - this.pendingPulse.startedAt) > maxWindow) {
            this.pendingPulse = null;
        }

        const lockedOut = timestamp < this.lockoutUntil;
        const verticalAcc = motion?.verticalAcc;
        const canUseMotion =
            motion &&
            motion.fresh !== false &&
            typeof verticalAcc === 'number' &&
            Number.isFinite(verticalAcc) &&
            (!motion.isEstimated || motion.motionReliable !== false);

        let triggered = false;
        let triggeredGesture = null;
        let triggeredCommand = null;
        let triggeredScore = 0;

        if (canUseMotion) {
            const absAcc = Math.abs(verticalAcc);

            // Si hay una primera fase pendiente (impulso inicial), detectamos el frenado contrario
            // dentro de la ventana [minWindow, maxWindow] sin tratar el frenado como orden opuesta.
            if (this.pendingPulse) {
                const elapsed = timestamp - this.pendingPulse.startedAt;
                const isOpposite =
                    (this.pendingPulse.direction === 'UP' && verticalAcc <= -threshold * 0.55) ||
                    (this.pendingPulse.direction === 'DOWN' && verticalAcc >= threshold * 0.55);

                if (isOpposite && elapsed >= minWindow && elapsed <= maxWindow) {
                    const dir = this.pendingPulse.direction;
                    triggered = true;
                    triggeredGesture = dir === 'UP' ? 'SHAKE_UP' : 'SHAKE_DOWN';
                    triggeredCommand = dir === 'UP' ? 'GARRA_ARRIBA' : 'GARRA_ABAJO';
                    triggeredScore = Number(
                        Math.min(1, Math.max(this.pendingPulse.score, absAcc / Math.max(threshold * 2, 1))).toFixed(2)
                    );

                    this.pendingPulse = null;
                    this.lockoutUntil = timestamp + lockoutMs;
                    this.activePulse = {
                        gesture: triggeredGesture,
                        commandKey: triggeredCommand,
                        startedAt: timestamp,
                        expiresAt: timestamp + pulseMs,
                        score: triggeredScore
                    };
                }
            } else if (!lockedOut && absAcc >= threshold) {
                // Primera fase del gesto: aceleración vertical supera el umbral inicial (ej. 5 m/s²)
                const direction = verticalAcc > 0 ? 'UP' : 'DOWN';
                this.pendingPulse = {
                    direction,
                    commandKey: direction === 'UP' ? 'GARRA_ARRIBA' : 'GARRA_ABAJO',
                    startedAt: timestamp,
                    score: Math.min(1, absAcc / Math.max(threshold * 2, 1))
                };
            }
        }

        const pulseActive = Boolean(this.activePulse && timestamp < this.activePulse.expiresAt);

        return {
            triggered,
            pulseActive,
            gesture: pulseActive ? this.activePulse.gesture : (this.pendingPulse ? `SHAKE_PENDING_${this.pendingPulse.direction}` : null),
            commandKey: pulseActive ? this.activePulse.commandKey : null,
            lockedOut: timestamp < this.lockoutUntil,
            score: pulseActive ? this.activePulse.score : (this.pendingPulse ? Number(this.pendingPulse.score.toFixed(2)) : 0)
        };
    }
}

export function evaluateShake({
    detector = null,
    motion = null,
    timestamp = 0,
    enabled = true,
    config = CONFIG
} = {}) {
    const instance = detector instanceof ShakeDetector ? detector : new ShakeDetector(config);
    return instance.update({ motion, timestamp, enabled, config });
}