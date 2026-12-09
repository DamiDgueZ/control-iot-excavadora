import * as THREE from 'three';
import { CONFIG } from './config.js';

export class ExcavatorModel {
    constructor(kinematics = CONFIG.KINEMATICS) {
        this.kinematics = kinematics;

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

        this.pose = {
            turretYaw: 0,
            boomPitch: 0.18,
            stickPitch: 0.25,
            bucketPitch: 0.0,
            clawOpen: 0.28
        };

        this._build();
        this._applyPose();
    }

    _build() {
        const yellowMat = new THREE.MeshStandardMaterial({
            color: 0xf5b719,
            roughness: 0.34,
            metalness: 0.25
        });
        const darkMetalMat = new THREE.MeshStandardMaterial({
            color: 0x1c2128,
            roughness: 0.62,
            metalness: 0.42
        });
        const trackMat = new THREE.MeshStandardMaterial({
            color: 0x14171c,
            roughness: 0.85,
            metalness: 0.28
        });
        const steelMat = new THREE.MeshStandardMaterial({
            color: 0x9aa5b1,
            roughness: 0.3,
            metalness: 0.82
        });
        const chromeMat = new THREE.MeshStandardMaterial({
            color: 0xf0f6fc,
            roughness: 0.14,
            metalness: 0.94
        });
        const glassMat = new THREE.MeshStandardMaterial({
            color: 0x183446,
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

        // 1. Chasis inferior
        const centerCrossbeam = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.34, 1.35), darkMetalMat);
        centerCrossbeam.position.set(0, 0.56, -0.1);
        centerCrossbeam.castShadow = true;
        centerCrossbeam.receiveShadow = true;
        this.chassis.add(centerCrossbeam);

        const swingRing = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.82, 0.14, 24), steelMat);
        swingRing.position.set(0, 0.78, -0.1);
        swingRing.castShadow = true;
        this.chassis.add(swingRing);

        // 2. Orugas izquierda y derecha
        const halfGauge = this.kinematics.trackGauge * 0.5;
        this._buildTrackAssembly(this.trackLeft, -halfGauge, trackMat, darkMetalMat, steelMat, this.leftBeltLinks, this.leftRollers);
        this._buildTrackAssembly(this.trackRight, halfGauge, trackMat, darkMetalMat, steelMat, this.rightBeltLinks, this.rightRollers);
        this.chassis.add(this.trackLeft, this.trackRight);

        // 3. Plataforma giratoria
        this.turret.position.set(0, 0.86, -0.15);

        const counterweight = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.88, 0.92), yellowMat);
        counterweight.position.set(0, 0.48, -1.18);
        counterweight.castShadow = true;
        counterweight.receiveShadow = true;
        this.turret.add(counterweight);

        const counterweightTrim = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.14, 0.95), darkMetalMat);
        counterweightTrim.position.set(0, 0.12, -1.18);
        this.turret.add(counterweightTrim);

        const engineBay = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.78, 1.32), yellowMat);
        engineBay.position.set(0, 0.45, -0.18);
        engineBay.castShadow = true;
        engineBay.receiveShadow = true;
        this.turret.add(engineBay);

        const exhaustPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.65, 12), darkMetalMat);
        exhaustPipe.position.set(0.74, 1.05, -0.68);
        exhaustPipe.castShadow = true;
        this.turret.add(exhaustPipe);

        const cabBase = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.16, 1.34), darkMetalMat);
        cabBase.position.set(-0.42, 0.92, 0.25);
        cabBase.castShadow = true;
        this.turret.add(cabBase);

        const cabGlass = new THREE.Mesh(new THREE.BoxGeometry(0.90, 0.92, 1.24), glassMat);
        cabGlass.position.set(-0.42, 1.44, 0.25);
        cabGlass.castShadow = true;
        this.turret.add(cabGlass);

        const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.12, 1.40), yellowMat);
        cabRoof.position.set(-0.42, 1.96, 0.25);
        cabRoof.castShadow = true;
        this.turret.add(cabRoof);

        const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.15, 14), this.beaconMat);
        beacon.position.set(-0.42, 2.09, 0.25);
        this.turret.add(beacon);

        for (const x of [-0.72, 0.72]) {
            const housing = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.14), darkMetalMat);
            housing.position.set(x, 0.68, 0.52);
            this.turret.add(housing);

            const lens = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.11, 0.16), this.headlightMat);
            lens.position.set(x, 0.68, 0.53);
            this.turret.add(lens);
        }

        this.headlightSpotLeft = new THREE.SpotLight(0xfff1a8, 0.6, 18, Math.PI / 6, 0.55);
        this.headlightSpotLeft.position.set(-0.72, 0.75, 0.62);
        this.headlightSpotLeft.target.position.set(-0.72, 0, 7.5);
        this.turret.add(this.headlightSpotLeft, this.headlightSpotLeft.target);

        this.headlightSpotRight = new THREE.SpotLight(0xfff1a8, 0.6, 18, Math.PI / 6, 0.55);
        this.headlightSpotRight.position.set(0.72, 0.75, 0.62);
        this.headlightSpotRight.target.position.set(0.72, 0, 7.5);
        this.turret.add(this.headlightSpotRight, this.headlightSpotRight.target);

        const hornGeo = new THREE.RingGeometry(0.45, 0.62, 28);
        const hornMat = new THREE.MeshBasicMaterial({
            color: 0x58a6ff,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0
        });
        this.hornRing = new THREE.Mesh(hornGeo, hornMat);
        this.hornRing.position.set(-0.42, 2.35, 0.25);
        this.hornRing.rotation.x = -Math.PI / 2;
        this.turret.add(this.hornRing);

        // 4. Brazo principal -> Brazo secundario -> Cucharón y Garra articulada
        this.boom.position.set(0.28, 0.62, 0.45);

        const boomMain = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 1.85), yellowMat);
        boomMain.position.set(0, 0.42, 0.85);
        boomMain.rotation.x = -0.42;
        boomMain.castShadow = true;
        this.boom.add(boomMain);

        const boomPiston = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 1.15, 12), chromeMat);
        boomPiston.position.set(0, 0.22, 0.55);
        boomPiston.rotation.x = Math.PI / 2 - 0.25;
        boomPiston.castShadow = true;
        this.boom.add(boomPiston);

        this.stick.position.set(0, 0.78, 1.62);

        const stickArm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 1.25), yellowMat);
        stickArm.position.set(0, -0.26, 0.46);
        stickArm.rotation.x = 0.45;
        stickArm.castShadow = true;
        this.stick.add(stickArm);

        const stickPiston = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.85, 12), chromeMat);
        stickPiston.position.set(0, 0.04, 0.42);
        stickPiston.rotation.x = Math.PI / 2 + 0.15;
        this.stick.add(stickPiston);

        // Cucharón base + Garra hidráulica mejorada
        this.bucket.position.set(0, -0.52, 0.98);

        // Pasador de articulación principal
        const mainPin = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.98, 16), chromeMat);
        mainPin.rotation.z = Math.PI / 2;
        this.bucket.add(mainPin);

        // Cuerpo reforzado del cucharón
        const bucketBack = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.54, 0.14), yellowMat);
        bucketBack.position.set(0, -0.18, 0.06);
        bucketBack.castShadow = true;
        this.bucket.add(bucketBack);

        const bucketFloor = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.14, 0.74), yellowMat);
        bucketFloor.position.set(0, -0.43, -0.26);
        bucketFloor.castShadow = true;
        this.bucket.add(bucketFloor);

        // Costillas / placas laterales triangulares del cucharón
        for (const sideX of [-0.45, 0.45]) {
            const sidePlate = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.48, 0.68), darkMetalMat);
            sidePlate.position.set(sideX, -0.22, -0.24);
            sidePlate.castShadow = true;
            this.bucket.add(sidePlate);

            const rib = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.48), steelMat);
            rib.position.set(sideX * 1.02, -0.34, -0.22);
            rib.rotation.x = 0.25;
            this.bucket.add(rib);
        }

        // Dientes reforzados con punta de acero
        for (let i = -2; i <= 2; i++) {
            const toothBase = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.16), darkMetalMat);
            toothBase.position.set(i * 0.19, -0.43, -0.66);
            toothBase.castShadow = true;
            this.bucket.add(toothBase);

            const toothTip = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.24, 6), chromeMat);
            toothTip.position.set(i * 0.19, -0.43, -0.82);
            toothTip.rotation.x = -Math.PI / 2;
            toothTip.castShadow = true;
            this.bucket.add(toothTip);
        }

        // Mordazas/pinzas hidráulicas de la garra (izquierda y derecha)
        this.clawLeft.position.set(-0.26, -0.06, -0.12);
        this.clawRight.position.set(0.26, -0.06, -0.12);

        const buildJaw = (jawGroup, dirSign) => {
            const pivotPin = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.18, 12), chromeMat);
            pivotPin.rotation.z = Math.PI / 2;
            jawGroup.add(pivotPin);

            const upperArm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.56), yellowMat);
            upperArm.position.set(0, -0.08, -0.26);
            upperArm.rotation.x = 0.28;
            upperArm.castShadow = true;
            jawGroup.add(upperArm);

            const lowerHook = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, 0.44), darkMetalMat);
            lowerHook.position.set(0, -0.26, -0.52);
            lowerHook.rotation.x = 0.85;
            lowerHook.castShadow = true;
            jawGroup.add(lowerHook);

            const clawTip = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 6), steelMat);
            clawTip.position.set(0, -0.41, -0.66);
            clawTip.rotation.x = Math.PI * 0.78;
            clawTip.castShadow = true;
            jawGroup.add(clawTip);

            const actuator = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.34, 10), chromeMat);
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

    _buildTrackAssembly(targetGroup, posX, trackMat, frameMat, sprocketMat, beltList, rollerList) {
        targetGroup.position.set(posX, 0.34, 0);

        const trackWidth = 0.46;
        const trackLength = 3.1;
        const wheelRadius = 0.32;

        const sideFrame = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, trackLength - 0.5), frameMat);
        sideFrame.position.set(0, 0.02, 0);
        sideFrame.castShadow = true;
        sideFrame.receiveShadow = true;
        targetGroup.add(sideFrame);

        const zPositions = [-1.22, -0.55, 0, 0.55, 1.22];
        zPositions.forEach((zPos, idx) => {
            const isEndWheel = idx === 0 || idx === zPositions.length - 1;
            const r = isEndWheel ? wheelRadius : 0.14;
            const geo = new THREE.CylinderGeometry(r, r, trackWidth * 0.85, 16);
            geo.rotateZ(Math.PI / 2);
            const roller = new THREE.Mesh(geo, isEndWheel ? sprocketMat : frameMat);
            roller.position.set(0, isEndWheel ? 0 : -0.16, zPos);
            roller.castShadow = true;
            targetGroup.add(roller);
            rollerList.push(roller);
        });

        const linkCount = 26;
        const linkGeo = new THREE.BoxGeometry(trackWidth, 0.06, 0.16);
        for (let i = 0; i < linkCount; i++) {
            const t = i / linkCount;
            const link = new THREE.Mesh(linkGeo, trackMat);
            link.castShadow = true;
            link.receiveShadow = true;
            link.userData.phase = t;
            targetGroup.add(link);
            beltList.push(link);
        }

        this._updateBeltLinks(beltList, 0, trackLength * 0.5, wheelRadius);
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
        this.pose.turretYaw = THREE.MathUtils.clamp(this.pose.turretYaw, limits.turretYaw.min, limits.turretYaw.max);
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

        this.beaconMat.emissiveIntensity = lightOn
            ? 1.4 + Math.sin(this._time * 10) * 0.8
            : 0.35 + Math.sin(this._time * 3) * 0.15;

        if (this.hornRing && this.hornRing.material.opacity > 0.01) {
            this.hornRing.scale.addScalar(dt * 3.6);
            this.hornRing.material.opacity = Math.max(0, this.hornRing.material.opacity - dt * 1.8);
        }

        const { linearSpeed, yawSpeed, boomSpeed, stickSpeed, bucketSpeed, clawSpeed, trackGauge } = this.kinematics;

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
            case 3: // GIRO_IZQUIERDA
                vL = linearSpeed * 0.35;
                vR = linearSpeed * 0.95;
                break;
            case 4: // GIRO_DERECHA
                vL = linearSpeed * 0.95;
                vR = linearSpeed * 0.35;
                break;
            case 12: // IZQUIERDA
                vL = -yawSpeed * trackGauge * 0.5;
                vR = yawSpeed * trackGauge * 0.5;
                break;
            case 11: // DERECHA
                vL = yawSpeed * trackGauge * 0.5;
                vR = -yawSpeed * trackGauge * 0.5;
                break;
            case 9: // GARRA_ARRIBA -> sube brazo y abre pinzas
                this.pose.boomPitch -= boomSpeed * dt;
                this.pose.stickPitch -= stickSpeed * dt;
                this.pose.bucketPitch += bucketSpeed * dt;
                this.pose.clawOpen += clawSpeed * dt;
                break;
            case 10: // GARRA_ABAJO -> baja brazo y cierra pinzas
                this.pose.boomPitch += boomSpeed * dt;
                this.pose.stickPitch += stickSpeed * dt;
                this.pose.bucketPitch -= bucketSpeed * dt;
                this.pose.clawOpen -= clawSpeed * dt;
                break;
            default:
                break;
        }

        const vAvg = (vL + vR) * 0.5;
        const omega = (vR - vL) / trackGauge;

        if (Math.abs(vAvg) > 1e-4) {
            this.root.translateZ(vAvg * dt);
        }
        if (Math.abs(omega) > 1e-4) {
            this.root.rotation.y += omega * dt;
        }

        if (Math.abs(vL) > 1e-4) {
            this._updateBeltLinks(this.leftBeltLinks, this._time * vL * 1.4, 1.55, 0.32);
            this.leftRollers.forEach((r) => { r.rotation.x += (vL / 0.32) * dt; });
        }
        if (Math.abs(vR) > 1e-4) {
            this._updateBeltLinks(this.rightBeltLinks, this._time * vR * 1.4, 1.55, 0.32);
            this.rightRollers.forEach((r) => { r.rotation.x += (vR / 0.32) * dt; });
        }

        this._applyPose();
    }
}