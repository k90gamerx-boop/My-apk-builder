import {
  AIDifficulty,
  BOARD_CONSTANTS,
  CoinState,
  GameState,
  POCKETS,
  PlayerSeat,
  Vec2,
} from '../types/game';
import { simulateShot } from '../physics/CarromPhysics.js';
import {
  findNearestValidStrikerCoord,
  getPlayerCoinOwnership,
  getSeatBaseline,
  getStrikerCoordsForSlider,
  isStrikerPositionValid,
} from '../rules/CarromRules';

                             
                   
                     
 

                     
                   
                     
                         
 

function segmentBlocked(
  coins                      ,
  from      ,
  to      ,
  clearanceRadius        ,
  ignoreIds             
)          {
  const vx = to.x - from.x;
  const vz = to.z - from.z;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-4) return false;

  for (const c of coins) {
    if (c.pocketed || c.type === 'striker' || ignoreIds.has(c.id)) continue;
    const wx = c.x - from.x;
    const wz = c.z - from.z;
    const t = Math.max(0, Math.min(1, (wx * vx + wz * vz) / lenSq));
    const px = from.x + vx * t;
    const pz = from.z + vz * t;
    if (Math.hypot(c.x - px, c.z - pz) < clearanceRadius + c.radius - 0.15) {
      return true;
    }
  }
  return false;
}

function getTargetCoins(state           , seat            )              {
  const active = state.coins.filter((c) => !c.pocketed && c.type !== 'striker');
  const ownColor = getPlayerCoinOwnership(state, seat);
  const pendingOwn = state.queenState === `pending_${seat}`;

  if (ownColor !== 'any') {
    if (pendingOwn) {
      return active.filter((c) => c.type === ownColor);
    }
    const ownCoins = active.filter((c) => c.type === ownColor);
    const queen = active.find((c) => c.type === 'queen');
    if (queen && state.config.queenEnabled && ownCoins.length >= 1) {
      return [...ownCoins, queen];
    }
    return ownCoins;
  }

  if (pendingOwn) {
    return active.filter((c) => c.type === 'white' || c.type === 'black');
  }
  return active;
}

