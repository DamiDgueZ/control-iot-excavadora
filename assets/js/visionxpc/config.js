export const CONFIG = Object.freeze({
    API_BASE_URL: 'https://ultra-silver-unblessed.ngrok-free.dev',
    WS_BASE_URL: 'wss://ultra-silver-unblessed.ngrok-free.dev',
    DEFAULT_VEHICLE_ID: 1,
    DEFAULT_DEMO_ID: 1,
    REQUEST_TIMEOUT_MS: 7000,
    WS_RECONNECT_BASE_MS: 2000,
    WS_RECONNECT_MAX_MS: 15000,
    WS_MAX_RECONNECT_ATTEMPTS: 8,

    // Tiempos y umbrales ajustables del motor de gestos y arbitraje
    GESTURE_HOLD_MS: 220,
    LOSS_GRACE_MS: 220,
    DEADZONE_XY: 0.20,
    HYSTERESIS_MARGIN: 0.06,
    FINGER_EXTENDED_ANGLE: 135,
    FINGER_FLEXED_ANGLE: 128,

    // Códigos de respaldo alineados con el catálogo del vehículo
    FALLBACK_COMMANDS: Object.freeze({
        ATRAS: 1,
        ADELANTE: 2,
        GIRO_IZQUIERDA: 3,
        GIRO_DERECHA: 4,
        ENCENDIDO: 5,
        LUZ: 7,
        SONIDO: 8,
        GARRA_ARRIBA: 9,
        GARRA_ABAJO: 10,
        DERECHA: 11,
        IZQUIERDA: 12,
        DETENER: 13,
        DEMO: 1
    }),

    // Correspondencia de gestos:
    // - Palma abierta = DETENER
    // - Índice apuntando (Mano Izq = desplazamiento, Mano Der = garra/rotación)
    // - 2 dedos (índice + medio) = SONIDO
    // - Rock / cuernitos Mano Izquierda = DEMO
    // - Rock / cuernitos Mano Derecha = LUZ
    GESTURE_TO_KEY: Object.freeze({
        OPEN_PALM_STOP: 'DETENER',
        LEFT_INDEX_UP: 'ADELANTE',
        LEFT_INDEX_DOWN: 'ATRAS',
        LEFT_INDEX_LEFT: 'GIRO_IZQUIERDA',
        LEFT_INDEX_RIGHT: 'GIRO_DERECHA',
        RIGHT_INDEX_UP: 'GARRA_ARRIBA',
        RIGHT_INDEX_DOWN: 'GARRA_ABAJO',
        RIGHT_INDEX_LEFT: 'IZQUIERDA',
        RIGHT_INDEX_RIGHT: 'DERECHA',
        TWO_FINGERS_SOUND: 'SONIDO',
        LEFT_HORNS_DEMO: 'DEMO',
        RIGHT_HORNS_LIGHT: 'LUZ'
    })
});