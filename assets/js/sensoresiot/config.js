export const CONFIG = Object.freeze({
    // Endpoints base del backend en AWS
    API_BASE_URL: 'https://ultra-silver-unblessed.ngrok-free.dev',
    WS_BASE_URL: 'wss://ultra-silver-unblessed.ngrok-free.dev',

    // Vehículo por defecto (editable desde la interfaz)
    DEFAULT_VEHICLE_ID: 1,

    // Tiempos de red y frescura de sensores (ms)
    REQUEST_TIMEOUT_MS: 6000,
    STALE_SENSOR_MS: 1200,
    GESTURE_HOLD_MS: 200,

    // Zonas muertas e histéresis ampliadas para sostener posturas con mayor comodidad
    DEADZONE_TRACKS_DEG: 12,   // Beta (adelante/atrás) y Gamma (giro orugas)
    DEADZONE_CABIN_DEG: 18,    // Alpha (giro cabina)
    HYSTERESIS_DEG: 6.5,       // Margen amplio para evitar cortes por micro-movimientos al sostener
    AXIS_CONFLICT_MARGIN_DEG: 8,

    // Detección de sacudida vertical más cómoda (garra / pala)
    SHAKE_THRESHOLD_MPS2: 3.8,
    SHAKE_MIN_WINDOW_MS: 90,
    SHAKE_MAX_WINDOW_MS: 420,
    SHAKE_LOCKOUT_MS: 800,
    SHAKE_PULSE_MS: 650,

    // Mapeo de respaldo compatible con el catálogo del vehículo
    FALLBACK_COMMANDS: Object.freeze({
        ATRAS: 1,
        ADELANTE: 2,
        GIRO_IZQUIERDA: 3,
        GIRO_DERECHA: 4,
        LUZ: 7,
        SONIDO: 8,
        GARRA_ARRIBA: 9,
        GARRA_ABAJO: 10,
        DERECHA: 11,
        IZQUIERDA: 12,
        DETENER: 13
    })
});