export function chooseAIShot(state           , seat             = 2)             {
  const mode = state.config.playerCountMode;
  const baseline = getSeatBaseline(seat, mode);
  const targets = getTargetCoins(state, seat);
  const sampleCoords = [-19, -13, -7, 0, 7, 13, 19];

  const validPositions = sampleCoords
    .map((coord) => getStrikerCoordsForSlider(seat, mode, coord))
    .filter((pos) => isStrikerPositionValid(state.coins, pos.x, pos.z, seat, mode));

  if (validPositions.length === 0) {
    const fallbackCoord = findNearestValidStrikerCoord(state.coins, seat, mode, 0);
    validPositions.push(getStrikerCoordsForSlider(seat, mode, fallbackCoord));
  }

  const candidates              = [];

  for (const coin of targets) {
    for (const pocket of POCKETS) {
      const toPocketX = pocket.x - coin.x;
      const toPocketZ = pocket.z - coin.z;
      const distPocket = Math.hypot(toPocketX, toPocketZ);
      if (distPocket < 1) continue;

      const pDirX = toPocketX / distPocket;
      const pDirZ = toPocketZ / distPocket;

      const ghostX = coin.x - pDirX * (coin.radius + BOARD_CONSTANTS.STRIKER_RADIUS);
      const ghostZ = coin.z - pDirZ * (coin.radius + BOARD_CONSTANTS.STRIKER_RADIUS);
      if (
        Math.abs(ghostX) > BOARD_CONSTANTS.PLAY_HALF - 2.2 ||
        Math.abs(ghostZ) > BOARD_CONSTANTS.PLAY_HALF - 2.2
      ) {
        continue;
      }

      const pocketBlocked = segmentBlocked(
        state.coins,
        { x: coin.x, z: coin.z },
        pocket,
        coin.radius,
        new Set([coin.id])
      );

      for (const sPos of validPositions) {
        const aimX = ghostX - sPos.x;
        const aimZ = ghostZ - sPos.z;
        const aimDist = Math.hypot(aimX, aimZ);
        if (aimDist < 2) continue;

        const aDirX = aimX / aimDist;
        const aDirZ = aimZ / aimDist;
        const cutDot = aDirX * pDirX + aDirZ * pDirZ;
        if (cutDot < 0.25) continue;

        const strikerBlocked = segmentBlocked(
          state.coins,
          sPos,
          { x: ghostX, z: ghostZ },
          BOARD_CONSTANTS.STRIKER_RADIUS,
          new Set([coin.id])
        );

        const baseVal =
          coin.type === 'queen'
            ? 24
            : state.config.gameMode !== 'classic' && coin.type === 'white'
              ? 18
              : 14;

        const heuristic =
          baseVal +
          cutDot * 25 -
          distPocket * 0.22 -
          aimDist * 0.08 -
          (pocketBlocked ? 18 : 0) -
          (strikerBlocked ? 22 : 0);

        const neededSpeed = Math.min(
          BOARD_CONSTANTS.MAX_SHOT_SPEED * 0.92,
          Math.max(58, ((aimDist + distPocket) * 1.45) / Math.max(0.45, cutDot))
        );

        candidates.push({
          strikerPos: sPos,
          shotVelocity: {
            x: aDirX * neededSpeed,
            z: aDirZ * neededSpeed,
          },
          heuristicScore: heuristic,
        });
      }
    }
  }

  // Fallback cluster/break shots
  const centerCoord = findNearestValidStrikerCoord(state.coins, seat, mode, 0);
  const centerPos = getStrikerCoordsForSlider(seat, mode, centerCoord);
  if (targets.length > 0) {
    const firstTarget = targets[0];
    const dx = firstTarget.x - centerPos.x;
    const dz = firstTarget.z - centerPos.z;
    const len = Math.hypot(dx, dz) || 1;
    candidates.push({
      strikerPos: centerPos,
      shotVelocity: { x: (dx / len) * 112, z: (dz / len) * 112 },
      heuristicScore: -5,
    });
  } else {
    candidates.push({
      strikerPos: centerPos,
      shotVelocity: {
        x: baseline.forwardDir.x * 115,
        z: baseline.forwardDir.z * 115,
      },
      heuristicScore: -10,
    });
  }

  candidates.sort((a, b) => b.heuristicScore - a.heuristicScore);
  const evalCount =
    state.config.aiDifficulty === 'expert'
      ? 10
      : state.config.aiDifficulty === 'hard'
        ? 8
        : 6;
  const topCandidates = candidates.slice(0, evalCount);

  let bestPlan             = topCandidates[0];
  let bestEval = -Infinity;

  const ownColor = getPlayerCoinOwnership(state, seat);
  const pendingOwn = state.queenState === `pending_${seat}`;

  for (const cand of topCandidates) {
    const sim = simulateShot(
      state.coins,
      cand.strikerPos,
      cand.shotVelocity,
      seat,
      state.config.powderMode
    );
    let score = cand.heuristicScore * 0.25;

    if (sim.strikerPocketed) {
      score -= 260;
    }

    for (const c of sim.pocketedThisShot) {
      if (ownColor !== 'any') {
        if (c.type === ownColor) {
          score += pendingOwn ? 190 : 120;
        } else if (c.type === 'queen') {
          score += 135;
        } else {
          score -= 40;
        }
      } else {
        if (c.type === 'queen') score += 140;
        else if (c.type === 'white') score += pendingOwn ? 175 : 110;
        else if (c.type === 'black') score += pendingOwn ? 160 : 85;
      }
    }

    if (sim.highlights.isCombo) score += 25;
    if (sim.events.some((e) => e.type === 'coin')) score += 6;

    if (score > bestEval) {
      bestEval = score;
      bestPlan = {
        strikerPos: cand.strikerPos,
        shotVelocity: cand.shotVelocity,
      };
    }
  }

  return applyAIDifficultyNoise(bestPlan, state.config.aiDifficulty);
}

function applyAIDifficultyNoise(plan            , difficulty              )             {
  const jitterRad =
    difficulty === 'easy'
      ? 0.085
      : difficulty === 'medium'
        ? 0.036
        : difficulty === 'hard'
          ? 0.015
          : 0.004;

  const powerScale =
    difficulty === 'easy'
      ? 0.86 + Math.random() * 0.28
      : difficulty === 'medium'
        ? 0.94 + Math.random() * 0.12
        : difficulty === 'hard'
          ? 0.97 + Math.random() * 0.06
          : 0.99 + Math.random() * 0.02;

  const angleOffset = (Math.random() - 0.5) * 2 * jitterRad;
  const cos = Math.cos(angleOffset);
  const sin = Math.sin(angleOffset);
  const vx = plan.shotVelocity.x;
  const vz = plan.shotVelocity.z;

  return {
    strikerPos: plan.strikerPos,
    shotVelocity: {
      x: (vx * cos - vz * sin) * powerScale,
      z: (vx * sin + vz * cos) * powerScale,
    },
  };
}
