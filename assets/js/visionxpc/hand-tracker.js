const MEDIAPIPE_VERSION = '0.10.14';
const WASM_BASE_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;
const MODEL_ASSET_URL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const HAND_CONNECTIONS = Object.freeze([
    [0, 1], [1, 2], [2, 3], [3, 4],
    [0, 5], [5, 6], [6, 7], [7, 8],
    [5, 9], [9, 10], [10, 11], [11, 12],
    [9, 13], [13, 14], [14, 15], [15, 16],
    [13, 17], [17, 18], [18, 19], [19, 20],
    [0, 17]
]);

export class HandTracker {
    constructor(cameraManager) {
        this.camera = cameraManager;
        this.landmarker = null;
        this.rafId = null;
        this.running = false;
        this.lastVideoTime = -1;
        this.lastTimestampMs = 0;
        this.onFrameResult = null;
        this.onTrackerError = null;
    }

    async init() {
        if (this.landmarker) return;
        const vision = await import(`https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/+esm`);
        const { FilesetResolver, HandLandmarker } = vision;

        const fileset = await FilesetResolver.forVisionTasks(WASM_BASE_URL);
        this.landmarker = await HandLandmarker.createFromOptions(fileset, {
            baseOptions: {
                modelAssetPath: MODEL_ASSET_URL,
                delegate: 'GPU'
            },
            runningMode: 'VIDEO',
            numHands: 2,
            minHandDetectionConfidence: 0.55,
            minHandPresenceConfidence: 0.55,
            minTrackingConfidence: 0.55
        });
    }

    startLoop() {
        if (this.running) return;
        this.running = true;
        this.lastVideoTime = -1;

        const step = () => {
            if (!this.running) return;
            this.rafId = requestAnimationFrame(step);

            const video = this.camera.video;
            if (!this.camera.active || !video || video.readyState < 2) return;

            if (video.currentTime === this.lastVideoTime) {
                return;
            }
            this.lastVideoTime = video.currentTime;
            this.camera.syncCanvasSize();

            let nowMs = performance.now();
            if (nowMs <= this.lastTimestampMs) {
                nowMs = this.lastTimestampMs + 1;
            }
            this.lastTimestampMs = nowMs;

            try {
                const results = this.landmarker.detectForVideo(video, nowMs);
                const hands = this.normalizeResults(results);
                this.drawOverlay(hands);

                if (typeof this.onFrameResult === 'function') {
                    this.onFrameResult({
                        timestampMs: nowMs,
                        hands
                    });
                }
            } catch (err) {
                if (typeof this.onTrackerError === 'function') {
                    this.onTrackerError(err);
                }
            }
        };

        this.rafId = requestAnimationFrame(step);
    }

    stopLoop() {
        this.running = false;
        if (this.rafId !== null) {
            cancelAnimationFrame(this.rafId);
            this.rafId = null;
        }
        const canvas = this.camera.canvas;
        if (canvas) {
            const ctx = canvas.getContext('2d');
            if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
    }

    normalizeResults(results) {
        const landmarksList = results?.landmarks || [];
        const handednessList = results?.handednesses || results?.handedness || [];
        const hands = [];

        for (let i = 0; i < landmarksList.length; i += 1) {
            const lms = landmarksList[i];
            const cat = handednessList[i]?.[0] || {};
            const rawName = (cat.categoryName || cat.displayName || 'Unknown');
            // En cámara frontal (selfie) MediaPipe reporta la lateralidad desde la vista de cámara;
            // al espejar visualmente el canvas, invertimos la etiqueta para reflejar la mano física real del operador.
            let hand = 'Unknown';
            if (rawName === 'Left') hand = 'Right';
            else if (rawName === 'Right') hand = 'Left';

            hands.push({
                hand,
                rawHandedness: rawName,
                handednessScore: Number(cat.score || 0),
                landmarks: lms
            });
        }
        return hands;
    }

    drawOverlay(hands) {
        const canvas = this.camera.canvas;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const w = canvas.width;
        const h = canvas.height;
        ctx.clearRect(0, 0, w, h);

        ctx.save();
        // Espejo horizontal alineado con el video CSS scaleX(-1)
        ctx.translate(w, 0);
        ctx.scale(-1, 1);

        for (const item of hands) {
            const lms = item.landmarks;
            if (!lms || lms.length < 21) continue;

            const isLeft = item.hand === 'Left';
            const strokeColor = isLeft ? '#0dcaf0' : '#ffc107';
            const pointColor = isLeft ? '#ffffff' : '#ff5722';

            ctx.lineWidth = 2.5;
            ctx.strokeStyle = strokeColor;
            for (const [a, b] of HAND_CONNECTIONS) {
                const p1 = lms[a];
                const p2 = lms[b];
                if (!p1 || !p2) continue;
                ctx.beginPath();
                ctx.moveTo(p1.x * w, p1.y * h);
                ctx.lineTo(p2.x * w, p2.y * h);
                ctx.stroke();
            }

            for (let idx = 0; idx < lms.length; idx += 1) {
                const pt = lms[idx];
                ctx.beginPath();
                ctx.arc(pt.x * w, pt.y * h, idx === 0 || idx === 9 ? 5 : 3.5, 0, Math.PI * 2);
                ctx.fillStyle = idx === 0 ? '#198754' : pointColor;
                ctx.fill();
            }
        }

        ctx.restore();

        // Etiquetas legibles (sin invertir texto) encima de la muñeca de cada mano
        for (const item of hands) {
            const wrist = item.landmarks?.[0];
            if (!wrist) continue;
            const drawX = (1 - wrist.x) * w;
            const drawY = Math.max(24, wrist.y * h - 14);
            const label = item.hand === 'Left'
                ? 'MANO IZQ (Tracción)'
                : item.hand === 'Right'
                    ? 'MANO DER (Mecánica)'
                    : 'MANO';

            ctx.font = 'bold 13px system-ui, sans-serif';
            const textWidth = ctx.measureText(label).width;
            const boxX = Math.min(Math.max(8, drawX - textWidth / 2 - 6), w - textWidth - 20);
            const boxY = Math.min(Math.max(8, drawY - 16), h - 28);

            ctx.fillStyle = 'rgba(10, 12, 16, 0.82)';
            ctx.fillRect(boxX, boxY, textWidth + 12, 22);
            ctx.fillStyle = item.hand === 'Left' ? '#0dcaf0' : '#ffc107';
            ctx.fillText(label, boxX + 6, boxY + 15);
        }
    }
}