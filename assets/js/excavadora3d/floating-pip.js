import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CONFIG } from './config.js';
import { WsClient } from './ws-client.js';
import { ExcavatorModel } from './excavator-model.js';

(function initFloatingExcavator3D() {
    if (document.getElementById('floating-3d-pip')) return;

    const pip = document.createElement('aside');
    pip.id = 'floating-3d-pip';
    pip.className = 'floating-3d-pip shadow-lg';
    pip.innerHTML = `
        <div class="floating-3d-header" id="floating-3d-drag-handle" title="Arrastra para mover la ventana">
            <div class="d-flex align-items-center gap-2 overflow-hidden">
                <i class="fas fa-cubes text-warning"></i>
                <span class="fw-bold text-truncate">Modelo 3D en Vivo</span>
                <span id="pip-badge-ws" class="badge bg-danger">WSS</span>
                <span id="pip-badge-fps" class="badge bg-dark border border-info text-info font-monospace">-- FPS</span>
            </div>
            <div class="d-flex align-items-center gap-1">
                <button type="button" id="pip-btn-center" class="btn btn-sm btn-dark border-secondary py-0 px-2" title="Centrar cámara">
                    <i class="fas fa-crosshairs"></i>
                </button>
                <button type="button" id="pip-btn-minimize" class="btn btn-sm btn-dark border-secondary py-0 px-2" title="Minimizar / Expandir">
                    <i class="fas fa-minus"></i>
                </button>
            </div>
        </div>
        <div class="floating-3d-body" id="floating-3d-body">
            <div id="pip-scene-container" class="pip-scene-container"></div>
            <div class="floating-3d-footer">
                <span id="pip-badge-cmd" class="badge bg-dark border border-warning text-warning font-monospace">CMD: 13 (DETENER)</span>
                <a id="pip-link-full" href="excavadora3d.html" class="text-info text-decoration-none small fw-semibold" title="Abrir vista completa">
                    Pantalla completa <i class="fas fa-up-right-from-square ms-1"></i>
                </a>
            </div>
        </div>
    `;
    document.body.appendChild(pip);

    const sceneContainer = document.getElementById('pip-scene-container');
    const pipBody = document.getElementById('floating-3d-body');
    const badgeWs = document.getElementById('pip-badge-ws');
    const badgeFps = document.getElementById('pip-badge-fps');
    const badgeCmd = document.getElementById('pip-badge-cmd');
    const linkFull = document.getElementById('pip-link-full');
    const btnCenter = document.getElementById('pip-btn-center');
    const btnMinimize = document.getElementById('pip-btn-minimize');
    const dragHandle = document.getElementById('floating-3d-drag-handle');

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0d1117);
    scene.fog = new THREE.FogExp2(0x0d1117, 0.025);

    const getSize = () => ({
        width: sceneContainer.clientWidth || 320,
        height: sceneContainer.clientHeight || 200
    });

    const initial = getSize();
    const camera = new THREE.PerspectiveCamera(45, initial.width / initial.height, 0.1, 120);
    const defaultCamOffset = new THREE.Vector3(6.2, 4.4, 7.2);
    const modelCenterOffset = new THREE.Vector3(0, 1.3, 0.25);
    camera.position.copy(modelCenterOffset).add(defaultCamOffset);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(initial.width, initial.height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    sceneContainer.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.target.copy(modelCenterOffset);
    controls.update();

    scene.add(new THREE.HemisphereLight(0x8bb8e8, 0x1c2128, 0.85));

    const keyLight = new THREE.DirectionalLight(0xfff8e7, 1.55);
    keyLight.position.set(9, 15, 11);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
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

    let activeCommand = 13;
    let commandRemainingSec = 0;
    let lightOn = false;
    let isMinimized = false;
    const prevExcavatorPos = excavator.root.position.clone();

    function resizePipRenderer() {
        if (isMinimized) return;
        const { width, height } = getSize();
        if (width <= 0 || height <= 0) return;
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.setSize(width, height, false);
    }

    function centerCamera() {
        const focusTarget = excavator.root.position.clone().add(modelCenterOffset);
        controls.target.copy(focusTarget);
        camera.position.copy(focusTarget).add(defaultCamOffset);
        controls.update();
    }

    function applyCommand(code) {
        const name = CONFIG.COMMANDS[code] || `CMD_${code}`;
        badgeCmd.textContent = `CMD: ${code} (${name})`;

        if (code === 13 || code === 5 || code === 6) {
            activeCommand = 13;
            commandRemainingSec = 0;
            return;
        }
        if (code === 7) {
            lightOn = !lightOn;
            return;
        }
        if (code === 8) {
            excavator.triggerHorn();
            return;
        }
        activeCommand = code;
        commandRemainingSec = CONFIG.MAX_COMMAND_DURATION_MS / 1000;
    }

    const params = new URLSearchParams(window.location.search);
    const initialId = Number(window.VEHICULO_ID_AUTORIZADO) || Number(params.get('id')) || CONFIG.DEFAULT_VEHICLE_ID;
    linkFull.href = `excavadora3d.html?id=${initialId}`;

    const wsClient = new WsClient(CONFIG.WS_BASE_URL);

    wsClient.onStatusChange = (status) => {
        const currentId = wsClient.vehicleId || initialId;
        badgeWs.classList.remove('bg-success', 'bg-warning', 'bg-danger', 'text-dark');
        if (status === 'conectado') {
            badgeWs.textContent = `WSS #${currentId}`;
            badgeWs.classList.add('bg-success');
        } else if (status === 'reconectando') {
            badgeWs.textContent = 'WSS...';
            badgeWs.classList.add('bg-warning', 'text-dark');
        } else {
            activeCommand = 13;
            commandRemainingSec = 0;
            badgeCmd.textContent = 'CMD: 13 (DETENER)';
            badgeWs.textContent = 'WSS OFF';
            badgeWs.classList.add('bg-danger');
        }
    };

    wsClient.onCommand = (code) => {
        applyCommand(code);
    };

    window.addEventListener('vehiculoAutorizadoListo', (e) => {
        const nuevoId = Number(e.detail?.idVehiculo);
        if (nuevoId > 0) {
            linkFull.href = `excavadora3d.html?id=${nuevoId}`;
            if (nuevoId !== wsClient.vehicleId) {
                wsClient.connect(nuevoId);
            }
        }
    });

    const selectVehiculo = document.getElementById('select-vehiculo');
    if (selectVehiculo) {
        selectVehiculo.addEventListener('change', () => {
            const nuevoId = Number(selectVehiculo.value);
            if (nuevoId > 0 && nuevoId !== wsClient.vehicleId) {
                linkFull.href = `excavadora3d.html?id=${nuevoId}`;
                wsClient.connect(nuevoId);
            }
        });
    }

    btnCenter.addEventListener('click', (e) => {
        e.stopPropagation();
        centerCamera();
    });

    btnMinimize.addEventListener('click', (e) => {
        e.stopPropagation();
        isMinimized = !isMinimized;
        pipBody.classList.toggle('d-none', isMinimized);
        pip.classList.toggle('minimized', isMinimized);
        btnMinimize.innerHTML = isMinimized
            ? '<i class="fas fa-expand"></i>'
            : '<i class="fas fa-minus"></i>';
        if (!isMinimized) {
            requestAnimationFrame(() => {
                resizePipRenderer();
                centerCamera();
            });
        }
    });

    let dragging = false;
    let offsetX = 0;
    let offsetY = 0;

    function startDrag(clientX, clientY) {
        const rect = pip.getBoundingClientRect();
        dragging = true;
        offsetX = clientX - rect.left;
        offsetY = clientY - rect.top;
        pip.style.right = 'auto';
        pip.style.bottom = 'auto';
        pip.style.left = `${rect.left}px`;
        pip.style.top = `${rect.top}px`;
    }

    function onDrag(clientX, clientY) {
        if (!dragging) return;
        const maxLeft = Math.max(0, window.innerWidth - pip.offsetWidth);
        const maxTop = Math.max(0, window.innerHeight - pip.offsetHeight);
        const nextLeft = Math.min(Math.max(0, clientX - offsetX), maxLeft);
        const nextTop = Math.min(Math.max(0, clientY - offsetY), maxTop);
        pip.style.left = `${nextLeft}px`;
        pip.style.top = `${nextTop}px`;
    }

    function stopDrag() {
        dragging = false;
    }

    dragHandle.addEventListener('mousedown', (e) => {
        if (e.target.closest('button')) return;
        startDrag(e.clientX, e.clientY);
    });
    window.addEventListener('mousemove', (e) => onDrag(e.clientX, e.clientY));
    window.addEventListener('mouseup', stopDrag);

    dragHandle.addEventListener('touchstart', (e) => {
        if (e.target.closest('button') || !e.touches[0]) return;
        startDrag(e.touches[0].clientX, e.touches[0].clientY);
    }, { passive: true });
    window.addEventListener('touchmove', (e) => {
        if (!dragging || !e.touches[0]) return;
        onDrag(e.touches[0].clientX, e.touches[0].clientY);
    }, { passive: true });
    window.addEventListener('touchend', stopDrag);

    window.addEventListener('resize', resizePipRenderer);

    const clock = new THREE.Clock();
    let fpsFrames = 0;
    let fpsAccumTime = 0;

    function animate() {
        requestAnimationFrame(animate);
        if (isMinimized) return;

        const rawDelta = clock.getDelta();
        const dt = Math.min(rawDelta, 0.05);

        fpsFrames += 1;
        fpsAccumTime += Math.max(rawDelta, 1e-6);
        if (fpsAccumTime >= 0.5) {
            const currentFps = Math.round(fpsFrames / fpsAccumTime);
            if (badgeFps) badgeFps.textContent = `${currentFps} FPS`;
            fpsFrames = 0;
            fpsAccumTime = 0;
        }

        if (activeCommand !== 13 && commandRemainingSec > 0) {
            commandRemainingSec -= dt;
            if (commandRemainingSec <= 0) {
                activeCommand = 13;
                commandRemainingSec = 0;
                badgeCmd.textContent = 'CMD: 13 (DETENER)';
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

    wsClient.connect(initialId);
    resizePipRenderer();
    centerCamera();
    animate();
})();