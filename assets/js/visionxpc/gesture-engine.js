import { CONFIG } from './config.js';

function dist2D(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
}

function angleBetween(a, b, c) {
    const v1x = a.x - b.x;
    const v1y = a.y - b.y;
    const v2x = c.x - b.x;
    const v2y = c.y - b.y;
    const mag1 = Math.hypot(v1x, v1y);
    const mag2 = Math.hypot(v2x, v2y);
    if (mag1 === 0 || mag2 === 0) return 180;
    const cosTheta = Math.min(1, Math.max(-1, (v1x * v2x + v1y * v2y) / (mag1 * mag2)));
    return (Math.acos(cosTheta) * 180) / Math.PI;
}

/**
 * Extrae métricas geométricas normalizadas de una mano (21 landmarks).
 * Puntos clave: 0 muñeca, 4 pulgar, 5..8 índice, 9..12 medio, 13..16 anular, 17..20 meñique.
 */
export function extractHandMetrics(landmarks, config = CONFIG) {
    if (!Array.isArray(landmarks) || landmarks.length < 21) {
        return null;
    }

    const wrist = landmarks[0];
    const indexMcp = landmarks[5];
    const indexTip = landmarks[8];
    const middleMcp = landmarks[9];

    const palmLength = Math.max(dist2D(wrist, middleMcp), 1e-4);

    // Vector normalizado 0 -> 9 (orientación de palma)
    const vx = (middleMcp.x - wrist.x) / palmLength;
    const vy = (middleMcp.y - wrist.y) / palmLength;

    // Vector normalizado del dedo índice (5 -> 8) para dirección al apuntar
    const indexLen = Math.max(dist2D(indexMcp, indexTip), 1e-4);
    const ix = (indexTip.x - indexMcp.x) / indexLen;
    const iy = (indexTip.y - indexMcp.y) / indexLen;

    // Ángulos PIP de los 4 dedos largos
    const indexAngle = angleBetween(landmarks[5], landmarks[6], landmarks[8]);
    const middleAngle = angleBetween(landmarks[9], landmarks[10], landmarks[12]);
    const ringAngle = angleBetween(landmarks[13], landmarks[14], landmarks[16]);
    const pinkyAngle = angleBetween(landmarks[17], landmarks[18], landmarks[20]);

    const extAngle = config.FINGER_EXTENDED_ANGLE ?? 135;
    const flexAngle = config.FINGER_FLEXED_ANGLE ?? 128;

    const indexExtended = indexAngle >= extAngle && dist2D(wrist, indexTip) > dist2D(wrist, landmarks[5]) * 0.95;
    const middleExtended = middleAngle >= extAngle && dist2D(wrist, landmarks[12]) > dist2D(wrist, landmarks[9]) * 0.95;
    const ringExtended = ringAngle >= extAngle && dist2D(wrist, landmarks[16]) > dist2D(wrist, landmarks[13]) * 0.95;
    const pinkyExtended = pinkyAngle >= extAngle && dist2D(wrist, landmarks[20]) > dist2D(wrist, landmarks[17]) * 0.95;

    const indexFlexed = indexAngle <= flexAngle || !indexExtended;
    const middleFlexed = middleAngle <= flexAngle || !middleExtended;
    const ringFlexed = ringAngle <= flexAngle || !ringExtended;
    const pinkyFlexed = pinkyAngle <= flexAngle || !pinkyExtended;

    const extendedCount = [indexExtended, middleExtended, ringExtended, pinkyExtended].filter(Boolean).length;
    const flexedCount = [indexFlexed, middleFlexed, ringFlexed, pinkyFlexed].filter(Boolean).length;

    const pinchRatio = dist2D(landmarks[4], indexTip) / palmLength;

    return {
        palmLength,
        vx,
        vy,
        ix,
        iy,
        indexAngle,
        middleAngle,
        ringAngle,
        pinkyAngle,
        indexExtended,
        middleExtended,
        ringExtended,
        pinkyExtended,
        indexFlexed,
        middleFlexed,
        ringFlexed,
        pinkyFlexed,
        extendedCount,
        flexedCount,
        pinchRatio
    };
}

