import * as THREE from 'three';
import {
  ARENA_THEMES,
  ArenaThemeId,
  BOARD_CONSTANTS,
  BOARD_THEMES,
  BoardThemeId,
  COIN_SKINS,
  CameraPreset,
  CoinSkinId,
  CoinState,
  GraphicsQuality,
  POCKETS,
  PhysicsEvent,
  PlayerCountMode,
  PlayerSeat,
  STRIKER_STYLES,
  ShadowQuality,
  ShotTimeline,
  StrikerStyleId,
  Vec2,
  ViewMode,
} from '../types/game';
import { predictAimGuide } from '../physics/CarromPhysics.js';
import { getSeatBaseline } from '../rules/CarromRules.js';
import { createBoardSurfaceTexture, createCoinTopTexture } from './BoardTextures.js';
import { CinematicCameraController } from './CinematicCamera.js';

                                 
                                       
                                           
                                                                          
                                                             
 

                        
                   
              
                 
 

export class CarromScene {
          container             ;
          callbacks                ;

          scene             ;
          camera                         ;
          renderer                      ;
          webglFailed = false;
          keyLight                         ;
         cameraCtrl = new CinematicCameraController();

          boardGroup = new THREE.Group();
          tableMat                             ;
          surfaceMat                             ;
          frameMat                             ;
          trimMat                             ;
          coinMeshes = new Map                     ();
          coinSnapshots              = [];

          strikerStyleId                 = 'star';
          boardThemeId               = 'maple';
          coinSkinId             = 'classic';
          arenaThemeId               = 'navy';
         aimGuideFull = true;
         paused = false;

  // Striker motion trail
          trailPoints                  = [];
          trailLine             ;
          trailMat                          ;

  // Aiming visuals
          aimGroup = new THREE.Group();
          powerRing             ;
          aimLine             ;
          ghostRing             ;
          deflectLine             ;
          invalidRing             ;

  // Impact ripples
          ripples                 = [];
          rippleGeo = new THREE.RingGeometry(1.1, 1.55, 28);

  // Interaction state
          boardPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
          raycaster = new THREE.Raycaster();
          pointerMode                           = 'none';
          activePointerId                = null;
          lastPointerScreen = { x: 0, y: 0 };
          activePinchDist                = null;
          touchPoints = new Map                                  ();

         interactable = true;
         strikerValid = true;
          currentAimDir       = { x: 0, z: -1 };
          currentPower = 0;

  // Shot playback state
          activeTimeline                      = null;
          playbackSimTime = 0;
          isReplay = false;
          triggeredEventIdx = 0;

          rafId = 0;
          lastTime = performance.now();
          resizeObserver                ;

