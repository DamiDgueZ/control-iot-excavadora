import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CONFIG } from './config.js';
import { WsClient } from './ws-client.js';
import { ExcavatorModel } from './excavator-model.js';

const container = document.getElementById('scene-container');
const badgeWs = document.getElementById('badge-ws');
const badgeCmd = document.getElementById('badge-cmd');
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

// Borde sutil de patio y un par de conos decorativos
const borderRing = new THREE.Mesh(
    new THREE.RingGeometry(15.8, 16.05, 64),
    new THREE.MeshBasicMaterial({ color: 0xf5b719, side: THREE.DoubleSide, transparent: true, opacity: 0.35 })
);
borderRing.rotation.x = -Math.PI / 2;
borderRing.position.y = 0.02;
scene.add(borderRing);

const coneMat = new THREE.MeshStandardMaterial({ color: 0xff6b2b, roughness: 0.5 });
const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf0f6fc, roughness: 0.4 });
for (const [cx, cz] of [[4.5, 4.2], [-4.8, -3.8]]) {
    const coneGroup = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.06, 0.55), coneMat);
    base.position.y = 0.03;
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.68, 16), coneMat);
    body.position.y = 0.37;
    body.castShadow = true;
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.14, 16), stripeMat);
    stripe.position.y = 0.44;
    coneGroup.add(base, body, stripe);
    coneGroup.position.set(cx, 0, cz);
    scene.add(coneGroup);
}

const excavator = new ExcavatorModel();
scene.add(excavator.root);

let activeCommand = 13;
let lightOn = false;
let prevExcavatorPos = excavator.root.position.clone();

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
    const item = document.createElement('li');
    const hora = new Date().toLocaleTimeString('es-MX', { hour12: false });
    item.textContent = `[${hora}] ${text}`;
    logList.prepend(item);
    while (logList.children.length > 40) {
        logList.removeChild(logList.lastChild);
    }
}

function applyCommand(code, source = 'WSS') {
    const name = CONFIG.COMMANDS[code] || `CMD_${code}`;
    badgeCmd.textContent = `CMD: ${code} (${name})`;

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

    if (code === 13 || code === 5 || code === 6) {
        activeCommand = 13;
        pushLog(`${source} -> DETENER (13)`);
        return;
    }

    activeCommand = code;
    pushLog(`${source} -> ${name} (${code})`);
}

const initialVehicleId = Number(window.VEHICULO_ID_AUTORIZADO) || CONFIG.DEFAULT_VEHICLE_ID;
const wsClient = new WsClient(CONFIG.WS_BASE_URL);

wsClient.onStatusChange = (status) => {
    const currentId = wsClient.vehicleId || initialVehicleId;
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
};

wsClient.onCommand = (code, rawData) => {
    applyCommand(code, `WSS (${JSON.stringify(rawData)})`);
};

document.querySelectorAll('[data-cmd]').forEach((btn) => {
    btn.addEventListener('click', () => {
        const code = Number(btn.dataset.cmd);
        applyCommand(code, 'UI');
        wsClient.sendTestCommand(code);
    });
});

document.getElementById('btn-reset-cam').addEventListener('click', () => {
    centerCameraOnExcavator();
});

document.getElementById('btn-toggle-log').addEventListener('click', () => {
    logPanel.classList.toggle('hidden');
});

document.getElementById('btn-clear-log').addEventListener('click', () => {
    logList.innerHTML = '';
});

window.addEventListener('resize', resizeRendererToContainer);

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
        wsClient.connect(nuevoId);
    }
});

const clock = new THREE.Clock();

function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);

    prevExcavatorPos.copy(excavator.root.position);
    excavator.update(dt, activeCommand, lightOn);

    // Seguir suavemente el desplazamiento para no perder la excavadora de vista
    const deltaPos = excavator.root.position.clone().sub(prevExcavatorPos);
    camera.position.add(deltaPos);
    controls.target.add(deltaPos);

    controls.update();
    renderer.render(scene, camera);
}

wsClient.connect(initialVehicleId);
resizeRendererToContainer();
centerCameraOnExcavator();
animate();