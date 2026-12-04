import {
  BOARD_CONSTANTS,
  CinematicStyle,
  CoinState,
  FrameCoinSnapshot,
  POCKETS,
  PhysicsEvent,
  PlayerSeat,
  PowderMode,
  ShotFrame,
  ShotHighlight,
  ShotTimeline,
  Vec2,
} from '../types/game';

const SURFACE_DRAG = 1.48; // exponential velocity damping per second
const LINEAR_DRAG = 10.5; // constant sliding friction deceleration
const FAST_SURFACE_DRAG = 1.04;
const FAST_LINEAR_DRAG = 7.4;
const STOP_SPEED = 0.45;
const RESTITUTION_COIN = 0.89;
const RESTITUTION_STRIKER = 0.92;
const RESTITUTION_WALL = 0.82;

                                
                 
                           
                     
                    
                          
 

export function cloneCoins(coins                      )              {
  return coins.map((c) => ({ ...c }));
}

function snapshotCoins(coins                      )                      {
  return coins.map((c) => ({
    id: c.id,
    type: c.type,
    x: c.x,
    z: c.z,
    vx: c.vx,
    vz: c.vz,
    pocketed: c.pocketed,
    pocketIndex: c.pocketIndex,
    dropY: c.dropY,
  }));
}

function checkPockets(
  coins             ,
  frame        ,
  time        ,
  events                
)       {
  for (const coin of coins) {
    if (coin.pocketed) continue;

    // Slight lip funneling near the pocket rim
    for (let i = 0; i < POCKETS.length; i++) {
      const p = POCKETS[i];
      const dx = p.x - coin.x;
      const dz = p.z - coin.z;
      const dist = Math.hypot(dx, dz);
      const captureRadius = BOARD_CONSTANTS.POCKET_RADIUS - coin.radius * 0.06;

      if (dist <= captureRadius) {
        const speed = Math.hypot(coin.vx, coin.vz);
        coin.pocketed = true;
        coin.pocketIndex = i;
        coin.vx *= 0.25;
        coin.vz *= 0.25;
        events.push({
          type: 'pocket',
          frame,
          time,
          x: p.x,
          z: p.z,
          impulse: speed,
          coinId: coin.id,
          coinType: coin.type,
          pocketIndex: i,
        });
        break;
      } else if (dist < BOARD_CONSTANTS.POCKET_RADIUS + coin.radius * 0.35 && dist > 0.01) {
        // Gentle inward bevel pull near pocket edge
        const pull = 36 / dist;
        coin.vx += dx * pull * 0.016;
        coin.vz += dz * pull * 0.016;
      }
    }
  }
}

function resolveWalls(
  coins             ,
  frame        ,
  time        ,
  events                
)       {
  const limit = BOARD_CONSTANTS.PLAY_HALF;
  for (const coin of coins) {
    if (coin.pocketed) continue;

    // Skip rail clamping right inside a pocket corner mouth so corner shots fall cleanly
    let insidePocketMouth = false;
    for (const p of POCKETS) {
      if (Math.hypot(coin.x - p.x, coin.z - p.z) < BOARD_CONSTANTS.POCKET_RADIUS + 0.3) {
        insidePocketMouth = true;
        break;
      }
    }
    if (insidePocketMouth) continue;

    const bound = limit - coin.radius;
    if (coin.x < -bound) {
      const impulse = Math.abs(coin.vx) * coin.mass;
      coin.x = -bound;
      coin.vx = Math.abs(coin.vx) * RESTITUTION_WALL;
      if (impulse > 3.5) {
        events.push({
          type: 'wall',
          frame,
          time,
          x: -limit,
          z: coin.z,
          impulse,
          coinId: coin.id,
          coinType: coin.type,
        });
      }
    } else if (coin.x > bound) {
      const impulse = Math.abs(coin.vx) * coin.mass;
      coin.x = bound;
      coin.vx = -Math.abs(coin.vx) * RESTITUTION_WALL;
      if (impulse > 3.5) {
        events.push({
          type: 'wall',
          frame,
          time,
          x: limit,
          z: coin.z,
          impulse,
          coinId: coin.id,
          coinType: coin.type,
        });
      }
    }

    if (coin.z < -bound) {
      const impulse = Math.abs(coin.vz) * coin.mass;
      coin.z = -bound;
      coin.vz = Math.abs(coin.vz) * RESTITUTION_WALL;
      if (impulse > 3.5) {
        events.push({
          type: 'wall',
          frame,
          time,
          x: coin.x,
          z: -limit,
          impulse,
          coinId: coin.id,
          coinType: coin.type,
        });
      }
    } else if (coin.z > bound) {
      const impulse = Math.abs(coin.vz) * coin.mass;
      coin.z = bound;
      coin.vz = -Math.abs(coin.vz) * RESTITUTION_WALL;
      if (impulse > 3.5) {
        events.push({
          type: 'wall',
          frame,
          time,
          x: coin.x,
          z: limit,
          impulse,
          coinId: coin.id,
          coinType: coin.type,
        });
      }
    }
  }
}

