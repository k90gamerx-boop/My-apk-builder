import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LudoEngine,
  OUTER_TRACK,
  HOME_LANES,
  SAFE_INDICES,
  MAX_PROGRESS,
  getOuterTrackIndex,
  getCoordForPawn,
} from '../js/ludo-engine.js';

test('board geometry: 52 unique outer track cells and symmetrical home turns', () => {
  assert.equal(OUTER_TRACK.length, 52);
  const seen = new Set(OUTER_TRACK.map((c) => `${c.row},${c.col}`));
  assert.equal(seen.size, 52);

  // Check each player reaches the square directly before their home lane at progress 50
  assert.deepEqual(OUTER_TRACK[getOuterTrackIndex(0, 50)], { row: 7, col: 0 });
  assert.deepEqual(OUTER_TRACK[getOuterTrackIndex(1, 50)], { row: 0, col: 7 });
  assert.deepEqual(OUTER_TRACK[getOuterTrackIndex(2, 50)], { row: 7, col: 14 });
  assert.deepEqual(OUTER_TRACK[getOuterTrackIndex(3, 50)], { row: 14, col: 7 });

  // Verify 51..55 map to HOME_LANES and 56 maps to home
  for (let p = 0; p < 4; p++) {
    assert.equal(HOME_LANES[p].length, 5);
    const laneCoord = getCoordForPawn(p, 0, 51);
    assert.equal(laneCoord.zone, 'homeLane');
    assert.deepEqual({ row: laneCoord.row, col: laneCoord.col }, HOME_LANES[p][0]);
    const homeCoord = getCoordForPawn(p, 0, 56);
    assert.equal(homeCoord.zone, 'home');
  }

  assert.equal(SAFE_INDICES.size, 8);
});

test('rolling 6 exits yard and grants bonus turn', () => {
  const engine = new LudoEngine([
    { id: 0, type: 'human', name: 'Red' },
    { id: 1, type: 'off', name: 'Green' },
    { id: 2, type: 'ai', name: 'Yellow' },
    { id: 3, type: 'off', name: 'Blue' },
  ]);

  // Roll 4 with all pawns in yard -> no moves, passes to Yellow (id 2)
  let res = engine.rollDice(4);
  assert.equal(res.noMoves, true);
  assert.equal(engine.currentPlayerIndex, 2);

  // Yellow rolls 6 -> 4 legal moves (all pawns exit yard)
  res = engine.rollDice(6);
  assert.equal(res.legalMoves.length, 4);
  const moveRes = engine.applyMove(0);
  assert.equal(moveRes.exitsYard, true);
  assert.equal(moveRes.toProgress, 0);
  assert.equal(moveRes.bonusTurn, true);
  assert.equal(engine.currentPlayerIndex, 2);
});

test('triple 6 forfeits turn immediately', () => {
  const engine = new LudoEngine();
  // First 6 -> move pawn 0 out
  engine.rollDice(6);
  engine.applyMove(0);
  assert.equal(engine.currentPlayerIndex, 0);
  assert.equal(engine.consecutiveSixes, 1);

  // Second 6 -> move pawn 0 forward 6
  engine.rollDice(6);
  engine.applyMove(0);
  assert.equal(engine.currentPlayerIndex, 0);
  assert.equal(engine.consecutiveSixes, 2);

  // Third 6 -> forfeit! Turn advances to player 1
  const res = engine.rollDice(6);
  assert.equal(res.tripleSixForfeit, true);
  assert.equal(engine.currentPlayerIndex, 1);
  assert.equal(engine.consecutiveSixes, 0);
  assert.equal(engine.players[0].pawns[0].progress, 6); // unchanged by 3rd 6
});

test('capture on unsafe square sends opponent to yard and grants bonus turn', () => {
  const engine = new LudoEngine([
    { id: 0, type: 'human', name: 'Red' },
    { id: 1, type: 'human', name: 'Green' },
    { id: 2, type: 'off', name: 'Yellow' },
    { id: 3, type: 'off', name: 'Blue' },
  ]);

  // Put Green pawn 0 at progress 2 -> outer track (13 + 2) % 52 = 15 (unsafe)
  engine.players[1].pawns[0].progress = 2;
  // Put Red pawn 0 at progress 11 -> outer track 11; roll 4 -> lands on 15!
  engine.players[0].pawns[0].progress = 11;

  engine.rollDice(4);
  const res = engine.applyMove(0);
  assert.equal(res.captures.length, 1);
  assert.equal(res.captures[0].playerId, 1);
  assert.equal(engine.players[1].pawns[0].progress, -1);
  assert.equal(res.bonusTurn, true);
  assert.equal(engine.currentPlayerIndex, 0);
});

