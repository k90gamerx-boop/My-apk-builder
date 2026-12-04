/**
 * Pure Classic Ludo Rules Engine
 * Board coordinate system: 15x15 grid (row 0..14 top->bottom, col 0..14 left->right)
 * Players clockwise: 0 = Red (Top-Left), 1 = Green (Top-Right), 2 = Yellow (Bottom-Right), 3 = Blue (Bottom-Left)
 */

export const PLAYER_COLORS = [
  { id: 0, key: 'red', name: 'Red', hex: '#e63946', lightHex: '#ff7582', darkHex: '#9d1b27' },
  { id: 1, key: 'green', name: 'Green', hex: '#28a75b', lightHex: '#5ce08e', darkHex: '#176636' },
  { id: 2, key: 'yellow', name: 'Yellow', hex: '#f2b705', lightHex: '#ffe066', darkHex: '#a87c00' },
  { id: 3, key: 'blue', name: 'Blue', hex: '#2b7fff', lightHex: '#7bb2ff', darkHex: '#144aa3' },
];

// 52 outer track squares clockwise starting from Red's start square (6, 1)
export const OUTER_TRACK = [
  // Red arm -> top arm (0..10)
  { row: 6, col: 1 }, { row: 6, col: 2 }, { row: 6, col: 3 }, { row: 6, col: 4 }, { row: 6, col: 5 },
  { row: 5, col: 6 }, { row: 4, col: 6 }, { row: 3, col: 6 }, { row: 2, col: 6 }, { row: 1, col: 6 }, { row: 0, col: 6 },
  // Top middle (11)
  { row: 0, col: 7 },
  // Top arm -> right arm (12..23)
  { row: 0, col: 8 }, { row: 1, col: 8 }, { row: 2, col: 8 }, { row: 3, col: 8 }, { row: 4, col: 8 }, { row: 5, col: 8 },
  { row: 6, col: 9 }, { row: 6, col: 10 }, { row: 6, col: 11 }, { row: 6, col: 12 }, { row: 6, col: 13 }, { row: 6, col: 14 },
  // Right middle (24)
  { row: 7, col: 14 },
  // Right arm -> bottom arm (25..36)
  { row: 8, col: 14 }, { row: 8, col: 13 }, { row: 8, col: 12 }, { row: 8, col: 11 }, { row: 8, col: 10 }, { row: 8, col: 9 },
  { row: 9, col: 8 }, { row: 10, col: 8 }, { row: 11, col: 8 }, { row: 12, col: 8 }, { row: 13, col: 8 }, { row: 14, col: 8 },
  // Bottom middle (37)
  { row: 14, col: 7 },
  // Bottom arm -> left arm (38..49)
  { row: 14, col: 6 }, { row: 13, col: 6 }, { row: 12, col: 6 }, { row: 11, col: 6 }, { row: 10, col: 6 }, { row: 9, col: 6 },
  { row: 8, col: 5 }, { row: 8, col: 4 }, { row: 8, col: 3 }, { row: 8, col: 2 }, { row: 8, col: 1 }, { row: 8, col: 0 },
  // Left middle (50)
  { row: 7, col: 0 },
  // Turn into Red start (51)
  { row: 6, col: 0 },
];

export const START_INDICES = [0, 13, 26, 39];

// 8 Classic Safe Squares: 4 colored start squares + 4 star squares
export const STAR_INDICES = new Set([8, 21, 34, 47]);
export const SAFE_INDICES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

// 5 Home-lane squares per player (progress 51..55)
export const HOME_LANES = [
  // Red (left -> center)
  [{ row: 7, col: 1 }, { row: 7, col: 2 }, { row: 7, col: 3 }, { row: 7, col: 4 }, { row: 7, col: 5 }],
  // Green (top -> center)
  [{ row: 1, col: 7 }, { row: 2, col: 7 }, { row: 3, col: 7 }, { row: 4, col: 7 }, { row: 5, col: 7 }],
  // Yellow (right -> center)
  [{ row: 7, col: 13 }, { row: 7, col: 12 }, { row: 7, col: 11 }, { row: 7, col: 10 }, { row: 7, col: 9 }],
  // Blue (bottom -> center)
  [{ row: 13, col: 7 }, { row: 12, col: 7 }, { row: 11, col: 7 }, { row: 10, col: 7 }, { row: 9, col: 7 }],
];

