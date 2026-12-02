import { CONFIG } from './config.js';

function getScreenAngleDeg() {
    try {
        if (screen?.orientation && typeof screen.orientation.angle === 'number') {
            return screen.orientation.angle;
        }
        if (typeof window.orientation === 'number') {
            return window.orientation;
        }
    } catch (_) {}
    return 0;
}

/**
 * Ajusta beta y gamma de forma básica según el ángulo de rotación de pantalla (0, 90, -90/270, 180).
 */
function normalizeOrientationForScreen(alpha, beta, gamma, screenAngleDeg) {
    if (alpha === null || beta === null || gamma === null) {
        return {
            alpha: typeof alpha === 'number' && Number.isFinite(alpha) ? alpha : null,
            beta: typeof beta === 'number' && Number.isFinite(beta) ? beta : null,
            gamma: typeof gamma === 'number' && Number.isFinite(gamma) ? gamma : null,
            screenAngle: screenAngleDeg
        };
    }

    const angle = ((screenAngleDeg % 360) + 360) % 360;
    let normBeta = beta;
    let normGamma = gamma;

    if (angle === 90) {
        normBeta = gamma;
        normGamma = -beta;
    } else if (angle === 270) {
        normBeta = -gamma;
        normGamma = beta;
    } else if (angle === 180) {
        normBeta = -beta;
        normGamma = -gamma;
    }

    return {
        alpha,
        beta: normBeta,
        gamma: normGamma,
        screenAngle: angle
    };
}

/**
 * Estima la aceleración lineal (sin gravedad) cuando event.acceleration es null
 * usando un filtro pasa-altas ligero sobre accelerationIncludingGravity.
 */
class GravityEstimator {
    constructor(alphaFilter = 0.82) {
        this.alpha = alphaFilter;
        this.gravity = { x: 0, y: 0, z: CONFIG.GRAVITY_MPS2 };
        this.initialized = false;
    }

    reset() {
        this.gravity = { x: 0, y: 0, z: CONFIG.GRAVITY_MPS2 };
        this.initialized = false;
    }

    estimateLinearAcceleration(accIncludingGravity) {
        if (
            !accIncludingGravity ||
            typeof accIncludingGravity.x !== 'number' ||
            typeof accIncludingGravity.y !== 'number' ||
            typeof accIncludingGravity.z !== 'number'
        ) {
            return null;
        }

        if (!Number.isFinite(accIncludingGravity.x) ||
            !Number.isFinite(accIncludingGravity.y) ||
            !Number.isFinite(accIncludingGravity.z)) {
            return null;
        }

        if (!this.initialized) {
            this.gravity = {
                x: accIncludingGravity.x,
                y: accIncludingGravity.y,
                z: accIncludingGravity.z
            };
            this.initialized = true;
            return { x: 0, y: 0, z: 0, estimated: true, reliable: true };
        }

        // Magnitud total: si hay sacudida brusca o caída libre prolongada, marcamos menor fiabilidad
        const mag = Math.hypot(accIncludingGravity.x, accIncludingGravity.y, accIncludingGravity.z);
        const reliable = Math.abs(mag - CONFIG.GRAVITY_MPS2) < 12;

        this.gravity.x = this.alpha * this.gravity.x + (1 - this.alpha) * accIncludingGravity.x;
        this.gravity.y = this.alpha * this.gravity.y + (1 - this.alpha) * accIncludingGravity.y;
        this.gravity.z = this.alpha * this.gravity.z + (1 - this.alpha) * accIncludingGravity.z;

        return {
            x: accIncludingGravity.x - this.gravity.x,
            y: accIncludingGravity.y - this.gravity.y,
            z: accIncludingGravity.z - this.gravity.z,
            estimated: true,
            reliable
        };
    }
}

/**
 * Proyecta un vector (x, y, z) del marco del dispositivo al eje vertical del mundo (Z mundial)
 * usando ángulos de Euler intrínsecos Z-X'-Y'' (alpha, beta, gamma en grados).
 */
