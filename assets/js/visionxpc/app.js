import { CONFIG } from './config.js';
import { CameraManager } from './camera.js';
import { HandTracker } from './hand-tracker.js';
import { evaluateGestures, createNeutralCalibration, calibrateFromHands } from './gesture-engine.js';
import { CommandController, SYSTEM_STATES } from './command-controller.js';
import { ApiClient } from './api-client.js';
import { WsClient } from './ws-client.js';
import { UiManager } from './ui.js';

const elements = {
    badgeCamara: document.getElementById('badge-camara'),
    badgeWss: document.getElementById('badge-wss'),
    badgeApi: document.getElementById('badge-api'),
    badgeRds: document.getElementById('badge-rds'),
    badgeEstadoSistema: document.getElementById('badge-estado-sistema'),
    video: document.getElementById('cv-video'),
    canvas: document.getElementById('cv-canvas'),
    btnCamara: document.getElementById('btn-camara'),
    btnCalibrar: document.getElementById('btn-calibrar'),
    btnModoLocal: document.getElementById('btn-modo-local'),
    btnArmar: document.getElementById('btn-armar'),
    btnDetener: document.getElementById('btn-detener'),
    inputVehiculoId: document.getElementById('input-vehiculo-id'),
    btnAplicarVehiculo: document.getElementById('btn-aplicar-vehiculo'),
    uiGesto: document.getElementById('ui-gesto'),
    uiComando: document.getElementById('ui-comando'),
    uiHttp: document.getElementById('ui-http'),
    uiWssEvento: document.getElementById('ui-wss-evento'),
    movNombre: document.getElementById('mov-nombre'),
    movVehiculo: document.getElementById('mov-vehiculo'),
    movFecha: document.getElementById('mov-fecha'),
    movHora: document.getElementById('mov-hora'),
    uiConsola: document.getElementById('ui-consola'),
    btnLimpiarLog: document.getElementById('btn-limpiar-log')
};

const ui = new UiManager(elements);
const api = new ApiClient(CONFIG.API_BASE_URL, CONFIG.REQUEST_TIMEOUT_MS);
const ws = new WsClient(CONFIG.WS_BASE_URL);
const camera = new CameraManager(elements.video, elements.canvas);
const tracker = new HandTracker(camera);

let currentVehicleId = CONFIG.DEFAULT_VEHICLE_ID;
let calibration = createNeutralCalibration();
let latestHands = [];
let previousGesture = 'NEUTRAL';
let localMode = true;
let activeAbortController = null;
let wssRefreshTimer = null;

const controller = new CommandController({
    config: CONFIG,
    onStateChange: (snapshot) => {
        ui.setSystemState(snapshot);
    },
    onLog: ({ level, message, timestamp }) => {
        ui.appendLog(level, message, timestamp);
    },
    onDispatchCommand: async (dispatchPayload) => {
        const { simulated, commandKey, commandId, reason, isPriorityStop, epoch } = dispatchPayload;
        ui.setRequestedCommand(`${commandKey} (#${commandId})`);

        if (simulated) {
            ui.appendLog('INFO', `[SIMULACIÓN LOCAL] ${commandKey} (id=${commandId}) — ${reason}`);
            return;
        }

        if (activeAbortController && !isPriorityStop) {
            activeAbortController.abort();
        }
        const reqController = new AbortController();
        if (!isPriorityStop) {
            activeAbortController = reqController;
        }

        try {
            if (commandKey === 'DEMO') {
                const demoId = CONFIG.DEFAULT_DEMO_ID || commandId || 1;
                const resp = await api.request(`/vehiculos/${currentVehicleId}/ejecutar-demo`, {
                    method: 'POST',
                    body: { id_demo: Number(demoId), modo_exhibicion: false },
                    signal: reqController.signal
                });
                if (epoch !== controller.requestEpoch && !isPriorityStop) return;
                ui.setHttpStatus(`HTTP ${resp.status} OK (DEMO #${demoId})`, false);
                ui.setApiBadge('Disponible', 'success');
                ui.appendLog('INFO', `Demo #${demoId} solicitada -> HTTP ${resp.status}`);
                return;
            }

            const resp = await api.sendMoveCommand(currentVehicleId, commandId, 'CV Hand Landmarker', reqController.signal);
            if (epoch !== controller.requestEpoch && !isPriorityStop) {
                ui.appendLog('WARN', `Respuesta tardía ignorada para ${commandKey} tras cambio de estado/STOP.`);
                return;
            }
            ui.setHttpStatus(`HTTP ${resp.status} OK (${commandKey})`, false);
            ui.setApiBadge('Disponible', 'success');
            ui.appendLog('INFO', `REST aceptado: ${commandKey} (#${commandId}) -> HTTP ${resp.status}`);
        } catch (err) {
            if (epoch !== controller.requestEpoch && !isPriorityStop) return;
            ui.setHttpStatus(`Error: ${err.message}`, true);
            ui.setApiBadge('No disponible', 'danger');
            controller.handleFault(`Error REST en ${commandKey}: ${err.message}`, false);
        }
    }
});