// 4 Yard dock positions per player (progress === -1)
export const YARD_SPOTS = [
  // Red (rows 0..5, cols 0..5 -> center at 2.5, 2.5)
  [{ row: 1.4, col: 1.4 }, { row: 1.4, col: 3.6 }, { row: 3.6, col: 1.4 }, { row: 3.6, col: 3.6 }],
  // Green (rows 0..5, cols 9..14 -> center at 2.5, 11.5)
  [{ row: 1.4, col: 10.4 }, { row: 1.4, col: 12.6 }, { row: 3.6, col: 10.4 }, { row: 3.6, col: 12.6 }],
  // Yellow (rows 9..14, cols 9..14 -> center at 11.5, 11.5)
  [{ row: 10.4, col: 10.4 }, { row: 10.4, col: 12.6 }, { row: 12.6, col: 10.4 }, { row: 12.6, col: 12.6 }],
  // Blue (rows 9..14, cols 0..5 -> center at 11.5, 2.5)
  [{ row: 10.4, col: 1.4 }, { row: 10.4, col: 3.6 }, { row: 12.6, col: 1.4 }, { row: 12.6, col: 3.6 }],
];

// Center point of each yard (for 3D die rolling pad)
export const YARD_CENTERS = [
  { row: 2.5, col: 2.5 },
  { row: 2.5, col: 11.5 },
  { row: 11.5, col: 11.5 },
  { row: 11.5, col: 2.5 },
];

// 4 Finished home triangle slots per player (progress === 56)
export const HOME_GOAL_SPOTS = [
  // Red (left triangle)
  [{ row: 7.0, col: 6.32 }, { row: 6.42, col: 5.86 }, { row: 7.58, col: 5.86 }, { row: 7.0, col: 5.78 }],
  // Green (top triangle)
  [{ row: 6.32, col: 7.0 }, { row: 5.86, col: 6.42 }, { row: 5.86, col: 7.58 }, { row: 5.78, col: 7.0 }],
  // Yellow (right triangle)
  [{ row: 7.0, col: 7.68 }, { row: 6.42, col: 8.14 }, { row: 7.58, col: 8.14 }, { row: 7.0, col: 8.22 }],
  // Blue (bottom triangle)
  [{ row: 7.68, col: 7.0 }, { row: 8.14, col: 6.42 }, { row: 8.14, col: 7.58 }, { row: 8.22, col: 7.0 }],
];

export const MAX_PROGRESS = 56;

export function getOuterTrackIndex(playerId, progress) {
  if (progress < 0 || progress > 50) return null;
  return (START_INDICES[playerId] + progress) % 52;
}

export function getCoordForPawn(playerId, pawnIndex, progress) {
  if (progress === -1) {
    return { ...YARD_SPOTS[playerId][pawnIndex], zone: 'yard' };
  }
  if (progress >= 0 && progress <= 50) {
    const trackIdx = getOuterTrackIndex(playerId, progress);
    return { ...OUTER_TRACK[trackIdx], zone: 'track', trackIdx };
  }
  if (progress >= 51 && progress <= 55) {
    return { ...HOME_LANES[playerId][progress - 51], zone: 'homeLane' };
  }
  return { ...HOME_GOAL_SPOTS[playerId][pawnIndex], zone: 'home' };
}

export function isSafeTrackIndex(trackIdx) {
  return SAFE_INDICES.has(trackIdx);
}

/**
 * Player config entry: { id: 0..3, type: 'human'|'ai'|'off', name: string }
 */
export class LudoEngine {
  constructor(playerConfigs) {
    this.reset(playerConfigs);
  }

  reset(playerConfigs) {
    const defaultConfigs = [
      { id: 0, type: 'human', name: 'Red' },
      { id: 1, type: 'ai', name: 'Green Bot' },
      { id: 2, type: 'ai', name: 'Yellow Bot' },
      { id: 3, type: 'ai', name: 'Blue Bot' },
    ];
    const configs = playerConfigs && playerConfigs.length === 4 ? playerConfigs : defaultConfigs;

    this.players = configs.map((cfg, idx) => ({
      id: idx,
      key: PLAYER_COLORS[idx].key,
      name: cfg.name || PLAYER_COLORS[idx].name,
      type: cfg.type || 'off', // 'human' | 'ai' | 'off'
      active: cfg.type !== 'off',
      finished: false,
      rank: null,
      pawns: [0, 1, 2, 3].map((pawnIndex) => ({
        id: pawnIndex,
        playerId: idx,
        progress: -1, // -1 = yard, 0..50 = outer track, 51..55 = home lane, 56 = home
      })),
    }));

    this.activeOrder = this.players.filter((p) => p.active).map((p) => p.id);
    if (this.activeOrder.length < 2) {
      throw new Error('At least 2 active players are required.');
    }

    this.currentPlayerIndex = this.activeOrder[0];
    this.phase = 'ROLL'; // 'ROLL' | 'MOVE' | 'GAME_OVER'
    this.diceValue = null;
    this.consecutiveSixes = 0;
    this.rankings = [];
    this.turnNumber = 1;
    this.lastEvent = null;
  }