export function projectToWorldVertical(vec, alphaDeg, betaDeg, gammaDeg) {
    if (
        !vec ||
        typeof vec.x !== 'number' ||
        typeof vec.y !== 'number' ||
        typeof vec.z !== 'number' ||
        typeof alphaDeg !== 'number' ||
        typeof betaDeg !== 'number' ||
        typeof gammaDeg !== 'number'
    ) {
        return null;
    }

    const deg2rad = Math.PI / 180;
    const a = alphaDeg * deg2rad;
    const b = betaDeg * deg2rad;
    const g = gammaDeg * deg2rad;

    const ca = Math.cos(a), sa = Math.sin(a);
    const cb = Math.cos(b), sb = Math.sin(b);
    const cg = Math.cos(g), sg = Math.sin(g);

    // Tercera fila de la matriz de rotación R = Rz(alpha) * Rx(beta) * Ry(gamma)
    // corresponde al componente a lo largo del eje vertical del mundo (Z_world)
    const r20 = -ca * sg + sa * sb * cg;
    const r21 = sa * sg + ca * sb * cg;
    const r22 = cb * cg;

    return vec.x * r20 + vec.y * r21 + vec.z * r22;
}

export class SensorManager {
    constructor({
        staleMs = CONFIG.STALE_SENSOR_MS,
        onReading = null,
        onStatusChange = null,
        onError = null
    } = {}) {
        this.staleMs = staleMs;
        this.onReading = onReading;
        this.onStatusChange = onStatusChange;
        this.onError = onError;

        this.active = false;
        this.gravityEstimator = new GravityEstimator();

        this.latestOrientation = {
            alpha: null,
            beta: null,
            gamma: null,
            screenAngle: 0,
            timestamp: 0,
            valid: false
        };

        this.latestMotion = {
            ax: null,
            ay: null,
            az: null,
            verticalAcc: null,
            isEstimated: false,
            motionReliable: false,
            timestamp: 0,
            valid: false
        };

        this._handleOrientation = this._handleOrientation.bind(this);
        this._handleMotion = this._handleMotion.bind(this);
        this._handleScreenChange = this._handleScreenChange.bind(this);
    }

    setStatus(status, message = '') {
        if (typeof this.onStatusChange === 'function') {
            this.onStatusChange(status, message);
        }
    }

    emitError(message) {
        if (typeof this.onError === 'function') {
            this.onError(new Error(message));
        }
    }

    checkEnvironmentSupport() {
        const isSecure = window.isSecureContext || location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
        const hasOrientation = typeof window.DeviceOrientationEvent !== 'undefined';
        const hasMotion = typeof window.DeviceMotionEvent !== 'undefined';

        return {
            isSecure,
            hasOrientation,
            hasMotion,
            needsOrientationPermission: hasOrientation && typeof DeviceOrientationEvent.requestPermission === 'function',
            needsMotionPermission: hasMotion && typeof DeviceMotionEvent.requestPermission === 'function'
        };
    }

    async start() {
        const env = this.checkEnvironmentSupport();

        if (!env.isSecure) {
            const msg = 'Los sensores inerciales requieren contexto seguro HTTPS.';
            this.setStatus('error', msg);
            this.emitError(msg);
            return false;
        }

        if (!env.hasOrientation && !env.hasMotion) {
            const msg = 'Este navegador o dispositivo no expone DeviceOrientationEvent ni DeviceMotionEvent.';
            this.setStatus('error', msg);
            this.emitError(msg);
            return false;
        }

        try {
            if (env.needsOrientationPermission) {
                const resOri = await DeviceOrientationEvent.requestPermission();
                if (resOri !== 'granted') {
                    const msg = 'Permiso de orientación (giroscopio/brújula) denegado por el usuario.';
                    this.setStatus('denied', msg);
                    this.emitError(msg);
                    return false;
                }
            }

            if (env.needsMotionPermission) {
                const resMot = await DeviceMotionEvent.requestPermission();
                if (resMot !== 'granted') {
                    const msg = 'Permiso de movimiento (acelerómetro) denegado por el usuario.';
                    this.setStatus('denied', msg);
                    this.emitError(msg);
                    return false;
                }
            }
        } catch (err) {
            const msg = err?.message || 'Error al solicitar permisos de sensores.';
            this.setStatus('error', msg);
            this.emitError(msg);
            return false;
        }

        this.stop(true);
        this.gravityEstimator.reset();
        this.active = true;

        if (env.hasOrientation) {
            window.addEventListener('deviceorientation', this._handleOrientation, { passive: true });
        }
        if (env.hasMotion) {
            window.addEventListener('devicemotion', this._handleMotion, { passive: true });
        }

        window.addEventListener('orientationchange', this._handleScreenChange, { passive: true });
        if (screen?.orientation && typeof screen.orientation.addEventListener === 'function') {
            screen.orientation.addEventListener('change', this._handleScreenChange);
        }

        this.setStatus('active', 'Sensores activos (esperando muestras en vivo).');
        return true;
    }

