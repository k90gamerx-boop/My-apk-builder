import * as THREE from 'three';
import {
  CameraPreset,
  PlayerCountMode,
  PlayerSeat,
  ShotFrame,
  ShotTimeline,
  Vec2,
  ViewMode,
} from '../types/game';
import { getSeatBaseline } from '../rules/CarromRules.js';

                      
                     
                        
              
 

export class CinematicCameraController {
         viewMode           = '3d';
         preset               = 'orbit';
         autoComboCinema = true;
         cinematicEnabled = true;
         sensitivity = 1.0;
         rotSpeed = 1.0;
         showcaseMode = false;

  // Interactive 3D orbit spherical parameters
         azimuth = 0;
         polar = 0.62;
         distance = 112;

          currentPos = new THREE.Vector3(0, 92, 62);
          currentTarget = new THREE.Vector3(0, 0, 0);
          currentFov = 42;
          shakeStrength = 0;
          showcaseAngle = 0.35;

          activeSeat             = 1;
          countMode                  = '1p_ai';
          aimDir       = { x: 0, z: -1 };
          strikerPos       = { x: 0, z: 25.4 };
          isAiming = false;
          aimPower = 0;

          shotTimeline                      = null;
          playbackSimTime = 0;
          cinematicActive = false;

         setAspectRatio(aspect        )       {
    if (aspect < 0.72) {
      this.distance = Math.max(this.distance, 128);
    }
  }

         setTurn(seat            , mode                 )       {
    this.activeSeat = seat;
    this.countMode = mode;
    if (this.viewMode === 'cinematic') {
      this.azimuth = getSeatBaseline(seat, mode).azimuth;
    }
  }

         setViewMode(mode          )       {
    this.viewMode = mode;
    if (mode === 'normal') {
      this.preset = 'topdown';
    } else if (mode === '3d') {
      this.preset = 'orbit';
      if (this.polar < 0.25) this.polar = 0.62;
    } else {
      this.preset = 'cinematic';
      this.azimuth = getSeatBaseline(this.activeSeat, this.countMode).azimuth;
      this.polar = 0.88;
    }
  }

         rotateBoard90()       {
    if (this.viewMode === 'normal') {
      this.setViewMode('3d');
    }
    this.azimuth += Math.PI / 2;
  }

         resetCamera()       {
    const baseAz = getSeatBaseline(this.activeSeat, this.countMode).azimuth;
    if (this.viewMode === 'normal') {
      this.azimuth = 0;
      this.polar = 0.04;
      this.distance = 122;
    } else if (this.viewMode === 'cinematic') {
      this.azimuth = baseAz;
      this.polar = 0.88;
      this.distance = 98;
    } else {
      this.azimuth = baseAz + 0.22;
      this.polar = 0.62;
      this.distance = 112;
    }
  }

         applyPreset(preset              )       {
    this.preset = preset;
    const baseAz = getSeatBaseline(this.activeSeat, this.countMode).azimuth;
    if (preset === 'topdown') {
      this.azimuth = 0;
      this.polar = 0.04;
      this.distance = 116;
    } else if (preset === 'orbit') {
      this.azimuth = baseAz + 0.28;
      this.polar = 0.64;
      this.distance = 112;
    } else if (preset === 'lowangle') {
      this.azimuth = baseAz;
      this.polar = 1.06;
      this.distance = 92;
    } else if (preset === 'cinematic') {
      this.azimuth = baseAz;
      this.polar = 0.88;
      this.distance = 96;
    }
  }

         orbitBy(deltaAzimuth        , deltaPolar        )       {
    if (this.viewMode === 'normal' || this.cinematicActive || this.showcaseMode) return;
    this.azimuth += deltaAzimuth * this.sensitivity * this.rotSpeed;
    this.polar = Math.max(
      0.12,
      Math.min(1.24, this.polar + deltaPolar * this.sensitivity)
    );
  }

         zoomBy(delta        )       {
    if (this.viewMode === 'normal' || this.showcaseMode) return;
    this.distance = Math.max(58, Math.min(165, this.distance + delta * this.sensitivity));
  }

         updateAimState(
    strikerPos      ,
    aimDir      ,
    isAiming         ,
    power        
  )       {
    this.strikerPos = strikerPos;
    this.aimDir = aimDir;
    this.isAiming = isAiming;
    this.aimPower = power;
  }

         startShotPlayback(timeline              , forceCinematic         )       {
    this.shotTimeline = timeline;
    this.playbackSimTime = 0;
    const h = timeline.highlights;
    const allowCinematic = this.cinematicEnabled || forceCinematic;
    const shouldCinematic =
      allowCinematic &&
      (forceCinematic ||
        this.viewMode === 'cinematic' ||
        (this.autoComboCinema &&
          (h.totalPocketed >= 1 ||
            h.isCombo ||
            h.isQueenShot ||
            h.isMultiPocket ||
            h.isBankShot ||
            h.isBigBreak)));
    this.cinematicActive = shouldCinematic;
  }

