import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CONFIG } from './config.js';

export class ExcavatorModel {
    constructor(kinematics = CONFIG.KINEMATICS) {
        this.kinematics = kinematics;

        // Jerarquía principal de la excavadora
        this.root = new THREE.Group();
        this.root.name = 'excavator_root';

        this.chassis = new THREE.Group();
        this.chassis.name = 'chassis';

        this.trackLeft = new THREE.Group();
        this.trackLeft.name = 'track_left';

        this.trackRight = new THREE.Group();
        this.trackRight.name = 'track_right';

        this.turret = new THREE.Group();
        this.turret.name = 'turret_pivot';

        this.boom = new THREE.Group();
        this.boom.name = 'boom_pivot';

        this.stick = new THREE.Group();
        this.stick.name = 'stick_pivot';

        this.bucket = new THREE.Group();
        this.bucket.name = 'bucket_pivot';

        this.clawLeft = new THREE.Group();
        this.clawLeft.name = 'claw_left_pivot';

        this.clawRight = new THREE.Group();
        this.clawRight.name = 'claw_right_pivot';

        this.leftBeltLinks = [];
        this.rightBeltLinks = [];
        this.leftRollers = [];
        this.rightRollers = [];

        this.headlightMat = null;
        this.headlightSpotLeft = null;
        this.headlightSpotRight = null;
        this.beaconMat = null;
        this.hornRing = null;
        this._time = 0;
        this._leftBeltOffset = 0;
        this._rightBeltOffset = 0;
        this._clawBounceDir = 0; // 0 = fase inicial, -1 = subiendo todo lento, +1 = bajando todo lento
        this._lastClawCmd = null;
        this._envApplied = false;

        this.pose = {
            turretYaw: 0,
            boomPitch: 0.14,
            stickPitch: 0.22,
            bucketPitch: 0.05,
            clawOpen: 0.26
        };

        this._build();
        this._applyPose();
    }

    _ensureEnvironmentMap() {
        if (this._envApplied) return;
        const scene = this.root.parent;
        if (!scene) return;

        // Busca el renderer si está disponible en la escena o userData para generar reflejos PMREM
        const renderer = scene.userData?.renderer || null;
        if (renderer && !scene.environment) {
            const pmrem = new THREE.PMREMGenerator(renderer);
            const roomEnv = new RoomEnvironment();
            const envRT = pmrem.fromScene(roomEnv, 0.04);
            scene.environment = envRT.texture;
            scene.environmentIntensity = 0.65;
            roomEnv.dispose();
            pmrem.dispose();
        }
        this._envApplied = true;
    }