    stop(silent = false) {
        this.active = false;
        window.removeEventListener('deviceorientation', this._handleOrientation);
        window.removeEventListener('devicemotion', this._handleMotion);
        window.removeEventListener('orientationchange', this._handleScreenChange);

        if (screen?.orientation && typeof screen.orientation.removeEventListener === 'function') {
            screen.orientation.removeEventListener('change', this._handleScreenChange);
        }

        this.latestOrientation.valid = false;
        this.latestMotion.valid = false;

        if (!silent) {
            this.setStatus('inactive', 'Sensores detenidos y listeners retirados.');
        }
    }

    _handleScreenChange() {
        this.latestOrientation.screenAngle = getScreenAngleDeg();
    }

    _handleOrientation(event) {
        if (!this.active) return;
        const now = performance.now();
        const screenAngle = getScreenAngleDeg();

        const rawAlpha = typeof event.alpha === 'number' && Number.isFinite(event.alpha) ? event.alpha : null;
        const rawBeta = typeof event.beta === 'number' && Number.isFinite(event.beta) ? event.beta : null;
        const rawGamma = typeof event.gamma === 'number' && Number.isFinite(event.gamma) ? event.gamma : null;

        const norm = normalizeOrientationForScreen(rawAlpha, rawBeta, rawGamma, screenAngle);
        const valid = norm.beta !== null && norm.gamma !== null;

        this.latestOrientation = {
            alpha: norm.alpha,
            beta: norm.beta,
            gamma: norm.gamma,
            screenAngle: norm.screenAngle,
            timestamp: now,
            valid
        };

        this._publishSnapshot(now);
    }

    _handleMotion(event) {
        if (!this.active) return;
        const now = performance.now();

        let linearVec = null;
        let isEstimated = false;
        let reliable = false;

        const acc = event.acceleration;
        const hasDirectAcc =
            acc &&
            typeof acc.x === 'number' && Number.isFinite(acc.x) &&
            typeof acc.y === 'number' && Number.isFinite(acc.y) &&
            typeof acc.z === 'number' && Number.isFinite(acc.z);

        if (hasDirectAcc) {
            linearVec = { x: acc.x, y: acc.y, z: acc.z };
            isEstimated = false;
            reliable = true;
        } else {
            const est = this.gravityEstimator.estimateLinearAcceleration(event.accelerationIncludingGravity);
            if (est) {
                linearVec = { x: est.x, y: est.y, z: est.z };
                isEstimated = true;
                reliable = est.reliable;
            }
        }

        let verticalAcc = null;
        if (linearVec) {
            const oriStale = (now - this.latestOrientation.timestamp) > this.staleMs;
            const hasOri = this.latestOrientation.valid && !oriStale;

            if (hasOri) {
                verticalAcc = projectToWorldVertical(
                    linearVec,
                    this.latestOrientation.alpha ?? 0,
                    this.latestOrientation.beta,
                    this.latestOrientation.gamma
                );
            } else {
                // Respaldo conservador cuando no hay orientación válida reciente
                verticalAcc = linearVec.z;
            }
        }

        this.latestMotion = {
            ax: linearVec ? linearVec.x : null,
            ay: linearVec ? linearVec.y : null,
            az: linearVec ? linearVec.z : null,
            verticalAcc: typeof verticalAcc === 'number' && Number.isFinite(verticalAcc) ? verticalAcc : null,
            isEstimated,
            motionReliable: Boolean(linearVec && reliable),
            timestamp: now,
            valid: Boolean(linearVec)
        };

        this._publishSnapshot(now);
    }

    getSnapshot(now = performance.now()) {
        const oriAgeMs = this.latestOrientation.timestamp ? now - this.latestOrientation.timestamp : Infinity;
        const motAgeMs = this.latestMotion.timestamp ? now - this.latestMotion.timestamp : Infinity;

        const orientationFresh = this.active && this.latestOrientation.valid && oriAgeMs <= this.staleMs;
        const motionFresh = this.active && this.latestMotion.valid && motAgeMs <= this.staleMs;

        return {
            timestamp: now,
            active: this.active,
            orientationFresh,
            motionFresh,
            orientation: {
                ...this.latestOrientation,
                fresh: orientationFresh,
                ageMs: Number.isFinite(oriAgeMs) ? Math.round(oriAgeMs) : null
            },
            motion: {
                ...this.latestMotion,
                fresh: motionFresh,
                ageMs: Number.isFinite(motAgeMs) ? Math.round(motAgeMs) : null
            }
        };
    }

    _publishSnapshot(now) {
        if (typeof this.onReading === 'function') {
            this.onReading(this.getSnapshot(now));
        }
    }
}