export class CameraManager {
    constructor(videoElement, canvasElement) {
        this.video = videoElement;
        this.canvas = canvasElement;
        this.stream = null;
        this.active = false;
    }

    async start() {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            throw new Error('Este navegador o contexto no soporta captura de cámara (requiere HTTPS o localhost).');
        }

        this.stop();

        const stream = await navigator.mediaDevices.getUserMedia({
            video: {
                facingMode: 'user',
                width: { ideal: 640 },
                height: { ideal: 480 }
            },
            audio: false
        });

        this.stream = stream;
        this.video.srcObject = stream;

        await new Promise((resolve, reject) => {
            const onLoaded = () => {
                cleanup();
                resolve();
            };
            const onError = (err) => {
                cleanup();
                reject(err);
            };
            const cleanup = () => {
                this.video.removeEventListener('loadedmetadata', onLoaded);
                this.video.removeEventListener('error', onError);
            };
            this.video.addEventListener('loadedmetadata', onLoaded);
            this.video.addEventListener('error', onError);
        });

        await this.video.play();
        this.syncCanvasSize();
        this.active = true;

        return {
            width: this.video.videoWidth,
            height: this.video.videoHeight
        };
    }

    syncCanvasSize() {
        if (!this.video || !this.canvas) return;
        const w = this.video.videoWidth || 640;
        const h = this.video.videoHeight || 480;
        if (this.canvas.width !== w || this.canvas.height !== h) {
            this.canvas.width = w;
            this.canvas.height = h;
        }
    }

    stop() {
        this.active = false;
        if (this.stream) {
            for (const track of this.stream.getTracks()) {
                try {
                    track.stop();
                } catch (_) {}
            }
            this.stream = null;
        }
        if (this.video) {
            try {
                this.video.pause();
                this.video.srcObject = null;
            } catch (_) {}
        }
        if (this.canvas) {
            const ctx = this.canvas.getContext('2d');
            if (ctx) {
                ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
            }
        }
    }
}