  getCurrentPlayer() {
    return this.players[this.currentPlayerIndex];
  }

  getUnfinishedActivePlayers() {
    return this.activeOrder.filter((id) => !this.players[id].finished);
  }

  getLegalMoves(playerId = this.currentPlayerIndex, dice = this.diceValue) {
    if (dice == null || dice < 1 || dice > 6) return [];
    const player = this.players[playerId];
    if (!player || !player.active || player.finished) return [];

    const moves = [];
    for (const pawn of player.pawns) {
      if (pawn.progress === MAX_PROGRESS) continue;

      if (pawn.progress === -1) {
        if (dice === 6) {
          moves.push({
            pawnId: pawn.id,
            playerId,
            fromProgress: -1,
            toProgress: 0,
            exitsYard: true,
            reachesHome: false,
            targetTrackIdx: getOuterTrackIndex(playerId, 0),
            wouldCapture: [],
          });
        }
        continue;
      }

      const nextProgress = pawn.progress + dice;
      if (nextProgress <= MAX_PROGRESS) {
        const targetTrackIdx = getOuterTrackIndex(playerId, nextProgress);
        const wouldCapture = this._findCapturesAt(playerId, targetTrackIdx);
        moves.push({
          pawnId: pawn.id,
          playerId,
          fromProgress: pawn.progress,
          toProgress: nextProgress,
          exitsYard: false,
          reachesHome: nextProgress === MAX_PROGRESS,
          targetTrackIdx,
          wouldCapture,
        });
      }
    }
    return moves;
  }

  _findCapturesAt(movingPlayerId, trackIdx) {
    if (trackIdx === null || isSafeTrackIndex(trackIdx)) return [];
    const captured = [];
    for (const other of this.players) {
      if (!other.active || other.id === movingPlayerId) continue;
      for (const pawn of other.pawns) {
        if (pawn.progress >= 0 && pawn.progress <= 50) {
          if (getOuterTrackIndex(other.id, pawn.progress) === trackIdx) {
            captured.push({ playerId: other.id, pawnId: pawn.id, progress: pawn.progress });
          }
        }
      }
    }
    return captured;
  }

  /**
   * Roll the die (or pass forcedRoll for deterministic testing).
   * Returns a result descriptor for UI & 3D animation.
   */
  rollDice(forcedRoll = null) {
    if (this.phase !== 'ROLL') {
      throw new Error(`Cannot roll in phase ${this.phase}`);
    }
    const roll = forcedRoll !== null ? forcedRoll : Math.floor(Math.random() * 6) + 1;
    if (roll < 1 || roll > 6) throw new Error(`Invalid die roll: ${roll}`);

    const playerId = this.currentPlayerIndex;
    this.diceValue = roll;

    if (roll === 6) {
      this.consecutiveSixes += 1;
    } else {
      this.consecutiveSixes = 0;
    }

    // Classic rule: 3 consecutive 6s forfeit the turn immediately
    if (this.consecutiveSixes >= 3) {
      this.consecutiveSixes = 0;
      const prevPlayer = playerId;
      this._advanceTurn();
      this.lastEvent = { type: 'TRIPLE_SIX', playerId: prevPlayer, roll };
      return {
        playerId: prevPlayer,
        roll,
        tripleSixForfeit: true,
        legalMoves: [],
        nextPlayerId: this.currentPlayerIndex,
        phase: this.phase,
      };
    }

    const legalMoves = this.getLegalMoves(playerId, roll);
    if (legalMoves.length === 0) {
      const prevPlayer = playerId;
      this.consecutiveSixes = 0;
      this._advanceTurn();
      this.lastEvent = { type: 'NO_MOVES', playerId: prevPlayer, roll };
      return {
        playerId: prevPlayer,
        roll,
        tripleSixForfeit: false,
        noMoves: true,
        legalMoves: [],
        nextPlayerId: this.currentPlayerIndex,
        phase: this.phase,
      };
    }

    this.phase = 'MOVE';
    this.lastEvent = { type: 'ROLLED', playerId, roll, legalMovesCount: legalMoves.length };
    return {
      playerId,
      roll,
      tripleSixForfeit: false,
      noMoves: false,
      legalMoves,
      nextPlayerId: playerId,
      phase: this.phase,
    };
  }

