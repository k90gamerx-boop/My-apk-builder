import { describe, expect, it } from 'vitest';
import { BOARD_CONSTANTS, CoinState, MatchConfig, POCKETS } from '../../types/game.js';
import { predictAimGuide, simulateShot } from '../CarromPhysics.js';
import {
  applyShotResult,
  createInitialCoins,
  createNewGameState,
  findNearestValidStrikerX,
  getQueenStatusDisplay,
  getSeatBaseline,
  handleTurnTimeout,
  isStrikerPositionValid,
  resolveTimedMatchEnd,
} from '../../rules/CarromRules';
import { chooseAIShot } from '../../ai/CarromAI.js';

function makeEmptyBoardWithStriker(extras                       = [])              {
  const coins              = [
    {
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
    },
  ];
  extras.forEach((e, idx) => {
    coins.push({
      id: e.id ?? `c${idx}`,
      type: e.type ?? 'white',
      x: e.x ?? 0,
      z: e.z ?? 0,
      vx: e.vx ?? 0,
      vz: e.vz ?? 0,
      radius: e.radius ?? BOARD_CONSTANTS.COIN_RADIUS,
      mass: e.mass ?? BOARD_CONSTANTS.COIN_MASS,
      pocketed: e.pocketed ?? false,
      pocketIndex: e.pocketIndex ?? null,
      dropY: e.dropY ?? 0,
    });
  });
  return coins;
}

function makeBaseConfig(overrides                       = {})              {
  return {
    gameMode: 'classic',
    playerCountMode: '2p_local',
    aiDifficulty: 'medium',
    queenEnabled: true,
    p1CoinColor: 'white',
    targetScore: 160,
    matchDurationSec: 180,
    turnDurationSec: 30,
    powderMode: 'classic',
    players: [
      { seat: 1, name: 'Player 1', avatarId: 'av1', isAI: false, coinColor: 'white' },
      { seat: 2, name: 'Player 2', avatarId: 'av3', isAI: false, coinColor: 'black' },
    ],
    ...overrides,
  };
}

describe('Carrom Initial Rack & Multi-Seat Placement', () => {
  it('creates 19 non-overlapping coins plus 1 striker', () => {
    const coins = createInitialCoins(true);
    expect(coins).toHaveLength(20);
    expect(coins.filter((c) => c.type === 'white')).toHaveLength(9);
    expect(coins.filter((c) => c.type === 'black')).toHaveLength(9);
    expect(coins.filter((c) => c.type === 'queen')).toHaveLength(1);
    expect(coins.filter((c) => c.type === 'striker')).toHaveLength(1);

    for (let i = 0; i < coins.length; i++) {
      for (let j = i + 1; j < coins.length; j++) {
        const d = Math.hypot(coins[i].x - coins[j].x, coins[i].z - coins[j].z);
        expect(d).toBeGreaterThanOrEqual(coins[i].radius + coins[j].radius - 0.001);
      }
    }
  });

  it('prevents striker overlap on baseline and finds nearest free slot', () => {
    const coins = makeEmptyBoardWithStriker([
      { id: 'w1', type: 'white', x: 0, z: BOARD_CONSTANTS.BASELINE_Z },
    ]);
    expect(isStrikerPositionValid(coins, 0, BOARD_CONSTANTS.BASELINE_Z)).toBe(false);
    const validX = findNearestValidStrikerX(coins, 1, 0);
    expect(isStrikerPositionValid(coins, validX, BOARD_CONSTANTS.BASELINE_Z)).toBe(true);
    expect(Math.abs(validX)).toBeGreaterThan(3);
  });

  it('provides 4 distinct baselines around the board for 4-player matches', () => {
    const b1 = getSeatBaseline(1, '4p_team');
    const b2 = getSeatBaseline(2, '4p_team');
    const b3 = getSeatBaseline(3, '4p_team');
    const b4 = getSeatBaseline(4, '4p_team');
    expect(b1.axis).toBe('x');
    expect(b1.fixedCoord).toBeGreaterThan(0);
    expect(b2.axis).toBe('z');
    expect(b2.fixedCoord).toBeGreaterThan(0);
    expect(b3.axis).toBe('x');
    expect(b3.fixedCoord).toBeLessThan(0);
    expect(b4.axis).toBe('z');
    expect(b4.fixedCoord).toBeLessThan(0);
  });
});

