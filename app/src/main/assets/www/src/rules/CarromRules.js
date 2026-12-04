import {
  BOARD_CONSTANTS,
  CoinState,
  CoinType,
  GameState,
  MatchConfig,
  PlayerCountMode,
  PlayerScore,
  PlayerSeat,
  QueenState,
  QueenStatusDisplay,
  ShotTimeline,
  TeamId,
  TurnSummary,
  Vec2,
} from '../types/game';
import { cloneCoins } from '../physics/CarromPhysics.js';

                               
                  
                     
                  
                   
 

export function getSeatBaseline(
  seat            ,
  mode                 
)               {
  const b = BOARD_CONSTANTS.BASELINE_Z;
  if (mode === '4p_ffa' || mode === '4p_team') {
    if (seat === 1) {
      return { axis: 'x', fixedCoord: b, azimuth: 0, forwardDir: { x: 0, z: -1 } };
    }
    if (seat === 2) {
      return {
        axis: 'z',
        fixedCoord: b,
        azimuth: Math.PI / 2,
        forwardDir: { x: -1, z: 0 },
      };
    }
    if (seat === 3) {
      return { axis: 'x', fixedCoord: -b, azimuth: Math.PI, forwardDir: { x: 0, z: 1 } };
    }
    return {
      axis: 'z',
      fixedCoord: -b,
      azimuth: -Math.PI / 2,
      forwardDir: { x: 1, z: 0 },
    };
  }

  // 2-player or solo
  if (seat === 1) {
    return { axis: 'x', fixedCoord: b, azimuth: 0, forwardDir: { x: 0, z: -1 } };
  }
  return { axis: 'x', fixedCoord: -b, azimuth: Math.PI, forwardDir: { x: 0, z: 1 } };
}

export function getBaselineZ(player            )         {
  return player === 1 ? BOARD_CONSTANTS.BASELINE_Z : -BOARD_CONSTANTS.BASELINE_Z;
}

export function getStrikerCoordsForSlider(
  seat            ,
  mode                 ,
  sliderCoord        
)       {
  const base = getSeatBaseline(seat, mode);
  if (base.axis === 'x') {
    return { x: sliderCoord, z: base.fixedCoord };
  }
  return { x: base.fixedCoord, z: sliderCoord };
}

export function getSliderCoordFromStriker(
  striker           ,
  seat            ,
  mode                 
)         {
  const base = getSeatBaseline(seat, mode);
  return base.axis === 'x' ? striker.x : striker.z;
}

export function createInitialCoins(includeQueen = true)              {
  const coins              = [];
  const r = BOARD_CONSTANTS.COIN_RADIUS;
  const gap = 0.08;
  const step = 2 * r + gap;

  let whiteIdx = 1;
  let blackIdx = 1;

  const pushCoin = (type          , x        , z        ) => {
    let id = 'queen';
    if (type === 'white') id = `w${whiteIdx++}`;
    else if (type === 'black') id = `b${blackIdx++}`;
    coins.push({
      id,
      type,
      x,
      z,
      vx: 0,
      vz: 0,
      radius: r,
      mass: BOARD_CONSTANTS.COIN_MASS,
      pocketed: false,
      pocketIndex: null,
      dropY: 0,
    });
  };

  if (includeQueen) {
    pushCoin('queen', 0, 0);
  }

  for (let i = 0; i < 6; i++) {
    const angle = (i * Math.PI) / 3;
    const type           = i % 2 === 0 ? 'white' : 'black';
    pushCoin(type, Math.cos(angle) * step, Math.sin(angle) * step);
  }

  const outerPattern             = [
    'white',
    'black',
    'white',
    'black',
    'black',
    'white',
    'white',
    'black',
    'white',
    'black',
    'black',
    'white',
  ];

  for (let i = 0; i < 12; i++) {
    const angle = (i * Math.PI) / 6;
    const isCorner = i % 2 === 0;
    const dist = isCorner ? step * 2 : step * Math.sqrt(3);
    pushCoin(outerPattern[i], Math.cos(angle) * dist, Math.sin(angle) * dist);
  }

  coins.push({
    id: 'striker',
    type: 'striker',
    x: 0,
    z: BOARD_CONSTANTS.BASELINE_Z,
    vx: 0,
    vz: 0,
    radius: BOARD_CONSTANTS.STRIKER_RADIUS,
    mass: BOARD_CONSTANTS.STRIKER_MASS,
    pocketed: false,
    pocketIndex: null,
    dropY: 0,
  });

  return coins;
}