  /**
   * Execute a pawn move by pawnId for currentPlayerIndex.
   */
  applyMove(pawnId) {
    if (this.phase !== 'MOVE') {
      throw new Error(`Cannot move in phase ${this.phase}`);
    }
    const playerId = this.currentPlayerIndex;
    const legalMoves = this.getLegalMoves(playerId, this.diceValue);
    const move = legalMoves.find((m) => m.pawnId === pawnId);
    if (!move) {
      throw new Error(`Illegal move for player ${playerId}, pawn ${pawnId}, dice ${this.diceValue}`);
    }

    const player = this.players[playerId];
    const pawn = player.pawns[pawnId];
    const fromProgress = pawn.progress;
    const toProgress = move.toProgress;

    // Build step-by-step coordinates for hop animation
    const stepCoords = [];
    if (fromProgress === -1) {
      stepCoords.push(getCoordForPawn(playerId, pawnId, 0));
    } else {
      for (let p = fromProgress + 1; p <= toProgress; p++) {
        stepCoords.push(getCoordForPawn(playerId, pawnId, p));
      }
    }

    pawn.progress = toProgress;

    // Resolve captures
    const captures = [];
    if (move.targetTrackIdx !== null && !isSafeTrackIndex(move.targetTrackIdx)) {
      for (const other of this.players) {
        if (!other.active || other.id === playerId) continue;
        for (const otherPawn of other.pawns) {
          if (otherPawn.progress >= 0 && otherPawn.progress <= 50) {
            if (getOuterTrackIndex(other.id, otherPawn.progress) === move.targetTrackIdx) {
              const fromCoord = getCoordForPawn(other.id, otherPawn.id, otherPawn.progress);
              otherPawn.progress = -1;
              const yardCoord = getCoordForPawn(other.id, otherPawn.id, -1);
              captures.push({
                playerId: other.id,
                pawnId: otherPawn.id,
                fromCoord,
                yardCoord,
              });
            }
          }
        }
      }
    }

    // Check if player finished all 4 pawns
    const allHome = player.pawns.every((p) => p.progress === MAX_PROGRESS);
    let playerFinished = false;
    let gameOver = false;

    if (allHome && !player.finished) {
      player.finished = true;
      player.rank = this.rankings.length + 1;
      this.rankings.push(player.id);
      playerFinished = true;
    }

    const remaining = this.getUnfinishedActivePlayers();
    if (remaining.length <= 1) {
      // Assign final rank to the last remaining player
      if (remaining.length === 1) {
        const lastPlayer = this.players[remaining[0]];
        lastPlayer.finished = true;
        lastPlayer.rank = this.rankings.length + 1;
        this.rankings.push(lastPlayer.id);
      }
      gameOver = true;
      this.phase = 'GAME_OVER';
      this.diceValue = null;
      this.consecutiveSixes = 0;
    } else {
      // Bonus turn if rolled 6, captured opponent, or reached home — AND player isn't finished yet
      const rolledSix = this.diceValue === 6;
      const bonusTurn = !player.finished && (rolledSix || captures.length > 0 || move.reachesHome);

      if (bonusTurn) {
        this.phase = 'ROLL';
        this.diceValue = null;
      } else {
        this.consecutiveSixes = 0;
        this._advanceTurn();
      }
    }

    const rolled = move.toProgress - (fromProgress === -1 ? 0 : fromProgress);
    const result = {
      playerId,
      pawnId,
      fromProgress,
      toProgress,
      exitsYard: move.exitsYard,
      reachesHome: move.reachesHome,
      landedSafe: move.targetTrackIdx !== null && isSafeTrackIndex(move.targetTrackIdx),
      stepCoords,
      captures,
      bonusTurn: !gameOver && !player.finished && (rolled === 6 || move.exitsYard || captures.length > 0 || move.reachesHome),
      playerFinished,
      playerRank: player.rank,
      gameOver,
      nextPlayerId: this.currentPlayerIndex,
      phase: this.phase,
    };

    // Recompute exact bonusTurn flag accurately
    if (gameOver) {
      result.bonusTurn = false;
    } else {
      result.bonusTurn = this.currentPlayerIndex === playerId;
    }

    this.lastEvent = { type: 'MOVED', ...result };
    return result;
  }