describe('Carrom Physics & Combo Highlight Detection', () => {
  it('pockets a directly aligned coin into top-right corner pocket', () => {
    const pocket = POCKETS[1];
    const coinPos = { x: pocket.x - 10, z: pocket.z + 10 };
    const coins = makeEmptyBoardWithStriker([
      { id: 'w1', type: 'white', x: coinPos.x, z: coinPos.z },
    ]);

    const dirLen = Math.hypot(10, -10);
    const ux = 10 / dirLen;
    const uz = -10 / dirLen;
    const ghostX =
      coinPos.x - ux * (BOARD_CONSTANTS.COIN_RADIUS + BOARD_CONSTANTS.STRIKER_RADIUS);
    const ghostZ =
      coinPos.z - uz * (BOARD_CONSTANTS.COIN_RADIUS + BOARD_CONSTANTS.STRIKER_RADIUS);
    const sPos = { x: 0, z: BOARD_CONSTANTS.BASELINE_Z };
    const dx = ghostX - sPos.x;
    const dz = ghostZ - sPos.z;
    const d = Math.hypot(dx, dz);

    const tl = simulateShot(coins, sPos, { x: (dx / d) * 110, z: (dz / d) * 110 }, 1);
    expect(tl.pocketedThisShot.map((c) => c.id)).toContain('w1');
    expect(tl.highlights.heroPocketEvent?.coinId).toBe('w1');
    expect(tl.strikerPocketed).toBe(false);
    expect(tl.duration).toBeGreaterThan(0.2);
  });

  it('detects chain combo shot when striker hits coin A which pockets coin B', () => {
    const pocket = POCKETS[0];
    const coinB = { x: pocket.x + 8, z: pocket.z + 8 };
    const coinA = { x: coinB.x + 4.2, z: coinB.z + 4.2 };
    const coins = makeEmptyBoardWithStriker([
      { id: 'w1', type: 'white', x: coinA.x, z: coinA.z },
      { id: 'w2', type: 'white', x: coinB.x, z: coinB.z },
    ]);

    const sPos = { x: 0, z: BOARD_CONSTANTS.BASELINE_Z };
    const dx = coinA.x - sPos.x;
    const dz = coinA.z - sPos.z;
    const d = Math.hypot(dx, dz);

    const tl = simulateShot(coins, sPos, { x: (dx / d) * 125, z: (dz / d) * 125 }, 1);
    expect(tl.pocketedThisShot.length).toBeGreaterThanOrEqual(1);
    expect(tl.highlights.isCombo).toBe(true);
  });

  it('predicts aim collision point and target deflection', () => {
    const coins = makeEmptyBoardWithStriker([{ id: 'w1', type: 'white', x: 0, z: 0 }]);
    const pred = predictAimGuide(
      coins,
      { x: 0, z: BOARD_CONSTANTS.BASELINE_Z },
      { x: 0, z: -1 }
    );
    expect(pred.hitType).toBe('coin');
    expect(pred.hitCoinId).toBe('w1');
    expect(pred.targetDeflectDir?.z).toBeLessThan(-0.95);
  });
});