export function createNeutralCalibration() {
    return {
        Left: { ix: 0, iy: -1 },
        Right: { ix: 0, iy: -1 }
    };
}

export function calibrateFromHands(hands, currentCalibration = createNeutralCalibration()) {
    const next = {
        Left: { ...currentCalibration.Left },
        Right: { ...currentCalibration.Right }
    };
    for (const h of hands) {
        const metrics = extractHandMetrics(h.landmarks);
        if (!metrics) continue;
        if (h.hand === 'Left' || h.hand === 'Right') {
            next[h.hand] = { ix: metrics.ix, iy: metrics.iy };
        }
    }
    return next;
}

/**
 * Función pura del motor de gestos.
 * Reglas:
 * - Palma abierta (4 dedos largos extendidos) -> DETENER prioritario.
 * - Puño cerrado -> NEUTRAL (reposo).
 * - Rock / cuernitos (índice + meñique extendidos; medio + anular doblados):
 *     * Mano Izquierda -> DEMO
 *     * Mano Derecha -> LUZ
 * - 2 dedos (índice + medio extendidos; anular + meñique doblados) -> SONIDO.
 * - Solo índice extendido -> dirección arriba/abajo/izquierda/derecha según mano (Izq = vehículo, Der = garra).
 */
export function evaluateGestures({
    hands = [],
    calibration = createNeutralCalibration(),
    config = CONFIG,
    previousGesture = 'NEUTRAL'
}) {
    if (!Array.isArray(hands) || hands.length === 0) {
        return {
            gesture: 'NO_HANDS',
            commandKey: null,
            ambiguous: false,
            heuristicScore: 0,
            details: { left: null, right: null }
        };
    }

    const leftHands = hands.filter(h => h.hand === 'Left');
    const rightHands = hands.filter(h => h.hand === 'Right');

    if (leftHands.length > 1 || rightHands.length > 1 || hands.some(h => h.hand !== 'Left' && h.hand !== 'Right')) {
        return {
            gesture: 'AMBIGUOUS',
            commandKey: 'DETENER',
            ambiguous: true,
            heuristicScore: 0,
            details: { left: null, right: null }
        };
    }

    const leftMetrics = leftHands[0] ? extractHandMetrics(leftHands[0].landmarks, config) : null;
    const rightMetrics = rightHands[0] ? extractHandMetrics(rightHands[0].landmarks, config) : null;

    const leftCandidate = leftMetrics
        ? classifySingleHand('Left', leftMetrics, calibration.Left, config, previousGesture)
        : { gesture: 'NEUTRAL', score: 0, ambiguous: false };

    const rightCandidate = rightMetrics
        ? classifySingleHand('Right', rightMetrics, calibration.Right, config, previousGesture)
        : { gesture: 'NEUTRAL', score: 0, ambiguous: false };

    // Prioridad máxima: si cualquiera de las dos manos muestra palma abierta -> DETENER inmediato
    if (leftCandidate.gesture === 'OPEN_PALM_STOP' || rightCandidate.gesture === 'OPEN_PALM_STOP') {
        const stopScore = Math.max(
            leftCandidate.gesture === 'OPEN_PALM_STOP' ? leftCandidate.score : 0,
            rightCandidate.gesture === 'OPEN_PALM_STOP' ? rightCandidate.score : 0
        );
        return {
            gesture: 'OPEN_PALM_STOP',
            commandKey: 'DETENER',
            ambiguous: false,
            heuristicScore: Number(stopScore.toFixed(2)),
            details: { left: leftMetrics, right: rightMetrics }
        };
    }

    if (leftCandidate.ambiguous || rightCandidate.ambiguous) {
        return {
            gesture: 'AMBIGUOUS',
            commandKey: 'DETENER',
            ambiguous: true,
            heuristicScore: 0,
            details: { left: leftMetrics, right: rightMetrics }
        };
    }

    const leftActive = leftCandidate.gesture !== 'NEUTRAL';
    const rightActive = rightCandidate.gesture !== 'NEUTRAL';

    if (leftActive && rightActive) {
        return {
            gesture: 'CONFLICT_BOTH_ACTIVE',
            commandKey: 'DETENER',
            ambiguous: true,
            heuristicScore: 0,
            details: { left: leftMetrics, right: rightMetrics }
        };
    }

    const chosen = leftActive ? leftCandidate : (rightActive ? rightCandidate : { gesture: 'NEUTRAL', score: 1 });
    const commandKey = config.GESTURE_TO_KEY[chosen.gesture] || null;

    return {
        gesture: chosen.gesture,
        commandKey,
        ambiguous: false,
        heuristicScore: Number((chosen.score || 0).toFixed(2)),
        details: { left: leftMetrics, right: rightMetrics }
    };
}

