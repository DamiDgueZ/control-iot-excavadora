import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CONFIG } from './config.js';
import { WsClient } from './ws-client.js';
import { ExcavatorModel } from './excavator-model.js';

const container = document.getElementById('scene-container');
const badgeWs = document.getElementById('badge-ws');
const badgeCmd = document.getElementById('badge-cmd');
const badgeMode = document.getElementById('badge-mode');
const badgeArm = document.getElementById('badge-arm');
const badgeFps = document.getElementById('badge-fps');
const badgeLatency = document.getElementById('badge-latency');
const badgePose = document.getElementById('badge-pose');
const logPanel = document.getElementById('log-panel');
const logList = document.getElementById('log-list');

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0d1117);
scene.fog = new THREE.FogExp2(0x0d1117, 0.02);

function getViewportSize() {
    const width = container?.clientWidth || window.innerWidth;
    const height = container?.clientHeight || Math.max(window.innerHeight - 135, 420);
    return { width, height };
}

const initialSize = getViewportSize();
const camera = new THREE.PerspectiveCamera(45, initialSize.width / initialSize.height, 0.1, 140);
const defaultCamOffset = new THREE.Vector3(6.2, 4.4, 7.2);
const modelCenterOffset = new THREE.Vector3(0, 1.3, 0.25);

camera.position.copy(modelCenterOffset).add(defaultCamOffset);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(initialSize.width, initialSize.height);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.domElement.style.display = 'block';
renderer.domElement.style.width = '100%';
renderer.domElement.style.height = '100%';
container.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.maxPolarAngle = Math.PI / 2 - 0.04;
controls.target.copy(modelCenterOffset);
controls.update();

// Iluminación y zona de trabajo
scene.add(new THREE.HemisphereLight(0x8bb8e8, 0x1c2128, 0.85));

const keyLight = new THREE.DirectionalLight(0xfff8e7, 1.55);
keyLight.position.set(9, 15, 11);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.near = 2;
keyLight.shadow.camera.far = 45;
const d = 16;
keyLight.shadow.camera.left = -d;
keyLight.shadow.camera.right = d;
keyLight.shadow.camera.top = d;
keyLight.shadow.camera.bottom = -d;
keyLight.shadow.bias = -0.0005;
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0x58a6ff, 0.45);
rimLight.position.set(-10, 7, -9);
scene.add(rimLight);

