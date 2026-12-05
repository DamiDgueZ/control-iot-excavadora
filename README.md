# Plataforma IoT de Control, Telemetría, Administración y Exhibición Vehicular

> Sistema web e IoT integral para el control en tiempo real, monitoreo histórico, gestión comercial/administrativa, exhibición demostrativa, visión por computadora, sensores inerciales/IoT, control por voz con IA y simulación 3D de vehículos y retroexcavadoras IoT mediante **joysticks virtuales**, **WebSockets**, **API REST (FastAPI)**, **MySQL en AWS RDS** y microcontrolador **ESP8266 (ESP-12E)**.

## Tabla de Contenidos

 1. [Descripción General del Proyecto](#descripción-general-del-proyecto)

 2. [Arquitectura End-to-End y Hardware IoT](#arquitectura-end-to-end-y-hardware-iot)

 3. [Características Principales por Módulo](#características-principales-por-módulo)

 4. [Stack Tecnológico](#stack-tecnológico)

 5. [Estructura Real del Repositorio](#estructura-real-del-repositorio)

 6. [Base de Datos y Migración del Catálogo de Demos](#base-de-datos-y-migración-del-catálogo-de-demos)

 7. [Roles, Permisos y Flujos de Operación](#roles-permisos-y-flujos-de-operación)

 8. [Endpoints Principales de la API y WebSockets](#endpoints-principales-de-la-api-y-websockets)

 9. [Instalación, Configuración y Despliegue](#instalación-configuración-y-despliegue)

10. [Diseño Adaptable (Responsive & Viewport)](#diseño-adaptable-responsive--viewport)

11. [Créditos y Autoría](#créditos-y-autoría)

12. [Licencia](#licencia)

## Descripción General del Proyecto

Esta plataforma fue diseñada y desarrollada para operar, supervisar y administrar una flota o prototipos de **vehículos / retroexcavadoras IoT** de forma remota con baja latencia:

* **Control manual en tiempo real**: Operación mediante joysticks táctiles duales (tracción y brazo/rotación), conmutadores de encendido del sistema, luces, claxon y paro de emergencia (`APAGAR_TODO`).

* **Sensores IoT (`Sensores IoT`)**: Control y telemetría mediante sensores del dispositivo/orientación (inclinación/giroscopio/brújula/zona neutral), visualización 3D del dispositivo en `phone-stage`, brújula direccional, indicador de zona muerta/neutral, botón de mantener presionado para armar (`btn-hold-armar`), estado de armado inline y consola de registro.

* **Visión por computadora (`Visión por PC`)**: Detección de gestos de mano en vivo con 21 landmarks de MediaPipe, calibración de centro, modo local seguro (`DESARMADO` / `Modo Local: ON`), habilitación de envío (`ARMAR`), paro inmediato (`DETENER`) y leyenda de gestos para desplazamiento, garra, rotación, luz, sonido y demo.

* **Control por voz con IA (`Voz IA`)**: Captura de audio con visualización de onda (máx. 8 s / 2 MB), respaldo por entrada de texto, selección de proveedor de IA (Gemini / Groq Whisper + Chat), validación de propuesta JSON con confirmación explícita, asistente manos libres por palabra activadora (por defecto `OYE EXCAVADORA`), métricas de latencia/HTTP/WSS y consola de trazabilidad.

* **Retroexcavadora 3D (`Modelo 3D`)**: Simulación 3D interactiva con Three.js y `OrbitControls`, sincronizada por WebSocket (`WSS`), con botones de comando directo, centrado de cámara, seguimiento del vehículo y panel de eventos.

* **Secuencias de demostración automatizadas (Demos)**: Ejecución de rutinas programadas compuestas por pasos ordenados (`orden`), comandos específicos, duración en milisundos (`duracion_ms`) y pausa entre movimientos (`pausa_ms`).

* **Catálogo de demos predeterminadas (`es_catalogo`)**: Gestión desde el panel de administración para definir qué secuencias pertenecen al catálogo oficial visible y ejecutable por los visitantes en modo exhibición.

* **Gestión comercial y control de acceso por roles**: Administración de controles IoT, modelos comerciales, inventario de unidades físicas, asignación a clientes compradores, sesiones temporales para invitados y bitácora de auditoría.

* **Telemetría y persistencia en la nube**: Registro del estado actual y del historial de movimientos en **MySQL (AWS RDS)** con retroalimentación instantánea por WebSocket y propagación del vehículo autorizado (`?id=...`) entre las vistas.

## Arquitectura End-to-End y Hardware IoT

1. **Capa de Hardware y Firmware (IoT)**:

   * Microcontrolador **ESP8266 (ESP-12E)** con gestión de conectividad Wi-Fi (`WiFiManager`).

   * Expansión de salidas digitales mediante registros de desplazamiento **74HC595** en cascada.

   * Aislamiento galvánico mediante optoacopladores (**PC817** / **4N35**) hacia las etapas de potencia y actuadores (tracción adelante/atrás/giro izquierda/giro derecha, movimiento de brazo/garra/rotación, iluminación, sonido y paro).

2. **Capa de Backend y Tiempo Real (FastAPI + WebSockets + ngrok)**:

   * API REST construida en **FastAPI** con validación mediante **Pydantic** y autenticación basada en **JWT**.

   * Comunicación bidireccional en tiempo real mediante **WebSockets (`/ws/vehiculos/{id_vehiculo}`)** para comandos de baja latencia y difusión de eventos (`estado_inicial`, `movimiento_individual`, `inicio_demo`, `fin_demo`).

   * Exposición pública segura mediante túnel **ngrok** para conectar el frontend web (alojado en local o GitHub Pages) con el servidor backend.

3. **Capa de Persistencia (MySQL en AWS RDS)**:

   * Base de datos relacional (`vehiculo_iot`) respaldada por procedimientos almacenados (`sp_*`) y tablas para `vehiculos`, `comandos`, `estado_vehiculo`, `historial_movimientos`, `demos`, `demo_movimientos`, `usuarios`, `modelos_comerciales`, `unidades_fisicas`, `sesiones_invitado` y `bitacora_auditoria`.

4. **Capa de Frontend Web**:

   * Interfaz responsiva desarrollada con **HTML5**, **CSS3** (diseño glassmorphism y tema oscuro), **Bootstrap 5.3**, **JavaScript modular (ES6+)**, **NippleJS**, **Three.js**, **MediaPipe** y **Font Awesome 6.4**.

## Características Principales por Módulo

### 1. Acceso y Autenticación (`login.html` + `assets/js/auth.js` + `assets/js/config.js`)

* Inicio de sesión con correo electrónico y contraseña (`POST /auth/login`).

* Registro de nuevos clientes compradores con rol `usuario` (`POST /auth/registro`).

* Botón de acceso rápido en **Modo Invitado** (`entrarComoInvitado()`) sin necesidad de credenciales.

* Guardia de sesión instantánea y control de navegación según rol (`administrador`, `usuario`, `invitado`), propagando `?id=${idAutorizado}` en los enlaces del menú.

* Verificación en tiempo real del estado de disponibilidad de la API.

### 2. Mis Vehículos (`mis-vehiculos.html`)

* Vista exclusiva para usuarios compradores (`rol: usuario`) donde visualizan únicamente las unidades físicas y controles IoT asignados a su cuenta (`GET /mis-vehiculos`) antes de ingresar al control o monitoreo.

### 3. Panel de Control (`index.html` + `assets/js/app.js` + `joystick.js` + `websocket.js` + `api.js`)

* **Joystick Izquierdo (Tracción)**: Adelante, Atrás, Giro Izquierda, Giro Derecha y Detener al soltar.

* **Joystick Derecho (Brazo y Rotación)**: Subir Brazo, Bajar Brazo, Rotar Izquierda, Rotar Derecha y Detener al soltar.

* **Botones de Acción**: Encendido/Apagado del sistema, Luces, Claxon/Sonido y Paro de Emergencia.

* **Ejecución de Demos**: Selector de secuencias configuradas para el vehículo con indicador visual de demo en curso.

* **Telemetría en Vivo**: Visualización del último movimiento ejecutado y su hora exacta en tiempo real.

### 4. Sensores IoT (`sensoresiot.html` + `assets/js/sensoresiot/app.js`)

* Visualización de orientación/inclinación del dispositivo con modelo 3D (`phone-device`), brújula con aguja direccional (`compass-needle`) y pad de zona muerta/posición neutral (`neutral-pad` / `neutral-dot`).

* Control de seguridad con botón de mantener presionado para armar (`#btn-hold-armar`), indicador de estado inline (`#inline-estado-armado`) y consola de eventos (`console-box`).

### 5. Visión por Computadora (`visionxpc.html` + `assets/js/visionxpc/app.js`)

* Captura de cámara en vivo con renderizado de 21 landmarks en canvas (`MediaPipe`) y calibración de centro.

* Controles de seguridad con estado inicial `DESARMADO (LOCAL)`, conmutador de **Modo Local**, botón `Habilitar Envío (ARMAR)` y botón `DETENER` inmediato (`Alt+Shift+S`).

* Selector de vehículo asignado, estado de gesto/score heurístico, aceptación HTTP (REST), último evento WSS, tarjeta de último estado ejecutado en tiempo real y guía visual de gestos.

### 6. Control por Voz con IA (`voziaiot.html` + `assets/js/voziaiot/app.js`)

* Encabezado de control y seguridad (`DESARMADO`, selector de proveedor de IA, `Modo Local`, `ARMAR` y `DETENER` inmediato).

* Módulo de **Asistente Manos Libres (Palabra Activadora)** configurable y **Consola de Trazabilidad** con hora y botón de limpieza.

* Captura de voz con visualización de onda (máx. 8 s / 2 MB), cronómetro, entrada de texto de respaldo, métricas de latencia IA / HTTP REST / evento WSS y panel de interpretación con transcripción, código propuesto, duración simulada, JSON validado y botones para confirmar o cancelar propuesta.

### 7. Retroexcavadora 3D (`excavadora3d.html` + `assets/js/excavadora3d/app.js`)

* Escena 3D con Three.js (`OrbitControls`), iluminación con sombras, cuadrícula de trabajo y conos de referencia.

* Conexión WebSocket (`WSS`) vinculada al vehículo autorizado (`window.VEHICULO_ID_AUTORIZADO`), HUD superior con estado `WSS` y comando activo (`CMD`), botón **Centrar cámara**, panel colapsable de **Log** y pad de comandos inferior (desplazamiento, rotación, stop, garra, luz y claxon).

### 8. Constructor de Demos (`crear-demo.html` + `assets/js/crear-demo.js`)

* Creación y edición de secuencias automatizadas de movimiento, definiendo el orden de ejecución, comando a enviar, tiempo activo (`duracion_ms`) y pausa entre movimientos.

### 9. Monitoreo e Historial (`monitoreo.html` + `assets/js/monitoreo.js`)

* Consulta del último estado reportado del vehículo (`GET /vehiculos/{id_vehiculo}/estado`) y tabla histórica de los movimientos ejecutados (`GET /vehiculos/{id_vehiculo}/historial`) indicando origen (`Joystick WSS`, `Control Web REST`, `Demo Automática`, `Demo Exhibición`).

### 10. Panel de Administración (`admin.html` + `assets/js/admin.js`)

* **Inventario de Unidades**: Registro de unidades físicas con número de serie, vinculación con vehículos IoT, asignación de propietarios y cambio de estado comercial (`disponible`, `vendido`, `exhibicion`, `inactivo`), además de edición integral de comandos y demos de cada unidad.

* **Modelos Comerciales**: Alta y consulta del catálogo de modelos disponibles.

* **Catálogo de Demos Predeterminadas**: Pestaña dedicada para crear, editar, activar/desactivar, eliminar y configurar pasos de las demos marcadas como catálogo (`es_catalogo = TRUE`) visibles para invitados.

* **Administración de Usuarios**: Creación, edición de rol/estado y eliminación de cuentas del sistema.

* **Bitácora de Auditoría**: Consulta de eventos de inicio de sesión, registros y cambios administrativos con fecha y hora.

* **Controles IoT**: Creación de nuevos canales/vehículos IoT con carga automática opcional de los 12 comandos base.

### 11. Modo Exhibición para Invitados (`exhibicion.html`)

* Apertura automática de sesión temporal (`POST /exhibicion/sesiones`) vinculada a una unidad en estado `exhibicion` (`GET /exhibicion/unidades`).

* **Cronómetro regresivo de 5 minutos (`05:00`)** que cierra la sesión automáticamente al expirar el tiempo.

* Control manual mediante joysticks de tracción y brazo/rotación y botones de encendido y luces.

* Selector exclusivo para ejecutar **únicamente demos del catálogo predeterminado** (`GET /exhibicion/demos/{id_vehiculo}`), validado también en el servidor (`modo_exhibicion: true` y `es_catalogo: true`).

* Barra de **telemetría en tiempo real debajo del control** mostrando el último movimiento ejecutado y la hora.

## Stack Tecnológico

* **Frontend:** HTML5, CSS3, JavaScript (ES6+), Bootstrap 5.3, NippleJS 0.10.1, Three.js, MediaPipe, Font Awesome 6.4.

* **Backend:** Python 3, FastAPI, Uvicorn, Pydantic, PyMySQL, JWT (`python-jose`), `passlib[bcrypt]`.

* **Comunicación en Tiempo Real:** WebSockets (`wss://`) y API REST (`https://`).

* **Base de Datos:** MySQL alojado en Amazon Web Services (**AWS RDS**).

* **Hardware Embebido:** ESP8266 (ESP-12E), registros de desplazamiento 74HC595, optoacopladores PC817 / 4N35.

* **Conectividad / Despliegue:** ngrok y GitHub Pages.

## Estructura Real del Repositorio

```
control-iot/
│
├── assets/
│   ├── css/
│   │   └── styles.css          # Estilos globales, glassmorphism, layout 3D/voz/visión/sensores y reglas responsive
│   ├── img/
│   │   └── fondo.jpeg          # Imagen de fondo institucional
│   └── js/
│       ├── excavadora3d/
│       │   └── app.js          # Escena Three.js, cámara centrada, controles y cliente WSS 3D
│       ├── sensoresiot/
│       │   └── app.js          # Lectura/visualización de sensores IoT, brújula, armado y envío de comandos
│       ├── visionxpc/
│       │   └── app.js          # Detección de gestos con MediaPipe, seguridad y envío REST/WSS
│       ├── voziaiot/
│       │   └── app.js          # Grabación de voz, onda, interpretación IA, manos libres y consola
│       ├── admin.js            # Lógica del panel de administración, unidades, usuarios y catálogo de demos
│       ├── api.js              # Peticiones HTTP hacia la API REST
│       ├── app.js              # Lógica principal del panel de control, joysticks, comandos, demos y estado
│       ├── auth.js             # Login, registro, sesión, cabeceras JWT y validación de vehículo autorizado
│       ├── config.js           # Variables de configuración y URL base del servidor
│       ├── crear-demo.js       # Creación y edición de secuencias de demo
│       ├── joystick.js         # Inicialización y eventos táctiles de NippleJS
│       ├── monitoreo.js        # Consulta de estado actual e historial de movimientos
│       ├── websocket.js        # Comunicación en tiempo real mediante WebSockets
│       └── favicon.ico         # Icono oficial de la plataforma
├── admin.html                  # Panel de administración integral con pestañas y tablas desplazables
├── crear-demo.html             # Constructor de secuencias de movimientos (Demos)
├── excavadora3d.html           # Vista de simulación 3D interactiva de la retroexcavadora
├── exhibicion.html             # Vista de demostración temporal para invitados (5 min + catálogo + telemetría)
├── index.html                  # Panel de control principal (Gamepad virtual)
├── login.html                  # Portal de acceso (Iniciar sesión, registro y botón de modo invitado)
├── mis-vehiculos.html          # Panel de unidades asignadas al usuario comprador
├── monitoreo.html              # Panel de supervisión e historial sincronizado con AWS RDS
├── sensoresiot.html            # Vista de control y telemetría mediante sensores IoT
├── visionxpc.html              # Vista de control por gestos con visión por computadora (MediaPipe)
├── voziaiot.html               # Vista de control por voz con IA y asistente manos libres
└── README.md                   # Documentación oficial del proyecto

```

## Base de Datos y Migración del Catálogo de Demos

La base de datos `vehiculo_iot` requiere la columna `es_catalogo` en la tabla `demos` para distinguir las secuencias predeterminadas visibles en el modo exhibición de las demos privadas de cada unidad:

```
USE vehiculo_iot;

ALTER TABLE demos
    ADD COLUMN es_catalogo BOOLEAN NOT NULL DEFAULT FALSE AFTER activo;

```

## Roles, Permisos y Flujos de Operación

* **`administrador`**

  * **Vistas accesibles:** `admin.html` y módulos habilitados según navegación.

  * **Permisos y operaciones:** Crea controles IoT, modelos y unidades; vincula unidades con vehículos IoT; asigna clientes; gestiona usuarios y auditoría; administra el **Catálogo de Demos** (`es_catalogo = TRUE`) y sus pasos.

* **`usuario`**

  * **Vistas accesibles:** `mis-vehiculos.html`, `index.html`, `sensoresiot.html`, `visionxpc.html`, `voziaiot.html`, `excavadora3d.html`, `monitoreo.html`, `crear-demo.html`.

  * **Permisos y operaciones:** Opera y monitorea únicamente las unidades/vehículos IoT asignados a su cuenta; crea y ejecuta demos de sus vehículos; utiliza sensores IoT, visión por PC, control por voz con IA y modelo 3D con propagación de `?id=...`.

* **`invitado`**

  * **Vistas accesibles:** `exhibicion.html` (y vistas con acceso de invitado).

  * **Permisos y operaciones:** Accede sin cuenta desde `login.html`; inicia sesión temporal de 5 minutos en una unidad de exhibición; controla tracción, brazo, encendido y luces; ejecuta solo demos del catálogo predeterminado y visualiza el movimiento en tiempo real.

## Endpoints Principales de la API y WebSockets

* **Autenticación y Usuarios:**

  * `POST /auth/login` — Inicio de sesión y emisión de token JWT.

  * `POST /auth/registro` — Registro de usuario comprador.

  * `GET /usuarios`, `POST /admin/usuarios`, `PUT /admin/usuarios/{id}`, `DELETE /admin/usuarios/{id}` — Gestión administrativa de usuarios.

* **Vehículos, Comandos, Estado e Historial:**

  * `GET /vehiculos`, `POST /vehiculos`, `PUT /vehiculos/{id}`, `DELETE /vehiculos/{id}`

  * `GET /vehiculos/{id}/comandos`, `POST /vehiculos/{id}/comandos`, `DELETE /comandos/{id}`

  * `GET /vehiculos/{id}/estado`, `GET /vehiculos/{id}/historial`

  * `POST /vehiculos/{id}/mover` — Ejecución de movimiento individual por REST.

  * `WS /ws/vehiculos/{id}` — Canal WebSocket bidireccional en tiempo real.

* **Demos y Catálogo:**

  * `GET /vehiculos/{id}/demos`, `POST /vehiculos/{id}/demos`, `PUT /demos/{id}`, `DELETE /demos/{id}`

  * `GET /demos/{id}/movimientos`, `POST /demos/{id}/movimientos`, `DELETE /demo-movimientos/{id}`

  * `POST /vehiculos/{id}/ejecutar-demo` — Reproducción asíncrona de demo por WebSocket (valida `es_catalogo` cuando `modo_exhibicion = true`).

* **Inventario, Exhibición y Auditoría:**

  * `GET /modelos`, `POST /modelos`, `GET /unidades`, `POST /unidades`, `PUT /unidades/{id}/editar`, `PUT /unidades/{id}/asignar`, `PUT /unidades/{id}/estado`

  * `GET /mis-vehiculos`

  * `GET /exhibicion/unidades`, `GET /exhibicion/demos/{id_vehiculo}`, `POST /exhibicion/sesiones`

  * `GET /auditoria`

## Instalación, Configuración y Despliegue

1. **Clonar el repositorio frontend:**

   ```
   git clone https://github.com/damidguez/control-iot-excavadora.git
   cd control-iot-excavadora
   
   ```

2. **Configurar la URL del servidor Backend / ngrok:**
   Verifica `assets/js/config.js`, `assets/js/auth.js` y `assets/js/app.js` para asegurar que apunten al dominio activo de tu API FastAPI / túnel `ngrok-free.dev`.

3. **Ejecutar el Backend FastAPI:**

   ```
   pip install fastapi uvicorn pymysql pydantic python-jose passlib[bcrypt]
   uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
   
   ```

## Diseño Adaptable (Responsive & Viewport)

El sistema implementa reglas de medios (`@media queries`) y contenedores adaptables:

* **Escritorio (`min-width: 992px`):** Ajuste preciso de altura para las vistas de gamepad y retroexcavadora 3D (calculando el tamaño real del contenedor y redimensionando con `ResizeObserver`), y desplazamiento vertical habilitado en `admin.html` (`overflow-y: auto` y encabezados `sticky-top`) cuando el contenido de inventario, catálogo de demos, usuarios o auditoría supera el alto de la pantalla.

* **Dispositivos Móviles y Tablets (`max-width: 991.98px`):** Apilamiento vertical de paneles, redimensionamiento táctil de los joysticks y bloqueo de gestos del navegador (`touch-action: none`) sobre las zonas de control para evitar desplazamientos accidentales al maniobrar.

## Créditos y Autoría

* **Institución:** TecNM Campus Pachuca (Instituto Tecnológico de Pachuca)

* **Carrera:** Ingeniería en Sistemas Computacionales

* **Desarrolladora:** Damaris Domínguez Zapata

* **Año:** 2026

## Licencia

Este proyecto se encuentra bajo los términos de la licencia **MIT**.