function resolvePairCollisions(
  coins             ,
  frame        ,
  time        ,
  events                
)       {
  const n = coins.length;
  for (let i = 0; i < n; i++) {
    const a = coins[i];
    if (a.pocketed) continue;

    for (let j = i + 1; j < n; j++) {
      const b = coins[j];
      if (b.pocketed) continue;

      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const minDist = a.radius + b.radius;
      const distSq = dx * dx + dz * dz;
      if (distSq >= minDist * minDist) continue;

      let dist = Math.sqrt(distSq);
      let nx = 1;
      let nz = 0;
      if (dist > 1e-6) {
        nx = dx / dist;
        nz = dz / dist;
      } else {
        dist = 0;
      }

      // Positional separation weighted by inverse mass
      const invMassA = 1 / a.mass;
      const invMassB = 1 / b.mass;
      const invMassSum = invMassA + invMassB;
      const overlap = minDist - dist;
      a.x -= nx * overlap * (invMassA / invMassSum);
      a.z -= nz * overlap * (invMassA / invMassSum);
      b.x += nx * overlap * (invMassB / invMassSum);
      b.z += nz * overlap * (invMassB / invMassSum);

      const rvx = b.vx - a.vx;
      const rvz = b.vz - a.vz;
      const velAlongNormal = rvx * nx + rvz * nz;
      if (velAlongNormal > 0) continue;

      const e =
        a.type === 'striker' || b.type === 'striker'
          ? RESTITUTION_STRIKER
          : RESTITUTION_COIN;
      const jImpulse = (-(1 + e) * velAlongNormal) / invMassSum;

      a.vx -= jImpulse * invMassA * nx;
      a.vz -= jImpulse * invMassA * nz;
      b.vx += jImpulse * invMassB * nx;
      b.vz += jImpulse * invMassB * nz;

      if (jImpulse > 1.8) {
        events.push({
          type: 'coin',
          frame,
          time,
          x: a.x + nx * a.radius,
          z: a.z + nz * a.radius,
          impulse: jImpulse,
          coinId: a.id,
          otherCoinId: b.id,
          coinType: a.type,
          otherCoinType: b.type,
        });
      }
    }
  }
}

function applyFrictionAndIntegrate(
  coins             ,
  dt        ,
  powderMode             = 'classic'
)          {
  let anyMoving = false;
  const surfDrag = powderMode === 'fast' ? FAST_SURFACE_DRAG : SURFACE_DRAG;
  const linDrag = powderMode === 'fast' ? FAST_LINEAR_DRAG : LINEAR_DRAG;
  const expFactor = Math.exp(-surfDrag * dt);

  for (const coin of coins) {
    if (coin.pocketed) {
      if (coin.pocketIndex !== null) {
        const pocket = POCKETS[coin.pocketIndex];
        coin.x += (pocket.x - coin.x) * Math.min(1, dt * 14);
        coin.z += (pocket.z - coin.z) * Math.min(1, dt * 14);
      }
      if (coin.dropY > -2.8) {
        coin.dropY = Math.max(-2.8, coin.dropY - dt * 13);
        anyMoving = true;
      }
      coin.vx = 0;
      coin.vz = 0;
      continue;
    }

    coin.x += coin.vx * dt;
    coin.z += coin.vz * dt;

    coin.vx *= expFactor;
    coin.vz *= expFactor;

    const speed = Math.hypot(coin.vx, coin.vz);
    const reduced = Math.max(0, speed - linDrag * dt);
    if (reduced <= STOP_SPEED) {
      coin.vx = 0;
      coin.vz = 0;
    } else {
      const scale = reduced / speed;
      coin.vx *= scale;
      coin.vz *= scale;
      anyMoving = true;
    }
  }
  return anyMoving;
}