function mapCatalogToKeys(comandos) {
    const mapped = { ...CONFIG.FALLBACK_COMMANDS };
    for (const cmd of comandos || []) {
        if (cmd.activo === false || cmd.activo === 0) continue;
        const nombre = String(cmd.nombre || '').toUpperCase().trim();
        const codigo = Number(cmd.codigo);
        const idCmd = Number(cmd.id_comando);
        if (!Number.isInteger(idCmd) || idCmd <= 0) continue;

        if (nombre.includes('ADELANTE') || nombre.includes('AVANZAR') || codigo === 2) mapped.ADELANTE = idCmd;
        else if (nombre.includes('ATRAS') || nombre.includes('RETROCEDER') || codigo === 1) mapped.ATRAS = idCmd;
        else if (nombre.includes('GIRO_IZQUIERDA') || nombre.includes('GIRAR_IZQUIERDA') || codigo === 3) mapped.GIRO_IZQUIERDA = idCmd;
        else if (nombre.includes('GIRO_DERECHA') || nombre.includes('GIRAR_DERECHA') || codigo === 4) mapped.GIRO_DERECHA = idCmd;
        else if (nombre.includes('ENCENDIDO') || codigo === 5) mapped.ENCENDIDO = idCmd;
        else if (nombre.includes('LUZ') || codigo === 7) mapped.LUZ = idCmd;
        else if (nombre.includes('SONIDO') || nombre.includes('CLAXON') || codigo === 8) mapped.SONIDO = idCmd;
        else if (nombre.includes('GARRA_ARRIBA') || nombre.includes('SUBIR_BRAZO') || codigo === 9) mapped.GARRA_ARRIBA = idCmd;
        else if (nombre.includes('GARRA_ABAJO') || nombre.includes('BAJAR_BRAZO') || codigo === 10) mapped.GARRA_ABAJO = idCmd;
        else if (nombre === 'DERECHA' || codigo === 11) mapped.DERECHA = idCmd;
        else if (nombre === 'IZQUIERDA' || codigo === 12) mapped.IZQUIERDA = idCmd;
        else if (nombre.includes('DETENER') || nombre.includes('APAGAR') || codigo === 13) mapped.DETENER = idCmd;
    }
    return mapped;
}

async function fetchLastExecutedState(vehicleId) {
    const id = Number(vehicleId);
    if (!Number.isInteger(id) || id <= 0) return;

    ui.setLastExecutedState({ vehicleId: id, stateData: null });

    try {
        const res = await api.getVehicleState(id);
        const payload = res.data || {};
        const listaEstados = payload.estado || payload.data || [];
        const objEstado = Array.isArray(listaEstados) ? listaEstados[0] : listaEstados;
        if (objEstado) {
            ui.setLastExecutedState({ vehicleId: id, stateData: objEstado });
        }
    } catch (err) {
        ui.appendLog('WARN', `No se pudo obtener el último estado del vehículo #${id}: ${err.message}`);
    }
}

async function syncVehicleCatalogAndHealth(vehicleId) {
    ui.setApiBadge('Comprobando', 'warning text-dark');
    ui.setRdsBadge('Sin verificar', 'secondary');

    try {
        await api.checkHealth();
        const res = await api.getVehicleCommands(vehicleId);
        const list = Array.isArray(res.data) ? res.data : (res.data?.comandos || []);
        controller.setCatalog(mapCatalogToKeys(list));
        ui.setApiBadge('Disponible', 'success');
        ui.appendLog('INFO', `Catálogo cargado para vehículo #${vehicleId} (${list.length} comandos).`);
    } catch (err) {
        ui.setApiBadge('No disponible', 'danger');
        ui.appendLog('WARN', `No se pudo consultar API AWS para vehículo #${vehicleId}: ${err.message}`);
    }

    await fetchLastExecutedState(vehicleId);
}

ws.onStatusChange = (status) => {
    ui.setWssBadge(status);
    if (status === 'desconectado' && controller.armed) {
        controller.handleFault('Conexión WSS perdida', false);
    }
};

ws.onEvent = (ev) => {
    ui.setLastWssEvent(ev);
    ui.appendLog('INFO', `Evento WSS recibido: ${JSON.stringify(ev.data)}`);
    if (wssRefreshTimer) clearTimeout(wssRefreshTimer);
    wssRefreshTimer = setTimeout(() => {
        fetchLastExecutedState(currentVehicleId);
    }, 300);
};

ws.onError = () => {
    ui.appendLog('WARN', 'Error en canal WebSocket (WSS).');
};

tracker.onFrameResult = ({ timestampMs, hands }) => {
    latestHands = hands;
    const evaluation = evaluateGestures({
        hands,
        calibration,
        config: CONFIG,
        previousGesture
    });
    previousGesture = evaluation.gesture;
    ui.setGestureTelemetry(evaluation.gesture, evaluation.heuristicScore);
    controller.update(evaluation, timestampMs);
};

tracker.onTrackerError = (err) => {
    ui.appendLog('ERROR', `Error en inferencia Hand Landmarker: ${err.message}`);
    controller.handleFault('Fallo en seguimiento de manos', true);
};

