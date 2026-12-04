import * as THREE from 'three';
import {
  BOARD_CONSTANTS,
  BoardThemeId,
  CoinSkinId,
  CoinType,
  POCKETS,
  StrikerStyleId,
} from '../types/game';

function cmToPx(cm        , size        )         {
  return ((cm + BOARD_CONSTANTS.PLAY_HALF) / BOARD_CONSTANTS.PLAY_SIZE) * size;
}

function cmLenToPx(cm        , size        )         {
  return (cm / BOARD_CONSTANTS.PLAY_SIZE) * size;
}

export function createBoardSurfaceTexture(
  theme               = 'maple'
)                      {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d') ;

  const isCyber = theme === 'cyber';
  const isRose = theme === 'rosewood';
  const isEmerald = theme === 'emerald';

  const grad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    size * 0.08,
    size * 0.5,
    size * 0.5,
    size * 0.72
  );
  if (isCyber) {
    grad.addColorStop(0, '#162238');
    grad.addColorStop(0.65, '#101827');
    grad.addColorStop(1, '#090f1a');
  } else if (isEmerald) {
    grad.addColorStop(0, '#174237');
    grad.addColorStop(0.65, '#103129');
    grad.addColorStop(1, '#0a221c');
  } else if (isRose) {
    grad.addColorStop(0, '#eed09d');
    grad.addColorStop(0.65, '#ddb472');
    grad.addColorStop(1, '#c8974f');
  } else {
    grad.addColorStop(0, '#f5dca8');
    grad.addColorStop(0.65, '#e8c484');
    grad.addColorStop(1, '#d8af69');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  if (isCyber || isEmerald) {
    ctx.strokeStyle = isCyber ? 'rgba(56, 189, 248, 0.06)' : 'rgba(226, 185, 111, 0.06)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 16; i++) {
      const p = (i / 16) * size;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }
  } else {
    for (let i = 0; i < 420; i++) {
      const y = (i / 420) * size;
      const alpha = 0.018 + (Math.sin(i * 1.7) * 0.5 + 0.5) * 0.025;
      ctx.strokeStyle =
        i % 2 === 0
          ? `rgba(130, 82, 34, ${alpha})`
          : `rgba(255, 244, 214, ${alpha})`;
      ctx.lineWidth = 1 + (i % 3);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(
        size * 0.33,
        y + Math.sin(i * 0.4) * 3,
        size * 0.66,
        y - Math.cos(i * 0.3) * 3,
        size,
        y
      );
      ctx.stroke();
    }
  }

  const lineInk = isCyber ? '#38bdf8' : isEmerald ? '#e2b96f' : '#241812';
  const accentInk = isCyber ? '#f43f5e' : isEmerald ? '#ef4444' : '#a82323';
  const centerFill = isCyber ? '#0f172a' : isEmerald ? '#103129' : '#f3d9a4';

  const cx = size / 2;
  const cy = size / 2;

  const centerOuterR = cmLenToPx(8.5, size);
  ctx.strokeStyle = lineInk;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(cx, cy, centerOuterR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = accentInk;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, centerOuterR - 5, 0, Math.PI * 2);
  ctx.stroke();

  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 8; i++) {
    ctx.rotate(Math.PI / 4);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-centerOuterR * 0.16, -centerOuterR * 0.32);
    ctx.lineTo(0, -centerOuterR * 0.9);
    ctx.lineTo(centerOuterR * 0.16, -centerOuterR * 0.32);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? accentInk : lineInk;
    ctx.fill();
  }
  ctx.restore();

  const queenR = cmLenToPx(1.75, size);
  ctx.fillStyle = accentInk;
  ctx.beginPath();
  ctx.arc(cx, cy, queenR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = lineInk;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  const baseZ = BOARD_CONSTANTS.BASELINE_Z;
  const baseHalf = BOARD_CONSTANTS.BASELINE_HALF_LEN;
  const bandHalf = cmLenToPx(1.55, size);
  const circleR = cmLenToPx(1.55, size);

  const drawBaseline = (
    x1cm        ,
    z1cm        ,
    x2cm        ,
    z2cm        ,
    horiz         
  ) => {
    const x1 = cmToPx(x1cm, size);
    const y1 = cmToPx(z1cm, size);
    const x2 = cmToPx(x2cm, size);
    const y2 = cmToPx(z2cm, size);

    ctx.strokeStyle = lineInk;
    ctx.lineCap = 'round';

    if (horiz) {
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x1, y1 + (z1cm > 0 ? bandHalf : -bandHalf));
      ctx.lineTo(x2, y2 + (z2cm > 0 ? bandHalf : -bandHalf));
      ctx.stroke();

      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x1, y1 - (z1cm > 0 ? bandHalf : -bandHalf));
      ctx.lineTo(x2, y2 - (z2cm > 0 ? bandHalf : -bandHalf));
      ctx.stroke();
    } else {
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x1 + (x1cm > 0 ? bandHalf : -bandHalf), y1);
      ctx.lineTo(x2 + (x2cm > 0 ? bandHalf : -bandHalf), y2);
      ctx.stroke();

      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x1 - (x1cm > 0 ? bandHalf : -bandHalf), y1);
      ctx.lineTo(x2 - (x2cm > 0 ? bandHalf : -bandHalf), y2);
      ctx.stroke();
    }

    for (const pt of [
      { x: x1, y: y1 },
      { x: x2, y: y2 },
    ]) {
      ctx.fillStyle = accentInk;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, circleR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = lineInk;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.fillStyle = centerFill;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, circleR * 0.36, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  drawBaseline(-baseHalf, baseZ, baseHalf, baseZ, true);
  drawBaseline(-baseHalf, -baseZ, baseHalf, -baseZ, true);
  drawBaseline(-baseZ, -baseHalf, -baseZ, baseHalf, false);
  drawBaseline(baseZ, -baseHalf, baseZ, baseHalf, false);

  for (const pocket of POCKETS) {
    const sx = Math.sign(pocket.x);
    const sz = Math.sign(pocket.z);
    const startX = cmToPx(sx * 10.5, size);
    const startY = cmToPx(sz * 10.5, size);
    const endX = cmToPx(sx * 28.2, size);
    const endY = cmToPx(sz * 28.2, size);

    ctx.strokeStyle = lineInk;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, endY);
    ctx.stroke();

    const arcCenterX = cmToPx(sx * 24.4, size);
    const arcCenterY = cmToPx(sz * 24.4, size);
    const baseAngle = Math.atan2(sz, sx);
    ctx.beginPath();
    ctx.arc(
      arcCenterX,
      arcCenterY,
      cmLenToPx(3.6, size),
      baseAngle - Math.PI * 0.72,
      baseAngle + Math.PI * 0.72
    );
    ctx.stroke();

    const angle = Math.atan2(endY - startY, endX - startX);
    const headLen = 13;
    ctx.beginPath();
    ctx.moveTo(endX, endY);
    ctx.lineTo(
      endX - headLen * Math.cos(angle - 0.45),
      endY - headLen * Math.sin(angle - 0.45)
    );
    ctx.moveTo(endX, endY);
    ctx.lineTo(
      endX - headLen * Math.cos(angle + 0.45),
      endY - headLen * Math.sin(angle + 0.45)
    );
    ctx.stroke();

    const px = cmToPx(pocket.x, size);
    const py = cmToPx(pocket.z, size);
    const pr = cmLenToPx(BOARD_CONSTANTS.POCKET_RADIUS, size);
    const pGrad = ctx.createRadialGradient(px, py, pr * 0.25, px, py, pr);
    pGrad.addColorStop(0, '#040507');
    pGrad.addColorStop(0.8, '#0c0e13');
    pGrad.addColorStop(1, isCyber ? '#1e293b' : '#261a12');
    ctx.fillStyle = pGrad;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export function createCoinTopTexture(
  type          ,
  strikerStyle                 = 'star',
  coinSkin             = 'classic'
)                      {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d') ;
  const c = size / 2;

  const skinColors         
               
     
                 
                 
                 
                    
                 
                 
                 
                    
                 
                 
                 
     
    = {
    classic: {
      w0: '#fffdf7',
      w1: '#f2e4c7',
      w2: '#d7c29c',
      wRing: 'rgba(160, 130, 88, 0.45)',
      b0: '#444854',
      b1: '#21242b',
      b2: '#111318',
      bRing: 'rgba(255, 255, 255, 0.16)',
      q0: '#fb7185',
      q1: '#be123c',
      q2: '#881337',
    },
    pearl: {
      w0: '#ffffff',
      w1: '#e2e8f0',
      w2: '#cbd5e1',
      wRing: 'rgba(100, 116, 139, 0.35)',
      b0: '#334155',
      b1: '#0f172a',
      b2: '#020617',
      bRing: 'rgba(56, 189, 248, 0.25)',
      q0: '#fda4af',
      q1: '#e11d48',
      q2: '#9f1239',
    },
    neon: {
      w0: '#ecfeff',
      w1: '#7dd3fc',
      w2: '#0284c7',
      wRing: 'rgba(255, 255, 255, 0.5)',
      b0: '#6366f1',
      b1: '#312e81',
      b2: '#1e1b4b',
      bRing: 'rgba(165, 180, 252, 0.45)',
      q0: '#fda4af',
      q1: '#f43f5e',
      q2: '#be123c',
    },
    imperial: {
      w0: '#fefce8',
      w1: '#fde047',
      w2: '#ca8a04',
      wRing: 'rgba(146, 64, 14, 0.35)',
      b0: '#10b981',
      b1: '#065f46',
      b2: '#022c22',
      bRing: 'rgba(253, 224, 71, 0.35)',
      q0: '#fca5a5',
      q1: '#dc2626',
      q2: '#7f1d1d',
    },
  };
  const sk = skinColors[coinSkin];

  if (type === 'white') {
    const g = ctx.createRadialGradient(c - 18, c - 18, 10, c, c, c);
    g.addColorStop(0, sk.w0);
    g.addColorStop(0.75, sk.w1);
    g.addColorStop(1, sk.w2);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    for (const r of [0.84, 0.66, 0.46, 0.25]) {
      ctx.strokeStyle = sk.wRing;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(c, c, c * r, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (type === 'black') {
    const g = ctx.createRadialGradient(c - 18, c - 18, 10, c, c, c);
    g.addColorStop(0, sk.b0);
    g.addColorStop(0.7, sk.b1);
    g.addColorStop(1, sk.b2);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    for (const r of [0.84, 0.66, 0.46, 0.25]) {
      ctx.strokeStyle = sk.bRing;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(c, c, c * r, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (type === 'queen') {
    const g = ctx.createRadialGradient(c - 18, c - 18, 10, c, c, c);
    g.addColorStop(0, sk.q0);
    g.addColorStop(0.6, sk.q1);
    g.addColorStop(1, sk.q2);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    for (const r of [0.84, 0.64, 0.4]) {
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.45)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(c, c, c * r, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(c, c);
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    for (let i = 0; i < 12; i++) {
      const r = i % 2 === 0 ? 34 : 16;
      const a = (i * Math.PI) / 6;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  } else {
    const palettes         
                     
                                                                                        
      = {
      star: {
        c0: '#ffffff',
        c1: '#f8fafc',
        c2: '#cbd5e1',
        ring: '#2563eb',
        star1: '#2563eb',
        star2: '#f59e0b',
      },
      royal: {
        c0: '#ffffff',
        c1: '#fef3c7',
        c2: '#d97706',
        ring: '#0ea5e9',
        star1: '#0284c7',
        star2: '#d97706',
      },
      cyber: {
        c0: '#ecfeff',
        c1: '#0f172a',
        c2: '#0284c7',
        ring: '#22d3ee',
        star1: '#22d3ee',
        star2: '#a855f7',
      },
      blaze: {
        c0: '#fff7ed',
        c1: '#991b1b',
        c2: '#ea580c',
        ring: '#fde047',
        star1: '#f97316',
        star2: '#fb7185',
      },
      jade: {
        c0: '#ecfdf5',
        c1: '#d1fae5',
        c2: '#059669',
        ring: '#f59e0b',
        star1: '#047857',
        star2: '#d97706',
      },
      obsidian: {
        c0: '#f1f5f9',
        c1: '#1e293b',
        c2: '#0f172a',
        ring: '#c084fc',
        star1: '#c084fc',
        star2: '#94a3b8',
      },
    };
    const p = palettes[strikerStyle];

    const g = ctx.createRadialGradient(c - 18, c - 18, 12, c, c, c);
    g.addColorStop(0, p.c0);
    g.addColorStop(0.58, p.c1);
    g.addColorStop(1, p.c2);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = p.ring;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(c, c, c * 0.74, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(c, c, c * 0.54, 0, Math.PI * 2);
    ctx.stroke();

    ctx.save();
    ctx.translate(c, c);
    const points = strikerStyle === 'star' ? 5 : 8;
    if (strikerStyle === 'star') {
      ctx.fillStyle = p.star1;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? 54 : 23;
        const a = (i * Math.PI) / 5 - Math.PI / 2;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
    } else {
      for (let i = 0; i < points; i++) {
        ctx.rotate((Math.PI * 2) / points);
        ctx.fillStyle = i % 2 === 0 ? p.star1 : p.star2;
        ctx.beginPath();
        ctx.moveTo(0, -10);
        ctx.lineTo(10, -48);
        ctx.lineTo(0, -58);
        ctx.lineTo(-10, -48);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