export function analyzeShotHighlights(
  events                         ,
  pocketedThisShot                      ,
  shooter            
)                {
  const coinHits = events.filter((e) => e.type === 'coin');
  const wallHits = events.filter((e) => e.type === 'wall');
  const pocketEvents = events.filter(
    (e) => e.type === 'pocket' && e.coinType !== 'striker'
  );

  // Detect chain collisions (coin-to-coin after striker hit) or multi-coin hits
  const chainCoinHits = coinHits.filter(
    (e) => e.coinType !== 'striker' && e.otherCoinType !== 'striker'
  );
  const strikerHits = coinHits.filter(
    (e) => e.coinType === 'striker' || e.otherCoinType === 'striker'
  );

  const isQueenShot = pocketedThisShot.some((c) => c.type === 'queen');
  const isMultiPocket = pocketEvents.length >= 2;
  const isBigBreak = coinHits.length >= 5 && strikerHits.length >= 1;
  const isCombo =
    isMultiPocket ||
    (pocketEvents.length >= 1 && (chainCoinHits.length >= 1 || strikerHits.length >= 2)) ||
    coinHits.length >= 4;

  // Bank shot: wall bounce happens before first pocket
  const firstPocket = pocketEvents[0] ?? null;
  const isBankShot =
    firstPocket !== null &&
    wallHits.some((w) => w.frame < firstPocket.frame && w.impulse > 8);

  // Pick the most dramatic impact event for camera emphasis
  let keyImpact                      = null;
  if (chainCoinHits.length > 0 && pocketEvents.length > 0) {
    keyImpact = chainCoinHits[0];
  } else if (coinHits.length > 0) {
    keyImpact = coinHits.reduce((best, cur) =>
      cur.impulse > best.impulse ? cur : best
    );
  }

  // Hero pocket event: prefer Queen, else first non-striker pocket
  const heroPocketEvent =
    pocketEvents.find((e) => e.coinType === 'queen') ?? pocketEvents[0] ?? null;

  let cinematicStyle                 = 'Coin Tracking Shot';
  let labelEn = `Player ${shooter} Shot`;
  if (isQueenShot && isMultiPocket) {
    cinematicStyle = 'Queen Pocket Shot';
    labelEn = 'QUEEN COMBO!';
  } else if (isQueenShot) {
    cinematicStyle = 'Queen Pocket Shot';
    labelEn = 'QUEEN POCKET!';
  } else if (isMultiPocket) {
    cinematicStyle = 'Multi-Coin Combo Shot';
    labelEn = `DOUBLE COMBO! (${pocketEvents.length} Coins)`;
  } else if (isBankShot) {
    cinematicStyle = 'Pocket Close-Up';
    labelEn = 'BANK REBOUND!';
  } else if (isCombo && pocketEvents.length > 0) {
    cinematicStyle = 'Multi-Coin Combo Shot';
    labelEn = 'COMBO SHOT!';
  } else if (isBigBreak) {
    cinematicStyle = 'Slow-Motion Power Shot';
    labelEn = 'POWER BREAK!';
  } else if (pocketEvents.length === 1) {
    cinematicStyle = 'Pocket Close-Up';
    labelEn = `NICE POCKET!`;
  }

  return {
    isCombo,
    isQueenShot,
    isMultiPocket,
    isBankShot,
    isBigBreak,
    totalPocketed: pocketEvents.length,
    coinHitsCount: coinHits.length,
    keyImpactFrame: keyImpact?.frame ?? 8,
    keyImpactPos: keyImpact ? { x: keyImpact.x, z: keyImpact.z } : null,
    heroPocketEvent,
    pocketEvents,
    cinematicStyle,
    labelEn,
  };
}

/**
 * Runs a full deterministic shot simulation from striker launch until all coins rest.
 */