describe('Classic, Freestyle, 4-Player Team, and Timer Rules', () => {
  it('handles Queen Available -> Needs Cover -> Covered in Classic mode', () => {
    let state = createNewGameState(makeBaseConfig());
    expect(getQueenStatusDisplay(state)).toBe('Queen Available');

    state.coins = makeEmptyBoardWithStriker([
      { id: 'queen', type: 'queen', x: POCKETS[1].x - 7, z: POCKETS[1].z + 7 },
      { id: 'w1', type: 'white', x: -10, z: 0 },
      { id: 'w2', type: 'white', x: -18, z: -8 },
      { id: 'b1', type: 'black', x: 18, z: 12 },
    ]);

    const q = state.coins.find((c) => c.id === 'queen') ;
    const tl1 = simulateShot(
      state.coins,
      { x: 0, z: BOARD_CONSTANTS.BASELINE_Z },
      { x: q.x * 3.1, z: (q.z - BOARD_CONSTANTS.BASELINE_Z) * 3.1 },
      1
    );
    tl1.pocketedThisShot = [{ ...q, pocketed: true, pocketIndex: 1 }];
    tl1.strikerPocketed = false;
    tl1.frames[tl1.frames.length - 1].coins.find((c) => c.id === 'queen') .pocketed = true;

    const r1 = applyShotResult(state, tl1);
    expect(r1.summary.queenPending).toBe(true);
    expect(getQueenStatusDisplay(r1.nextState)).toBe('Queen Needs Cover');
    expect(r1.nextState.turn).toBe(1);

    state = r1.nextState;
    const tl2 = simulateShot(
      state.coins,
      { x: 0, z: BOARD_CONSTANTS.BASELINE_Z },
      { x: 0, z: -20 },
      1
    );
    const w1 = state.coins.find((c) => c.id === 'w1') ;
    tl2.pocketedThisShot = [{ ...w1, pocketed: true, pocketIndex: 0 }];
    tl2.strikerPocketed = false;
    tl2.frames[tl2.frames.length - 1].coins.find((c) => c.id === 'w1') .pocketed = true;

    const r2 = applyShotResult(state, tl2);
    expect(r2.summary.queenCovered).toBe(true);
    expect(getQueenStatusDisplay(r2.nextState)).toBe('Queen Covered');
    expect(r2.nextState.players[0].hasQueen).toBe(true);
  });

  it('scores White=20, Black=10, Queen=50 and Striker Foul=-10 in Freestyle mode', () => {
    let state = createNewGameState(makeBaseConfig({ gameMode: 'freestyle' }));
    state.coins = makeEmptyBoardWithStriker([
      { id: 'w1', type: 'white', x: -10, z: 0 },
      { id: 'b1', type: 'black', x: 10, z: 0 },
      { id: 'queen', type: 'queen', x: 0, z: -10 },
    ]);

    const tl = simulateShot(
      state.coins,
      { x: 0, z: BOARD_CONSTANTS.BASELINE_Z },
      { x: 0, z: -20 },
      1
    );
    const last = tl.frames[tl.frames.length - 1].coins;
    last.find((c) => c.id === 'w1') .pocketed = true;
    last.find((c) => c.id === 'b1') .pocketed = true;
    last.find((c) => c.id === 'queen') .pocketed = true;
    tl.pocketedThisShot = [
      { ...state.coins.find((c) => c.id === 'w1') , pocketed: true },
      { ...state.coins.find((c) => c.id === 'b1') , pocketed: true },
      { ...state.coins.find((c) => c.id === 'queen') , pocketed: true },
    ];
    tl.strikerPocketed = false;

    const r1 = applyShotResult(state, tl);
    expect(r1.nextState.players[0].points).toBe(80);
    expect(r1.summary.queenCovered).toBe(true);

    state = r1.nextState;
    const foulTl = simulateShot(
      state.coins,
      { x: 0, z: BOARD_CONSTANTS.BASELINE_Z },
      { x: 0, z: -20 },
      1
    );
    foulTl.pocketedThisShot = [];
    foulTl.strikerPocketed = true;
    const r2 = applyShotResult(state, foulTl);
    expect(r2.summary.foul).toBe(true);
    expect(r2.nextState.players[0].points).toBe(70);
    expect(r2.nextState.players[0].fouls).toBe(1);
  });

  it('rotates 4-player Team turns (1->2->3->4->1) on timeout & awards Queen to Team A', () => {
    let state = createNewGameState(
      makeBaseConfig({
        playerCountMode: '4p_team',
        players: [
          { seat: 1, name: 'P1', avatarId: 'av1', isAI: false, team: 'A', coinColor: 'white' },
          { seat: 2, name: 'P2', avatarId: 'av3', isAI: false, team: 'B', coinColor: 'black' },
          { seat: 3, name: 'P3', avatarId: 'av4', isAI: false, team: 'A', coinColor: 'white' },
          { seat: 4, name: 'P4', avatarId: 'av6', isAI: false, team: 'B', coinColor: 'black' },
        ],
      })
    );

    expect(state.turn).toBe(1);
    state = handleTurnTimeout(state);
    expect(state.turn).toBe(2);
    expect(state.statusMessage).toContain("TIME'S UP!");
    state = handleTurnTimeout(state);
    expect(state.turn).toBe(3);
    state = handleTurnTimeout(state);
    expect(state.turn).toBe(4);
    state = handleTurnTimeout(state);
    expect(state.turn).toBe(1);

    state.queenState = 'covered_3';
    expect(getQueenStatusDisplay(state)).toBe('Queen Awarded to Team A');
  });

  it('resolves Timed Mode winner cleanly when clock expires', () => {
    const state = createNewGameState(
      makeBaseConfig({
        gameMode: 'timed',
        matchDurationSec: 120,
      })
    );
    state.players[0].points = 90;
    state.players[1].points = 140;
    const ended = resolveTimedMatchEnd(state);
    expect(ended.winnerSeat).toBe(2);
    expect(ended.statusMessage).toContain('TIME OVER');
  });
});

describe('AI Opponent', () => {
  it('chooses a valid non-overlapping striker shot on its baseline', () => {
    const state = createNewGameState(
      makeBaseConfig({
        playerCountMode: '1p_ai',
        aiDifficulty: 'expert',
        players: [
          { seat: 1, name: 'Player 1', avatarId: 'av1', isAI: false, coinColor: 'white' },
          { seat: 2, name: 'Carrom AI', avatarId: 'av8', isAI: true, coinColor: 'black' },
        ],
      })
    );
    state.turn = 2;
    const plan = chooseAIShot(state, 2);
    expect(plan.strikerPos.z).toBe(-BOARD_CONSTANTS.BASELINE_Z);
    expect(
      isStrikerPositionValid(state.coins, plan.strikerPos.x, plan.strikerPos.z, 2, '1p_ai')
    ).toBe(true);
    expect(Math.hypot(plan.shotVelocity.x, plan.shotVelocity.z)).toBeGreaterThan(20);
  });
});