export function isStrikerPositionValid(
  coins                      ,
  x        ,
  z        ,
  seat             = 1,
  mode                  = '1p_ai'
)          {
  const base = getSeatBaseline(seat, mode);
  const slideCoord = base.axis === 'x' ? x : z;
  if (Math.abs(slideCoord) > BOARD_CONSTANTS.BASELINE_HALF_LEN + 0.05) {
    return false;
  }
  for (const c of coins) {
    if (c.pocketed || c.type === 'striker') continue;
    const minDist = BOARD_CONSTANTS.STRIKER_RADIUS + c.radius + 0.06;
    if (Math.hypot(c.x - x, c.z - z) < minDist) {
      return false;
    }
  }
  return true;
}

export function findNearestValidStrikerCoord(
  coins                      ,
  seat            ,
  mode                 ,
  preferredCoord = 0
)         {
  const clamped = Math.max(
    -BOARD_CONSTANTS.BASELINE_HALF_LEN,
    Math.min(BOARD_CONSTANTS.BASELINE_HALF_LEN, preferredCoord)
  );
  const pos0 = getStrikerCoordsForSlider(seat, mode, clamped);
  if (isStrikerPositionValid(coins, pos0.x, pos0.z, seat, mode)) return clamped;

  for (
    let offset = 0.5;
    offset <= BOARD_CONSTANTS.BASELINE_HALF_LEN * 2;
    offset += 0.5
  ) {
    const right = clamped + offset;
    if (right <= BOARD_CONSTANTS.BASELINE_HALF_LEN) {
      const pr = getStrikerCoordsForSlider(seat, mode, right);
      if (isStrikerPositionValid(coins, pr.x, pr.z, seat, mode)) return right;
    }
    const left = clamped - offset;
    if (left >= -BOARD_CONSTANTS.BASELINE_HALF_LEN) {
      const pl = getStrikerCoordsForSlider(seat, mode, left);
      if (isStrikerPositionValid(coins, pl.x, pl.z, seat, mode)) return left;
    }
  }
  return clamped;
}

export function findNearestValidStrikerX(
  coins                      ,
  player            ,
  preferredX = 0
)         {
  return findNearestValidStrikerCoord(coins, player, '1p_ai', preferredX);
}

export function findFreeReturnSpot(
  coins                      ,
  radius         = BOARD_CONSTANTS.COIN_RADIUS
)       {
  const isClear = (x        , z        ) => {
    for (const c of coins) {
      if (c.pocketed || c.type === 'striker') continue;
      if (Math.hypot(c.x - x, c.z - z) < radius + c.radius + 0.15) return false;
    }
    return (
      Math.abs(x) < BOARD_CONSTANTS.PLAY_HALF - radius - 2 &&
      Math.abs(z) < BOARD_CONSTANTS.PLAY_HALF - radius - 2
    );
  };

  if (isClear(0, 0)) return { x: 0, z: 0 };

  for (let dist = 1.6; dist < 24; dist += 1.4) {
    for (let a = 0; a < 16; a++) {
      const ang = (a * Math.PI * 2) / 16;
      const x = Math.cos(ang) * dist;
      const z = Math.sin(ang) * dist;
      if (isClear(x, z)) return { x, z };
    }
  }
  return { x: 0, z: 0 };
}

function returnCoinToBoard(coins             , coin           )       {
  const spot = findFreeReturnSpot(coins, coin.radius);
  coin.pocketed = false;
  coin.pocketIndex = null;
  coin.dropY = 0;
  coin.vx = 0;
  coin.vz = 0;
  coin.x = spot.x;
  coin.z = spot.z;
}

export function resetStrikerForTurn(
  coins             ,
  seat            ,
  mode                  = '1p_ai'
)       {
  const striker = coins.find((c) => c.type === 'striker');
  if (!striker) return;
  const coord = findNearestValidStrikerCoord(coins, seat, mode, 0);
  const pos = getStrikerCoordsForSlider(seat, mode, coord);
  striker.pocketed = false;
  striker.pocketIndex = null;
  striker.dropY = 0;
  striker.vx = 0;
  striker.vz = 0;
  striker.x = pos.x;
  striker.z = pos.z;
}