    _build() {
        const paintYellow = new THREE.MeshStandardMaterial({
            color: 0xf7b917,
            roughness: 0.28,
            metalness: 0.32
        });
        const paintYellowDeep = new THREE.MeshStandardMaterial({
            color: 0xd99204,
            roughness: 0.36,
            metalness: 0.35
        });
        const chassisDark = new THREE.MeshStandardMaterial({
            color: 0x1d232b,
            roughness: 0.52,
            metalness: 0.58
        });
        const trackRubberMat = new THREE.MeshStandardMaterial({
            color: 0x181c22,
            roughness: 0.78,
            metalness: 0.28
        });
        const gunmetalMat = new THREE.MeshStandardMaterial({
            color: 0x56606d,
            roughness: 0.35,
            metalness: 0.85
        });
        const chromeMat = new THREE.MeshStandardMaterial({
            color: 0xf6f9fc,
            roughness: 0.12,
            metalness: 0.96
        });
        const seatMat = new THREE.MeshStandardMaterial({
            color: 0x262b33,
            roughness: 0.75,
            metalness: 0.15
        });
        const cabGlassMat = new THREE.MeshPhysicalMaterial({
            color: 0x7cc4e8,
            roughness: 0.08,
            metalness: 0.1,
            transmission: 0.45,
            transparent: true,
            opacity: 0.52,
            ior: 1.5,
            reflectivity: 0.9
        });

        this.headlightMat = new THREE.MeshStandardMaterial({
            color: 0xfffbe0,
            emissive: 0xffd15c,
            emissiveIntensity: 0.35,
            roughness: 0.15
        });

        this.beaconMat = new THREE.MeshStandardMaterial({
            color: 0xffa61a,
            emissive: 0xff7700,
            emissiveIntensity: 0.45,
            roughness: 0.2
        });

        // 1. Chasis inferior (bastidor en H + corona de giro)
        const centerBox = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.28, 1.38), chassisDark);
        centerBox.position.set(0, 0.54, -0.05);
        centerBox.castShadow = true;
        centerBox.receiveShadow = true;
        this.chassis.add(centerBox);

        const centerTrim = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.07, 1.44), paintYellowDeep);
        centerTrim.position.set(0, 0.67, -0.05);
        centerTrim.castShadow = true;
        this.chassis.add(centerTrim);

        for (const zPos of [0.88, -0.98]) {
            const crossBar = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.18, 0.28), chassisDark);
            crossBar.position.set(0, 0.48, zPos);
            crossBar.castShadow = true;
            crossBar.receiveShadow = true;
            this.chassis.add(crossBar);
        }

        const slewBase = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.9, 0.1, 32), chassisDark);
        slewBase.position.set(0, 0.72, -0.1);
        slewBase.castShadow = true;
        this.chassis.add(slewBase);

        const slewRing = new THREE.Mesh(new THREE.CylinderGeometry(0.77, 0.77, 0.11, 32), gunmetalMat);
        slewRing.position.set(0, 0.81, -0.1);
        slewRing.castShadow = true;
        this.chassis.add(slewRing);

        // 2. Orugas izquierda y derecha
        const halfGauge = (this.kinematics.trackGauge || 1.88) * 0.5;
        this._buildTrackAssembly(
            this.trackLeft,
            -halfGauge,
            trackRubberMat,
            chassisDark,
            gunmetalMat,
            paintYellowDeep,
            this.leftBeltLinks,
            this.leftRollers
        );
        this._buildTrackAssembly(
            this.trackRight,
            halfGauge,
            trackRubberMat,
            chassisDark,
            gunmetalMat,
            paintYellowDeep,
            this.rightBeltLinks,
            this.rightRollers
        );
        this.chassis.add(this.trackLeft, this.trackRight);

        // 3. Plataforma superior (cabina panorámica, contrapeso, motor e iluminación)
        this.turret.position.set(0, 0.87, -0.15);

        const platformBase = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.12, 2.58), chassisDark);
        platformBase.position.set(0, 0.06, -0.22);
        platformBase.castShadow = true;
        platformBase.receiveShadow = true;
        this.turret.add(platformBase);

        // Franja lateral estética en la plataforma
        const sideStripeL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 2.3), paintYellow);
        sideStripeL.position.set(-1.02, 0.08, -0.22);
        this.turret.add(sideStripeL);

        const sideStripeR = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 2.3), paintYellow);
        sideStripeR.position.set(1.02, 0.08, -0.22);
        this.turret.add(sideStripeR);

        // Contrapeso trasero con diseño escalonado
        const cwLower = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.24, 0.92), paintYellowDeep);
        cwLower.position.set(0, 0.24, -1.16);
        cwLower.castShadow = true;
        cwLower.receiveShadow = true;
        this.turret.add(cwLower);

        const cwMain = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.66, 0.84), paintYellow);
        cwMain.position.set(0, 0.67, -1.14);
        cwMain.castShadow = true;
        cwMain.receiveShadow = true;
        this.turret.add(cwMain);

        const cwTopCap = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.06, 0.74), paintYellowDeep);
        cwTopCap.position.set(0, 1.02, -1.12);
        cwTopCap.castShadow = true;
        this.turret.add(cwTopCap);

        const cwGrille = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.36, 0.05), chassisDark);
        cwGrille.position.set(0, 0.68, -1.57);
        this.turret.add(cwGrille);

        for (let i = -2; i <= 2; i++) {
            const louver = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.03, 0.07), gunmetalMat);
            louver.position.set(0, 0.68 + i * 0.065, -1.57);
            this.turret.add(louver);
        }

        // Compartimento de motor (lado derecho)
        const engineBay = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.78, 1.36), paintYellow);
        engineBay.position.set(0.49, 0.51, -0.22);
        engineBay.castShadow = true;
        engineBay.receiveShadow = true;
        this.turret.add(engineBay);

        const engineTopTrim = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.05, 1.28), chassisDark);
        engineTopTrim.position.set(0.49, 0.91, -0.22);
        this.turret.add(engineTopTrim);

        const sideVentPanel = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.4, 0.9), chassisDark);
        sideVentPanel.position.set(0.98, 0.55, -0.24);
        this.turret.add(sideVentPanel);

        // Escape vertical
        const exhaustBase = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.24, 16), chassisDark);
        exhaustBase.position.set(0.78, 1.02, -0.78);
        this.turret.add(exhaustBase);

        const exhaustShield = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.38, 16), gunmetalMat);
        exhaustShield.position.set(0.78, 1.22, -0.78);
        exhaustShield.castShadow = true;
        this.turret.add(exhaustShield);

        const exhaustStack = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.42, 16), chassisDark);
        exhaustStack.position.set(0.78, 1.52, -0.78);
        exhaustStack.castShadow = true;
        this.turret.add(exhaustStack);

        // Cabina del operador con interior y cristales
        const cabBase = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.14, 1.36), chassisDark);
        cabBase.position.set(-0.46, 0.19, 0.22);
        cabBase.castShadow = true;
        this.turret.add(cabBase);

        const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.44, 0.12), seatMat);
        seatBack.position.set(-0.46, 0.56, 0.04);
        this.turret.add(seatBack);

        const seatCushion = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.12, 0.42), seatMat);
        seatCushion.position.set(-0.46, 0.36, 0.24);
        this.turret.add(seatCushion);

        const cabGlass = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.92, 1.22), cabGlassMat);
        cabGlass.position.set(-0.46, 0.72, 0.22);
        this.turret.add(cabGlass);

        // Columnas y marcos de la cabina
        for (const px of [-0.91, -0.01]) {
            for (const pz of [-0.39, 0.83]) {
                const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.96, 0.055), chassisDark);
                pillar.position.set(px, 0.72, pz);
                pillar.castShadow = true;
                this.turret.add(pillar);
            }
        }

        const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.11, 1.44), paintYellow);
        cabRoof.position.set(-0.46, 1.25, 0.22);
        cabRoof.castShadow = true;
        this.turret.add(cabRoof);

        const roofVisor = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.04, 0.24), chassisDark);
        roofVisor.position.set(-0.46, 1.28, 0.94);
        this.turret.add(roofVisor);

        const beaconBase = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.04, 18), chassisDark);
        beaconBase.position.set(-0.46, 1.32, 0.22);
        this.turret.add(beaconBase);

        const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.095, 0.13, 18), this.beaconMat);
        beacon.position.set(-0.46, 1.4, 0.22);
        this.turret.add(beacon);

        // Faros delanteros
        for (const x of [-0.76, 0.76]) {
            const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.17, 0.14), chassisDark);
            bezel.position.set(x, 0.68, 0.52);
            bezel.castShadow = true;
            this.turret.add(bezel);

            const lens = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.11, 0.16), this.headlightMat);
            lens.position.set(x, 0.68, 0.53);
            this.turret.add(lens);
        }

        this.headlightSpotLeft = new THREE.SpotLight(0xfff1a8, 0.6, 18, Math.PI / 6, 0.55);
        this.headlightSpotLeft.position.set(-0.76, 0.75, 0.62);
        this.headlightSpotLeft.target.position.set(-0.76, 0, 7.5);
        this.turret.add(this.headlightSpotLeft, this.headlightSpotLeft.target);

        this.headlightSpotRight = new THREE.SpotLight(0xfff1a8, 0.6, 18, Math.PI / 6, 0.55);
        this.headlightSpotRight.position.set(0.76, 0.75, 0.62);
        this.headlightSpotRight.target.position.set(0.76, 0, 7.5);
        this.turret.add(this.headlightSpotRight, this.headlightSpotRight.target);

        // Indicador visual de claxon (CMD 8)
        const hornGeo = new THREE.RingGeometry(0.45, 0.62, 32);
        const hornMat = new THREE.MeshBasicMaterial({
            color: 0x58a6ff,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0
        });
        this.hornRing = new THREE.Mesh(hornGeo, hornMat);
        this.hornRing.position.set(-0.46, 1.65, 0.22);
        this.hornRing.rotation.x = -Math.PI / 2;
        this.turret.add(this.hornRing);

        // 4. Brazo principal -> Brazo secundario -> Cucharón / Garra
        this.boom.position.set(0.24, 0.56, 0.42);

        const boomPin = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.38, 18), chromeMat);
        boomPin.rotation.z = Math.PI / 2;
        this.boom.add(boomPin);

        const boomLower = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.34, 1.34), paintYellow);
        boomLower.position.set(0, 0.24, 0.58);
        boomLower.rotation.x = -0.34;
        boomLower.castShadow = true;
        this.boom.add(boomLower);

        const boomUpper = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.3, 0.9), paintYellow);
        boomUpper.position.set(0, 0.66, 1.42);
        boomUpper.rotation.x = -0.14;
        boomUpper.castShadow = true;
        this.boom.add(boomUpper);

        const boomCylinder = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.72, 16), chassisDark);
        boomCylinder.position.set(0, 0.14, 0.46);
        boomCylinder.rotation.x = Math.PI / 2 - 0.38;
        boomCylinder.castShadow = true;
        this.boom.add(boomCylinder);

        const boomRod = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.68, 16), chromeMat);
        boomRod.position.set(0, 0.34, 0.86);
        boomRod.rotation.x = Math.PI / 2 - 0.38;
        boomRod.castShadow = true;
        this.boom.add(boomRod);

        this.stick.position.set(0, 0.76, 1.82);

        const stickPin = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.34, 18), chromeMat);
        stickPin.rotation.z = Math.PI / 2;
        this.stick.add(stickPin);

        const stickArm = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.24, 1.28), paintYellow);
        stickArm.position.set(0, -0.28, 0.44);
        stickArm.rotation.x = 0.46;
        stickArm.castShadow = true;
        this.stick.add(stickArm);

        const stickCylinder = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.56, 14), chassisDark);
        stickCylinder.position.set(0, 0.12, 0.26);
        stickCylinder.rotation.x = Math.PI / 2 + 0.12;
        this.stick.add(stickCylinder);

        const stickRod = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.48, 14), chromeMat);
        stickRod.position.set(0, 0.02, 0.64);
        stickRod.rotation.x = Math.PI / 2 + 0.12;
        this.stick.add(stickRod);

        this.bucket.position.set(0, -0.54, 0.96);

        const bucketPin = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.98, 18), chromeMat);
        bucketPin.rotation.z = Math.PI / 2;
        this.bucket.add(bucketPin);

        const bucketBack = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.54, 0.14), paintYellow);
        bucketBack.position.set(0, -0.18, 0.06);
        bucketBack.castShadow = true;
        this.bucket.add(bucketBack);

        const bucketFloor = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.14, 0.74), paintYellowDeep);
        bucketFloor.position.set(0, -0.43, -0.26);
        bucketFloor.castShadow = true;
        this.bucket.add(bucketFloor);

        for (const sideX of [-0.45, 0.45]) {
            const sidePlate = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.48, 0.68), chassisDark);
            sidePlate.position.set(sideX, -0.22, -0.24);
            sidePlate.castShadow = true;
            this.bucket.add(sidePlate);

            const rib = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.48), gunmetalMat);
            rib.position.set(sideX * 1.02, -0.34, -0.22);
            rib.rotation.x = 0.25;
            this.bucket.add(rib);
        }

        for (let i = -2; i <= 2; i++) {
            const toothBase = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.16), chassisDark);
            toothBase.position.set(i * 0.19, -0.43, -0.66);
            toothBase.castShadow = true;
            this.bucket.add(toothBase);

            const toothTip = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.24, 6), chromeMat);
            toothTip.position.set(i * 0.19, -0.43, -0.82);
            toothTip.rotation.x = -Math.PI / 2;
            toothTip.castShadow = true;
            this.bucket.add(toothTip);
        }

        this.clawLeft.position.set(-0.26, -0.06, -0.12);
        this.clawRight.position.set(0.26, -0.06, -0.12);

        const buildJaw = (jawGroup, dirSign) => {
            const pivotPin = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.18, 14), chromeMat);
            pivotPin.rotation.z = Math.PI / 2;
            jawGroup.add(pivotPin);

            const upperArm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.56), paintYellow);
            upperArm.position.set(0, -0.08, -0.26);
            upperArm.rotation.x = 0.28;
            upperArm.castShadow = true;
            jawGroup.add(upperArm);

            const lowerHook = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, 0.44), chassisDark);
            lowerHook.position.set(0, -0.26, -0.52);
            lowerHook.rotation.x = 0.85;
            lowerHook.castShadow = true;
            jawGroup.add(lowerHook);

            const clawTip = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 6), gunmetalMat);
            clawTip.position.set(0, -0.41, -0.66);
            clawTip.rotation.x = Math.PI * 0.78;
            clawTip.castShadow = true;
            jawGroup.add(clawTip);

            const actuator = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.34, 12), chromeMat);
            actuator.position.set(dirSign * 0.04, 0.08, -0.22);
            actuator.rotation.x = Math.PI / 2 - 0.32;
            jawGroup.add(actuator);
        };

        buildJaw(this.clawLeft, -1);
        buildJaw(this.clawRight, 1);

        this.bucket.add(this.clawLeft, this.clawRight);
        this.stick.add(this.bucket);
        this.boom.add(this.stick);
        this.turret.add(this.boom);
        this.chassis.add(this.turret);
        this.root.add(this.chassis);
    }

    _buildTrackAssembly(targetGroup, posX, padMat, frameMat, sprocketMat, accentMat, beltList, rollerList) {
        targetGroup.position.set(posX, 0.34, 0);

        const trackWidth = 0.48;
        const trackLength = 3.16;
        const endWheelRadius = 0.33;
        const bottomRollerRadius = 0.13;
        const topRollerRadius = 0.1;

        const sideFrame = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, trackLength - 0.56), frameMat);
        sideFrame.position.set(0, 0.02, 0);
        sideFrame.castShadow = true;
        sideFrame.receiveShadow = true;
        targetGroup.add(sideFrame);

        for (const endZ of [-1.25, 1.25]) {
            const endWheel = new THREE.Mesh(
                new THREE.CylinderGeometry(endWheelRadius, endWheelRadius, trackWidth * 0.84, 22).rotateZ(Math.PI / 2),
                sprocketMat
            );
            endWheel.position.set(0, 0, endZ);
            endWheel.castShadow = true;
            targetGroup.add(endWheel);

            const hubCap = new THREE.Mesh(
                new THREE.CylinderGeometry(0.11, 0.11, trackWidth * 0.94, 14).rotateZ(Math.PI / 2),
                accentMat
            );
            hubCap.position.set(0, 0, endZ);
            targetGroup.add(hubCap);

            rollerList.push(endWheel);
        }

        for (const rz of [-0.72, -0.24, 0.24, 0.72]) {
            const botRoller = new THREE.Mesh(
                new THREE.CylinderGeometry(bottomRollerRadius, bottomRollerRadius, trackWidth * 0.78, 16).rotateZ(Math.PI / 2),
                frameMat
            );
            botRoller.position.set(0, -0.17, rz);
            botRoller.castShadow = true;
            targetGroup.add(botRoller);
            rollerList.push(botRoller);
        }

        for (const tz of [-0.55, 0.55]) {
            const topRoller = new THREE.Mesh(
                new THREE.CylinderGeometry(topRollerRadius, topRollerRadius, trackWidth * 0.72, 14).rotateZ(Math.PI / 2),
                sprocketMat
            );
            topRoller.position.set(0, 0.19, tz);
            targetGroup.add(topRoller);
            rollerList.push(topRoller);
        }

        const linkCount = 28;
        const shoeGeo = new THREE.BoxGeometry(trackWidth, 0.05, 0.16);
        const grouserGeo = new THREE.BoxGeometry(trackWidth * 0.82, 0.04, 0.05);

        for (let i = 0; i < linkCount; i++) {
            const linkGroup = new THREE.Group();
            const shoe = new THREE.Mesh(shoeGeo, padMat);
            shoe.castShadow = true;
            shoe.receiveShadow = true;

            const grouser = new THREE.Mesh(grouserGeo, frameMat);
            grouser.position.set(0, -0.04, 0);

            linkGroup.add(shoe, grouser);
            linkGroup.userData.phase = i / linkCount;
            targetGroup.add(linkGroup);
            beltList.push(linkGroup);
        }

        this._updateBeltLinks(beltList, 0, trackLength * 0.5, endWheelRadius);
    }

    _updateBeltLinks(beltList, offset, halfLen, radius) {
        const straightLen = Math.max(0.4, halfLen * 2 - radius * 2);
        const perimeter = straightLen * 2 + Math.PI * radius * 2;

        beltList.forEach((link) => {
            const basePhase = link.userData.phase || 0;
            const dist = (((basePhase * perimeter) + offset) % perimeter + perimeter) % perimeter;

            if (dist < straightLen) {
                const z = -straightLen * 0.5 + dist;
                link.position.set(0, -radius - 0.02, z);
                link.rotation.x = 0;
            } else if (dist < straightLen + Math.PI * radius) {
                const arcDist = dist - straightLen;
                const angle = arcDist / radius;
                link.position.set(0, -Math.cos(angle) * radius - 0.02, straightLen * 0.5 + Math.sin(angle) * radius);
                link.rotation.x = angle;
            } else if (dist < straightLen * 2 + Math.PI * radius) {
                const topDist = dist - (straightLen + Math.PI * radius);
                const z = straightLen * 0.5 - topDist;
                link.position.set(0, radius - 0.02, z);
                link.rotation.x = Math.PI;
            } else {
                const arcDist = dist - (straightLen * 2 + Math.PI * radius);
                const angle = Math.PI + arcDist / radius;
                link.position.set(0, -Math.cos(angle) * radius - 0.02, -straightLen * 0.5 + Math.sin(angle) * radius);
                link.rotation.x = angle;
            }
        });
    }

    _applyPose() {
        const { limits } = this.kinematics;
        const yawMin = limits?.turretYaw?.min ?? -Math.PI;
        const yawMax = limits?.turretYaw?.max ?? Math.PI;

        this.pose.turretYaw = THREE.MathUtils.clamp(this.pose.turretYaw, yawMin, yawMax);
        this.pose.boomPitch = THREE.MathUtils.clamp(this.pose.boomPitch, limits.boomPitch.min, limits.boomPitch.max);
        this.pose.stickPitch = THREE.MathUtils.clamp(this.pose.stickPitch, limits.stickPitch.min, limits.stickPitch.max);
        this.pose.bucketPitch = THREE.MathUtils.clamp(this.pose.bucketPitch, limits.bucketPitch.min, limits.bucketPitch.max);
        this.pose.clawOpen = THREE.MathUtils.clamp(this.pose.clawOpen, limits.clawAngle.min, limits.clawAngle.max);

        this.turret.rotation.y = this.pose.turretYaw;
        this.boom.rotation.x = this.pose.boomPitch;
        this.stick.rotation.x = this.pose.stickPitch;
        this.bucket.rotation.x = this.pose.bucketPitch;

        this.clawLeft.rotation.z = this.pose.clawOpen;
        this.clawRight.rotation.z = -this.pose.clawOpen;
    }

    _stepClawVertical(dt, directionSign) {
        const { limits } = this.kinematics;
        const boomSpeed = (this.kinematics.boomSpeed || 0.75) * dt;
        const stickSpeed = (this.kinematics.stickSpeed || 0.85) * dt;
        const bucketSpeed = (this.kinematics.bucketSpeed || 0.95) * dt;
        const clawSpeed = (this.kinematics.clawSpeed || 1.15) * dt;

        const atBoomMin = this.pose.boomPitch <= limits.boomPitch.min + 1e-4;
        const atBoomMax = this.pose.boomPitch >= limits.boomPitch.max - 1e-4;

        if (directionSign < 0) {
            if (this._clawBounceDir === 0 && atBoomMin) {
                this._clawBounceDir = 1;
            } else if (this._clawBounceDir === 1 && atBoomMax) {
                this._clawBounceDir = -1;
            } else if (this._clawBounceDir === -1 && atBoomMin) {
                this._clawBounceDir = 1;
            }

            if (this._clawBounceDir === 1) {
                this.pose.boomPitch += boomSpeed * 0.45;
                this.pose.stickPitch += stickSpeed * 0.45;
                this.pose.bucketPitch -= bucketSpeed * 0.45;
                this.pose.clawOpen -= clawSpeed * 0.45;
            } else {
                const factor = this._clawBounceDir === -1 ? 0.45 : 1.0;
                this.pose.boomPitch -= boomSpeed * factor;
                this.pose.stickPitch -= stickSpeed * factor;
                this.pose.bucketPitch += bucketSpeed * factor;
                this.pose.clawOpen += clawSpeed * factor;
            }
        } else {
            if (this._clawBounceDir === 0 && atBoomMax) {
                this._clawBounceDir = -1;
            } else if (this._clawBounceDir === -1 && atBoomMin) {
                this._clawBounceDir = 1;
            } else if (this._clawBounceDir === 1 && atBoomMax) {
                this._clawBounceDir = -1;
            }

            if (this._clawBounceDir === -1) {
                this.pose.boomPitch -= boomSpeed * 0.45;
                this.pose.stickPitch -= stickSpeed * 0.45;
                this.pose.bucketPitch += bucketSpeed * 0.45;
                this.pose.clawOpen += clawSpeed * 0.45;
            } else {
                const factor = this._clawBounceDir === 1 ? 0.45 : 1.0;
                this.pose.boomPitch += boomSpeed * factor;
                this.pose.stickPitch += stickSpeed * factor;
                this.pose.bucketPitch -= bucketSpeed * factor;
                this.pose.clawOpen -= clawSpeed * factor;
            }
        }
    }

    setLights(enabled) {
        this.headlightMat.emissiveIntensity = enabled ? 2.6 : 0.35;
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
        this._ensureEnvironmentMap();
        this._time += dt;
        this.setLights(lightOn);

        if (activeCommand !== this._lastClawCmd) {
            this._clawBounceDir = 0;
            this._lastClawCmd = activeCommand;
        }

        this.beaconMat.emissiveIntensity = lightOn
            ? 1.4 + Math.sin(this._time * 10) * 0.8
            : 0.35 + Math.sin(this._time * 3) * 0.15;

        if (this.hornRing && this.hornRing.material.opacity > 0.01) {
            this.hornRing.scale.addScalar(dt * 3.6);
            this.hornRing.material.opacity = Math.max(0, this.hornRing.material.opacity - dt * 1.8);
        }

        const { linearSpeed, yawSpeed, turretSpeed, trackGauge } = this.kinematics;
        const gauge = trackGauge || 1.88;
        const rotSpeed = turretSpeed || 1.15;

        let vL = 0;
        let vR = 0;

        switch (activeCommand) {
            case 2: // ADELANTE
                vL = linearSpeed;
                vR = linearSpeed;
                break;
            case 1: // ATRAS
                vL = -linearSpeed;
                vR = -linearSpeed;
                break;
            case 3: // GIRO_IZQUIERDA -> solo cabina/torreta a la izquierda
                this.pose.turretYaw += rotSpeed * dt;
                break;
            case 4: // GIRO_DERECHA -> solo cabina/torreta a la derecha
                this.pose.turretYaw -= rotSpeed * dt;
                break;
            case 12: // IZQUIERDA (Rotación izquierda) -> todo junto sobre orugas
                vL = -yawSpeed * gauge * 0.55;
                vR = yawSpeed * gauge * 0.55;
                break;
            case 11: // DERECHA (Rotación derecha) -> todo junto sobre orugas
                vL = yawSpeed * gauge * 0.55;
                vR = -yawSpeed * gauge * 0.55;
                break;
            case 9: // GARRA_ARRIBA
                this._stepClawVertical(dt, -1);
                break;
            case 10: // GARRA_ABAJO
                this._stepClawVertical(dt, 1);
                break;
            default:
                break;
        }

        const vAvg = (vL + vR) * 0.5;
        const omega = (vR - vL) / gauge;

        if (Math.abs(vAvg) > 1e-4) {
            this.root.translateZ(vAvg * dt);
        }
        if (Math.abs(omega) > 1e-4) {
            this.root.rotation.y += omega * dt;
        }

        const wheelRadius = 0.33;
        if (Math.abs(vL) > 1e-4) {
            this._leftBeltOffset += vL * 1.35 * dt;
            this._updateBeltLinks(this.leftBeltLinks, this._leftBeltOffset, 1.58, wheelRadius);
            this.leftRollers.forEach((r) => { r.rotation.x += (vL / wheelRadius) * dt; });
        }
        if (Math.abs(vR) > 1e-4) {
            this._rightBeltOffset += vR * 1.35 * dt;
            this._updateBeltLinks(this.rightBeltLinks, this._rightBeltOffset, 1.58, wheelRadius);
            this.rightRollers.forEach((r) => { r.rotation.x += (vR / wheelRadius) * dt; });
        }

        this._applyPose();
    }
}