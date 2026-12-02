import { SYSTEM_STATES } from './command-controller.js';

function formatTimeStamp(date = new Date()) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export class UiController {
    constructor(maxLogEntries = 140) {
        this.maxLogEntries = maxLogEntries;

        this.els = {
            badgeSensores: document.getElementById('badge-sensores'),
            badgeWss: document.getElementById('badge-wss'),
            badgeApi: document.getElementById('badge-api'),
            badgeRds: document.getElementById('badge-rds'),
            badgeEstadoSistema: document.getElementById('badge-estado-sistema'),

            phoneModel: document.getElementById('phone-3d-model'),
            compassNeedle: document.getElementById('compass-needle'),
            neutralDot: document.getElementById('neutral-indicator-dot'),
            tiltReadout: document.getElementById('ui-tilt-readout'),

            valAlpha: document.getElementById('val-alpha'),
            valBeta: document.getElementById('val-beta'),
            valGamma: document.getElementById('val-gamma'),
            valAx: document.getElementById('val-ax'),
            valAy: document.getElementById('val-ay'),
            valAz: document.getElementById('val-az'),
            valVerticalAcc: document.getElementById('val-vertical-acc'),

            uiGesto: document.getElementById('ui-gesto'),
            uiComando: document.getElementById('ui-comando'),
            uiHttp: document.getElementById('ui-http'),
            uiWssEvento: document.getElementById('ui-wss-evento'),
            uiConsola: document.getElementById('ui-consola')
        };
    }

    setSensorBadge(status, label = '') {
        const el = this.els.badgeSensores;
        if (!el) return;
        el.className = 'badge px-3 py-2';
        if (status === 'active') {
            el.classList.add('bg-success', 'text-dark');
            el.textContent = label || 'Sensores: Activos';
        } else if (status === 'denied' || status === 'error') {
            el.classList.add('bg-danger', 'text-light');
            el.textContent = label || 'Sensores: Error/Denegado';
        } else {
            el.classList.add('bg-secondary', 'text-light');
            el.textContent = label || 'Sensores: Inactivos';
        }
    }

    setWssBadge(status, label = '') {
        const el = this.els.badgeWss;
        if (!el) return;
        el.className = 'badge px-3 py-2';
        if (status === 'connected') {
            el.classList.add('bg-success', 'text-dark');
            el.textContent = label || 'WSS: Conectado';
        } else if (status === 'connecting') {
            el.classList.add('bg-warning', 'text-dark');
            el.textContent = label || 'WSS: Conectando...';
        } else if (status === 'error') {
            el.classList.add('bg-danger', 'text-light');
            el.textContent = label || 'WSS: Error';
        } else {
            el.classList.add('bg-secondary', 'text-light');
            el.textContent = label || 'WSS: Desconectado';
        }
    }

    setApiBadge(status, label = '') {
        const el = this.els.badgeApi;
        if (!el) return;
        el.className = 'badge px-3 py-2';
        if (status === 'ok') {
            el.classList.add('bg-info', 'text-dark');
            el.textContent = label || 'API AWS: En línea';
        } else if (status === 'error') {
            el.classList.add('bg-danger', 'text-light');
            el.textContent = label || 'API AWS: Error';
        } else {
            el.classList.add('bg-secondary', 'text-light');
            el.textContent = label || 'API AWS: Sin comprobar';
        }
    }

    setRdsBadge(status = 'unknown', label = 'RDS: Sin verificar') {
        const el = this.els.badgeRds;
        if (!el) return;
        el.className = 'badge px-3 py-2';
        if (status === 'ok') {
            el.classList.add('bg-info', 'text-dark');
        } else if (status === 'error') {
            el.classList.add('bg-danger', 'text-light');
        } else {
            el.classList.add('bg-secondary', 'text-light');
        }
        el.textContent = label;
    }

    setSystemStateBadge(state) {
        const el = this.els.badgeEstadoSistema;
        if (!el) return;
        el.className = 'badge px-3 py-2 fw-bold';

        switch (state) {
            case SYSTEM_STATES.ARMED:
                el.classList.add('bg-success', 'text-dark');
                el.textContent = 'ESTADO: ARMADO';
                break;
            case SYSTEM_STATES.SENDING:
                el.classList.add('bg-info', 'text-dark');
                el.textContent = 'ESTADO: ENVIANDO';
                break;
            case SYSTEM_STATES.LOCAL:
                el.classList.add('bg-primary', 'text-light');
                el.textContent = 'ESTADO: LOCAL';
                break;
            case SYSTEM_STATES.ERROR:
                el.classList.add('bg-danger', 'text-light');
                el.textContent = 'ESTADO: ERROR';
                break;
            case SYSTEM_STATES.DISARMED:
            default:
                el.classList.add('bg-warning', 'text-dark');
                el.textContent = 'ESTADO: DESARMADO';
                break;
        }
    }

    updateSensorReadings(snapshot, deltas = { dAlpha: null, dBeta: 0, dGamma: 0 }) {
        const ori = snapshot?.orientation;
        const mot = snapshot?.motion;

        const fmtDeg = (v) => (typeof v === 'number' && Number.isFinite(v) ? `${v.toFixed(1)}°` : '--');
        const fmtAcc = (v) => (typeof v === 'number' && Number.isFinite(v) ? `${v.toFixed(2)} m/s²` : '--');

        if (this.els.valAlpha) this.els.valAlpha.textContent = fmtDeg(ori?.alpha);
        if (this.els.valBeta) this.els.valBeta.textContent = fmtDeg(ori?.beta);
        if (this.els.valGamma) this.els.valGamma.textContent = fmtDeg(ori?.gamma);

        if (this.els.valAx) this.els.valAx.textContent = fmtAcc(mot?.ax);
        if (this.els.valAy) this.els.valAy.textContent = fmtAcc(mot?.ay);
        if (this.els.valAz) this.els.valAz.textContent = fmtAcc(mot?.az);
        if (this.els.valVerticalAcc) this.els.valVerticalAcc.textContent = fmtAcc(mot?.verticalAcc);

        const dBeta = typeof deltas?.dBeta === 'number' && Number.isFinite(deltas.dBeta) ? deltas.dBeta : 0;
        const dGamma = typeof deltas?.dGamma === 'number' && Number.isFinite(deltas.dGamma) ? deltas.dGamma : 0;
        const dAlpha = typeof deltas?.dAlpha === 'number' && Number.isFinite(deltas.dAlpha) ? deltas.dAlpha : 0;

        if (this.els.phoneModel) {
            const clampedBeta = Math.max(-45, Math.min(45, dBeta));
            const clampedGamma = Math.max(-45, Math.min(45, dGamma));
            const clampedAlpha = Math.max(-45, Math.min(45, dAlpha));
            this.els.phoneModel.style.transform =
                `perspective(520px) rotateX(${clampedBeta.toFixed(1)}deg) rotateY(${clampedGamma.toFixed(1)}deg) rotateZ(${(-clampedAlpha).toFixed(1)}deg)`;
        }

        if (this.els.compassNeedle) {
            this.els.compassNeedle.style.transform = `translate(-50%, -100%) rotate(${dAlpha.toFixed(1)}deg)`;
        }

        if (this.els.neutralDot) {
            const maxOffset = 34;
            const xOffset = Math.max(-maxOffset, Math.min(maxOffset, (dGamma / 35) * maxOffset));
            const yOffset = Math.max(-maxOffset, Math.min(maxOffset, (dBeta / 35) * maxOffset));
            this.els.neutralDot.style.transform = `translate(calc(-50% + ${xOffset.toFixed(1)}px), calc(-50% + ${yOffset.toFixed(1)}px))`;
        }

        if (this.els.tiltReadout) {
            this.els.tiltReadout.textContent =
                `Δα ${dAlpha >= 0 ? '+' : ''}${dAlpha.toFixed(1)}° · Δβ ${dBeta >= 0 ? '+' : ''}${dBeta.toFixed(1)}° · Δγ ${dGamma >= 0 ? '+' : ''}${dGamma.toFixed(1)}°`;
        }
    }

    updateGestureTelemetry({ gesture = 'NEUTRAL', commandKey = null, score = 0 }) {
        if (this.els.uiGesto) {
            this.els.uiGesto.textContent = `${gesture} (${Number(score || 0).toFixed(2)})`;
        }
        if (this.els.uiComando) {
            this.els.uiComando.textContent = commandKey || 'NINGUNO';
        }
    }

    setHttpStatus(text) {
        if (this.els.uiHttp) {
            this.els.uiHttp.textContent = String(text || 'Sin envío');
        }
    }

    setWssEvent(payload) {
        if (!this.els.uiWssEvento) return;
        const type = payload?.evento || payload?.tipo || payload?.type || payload?.comando || 'mensaje';
        const cmd = payload?.codigo_comando ?? payload?.id_comando ?? payload?.comando ?? '';
        this.els.uiWssEvento.textContent = cmd ? `${type} (${cmd})` : String(type);
    }

    appendLog(level, message) {
        const container = this.els.uiConsola;
        if (!container) return;

        const row = document.createElement('div');
        row.className = 'log-entry border-bottom border-secondary py-1';

        const timeSpan = document.createElement('span');
        timeSpan.className = 'text-secondary me-2';
        timeSpan.textContent = `[${formatTimeStamp()}]`;

        const lvlSpan = document.createElement('span');
        lvlSpan.className = 'fw-bold me-2';
        if (level === 'error') {
            lvlSpan.classList.add('text-danger');
            lvlSpan.textContent = 'ERR';
        } else if (level === 'warn') {
            lvlSpan.classList.add('text-warning');
            lvlSpan.textContent = 'WARN';
        } else if (level === 'ok') {
            lvlSpan.classList.add('text-success');
            lvlSpan.textContent = 'OK';
        } else {
            lvlSpan.classList.add('text-info');
            lvlSpan.textContent = 'INFO';
        }

        const msgSpan = document.createElement('span');
        msgSpan.className = 'text-light';
        msgSpan.textContent = String(message ?? '');

        row.appendChild(timeSpan);
        row.appendChild(lvlSpan);
        row.appendChild(msgSpan);

        container.appendChild(row);

        while (container.childElementCount > this.maxLogEntries) {
            container.removeChild(container.firstElementChild);
        }

        container.scrollTop = container.scrollHeight;
    }

    clearLog() {
        if (this.els.uiConsola) {
            this.els.uiConsola.textContent = '';
        }
    }
}