const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(80, 80),
    new THREE.MeshStandardMaterial({ color: 0x131820, roughness: 0.88, metalness: 0.08 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const grid = new THREE.GridHelper(40, 40, 0x3b434d, 0x20262e);
grid.position.y = 0.01;
scene.add(grid);

const excavator = new ExcavatorModel();
scene.add(excavator.root);

// Estado de control, seguridad y sincronización
let operationMode = CONFIG.DEFAULT_MODE; // 'DEMO' | 'REAL'
let isArmed = false; // En REAL inicia desarmado por defecto
let wsConnected = false;
let activeCommand = 13;
let commandRemainingSec = 0;
let lightOn = false;
const prevExcavatorPos = excavator.root.position.clone();

function resizeRendererToContainer() {
    const { width, height } = getViewportSize();
    if (width <= 0 || height <= 0) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
}

function centerCameraOnExcavator() {
    const focusTarget = excavator.root.position.clone().add(modelCenterOffset);
    controls.target.copy(focusTarget);
    camera.position.copy(focusTarget).add(defaultCamOffset);
    controls.update();
}

function pushLog(text) {
    if (!logList) return;
    const item = document.createElement('li');
    const hora = new Date().toLocaleTimeString('es-MX', { hour12: false });
    item.textContent = `[${hora}] ${text}`;
    logList.prepend(item);
    while (logList.children.length > 40) {
        logList.removeChild(logList.lastChild);
    }
}

function updateSecurityUi() {
    if (badgeMode) {
        badgeMode.textContent = `MODO: ${operationMode}`;
        badgeMode.className = operationMode === 'REAL'
            ? 'badge bg-warning text-dark font-monospace'
            : 'badge bg-info text-dark font-monospace';
    }
    if (badgeArm) {
        badgeArm.textContent = isArmed ? 'ARMADO' : 'DESARMADO';
        badgeArm.className = isArmed
            ? 'badge bg-success font-monospace'
            : 'badge bg-secondary font-monospace';
    }
    const btnToggleMode = document.getElementById('btn-toggle-mode');
    if (btnToggleMode) {
        btnToggleMode.textContent = operationMode === 'DEMO' ? 'Cambiar a REAL' : 'Cambiar a DEMO';
    }
    const btnToggleArm = document.getElementById('btn-toggle-arm');
    if (btnToggleArm) {
        btnToggleArm.disabled = operationMode !== 'REAL' || !wsConnected;
        btnToggleArm.textContent = isArmed ? 'Desarmar' : 'Armar REAL';
    }
}

function disarmAndStop(reason = 'STOP') {
    isArmed = false;
    activeCommand = 13;
    commandRemainingSec = 0;
    if (badgeCmd) badgeCmd.textContent = 'CMD: 13 (DETENER)';
    updateSecurityUi();
    pushLog(`STOP / Desarme: ${reason}`);
}

function applyCommand(code, source = 'UI', meta = {}) {
    const name = CONFIG.COMMANDS[code] || `CMD_${code}`;

    if (typeof meta.latencyMs === 'number' && badgeLatency) {
        badgeLatency.textContent = `Latencia: ${meta.latencyMs} ms`;
    }
    if (badgePose) {
        badgePose.textContent = meta.hasTelemetrySensors ? 'POSE: TELEMETRÍA' : 'POSE: ESTIMADA';
    }

    if (code === 13 || code === 5 || code === 6) {
        activeCommand = 13;
        commandRemainingSec = 0;
        if (badgeCmd) badgeCmd.textContent = `CMD: ${code} (${name})`;
        pushLog(`${source} -> DETENER (${code})`);
        return;
    }

    if (operationMode === 'REAL' && !isArmed) {
        pushLog(`Bloqueado en REAL (DESARMADO): ${name} (${code})`);
        return;
    }

    if (badgeCmd) badgeCmd.textContent = `CMD: ${code} (${name})`;

    if (code === 7) {
        lightOn = !lightOn;
        pushLog(`${source} -> ${name} (${lightOn ? 'ON' : 'OFF'})`);
        return;
    }

    if (code === 8) {
        excavator.triggerHorn();
        pushLog(`${source} -> ${name}`);
        return;
    }

    activeCommand = code;
    commandRemainingSec = CONFIG.MAX_COMMAND_DURATION_MS / 1000;
    pushLog(`${source} -> ${name} (${code})`);
}

const initialVehicleId = Number(window.VEHICULO_ID_AUTORIZADO) || CONFIG.DEFAULT_VEHICLE_ID;
const wsClient = new WsClient(CONFIG.WS_BASE_URL);

wsClient.onStatusChange = (status) => {
    const currentId = wsClient.vehicleId || initialVehicleId;
    wsConnected = status === 'conectado';

    if (!wsConnected && operationMode === 'REAL') {
        disarmAndStop(`Pérdida de conexión WSS (${status})`);
    }

    if (badgeWs) {
        badgeWs.classList.remove('badge-on', 'badge-reconnecting', 'badge-off');
        if (status === 'conectado') {
            badgeWs.textContent = `WSS: Conectado (#${currentId})`;
            badgeWs.classList.add('badge-on');
            pushLog(`Conectado a ${CONFIG.WS_BASE_URL}/ws/vehiculos/${currentId}`);
        } else if (status === 'reconectando') {
            badgeWs.textContent = 'WSS: Reconectando...';
            badgeWs.classList.add('badge-reconnecting');
        } else {
            badgeWs.textContent = 'WSS: Desconectado';
            badgeWs.classList.add('badge-off');
        }
    }
    updateSecurityUi();
};

wsClient.onCommand = (code, rawData, meta) => {
    // En REAL, el gemelo se sincroniza por eventos WSS válidos (y se ignora si está desarmado)
    if (operationMode === 'REAL') {
        if (!isArmed && code !== 13) return;
        applyCommand(code, `WSS (${meta?.eventType || 'evento'})`, meta);
        return;
    }

    // En DEMO, la simulación local es prioritaria sin mover hardware físico
    pushLog(`Evento WSS recibido en modo DEMO (ignorado para no interferir): CMD ${code}`);
};

document.querySelectorAll('[data-cmd]').forEach((btn) => {
    btn.addEventListener('click', () => {
        const code = Number(btn.dataset.cmd);
        if (code === 13) {
            applyCommand(13, 'UI');
            if (operationMode === 'REAL' && wsConnected) {
                wsClient.sendTestCommand(13);
            }
            return;
        }

        if (operationMode === 'DEMO') {
            applyCommand(code, 'DEMO-LOCAL');
        } else if (isArmed && wsConnected) {
            wsClient.sendTestCommand(code);
            pushLog(`Solicitado por REST/WSS en REAL: CMD ${code}`);
        } else {
            pushLog(`Habilita ARMADO y conexión WSS para enviar CMD ${code} en REAL`);
        }
    });
});

document.getElementById('btn-toggle-mode')?.addEventListener('click', () => {
    disarmAndStop('Cambio de modalidad');
    operationMode = operationMode === 'DEMO' ? 'REAL' : 'DEMO';
    updateSecurityUi();
    pushLog(`Modalidad activa: ${operationMode}`);
});

document.getElementById('btn-toggle-arm')?.addEventListener('click', () => {
    if (operationMode !== 'REAL' || !wsConnected) {
        isArmed = false;
        updateSecurityUi();
        return;
    }
    isArmed = !isArmed;
    if (!isArmed) {
        activeCommand = 13;
        commandRemainingSec = 0;
    }
    updateSecurityUi();
    pushLog(isArmed ? 'Modo REAL ARMADO manualmente' : 'Modo REAL DESARMADO');
});

document.getElementById('btn-fullscreen')?.addEventListener('click', () => {
    const targetEl = container?.parentElement || container;
    if (!document.fullscreenElement && targetEl?.requestFullscreen) {
        targetEl.requestFullscreen().catch(() => {});
    } else if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
    }
});

document.getElementById('btn-reset-cam')?.addEventListener('click', () => {
    centerCameraOnExcavator();
});

document.getElementById('btn-toggle-log')?.addEventListener('click', () => {
    logPanel?.classList.toggle('hidden');
});

document.getElementById('btn-clear-log')?.addEventListener('click', () => {
    if (logList) logList.innerHTML = '';
});

window.addEventListener('resize', resizeRendererToContainer);
document.addEventListener('fullscreenchange', () => {
    requestAnimationFrame(resizeRendererToContainer);
});

if (typeof ResizeObserver !== 'undefined' && container) {
    const observer = new ResizeObserver(() => {
        resizeRendererToContainer();
    });
    observer.observe(container);
}

window.addEventListener('vehiculoAutorizadoListo', (e) => {
    requestAnimationFrame(() => {
        resizeRendererToContainer();
        centerCameraOnExcavator();
    });
    const nuevoId = Number(e.detail?.idVehiculo);
    if (nuevoId > 0 && nuevoId !== wsClient.vehicleId) {
        disarmAndStop('Cambio de vehículo autorizado');
        wsClient.connect(nuevoId);
    }
});

const clock = new THREE.Clock();
let fpsFrames = 0;
let fpsAccumTime = 0;

function animate() {
    requestAnimationFrame(animate);
    const rawDelta = clock.getDelta();
    const dt = Math.min(rawDelta, 0.05);

    fpsFrames += 1;
    fpsAccumTime += Math.max(rawDelta, 1e-6);
    if (fpsAccumTime >= 0.5) {
        const currentFps = Math.round(fpsFrames / fpsAccumTime);
        if (badgeFps) badgeFps.textContent = `FPS: ${currentFps}`;
        fpsFrames = 0;
        fpsAccumTime = 0;
    }

    if (activeCommand !== 13 && commandRemainingSec > 0) {
        commandRemainingSec -= dt;
        if (commandRemainingSec <= 0) {
            activeCommand = 13;
            commandRemainingSec = 0;
            if (badgeCmd) badgeCmd.textContent = 'CMD: 13 (DETENER)';
        }
    }

    prevExcavatorPos.copy(excavator.root.position);
    excavator.update(dt, activeCommand, lightOn);

    const deltaPos = excavator.root.position.clone().sub(prevExcavatorPos);
    camera.position.add(deltaPos);
    controls.target.add(deltaPos);

    controls.update();
    renderer.render(scene, camera);
}

updateSecurityUi();
wsClient.connect(initialVehicleId);
resizeRendererToContainer();
centerCameraOnExcavator();
animate();