         stopShotPlayback()       {
    this.shotTimeline = null;
    this.cinematicActive = false;
  }

         triggerShake(impulse        )       {
    this.shakeStrength = Math.min(1.3, Math.max(this.shakeStrength, impulse / 70));
  }

         getPlaybackTimeScale(simTime        )         {
    if (!this.shotTimeline || !this.cinematicActive) return 1.0;
    const h = this.shotTimeline.highlights;
    const impactTime = h.keyImpactFrame / 60;

    if (h.heroPocketEvent) {
      const pTime = h.heroPocketEvent.time;
      if (simTime >= pTime - 0.38 && simTime <= pTime + 0.42) {
        return 0.34;
      }
      if (simTime >= pTime - 0.58 && simTime < pTime - 0.38) {
        return 0.58;
      }
    }

    if (h.isCombo || h.isBigBreak || h.isQueenShot) {
      if (simTime >= impactTime - 0.05 && simTime <= impactTime + 0.28) {
        return 0.42;
      }
    }

    return 0.9;
  }

          sampleFrameAt(simTime        )                   {
    if (!this.shotTimeline || this.shotTimeline.frames.length === 0) return null;
    const frames = this.shotTimeline.frames;
    const idx = Math.min(
      frames.length - 1,
      Math.max(0, Math.round(simTime * 60))
    );
    return frames[idx];
  }

          computeDesiredPose(aspect        )             {
    if (this.showcaseMode) {
      const r = aspect < 0.8 ? 104 : 86;
      return {
        pos: new THREE.Vector3(
          Math.sin(this.showcaseAngle) * r,
          44,
          Math.cos(this.showcaseAngle) * r
        ),
        target: new THREE.Vector3(0, 0, -2),
        fov: 42,
      };
    }

    if (this.shotTimeline && this.cinematicActive) {
      return this.computeCinematicShotPose(this.playbackSimTime, aspect);
    }

    if (this.viewMode === 'normal' || this.preset === 'topdown') {
      const portraitFit =
        aspect < 1 ? Math.max(1.0, 0.97 / Math.max(0.46, aspect)) : 1.0;
      const dist = 128 * portraitFit;
      return {
        pos: new THREE.Vector3(0, dist, 0.08),
        target: new THREE.Vector3(0, 0, 0),
        fov: 35,
      };
    }

    if (this.viewMode === 'cinematic' || this.preset === 'lowangle') {
      const base = getSeatBaseline(this.activeSeat, this.countMode);
      if (this.isAiming && this.aimPower > 0.04) {
        const fitScale = aspect < 0.8 ? 1.15 : 1.0;
        const backDist = (44 - this.aimPower * 4.5) * fitScale;
        const height = (25 - this.aimPower * 2.5) * fitScale;
        return {
          pos: new THREE.Vector3(
            this.strikerPos.x * 0.55 - base.forwardDir.x * backDist,
            height,
            this.strikerPos.z * 0.55 - base.forwardDir.z * backDist
          ),
          target: new THREE.Vector3(
            this.strikerPos.x * 0.3 + base.forwardDir.x * 8 + this.aimDir.x * 8,
            0.4,
            this.strikerPos.z * 0.3 + base.forwardDir.z * 8 + this.aimDir.z * 8
          ),
          fov: 44 - this.aimPower * 3,
        };
      }

      const fitScale = aspect < 0.8 ? 1.18 : 1.0;
      const r = this.distance * fitScale;
      const x = Math.sin(this.azimuth) * Math.sin(this.polar) * r;
      const y = Math.cos(this.polar) * r;
      const z = Math.cos(this.azimuth) * Math.sin(this.polar) * r;
      return {
        pos: new THREE.Vector3(x, Math.max(14, y), z),
        target: new THREE.Vector3(0, 0, 0),
        fov: 42,
      };
    }

    const fitScale = aspect < 0.8 ? 1.24 / Math.max(0.55, aspect * 1.18) : 1.0;
    const r = this.distance * fitScale;
    const x = Math.sin(this.azimuth) * Math.sin(this.polar) * r;
    const y = Math.cos(this.polar) * r;
    const z = Math.cos(this.azimuth) * Math.sin(this.polar) * r;
    return {
      pos: new THREE.Vector3(x, Math.max(12, y), z),
      target: new THREE.Vector3(0, 0, 0),
      fov: 42,
    };
  }