function classifySingleHand(handSide, metrics, _ref, config, previousGesture) {
    // 1. Palma abierta (los 4 dedos largos extendidos) -> DETENER
    if (metrics.extendedCount === 4) {
        return { gesture: 'OPEN_PALM_STOP', score: 0.95, ambiguous: false };
    }

    // 2. Puño cerrado (los 4 dedos largos doblados) -> NEUTRAL (descanso)
    if (metrics.flexedCount === 4) {
        return { gesture: 'NEUTRAL', score: 0.92, ambiguous: false };
    }

    // 3. Rock / cuernitos (índice + meñique extendidos, medio + anular doblados)
    // Mano izquierda -> DEMO | Mano derecha -> LUZ
    if (metrics.indexExtended && metrics.pinkyExtended && metrics.middleFlexed && metrics.ringFlexed) {
        return handSide === 'Left'
            ? { gesture: 'LEFT_HORNS_DEMO', score: 0.92, ambiguous: false }
            : { gesture: 'RIGHT_HORNS_LIGHT', score: 0.92, ambiguous: false };
    }

    // 4. Dos dedos (índice + medio extendidos, anular + meñique doblados) -> SONIDO
    if (metrics.indexExtended && metrics.middleExtended && metrics.ringFlexed && metrics.pinkyFlexed) {
        return { gesture: 'TWO_FINGERS_SOUND', score: 0.90, ambiguous: false };
    }

    // 5. Solo dedo índice extendido (medio, anular y meñique doblados) -> dirección 4 ejes
    if (metrics.indexExtended && metrics.middleFlexed && metrics.ringFlexed && metrics.pinkyFlexed) {
        return classifyIndexDirection(handSide, metrics, config, previousGesture);
    }

    // Posturas intermedias o no definidas -> ambigüedad (controlada por 220 ms en command-controller)
    return { gesture: 'AMBIGUOUS', score: 0, ambiguous: true };
}

function classifyIndexDirection(handSide, metrics, config, previousGesture) {
    const dirX = -metrics.ix;
    const dirY = metrics.iy;

    const prefix = handSide === 'Left' ? 'LEFT_INDEX_' : 'RIGHT_INDEX_';
    const isSameFamily = previousGesture.startsWith(prefix);

    const enterThreshold = config.DEADZONE_XY ?? 0.20;
    const exitThreshold = Math.max(0.08, enterThreshold - (config.HYSTERESIS_MARGIN ?? 0.06));
    const threshold = isSameFamily ? exitThreshold : enterThreshold;

    const absX = Math.abs(dirX);
    const absY = Math.abs(dirY);

    if (absX < threshold && absY < threshold) {
        return { gesture: 'NEUTRAL', score: 0.8, ambiguous: false };
    }

    if (Math.abs(absX - absY) < 0.04 && absX > enterThreshold && absY > enterThreshold) {
        return { gesture: 'AMBIGUOUS', score: 0, ambiguous: true };
    }

    if (absY >= absX) {
        const dir = dirY < 0 ? 'UP' : 'DOWN';
        return {
            gesture: `${prefix}${dir}`,
            score: Math.min(1, absY),
            ambiguous: false
        };
    }

    const dir = dirX < 0 ? 'LEFT' : 'RIGHT';
    return {
        gesture: `${prefix}${dir}`,
        score: Math.min(1, absX),
        ambiguous: false
    };
}