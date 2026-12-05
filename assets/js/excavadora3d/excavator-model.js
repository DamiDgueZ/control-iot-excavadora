import * as THREE from 'three';

export class ExcavatorModel {
    constructor() {
        this.root = new THREE.Group();
        this.chassis = new THREE.Group();
        this.turret = new THREE.Group();
        this.boom = new THREE.Group();
        this.stick = new THREE.Group();
        this.bucket = new THREE.Group();

        this.wheels = [];
        this.frontWheelPivots = [];
        this.headlightMat = null;
        this.headlightSpotLeft = null;
        this.headlightSpotRight = null;
        this.beaconMat = null;
        this.hornRing = null;
        this._time = 0;

        this._build();
    }

    _build() {
        const yellowMat = new THREE.MeshStandardMaterial({
            color: 0xf5b719,
            roughness: 0.34,
            metalness: 0.25
        });
        const accentYellowMat = new THREE.MeshStandardMaterial({
            color: 0xe09f0e,
            roughness: 0.4,
            metalness: 0.2
        });
        const darkMetalMat = new THREE.MeshStandardMaterial({
            color: 0x1e232a,
            roughness: 0.65,
            metalness: 0.35
        });
        const tireMat = new THREE.MeshStandardMaterial({
            color: 0x15181c,
            roughness: 0.85,
            metalness: 0.08
        });
        const rimMat = new THREE.MeshStandardMaterial({
            color: 0xc9d1d9,
            roughness: 0.3,
            metalness: 0.8
        });
        const chromeMat = new THREE.MeshStandardMaterial({
            color: 0xe6edf3,
            roughness: 0.18,
            metalness: 0.9
        });
        const glassMat = new THREE.MeshStandardMaterial({
            color: 0x1b3b4d,
            roughness: 0.12,
            metalness: 0.55,
            transparent: true,
            opacity: 0.82
        });

        this.headlightMat = new THREE.MeshStandardMaterial({
            color: 0xfff7cc,
            emissive: 0xffd166,
            emissiveIntensity: 0.25,
            roughness: 0.2
        });

        this.beaconMat = new THREE.MeshStandardMaterial({
            color: 0xff9f1c,
            emissive: 0xff7b00,
            emissiveIntensity: 0.4,
            roughness: 0.25
        });

        // Chasis inferior reforzado
        const lowerFrame = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.42, 3.55), darkMetalMat);
        lowerFrame.position.set(0, 0.78, 0);
        lowerFrame.castShadow = true;
        lowerFrame.receiveShadow = true;
        this.chassis.add(lowerFrame);

        const upperDeck = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.22, 3.3), yellowMat);
        upperDeck.position.set(0, 1.02, -0.05);
        upperDeck.castShadow = true;
        upperDeck.receiveShadow = true;
        this.chassis.add(upperDeck);

        // Ruedas con rines, centro y guardafangos
        const wheelGeo = new THREE.CylinderGeometry(0.68, 0.68, 0.52, 24);
        wheelGeo.rotateZ(Math.PI / 2);

        const rimGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.55, 16);
        rimGeo.rotateZ(Math.PI / 2);

        const hubGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.59, 12);
        hubGeo.rotateZ(Math.PI / 2);

        const fenderGeo = new THREE.CylinderGeometry(0.76, 0.76, 0.58, 18, 1, true, -Math.PI * 0.35, Math.PI * 0.7);
        fenderGeo.rotateZ(Math.PI / 2);

        const wheelConfigs = [
            { x: -1.25, y: 0.68, z: 1.25, front: true },
            { x: 1.25, y: 0.68, z: 1.25, front: true },
            { x: -1.25, y: 0.68, z: -1.25, front: false },
            { x: 1.25, y: 0.68, z: -1.25, front: false }
        ];

        for (const cfg of wheelConfigs) {
            const pivot = new THREE.Group();
            pivot.position.set(cfg.x, cfg.y, cfg.z);

            const spinGroup = new THREE.Group();
            const tire = new THREE.Mesh(wheelGeo, tireMat);
            tire.castShadow = true;
            tire.receiveShadow = true;

            const rim = new THREE.Mesh(rimGeo, rimMat);
            const hub = new THREE.Mesh(hubGeo, darkMetalMat);

            // Tacos/tread simples para notar mejor el giro
            for (let i = 0; i < 8; i++) {
                const angle = (i / 8) * Math.PI * 2;
                const lug = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.08, 0.12), accentYellowMat);
                lug.position.set(0, Math.cos(angle) * 0.69, Math.sin(angle) * 0.69);
                lug.rotation.x = -angle;
                spinGroup.add(lug);
            }

            spinGroup.add(tire, rim, hub);
            pivot.add(spinGroup);
            this.chassis.add(pivot);
            this.wheels.push(spinGroup);

            if (cfg.front) {
                this.frontWheelPivots.push(pivot);
            }

            const fender = new THREE.Mesh(fenderGeo, darkMetalMat);
            fender.position.set(cfg.x, cfg.y, cfg.z);
            fender.rotation.x = Math.PI / 2;
            fender.castShadow = true;
            this.chassis.add(fender);
        }

        // Torreta / carrocería superior
        this.turret.position.set(0, 1.13, -0.25);

        const engineHood = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.72, 1.45), yellowMat);
        engineHood.position.set(0, 0.36, -0.35);
        engineHood.castShadow = true;
        engineHood.receiveShadow = true;
        this.turret.add(engineHood);

        // Parrilla frontal con barras
        const grilleFrame = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.46, 0.12), darkMetalMat);
        grilleFrame.position.set(0, 0.42, 0.42);
        this.turret.add(grilleFrame);

        for (let i = -2; i <= 2; i++) {
            const slat = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.04, 0.15), rimMat);
            slat.position.set(0, 0.42 + i * 0.075, 0.42);
            this.turret.add(slat);
        }

        // Tubo de escape vertical
        const exhaustPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 1.25, 12), darkMetalMat);
        exhaustPipe.position.set(0.72, 1.05, -0.75);
        exhaustPipe.castShadow = true;
        this.turret.add(exhaustPipe);

        // Cabina con cristales y techo
        const cabBase = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.18, 1.38), darkMetalMat);
        cabBase.position.set(-0.1, 0.8, 0.15);
        cabBase.castShadow = true;
        this.turret.add(cabBase);

        const cabGlass = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.86, 1.26), glassMat);
        cabGlass.position.set(-0.1, 1.32, 0.15);
        cabGlass.castShadow = true;
        this.turret.add(cabGlass);

        const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.14, 1.44), yellowMat);
        cabRoof.position.set(-0.1, 1.81, 0.15);
        cabRoof.castShadow = true;
        this.turret.add(cabRoof);

        // Baliza / torreta ámbar en el techo
        const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.18, 14), this.beaconMat);
        beacon.position.set(-0.1, 1.96, 0.15);
        this.turret.add(beacon);

        // Faros delanteros + haces de luz
        for (const x of [-0.62, 0.62]) {
            const housing = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.16), darkMetalMat);
            housing.position.set(x, 0.56, 0.44);
            this.turret.add(housing);

            const lens = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.15, 0.18), this.headlightMat);
            lens.position.set(x, 0.56, 0.45);
            this.turret.add(lens);
        }

        this.headlightSpotLeft = new THREE.SpotLight(0xfff1a8, 0.6, 18, Math.PI / 6, 0.55);
        this.headlightSpotLeft.position.set(-0.62, 0.65, 0.55);
        this.headlightSpotLeft.target.position.set(-0.62, 0, 7.5);
        this.turret.add(this.headlightSpotLeft, this.headlightSpotLeft.target);

        this.headlightSpotRight = new THREE.SpotLight(0xfff1a8, 0.6, 18, Math.PI / 6, 0.55);
        this.headlightSpotRight.position.set(0.62, 0.65, 0.55);
        this.headlightSpotRight.target.position.set(0.62, 0, 7.5);
        this.turret.add(this.headlightSpotRight, this.headlightSpotRight.target);

        // Anillo visual de claxon / sonido (CMD 8)
        const hornGeo = new THREE.RingGeometry(0.5, 0.68, 28);
        const hornMat = new THREE.MeshBasicMaterial({
            color: 0x58a6ff,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0
        });
        this.hornRing = new THREE.Mesh(hornGeo, hornMat);
        this.hornRing.position.set(-0.1, 2.25, 0.15);
        this.hornRing.rotation.x = -Math.PI / 2;
        this.turret.add(this.hornRing);

        // Brazo articulado (Pluma -> Balancín -> Cuchara/Garra) + pistón
        this.boom.position.set(0.45, 0.65, 0.42);
        this.boom.rotation.x = 0.25;

        const boomBeam = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 1.75), yellowMat);
        boomBeam.position.set(0, 0.32, 0.78);
        boomBeam.rotation.x = -0.36;
        boomBeam.castShadow = true;
        this.boom.add(boomBeam);

        const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.15, 12), chromeMat);
        piston.position.set(0, 0.12, 0.55);
        piston.rotation.x = Math.PI / 2 - 0.15;
        piston.castShadow = true;
        this.boom.add(piston);

        this.stick.position.set(0, 0.62, 1.52);
        this.stick.rotation.x = 0.25;

        const stickBeam = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.28, 1.15), darkMetalMat);
        stickBeam.position.set(0, -0.22, 0.42);
        stickBeam.rotation.x = 0.42;
        stickBeam.castShadow = true;
        this.stick.add(stickBeam);

        this.bucket.position.set(0, -0.42, 0.92);

        const bucketBack = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.58, 0.16), yellowMat);
        bucketBack.position.set(0, -0.15, 0.08);
        bucketBack.castShadow = true;
        this.bucket.add(bucketBack);

        const bucketFloor = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.14, 0.72), yellowMat);
        bucketFloor.position.set(0, -0.42, -0.24);
        bucketFloor.castShadow = true;
        this.bucket.add(bucketFloor);

        // Dientes metálicos de la cuchara
        for (let i = -2; i <= 2; i++) {
            const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.24, 6), rimMat);
            tooth.position.set(i * 0.19, -0.43, -0.68);
            tooth.rotation.x = -Math.PI / 2;
            tooth.castShadow = true;
            this.bucket.add(tooth);
        }

        this.stick.add(this.bucket);
        this.boom.add(this.stick);
        this.turret.add(this.boom);
        this.chassis.add(this.turret);
        this.root.add(this.chassis);
    }

    setLights(enabled) {
        this.headlightMat.emissiveIntensity = enabled ? 2.6 : 0.25;
        const spotIntensity = enabled ? 7.5 : 0.6;
        this.headlightSpotLeft.intensity = spotIntensity;
        this.headlightSpotRight.intensity = spotIntensity;
    }

    triggerHorn() {
        if (this.hornRing) {
            this.hornRing.scale.set(0.6, 0.6, 1);
            this.hornRing.material.opacity = 0.95;
        }
    }

    update(dt, activeCommand, lightOn) {
        this._time += dt;
        this.setLights(lightOn);

        // Pulso sutil de la baliza
        this.beaconMat.emissiveIntensity = lightOn
            ? 1.4 + Math.sin(this._time * 10) * 0.8
            : 0.35 + Math.sin(this._time * 3) * 0.15;

        if (this.hornRing && this.hornRing.material.opacity > 0.01) {
            this.hornRing.scale.addScalar(dt * 3.6);
            this.hornRing.material.opacity = Math.max(0, this.hornRing.material.opacity - dt * 1.8);
        }

        const moveSpeed = 3.2;
        const turnSpeed = 1.35;
        const wheelSpin = 4.4;

        let targetSteer = 0;
        let targetTurretYaw = 0;

        switch (activeCommand) {
            case 2: // ADELANTE
                this.root.translateZ(moveSpeed * dt);
                this.wheels.forEach((w) => { w.rotation.x += wheelSpin * dt; });
                break;
            case 1: // ATRAS
                this.root.translateZ(-moveSpeed * dt);
                this.wheels.forEach((w) => { w.rotation.x -= wheelSpin * dt; });
                break;
            case 3: // GIRO_IZQUIERDA
                targetSteer = 0.35;
                this.root.rotation.y += turnSpeed * dt;
                this.root.translateZ(moveSpeed * 0.68 * dt);
                this.wheels.forEach((w) => { w.rotation.x += wheelSpin * 0.68 * dt; });
                break;
            case 4: // GIRO_DERECHA
                targetSteer = -0.35;
                this.root.rotation.y -= turnSpeed * dt;
                this.root.translateZ(moveSpeed * 0.68 * dt);
                this.wheels.forEach((w) => { w.rotation.x += wheelSpin * 0.68 * dt; });
                break;
            case 12: // IZQUIERDA (rotación sobre eje / torreta)
                targetTurretYaw = 0.35;
                this.root.rotation.y += turnSpeed * 1.15 * dt;
                break;
            case 11: // DERECHA (rotación sobre eje / torreta)
                targetTurretYaw = -0.35;
                this.root.rotation.y -= turnSpeed * 1.15 * dt;
                break;
            case 9: // GARRA_ARRIBA
                this.boom.rotation.x = THREE.MathUtils.clamp(this.boom.rotation.x - 0.85 * dt, -0.45, 0.85);
                this.stick.rotation.x = THREE.MathUtils.clamp(this.stick.rotation.x - 0.55 * dt, -0.4, 0.75);
                this.bucket.rotation.x = THREE.MathUtils.clamp(this.bucket.rotation.x + 0.65 * dt, -0.5, 0.65);
                break;
            case 10: // GARRA_ABAJO
                this.boom.rotation.x = THREE.MathUtils.clamp(this.boom.rotation.x + 0.85 * dt, -0.45, 0.85);
                this.stick.rotation.x = THREE.MathUtils.clamp(this.stick.rotation.x + 0.55 * dt, -0.4, 0.75);
                this.bucket.rotation.x = THREE.MathUtils.clamp(this.bucket.rotation.x - 0.65 * dt, -0.5, 0.65);
                break;
            default:
                break;
        }

        this.frontWheelPivots.forEach((pivot) => {
            pivot.rotation.y = THREE.MathUtils.lerp(pivot.rotation.y, targetSteer, dt * 8);
        });
        this.turret.rotation.y = THREE.MathUtils.lerp(this.turret.rotation.y, targetTurretYaw, dt * 6);
    }
}