import { LudoEngine, PLAYER_COLORS, MAX_PROGRESS } from './ludo-engine.js';
import { SoundFX } from './audio.js';
import { LudoScene3D } from './scene3d.js';

const PRESETS = {
  '4p-ai': [
    { type: 'human', name: 'You' },
    { type: 'ai', name: 'Emerald Bot' },
    { type: 'ai', name: 'Gold Bot' },
    { type: 'ai', name: 'Azure Bot' },
  ],
  '1v1-ai': [
    { type: 'human', name: 'You' },
    { type: 'off', name: 'Emerald Bot' },
    { type: 'ai', name: 'Gold Bot' },
    { type: 'off', name: 'Azure Bot' },
  ],
  '2p-pass': [
    { type: 'human', name: 'Player 1' },
    { type: 'off', name: 'Green' },
    { type: 'human', name: 'Player 2' },
    { type: 'off', name: 'Blue' },
  ],
  '4p-pass': [
    { type: 'human', name: 'Player 1' },
    { type: 'human', name: 'Player 2' },
    { type: 'human', name: 'Player 3' },
    { type: 'human', name: 'Player 4' },
  ],
};

const CAM_MODES = [
  { id: 'iso', label: 'Iso' },
  { id: 'top', label: 'Top' },
  { id: 'low', label: 'Low' },
];

class LudoApp {
  constructor() {
    this.sound = new SoundFX();
    this.autoMoveSingle = true;
    this.camIndex = 0;
    this.isAnimating = false;
    this.matchEpoch = 0;
    this.toastTimer = null;
    this.hasStartedMatch = true;

    this.currentConfigs = PRESETS['4p-ai'].map((p, id) => ({ id, ...p }));
    this.engine = new LudoEngine(this.currentConfigs);

    this._cacheDOM();
    this._bindUI();

    try {
      this.scene = new LudoScene3D(this.dom.canvasContainer, {
        onPawnClick: (playerId, pawnId) => this._handlePawnSelected(playerId, pawnId),
        onDiceClick: () => this._handleRollAction(),
      });
      this.scene.syncFromEngine(this.engine, true);
    } catch (err) {
      this._showFatal(`WebGL or Three.js could not start: ${err.message}`);
      return;
    }

    this._renderSetupFromConfigs();
    this._updateHUD();
    this._showToast('4P vs Bots ready — Tap Roll Dice!');
  }

  _cacheDOM() {
    this.dom = {
      canvasContainer: document.getElementById('canvas-container'),
      turnDot: document.getElementById('turn-dot'),
      turnPlayer: document.getElementById('turn-player'),
      turnHint: document.getElementById('turn-hint'),
      streakBadge: document.getElementById('streak-badge'),
      btnCamera: document.getElementById('btn-camera'),
      camLabel: document.getElementById('cam-label'),
      btnAutomove: document.getElementById('btn-automove'),
      btnSound: document.getElementById('btn-sound'),
      soundIcon: document.getElementById('sound-icon'),
      btnRules: document.getElementById('btn-rules'),
      btnNewGame: document.getElementById('btn-new-game'),
      btnRoll: document.getElementById('btn-roll'),
      dieFaceBadge: document.getElementById('die-face-badge'),
      rollBtnText: document.getElementById('roll-btn-text'),
      dockSubtext: document.getElementById('dock-subtext'),
      toast: document.getElementById('toast-banner'),
      modalSetup: document.getElementById('modal-setup'),
      btnCloseSetup: document.getElementById('btn-close-setup'),
      btnStartMatch: document.getElementById('btn-start-match'),
      setupError: document.getElementById('setup-error'),
      modalRules: document.getElementById('modal-rules'),
      btnCloseRules: document.getElementById('btn-close-rules'),
      btnRulesOk: document.getElementById('btn-rules-ok'),
      modalVictory: document.getElementById('modal-victory'),
      victoryTitle: document.getElementById('victory-title'),
      victorySubtitle: document.getElementById('victory-subtitle'),
      podiumList: document.getElementById('podium-list'),
      btnRematch: document.getElementById('btn-rematch'),
      btnVictorySetup: document.getElementById('btn-victory-setup'),
      modalFatal: document.getElementById('modal-fatal'),
      fatalMsg: document.getElementById('fatal-msg'),
    };
  }