export function simulateShot(
  initialCoins                      ,
  strikerPos      ,
  shotVelocity      ,
  shooter            ,
  powderMode             = 'classic'
)               {
  const coins = cloneCoins(initialCoins);
  const striker = coins.find((c) => c.type === 'striker');
  if (!striker) {
    throw new Error('Striker missing from board state');
  }

  striker.pocketed = false;
  striker.pocketIndex = null;
  striker.dropY = 0;
  striker.x = strikerPos.x;
  striker.z = strikerPos.z;
  striker.vx = shotVelocity.x;
  striker.vz = shotVelocity.z;

  const events                 = [];
  const frames              = [
    {
      frame: 0,
      time: 0,
      coins: snapshotCoins(coins),
    },
  ];

  const dt = BOARD_CONSTANTS.FIXED_DT;
  const subDt = dt / BOARD_CONSTANTS.SUBSTEPS;
  const previouslyPocketed = new Set(
    initialCoins.filter((c) => c.pocketed && c.type !== 'striker').map((c) => c.id)
  );

  for (let frame = 1; frame <= BOARD_CONSTANTS.MAX_SIM_FRAMES; frame++) {
    let stillMoving = false;
    for (let s = 0; s < BOARD_CONSTANTS.SUBSTEPS; s++) {
      const t = (frame - 1) * dt + (s + 1) * subDt;
      checkPockets(coins, frame, t, events);
      resolvePairCollisions(coins, frame, t, events);
      resolveWalls(coins, frame, t, events);
      if (applyFrictionAndIntegrate(coins, subDt, powderMode)) {
        stillMoving = true;
      }
    }

    frames.push({
      frame,
      time: frame * dt,
      coins: snapshotCoins(coins),
    });

    if (!stillMoving && frame >= 12) {
      break;
    }
  }

  const pocketedThisShot = coins.filter(
    (c) => c.pocketed && c.type !== 'striker' && !previouslyPocketed.has(c.id)
  );
  const strikerPocketed = coins.some((c) => c.type === 'striker' && c.pocketed);
  const highlights = analyzeShotHighlights(events, pocketedThisShot, shooter);

  return {
    shooter,
    strikerStart: { ...strikerPos },
    shotVelocity: { ...shotVelocity },
    frames,
    events,
    highlights,
    duration: frames[frames.length - 1].time,
    pocketedThisShot,
    strikerPocketed,
  };
}

/**
 * Computes exact swept-circle trajectory prediction for aiming feedback.
 */
export function predictAimGuide(
  coins                      ,
  strikerPos      ,
  dir      
)                {
  const len = Math.hypot(dir.x, dir.z);
  const nx = len > 1e-6 ? dir.x / len : 0;
  const nz = len > 1e-6 ? dir.z / len : -1;

  const limit = BOARD_CONSTANTS.PLAY_HALF - BOARD_CONSTANTS.STRIKER_RADIUS;
  let bestT = Infinity;
  let hitCoin                   = null;

  for (const c of coins) {
    if (c.pocketed || c.type === 'striker') continue;
    const ox = strikerPos.x - c.x;
    const oz = strikerPos.z - c.z;
    const r = BOARD_CONSTANTS.STRIKER_RADIUS + c.radius;
    const b = ox * nx + oz * nz;
    const cVal = ox * ox + oz * oz - r * r;
    if (cVal <= 0) continue; // overlapping
    const disc = b * b - cVal;
    if (disc < 0) continue;
    const t = -b - Math.sqrt(disc);
    if (t > 0 && t < bestT) {
      bestT = t;
      hitCoin = c;
    }
  }

  // Also check rail intersections
  let wallT = Infinity;
  if (nx > 1e-5) wallT = Math.min(wallT, (limit - strikerPos.x) / nx);
  if (nx < -1e-5) wallT = Math.min(wallT, (-limit - strikerPos.x) / nx);
  if (nz > 1e-5) wallT = Math.min(wallT, (limit - strikerPos.z) / nz);
  if (nz < -1e-5) wallT = Math.min(wallT, (-limit - strikerPos.z) / nz);

  if (hitCoin && bestT < wallT) {
    const endPoint = {
      x: strikerPos.x + nx * bestT,
      z: strikerPos.z + nz * bestT,
    };
    const dx = hitCoin.x - endPoint.x;
    const dz = hitCoin.z - endPoint.z;
    const dLen = Math.hypot(dx, dz) || 1;
    return {
      endPoint,
      hitType: 'coin',
      hitCoinId: hitCoin.id,
      hitCoinPos: { x: hitCoin.x, z: hitCoin.z },
      targetDeflectDir: { x: dx / dLen, z: dz / dLen },
    };
  }

  const finalT = Number.isFinite(wallT) ? Math.max(0, wallT) : 40;
  return {
    endPoint: {
      x: strikerPos.x + nx * finalT,
      z: strikerPos.z + nz * finalT,
    },
    hitType: 'wall',
  };
}
