export class UiManager {
    constructor(elements) {
        this.el = elements;
    }

    formatTime(isoOrDate = new Date()) {
        const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
        if (Number.isNaN(d.getTime())) return '--:--:--';
        return d.toLocaleTimeString('es-MX', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false
        });
    }

    setCameraBadge(stateText, variant = 'secondary') {
        if (!this.el.badgeCamara) return;
        this.el.badgeCamara.className = `badge bg-${variant} px-3 py-2`;
        this.el.badgeCamara.textContent = `Cámara: ${stateText}`;
    }

    setWssBadge(status) {
        if (!this.el.badgeWss) return;
        const map = {
            conectado: { text: 'Conectado', cls: 'success' },
            reconectando: { text: 'Reconectando', cls: 'warning text-dark' },
            desconectado: { text: 'Desconectado', cls: 'danger' }
        };
        const cfg = map[status] || { text: 'Desconectado', cls: 'secondary' };
        this.el.badgeWss.className = `badge bg-${cfg.cls} px-3 py-2`;
        this.el.badgeWss.textContent = `WSS: ${cfg.text}`;
    }

    setApiBadge(statusText, variant = 'secondary') {
        if (!this.el.badgeApi) return;
        this.el.badgeApi.className = `badge bg-${variant} px-3 py-2`;
        this.el.badgeApi.textContent = `API AWS: ${statusText}`;
    }

    setRdsBadge(statusText = 'Sin verificar', variant = 'secondary') {
        if (!this.el.badgeRds) return;
        this.el.badgeRds.className = `badge bg-${variant} px-3 py-2`;
        this.el.badgeRds.textContent = `RDS: ${statusText}`;
    }

    setSystemState({ state, mode, armed }) {
        if (!this.el.badgeEstadoSistema) return;
        const modeLabel = mode === 'LOCAL' ? 'LOCAL' : (armed ? 'ARMADO' : 'DESARMADO');
        let cls = 'bg-warning text-dark';
        if (state === 'ERROR') cls = 'bg-danger text-light';
        else if (state === 'ENVIANDO') cls = 'bg-info text-dark';
        else if (state === 'ARMADO') cls = 'bg-success text-light';
        else if (state === 'LOCAL') cls = 'bg-primary text-light';

        this.el.badgeEstadoSistema.className = `badge ${cls} px-3 py-2 fw-bold`;
        this.el.badgeEstadoSistema.textContent = `ESTADO: ${state} (${modeLabel})`;

        if (this.el.btnArmar) {
            this.el.btnArmar.textContent = armed ? 'Envío ARMADO' : 'Habilitar Envío (ARMAR)';
            this.el.btnArmar.classList.toggle('btn-success', armed);
            this.el.btnArmar.classList.toggle('btn-outline-success', !armed);
        }
    }

    setLocalModeButton(isLocal) {
        if (!this.el.btnModoLocal) return;
        this.el.btnModoLocal.setAttribute('aria-pressed', String(isLocal));
        this.el.btnModoLocal.classList.toggle('active', isLocal);
        this.el.btnModoLocal.classList.toggle('btn-info', isLocal);
        this.el.btnModoLocal.classList.toggle('text-dark', isLocal);
        this.el.btnModoLocal.classList.toggle('btn-outline-info', !isLocal);
        this.el.btnModoLocal.textContent = isLocal ? 'Modo Local: ON' : 'Modo Local: OFF';
    }

    setGestureTelemetry(gesture, heuristicScore) {
        if (!this.el.uiGesto) return;
        const scoreStr = Number(heuristicScore || 0).toFixed(2);
        this.el.uiGesto.textContent = `${gesture} (heurístico: ${scoreStr})`;
    }

    setRequestedCommand(commandText) {
        if (!this.el.uiComando) return;
        this.el.uiComando.textContent = commandText || 'NINGUNO';
    }

    setHttpStatus(httpText, isError = false) {
        if (!this.el.uiHttp) return;
        this.el.uiHttp.textContent = httpText;
        this.el.uiHttp.className = `fw-bold font-monospace ${isError ? 'text-danger' : 'text-success'}`;
    }

    setLastWssEvent(eventObj) {
        if (!this.el.uiWssEvento) return;
        const time = this.formatTime(eventObj.receivedAt);
        const summary = typeof eventObj.data === 'object' && eventObj.data !== null
            ? JSON.stringify(eventObj.data)
            : String(eventObj.raw || '');
        this.el.uiWssEvento.textContent = `[${time}] ${summary}`;
    }

    setLastExecutedState({ vehicleId, stateData }) {
        if (!this.el.movNombre || !this.el.movFecha || !this.el.movHora) return;

        if (!stateData) {
            if (this.el.movVehiculo && vehicleId) {
                this.el.movVehiculo.textContent = `Vehículo ID: #${vehicleId}`;
            }
            return;
        }

        const nombreCmd = stateData.comando || stateData.nombre || stateData.nombre_comando || 'DESCONOCIDO';
        const nombreVeh = stateData.vehiculo ? ` · ${stateData.vehiculo}` : '';

        if (this.el.movVehiculo) {
            this.el.movVehiculo.textContent = `Vehículo ID: #${vehicleId}${nombreVeh}`;
        }

        let fechaRaw = stateData.fecha_actualizacion || stateData.fecha_hora || stateData.fecha || new Date().toISOString();
        if (typeof fechaRaw === 'string' && !fechaRaw.endsWith('Z') && !fechaRaw.includes('+') && !fechaRaw.includes('-', 10)) {
            fechaRaw += 'Z';
        }

        const dateObj = new Date(fechaRaw);
        if (!isNaN(dateObj.getTime())) {
            this.el.movFecha.textContent = dateObj.toLocaleDateString('es-MX', { timeZone: 'America/Mexico_City' });
            this.el.movHora.textContent = dateObj.toLocaleTimeString('es-MX', {
                timeZone: 'America/Mexico_City',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hour12: true
            });
        } else {
            this.el.movFecha.textContent = '--/--/----';
            this.el.movHora.textContent = '--:--:--';
        }

        this.el.movNombre.textContent = nombreCmd;
    }

    appendLog(level, message, timestamp = new Date().toISOString()) {
        if (!this.el.uiConsola) return;
        const row = document.createElement('div');
        row.className = 'console-line';

        const timeSpan = document.createElement('span');
        timeSpan.className = 'text-secondary me-1';
        timeSpan.textContent = `[${this.formatTime(timestamp)}]`;

        const lvlSpan = document.createElement('span');
        lvlSpan.className = `fw-bold me-1 ${
            level === 'ERROR' ? 'text-danger' : level === 'WARN' ? 'text-warning' : 'text-info'
        }`;
        lvlSpan.textContent = `[${level}]`;

        const msgSpan = document.createElement('span');
        msgSpan.textContent = message;

        row.append(timeSpan, lvlSpan, msgSpan);
        this.el.uiConsola.appendChild(row);
        this.el.uiConsola.scrollTop = this.el.uiConsola.scrollHeight;
    }

    clearLog() {
        if (this.el.uiConsola) {
            this.el.uiConsola.textContent = '';
        }
    }
}