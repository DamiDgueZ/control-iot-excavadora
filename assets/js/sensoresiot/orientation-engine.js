import { CONFIG } from './config.js';

/**
 * Normaliza un ángulo en grados al rango [-180, 180).
 */
export function normalizeAngle180(deg) {
    if (typeof deg !== 'number' || !Number.isFinite(deg)) {
        return null;
    }
    let angle = ((deg + 180) % 360 + 360) % 360 - 180;
    if (angle === 180) angle = -180;
    return angle;
}

/**
 * Diferencia angular circular mínima (target - base) en [-180, 180).
 * Ideal para alpha (0..360) al cruzar 359° <-> 0°.
 */
export function circularDiffDeg(targetDeg, baseDeg) {
    if (
        typeof targetDeg !== 'number' || !Number.isFinite(targetDeg) ||
        typeof baseDeg !== 'number' || !Number.isFinite(baseDeg)
    ) {
        return null;
    }
    const rawDiff = targetDeg - baseDeg;
    return normalizeAngle180(rawDiff);
}

export function createNeutralOrientationCalibration() {
    return {
        alpha: null,
        beta: 0,
        gamma: 0,
        calibrated: false
    };
}

export function calibrateOrientation(orientation, previous = createNeutralOrientationCalibration()) {
    if (!orientation || typeof orientation.beta !== 'number' || typeof orientation.gamma !== 'number') {
        return { ...previous };
    }
    if (!Number.isFinite(orientation.beta) || !Number.isFinite(orientation.gamma)) {
        return { ...previous };
    }

    return {
        alpha: typeof orientation.alpha === 'number' && Number.isFinite(orientation.alpha)
            ? ((orientation.alpha % 360) + 360) % 360
            : null,
        beta: orientation.beta,
        gamma: orientation.gamma,
        calibrated: true
    };
}

/**
 * Evalúa inclinaciones (beta, gamma) y rotación horizontal (alpha) relativas a la calibración.
 * Devuelve un candidato de movimiento sin tocar DOM ni red.
 *
 * Mapeo según práctica:
 * - Beta relativo: inclinación hacia adelante -> ADELANTE | hacia atrás -> ATRAS
 * - Gamma relativo: inclinación lateral -> GIRO_IZQUIERDA / GIRO_DERECHA (orugas)
 * - Alpha relativo: rotación horizontal -> IZQUIERDA / DERECHA (cabina)
 */