          computeCinematicShotPose(simTime        , aspect        )             {
    const tl = this.shotTimeline ;
    const h = tl.highlights;
    const frame = this.sampleFrameAt(simTime);
    const impactTime = h.keyImpactFrame / 60;
    const striker = frame?.coins.find((c) => c.type === 'striker');

    // Stage 3: Pocket Close-Up
    if (h.heroPocketEvent) {
      const pEv = h.heroPocketEvent;
      const pTime = pEv.time;
      if (simTime >= pTime - 0.62 && simTime <= pTime + 0.62) {
        const pocketedCoin = frame?.coins.find((c) => c.id === pEv.coinId);
        const cx = pocketedCoin ? pocketedCoin.x : pEv.x;
        const cz = pocketedCoin ? pocketedCoin.z : pEv.z;
        const dropY = pocketedCoin ? pocketedCoin.dropY : 0;

        const inX = -Math.sign(pEv.x);
        const inZ = -Math.sign(pEv.z);
        const inLen = Math.hypot(inX, inZ) || 1;
        const ux = inX / inLen;
        const uz = inZ / inLen;
        const progress = Math.max(0, Math.min(1, (simTime - (pTime - 0.62)) / 1.24));
        const perpX = -uz;
        const perpZ = ux;
        const sweep = (progress - 0.5) * 14;

        const camDist = 24 - progress * 4.5;
        const camHeight = 14.5 - progress * 2.5;
        return {
          pos: new THREE.Vector3(
            pEv.x + ux * camDist + perpX * sweep,
            camHeight,
            pEv.z + uz * camDist + perpZ * sweep
          ),
          target: new THREE.Vector3(
            cx * 0.55 + pEv.x * 0.45,
            Math.max(-1.6, dropY * 0.7),
            cz * 0.55 + pEv.z * 0.45
          ),
          fov: 38,
        };
      }
    }

    // Stage 2: Impact / Combo Sweep
    if (simTime >= Math.max(0.08, impactTime - 0.05) && simTime <= impactTime + 0.9) {
      const center = h.keyImpactPos ?? { x: 0, z: 0 };
      const localT = simTime - impactTime;
      const baseAngle = Math.atan2(tl.shotVelocity.x, tl.shotVelocity.z);
      const orbitAngle = baseAngle + Math.PI + localT * 0.85;
      const rad = aspect < 0.8 ? 44 : 38;
      return {
        pos: new THREE.Vector3(
          center.x + Math.sin(orbitAngle) * rad,
          23,
          center.z + Math.cos(orbitAngle) * rad
        ),
        target: new THREE.Vector3(center.x * 0.6, 0.5, center.z * 0.6),
        fov: 40,
      };
    }

    // Stage 1: Striker Launch / Coin Tracking Shot
    if (simTime < impactTime + 0.12 && striker && !striker.pocketed) {
      const vLen = Math.hypot(tl.shotVelocity.x, tl.shotVelocity.z) || 1;
      const dx = tl.shotVelocity.x / vLen;
      const dz = tl.shotVelocity.z / vLen;
      const sideX = -dz;
      const sideZ = dx;
      return {
        pos: new THREE.Vector3(
          striker.x - dx * 26 + sideX * 9,
          15,
          striker.z - dz * 26 + sideZ * 9
        ),
        target: new THREE.Vector3(
          striker.x + dx * 12,
          0.6,
          striker.z + dz * 12
        ),
        fov: 44,
      };
    }

    const settleAz = getSeatBaseline(this.activeSeat, this.countMode).azimuth + 0.3;
    const dist = aspect < 0.8 ? 105 : 88;
    return {
      pos: new THREE.Vector3(
        Math.sin(settleAz) * Math.sin(0.66) * dist,
        Math.cos(0.66) * dist,
        Math.cos(settleAz) * Math.sin(0.66) * dist
      ),
      target: new THREE.Vector3(0, 0, 0),
      fov: 42,
    };
  }

         update(
    camera                         ,
    realDt        ,
    playbackSimTime        
  )       {
    this.playbackSimTime = playbackSimTime;
    if (this.showcaseMode) {
      this.showcaseAngle += realDt * 0.24;
    }

    const aspect = camera.aspect || 1;
    const desired = this.computeDesiredPose(aspect);

    const posLerp = this.cinematicActive
      ? 1 - Math.exp(-7.5 * realDt)
      : this.isAiming
        ? 1 - Math.exp(-9.0 * realDt)
        : 1 - Math.exp(-6.5 * realDt);

    this.currentPos.lerp(desired.pos, posLerp);
    this.currentTarget.lerp(desired.target, posLerp);
    this.currentFov += (desired.fov - this.currentFov) * posLerp;

    camera.position.copy(this.currentPos);
    if (this.shakeStrength > 0.005) {
      camera.position.x += (Math.random() - 0.5) * this.shakeStrength;
      camera.position.y += (Math.random() - 0.5) * this.shakeStrength * 0.6;
      camera.position.z += (Math.random() - 0.5) * this.shakeStrength;
      this.shakeStrength *= Math.exp(-12 * realDt);
    } else {
      this.shakeStrength = 0;
    }

    if (Math.abs(camera.fov - this.currentFov) > 0.05) {
      camera.fov = this.currentFov;
      camera.updateProjectionMatrix();
    }
    camera.lookAt(this.currentTarget);
  }
}
