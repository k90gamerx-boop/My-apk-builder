import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  PLAYER_COLORS,
  OUTER_TRACK,
  START_INDICES,
  STAR_INDICES,
  HOME_LANES,
  YARD_SPOTS,
  YARD_CENTERS,
  getCoordForPawn,
} from './ludo-engine.js';

const BOARD_TOP_Y = 0.28;
const DIE_HALF = 0.47;

const FACE_TARGET_EULERS = {
  1: new THREE.Euler(0, 0, 0),
  2: new THREE.Euler(-Math.PI / 2, 0, 0),
  3: new THREE.Euler(0, 0, Math.PI / 2),
  4: new THREE.Euler(0, 0, -Math.PI / 2),
  5: new THREE.Euler(Math.PI / 2, 0, 0),
  6: new THREE.Euler(Math.PI, 0, 0),
};

export function boardToWorld(row, col) {
  return { x: col - 7, z: row - 7 };
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function easeOutQuad(t) {
  return 1 - (1 - t) * (1 - t);
}

export class LudoScene3D {
  constructor(container, { onPawnClick, onDiceClick, onPawnHover } = {}) {
    this.container = container;
    this.onPawnClick = onPawnClick || (() => {});
    this.onDiceClick = onDiceClick || (() => {});
    this.onPawnHover = onPawnHover || (() => {});

    this.pawns = new Map(); // key `${playerId}-${pawnId}` -> pawn visual object
    this.selectablePawnKeys = new Set();
    this.legalMoveMap = new Map(); // pawnKey -> move descriptor
    this.hoveredPawnKey = null;
    this.activePlayerId = 0;
    this.canRollDice = false;

    this.animations = []; // active async visual animations
    this.confettiParticles = [];
    this.turnStrips = [];

    this._raycaster = new THREE.Raycaster();
    this._pointer = new THREE.Vector2();
    this._pointerDownPos = { x: 0, y: 0 };

    this._initRenderer();
    this._initScene();
    this._initLighting();
    this._buildTableAndBoard();
    this._buildDice();
    this._buildPreviewMarker();
    this._bindEvents();

    this._clock = new THREE.Clock();
    this._disposed = false;
    this.currentPreset = 'iso';
    this._userOrbited = false;
    this.controls.addEventListener('start', () => {
      this._userOrbited = true;
    });
    this.setCameraPreset('iso', false);
    this._animate();
  }

  _initRenderer() {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 140);
    this.camera.position.set(0, 20, 17);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.minDistance = 11;
    this.controls.maxDistance = 62;
    this.controls.minPolarAngle = 0.04;
    this.controls.maxPolarAngle = Math.PI * 0.43;
    this.controls.target.set(0, 0.2, 0);
  }

  _initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#191411');
    this.scene.fog = new THREE.Fog('#191411', 50, 96);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
    this.scene.environmentIntensity = 0.65;
    roomEnv.dispose();
    pmrem.dispose();
  }

  _initLighting() {
    const hemi = new THREE.HemisphereLight('#fff6e8', '#443227', 0.72);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff5e4', 1.9);
    keyLight.position.set(10, 22, 11);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 4;
    keyLight.shadow.camera.far = 45;
    const d = 11.5;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#cbe3ff', 0.55);
    rimLight.position.set(-14, 12, -12);
    this.scene.add(rimLight);
  }

  _createWoodTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#4e2e1d';
    ctx.fillRect(0, 0, 512, 512);

    for (let i = 0; i < 180; i++) {
      const y = (i / 180) * 512;
      const alpha = 0.03 + Math.random() * 0.07;
      ctx.strokeStyle = i % 2 === 0 ? `rgba(30, 14, 6, ${alpha})` : `rgba(120, 74, 42, ${alpha})`;
      ctx.lineWidth = 1 + Math.random() * 4;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(
        170, y + (Math.random() - 0.5) * 14,
        340, y + (Math.random() - 0.5) * 14,
        512, y + (Math.random() - 0.5) * 6
      );
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _createBoardTexture() {
    const size = 2048;
    const cell = size / 15;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    // Warm ivory board background
    ctx.fillStyle = '#f6f1e6';
    ctx.fillRect(0, 0, size, size);

    const drawRoundedRect = (x, y, w, h, r) => {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
    };

    const drawStar = (cx, cy, outerR, innerR, fill, stroke) => {
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const angle = -Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 === 0 ? outerR : innerR;
        const sx = cx + Math.cos(angle) * r;
        const sy = cy + Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.closePath();
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
      }
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = cell * 0.04;
        ctx.stroke();
      }
      ctx.restore();
    };

    const drawArrow = (cx, cy, angleRad, color) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angleRad);
      ctx.fillStyle = color;
      ctx.beginPath();
      const s = cell * 0.28;
      ctx.moveTo(s, 0);
      ctx.lineTo(-s * 0.35, -s * 0.85);
      ctx.lineTo(-s * 0.35, -s * 0.32);
      ctx.lineTo(-s, -s * 0.32);
      ctx.lineTo(-s, s * 0.32);
      ctx.lineTo(-s * 0.35, s * 0.32);
      ctx.lineTo(-s * 0.35, s * 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    // Draw all 15x15 cells subtle grid first
    for (let r = 0; r < 15; r++) {
      for (let c = 0; c < 15; c++) {
        const x = c * cell;
        const y = r * cell;
        ctx.fillStyle = '#fbf7ef';
        ctx.fillRect(x, y, cell, cell);
        ctx.strokeStyle = '#d3c8b6';
        ctx.lineWidth = 3;
        ctx.strokeRect(x, y, cell, cell);
      }
    }

    // Draw Home Lanes (progress 51..55)
    HOME_LANES.forEach((lane, pIdx) => {
      const colInfo = PLAYER_COLORS[pIdx];
      lane.forEach(({ row, col }) => {
        const x = col * cell;
        const y = row * cell;
        ctx.fillStyle = colInfo.hex;
        ctx.fillRect(x + 2, y + 2, cell - 4, cell - 4);
        ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx.lineWidth = 4;
        ctx.strokeRect(x + 7, y + 7, cell - 14, cell - 14);
      });
    });

    // Draw Star Safe Squares
    STAR_INDICES.forEach((trackIdx) => {
      const { row, col } = OUTER_TRACK[trackIdx];
      const x = col * cell;
      const y = row * cell;
      ctx.fillStyle = '#efe5d0';
      ctx.fillRect(x + 2, y + 2, cell - 4, cell - 4);
      ctx.strokeStyle = '#d3c8b6';
      ctx.lineWidth = 3;
      ctx.strokeRect(x, y, cell, cell);
      drawStar(x + cell / 2, y + cell / 2, cell * 0.34, cell * 0.15, '#e2b13c', '#9c6e12');
    });

    // Draw Colored Start Squares with directional arrows
    const startAngles = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
    START_INDICES.forEach((trackIdx, pIdx) => {
      const { row, col } = OUTER_TRACK[trackIdx];
      const colInfo = PLAYER_COLORS[pIdx];
      const x = col * cell;
      const y = row * cell;
      ctx.fillStyle = colInfo.hex;
      ctx.fillRect(x + 2, y + 2, cell - 4, cell - 4);
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 4;
      ctx.strokeRect(x + 6, y + 6, cell - 12, cell - 12);
      drawArrow(x + cell / 2, y + cell / 2, startAngles[pIdx], 'rgba(255,255,255,0.92)');
    });

    // Draw the 4 Corner Yards (6x6 each)
    const yardOrigins = [
      { r: 0, c: 0 },   // Red
      { r: 0, c: 9 },   // Green
      { r: 9, c: 9 },   // Yellow
      { r: 9, c: 0 },   // Blue
    ];

    yardOrigins.forEach((origin, pIdx) => {
      const colInfo = PLAYER_COLORS[pIdx];
      const x = origin.c * cell;
      const y = origin.r * cell;
      const w = 6 * cell;
      const h = 6 * cell;

      // Colored yard block
      const grad = ctx.createRadialGradient(x + w / 2, y + h / 2, cell * 0.5, x + w / 2, y + h / 2, w * 0.72);
      grad.addColorStop(0, colInfo.lightHex);
      grad.addColorStop(0.65, colInfo.hex);
      grad.addColorStop(1, colInfo.darkHex);
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);

      // Border
      ctx.strokeStyle = '#3c2a1d';
      ctx.lineWidth = 6;
      ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);

      // Inner cream card
      const pad = cell * 0.78;
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.28)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 6;
      ctx.fillStyle = '#fbf7ef';
      drawRoundedRect(x + pad, y + pad, w - pad * 2, h - pad * 2, cell * 0.55);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = colInfo.darkHex;
      ctx.lineWidth = 4;
      drawRoundedRect(x + pad, y + pad, w - pad * 2, h - pad * 2, cell * 0.55);
      ctx.stroke();

      // Central subtle dice pad emblem in yard center
      const yc = YARD_CENTERS[pIdx];
      const ycx = (yc.col + 0.5) * cell;
      const ycy = (yc.row + 0.5) * cell;
      ctx.save();
      ctx.beginPath();
      ctx.arc(ycx, ycy, cell * 0.74, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,0,0,0.035)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.08)';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();

      // 4 Pawn dock circles
      YARD_SPOTS[pIdx].forEach(({ row, col }) => {
        const dx = (col + 0.5) * cell;
        const dy = (row + 0.5) * cell;
        const r = cell * 0.56;

        ctx.beginPath();
        ctx.arc(dx, dy, r, 0, Math.PI * 2);
        ctx.fillStyle = colInfo.hex;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(dx, dy, r * 0.76, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(dx, dy, r * 0.62, 0, Math.PI * 2);
        ctx.fillStyle = colInfo.lightHex;
        ctx.globalAlpha = 0.35;
        ctx.fill();
        ctx.globalAlpha = 1;
      });
    });

    // Draw Center 3x3 Home Triangles
    const cx = 7.5 * cell;
    const cy = 7.5 * cell;
    const left = 6 * cell;
    const right = 9 * cell;
    const top = 6 * cell;
    const bottom = 9 * cell;

    const triangles = [
      { pts: [[left, top], [left, bottom], [cx, cy]], color: PLAYER_COLORS[0] },     // Red (Left)
      { pts: [[left, top], [right, top], [cx, cy]], color: PLAYER_COLORS[1] },       // Green (Top)
      { pts: [[right, top], [right, bottom], [cx, cy]], color: PLAYER_COLORS[2] },   // Yellow (Right)
      { pts: [[left, bottom], [right, bottom], [cx, cy]], color: PLAYER_COLORS[3] }, // Blue (Bottom)
    ];

    triangles.forEach(({ pts, color }) => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      ctx.lineTo(pts[1][0], pts[1][1]);
      ctx.lineTo(pts[2][0], pts[2][1]);
      ctx.closePath();
      ctx.fillStyle = color.hex;
      ctx.fill();
      ctx.strokeStyle = '#fbf7ef';
      ctx.lineWidth = 6;
      ctx.stroke();
    });

    // Outer frame around center 3x3
    ctx.strokeStyle = '#3c2a1d';
    ctx.lineWidth = 6;
    ctx.strokeRect(left, top, 3 * cell, 3 * cell);

    // Golden center crown medallion
    ctx.beginPath();
    ctx.arc(cx, cy, cell * 0.44, 0, Math.PI * 2);
    ctx.fillStyle = '#fbf7ef';
    ctx.fill();
    ctx.strokeStyle = '#c8962e';
    ctx.lineWidth = 6;
    ctx.stroke();
    drawStar(cx, cy, cell * 0.28, cell * 0.13, '#f0b83a', '#9c6e12');

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    return tex;
  }

  _buildTableAndBoard() {
    // Tabletop studio floor
    const tableGeo = new THREE.CylinderGeometry(28, 28, 0.5, 64);
    const tableMat = new THREE.MeshStandardMaterial({
      color: '#211915',
      roughness: 0.88,
      metalness: 0.04,
    });
    const table = new THREE.Mesh(tableGeo, tableMat);
    table.position.y = -0.62;
    table.receiveShadow = true;
    this.scene.add(table);

    // Subtle felt mat under board
    const matGeo = new RoundedBoxGeometry(19.2, 0.08, 19.2, 3, 0.4);
    const matMat = new THREE.MeshStandardMaterial({
      color: '#2c221c',
      roughness: 0.95,
    });
    const feltMat = new THREE.Mesh(matGeo, matMat);
    feltMat.position.y = -0.35;
    feltMat.receiveShadow = true;
    this.scene.add(feltMat);

    // Wooden Board Base
    const woodTex = this._createWoodTexture();
    const woodMat = new THREE.MeshStandardMaterial({
      map: woodTex,
      roughness: 0.42,
      metalness: 0.05,
    });

    const baseGeo = new RoundedBoxGeometry(15.6, 0.56, 15.6, 3, 0.08);
    const baseMesh = new THREE.Mesh(baseGeo, woodMat);
    baseMesh.position.y = 0;
    baseMesh.receiveShadow = true;
    baseMesh.castShadow = true;
    this.scene.add(baseMesh);

    // 4 Beveled Wooden Border Rails
    const railMat = new THREE.MeshStandardMaterial({
      map: woodTex,
      color: '#a87d63',
      roughness: 0.36,
      metalness: 0.06,
    });

    const railSpecs = [
      { w: 17.6, h: 0.72, d: 1.0, x: 0, z: -8.3 },
      { w: 17.6, h: 0.72, d: 1.0, x: 0, z: 8.3 },
      { w: 1.0, h: 0.72, d: 15.6, x: -8.3, z: 0 },
      { w: 1.0, h: 0.72, d: 15.6, x: 8.3, z: 0 },
    ];
    railSpecs.forEach((s) => {
      const geo = new RoundedBoxGeometry(s.w, s.h, s.d, 3, 0.14);
      const rail = new THREE.Mesh(geo, railMat);
      rail.position.set(s.x, 0.02, s.z);
      rail.castShadow = true;
      rail.receiveShadow = true;
      this.scene.add(rail);
    });

    // Brass Corner Caps
    const brassMat = new THREE.MeshStandardMaterial({
      color: '#d4af5a',
      roughness: 0.25,
      metalness: 0.88,
    });
    const corners = [
      [-8.3, -8.3],
      [8.3, -8.3],
      [8.3, 8.3],
      [-8.3, 8.3],
    ];
    corners.forEach(([cx, cz]) => {
      const cap = new THREE.Mesh(new RoundedBoxGeometry(1.12, 0.76, 1.12, 3, 0.14), brassMat);
      cap.position.set(cx, 0.02, cz);
      cap.castShadow = true;
      cap.receiveShadow = true;
      this.scene.add(cap);
    });

    // 4 Player Turn Glow Strips along the wooden rim next to each yard
    const stripPositions = [
      { x: -4.5, z: -8.3, rotY: 0 },           // Red (top-left)
      { x: 4.5, z: -8.3, rotY: 0 },            // Green (top-right)
      { x: 4.5, z: 8.3, rotY: 0 },             // Yellow (bottom-right)
      { x: -4.5, z: 8.3, rotY: 0 },            // Blue (bottom-left)
    ];
    stripPositions.forEach((pos, idx) => {
      const color = PLAYER_COLORS[idx].hex;
      const stripMat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.15,
        roughness: 0.3,
        metalness: 0.2,
      });
      const strip = new THREE.Mesh(new RoundedBoxGeometry(5.2, 0.1, 0.24, 2, 0.04), stripMat);
      strip.position.set(pos.x, 0.39, pos.z);
      strip.rotation.y = pos.rotY;
      this.scene.add(strip);
      this.turnStrips.push({ mesh: strip, material: stripMat, color: new THREE.Color(color) });
    });

    // Crisp 15x15 Inlaid Board Top
    const boardTex = this._createBoardTexture();
    const boardGeo = new THREE.PlaneGeometry(15, 15);
    const boardMat = new THREE.MeshStandardMaterial({
      map: boardTex,
      roughness: 0.55,
      metalness: 0.02,
    });
    const boardTop = new THREE.Mesh(boardGeo, boardMat);
    boardTop.rotation.x = -Math.PI / 2;
    boardTop.position.y = BOARD_TOP_Y + 0.002;
    boardTop.receiveShadow = true;
    this.scene.add(boardTop);
  }

  _buildDice() {
    this.diceGroup = new THREE.Group();
    const bodyGeo = new RoundedBoxGeometry(0.94, 0.94, 0.94, 4, 0.15);
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: '#fbf7ee',
      roughness: 0.18,
      metalness: 0.0,
      clearcoat: 0.85,
      clearcoatRoughness: 0.1,
    });
    const dieBody = new THREE.Mesh(bodyGeo, bodyMat);
    dieBody.castShadow = true;
    dieBody.receiveShadow = true;
    this.diceGroup.add(dieBody);

    // Build actual 3D pips on all 6 faces (+Y:1, -Y:6, +Z:2, -Z:5, +X:3, -X:4)
    const pipGeo = new THREE.CylinderGeometry(0.082, 0.082, 0.02, 20);
    const redPipGeo = new THREE.CylinderGeometry(0.115, 0.115, 0.02, 24);
    const darkPipMat = new THREE.MeshStandardMaterial({ color: '#1b1d24', roughness: 0.35, metalness: 0.15 });
    const redPipMat = new THREE.MeshStandardMaterial({ color: '#d92836', roughness: 0.3, metalness: 0.15 });

    const d = 0.205;
    const pipLayouts = {
      1: [[0, 0]],
      2: [[-d, -d], [d, d]],
      3: [[-d, -d], [0, 0], [d, d]],
      4: [[-d, -d], [d, -d], [-d, d], [d, d]],
      5: [[-d, -d], [d, -d], [0, 0], [-d, d], [d, d]],
      6: [[-d, -d], [-d, 0], [-d, d], [d, -d], [d, 0], [d, d]],
    };

    const addFacePips = (num, axis, sign) => {
      const coords = pipLayouts[num];
      coords.forEach(([u, v]) => {
        const pip = new THREE.Mesh(num === 1 ? redPipGeo : pipGeo, num === 1 ? redPipMat : darkPipMat);
        const offset = DIE_HALF + 0.002;
        if (axis === 'y') {
          pip.position.set(u, sign * offset, v);
          if (sign < 0) pip.rotation.x = Math.PI;
        } else if (axis === 'z') {
          pip.position.set(u, v, sign * offset);
          pip.rotation.x = sign > 0 ? Math.PI / 2 : -Math.PI / 2;
        } else if (axis === 'x') {
          pip.position.set(sign * offset, v, u);
          pip.rotation.z = sign > 0 ? -Math.PI / 2 : Math.PI / 2;
        }
        this.diceGroup.add(pip);
      });
    };

    addFacePips(1, 'y', 1);
    addFacePips(6, 'y', -1);
    addFacePips(2, 'z', 1);
    addFacePips(5, 'z', -1);
    addFacePips(3, 'x', 1);
    addFacePips(4, 'x', -1);

    // Invisible click hitbox slightly larger than die
    const dieHit = new THREE.Mesh(
      new THREE.BoxGeometry(1.35, 1.35, 1.35),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    dieHit.userData = { isDice: true };
    this.diceGroup.add(dieHit);
    this.diceHitMesh = dieHit;

    // Soft glowing ring under die when waiting for human roll
    const ringGeo = new THREE.RingGeometry(0.68, 0.84, 36);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#ffd166',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
    });
    this.diceGlowRing = new THREE.Mesh(ringGeo, ringMat);
    this.diceGlowRing.rotation.x = -Math.PI / 2;
    this.diceGlowRing.position.y = BOARD_TOP_Y + 0.015;
    this.scene.add(this.diceGlowRing);

    this.scene.add(this.diceGroup);
    this._placeDieAtPlayer(0, 1);
  }

  _placeDieAtPlayer(playerId, face = 1) {
    const center = YARD_CENTERS[playerId];
    const w = boardToWorld(center.row, center.col);
    this.diceGroup.position.set(w.x, BOARD_TOP_Y + DIE_HALF, w.z);
    this.diceGroup.quaternion.setFromEuler(FACE_TARGET_EULERS[face] || FACE_TARGET_EULERS[1]);
    this.diceGlowRing.position.set(w.x, BOARD_TOP_Y + 0.014, w.z);
  }

  _buildPreviewMarker() {
    this.previewGroup = new THREE.Group();
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38, 0.38, 0.03, 28),
      new THREE.MeshBasicMaterial({
        color: '#ffe066',
        transparent: true,
        opacity: 0.45,
      })
    );
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.36, 0.46, 32),
      new THREE.MeshBasicMaterial({
        color: '#ffffff',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;

    this.previewDiscMat = disc.material;
    this.previewRingMat = ring.material;
    this.previewGroup.add(disc);
    this.previewGroup.add(ring);
    this.previewGroup.visible = false;
    this.scene.add(this.previewGroup);
  }

  _createPawnMesh(playerId, pawnId) {
    const colInfo = PLAYER_COLORS[playerId];
    const group = new THREE.Group();

    // Sculpted Lathe profile
    const pts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.31, 0.0),
      new THREE.Vector2(0.31, 0.08),
      new THREE.Vector2(0.25, 0.14),
      new THREE.Vector2(0.20, 0.22),
      new THREE.Vector2(0.14, 0.46),
      new THREE.Vector2(0.20, 0.51),
      new THREE.Vector2(0.13, 0.56),
      new THREE.Vector2(0.19, 0.65),
      new THREE.Vector2(0.21, 0.74),
      new THREE.Vector2(0.15, 0.83),
      new THREE.Vector2(0.0, 0.87),
    ];
    const latheGeo = new THREE.LatheGeometry(pts, 28);
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: colInfo.hex,
      roughness: 0.2,
      metalness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.1,
    });
    const body = new THREE.Mesh(latheGeo, bodyMat);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // Metallic collar accent
    const collar = new THREE.Mesh(
      new THREE.TorusGeometry(0.165, 0.026, 12, 28),
      new THREE.MeshStandardMaterial({
        color: '#f2d98a',
        roughness: 0.22,
        metalness: 0.85,
      })
    );
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 0.53;
    group.add(collar);

    // Selectable glowing ring
    const selRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.38, 0.04, 12, 32),
      new THREE.MeshBasicMaterial({
        color: '#fff4a3',
        transparent: true,
        opacity: 0,
      })
    );
    selRing.rotation.x = Math.PI / 2;
    selRing.position.y = 0.04;
    group.add(selRing);

    // Forgiving touch/click hitbox
    const hitMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.45, 1.05, 12),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitMesh.position.y = 0.52;
    hitMesh.userData = { pawnKey: `${playerId}-${pawnId}`, playerId, pawnId };
    group.add(hitMesh);

    this.scene.add(group);
    return {
      key: `${playerId}-${pawnId}`,
      playerId,
      pawnId,
      group,
      bodyMat,
      selRing,
      hitMesh,
      basePos: new THREE.Vector3(),
      baseScale: 1,
      isAnimating: false,
    };
  }

  /**
   * Initialize or reset all pawn meshes for the current engine state.
   */
  syncFromEngine(engine, snapPositions = true) {
    // Clear existing pawns
    for (const p of this.pawns.values()) {
      this.scene.remove(p.group);
    }
    this.pawns.clear();
    this.animations = [];
    this.selectablePawnKeys.clear();
    this.legalMoveMap.clear();
    this.previewGroup.visible = false;

    for (const player of engine.players) {
      if (!player.active) continue;
      for (const pawn of player.pawns) {
        const obj = this._createPawnMesh(player.id, pawn.id);
        this.pawns.set(obj.key, obj);
      }
    }

    if (snapPositions) {
      this.layoutAllPawns(engine, true);
    }
    this.setActivePlayer(engine.currentPlayerIndex, engine.phase === 'ROLL' && engine.getCurrentPlayer().type === 'human');
  }

  /**
   * Computes tidy target positions/scales for all pawns (including multi-pawn tile stacks).
   */
  layoutAllPawns(engine, immediate = false) {
    const occupancy = engine.getBoardOccupancy();

    // Offsets for 1..4+ pawns sharing a single square
    const stackOffsets = {
      1: [[0, 0]],
      2: [[-0.22, -0.12], [0.22, 0.12]],
      3: [[0, -0.22], [-0.22, 0.18], [0.22, 0.18]],
      4: [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]],
    };

    for (const player of engine.players) {
      if (!player.active) continue;
      for (const pawn of player.pawns) {
        const key = `${player.id}-${pawn.id}`;
        const visual = this.pawns.get(key);
        if (!visual) continue;

        const coord = getCoordForPawn(player.id, pawn.id, pawn.progress);
        const world = boardToWorld(coord.row, coord.col);

        let ox = 0;
        let oz = 0;
        let targetScale = coord.zone === 'home' ? 0.72 : 1.0;

        if (coord.zone === 'track' || coord.zone === 'homeLane') {
          const groupKey = `${coord.row},${coord.col}`;
          const list = occupancy.get(groupKey) || [];
          if (list.length > 1) {
            const idx = list.findIndex((item) => item.playerId === player.id && item.pawnId === pawn.id);
            const count = list.length;
            targetScale = count === 2 ? 0.84 : 0.72;
            if (count <= 4) {
              [ox, oz] = stackOffsets[count][idx];
            } else {
              const angle = (idx / count) * Math.PI * 2;
              ox = Math.cos(angle) * 0.26;
              oz = Math.sin(angle) * 0.26;
            }
          }
        }

        visual.basePos.set(world.x + ox, BOARD_TOP_Y, world.z + oz);
        visual.baseScale = targetScale;

        if (immediate && !visual.isAnimating) {
          visual.group.position.copy(visual.basePos);
          visual.group.scale.setScalar(targetScale);
        } else if (!visual.isAnimating) {
          // Smooth gentle slide to new stack offset
          this._tweenPawnAdjust(visual, visual.basePos.clone(), targetScale);
        }
      }
    }
  }

  _tweenPawnAdjust(visual, targetPos, targetScale) {
    const startPos = visual.group.position.clone();
    const startScale = visual.group.scale.x;
    if (startPos.distanceTo(targetPos) < 0.01 && Math.abs(startScale - targetScale) < 0.01) {
      return;
    }
    this.animations.push({
      duration: 0.22,
      elapsed: 0,
      update: (p) => {
        if (visual.isAnimating) return;
        const t = easeOutQuad(p);
        visual.group.position.lerpVectors(startPos, targetPos, t);
        const s = THREE.MathUtils.lerp(startScale, targetScale, t);
        visual.group.scale.setScalar(s);
      },
      resolve: () => {},
    });
  }

  setActivePlayer(playerId, canHumanRoll) {
    this.activePlayerId = playerId;
    this.canRollDice = Boolean(canHumanRoll);

    this.turnStrips.forEach((strip, idx) => {
      strip.material.emissiveIntensity = idx === playerId ? 1.5 : 0.12;
    });

    // Glide die smoothly to active player's yard pad
    const center = YARD_CENTERS[playerId];
    const target = boardToWorld(center.row, center.col);
    const start = this.diceGroup.position.clone();
    const end = new THREE.Vector3(target.x, BOARD_TOP_Y + DIE_HALF, target.z);
    this.diceGlowRing.position.set(target.x, BOARD_TOP_Y + 0.014, target.z);

    if (start.distanceTo(end) > 0.1) {
      this.animations.push({
        duration: 0.35,
        elapsed: 0,
        update: (p) => {
          const t = easeOutCubic(p);
          this.diceGroup.position.lerpVectors(start, end, t);
          this.diceGroup.position.y = BOARD_TOP_Y + DIE_HALF + Math.sin(p * Math.PI) * 0.85;
        },
        resolve: () => {
          this.diceGroup.position.copy(end);
        },
      });
    }
  }

  setSelectableMoves(legalMoves, engine) {
    this.selectablePawnKeys.clear();
    this.legalMoveMap.clear();
    this.previewGroup.visible = false;

    for (const move of legalMoves) {
      const key = `${move.playerId}-${move.pawnId}`;
      this.selectablePawnKeys.add(key);
      const targetCoord = getCoordForPawn(move.playerId, move.pawnId, move.toProgress);
      this.legalMoveMap.set(key, {
        ...move,
        targetWorld: boardToWorld(targetCoord.row, targetCoord.col),
      });
    }

    // Also update hover preview if pointer already over one
    if (this.hoveredPawnKey && this.legalMoveMap.has(this.hoveredPawnKey)) {
      this._showPreviewForPawn(this.hoveredPawnKey);
    } else {
      this.hoveredPawnKey = null;
    }
    if (engine) {
      this.canRollDice = false;
    }
  }

  clearSelectableMoves() {
    this.selectablePawnKeys.clear();
    this.legalMoveMap.clear();
    this.hoveredPawnKey = null;
    this.previewGroup.visible = false;
  }

  _showPreviewForPawn(pawnKey) {
    const info = this.legalMoveMap.get(pawnKey);
    if (!info) {
      this.previewGroup.visible = false;
      return;
    }
    this.previewGroup.position.set(info.targetWorld.x, BOARD_TOP_Y + 0.025, info.targetWorld.z);
    const isCapture = info.wouldCapture && info.wouldCapture.length > 0;
    this.previewDiscMat.color.set(isCapture ? '#ff3b4e' : '#ffe066');
    this.previewRingMat.color.set(isCapture ? '#ff99a4' : '#ffffff');
    this.previewGroup.visible = true;
  }

  /**
   * Animate the 3D die tumbling on the active player's yard pad and landing with `targetValue` face-up.
   */
  animateDiceRoll(playerId, targetValue) {
    return new Promise((resolve) => {
      this.canRollDice = false;
      const center = YARD_CENTERS[playerId];
      const w = boardToWorld(center.row, center.col);
      this.diceGlowRing.position.set(w.x, BOARD_TOP_Y + 0.014, w.z);

      const startPos = new THREE.Vector3(w.x, BOARD_TOP_Y + DIE_HALF, w.z);
      const startQuat = this.diceGroup.quaternion.clone();

      // Target quaternion puts `targetValue` straight up (+Y) with random horizontal yaw
      const faceQuat = new THREE.Quaternion().setFromEuler(FACE_TARGET_EULERS[targetValue]);
      const yawQuat = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0, 1, 0),
        Math.random() * Math.PI * 2
      );
      const targetQuat = yawQuat.multiply(faceQuat);

      // Spin 3 random full rotations before aligning
      const spinAxis = new THREE.Vector3(
        Math.random() - 0.5,
        0.5 + Math.random(),
        Math.random() - 0.5
      ).normalize();

      const offsetX = (Math.random() - 0.5) * 0.45;
      const offsetZ = (Math.random() - 0.5) * 0.45;

      this.animations.push({
        duration: 0.72,
        elapsed: 0,
        update: (p) => {
          // Height bounces twice
          let bounceY = 0;
          if (p < 0.55) {
            const bp = p / 0.55;
            bounceY = Math.sin(bp * Math.PI) * 2.55;
          } else if (p < 0.85) {
            const bp = (p - 0.55) / 0.30;
            bounceY = Math.sin(bp * Math.PI) * 0.72;
          } else {
            const bp = (p - 0.85) / 0.15;
            bounceY = Math.sin(bp * Math.PI) * 0.18;
          }

          // Subtle lateral hop back to center
          const lateral = Math.sin(p * Math.PI);
          this.diceGroup.position.set(
            startPos.x + offsetX * lateral,
            BOARD_TOP_Y + DIE_HALF + bounceY,
            startPos.z + offsetZ * lateral
          );

          // Spin fast early, slerp cleanly to exact targetQuat in final 40%
          if (p < 0.65) {
            const spinAngle = (p / 0.65) * Math.PI * 6.0;
            const spinQuat = new THREE.Quaternion().setFromAxisAngle(spinAxis, spinAngle);
            this.diceGroup.quaternion.copy(startQuat).premultiply(spinQuat);
          } else {
            const sp = easeOutCubic((p - 0.65) / 0.35);
            const spinEndQuat = new THREE.Quaternion()
              .setFromAxisAngle(spinAxis, Math.PI * 6.0)
              .multiply(startQuat);
            this.diceGroup.quaternion.slerpQuaternions(spinEndQuat, targetQuat, sp);
          }
        },
        resolve: () => {
          this.diceGroup.position.copy(startPos);
          this.diceGroup.quaternion.copy(targetQuat);
          resolve();
        },
      });
    });
  }

  /**
   * Animate a pawn hopping step-by-step along `moveResult.stepCoords`, plus capture/confetti.
   */
  async animatePawnMove(moveResult, engine, soundFx) {
    const key = `${moveResult.playerId}-${moveResult.pawnId}`;
    const visual = this.pawns.get(key);
    if (!visual) return;

    visual.isAnimating = true;
    const steps = moveResult.stepCoords;

    for (let i = 0; i < steps.length; i++) {
      const coord = steps[i];
      const world = boardToWorld(coord.row, coord.col);
      const fromPos = visual.group.position.clone();
      const toPos = new THREE.Vector3(world.x, BOARD_TOP_Y, world.z);

      const isYardExit = moveResult.exitsYard && i === 0;
      const duration = isYardExit ? 0.34 : 0.175;
      const arcHeight = isYardExit ? 1.55 : 0.72;

      if (soundFx) {
        if (isYardExit) soundFx.playYardExit();
        else soundFx.playHop(i);
      }

      await this._animateSingleHop(visual, fromPos, toPos, duration, arcHeight);
    }

    // Handle captured pawns flying back to their yards
    if (moveResult.captures && moveResult.captures.length > 0) {
      if (soundFx) soundFx.playCapture();
      const capturePromises = moveResult.captures.map((cap) => {
        const capKey = `${cap.playerId}-${cap.pawnId}`;
        const capVisual = this.pawns.get(capKey);
        if (!capVisual) return Promise.resolve();
        capVisual.isAnimating = true;
        const from = capVisual.group.position.clone();
        const yardWorld = boardToWorld(cap.yardCoord.row, cap.yardCoord.col);
        const to = new THREE.Vector3(yardWorld.x, BOARD_TOP_Y, yardWorld.z);

        // Burst particles at capture spot
        this.spawnBurst(from.x, BOARD_TOP_Y + 0.4, from.z, PLAYER_COLORS[cap.playerId].hex, 18);

        return this._animateSingleHop(capVisual, from, to, 0.48, 2.4, 1.0).then(() => {
          capVisual.isAnimating = false;
        });
      });
      await Promise.all(capturePromises);
    }

    if (moveResult.reachesHome) {
      if (soundFx) soundFx.playHome();
      const p = visual.group.position;
      this.spawnBurst(p.x, BOARD_TOP_Y + 0.5, p.z, PLAYER_COLORS[moveResult.playerId].hex, 28);
    } else if (moveResult.landedSafe && !moveResult.exitsYard) {
      if (soundFx) soundFx.playSafe();
    }

    visual.isAnimating = false;
    this.layoutAllPawns(engine, false);
  }

  _animateSingleHop(visual, fromPos, toPos, duration, arcHeight, targetScale = null) {
    return new Promise((resolve) => {
      const startScale = visual.group.scale.x;
      const endScale = targetScale !== null ? targetScale : 1.0;

      this.animations.push({
        duration,
        elapsed: 0,
        update: (p) => {
          const t = easeOutQuad(p);
          visual.group.position.x = THREE.MathUtils.lerp(fromPos.x, toPos.x, t);
          visual.group.position.z = THREE.MathUtils.lerp(fromPos.z, toPos.z, t);
          visual.group.position.y = BOARD_TOP_Y + Math.sin(p * Math.PI) * arcHeight;
          const s = THREE.MathUtils.lerp(startScale, endScale, t);
          visual.group.scale.setScalar(s);
        },
        resolve: () => {
          visual.group.position.copy(toPos);
          visual.group.scale.setScalar(endScale);
          resolve();
        },
      });
    });
  }

  spawnBurst(x, y, z, colorHex, count = 24) {
    const geo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
    const colors = [colorHex, '#ffd166', '#ffffff'];
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: colors[i % colors.length],
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      this.scene.add(mesh);

      const angle = Math.random() * Math.PI * 2;
      const speed = 1.6 + Math.random() * 3.4;
      this.confettiParticles.push({
        mesh,
        mat,
        vx: Math.cos(angle) * speed,
        vy: 3.2 + Math.random() * 4.2,
        vz: Math.sin(angle) * speed,
        rx: (Math.random() - 0.5) * 10,
        ry: (Math.random() - 0.5) * 10,
        life: 0,
        maxLife: 0.75 + Math.random() * 0.45,
      });
    }
  }

  spawnVictoryConfetti() {
    for (let i = 0; i < 4; i++) {
      const color = PLAYER_COLORS[i].hex;
      this.spawnBurst((i - 1.5) * 2.5, 1.4, (Math.random() - 0.5) * 3, color, 22);
    }
  }

  setCameraPreset(preset, animate = true) {
    this.currentPreset = preset;
    this._userOrbited = false;
    const aspect = (this.container.clientWidth || window.innerWidth || 1) / (this.container.clientHeight || window.innerHeight || 1);
    // Pull back on narrow mobile portrait screens so the full board width fits comfortably
    const aspectZoom = aspect < 1 ? Math.min(1.85, 1.06 / Math.max(0.45, aspect)) : 1.0;

    let targetPos;
    if (preset === 'top') {
      targetPos = new THREE.Vector3(0, 25.0 * aspectZoom, 1.1);
    } else if (preset === 'low') {
      targetPos = new THREE.Vector3(0, 14.5 * aspectZoom, 19.0 * aspectZoom);
    } else {
      // 'iso' default balanced tabletop angle
      targetPos = new THREE.Vector3(0, 20.5 * aspectZoom, 14.2 * aspectZoom);
    }

    if (!animate) {
      this.camera.position.copy(targetPos);
      this.controls.target.set(0, 0.15, 0);
      this.controls.update();
      return;
    }

    const startPos = this.camera.position.clone();
    const startTarget = this.controls.target.clone();
    const endTarget = new THREE.Vector3(0, 0.15, 0);

    this.animations.push({
      duration: 0.55,
      elapsed: 0,
      update: (p) => {
        const t = easeOutCubic(p);
        this.camera.position.lerpVectors(startPos, targetPos, t);
        this.controls.target.lerpVectors(startTarget, endTarget, t);
      },
      resolve: () => {},
    });
  }

  _bindEvents() {
    const dom = this.renderer.domElement;

    this._onResize = () => {
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      if (w <= 0 || h <= 0) return;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      if (!this._userOrbited) {
        this.setCameraPreset(this.currentPreset, false);
      }
    };
    window.addEventListener('resize', this._onResize);
    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver(() => this._onResize());
      this._resizeObserver.observe(this.container);
    }

    this._onPointerDown = (e) => {
      this._pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    this._onPointerMove = (e) => {
      if (this.selectablePawnKeys.size === 0 && !this.canRollDice) {
        dom.style.cursor = 'grab';
        return;
      }
      this._updatePointer(e);
      this._raycaster.setFromCamera(this._pointer, this.camera);

      // Check selectable pawns first
      const hitTargets = [];
      for (const key of this.selectablePawnKeys) {
        const visual = this.pawns.get(key);
        if (visual) hitTargets.push(visual.hitMesh);
      }
      if (this.canRollDice) {
        hitTargets.push(this.diceHitMesh);
      }

      const hits = this._raycaster.intersectObjects(hitTargets, false);
      if (hits.length > 0) {
        const data = hits[0].object.userData;
        dom.style.cursor = 'pointer';
        if (data.pawnKey && data.pawnKey !== this.hoveredPawnKey) {
          this.hoveredPawnKey = data.pawnKey;
          this._showPreviewForPawn(data.pawnKey);
          this.onPawnHover(data.playerId, data.pawnId);
        }
      } else {
        dom.style.cursor = 'grab';
        if (this.hoveredPawnKey !== null) {
          this.hoveredPawnKey = null;
          this.previewGroup.visible = false;
        }
      }
    };

    this._onPointerUp = (e) => {
      const dx = e.clientX - this._pointerDownPos.x;
      const dy = e.clientY - this._pointerDownPos.y;
      if (dx * dx + dy * dy > 196) return; // Ignore camera orbit drags

      this._updatePointer(e);
      this._raycaster.setFromCamera(this._pointer, this.camera);

      const hitTargets = [];
      for (const key of this.selectablePawnKeys) {
        const visual = this.pawns.get(key);
        if (visual) hitTargets.push(visual.hitMesh);
      }
      if (this.canRollDice) {
        hitTargets.push(this.diceHitMesh);
      }

      const hits = this._raycaster.intersectObjects(hitTargets, false);
      if (hits.length > 0) {
        const data = hits[0].object.userData;
        if (data.isDice) {
          this.onDiceClick();
        } else if (data.pawnKey) {
          this.onPawnClick(data.playerId, data.pawnId);
        }
      }
    };

    dom.addEventListener('pointerdown', this._onPointerDown);
    dom.addEventListener('pointermove', this._onPointerMove);
    dom.addEventListener('pointerup', this._onPointerUp);
  }

  _updatePointer(e) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this._pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this._pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  _animate() {
    if (this._disposed) return;
    requestAnimationFrame(() => this._animate());

    const dt = Math.min(this._clock.getDelta(), 0.05);
    const t = this._clock.elapsedTime;

    // Update active animations
    for (let i = this.animations.length - 1; i >= 0; i--) {
      const anim = this.animations[i];
      anim.elapsed += dt;
      const progress = Math.min(1, anim.elapsed / anim.duration);
      anim.update(progress);
      if (progress >= 1) {
        this.animations.splice(i, 1);
        anim.resolve();
      }
    }

    // Pulse selectable pawns & rings
    for (const [key, visual] of this.pawns.entries()) {
      if (this.selectablePawnKeys.has(key)) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 6.5);
        const isHovered = key === this.hoveredPawnKey;
        visual.selRing.material.opacity = isHovered ? 0.98 : 0.45 + pulse * 0.45;
        visual.selRing.scale.setScalar(isHovered ? 1.18 : 0.96 + pulse * 0.14);
        if (!visual.isAnimating) {
          visual.group.position.y = BOARD_TOP_Y + (isHovered ? 0.22 : 0.06 + pulse * 0.1);
        }
      } else {
        visual.selRing.material.opacity = 0;
        if (!visual.isAnimating) {
          visual.group.position.y = visual.basePos.y;
        }
      }
    }

    // Pulse die glow ring when waiting for human roll
    if (this.canRollDice) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 5.2);
      this.diceGlowRing.material.opacity = 0.45 + pulse * 0.45;
      this.diceGlowRing.scale.setScalar(0.95 + pulse * 0.16);
      this.diceGlowRing.material.color.set(PLAYER_COLORS[this.activePlayerId].lightHex);
    } else {
      this.diceGlowRing.material.opacity = 0;
    }

    // Update confetti particles
    for (let i = this.confettiParticles.length - 1; i >= 0; i--) {
      const c = this.confettiParticles[i];
      c.life += dt;
      if (c.life >= c.maxLife) {
        this.scene.remove(c.mesh);
        c.mat.dispose();
        this.confettiParticles.splice(i, 1);
        continue;
      }
      c.vy -= 9.8 * dt;
      c.mesh.position.x += c.vx * dt;
      c.mesh.position.y += c.vy * dt;
      c.mesh.position.z += c.vz * dt;
      c.mesh.rotation.x += c.rx * dt;
      c.mesh.rotation.y += c.ry * dt;
      c.mat.opacity = 1 - c.life / c.maxLife;
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this._disposed = true;
    window.removeEventListener('resize', this._onResize);
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
    }
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this._onPointerDown);
    dom.removeEventListener('pointermove', this._onPointerMove);
    dom.removeEventListener('pointerup', this._onPointerUp);
    this.controls.dispose();
    this.renderer.dispose();
  }
}
