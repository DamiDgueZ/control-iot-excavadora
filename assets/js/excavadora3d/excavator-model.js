import * as THREE from 'three';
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
        this._clawBounceDir = 0; // 0 = normal, 1 = rebote subiendo, -1 = rebote bajando
        this._lastClawCmd = null;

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

    _build() {
        const paintYellow = new THREE.MeshStandardMaterial({
            color: 0xf4b414,
            roughness: 0.35,
            metalness: 0.22
        });
        const paintYellowDark = new THREE.MeshStandardMaterial({
            color: 0xd89606,
            roughness: 0.42,
            metalness: 0.25
        });
        const undercarriageDark = new THREE.MeshStandardMaterial({
            color: 0x1a1f26,
            roughness: 0.62,
            metalness: 0.45
        });
        const trackPadMat = new THREE.MeshStandardMaterial({
            color: 0x16191e,
            roughness: 0.82,
            metalness: 0.35
        });
        const steelMat = new THREE.MeshStandardMaterial({
            color: 0x8d96a0,
            roughness: 0.32,
            metalness: 0.82
        });
        const chromeMat = new THREE.MeshStandardMaterial({
            color: 0xf0f6fc,
            roughness: 0.14,
            metalness: 0.95
        });
        const cabGlassMat = new THREE.MeshStandardMaterial({
            color: 0x1b3f54,
            roughness: 0.1,
            metalness: 0.6,
            transparent: true,
            opacity: 0.78
        });

        this.headlightMat = new THREE.MeshStandardMaterial({
            color: 0xfff8d6,
            emissive: 0xffcf56,
            emissiveIntensity: 0.3,
            roughness: 0.2
        });

        this.beaconMat = new THREE.MeshStandardMaterial({
            color: 0xff9f1c,
            emissive: 0xff7b00,
            emissiveIntensity: 0.4,
            roughness: 0.25
        });

        // 1. Chasis inferior (viga central + corona de giro)
        const mainCrossbeam = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.28, 1.28), undercarriageDark);
        mainCrossbeam.position.set(0, 0.56, -0.1);
        mainCrossbeam.castShadow = true;
        mainCrossbeam.receiveShadow = true;
        this.chassis.add(mainCrossbeam);

        const frontCrossbeam = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.18, 0.32), undercarriageDark);
        frontCrossbeam.position.set(0, 0.52, 0.85);
        frontCrossbeam.castShadow = true;
        this.chassis.add(frontCrossbeam);

        const rearCrossbeam = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.18, 0.32), undercarriageDark);
        rearCrossbeam.position.set(0, 0.52, -1.05);
        rearCrossbeam.castShadow = true;
        this.chassis.add(rearCrossbeam);

        const slewRingBase = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.86, 0.12, 28), undercarriageDark);
        slewRingBase.position.set(0, 0.74, -0.1);
        slewRingBase.castShadow = true;
        this.chassis.add(slewRingBase);

        const slewRingGear = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.76, 0.1, 28), steelMat);
        slewRingGear.position.set(0, 0.83, -0.1);
        slewRingGear.castShadow = true;
        this.chassis.add(slewRingGear);

        // 2. Orugas izquierda y derecha
        const halfGauge = (this.kinematics.trackGauge || 1.88) * 0.5;
        this._buildTrackAssembly(
            this.trackLeft,
            -halfGauge,
            trackPadMat,
            undercarriageDark,
            steelMat,
            paintYellowDark,
            this.leftBeltLinks,
            this.leftRollers
        );
        this._buildTrackAssembly(
            this.trackRight,
            halfGauge,
            trackPadMat,
            undercarriageDark,
            steelMat,
            paintYellowDark,
            this.rightBeltLinks,
            this.rightRollers
        );
        this.chassis.add(this.trackLeft, this.trackRight);

        // 3. Plataforma superior (cabina, contrapeso, motor y luces)
        this.turret.position.set(0, 0.88, -0.15);

        const deckPlate = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.12, 2.55), undercarriageDark);
        deckPlate.position.set(0, 0.06, -0.22);
        deckPlate.castShadow = true;
        deckPlate.receiveShadow = true;
        this.turret.add(deckPlate);

        const counterweightMain = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.84, 0.86), paintYellow);
        counterweightMain.position.set(0, 0.54, -1.16);
        counterweightMain.castShadow = true;
        counterweightMain.receiveShadow = true;
        this.turret.add(counterweightMain);

        const counterweightLip = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.18, 0.92), paintYellowDark);
        counterweightLip.position.set(0, 0.2, -1.18);
        counterweightLip.castShadow = true;
        this.turret.add(counterweightLip);

        const counterweightGrille = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.34, 0.06), undercarriageDark);
        counterweightGrille.position.set(0, 0.62, -1.6);
        this.turret.add(counterweightGrille);

        const engineHood = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.78, 1.38), paintYellow);
        engineHood.position.set(0.48, 0.51, -0.22);
        engineHood.castShadow = true;
        engineHood.receiveShadow = true;
        this.turret.add(engineHood);

        const hoodVent = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.38, 0.88), undercarriageDark);
        hoodVent.position.set(0.97, 0.56, -0.25);
        this.turret.add(hoodVent);

        const exhaustPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.72, 14), undercarriageDark);
        exhaustPipe.position.set(0.76, 1.16, -0.78);
        exhaustPipe.castShadow = true;
        this.turret.add(exhaustPipe);

        const exhaustShield = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.36, 14), steelMat);
        exhaustShield.position.set(0.76, 1.04, -0.78);
        this.turret.add(exhaustShield);

        const cabFloor = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.14, 1.36), undercarriageDark);
        cabFloor.position.set(-0.46, 0.19, 0.22);
        cabFloor.castShadow = true;
        this.turret.add(cabFloor);

        const cabGlass = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.94, 1.24), cabGlassMat);
        cabGlass.position.set(-0.46, 0.73, 0.22);
        cabGlass.castShadow = true;
        this.turret.add(cabGlass);

        for (const px of [-0.9, -0.02]) {
            for (const pz of [-0.38, 0.82]) {
                const post = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.96, 0.055), undercarriageDark);
                post.position.set(px, 0.73, pz);
                this.turret.add(post);
            }
        }

        const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.12, 1.42), paintYellow);
        cabRoof.position.set(-0.46, 1.26, 0.22);
        cabRoof.castShadow = true;
        this.turret.add(cabRoof);

        const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.105, 0.14, 16), this.beaconMat);
        beacon.position.set(-0.46, 1.39, 0.22);
        this.turret.add(beacon);

        for (const x of [-0.76, 0.76]) {
            const housing = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.14), undercarriageDark);
            housing.position.set(x, 0.68, 0.52);
            this.turret.add(housing);

            const lens = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.11, 0.16), this.headlightMat);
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

        const hornGeo = new THREE.RingGeometry(0.45, 0.62, 28);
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

        const boomPin = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.36, 16), chromeMat);
        boomPin.rotation.z = Math.PI / 2;
        this.boom.add(boomPin);

        const boomLower = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.32, 1.32), paintYellow);
        boomLower.position.set(0, 0.24, 0.58);
        boomLower.rotation.x = -0.34;
        boomLower.castShadow = true;
        this.boom.add(boomLower);

        const boomUpper = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.88), paintYellow);
        boomUpper.position.set(0, 0.66, 1.42);
        boomUpper.rotation.x = -0.14;
        boomUpper.castShadow = true;
        this.boom.add(boomUpper);

        const boomCylinder = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.72, 14), undercarriageDark);
        boomCylinder.position.set(0, 0.14, 0.46);
        boomCylinder.rotation.x = Math.PI / 2 - 0.38;
        boomCylinder.castShadow = true;
        this.boom.add(boomCylinder);

        const boomRod = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.68, 14), chromeMat);
        boomRod.position.set(0, 0.34, 0.86);
        boomRod.rotation.x = Math.PI / 2 - 0.38;
        boomRod.castShadow = true;
        this.boom.add(boomRod);

        this.stick.position.set(0, 0.76, 1.82);

        const stickPin = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.32, 16), chromeMat);
        stickPin.rotation.z = Math.PI / 2;
        this.stick.add(stickPin);

        const stickArm = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.23, 1.26), paintYellow);
        stickArm.position.set(0, -0.28, 0.44);
        stickArm.rotation.x = 0.46;
        stickArm.castShadow = true;
        this.stick.add(stickArm);

        const stickCylinder = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.56, 12), undercarriageDark);
        stickCylinder.position.set(0, 0.12, 0.26);
        stickCylinder.rotation.x = Math.PI / 2 + 0.12;
        this.stick.add(stickCylinder);

        const stickRod = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.48, 12), chromeMat);
        stickRod.position.set(0, 0.02, 0.64);
        stickRod.rotation.x = Math.PI / 2 + 0.12;
        this.stick.add(stickRod);

        this.bucket.position.set(0, -0.54, 0.96);

        const bucketPin = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.96, 16), chromeMat);
        bucketPin.rotation.z = Math.PI / 2;
        this.bucket.add(bucketPin);

        const bucketBack = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.54, 0.14), paintYellow);
        bucketBack.position.set(0, -0.18, 0.06);
        bucketBack.castShadow = true;
        this.bucket.add(bucketBack);

        const bucketFloor = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.14, 0.74), paintYellow);
        bucketFloor.position.set(0, -0.43, -0.26);
        bucketFloor.castShadow = true;
        this.bucket.add(bucketFloor);

        for (const sideX of [-0.45, 0.45]) {
            const sidePlate = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.48, 0.68), undercarriageDark);
            sidePlate.position.set(sideX, -0.22, -0.24);
            sidePlate.castShadow = true;
            this.bucket.add(sidePlate);

            const rib = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.48), steelMat);
            rib.position.set(sideX * 1.02, -0.34, -0.22);
            rib.rotation.x = 0.25;
            this.bucket.add(rib);
        }

        for (let i = -2; i <= 2; i++) {
            const toothBase = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.16), undercarriageDark);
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
            const pivotPin = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.18, 12), chromeMat);
            pivotPin.rotation.z = Math.PI / 2;
            jawGroup.add(pivotPin);

            const upperArm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.56), paintYellow);
            upperArm.position.set(0, -0.08, -0.26);
            upperArm.rotation.x = 0.28;
            upperArm.castShadow = true;
            jawGroup.add(upperArm);

            const lowerHook = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, 0.44), undercarriageDark);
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
                new THREE.CylinderGeometry(endWheelRadius, endWheelRadius, trackWidth * 0.84, 20).rotateZ(Math.PI / 2),
                sprocketMat
            );
            endWheel.position.set(0, 0, endZ);
            endWheel.castShadow = true;
            targetGroup.add(endWheel);

            const hubCap = new THREE.Mesh(
                new THREE.CylinderGeometry(0.11, 0.11, trackWidth * 0.92, 12).rotateZ(Math.PI / 2),
                accentMat
            );
            hubCap.position.set(0, 0, endZ);
            targetGroup.add(hubCap);

            rollerList.push(endWheel);
        }

        for (const rz of [-0.72, -0.24, 0.24, 0.72]) {
            const botRoller = new THREE.Mesh(
                new THREE.CylinderGeometry(bottomRollerRadius, bottomRollerRadius, trackWidth * 0.78, 14).rotateZ(Math.PI / 2),
                frameMat
            );
            botRoller.position.set(0, -0.17, rz);
            botRoller.castShadow = true;
            targetGroup.add(botRoller);
            rollerList.push(botRoller);
        }

        for (const tz of [-0.55, 0.55]) {
            const topRoller = new THREE.Mesh(
                new THREE.CylinderGeometry(topRollerRadius, topRollerRadius, trackWidth * 0.72, 12).rotateZ(Math.PI / 2),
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
        // directionSign: -1 = SUBIR (boomPitch baja), +1 = BAJAR (boomPitch sube)
        const { limits } = this.kinematics;
        const boomSpeed = (this.kinematics.boomSpeed || 0.75) * dt;
        const stickSpeed = (this.kinematics.stickSpeed || 0.85) * dt;
        const bucketSpeed = (this.kinematics.bucketSpeed || 0.95) * dt;
        const clawSpeed = (this.kinematics.clawSpeed || 1.15) * dt;

        const atBoomMin = this.pose.boomPitch <= limits.boomPitch.min + 1e-4;
        const atBoomMax = this.pose.boomPitch >= limits.boomPitch.max - 1e-4;

        if (directionSign < 0) {
            // Subiendo la garra: al llegar arriba (boomPitch min), rebota lentamente hacia abajo y vuelve a subir
            if (this._clawBounceDir === 0 && atBoomMin) {
                this._clawBounceDir = 1; // rebote lento hacia abajo
            } else if (this._clawBounceDir === 1 && this.pose.boomPitch >= limits.boomPitch.min + 0.22) {
                this._clawBounceDir = -1; // regresa lento hacia arriba
            } else if (this._clawBounceDir === -1 && atBoomMin) {
                this._clawBounceDir = 1;
            }

            if (this._clawBounceDir === 1) {
                // Rebote lento hacia abajo
                this.pose.boomPitch += boomSpeed * 0.42;
                this.pose.stickPitch += stickSpeed * 0.42;
                this.pose.bucketPitch -= bucketSpeed * 0.42;
                this.pose.clawOpen -= clawSpeed * 0.42;
            } else {
                const factor = this._clawBounceDir === -1 ? 0.45 : 1.0;
                this.pose.boomPitch -= boomSpeed * factor;
                this.pose.stickPitch -= stickSpeed * factor;
                this.pose.bucketPitch += bucketSpeed * factor;
                this.pose.clawOpen += clawSpeed * factor;
            }
        } else {
            // Bajando la garra: al llegar abajo (boomPitch max), rebota lentamente hacia arriba y vuelve a bajar
            if (this._clawBounceDir === 0 && atBoomMax) {
                this._clawBounceDir = -1; // rebote lento hacia arriba
            } else if (this._clawBounceDir === -1 && this.pose.boomPitch <= limits.boomPitch.max - 0.22) {
                this._clawBounceDir = 1; // regresa lento hacia abajo
            } else if (this._clawBounceDir === 1 && atBoomMax) {
                this._clawBounceDir = -1;
            }

            if (this._clawBounceDir === -1) {
                // Rebote lento hacia arriba
                this.pose.boomPitch -= boomSpeed * 0.42;
                this.pose.stickPitch -= stickSpeed * 0.42;
                this.pose.bucketPitch += bucketSpeed * 0.42;
                this.pose.clawOpen += clawSpeed * 0.42;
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
        this.headlightMat.emissiveIntensity = enabled ? 2.6 : 0.3;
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
            case 9: // GARRA_ARRIBA con rebote lento al llegar al tope superior
                this._stepClawVertical(dt, -1);
                break;
            case 10: // GARRA_ABAJO con rebote lento al llegar al tope inferior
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