async function startCameraFlow() {
    elements.btnCamara.disabled = true;
    ui.setCameraBadge('Iniciando...', 'warning text-dark');
    try {
        await tracker.init();
        const dims = await camera.start();
        tracker.startLoop();
        controller.start();
        elements.btnCalibrar.disabled = false;
        elements.btnArmar.disabled = false;
        elements.btnCamara.innerHTML = '<i class="fas fa-video-slash me-1"></i>Cerrar Cámara';
        ui.setCameraBadge(`Activa (${dims.width}x${dims.height})`, 'success');
        ui.appendLog('INFO', `Cámara iniciada (${dims.width}x${dims.height}) con Hand Landmarker (2 manos).`);
    } catch (err) {
        camera.stop();
        tracker.stopLoop();
        ui.setCameraBadge('Error', 'danger');
        ui.setHttpStatus(`Cámara: ${err.message}`, true);
        ui.appendLog('ERROR', `No se pudo iniciar la cámara: ${err.message}`);
        controller.setState(SYSTEM_STATES.ERROR, err.message);
    } finally {
        elements.btnCamara.disabled = false;
    }
}

function stopCameraFlow(reason = 'Cámara cerrada por el operador') {
    controller.disarm(reason, true);
    tracker.stopLoop();
    camera.stop();
    latestHands = [];
    previousGesture = 'NEUTRAL';
    elements.btnCalibrar.disabled = true;
    elements.btnArmar.disabled = true;
    elements.btnCamara.innerHTML = '<i class="fas fa-video me-1"></i>Iniciar Cámara';
    ui.setCameraBadge('Apagada', 'secondary');
    ui.setGestureTelemetry('NEUTRAL', 0);
    ui.appendLog('INFO', reason);
}

elements.btnCamara?.addEventListener('click', () => {
    if (camera.active) {
        stopCameraFlow();
    } else {
        startCameraFlow();
    }
});

elements.btnCalibrar?.addEventListener('click', () => {
    if (!latestHands.length) {
        ui.appendLog('WARN', 'Coloca una o ambas manos frente a la cámara antes de calibrar.');
        return;
    }
    calibration = calibrateFromHands(latestHands, calibration);
    ui.appendLog('INFO', 'Centro neutral calibrado para las manos visibles.');
});

elements.btnModoLocal?.addEventListener('click', () => {
    localMode = !localMode;
    controller.setLocalMode(localMode);
    ui.setLocalModeButton(localMode);
    ui.appendLog('INFO', localMode ? 'Modo Local activado (sin envío remoto).' : 'Modo Local desactivado.');
});

elements.btnArmar?.addEventListener('click', () => {
    if (controller.armed) {
        controller.disarm('Desarmado manualmente por operador', true);
        ui.appendLog('INFO', 'Envío remoto desarmado.');
        return;
    }
    if (localMode) {
        localMode = false;
        controller.setLocalMode(false);
        ui.setLocalModeButton(false);
    }
    ws.connect(currentVehicleId);
    controller.arm();
});

elements.btnDetener?.addEventListener('click', () => {
    controller.triggerPriorityStop('Botón DETENER pulsado');
    ui.setRequestedCommand(`DETENER (#${controller.commandCatalog.DETENER || 13})`);
    ui.appendLog('WARN', 'DETENER prioritario ejecutado.');
});

elements.btnAplicarVehiculo?.addEventListener('click', async () => {
    const val = Number(elements.inputVehiculoId?.value);
    if (!Number.isInteger(val) || val <= 0) {
        ui.appendLog('WARN', 'Ingresa un ID de vehículo válido (entero positivo).');
        return;
    }
    controller.disarm('Cambio de vehículo por seguridad', true);
    currentVehicleId = val;
    await syncVehicleCatalogAndHealth(currentVehicleId);
    if (ws.shouldReconnect) {
        ws.connect(currentVehicleId);
    }
});

elements.btnLimpiarLog?.addEventListener('click', () => ui.clearLog());

document.addEventListener('visibilitychange', () => {
    if (document.hidden && controller.armed) {
        controller.disarm('Pestaña oculta -> desarme automático', true);
    }
});

window.addEventListener('beforeunload', () => {
    if (wssRefreshTimer) clearTimeout(wssRefreshTimer);
    ws.disconnect();
    tracker.stopLoop();
    camera.stop();
});

window.addEventListener('vehiculoAutorizadoListo', async (ev) => {
    const id = Number(ev.detail?.idVehiculo || window.VEHICULO_ID_AUTORIZADO);
    if (Number.isInteger(id) && id > 0 && id !== currentVehicleId) {
        currentVehicleId = id;
        await syncVehicleCatalogAndHealth(currentVehicleId);
    } else if (Number.isInteger(id) && id > 0) {
        await fetchLastExecutedState(currentVehicleId);
    }
});

// Estado inicial seguro: DESARMADO + MODO LOCAL
ui.setLocalModeButton(true);
ui.setSystemState({ state: SYSTEM_STATES.DESARMADO, mode: 'LOCAL', armed: false });
ui.appendLog('INFO', 'Aplicación CV inicializada en estado DESARMADO y Modo Local.');
syncVehicleCatalogAndHealth(currentVehicleId);