test('safe star and start squares prevent capture', () => {
  const engine = new LudoEngine([
    { id: 0, type: 'human', name: 'Red' },
    { id: 1, type: 'human', name: 'Green' },
    { id: 2, type: 'off', name: 'Yellow' },
    { id: 3, type: 'off', name: 'Blue' },
  ]);

  // Track 21 is a Star Safe Square: Red progress 21, Green progress 8
  engine.players[1].pawns[0].progress = 8; // (13 + 8) = 21
  engine.players[0].pawns[0].progress = 17; // 17 + 4 = 21

  engine.rollDice(4);
  const res = engine.applyMove(0);
  assert.equal(res.captures.length, 0);
  assert.equal(res.landedSafe, true);
  assert.equal(engine.players[1].pawns[0].progress, 8);
  assert.equal(res.bonusTurn, false);
  assert.equal(engine.currentPlayerIndex, 1);
});

test('exact roll required to reach Home and game finishes properly', () => {
  const engine = new LudoEngine([
    { id: 0, type: 'human', name: 'Red' },
    { id: 1, type: 'off', name: 'Green' },
    { id: 2, type: 'human', name: 'Yellow' },
    { id: 3, type: 'off', name: 'Blue' },
  ]);

  engine.players[0].pawns[0].progress = 56;
  engine.players[0].pawns[1].progress = 56;
  engine.players[0].pawns[2].progress = 56;
  engine.players[0].pawns[3].progress = 54; // needs exact 2

  // Roll 3 -> overshoot, no legal moves
  const r1 = engine.rollDice(3);
  assert.equal(r1.noMoves, true);
  assert.equal(engine.currentPlayerIndex, 2);

  // Skip Yellow turn back to Red
  engine.rollDice(1); // Yellow has no moves -> back to Red
  assert.equal(engine.currentPlayerIndex, 0);

  // Roll exact 2 -> Red finishes and wins!
  const r2 = engine.rollDice(2);
  assert.equal(r2.legalMoves.length, 1);
  const moveRes = engine.applyMove(3);
  assert.equal(moveRes.reachesHome, true);
  assert.equal(moveRes.playerFinished, true);
  assert.equal(moveRes.gameOver, true);
  assert.equal(engine.phase, 'GAME_OVER');
  assert.deepEqual(engine.rankings, [0, 2]);
});

test('AI chooses capturing move over random safe advance', () => {
  const engine = new LudoEngine();
  engine.players[0].pawns[0].progress = 15; // track 15
  engine.players[0].pawns[1].progress = 2;  // track 2
  engine.players[1].pawns[0].progress = 0;  // track 13
  engine.players[1].pawns[1].progress = 5;  // track 18 (3 steps ahead of Red pawn 0!)

  engine.rollDice(3);
  const chosen = engine.chooseAIMove(0, 3);
  assert.equal(chosen, 0); // Captures Green pawn 1 on track 18
});

test('simulated full matches (2P, 3P, 4P AI vs AI) complete cleanly with valid rankings', () => {
  const setups = [
    [
      { id: 0, type: 'ai', name: 'Red' },
      { id: 1, type: 'off', name: 'Green' },
      { id: 2, type: 'ai', name: 'Yellow' },
      { id: 3, type: 'off', name: 'Blue' },
    ],
    [
      { id: 0, type: 'ai', name: 'Red' },
      { id: 1, type: 'ai', name: 'Green' },
      { id: 2, type: 'ai', name: 'Yellow' },
      { id: 3, type: 'off', name: 'Blue' },
    ],
    [
      { id: 0, type: 'ai', name: 'Red' },
      { id: 1, type: 'ai', name: 'Green' },
      { id: 2, type: 'ai', name: 'Yellow' },
      { id: 3, type: 'ai', name: 'Blue' },
    ],
  ];

  for (const cfg of setups) {
    const expectedCount = cfg.filter((c) => c.type !== 'off').length;
    for (let match = 0; match < 15; match++) {
      const engine = new LudoEngine(cfg);
      let steps = 0;
      while (engine.phase !== 'GAME_OVER' && steps < 5000) {
        const roll = engine.rollDice();
        if (engine.phase === 'MOVE') {
          const pawnId = engine.chooseAIMove();
          assert.notEqual(pawnId, null);
          const moveRes = engine.applyMove(pawnId);
          assert.ok(moveRes.stepCoords.length >= 1);
        } else {
          assert.ok(roll.noMoves || roll.tripleSixForfeit);
        }
        steps++;
      }
      assert.equal(engine.phase, 'GAME_OVER');
      assert.equal(engine.rankings.length, expectedCount);
      assert.equal(new Set(engine.rankings).size, expectedCount);
      // Every ranked player except last place must have all 4 pawns at MAX_PROGRESS (56)
      for (let r = 0; r < expectedCount - 1; r++) {
        const p = engine.players[engine.rankings[r]];
        assert.equal(p.finished, true);
        assert.ok(p.pawns.every((pawn) => pawn.progress === MAX_PROGRESS));
      }
    }
  }
});