  constructor(container             , callbacks                ) {
    this.container = container;
    this.callbacks = callbacks;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0b1020');
    this.scene.fog = new THREE.Fog('#0b1020', 155, 290);

    const width = Math.max(1, container.clientWidth || window.innerWidth || 360);
    const height = Math.max(1, container.clientHeight || window.innerHeight || 640);
    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.5, 450);
    this.cameraCtrl.setAspectRatio(width / height);

    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      try {
        this.renderer = new THREE.WebGLRenderer({ antialias: false });
      } catch {
        this.webglFailed = true;
      }
    }

    if (!this.webglFailed) {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(width, height);
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.08;
      container.appendChild(this.renderer.domElement);

      this.setupLights();
      this.buildBoard();
      this.buildAimVisuals();
      this.bindEvents();
    }

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(container);
    } else {
      window.addEventListener('resize', () => this.handleResize());
      this.resizeObserver = { disconnect: () => {} }                  ;
    }

    this.lastTime = performance.now();
    this.animate();
  }

          setupLights()       {
    const hemi = new THREE.HemisphereLight('#fff7ed', '#1e293b', 0.98);
    this.scene.add(hemi);

    this.keyLight = new THREE.DirectionalLight('#fffbeb', 1.65);
    this.keyLight.position.set(28, 86, 36);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 15;
    this.keyLight.shadow.camera.far = 175;
    const d = 48;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.scene.add(this.keyLight);

    const rimLight = new THREE.DirectionalLight('#bae6fd', 0.55);
    rimLight.position.set(-45, 34, -48);
    this.scene.add(rimLight);
  }

          buildBoard()       {
    const arena = ARENA_THEMES.find((a) => a.id === this.arenaThemeId) ?? ARENA_THEMES[0];
    const tableGeo = new THREE.CylinderGeometry(130, 130, 3, 48);
    this.tableMat = new THREE.MeshStandardMaterial({
      color: arena.tableHex,
      roughness: 0.85,
      metalness: 0.1,
    });
    const table = new THREE.Mesh(tableGeo, this.tableMat);
    table.position.y = -4.6;
    table.receiveShadow = true;
    this.boardGroup.add(table);

    const half = BOARD_CONSTANTS.PLAY_HALF;
    const shape = new THREE.Shape();
    shape.moveTo(-half, -half);
    shape.lineTo(half, -half);
    shape.lineTo(half, half);
    shape.lineTo(-half, half);
    shape.closePath();

    for (const p of POCKETS) {
      const hole = new THREE.Path();
      hole.absarc(p.x, -p.z, BOARD_CONSTANTS.POCKET_RADIUS, 0, Math.PI * 2, true);
      shape.holes.push(hole);
    }

    const surfaceGeo = new THREE.ShapeGeometry(shape, 28);
    surfaceGeo.rotateX(-Math.PI / 2);

    const posAttr = surfaceGeo.attributes.position;
    const uvAttr = surfaceGeo.attributes.uv;
    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const z = posAttr.getZ(i);
      const u = (x + half) / BOARD_CONSTANTS.PLAY_SIZE;
      const v = 1 - (z + half) / BOARD_CONSTANTS.PLAY_SIZE;
      uvAttr.setXY(i, u, v);
    }
    uvAttr.needsUpdate = true;

    const surfaceTex = createBoardSurfaceTexture(this.boardThemeId);
    this.surfaceMat = new THREE.MeshStandardMaterial({
      map: surfaceTex,
      roughness: 0.28,
      metalness: 0.04,
    });
    const surfaceMesh = new THREE.Mesh(surfaceGeo, this.surfaceMat);
    surfaceMesh.receiveShadow = true;
    this.boardGroup.add(surfaceMesh);

    const cupWallMat = new THREE.MeshStandardMaterial({
      color: '#18100c',
      roughness: 0.9,
      side: THREE.DoubleSide,
    });
    const cupBottomMat = new THREE.MeshStandardMaterial({
      color: '#070709',
      roughness: 0.95,
    });
    const cupRimMat = new THREE.MeshStandardMaterial({
      color: '#2e1b10',
      roughness: 0.55,
    });

    for (const p of POCKETS) {
      const sleeve = new THREE.Mesh(
        new THREE.CylinderGeometry(
          BOARD_CONSTANTS.POCKET_RADIUS,
          BOARD_CONSTANTS.POCKET_RADIUS * 0.88,
          3.4,
          28,
          1,
          true
        ),
        cupWallMat
      );
      sleeve.position.set(p.x, -1.7, p.z);
      this.boardGroup.add(sleeve);

      const bottom = new THREE.Mesh(
        new THREE.CircleGeometry(BOARD_CONSTANTS.POCKET_RADIUS * 0.9, 24),
        cupBottomMat
      );
      bottom.rotation.x = -Math.PI / 2;
      bottom.position.set(p.x, -3.35, p.z);
      this.boardGroup.add(bottom);

      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(BOARD_CONSTANTS.POCKET_RADIUS, 0.14, 10, 32),
        cupRimMat
      );
      rim.rotation.x = Math.PI / 2;
      rim.position.set(p.x, 0.02, p.z);
      this.boardGroup.add(rim);
    }

    const fw = BOARD_CONSTANTS.FRAME_WIDTH;
    const total = BOARD_CONSTANTS.TOTAL_SIZE;
    const railHeight = 4.6;
    const railY = -0.35;
    const theme = BOARD_THEMES.find((t) => t.id === this.boardThemeId) ?? BOARD_THEMES[0];
    this.frameMat = new THREE.MeshStandardMaterial({
      color: theme.frameColor,
      roughness: 0.36,
      metalness: 0.08,
    });
    this.trimMat = new THREE.MeshStandardMaterial({
      color: theme.trimColor,
      roughness: 0.3,
      metalness: 0.65,
    });

    const rails                                          = [
      [total, fw, 0, -(half + fw / 2)],
      [total, fw, 0, half + fw / 2],
      [fw, BOARD_CONSTANTS.PLAY_SIZE, -(half + fw / 2), 0],
      [fw, BOARD_CONSTANTS.PLAY_SIZE, half + fw / 2, 0],
    ];
    for (const [w, d, x, z] of rails) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, railHeight, d), this.frameMat);
      mesh.position.set(x, railY, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.boardGroup.add(mesh);
    }

    const cornerOffset = half + fw * 0.52;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cap = new THREE.Mesh(
          new THREE.BoxGeometry(fw * 0.94, 0.25, fw * 0.94),
          this.trimMat
        );
        cap.position.set(sx * cornerOffset, 2.0, sz * cornerOffset);
        this.boardGroup.add(cap);
      }
    }

    const underBase = new THREE.Mesh(
      new THREE.BoxGeometry(BOARD_CONSTANTS.PLAY_SIZE + 2, 0.6, BOARD_CONSTANTS.PLAY_SIZE + 2),
      this.frameMat
    );
    underBase.position.y = -3.7;
    this.boardGroup.add(underBase);

    this.scene.add(this.boardGroup);
  }

          buildAimVisuals()       {
    this.powerRing = new THREE.Mesh(
      new THREE.RingGeometry(2.4, 3.0, 36),
      new THREE.MeshBasicMaterial({
        color: '#22d3ee',
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
      })
    );
    this.powerRing.rotation.x = -Math.PI / 2;
    this.powerRing.position.y = 0.06;
    this.powerRing.visible = false;
    this.aimGroup.add(this.powerRing);

    this.invalidRing = new THREE.Mesh(
      new THREE.RingGeometry(2.3, 2.85, 32),
      new THREE.MeshBasicMaterial({
        color: '#ef4444',
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
      })
    );
    this.invalidRing.rotation.x = -Math.PI / 2;
    this.invalidRing.position.y = 0.08;
    this.invalidRing.visible = false;
    this.aimGroup.add(this.invalidRing);

    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.2, 0),
      new THREE.Vector3(0, 0.2, -20),
    ]);
    const lineMat = new THREE.LineDashedMaterial({
      color: '#38bdf8',
      dashSize: 1.4,
      gapSize: 0.9,
      transparent: true,
      opacity: 0.95,
    });
    this.aimLine = new THREE.Line(lineGeo, lineMat);
    this.aimLine.visible = false;
    this.aimGroup.add(this.aimLine);

    this.ghostRing = new THREE.Mesh(
      new THREE.RingGeometry(1.75, 2.1, 32),
      new THREE.MeshBasicMaterial({
        color: '#fde047',
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
      })
    );
    this.ghostRing.rotation.x = -Math.PI / 2;
    this.ghostRing.position.y = 0.07;
    this.ghostRing.visible = false;
    this.aimGroup.add(this.ghostRing);

    const defGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.2, 0),
      new THREE.Vector3(0, 0.2, -10),
    ]);
    this.deflectLine = new THREE.Line(
      defGeo,
      new THREE.LineBasicMaterial({
        color: '#fde047',
        transparent: true,
        opacity: 0.9,
      })
    );
    this.deflectLine.visible = false;
    this.aimGroup.add(this.deflectLine);

    const trailGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.25, 0),
      new THREE.Vector3(0, 0.25, 0),
    ]);
    const style =
      STRIKER_STYLES.find((s) => s.id === this.strikerStyleId) ?? STRIKER_STYLES[0];
    this.trailMat = new THREE.LineBasicMaterial({
      color: style.trailColor,
      transparent: true,
      opacity: 0.72,
    });
    this.trailLine = new THREE.Line(trailGeo, this.trailMat);
    this.trailLine.visible = false;
    this.scene.add(this.trailLine);

    this.scene.add(this.aimGroup);
  }

          getCoinSideColors()                         {
    const strikerStyle =
      STRIKER_STYLES.find((s) => s.id === this.strikerStyleId) ?? STRIKER_STYLES[0];
    const skin = COIN_SKINS.find((c) => c.id === this.coinSkinId) ?? COIN_SKINS[0];
    return {
      white: skin.whiteHex,
      black: skin.blackHex,
      queen: skin.queenHex,
      striker: strikerStyle.sideColor,
    };
  }

          ensureCoinMeshes(coins                      )       {
    const texCache = new Map                             ();
    const sideColors = this.getCoinSideColors();

    for (const coin of coins) {
      if (this.coinMeshes.has(coin.id)) continue;

      if (!texCache.has(coin.type)) {
        texCache.set(
          coin.type,
          createCoinTopTexture(coin.type, this.strikerStyleId, this.coinSkinId)
        );
      }
      const topTex = texCache.get(coin.type) ;
      const h =
        coin.type === 'striker'
          ? BOARD_CONSTANTS.STRIKER_HEIGHT
          : BOARD_CONSTANTS.COIN_HEIGHT;

      const group = new THREE.Group();

      const sideMat = new THREE.MeshStandardMaterial({
        color: sideColors[coin.type],
        roughness: coin.type === 'striker' ? 0.22 : 0.38,
        metalness: coin.type === 'striker' ? 0.25 : 0.05,
      });
      const topMat = new THREE.MeshStandardMaterial({
        map: topTex,
        roughness: coin.type === 'striker' ? 0.2 : 0.32,
        metalness: coin.type === 'striker' ? 0.15 : 0.04,
      });

      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(coin.radius, coin.radius, h, 32),
        [sideMat, topMat, sideMat]
      );
      body.position.y = h / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(body);

      this.scene.add(group);
      this.coinMeshes.set(coin.id, group);
    }
  }

         syncCoins(coins                      )       {
    this.coinSnapshots = coins.map((c) => ({ ...c }));
    if (this.webglFailed) return;
    this.ensureCoinMeshes(this.coinSnapshots);

    const activeIds = new Set(this.coinSnapshots.map((c) => c.id));
    for (const [id, mesh] of this.coinMeshes.entries()) {
      if (!activeIds.has(id)) {
        mesh.visible = false;
      }
    }

    for (const coin of this.coinSnapshots) {
      const mesh = this.coinMeshes.get(coin.id);
      if (!mesh) continue;

      if (coin.pocketed && coin.dropY <= -2.7) {
        mesh.visible = false;
        continue;
      }

      mesh.visible = true;
      mesh.position.set(coin.x, coin.dropY, coin.z);

      if (coin.pocketed && coin.dropY < -0.05) {
        const tilt = Math.min(0.45, Math.abs(coin.dropY) * 0.16);
        mesh.rotation.set(tilt, 0, tilt * 0.5);
      } else {
        mesh.rotation.set(0, 0, 0);
      }
    }

    const striker = this.coinSnapshots.find((c) => c.type === 'striker');
    if (striker && this.pointerMode !== 'aim') {
      this.invalidRing.visible = !this.strikerValid && !this.activeTimeline && !this.cameraCtrl.showcaseMode;
      this.invalidRing.position.set(striker.x, 0.08, striker.z);
    }
  }

         setTurn(seat            , mode                 , strikerValid         )       {
    this.strikerValid = strikerValid;
    this.cameraCtrl.setTurn(seat, mode);
    const base = getSeatBaseline(seat, mode);
    this.currentAimDir = { ...base.forwardDir };
    const striker = this.coinSnapshots.find((c) => c.type === 'striker');
    if (striker && !this.webglFailed) {
      this.cameraCtrl.updateAimState(
        { x: striker.x, z: striker.z },
        this.currentAimDir,
        false,
        0
      );
      this.invalidRing.visible = !strikerValid && !this.cameraCtrl.showcaseMode;
      this.invalidRing.position.set(striker.x, 0.08, striker.z);
    }
  }

         setViewMode(mode          )       {
    this.cameraCtrl.setViewMode(mode);
  }

         setCameraPreset(preset              )       {
    this.cameraCtrl.applyPreset(preset);
  }

         rotateBoard90()       {
    this.cameraCtrl.rotateBoard90();
  }

         resetCamera()       {
    this.cameraCtrl.resetCamera();
  }

         setShowcaseMode(enabled         )       {
    this.cameraCtrl.showcaseMode = enabled;
    if (enabled && !this.webglFailed) {
      this.hideAimVisuals();
      this.invalidRing.visible = false;
    }
  }

         setPaused(paused         )       {
    this.paused = paused;
    if (paused) {
      this.pointerMode = 'none';
      this.activePointerId = null;
      this.hideAimVisuals();
    }
  }

         setAutoComboCinema(enabled         )       {
    this.cameraCtrl.autoComboCinema = enabled;
    this.cameraCtrl.cinematicEnabled = enabled;
  }

         setAimGuideFull(enabled         )       {
    this.aimGuideFull = enabled;
  }

         setGraphicsSettings(
    quality                 ,
    shadows               ,
    sensitivity        ,
    rotSpeed        
  )       {
    this.cameraCtrl.sensitivity = sensitivity;
    this.cameraCtrl.rotSpeed = rotSpeed;
    if (this.webglFailed) return;
    const dprCap = quality === 'low' ? 1 : quality === 'medium' ? 1.5 : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    this.renderer.shadowMap.enabled = shadows !== 'off';
    this.keyLight.castShadow = shadows !== 'off';
    const shadowSize = shadows === 'high' ? 2048 : 1024;
    if (this.keyLight.shadow.mapSize.x !== shadowSize) {
      this.keyLight.shadow.mapSize.set(shadowSize, shadowSize);
      this.keyLight.shadow.map?.dispose();
      this.keyLight.shadow.map = null;
    }
    this.handleResize();
  }

         setBoardTheme(themeId              )       {
    this.boardThemeId = themeId;
    const theme = BOARD_THEMES.find((t) => t.id === themeId) ?? BOARD_THEMES[0];
    if (this.surfaceMat) {
      const oldMap = this.surfaceMat.map;
      this.surfaceMat.map = createBoardSurfaceTexture(themeId);
      this.surfaceMat.needsUpdate = true;
      oldMap?.dispose();
    }
    this.frameMat?.color.set(theme.frameColor);
    this.trimMat?.color.set(theme.trimColor);
  }

         setArenaTheme(arenaId              )       {
    this.arenaThemeId = arenaId;
    const arena = ARENA_THEMES.find((a) => a.id === arenaId) ?? ARENA_THEMES[0];
    this.scene.background = new THREE.Color(arena.bgHex);
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.set(arena.bgHex);
    }
    this.tableMat?.color.set(arena.tableHex);
  }

         setCoinSkin(skinId            )       {
    this.coinSkinId = skinId;
    const sideColors = this.getCoinSideColors();
    const texCache = new Map                             ();
    const oldTextures = new Set               ();

    for (const coin of this.coinSnapshots) {
      if (coin.type === 'striker') continue;
      const group = this.coinMeshes.get(coin.id);
      if (!group || !group.children[0]) continue;
      const body = group.children[0]              ;
      const mats = body.material                                ;
      if (Array.isArray(mats) && mats.length === 3) {
        if (mats[1].map) oldTextures.add(mats[1].map);
        if (!texCache.has(coin.type)) {
          texCache.set(
            coin.type,
            createCoinTopTexture(coin.type, this.strikerStyleId, skinId)
          );
        }
        mats[1].map = texCache.get(coin.type) ;
        mats[1].needsUpdate = true;
        mats[0].color.set(sideColors[coin.type]);
        mats[2].color.set(sideColors[coin.type]);
      }
    }
    oldTextures.forEach((t) => t.dispose());
  }

         previewAimPower(power01        )       {
    if (this.paused || !this.interactable || this.activeTimeline) return;
    const striker = this.coinSnapshots.find((c) => c.type === 'striker');
    if (!striker) return;
    const clamped = Math.max(0, Math.min(1, power01));
    this.currentPower = clamped;
    this.updateAimVisuals({ x: striker.x, z: striker.z }, this.currentAimDir, clamped);
    this.cameraCtrl.updateAimState(
      { x: striker.x, z: striker.z },
      this.currentAimDir,
      clamped > 0.04,
      clamped
    );
  }

         fireWithCurrentAim(power01        )       {
    if (this.paused || !this.interactable || !this.strikerValid || this.activeTimeline) {
      this.hideAimVisuals();
      return;
    }
    const striker = this.coinSnapshots.find((c) => c.type === 'striker');
    const p = Math.max(0, Math.min(1, power01));
    this.hideAimVisuals();
    if (striker) {
      this.cameraCtrl.updateAimState(
        { x: striker.x, z: striker.z },
        this.currentAimDir,
        false,
        0
      );
    }
    if (p <= 0.05) return;
    const speed =
      BOARD_CONSTANTS.MIN_SHOT_SPEED +
      p * (BOARD_CONSTANTS.MAX_SHOT_SPEED - BOARD_CONSTANTS.MIN_SHOT_SPEED);
    this.callbacks.onFireShot({
      x: this.currentAimDir.x * speed,
      z: this.currentAimDir.z * speed,
    });
  }

         setStrikerStyle(styleId                )       {
    this.strikerStyleId = styleId;
    const style = STRIKER_STYLES.find((s) => s.id === styleId) ?? STRIKER_STYLES[0];
    if (this.trailMat) {
      this.trailMat.color.set(style.trailColor);
    }
    const strikerGroup = this.coinMeshes.get('striker');
    if (strikerGroup && strikerGroup.children[0]) {
      const body = strikerGroup.children[0]              ;
      const mats = body.material                                ;
      if (Array.isArray(mats) && mats.length === 3) {
        const oldMap = mats[1].map;
        mats[1].map = createCoinTopTexture('striker', styleId, this.coinSkinId);
        mats[1].needsUpdate = true;
        oldMap?.dispose();
        mats[0].color.set(style.sideColor);
        mats[2].color.set(style.sideColor);
      }
    }
  }

         playTimeline(timeline              , isReplay         )       {
    this.activeTimeline = timeline;
    this.isReplay = isReplay;
    this.playbackSimTime = 0;
    this.triggeredEventIdx = 0;
    this.trailPoints = [];
    if (!this.webglFailed) {
      this.trailLine.visible = false;
      this.hideAimVisuals();
    }
    this.cameraCtrl.startShotPlayback(timeline, isReplay);
  }

         cancelPlayback()       {
    this.activeTimeline = null;
    this.isReplay = false;
    if (!this.webglFailed && this.trailLine) {
      this.trailLine.visible = false;
    }
    this.trailPoints = [];
    this.cameraCtrl.stopShotPlayback();
  }

          spawnImpactRipple(x        , z        , colorHex        )       {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(this.rippleGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.09, z);
    this.scene.add(mesh);
    this.ripples.push({ mesh, age: 0, maxAge: 0.42 });
  }

          hideAimVisuals()       {
    if (!this.webglFailed && this.powerRing) {
      this.powerRing.visible = false;
      this.aimLine.visible = false;
      this.ghostRing.visible = false;
      this.deflectLine.visible = false;
    }
    this.callbacks.onAimChange?.(0, 0);
  }

          updateAimVisuals(strikerPos      , dir      , power        )       {
    if (power <= 0.04) {
      this.hideAimVisuals();
      return;
    }

    const angleDeg = Math.round((Math.atan2(dir.x, -dir.z) * 180) / Math.PI);
    this.callbacks.onAimChange?.(Math.round(power * 100), angleDeg);

    this.powerRing.visible = true;
    this.powerRing.position.set(strikerPos.x, 0.06, strikerPos.z);
    const ringScale = 0.8 + power * 1.45;
    this.powerRing.scale.set(ringScale, ringScale, 1);

    const ringMat = this.powerRing.material                           ;
    if (!this.strikerValid) {
      ringMat.color.set('#ef4444');
    } else if (power < 0.45) {
      ringMat.color.set('#22d3ee');
    } else if (power < 0.78) {
      ringMat.color.set('#f59e0b');
    } else {
      ringMat.color.set('#f43f5e');
    }

    const pred = predictAimGuide(this.coinSnapshots, strikerPos, dir);
    const maxPreviewLen = this.aimGuideFull ? Infinity : 16;
    const dx = pred.endPoint.x - strikerPos.x;
    const dz = pred.endPoint.z - strikerPos.z;
    const d = Math.hypot(dx, dz) || 1;
    const clampedLen = Math.min(d, maxPreviewLen);
    const lineEnd = {
      x: strikerPos.x + (dx / d) * clampedLen,
      z: strikerPos.z + (dz / d) * clampedLen,
    };

    const linePos = this.aimLine.geometry.attributes.position                         ;
    linePos.setXYZ(0, strikerPos.x, 0.25, strikerPos.z);
    linePos.setXYZ(1, lineEnd.x, 0.25, lineEnd.z);
    linePos.needsUpdate = true;
    this.aimLine.computeLineDistances();
    this.aimLine.visible = true;

    if (
      this.aimGuideFull &&
      pred.hitType === 'coin' &&
      pred.hitCoinPos &&
      pred.targetDeflectDir
    ) {
      this.ghostRing.visible = true;
      this.ghostRing.position.set(pred.endPoint.x, 0.08, pred.endPoint.z);

      const dLen = 9 + power * 14;
      const defAttr = this.deflectLine.geometry.attributes.position                         ;
      defAttr.setXYZ(0, pred.hitCoinPos.x, 0.25, pred.hitCoinPos.z);
      defAttr.setXYZ(
        1,
        pred.hitCoinPos.x + pred.targetDeflectDir.x * dLen,
        0.25,
        pred.hitCoinPos.z + pred.targetDeflectDir.z * dLen
      );
      defAttr.needsUpdate = true;
      this.deflectLine.visible = true;
    } else {
      this.ghostRing.visible = false;
      this.deflectLine.visible = false;
    }
  }

          screenToBoard(clientX        , clientY        )              {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const out = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(this.boardPlane, out)) {
      return { x: out.x, z: out.z };
    }
    return null;
  }

          bindEvents()       {
    const dom = this.renderer.domElement;

    dom.addEventListener('pointerdown', (e) => {
      if (this.paused || this.cameraCtrl.showcaseMode) return;
      this.touchPoints.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.touchPoints.size === 2) {
        const pts = Array.from(this.touchPoints.values());
        this.activePinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        this.pointerMode = 'none';
        this.activePointerId = null;
        this.hideAimVisuals();
        return;
      }

      if (this.activePointerId !== null) return;
      this.activePointerId = e.pointerId;
      this.lastPointerScreen = { x: e.clientX, y: e.clientY };

      const hit = this.screenToBoard(e.clientX, e.clientY);
      const striker = this.coinSnapshots.find((c) => c.type === 'striker');

      if (
        this.interactable &&
        !this.activeTimeline &&
        hit &&
        striker &&
        Math.hypot(hit.x - striker.x, hit.z - striker.z) <= 7.0
      ) {
        this.pointerMode = 'aim';
        dom.setPointerCapture(e.pointerId);
      } else {
        this.pointerMode = 'orbit';
        dom.setPointerCapture(e.pointerId);
      }
    });

    dom.addEventListener('pointermove', (e) => {
      if (this.paused || this.cameraCtrl.showcaseMode) return;
      if (this.touchPoints.has(e.pointerId)) {
        this.touchPoints.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      if (this.touchPoints.size === 2 && this.activePinchDist !== null) {
        const pts = Array.from(this.touchPoints.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        const diff = this.activePinchDist - dist;
        this.activePinchDist = dist;
        this.cameraCtrl.zoomBy(diff * 0.22);
        return;
      }

      if (e.pointerId !== this.activePointerId) return;

      if (this.pointerMode === 'aim') {
        const hit = this.screenToBoard(e.clientX, e.clientY);
        const striker = this.coinSnapshots.find((c) => c.type === 'striker');
        if (!hit || !striker) return;

        const pullX = striker.x - hit.x;
        const pullZ = striker.z - hit.z;
        const pullDist = Math.hypot(pullX, pullZ);

        if (pullDist < 2.1) {
          this.currentPower = 0;
          this.hideAimVisuals();
          this.cameraCtrl.updateAimState(
            { x: striker.x, z: striker.z },
            this.currentAimDir,
            false,
            0
          );
          return;
        }

        const dir = { x: pullX / pullDist, z: pullZ / pullDist };
        const power = Math.min(1, Math.max(0, (pullDist - 2.1) / 14.5));
        this.currentAimDir = dir;
        this.currentPower = power;

        this.updateAimVisuals({ x: striker.x, z: striker.z }, dir, power);
        this.cameraCtrl.updateAimState(
          { x: striker.x, z: striker.z },
          dir,
          true,
          power
        );
      } else if (this.pointerMode === 'orbit') {
        const dx = e.clientX - this.lastPointerScreen.x;
        const dy = e.clientY - this.lastPointerScreen.y;
        this.lastPointerScreen = { x: e.clientX, y: e.clientY };
        this.cameraCtrl.orbitBy(-dx * 0.0085, -dy * 0.0065);
      }
    });

    const releasePointer = (e              ) => {
      this.touchPoints.delete(e.pointerId);
      if (this.touchPoints.size < 2) {
        this.activePinchDist = null;
      }

      if (e.pointerId !== this.activePointerId) return;

      if (this.pointerMode === 'aim') {
        const striker = this.coinSnapshots.find((c) => c.type === 'striker');
        if (
          !this.paused &&
          this.interactable &&
          this.strikerValid &&
          !this.activeTimeline &&
          striker &&
          this.currentPower > 0.05
        ) {
          const speed =
            BOARD_CONSTANTS.MIN_SHOT_SPEED +
            this.currentPower *
              (BOARD_CONSTANTS.MAX_SHOT_SPEED - BOARD_CONSTANTS.MIN_SHOT_SPEED);
          this.callbacks.onFireShot({
            x: this.currentAimDir.x * speed,
            z: this.currentAimDir.z * speed,
          });
        }
        this.currentPower = 0;
        this.hideAimVisuals();
        if (striker) {
          this.cameraCtrl.updateAimState(
            { x: striker.x, z: striker.z },
            this.currentAimDir,
            false,
            0
          );
        }
      }

      this.pointerMode = 'none';
      this.activePointerId = null;
    };

    dom.addEventListener('pointerup', releasePointer);
    dom.addEventListener('pointercancel', releasePointer);

    dom.addEventListener(
      'wheel',
      (e) => {
        if (this.paused || this.cameraCtrl.showcaseMode) return;
        e.preventDefault();
        this.cameraCtrl.zoomBy(e.deltaY * 0.05);
      },
      { passive: false }
    );
  }

          handleResize()       {
    if (this.webglFailed) return;
    const width = Math.max(1, this.container.clientWidth || window.innerWidth || 360);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight || 640);
    this.camera.aspect = width / height;
    this.cameraCtrl.setAspectRatio(this.camera.aspect);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

          stepPlayback(realDt        )       {
    if (!this.activeTimeline || this.paused) return;

    const tl = this.activeTimeline;
    const scale = this.cameraCtrl.getPlaybackTimeScale(this.playbackSimTime);
    this.playbackSimTime += realDt * scale;

    while (
      this.triggeredEventIdx < tl.events.length &&
      tl.events[this.triggeredEventIdx].time <= this.playbackSimTime
    ) {
      const ev = tl.events[this.triggeredEventIdx++];
      this.callbacks.onSoundEvent(ev);
      if (!this.webglFailed) {
        if (ev.type === 'coin' && ev.impulse > 22) {
          this.cameraCtrl.triggerShake(ev.impulse);
          this.spawnImpactRipple(ev.x, ev.z, '#38bdf8');
        } else if (ev.type === 'pocket') {
          this.spawnImpactRipple(
            ev.x,
            ev.z,
            ev.coinType === 'queen' ? '#fb7185' : '#fde047'
          );
        }
      }
    }

    const frameIdx = Math.min(
      tl.frames.length - 1,
      Math.max(0, Math.floor(this.playbackSimTime * 60))
    );
    const frame = tl.frames[frameIdx];
    const coinsToRender              = frame.coins.map((c) => ({
      ...c,
      radius:
        c.type === 'striker'
          ? BOARD_CONSTANTS.STRIKER_RADIUS
          : BOARD_CONSTANTS.COIN_RADIUS,
      mass:
        c.type === 'striker'
          ? BOARD_CONSTANTS.STRIKER_MASS
          : BOARD_CONSTANTS.COIN_MASS,
    }));
    this.syncCoins(coinsToRender);

    const strikerSnap = frame.coins.find((c) => c.type === 'striker');
    if (
      !this.webglFailed &&
      this.trailLine &&
      strikerSnap &&
      !strikerSnap.pocketed &&
      Math.hypot(strikerSnap.vx, strikerSnap.vz) > 4
    ) {
      const pt = new THREE.Vector3(strikerSnap.x, 0.35, strikerSnap.z);
      const last = this.trailPoints[this.trailPoints.length - 1];
      if (!last || last.distanceTo(pt) > 0.65) {
        this.trailPoints.push(pt);
        if (this.trailPoints.length > 26) {
          this.trailPoints.shift();
        }
      }
      if (this.trailPoints.length >= 2) {
        this.trailLine.geometry.dispose();
        this.trailLine.geometry = new THREE.BufferGeometry().setFromPoints(this.trailPoints);
        this.trailLine.visible = true;
      }
    }

    if (this.playbackSimTime >= tl.duration + 0.15) {
      const finished = tl;
      const wasReplay = this.isReplay;
      this.activeTimeline = null;
      this.isReplay = false;
      if (!this.webglFailed && this.trailLine) {
        this.trailLine.visible = false;
      }
      this.trailPoints = [];
      this.cameraCtrl.stopShotPlayback();
      this.callbacks.onShotPlaybackEnd(finished, wasReplay);
    }
  }

          updateRipples(dt        )       {
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.age += dt;
      if (r.age >= r.maxAge) {
        this.scene.remove(r.mesh);
        (r.mesh.material                  ).dispose();
        this.ripples.splice(i, 1);
        continue;
      }
      const t = r.age / r.maxAge;
      const s = 1 + t * 2.4;
      r.mesh.scale.set(s, s, 1);
      (r.mesh.material                           ).opacity = (1 - t) * 0.85;
    }
  }

          animate = ()       => {
    this.rafId = requestAnimationFrame(this.animate);
    const now = performance.now();
    const realDt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    this.stepPlayback(realDt);
    if (!this.webglFailed) {
      this.updateRipples(realDt);
      this.cameraCtrl.update(this.camera, realDt, this.playbackSimTime);
      this.renderer.render(this.scene, this.camera);
    }
  };

         dispose()       {
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    if (!this.webglFailed) {
      this.renderer.dispose();
    }
  }
}