export function createNewGameState(config             )            {
  const coins = createInitialCoins(config.queenEnabled);
  const players                = config.players.map((p) => ({
    seat: p.seat,
    name: p.name,
    avatarId: p.avatarId,
    isAI: p.isAI,
    team: p.team,
    coinColor: p.coinColor,
    points: 0,
    whitePocketed: 0,
    blackPocketed: 0,
    hasQueen: false,
    fouls: 0,
  }));

  const p1Name = players[0]?.name ?? 'Player 1';
  let statusMessage = `${p1Name}'s Turn — Drag Striker Back to Shoot`;
  if (config.gameMode === 'practice') {
    statusMessage = 'Practice Mode — Aim Freely & Test Combo Shots';
  }

  return {
    config: { ...config, players: config.players.map((p) => ({ ...p })) },
    turn: 1,
    coins,
    queenState: 'on_board',
    players,
    teamAScore: 0,
    teamBScore: 0,
    turnNumber: 1,
    remainingMatchSec: config.matchDurationSec,
    winnerSeat: null,
    winnerTeam: null,
    isDraw: false,
    statusMessage,
  };
}

export function getNextSeat(state           , current            )             {
  if (state.config.gameMode === 'practice') return 1;
  const count = state.players.length;
  if (count <= 1) return 1;
  const idx = state.players.findIndex((p) => p.seat === current);
  const nextIdx = (idx + 1) % count;
  return state.players[nextIdx].seat;
}

export function getPlayerCoinOwnership(
  state           ,
  seat            
)                            {
  if (state.config.gameMode !== 'classic') return 'any';
  if (state.config.playerCountMode === '4p_ffa') return 'any';
  const player = state.players.find((p) => p.seat === seat);
  if (state.config.playerCountMode === '4p_team') {
    return player?.team === 'B' ? 'black' : 'white';
  }
  if (player?.coinColor) return player.coinColor;
  return seat === 1 ? state.config.p1CoinColor : state.config.p1CoinColor === 'white' ? 'black' : 'white';
}

export function getQueenStatusDisplay(state           )                     {
  if (!state.config.queenEnabled) return 'Queen Covered';
  if (state.queenState === 'on_board') return 'Queen Available';
  if (state.queenState.startsWith('pending_')) return 'Queen Needs Cover';
  if (state.config.playerCountMode === '4p_team') {
    if (state.queenState === 'covered_1' || state.queenState === 'covered_3') {
      return 'Queen Awarded to Team A';
    }
    return 'Queen Awarded to Team B';
  }
  return 'Queen Covered';
}

function isQueenPendingForTurn(
  queenState            ,
  shooter            ,
  mode                 
)          {
  if (mode === '4p_team') {
    const shooterIsA = shooter === 1 || shooter === 3;
    if (shooterIsA) return queenState === 'pending_1' || queenState === 'pending_3';
    return queenState === 'pending_2' || queenState === 'pending_4';
  }
  return queenState === `pending_${shooter}`;
}

function isQueenCoveredByTeamOrPlayer(queenState            )          {
  return (
    queenState === 'covered_1' ||
    queenState === 'covered_2' ||
    queenState === 'covered_3' ||
    queenState === 'covered_4'
  );
}

export function handleTurnTimeout(state           )            {
  if (state.winnerSeat || state.winnerTeam || state.isDraw) return state;
  if (state.config.gameMode === 'practice') return state;

  const coins = cloneCoins(state.coins);
  let queenState = state.queenState;
  if (queenState.startsWith('pending_')) {
    const q = coins.find((c) => c.type === 'queen');
    if (q && q.pocketed) {
      returnCoinToBoard(coins, q);
    }
    queenState = 'on_board';
  }

  const nextTurn = getNextSeat(state, state.turn);
  resetStrikerForTurn(coins, nextTurn, state.config.playerCountMode);
  const nextPlayer = state.players.find((p) => p.seat === nextTurn);

  return {
    ...state,
    turn: nextTurn,
    coins,
    queenState,
    turnNumber: state.turnNumber + 1,
    statusMessage: `TIME'S UP! ${nextPlayer?.name ?? `Player ${nextTurn}`}'s Turn`,
  };
}