export function evaluateOrientation({
    orientation = null,
    calibration = createNeutralOrientationCalibration(),
    config = CONFIG,
    previousGesture = 'NEUTRAL',
    suspended = false
} = {}) {
    if (suspended) {
        return {
            gesture: 'SUSPENDED_BY_SHAKE',
            commandKey: null,
            active: false,
            conflict: false,
            isNeutral: true,
            score: 0,
            deltas: { dAlpha: null, dBeta: null, dGamma: null }
        };
    }

    if (!orientation || typeof orientation.beta !== 'number' || typeof orientation.gamma !== 'number') {
        return {
            gesture: 'INVALID_ORIENTATION',
            commandKey: 'DETENER',
            active: false,
            conflict: true,
            isNeutral: false,
            score: 0,
            deltas: { dAlpha: null, dBeta: null, dGamma: null }
        };
    }

    if (!Number.isFinite(orientation.beta) || !Number.isFinite(orientation.gamma)) {
        return {
            gesture: 'INVALID_ORIENTATION',
            commandKey: 'DETENER',
            active: false,
            conflict: true,
            isNeutral: false,
            score: 0,
            deltas: { dAlpha: null, dBeta: null, dGamma: null }
        };
    }

    const baseBeta = typeof calibration?.beta === 'number' && Number.isFinite(calibration.beta) ? calibration.beta : 0;
    const baseGamma = typeof calibration?.gamma === 'number' && Number.isFinite(calibration.gamma) ? calibration.gamma : 0;

    const dBeta = orientation.beta - baseBeta;
    const dGamma = orientation.gamma - baseGamma;

    const hasAlpha =
        typeof orientation.alpha === 'number' && Number.isFinite(orientation.alpha) &&
        typeof calibration?.alpha === 'number' && Number.isFinite(calibration.alpha);

    const dAlpha = hasAlpha ? circularDiffDeg(orientation.alpha, calibration.alpha) : null;

    const deadzoneTracks = config.DEADZONE_TRACKS_DEG ?? 10;
    const deadzoneCabin = config.DEADZONE_CABIN_DEG ?? 15;
    const hysteresis = config.HYSTERESIS_DEG ?? 3;

    const enterBeta = deadzoneTracks;
    const exitBeta = Math.max(2, deadzoneTracks - hysteresis);

    const enterGamma = deadzoneTracks;
    const exitGamma = Math.max(2, deadzoneTracks - hysteresis);

    const enterAlpha = deadzoneCabin;
    const exitAlpha = Math.max(3, deadzoneCabin - hysteresis);

    const isBetaActiveGesture = previousGesture === 'PITCH_FORWARD' || previousGesture === 'PITCH_BACKWARD';
    const isGammaActiveGesture = previousGesture === 'ROLL_LEFT' || previousGesture === 'ROLL_RIGHT';
    const isAlphaActiveGesture = previousGesture === 'YAW_LEFT' || previousGesture === 'YAW_RIGHT';

    const betaThresh = isBetaActiveGesture ? exitBeta : enterBeta;
    const gammaThresh = isGammaActiveGesture ? exitGamma : enterGamma;
    const alphaThresh = isAlphaActiveGesture ? exitAlpha : enterAlpha;

    const candidates = [];

    if (Math.abs(dBeta) >= betaThresh) {
        // Beta decrece al inclinar la parte superior del teléfono hacia adelante (en postura vertical estándar)
        const forward = dBeta < 0;
        candidates.push({
            axis: 'beta',
            gesture: forward ? 'PITCH_FORWARD' : 'PITCH_BACKWARD',
            commandKey: forward ? 'ADELANTE' : 'ATRAS',
            magnitude: Math.abs(dBeta),
            normScore: Math.min(1, Math.abs(dBeta) / Math.max(enterBeta * 2.5, 1))
        });
    }

    if (Math.abs(dGamma) >= gammaThresh) {
        // Gamma negativo = inclinación izquierda; positivo = inclinación derecha
        const left = dGamma < 0;
        candidates.push({
            axis: 'gamma',
            gesture: left ? 'ROLL_LEFT' : 'ROLL_RIGHT',
            commandKey: left ? 'GIRO_IZQUIERDA' : 'GIRO_DERECHA',
            magnitude: Math.abs(dGamma),
            normScore: Math.min(1, Math.abs(dGamma) / Math.max(enterGamma * 2.5, 1))
        });
    }

    if (typeof dAlpha === 'number' && Math.abs(dAlpha) >= alphaThresh) {
        const left = dAlpha < 0;
        candidates.push({
            axis: 'alpha',
            gesture: left ? 'YAW_LEFT' : 'YAW_RIGHT',
            commandKey: left ? 'IZQUIERDA' : 'DERECHA',
            magnitude: Math.abs(dAlpha),
            normScore: Math.min(1, Math.abs(dAlpha) / Math.max(enterAlpha * 2.5, 1))
        });
    }

    if (candidates.length === 0) {
        return {
            gesture: 'NEUTRAL',
            commandKey: 'DETENER',
            active: false,
            conflict: false,
            isNeutral: true,
            score: 1,
            deltas: { dAlpha, dBeta, dGamma }
        };
    }

    // Si hay más de un eje superando su umbral simultáneamente, evitamos conflicto ambiguo con DETENER
    if (candidates.length > 1) {
        candidates.sort((a, b) => b.normScore - a.normScore);
        const gap = candidates[0].normScore - candidates[1].normScore;
        if (gap < 0.15) {
            return {
                gesture: 'AXIS_CONFLICT',
                commandKey: 'DETENER',
                active: false,
                conflict: true,
                isNeutral: false,
                score: 0,
                deltas: { dAlpha, dBeta, dGamma }
            };
        }
    }

    const winner = candidates[0];
    return {
        gesture: winner.gesture,
        commandKey: winner.commandKey,
        active: true,
        conflict: false,
        isNeutral: false,
        score: Number(winner.normScore.toFixed(2)),
        deltas: { dAlpha, dBeta, dGamma }
    };
}