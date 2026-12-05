export const CONFIG = Object.freeze({
    WS_BASE_URL: 'wss://ultra-silver-unblessed.ngrok-free.dev',
    DEFAULT_VEHICLE_ID: 1,
    WS_RECONNECT_BASE_MS: 2000,
    WS_RECONNECT_MAX_MS: 15000,
    WS_MAX_RECONNECT_ATTEMPTS: 12,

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
    })
});