export function resolveTimedMatchEnd(state           )            {
  if (state.winnerSeat || state.winnerTeam || state.isDraw) return state;

  if (state.config.playerCountMode === '4p_team') {
    if (state.teamAScore > state.teamBScore) {
      return {
        ...state,
        winnerTeam: 'A',
        statusMessage: `TIME OVER! Team A Wins (${state.teamAScore} - ${state.teamBScore})`,
      };
    }
    if (state.teamBScore > state.teamAScore) {
      return {
        ...state,
        winnerTeam: 'B',
        statusMessage: `TIME OVER! Team B Wins (${state.teamBScore} - ${state.teamAScore})`,
      };
    }
    return {
      ...state,
      isDraw: true,
      statusMessage: `TIME OVER! Match Draw (${state.teamAScore} - ${state.teamBScore})`,
    };
  }

  const sorted = [...state.players].sort((a, b) => b.points - a.points);
  if (sorted.length >= 2 && sorted[0].points === sorted[1].points) {
    return {
      ...state,
      isDraw: true,
      statusMessage: `TIME OVER! Match Draw (${sorted[0].points} pts)`,
    };
  }

  const top = sorted[0];
  return {
    ...state,
    winnerSeat: top.seat,
    statusMessage: `TIME OVER! ${top.name} Wins (${top.points} pts)`,
  };
}

