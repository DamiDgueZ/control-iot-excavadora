export const CONFIG = Object.freeze({
    WS_BASE_URL: 'wss://ultra-silver-unblessed.ngrok-free.dev',
    API_BASE_URL: 'https://ultra-silver-unblessed.ngrok-free.dev',
    DEFAULT_VEHICLE_ID: 1,
    WS_RECONNECT_BASE_MS: 2000,
    WS_RECONNECT_MAX_MS: 15000,
    WS_MAX_RECONNECT_ATTEMPTS: 12,

    DEFAULT_MODE: 'DEMO', // 'DEMO' (local) | 'REAL' (requiere armado + WSS)
    DUPLICATE_WINDOW_MS: 250,
    STALE_EVENT_MAX_AGE_MS: 10000,
    MAX_COMMAND_DURATION_MS: 15000,

    COMMANDS: Object.freeze({
        1: 'ATRAS',
        2: 'ADELANTE',
        3: 'GIRO_IZQUIERDA',
        4: 'GIRO_DERECHA',
        5: 'ENCENDIDO',
        6: 'VELOCIDAD',
        7: 'LUZ',
        8: 'SONIDO',
        9: 'GARRA_ARRIBA',
        10: 'GARRA_ABAJO',
        11: 'DERECHA',
        12: 'IZQUIERDA',
        13: 'DETENER'
    }),

    KINEMATICS: Object.freeze({
        trackGauge: 1.88,         // Separación entre orugas izquierda y derecha (m)
        linearSpeed: 2.6,         // Velocidad lineal base (m/s)
        yawSpeed: 1.25,           // Velocidad angular de giro (rad/s)
        turretSpeed: 1.15,        // Velocidad de rotación de plataforma (rad/s)
        boomSpeed: 0.75,          // Velocidad de brazo principal (rad/s)
        stickSpeed: 0.85,         // Velocidad de brazo secundario / balancín (rad/s)
        bucketSpeed: 0.95,        // Velocidad de cucharón / garra (rad/s)
        limits: Object.freeze({
            turretYaw: Object.freeze({ min: -Math.PI * 0.85, max: Math.PI * 0.85 }),
            boomPitch: Object.freeze({ min: -0.55, max: 0.72 }),
            stickPitch: Object.freeze({ min: -0.65, max: 0.85 }),
            bucketPitch: Object.freeze({ min: -0.75, max: 0.75 })
        })
    })
});