  _advanceTurn() {
    const unfinished = this.getUnfinishedActivePlayers();
    if (unfinished.length <= 1) {
      this.phase = 'GAME_OVER';
      this.diceValue = null;
      return;
    }

    const currentPos = this.activeOrder.indexOf(this.currentPlayerIndex);
    for (let offset = 1; offset <= this.activeOrder.length; offset++) {
      const candidateId = this.activeOrder[(currentPos + offset) % this.activeOrder.length];
      if (!this.players[candidateId].finished) {
        this.currentPlayerIndex = candidateId;
        break;
      }
    }
    this.phase = 'ROLL';
    this.diceValue = null;
    this.consecutiveSixes = 0;
    this.turnNumber += 1;
  }

  /**
   * Smart AI heuristic to pick the best pawnId among legal moves.
   */
  chooseAIMove(playerId = this.currentPlayerIndex, dice = this.diceValue) {
    const legalMoves = this.getLegalMoves(playerId, dice);
    if (legalMoves.length === 0) return null;
    if (legalMoves.length === 1) return legalMoves[0].pawnId;

    let bestMove = legalMoves[0];
    let bestScore = -Infinity;

    for (const move of legalMoves) {
      let score = 0;

      // 1. Capture opponent (prefer high-progress opponents)
      if (move.wouldCapture.length > 0) {
        const maxVictimProgress = Math.max(...move.wouldCapture.map((c) => c.progress));
        score += 120 + move.wouldCapture.length * 25 + maxVictimProgress * 1.4;
      }

      // 2. Reach exact Home goal
      if (move.reachesHome) {
        score += 110;
      }

      // 3. Exit Yard on a 6
      if (move.exitsYard) {
        score += 78;
      }

      // 4. Enter own safe Home Lane
      if (move.fromProgress <= 50 && move.toProgress >= 51 && move.toProgress < MAX_PROGRESS) {
        score += 68;
      }

      // 5. Land on a Safe Square
      if (move.targetTrackIdx !== null && isSafeTrackIndex(move.targetTrackIdx)) {
        score += 46;
      }

      // 6. Threat analysis: is current square unsafe & chased, or is destination unsafe & chased?
      const currentTrack = getOuterTrackIndex(playerId, move.fromProgress);
      if (currentTrack !== null && !isSafeTrackIndex(currentTrack)) {
        if (this._hasOpponentThreatBehind(playerId, currentTrack)) {
          score += 42; // Escape danger!
        }
      } else if (currentTrack !== null && isSafeTrackIndex(currentTrack)) {
        // Slight reluctance to abandon safe square unless capturing/entering home
        score -= 14;
      }

      if (move.targetTrackIdx !== null && !isSafeTrackIndex(move.targetTrackIdx)) {
        if (this._hasOpponentThreatBehind(playerId, move.targetTrackIdx)) {
          score -= 36; // Risk of getting captured!
        }
      }

      // 7. Prefer advancing further pawn slightly & small random tie-breaker
      score += Math.max(0, move.toProgress) * 0.45 + Math.random() * 2.5;

      if (score > bestScore) {
        bestScore = score;
        bestMove = move;
      }
    }

    return bestMove.pawnId;
  }

  _hasOpponentThreatBehind(myPlayerId, trackIdx) {
    for (const other of this.players) {
      if (!other.active || other.id === myPlayerId) continue;
      for (const pawn of other.pawns) {
        if (pawn.progress >= 0 && pawn.progress <= 50) {
          const otherIdx = getOuterTrackIndex(other.id, pawn.progress);
          const dist = (trackIdx - otherIdx + 52) % 52;
          if (dist >= 1 && dist <= 6 && pawn.progress + dist <= 50) {
            return true;
          }
        }
      }
    }
    return false;
  }

  /**
   * Returns a summary map of how many pawns sit on each board coordinate key
   * so the 3D renderer can offset stacked pawns cleanly.
   */
  getBoardOccupancy() {
    const groups = new Map();
    for (const player of this.players) {
      if (!player.active) continue;
      for (const pawn of player.pawns) {
        const coord = getCoordForPawn(player.id, pawn.id, pawn.progress);
        // Yard and HomeGoal already have unique fixed sub-positions per pawnId
        if (coord.zone === 'yard' || coord.zone === 'home') continue;
        const key = `${coord.row},${coord.col}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push({ playerId: player.id, pawnId: pawn.id, coord });
      }
    }
    return groups;
  }
}
