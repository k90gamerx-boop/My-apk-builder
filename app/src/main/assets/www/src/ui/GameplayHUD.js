import {
  BOARD_CONSTANTS,
  GameState,
  MatchStats,
  ViewMode,
} from '../types/game';
import {
  getPlayerCoinOwnership,
  getQueenStatusDisplay,
  getSliderCoordFromStriker,
} from '../rules/CarromRules';
import { createAvatarElement } from './Avatars.js';

                                    
                                             
                            
                            
                     
                       
                               
                             
                          
                            
                             
                           
                                                          
                                                           
                                          
                              
                                            
                                            
                                                                          
                             
 

const RING_CIRCUMFERENCE = 2 * Math.PI * 24; // ~150.796

export function formatMMSS(totalSec        )         {
  const s = Math.max(0, Math.ceil(totalSec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export class GameplayHUD {
          cb                   ;
          sliderDir         = 1;
          renderedAvatarKeys = new Map                ();
          confirmAction                      = null;
          isPowerDragging = false;

          hud2p = document.getElementById('hud-2p') ;
          hud4p = document.getElementById('hud-4p') ;
          strikerSlider = document.getElementById('striker-slider')                    ;
          vpowerSlider = document.getElementById('vpower-slider')                    ;
          vpowerFill = document.getElementById('vpower-fill') ;
          btnUndo = document.getElementById('btn-gp-undo')                     ;
          btnReplay = document.getElementById('btn-gp-replay')                     ;
          btnSound = document.getElementById('btn-gp-sound')                     ;

  constructor(callbacks                   ) {
    this.cb = callbacks;
    this.bindEvents();
  }

          bindEvents()       {
    document.getElementById('btn-cam-2d') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.syncCameraButtons('normal');
      this.cb.onViewModeChange('normal');
    });
    document.getElementById('btn-cam-3d') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.syncCameraButtons('3d');
      this.cb.onViewModeChange('3d');
    });
    document.getElementById('btn-cam-cinematic') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.syncCameraButtons('cinematic');
      this.cb.onViewModeChange('cinematic');
    });
    document.getElementById('btn-cam-rotate') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.cb.onRotateBoard();
      this.syncCameraButtons('3d');
    });
    document.getElementById('btn-cam-reset') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.cb.onResetCamera();
    });

    this.btnUndo.addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.cb.onUndo();
    });
    this.btnReplay.addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.cb.onReplay();
    });
    this.btnSound.addEventListener('click', () => {
      const muted = this.cb.onToggleSound();
      this.btnSound.textContent = muted ? '🔇' : '🔊';
    });
    document.getElementById('btn-gp-settings') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.cb.onOpenSettings();
    });

    // Horizontal Striker Positioning Slider
    this.strikerSlider.min = String(-BOARD_CONSTANTS.BASELINE_HALF_LEN);
    this.strikerSlider.max = String(BOARD_CONSTANTS.BASELINE_HALF_LEN);
    this.strikerSlider.addEventListener('input', () => {
      this.cb.onStrikerSlide(parseFloat(this.strikerSlider.value) * this.sliderDir);
    });
    document.getElementById('btn-striker-reset') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.cb.onCenterStriker();
    });

    // Right Vertical Power Slider (one-handed shoot support + visual mirror)
    this.vpowerSlider.addEventListener('pointerdown', () => {
      this.isPowerDragging = true;
    });
    this.vpowerSlider.addEventListener('input', () => {
      const val = parseFloat(this.vpowerSlider.value) / 100;
      this.vpowerFill.style.height = `${Math.round(val * 100)}%`;
      this.cb.onPowerPreview(val);
    });
    const commitPower = () => {
      if (!this.isPowerDragging) return;
      this.isPowerDragging = false;
      const val = parseFloat(this.vpowerSlider.value) / 100;
      this.vpowerSlider.value = '0';
      this.vpowerFill.style.height = '0%';
      this.cb.onPowerRelease(val);
    };
    this.vpowerSlider.addEventListener('pointerup', commitPower);
    this.vpowerSlider.addEventListener('pointercancel', commitPower);

    // Pause Button & Pause Overlay
    document.getElementById('btn-gp-pause') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.cb.onOpenPause();
    });
    document.getElementById('btn-pause-close') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.cb.onResumePause();
    });
    document.getElementById('btn-pause-resume') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.cb.onResumePause();
    });
    document.getElementById('btn-pause-restart') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.openConfirm(
        'Restart Match?',
        'Current board progress and scores will be reset.',
        () => this.cb.onRestartMatch()
      );
    });
    document.getElementById('btn-pause-home') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.openConfirm(
        'Exit to Home?',
        'Leaving now will end your current match.',
        () => this.cb.onExitToHome()
      );
    });
    document.getElementById('btn-pause-camera') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.cb.onPauseToSettingsTab('camera');
    });
    document.getElementById('btn-pause-sound') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.cb.onPauseToSettingsTab('sound');
    });
    document.getElementById('btn-pause-controls') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.cb.onPauseToRulesTab('controls');
    });
    document.getElementById('btn-pause-rules') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.cb.onPauseToRulesTab('classic');
    });

    // Confirmation Dialog
    document.getElementById('btn-confirm-cancel') .addEventListener('click', () => {
      document.getElementById('modal-confirm') .classList.add('hidden');
      this.confirmAction = null;
    });
    document.getElementById('btn-confirm-ok') .addEventListener('click', () => {
      document.getElementById('modal-confirm') .classList.add('hidden');
      const fn = this.confirmAction;
      this.confirmAction = null;
      fn?.();
    });

    // Result Screen Buttons
    document.getElementById('btn-res-home') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.cb.onResultAction('home');
    });
    document.getElementById('btn-res-mode') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.cb.onResultAction('mode');
    });
    document.getElementById('btn-res-rematch') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.cb.onResultAction('rematch');
    });
    document.getElementById('btn-res-again') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.cb.onResultAction('again');
    });
  }

          openConfirm(title        , desc        , onOk            )       {
    document.getElementById('confirm-title') .textContent = title;
    document.getElementById('confirm-desc') .textContent = desc;
    this.confirmAction = onOk;
    document.getElementById('modal-confirm') .classList.remove('hidden');
  }

         showPauseModal(visible         )       {
    document.getElementById('modal-pause') .classList.toggle('hidden', !visible);
    if (!visible) {
      document.getElementById('modal-confirm') .classList.add('hidden');
    }
  }

         syncCameraButtons(mode          )       {
    document.getElementById('btn-cam-2d') .classList.toggle('active', mode === 'normal');
    document.getElementById('btn-cam-3d') .classList.toggle('active', mode === '3d');
    document
      .getElementById('btn-cam-cinematic') 
      .classList.toggle('active', mode === 'cinematic');
  }

         syncSoundButton(muted         )       {
    this.btnSound.textContent = muted ? '🔇' : '🔊';
  }

         updateAimReadout(powerPct        , angleDeg        )       {
    document.getElementById('power-pct-label') .textContent = `POWER: ${powerPct}%`;
    document.getElementById('angle-deg-label') .textContent = `ANGLE: ${angleDeg}°`;
    if (!this.isPowerDragging) {
      this.vpowerFill.style.height = `${powerPct}%`;
      this.vpowerSlider.value = String(powerPct);
    }
  }

         showCinemaBanner(styleLabel        , title        )       {
    document.getElementById('cinema-style-tag') .textContent = styleLabel.toUpperCase();
    document.getElementById('cinema-title') .textContent = title;
    document.getElementById('cinema-banner') .classList.remove('hidden');
  }

         hideCinemaBanner()       {
    document.getElementById('cinema-banner') .classList.add('hidden');
  }

         updateTimers(
    state           ,
    turnRemainingSec        ,
    turnTotalSec        
  )       {
    const isPractice = state.config.gameMode === 'practice';
    const timeText = isPractice ? '∞' : formatMMSS(turnRemainingSec);
    const urgent = !isPractice && turnRemainingSec <= 5;
    const progressRatio = isPractice
      ? 1
      : Math.max(0, Math.min(1, turnRemainingSec / Math.max(1, turnTotalSec)));
    const dashOffset = RING_CIRCUMFERENCE * (1 - progressRatio);
    const ringColor = urgent ? '#f43f5e' : turnRemainingSec <= 10 ? '#f59e0b' : '#22c55e';

    const clockEl = document.getElementById('hud-turn-timer') ;
    clockEl.textContent = timeText;
    clockEl.classList.toggle('urgent', urgent);

    const clock4El = document.getElementById('hud4-turn-timer') ;
    clock4El.textContent = timeText;
    clock4El.classList.toggle('urgent', urgent);

    const ring1 = document.getElementById('hud2-p1-ring') ;
    const ring2 = document.getElementById('hud2-p2-ring') ;
    if (state.turn === 1) {
      ring1.setAttribute('stroke-dashoffset', String(dashOffset));
      ring1.style.stroke = ringColor;
      ring2.setAttribute('stroke-dashoffset', String(RING_CIRCUMFERENCE));
    } else {
      ring2.setAttribute('stroke-dashoffset', String(dashOffset));
      ring2.style.stroke = ringColor;
      ring1.setAttribute('stroke-dashoffset', String(RING_CIRCUMFERENCE));
    }

    const showMatchClock = state.config.gameMode === 'timed';
    const matchText = formatMMSS(state.remainingMatchSec);
    const m1 = document.getElementById('hud-match-timer') ;
    const m2 = document.getElementById('hud4-match-timer') ;
    m1.classList.toggle('hidden', !showMatchClock);
    m2.classList.toggle('hidden', !showMatchClock);
    m1.textContent = `⏱ ${matchText}`;
    m2.textContent = `⏱ ${matchText}`;
  }

          setAvatarSlot(slotId        , avatarId        , size        )       {
    const key = `${slotId}:${avatarId}:${size}`;
    if (this.renderedAvatarKeys.get(slotId) === key) return;
    this.renderedAvatarKeys.set(slotId, key);
    const el = document.getElementById(slotId);
    if (el) el.replaceChildren(createAvatarElement(avatarId, size));
  }

         updateState(
    state           ,
    canInteract         ,
    canUndo         ,
    hasReplay         ,
    sliderDir        
  )       {
    this.sliderDir = sliderDir;
    const is4P =
      state.config.playerCountMode === '4p_ffa' ||
      state.config.playerCountMode === '4p_team';

    this.hud2p.classList.toggle('hidden', is4P);
    this.hud4p.classList.toggle('hidden', !is4P);

    const remWhite = state.coins.filter((c) => c.type === 'white' && !c.pocketed).length;
    const remBlack = state.coins.filter((c) => c.type === 'black' && !c.pocketed).length;
    const queenLabel = getQueenStatusDisplay(state);
    const activePlayer =
      state.players.find((p) => p.seat === state.turn) ?? state.players[0];

    if (!is4P) {
      const p1 = state.players[0];
      const p2 = state.players[1];

      const p1Active = state.turn === 1 && !state.winnerSeat && !state.isDraw;
      const p2Active = state.turn === 2 && !state.winnerSeat && !state.isDraw;
      document.getElementById('hud2-p1') .classList.toggle('active', p1Active);
      document
        .getElementById('hud2-p2') 
        .classList.toggle('active', Boolean(p2 && p2Active));

      this.setAvatarSlot('hud2-p1-avatar', p1.avatarId, 38);
      document.getElementById('hud2-p1-name') .textContent = p1.name;
      document.getElementById('hud2-p1-score') .textContent = String(p1.points);

      const p1Own = getPlayerCoinOwnership(state, 1);
      const p1Dot = document.getElementById('hud2-p1-dot') ;
      p1Dot.className = `coin-dot ${p1Own === 'black' ? 'black' : 'white'}`;
      p1Dot.classList.toggle('hidden', p1Own === 'any');

      if (state.config.gameMode === 'classic' && p1Own !== 'any') {
        const pocketed = p1Own === 'white' ? 9 - remWhite : 9 - remBlack;
        const left = p1Own === 'white' ? remWhite : remBlack;
        document.getElementById('hud2-p1-coins') .textContent = `${pocketed}/9`;
        document.getElementById('hud2-p1-rem') .textContent = `${left} left`;
      } else {
        document.getElementById('hud2-p1-coins') .textContent = `⚪${p1.whitePocketed} ⚫${p1.blackPocketed}`;
        document.getElementById('hud2-p1-rem') .textContent = `${remWhite + remBlack} left`;
      }

      const p1Foul = document.getElementById('hud2-p1-fouls') ;
      p1Foul.textContent = `${p1.fouls}F`;
      p1Foul.classList.toggle('hidden', p1.fouls === 0);

      const p1Tag = document.getElementById('hud2-p1-state') ;
      p1Tag.textContent = p1Active ? 'YOUR TURN' : 'WAITING';
      p1Tag.classList.toggle('active', p1Active);

      const hud2P2Card = document.getElementById('hud2-p2') ;
      hud2P2Card.classList.toggle('hidden', !p2);
      if (p2) {
        this.setAvatarSlot('hud2-p2-avatar', p2.avatarId, 38);
        document.getElementById('hud2-p2-name') .textContent = p2.name;
        document.getElementById('hud2-p2-score') .textContent = String(p2.points);

        const p2Own = getPlayerCoinOwnership(state, 2);
        const p2Dot = document.getElementById('hud2-p2-dot') ;
        p2Dot.className = `coin-dot ${p2Own === 'white' ? 'white' : 'black'}`;
        p2Dot.classList.toggle('hidden', p2Own === 'any');

        if (state.config.gameMode === 'classic' && p2Own !== 'any') {
          const pocketed = p2Own === 'white' ? 9 - remWhite : 9 - remBlack;
          const left = p2Own === 'white' ? remWhite : remBlack;
          document.getElementById('hud2-p2-coins') .textContent = `${pocketed}/9`;
          document.getElementById('hud2-p2-rem') .textContent = `${left} left`;
        } else {
          document.getElementById('hud2-p2-coins') .textContent = `⚪${p2.whitePocketed} ⚫${p2.blackPocketed}`;
          document.getElementById('hud2-p2-rem') .textContent = `${remWhite + remBlack} left`;
        }

        const p2Foul = document.getElementById('hud2-p2-fouls') ;
        p2Foul.textContent = `${p2.fouls}F`;
        p2Foul.classList.toggle('hidden', p2.fouls === 0);

        const p2Tag = document.getElementById('hud2-p2-state') ;
        p2Tag.textContent = p2Active ? 'TURN' : 'WAITING';
        p2Tag.classList.toggle('active', p2Active);
      }

      document.getElementById('hud-turn-banner') .textContent = `${activePlayer.name.toUpperCase()} TURN`;
      const qBadge = document.getElementById('hud-queen-badge') ;
      qBadge.textContent = queenLabel;
      qBadge.classList.toggle('hidden', !state.config.queenEnabled);
    } else {
      const isTeam = state.config.playerCountMode === '4p_team';
      document.getElementById('hud4-team-a-label') .textContent = isTeam
        ? `Team A (White • ${9 - remWhite}/9)`
        : '4P Free-for-All';
      document.getElementById('hud4-team-b-label') .textContent = isTeam
        ? `Team B (Black • ${9 - remBlack}/9)`
        : `${remWhite + remBlack} Coins Left`;
      document.getElementById('hud4-team-a-score') .textContent = isTeam
        ? String(state.teamAScore)
        : String(Math.max(...state.players.map((p) => p.points)));
      document.getElementById('hud4-team-b-score') .textContent = isTeam
        ? String(state.teamBScore)
        : `Turn #${state.turnNumber}`;

      const turnPrefix = isTeam
        ? `${activePlayer.name} (Team ${activePlayer.team})`
        : `${activePlayer.name}'s Turn`;
      document.getElementById('hud4-turn-label') .textContent = turnPrefix;
      const q4 = document.getElementById('hud4-queen-badge') ;
      q4.textContent = queenLabel;
      q4.classList.toggle('hidden', !state.config.queenEnabled);

      const row = document.getElementById('hud4-seats-row') ;
      row.replaceChildren();
      for (const p of state.players) {
        const chip = document.createElement('div');
        chip.className = `seat-chip${p.seat === state.turn ? ' active' : ''}`;
        chip.appendChild(createAvatarElement(p.avatarId, 26));
        const info = document.createElement('div');
        info.className = 'seat-chip-info';
        const nm = document.createElement('span');
        nm.className = 'seat-chip-name';
        nm.textContent = isTeam ? `${p.name} (${p.team})` : p.name;
        const sc = document.createElement('span');
        sc.className = 'seat-chip-score';
        sc.textContent = `${p.points} pts`;
        info.append(nm, sc);
        chip.appendChild(info);
        row.appendChild(chip);
      }
    }

    document.getElementById('status-toast') .textContent = state.statusMessage;

    const striker = state.coins.find((c) => c.type === 'striker');
    if (striker) {
      const coord = getSliderCoordFromStriker(
        striker,
        state.turn,
        state.config.playerCountMode
      );
      this.strikerSlider.value = (coord * this.sliderDir).toFixed(1);
    }

    this.strikerSlider.disabled = !canInteract;
    this.vpowerSlider.disabled = !canInteract;
    this.btnUndo.disabled = !canInteract || !canUndo;
    this.btnReplay.disabled = !hasReplay;
  }

         showResultScreen(
    state           ,
    stats            ,
    rewardCoins        ,
    rewardXp        
  )       {
    const modal = document.getElementById('modal-result') ;
    const banner = document.getElementById('result-banner') ;
    const avBox = document.getElementById('result-winner-avatar') ;
    avBox.replaceChildren();

    let winnerAvId = state.players[0]?.avatarId ?? 'av1';
    let winnerLabel = 'Winner';

    if (state.isDraw) {
      banner.textContent = 'MATCH DRAW!';
      winnerLabel = 'Tie Game';
    } else if (state.winnerTeam) {
      banner.textContent = `TEAM ${state.winnerTeam} WINS!`;
      const teamPlayer = state.players.find((p) => p.team === state.winnerTeam);
      winnerAvId = teamPlayer?.avatarId ?? 'av1';
      winnerLabel = `Team ${state.winnerTeam}`;
    } else if (state.winnerSeat) {
      const w = state.players.find((p) => p.seat === state.winnerSeat) ?? state.players[0];
      winnerAvId = w.avatarId;
      winnerLabel = w.name;
      banner.textContent = w.seat === 1 && !w.isAI ? 'YOU WIN!' : `${w.name.toUpperCase()} WINS!`;
    }

    avBox.appendChild(createAvatarElement(winnerAvId, 72));
    const nm = document.createElement('strong');
    nm.style.fontSize = '13px';
    nm.textContent = winnerLabel;
    avBox.appendChild(nm);

    const sb = document.getElementById('result-scoreboard') ;
    sb.replaceChildren();
    if (state.config.playerCountMode === '4p_team') {
      for (const [teamName, score] of [
        ['Team A (White)', state.teamAScore],
        ['Team B (Black)', state.teamBScore],
      ]         ) {
        const line = document.createElement('div');
        line.className = 'res-line';
        line.innerHTML = `<span></span><strong></strong>`;
        line.children[0].textContent = teamName;
        line.children[1].textContent = String(score);
        sb.appendChild(line);
      }
    } else {
      for (const p of state.players) {
        const line = document.createElement('div');
        line.className = 'res-line';
        const s1 = document.createElement('span');
        s1.textContent = p.name;
        const s2 = document.createElement('strong');
        s2.textContent = `${p.points} pts`;
        line.append(s1, s2);
        sb.appendChild(line);
      }
    }

    const whiteTotal = 9 - state.coins.filter((c) => c.type === 'white' && !c.pocketed).length;
    const blackTotal = 9 - state.coins.filter((c) => c.type === 'black' && !c.pocketed).length;
    const rows = document.getElementById('result-stats-rows') ;
    rows.replaceChildren();
    const statItems                          = [
      ['White Coins', String(Math.max(whiteTotal, stats.whitePocketedTotal))],
      ['Black Coins', String(Math.max(blackTotal, stats.blackPocketedTotal))],
      ['Queen Status', getQueenStatusDisplay(state)],
      ['Total Fouls', String(stats.totalFouls)],
      ['Match Time', formatMMSS(stats.elapsedMatchSec)],
      ['Best Shot', stats.bestShotLabel],
    ];
    for (const [k, v] of statItems) {
      const line = document.createElement('div');
      line.className = 'res-line';
      const s1 = document.createElement('span');
      s1.textContent = k;
      const s2 = document.createElement('strong');
      s2.textContent = v;
      line.append(s1, s2);
      rows.appendChild(line);
    }

    document.getElementById('result-rewards-pill') .textContent =
      `+${rewardCoins} Coins • +${rewardXp} XP Earned`;

    modal.classList.remove('hidden');
  }

         hideResultScreen()       {
    document.getElementById('modal-result') .classList.add('hidden');
  }
}