  _bindUI() {
    this.dom.btnAutomove.classList.toggle('toggle-on', this.autoMoveSingle);

    this.dom.btnRoll.addEventListener('click', () => {
      this.sound.unlock();
      if (this.engine.phase === 'MOVE' && this.engine.getCurrentPlayer().type === 'human') {
        const moves = this.engine.getLegalMoves();
        if (moves.length === 1) {
          this._handlePawnSelected(this.engine.currentPlayerIndex, moves[0].pawnId);
        }
        return;
      }
      this._handleRollAction();
    });

    this.dom.btnCamera.addEventListener('click', () => {
      this.sound.playClick();
      this.camIndex = (this.camIndex + 1) % CAM_MODES.length;
      const mode = CAM_MODES[this.camIndex];
      this.dom.camLabel.textContent = mode.label;
      this.scene?.setCameraPreset(mode.id, true);
    });

    this.dom.btnAutomove.addEventListener('click', () => {
      this.sound.playClick();
      this.autoMoveSingle = !this.autoMoveSingle;
      this.dom.btnAutomove.classList.toggle('toggle-on', this.autoMoveSingle);
      this._showToast(this.autoMoveSingle ? '⚡ Auto-move single choice: ON' : 'Auto-move single choice: OFF');
    });

    this.dom.btnSound.addEventListener('click', () => {
      const nextMuted = !this.sound.muted;
      this.sound.setMuted(nextMuted);
      this.dom.soundIcon.textContent = nextMuted ? '🔇' : '🔊';
      if (!nextMuted) this.sound.playClick();
    });

    this.dom.btnRules.addEventListener('click', () => {
      this.sound.playClick();
      this.dom.modalRules.classList.remove('hidden');
    });
    const closeRules = () => this.dom.modalRules.classList.add('hidden');
    this.dom.btnCloseRules.addEventListener('click', closeRules);
    this.dom.btnRulesOk.addEventListener('click', closeRules);

    this.dom.btnNewGame.addEventListener('click', () => {
      this.sound.playClick();
      if (this.hasStartedMatch) {
        this.dom.btnCloseSetup.classList.remove('hidden');
      }
      this.dom.modalVictory.classList.add('hidden');
      this.dom.modalSetup.classList.remove('hidden');
    });

    this.dom.btnCloseSetup.addEventListener('click', () => {
      this.dom.modalSetup.classList.add('hidden');
    });

    // Preset chips
    document.querySelectorAll('.preset-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        this.sound.playClick();
        document.querySelectorAll('.preset-chip').forEach((c) => c.classList.remove('active'));
        chip.classList.add('active');
        const preset = PRESETS[chip.dataset.preset];
        this.currentConfigs = preset.map((p, id) => ({ id, ...p }));
        this._renderSetupFromConfigs();
      });
    });

    // Segmented controls in setup
    document.querySelectorAll('.seg-control').forEach((seg) => {
      const slot = Number(seg.dataset.slot);
      seg.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.sound.playClick();
          seg.querySelectorAll('button').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          this.currentConfigs[slot].type = btn.dataset.type;
          document.querySelectorAll('.preset-chip').forEach((c) => c.classList.remove('active'));
          this.dom.setupError.classList.add('hidden');
        });
      });
    });

    this.dom.btnStartMatch.addEventListener('click', () => {
      this.sound.unlock();
      this.sound.playClick();
      this._readSetupNames();
      const activeCount = this.currentConfigs.filter((c) => c.type !== 'off').length;
      if (activeCount < 2) {
        this.dom.setupError.classList.remove('hidden');
        return;
      }
      this.dom.setupError.classList.add('hidden');
      this.dom.modalSetup.classList.add('hidden');
      this.startNewMatch();
    });

    this.dom.btnRematch.addEventListener('click', () => {
      this.sound.playClick();
      this.dom.modalVictory.classList.add('hidden');
      this.startNewMatch();
    });

    this.dom.btnVictorySetup.addEventListener('click', () => {
      this.sound.playClick();
      this.dom.modalVictory.classList.add('hidden');
      this.dom.btnCloseSetup.classList.add('hidden');
      this.dom.modalSetup.classList.remove('hidden');
    });

    // Keyboard shortcut: Space to roll or move single legal pawn
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Space') return;
      if (
        !this.dom.modalSetup.classList.contains('hidden') ||
        !this.dom.modalRules.classList.contains('hidden') ||
        !this.dom.modalVictory.classList.contains('hidden')
      ) {
        return;
      }
      if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
      e.preventDefault();
      this.sound.unlock();
      if (this.engine.phase === 'ROLL') {
        this._handleRollAction();
      } else if (this.engine.phase === 'MOVE' && this.engine.getCurrentPlayer().type === 'human') {
        const moves = this.engine.getLegalMoves();
        if (moves.length === 1) {
          this._handlePawnSelected(this.engine.currentPlayerIndex, moves[0].pawnId);
        }
      }
    });
  }

  _renderSetupFromConfigs() {
    this.currentConfigs.forEach((cfg, idx) => {
      const nameInput = document.getElementById(`setup-name-${idx}`);
      if (nameInput) nameInput.value = cfg.name;
      const seg = document.querySelector(`.seg-control[data-slot="${idx}"]`);
      if (seg) {
        seg.querySelectorAll('button').forEach((btn) => {
          btn.classList.toggle('active', btn.dataset.type === cfg.type);
        });
      }
    });
  }

  _readSetupNames() {
    this.currentConfigs.forEach((cfg, idx) => {
      const input = document.getElementById(`setup-name-${idx}`);
      const trimmed = (input?.value || '').trim();
      cfg.name = trimmed || PLAYER_COLORS[idx].name;
    });
  }

  startNewMatch() {
    this.matchEpoch += 1;
    const myEpoch = this.matchEpoch;
    this.hasStartedMatch = true;
    this.isAnimating = false;

    this.engine.reset(this.currentConfigs);
    this.scene.syncFromEngine(this.engine, true);
    this.dom.dieFaceBadge.textContent = '🎲';
    this._updateHUD();

    const firstPlayer = this.engine.getCurrentPlayer();
    this._showToast(`Match Started — ${firstPlayer.name} goes first!`);

    if (firstPlayer.type === 'ai') {
      this._scheduleAITurn(myEpoch, 600);
    }
  }

  async _handleRollAction() {
    if (this.isAnimating || this.engine.phase !== 'ROLL') return;
    if (this.engine.getCurrentPlayer().type !== 'human') return;
    await this._performDiceRoll(this.matchEpoch);
  }

  async _performDiceRoll(myEpoch) {
    if (myEpoch !== this.matchEpoch || this.isAnimating || this.engine.phase !== 'ROLL') return;

    this.isAnimating = true;
    const player = this.engine.getCurrentPlayer();
    this.dom.btnRoll.disabled = true;
    this.dom.btnRoll.classList.remove('ready-pulse');
    this.dom.rollBtnText.textContent = 'ROLLING...';
    this.dom.turnHint.textContent = 'Rolling die...';

    const rollResult = this.engine.rollDice();
    this.sound.playDiceShake();
    await this.scene.animateDiceRoll(rollResult.playerId, rollResult.roll);
    if (myEpoch !== this.matchEpoch) return;

    this.sound.playDiceLand(rollResult.roll === 6);
    this.dom.dieFaceBadge.textContent = String(rollResult.roll);

    if (rollResult.tripleSixForfeit) {
      this.sound.playTripleSix();
      this._showToast(`⚠️ ${player.name} rolled Triple 6 — Turn forfeited!`);
      this._updateHUD();
      await this._delay(780);
      if (myEpoch !== this.matchEpoch) return;

      this.isAnimating = false;
      this._handoffNextTurn(myEpoch);
      return;
    }

    if (rollResult.noMoves) {
      this._showToast(`${player.name} rolled ${rollResult.roll} — No valid moves`);
      this._updateHUD();
      await this._delay(620);
      if (myEpoch !== this.matchEpoch) return;

      this.isAnimating = false;
      this._handoffNextTurn(myEpoch);
      return;
    }

    // Legal moves available
    if (player.type === 'human') {
      const moves = rollResult.legalMoves;
      const allSameYardExit = moves.every((m) => m.exitsYard);
      if (this.autoMoveSingle && (moves.length === 1 || allSameYardExit)) {
        this._updateHUD();
        await this._delay(240);
        if (myEpoch !== this.matchEpoch) return;
        await this._executeMove(moves[0].pawnId, myEpoch);
        return;
      }

      this.isAnimating = false;
      this.scene.setSelectableMoves(moves, this.engine);
      this._updateHUD();
    } else {
      // AI decision
      this._updateHUD();
      await this._delay(360);
      if (myEpoch !== this.matchEpoch) return;
      const chosenPawnId = this.engine.chooseAIMove();
      await this._executeMove(chosenPawnId, myEpoch);
    }
  }

  async _handlePawnSelected(playerId, pawnId) {
    if (this.isAnimating || this.engine.phase !== 'MOVE') return;
    const current = this.engine.getCurrentPlayer();
    if (current.type !== 'human' || current.id !== playerId) return;

    const legal = this.engine.getLegalMoves().some((m) => m.pawnId === pawnId);
    if (!legal) return;

    await this._executeMove(pawnId, this.matchEpoch);
  }

  async _executeMove(pawnId, myEpoch) {
    if (myEpoch !== this.matchEpoch) return;
    this.isAnimating = true;
    this.scene.clearSelectableMoves();
    this.dom.btnRoll.disabled = true;
    this.dom.btnRoll.classList.remove('ready-pulse');

    const moveRes = this.engine.applyMove(pawnId);
    const mover = this.engine.players[moveRes.playerId];
    await this.scene.animatePawnMove(moveRes, this.engine, this.sound);
    if (myEpoch !== this.matchEpoch) return;

    // Feedback toast
    if (moveRes.playerFinished && !moveRes.gameOver) {
      this._showToast(`🏆 ${mover.name} finished #${moveRes.playerRank}!`);
    } else if (moveRes.captures.length > 0) {
      const victims = moveRes.captures
        .map((c) => this.engine.players[c.playerId].name)
        .filter((v, i, arr) => arr.indexOf(v) === i)
        .join(' & ');
      this._showToast(`🔥 ${mover.name} captured ${victims}! Bonus roll!`);
    } else if (moveRes.reachesHome) {
      this._showToast(`🏠 ${mover.name} reached Home! Bonus roll!`);
    } else if (moveRes.bonusTurn) {
      this._showToast(`🎲 ${mover.name} gets a Bonus Roll!`);
    } else if (moveRes.landedSafe && !moveRes.exitsYard) {
      this._showToast(`★ Safe Star square!`);
    }

    this.isAnimating = false;

    if (moveRes.gameOver) {
      this.sound.playWin();
      this.scene.spawnVictoryConfetti();
      this._updateHUD();
      await this._delay(650);
      if (myEpoch !== this.matchEpoch) return;
      this._showVictoryModal();
      return;
    }

    this._handoffNextTurn(myEpoch);
  }

  _handoffNextTurn(myEpoch) {
    if (myEpoch !== this.matchEpoch) return;
    const nextPlayer = this.engine.getCurrentPlayer();
    const isHumanRoll = this.engine.phase === 'ROLL' && nextPlayer.type === 'human';
    this.scene.setActivePlayer(nextPlayer.id, isHumanRoll);
    this._updateHUD();

    if (nextPlayer.type === 'ai' && this.engine.phase === 'ROLL') {
      this._scheduleAITurn(myEpoch, 420);
    }
  }

  _scheduleAITurn(myEpoch, delayMs) {
    setTimeout(() => {
      if (myEpoch !== this.matchEpoch || this.isAnimating) return;
      if (this.engine.phase === 'ROLL' && this.engine.getCurrentPlayer().type === 'ai') {
        this._performDiceRoll(myEpoch);
      }
    }, delayMs);
  }

  _updateHUD() {
    const player = this.engine.getCurrentPlayer();
    const color = PLAYER_COLORS[player.id];
    document.documentElement.style.setProperty('--active-color', color.hex);

    this.dom.turnDot.style.background = color.hex;
    this.dom.turnDot.style.boxShadow = `0 0 12px ${color.hex}`;
    this.dom.turnPlayer.textContent = `${player.name}'s Turn`;

    if (this.engine.consecutiveSixes > 0) {
      this.dom.streakBadge.textContent = `6 × ${this.engine.consecutiveSixes}`;
      this.dom.streakBadge.classList.remove('hidden');
    } else {
      this.dom.streakBadge.classList.add('hidden');
    }

    if (this.engine.phase === 'GAME_OVER') {
      const winner = this.engine.players[this.engine.rankings[0]];
      this.dom.turnPlayer.textContent = `${winner.name} Wins!`;
      this.dom.turnHint.textContent = 'Match complete';
      this.dom.btnRoll.disabled = true;
      this.dom.btnRoll.classList.remove('ready-pulse');
      this.dom.rollBtnText.textContent = 'MATCH OVER';
    } else if (player.type === 'ai') {
      this.dom.turnHint.textContent = 'Bot is playing...';
      this.dom.btnRoll.disabled = true;
      this.dom.btnRoll.classList.remove('ready-pulse');
      this.dom.rollBtnText.textContent = 'BOT TURN';
    } else if (this.engine.phase === 'ROLL') {
      this.dom.turnHint.textContent = 'Tap Roll or the 3D die';
      this.dom.btnRoll.disabled = this.isAnimating;
      this.dom.btnRoll.classList.toggle('ready-pulse', !this.isAnimating);
      this.dom.rollBtnText.textContent = 'ROLL DICE';
    } else if (this.engine.phase === 'MOVE') {
      const moves = this.engine.getLegalMoves();
      this.dom.turnHint.textContent = `Rolled ${this.engine.diceValue} • Pick a glowing pawn`;
      if (moves.length === 1) {
        this.dom.btnRoll.disabled = false;
        this.dom.btnRoll.classList.add('ready-pulse');
        this.dom.rollBtnText.textContent = 'MOVE PAWN';
      } else {
        this.dom.btnRoll.disabled = true;
        this.dom.btnRoll.classList.remove('ready-pulse');
        this.dom.rollBtnText.textContent = `CHOOSE PAWN (${moves.length})`;
      }
    }

    const humanCount = this.engine.players.filter((pl) => pl.active && pl.type === 'human').length;

    // Update 4 player corner cards
    this.engine.players.forEach((p, idx) => {
      const card = document.querySelector(`.player-card[data-player="${idx}"]`);
      const nameEl = document.getElementById(`pc-name-${idx}`);
      const tagEl = document.getElementById(`pc-tag-${idx}`);
      const pipsEl = document.getElementById(`pc-pips-${idx}`);
      if (!card) return;

      card.style.setProperty('--card-accent', PLAYER_COLORS[idx].hex);
      nameEl.textContent = p.name;

      card.classList.toggle('inactive-player', !p.active);
      card.classList.toggle('is-turn', p.active && this.engine.phase !== 'GAME_OVER' && p.id === player.id);
      card.classList.toggle('is-finished', p.finished);

      if (!p.active) {
        tagEl.textContent = 'OFF';
        tagEl.classList.remove('rank-tag');
      } else if (p.finished) {
        tagEl.textContent = `#${p.rank}`;
        tagEl.classList.add('rank-tag');
      } else {
        tagEl.textContent = p.type === 'human' ? (humanCount > 1 ? 'HUM' : 'YOU') : 'BOT';
        tagEl.classList.remove('rank-tag');
      }

      pipsEl.innerHTML = '';
      p.pawns.forEach((pawn) => {
        const dot = document.createElement('span');
        dot.className = 'home-pip';
        if (pawn.progress === MAX_PROGRESS) {
          dot.classList.add('is-home');
        } else if (pawn.progress >= 0) {
          dot.classList.add('on-board');
        }
        pipsEl.appendChild(dot);
      });
    });
  }

  _showVictoryModal() {
    const rankings = this.engine.rankings;
    const winner = this.engine.players[rankings[0]];
    this.dom.victoryTitle.textContent = `${winner.name} Wins!`;
    this.dom.victorySubtitle.textContent = `Completed in ${this.engine.turnNumber} turns`;

    const medals = ['🥇', '🥈', '🥉', '4️⃣'];
    this.dom.podiumList.innerHTML = '';
    rankings.forEach((pId, idx) => {
      const p = this.engine.players[pId];
      const row = document.createElement('div');
      row.className = 'podium-row';
      row.innerHTML = `
        <div class="podium-left">
          <span>${medals[idx] || `#${idx + 1}`}</span>
          <span class="pc-dot" style="background:${PLAYER_COLORS[pId].hex}"></span>
          <span>${this._escapeHtml(p.name)}</span>
        </div>
        <span class="pc-tag">${p.type === 'human' ? 'Human' : 'Bot'}</span>
      `;
      this.dom.podiumList.appendChild(row);
    });

    this.dom.modalVictory.classList.remove('hidden');
  }

  _showToast(message) {
    this.dom.toast.textContent = message;
    this.dom.toast.classList.remove('hidden');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.dom.toast.classList.add('hidden');
    }, 2400);
  }

  _showFatal(msg) {
    this.dom.fatalMsg.textContent = msg;
    this.dom.modalFatal.classList.remove('hidden');
  }

  _escapeHtml(str) {
    return str.replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    })[ch]);
  }

  _delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new LudoApp();
});