export function applyShotResult(
  state           ,
  timeline              
)                                                 {
  const lastFrame = timeline.frames[timeline.frames.length - 1];
  const coins = cloneCoins(state.coins);

  for (const snap of lastFrame.coins) {
    const target = coins.find((c) => c.id === snap.id);
    if (target) {
      target.x = snap.x;
      target.z = snap.z;
      target.vx = 0;
      target.vz = 0;
      target.pocketed = snap.pocketed;
      target.pocketIndex = snap.pocketIndex;
      target.dropY = snap.dropY;
    }
  }

  const shooterSeat = state.turn;
  const players = state.players.map((p) => ({ ...p }));
  const shooter = players.find((p) => p.seat === shooterSeat) ?? players[0];
  const nextCandidateSeat = getNextSeat(state, shooterSeat);
  const nextPlayerObj = players.find((p) => p.seat === nextCandidateSeat);

  const pocketedWhite = timeline.pocketedThisShot.filter((c) => c.type === 'white').length;
  const pocketedBlack = timeline.pocketedThisShot.filter((c) => c.type === 'black').length;
  const pocketedQueen = timeline.pocketedThisShot.some((c) => c.type === 'queen');
  const foul = timeline.strikerPocketed;

  let queenState             = state.queenState;
  let queenCovered = false;
  let queenReturned = false;
  let queenPending = false;
  let continuedTurn = false;
  let winnerSeat                    = null;
  let winnerTeam                = null;
  let isDraw = false;
  let bannerText = '';

  const returnQueen = () => {
    const q = coins.find((c) => c.type === 'queen');
    if (q && q.pocketed) {
      returnCoinToBoard(coins, q);
    }
    queenState = 'on_board';
    queenReturned = true;
  };

  const mode = state.config.gameMode;
  const countMode = state.config.playerCountMode;
  const ownColor = getPlayerCoinOwnership(state, shooterSeat);

  if (mode === 'classic' && ownColor !== 'any') {
    const pocketedOwn = ownColor === 'white' ? pocketedWhite : pocketedBlack;

    if (foul) {
      shooter.fouls += 1;
      if (queenState.startsWith('pending_') || pocketedQueen) {
        returnQueen();
      }
      const penaltyCoin = coins.find((c) => c.type === ownColor && c.pocketed);
      if (penaltyCoin) {
        returnCoinToBoard(coins, penaltyCoin);
      }
      continuedTurn = false;
      bannerText = `Foul! Striker Pocketed — 1 ${ownColor} coin returned`;
    } else {
      const wasPending = isQueenPendingForTurn(queenState, shooterSeat, countMode);

      if (pocketedQueen && state.config.queenEnabled) {
        if (pocketedOwn > 0) {
          queenState = `covered_${shooterSeat}`;
          queenCovered = true;
          continuedTurn = true;
          bannerText = 'Queen Pocketed & Covered!';
        } else {
          queenState = `pending_${shooterSeat}`;
          queenPending = true;
          continuedTurn = true;
          bannerText = 'Queen Pocketed! Pocket a coin to cover';
        }
      } else if (wasPending) {
        if (pocketedOwn > 0) {
          queenState = `covered_${shooterSeat}`;
          queenCovered = true;
          continuedTurn = true;
          bannerText = 'Queen Covered! Great Shot';
        } else {
          returnQueen();
          continuedTurn = false;
          bannerText = 'Queen Cover Missed — Queen Returned';
        }
      } else if (pocketedOwn > 0) {
        continuedTurn = true;
        bannerText = timeline.highlights.isCombo
          ? `${timeline.highlights.labelEn}`
          : `Nice Pocket! ${shooter.name} shoots again`;
      } else {
        continuedTurn = false;
        bannerText = `${nextPlayerObj?.name ?? `Player ${nextCandidateSeat}`}'s Turn`;
      }

      // Guard: if player pockets their last coin while Queen is still on board
      const remainingOwn = coins.filter((c) => c.type === ownColor && !c.pocketed).length;
      if (remainingOwn === 0 && state.config.queenEnabled && queenState === 'on_board') {
        const lastCoin = coins.find((c) => c.type === ownColor && c.pocketed);
        if (lastCoin) {
          returnCoinToBoard(coins, lastCoin);
          continuedTurn = false;
          bannerText = 'Pocket & cover the Queen before your final coin!';
        }
      }
    }

    // Recalculate board counts and classic scores
    const remWhite = coins.filter((c) => c.type === 'white' && !c.pocketed).length;
    const remBlack = coins.filter((c) => c.type === 'black' && !c.pocketed).length;
    const whitePocketedBoard = 9 - remWhite;
    const blackPocketedBoard = 9 - remBlack;

    const queenDone = !state.config.queenEnabled || isQueenCoveredByTeamOrPlayer(queenState);

    for (const p of players) {
      const pColor = getPlayerCoinOwnership(state, p.seat);
      if (pColor === 'white') {
        p.whitePocketed = whitePocketedBoard;
        p.hasQueen =
          queenState === `covered_${p.seat}` ||
          (countMode === '4p_team' &&
            (queenState === 'covered_1' || queenState === 'covered_3'));
        p.points = whitePocketedBoard * 10 + (p.hasQueen ? 50 : 0);
      } else {
        p.blackPocketed = blackPocketedBoard;
        p.hasQueen =
          queenState === `covered_${p.seat}` ||
          (countMode === '4p_team' &&
            (queenState === 'covered_2' || queenState === 'covered_4'));
        p.points = blackPocketedBoard * 10 + (p.hasQueen ? 50 : 0);
      }
    }

    if (remWhite === 0 && queenDone) {
      if (countMode === '4p_team') {
        winnerTeam = 'A';
        bannerText = 'Team A (White) Wins the Match!';
      } else {
        const wPlayer = players.find((p) => getPlayerCoinOwnership(state, p.seat) === 'white');
        winnerSeat = wPlayer?.seat ?? 1;
        bannerText = `${wPlayer?.name ?? 'White'} Wins the Match!`;
      }
    } else if (remBlack === 0 && queenDone) {
      if (countMode === '4p_team') {
        winnerTeam = 'B';
        bannerText = 'Team B (Black) Wins the Match!';
      } else {
        const bPlayer = players.find((p) => getPlayerCoinOwnership(state, p.seat) === 'black');
        winnerSeat = bPlayer?.seat ?? 2;
        bannerText = `${bPlayer?.name ?? 'Black'} Wins the Match!`;
      }
    }
  } else {
    // FREESTYLE / POINTS / TIMED / PRACTICE / 4P-FFA
    const whiteVal = mode === 'points' ? 10 : 20;
    const blackVal = 10;
    const queenVal = 50;
    const anyStd = pocketedWhite + pocketedBlack > 0;
    const earned = pocketedWhite * whiteVal + pocketedBlack * blackVal;

    if (foul) {
      shooter.fouls += 1;
      if (queenState.startsWith('pending_') || pocketedQueen) {
        returnQueen();
      }
      shooter.points = Math.max(0, shooter.points + earned - 10);
      continuedTurn = mode === 'practice';
      bannerText = mode === 'practice' ? 'Practice Foul (-10 pts)' : 'Striker Foul! (-10 pts)';
    } else {
      shooter.points += earned;
      shooter.whitePocketed += pocketedWhite;
      shooter.blackPocketed += pocketedBlack;

      const wasPending = isQueenPendingForTurn(queenState, shooterSeat, countMode);
      const remStdAfter = coins.filter(
        (c) => (c.type === 'white' || c.type === 'black') && !c.pocketed
      ).length;

      if (pocketedQueen && state.config.queenEnabled) {
        if (anyStd || remStdAfter === 0) {
          queenState = `covered_${shooterSeat}`;
          queenCovered = true;
          shooter.hasQueen = true;
          shooter.points += queenVal;
          continuedTurn = true;
          bannerText = `Queen Covered! +${earned + queenVal} pts`;
        } else {
          queenState = `pending_${shooterSeat}`;
          queenPending = true;
          continuedTurn = true;
          bannerText = 'Queen Pocketed! Pocket a coin to cover (+50)';
        }
      } else if (wasPending) {
        if (anyStd) {
          queenState = `covered_${shooterSeat}`;
          queenCovered = true;
          shooter.hasQueen = true;
          shooter.points += queenVal;
          continuedTurn = true;
          bannerText = `Queen Covered! +${earned + queenVal} pts`;
        } else {
          returnQueen();
          continuedTurn = mode === 'practice';
          bannerText = 'Queen Cover Missed — Queen Returned';
        }
      } else if (anyStd) {
        continuedTurn = true;
        bannerText = timeline.highlights.isCombo
          ? `${timeline.highlights.labelEn} (+${earned} pts)`
          : `+${earned} pts! Shoot again`;
      } else {
        continuedTurn = mode === 'practice';
        bannerText =
          mode === 'practice'
            ? 'Practice Mode — Line up your next shot'
            : `${nextPlayerObj?.name ?? `Player ${nextCandidateSeat}`}'s Turn`;
      }
    }

    // Recompute team scores cleanly for 4P team
    const remainingBoardCoins = coins.filter(
      (c) => c.type !== 'striker' && !c.pocketed
    ).length;

    if (mode === 'timed' || mode === 'practice') {
      // Auto re-rack if all coins cleared while match continues
      if (remainingBoardCoins === 0) {
        const fresh = createInitialCoins(state.config.queenEnabled);
        coins.splice(0, coins.length, ...fresh);
        queenState = 'on_board';
        bannerText = 'Board Cleared! Fresh Rack Ready';
      }
    } else {
      // Target score or board cleared check for Freestyle / Points / 4P FFA
      const teamATotal = players
        .filter((p) => p.team === 'A')
        .reduce((sum, p) => sum + p.points, 0);
      const teamBTotal = players
        .filter((p) => p.team === 'B')
        .reduce((sum, p) => sum + p.points, 0);

      const boardDone =
        remainingBoardCoins === 0 && !queenState.startsWith('pending_');

      if (countMode === '4p_team') {
        if (
          teamATotal >= state.config.targetScore ||
          teamBTotal >= state.config.targetScore ||
          boardDone
        ) {
          if (teamATotal > teamBTotal) {
            winnerTeam = 'A';
            bannerText = `Team A Wins! (${teamATotal} - ${teamBTotal})`;
          } else if (teamBTotal > teamATotal) {
            winnerTeam = 'B';
            bannerText = `Team B Wins! (${teamBTotal} - ${teamATotal})`;
          } else {
            isDraw = true;
            bannerText = `Match Draw! (${teamATotal} - ${teamBTotal})`;
          }
        }
      } else {
        const topPlayer = [...players].sort((a, b) => b.points - a.points)[0];
        if (topPlayer.points >= state.config.targetScore || boardDone) {
          const tied = players.filter((p) => p.points === topPlayer.points);
          if (tied.length > 1) {
            isDraw = true;
            bannerText = `Match Draw! (${topPlayer.points} pts)`;
          } else {
            winnerSeat = topPlayer.seat;
            bannerText = `${topPlayer.name} Wins! (${topPlayer.points} pts)`;
          }
        }
      }
    }
  }

  let teamAScore = 0;
  let teamBScore = 0;
  if (countMode === '4p_team') {
    if (mode === 'classic') {
      teamAScore = players.find((p) => p.team === 'A')?.points ?? 0;
      teamBScore = players.find((p) => p.team === 'B')?.points ?? 0;
    } else {
      teamAScore = players
        .filter((p) => p.team === 'A')
        .reduce((s, p) => s + p.points, 0);
      teamBScore = players
        .filter((p) => p.team === 'B')
        .reduce((s, p) => s + p.points, 0);
    }
  }

  const hasResult = Boolean(winnerSeat || winnerTeam || isDraw);
  const nextTurn             = hasResult
    ? shooterSeat
    : continuedTurn
      ? shooterSeat
      : nextCandidateSeat;

  resetStrikerForTurn(coins, nextTurn, countMode);

  const nextState            = {
    config: state.config,
    turn: nextTurn,
    coins,
    queenState,
    players,
    teamAScore,
    teamBScore,
    turnNumber: state.turnNumber + 1,
    remainingMatchSec: state.remainingMatchSec,
    winnerSeat,
    winnerTeam,
    isDraw,
    statusMessage: bannerText,
  };

  return {
    nextState,
    summary: {
      nextTurn,
      continuedTurn,
      foul,
      queenCovered,
      queenReturned,
      queenPending,
      pocketedWhite,
      pocketedBlack,
      pocketedQueen,
      winnerSeat,
      winnerTeam,
      isDraw,
      bannerText,
    },
  };
}
