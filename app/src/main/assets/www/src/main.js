(() => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL("./style.css", import.meta.url).href; document.head.appendChild(l); })();
import {
  ARENA_THEMES,
  BOARD_THEMES,
  COIN_SKINS,
  GameSettings,
  GameState,
  MatchConfig,
  MatchStats,
  PhysicsEvent,
  PlayerProfile,
  STRIKER_STYLES,
  ScreenId,
  ShotTimeline,
  Vec2,
  ViewMode,
} from './types/game';
import {
  awardXPAndCoins,
  claimDailyBonus,
  loadProfile,
  loadSettings,
  recordLocalScore,
  saveProfile,
  saveSettings,
  unlockAchievement,
} from './state/Persistence';
import { cloneCoins, simulateShot } from './physics/CarromPhysics.js';
import {
  applyShotResult,
  createNewGameState,
  findNearestValidStrikerCoord,
  getSeatBaseline,
  getStrikerCoordsForSlider,
  handleTurnTimeout,
  isStrikerPositionValid,
  resolveTimedMatchEnd,
} from './rules/CarromRules';
import { chooseAIShot } from './ai/CarromAI.js';
import { SoundEngine } from './audio/SoundEngine.js';
import { CarromScene } from './scene/CarromScene.js';
import { MenuScreens } from './ui/MenuScreens.js';
import { GameplayHUD } from './ui/GameplayHUD.js';

const ALL_SCREENS             = [
  'splash',
  'home',
  'modes',
  'setup',
  'gameplay',
  'customize',
  'rules',
  'leaderboard',
  'settings',
];

function createEmptyStats()             {
  return {
    totalShots: 0,
    totalHits: 0,
    totalFouls: 0,
    totalCombos: 0,
    bestShotLabel: '—',
    bestShotPocketCount: 0,
    elapsedMatchSec: 0,
    whitePocketedTotal: 0,
    blackPocketedTotal: 0,
    perSeatShots: { 1: 0, 2: 0, 3: 0, 4: 0 },
    perSeatHits: { 1: 0, 2: 0, 3: 0, 4: 0 },
    perSeatStreak: { 1: 0, 2: 0, 3: 0, 4: 0 },
    perSeatBestStreak: { 1: 0, 2: 0, 3: 0, 4: 0 },
  };
}

function createDefaultMatchConfig(
  profile               ,
  settings              
)              {
  return {
    gameMode: 'classic',
    playerCountMode: '1p_ai',
    aiDifficulty: 'medium',
    queenEnabled: true,
    p1CoinColor: 'white',
    targetScore: 160,
    matchDurationSec: 180,
    turnDurationSec: settings.turnDurationSec,
    powderMode: 'classic',
    players: [
      {
        seat: 1,
        name: profile.name,
        avatarId: profile.avatarId,
        isAI: false,
        coinColor: 'white',
      },
      {
        seat: 2,
        name: 'Carrom AI',
        avatarId: 'av8',
        isAI: true,
        coinColor: 'black',
      },
    ],
  };
}

class CarromGameApp {
          sound = new SoundEngine();
          scene             ;
          menu             ;
          hud             ;

          profile               ;
          settings              ;
          currentScreen           = 'splash';

          state           ;
          stats             = createEmptyStats();
          undoStack                                                 = [];
          lastTimeline                      = null;

          isAnimatingShot = false;
          isPaused = false;
          turnRemainingSec = 30;
          aiTimer                = null;

  constructor() {
    this.profile = loadProfile();
    this.settings = loadSettings();
    this.state = createNewGameState(
      createDefaultMatchConfig(this.profile, this.settings)
    );

    const stage = document.getElementById('canvas-stage') ;
    this.scene = new CarromScene(stage, {
      onFireShot: (vel) => this.handleHumanShot(vel),
      onSoundEvent: (ev) => this.handleSoundEvent(ev),
      onShotPlaybackEnd: (tl, wasReplay) => this.handlePlaybackEnd(tl, wasReplay),
      onAimChange: (power, angle) => this.hud.updateAimReadout(power, angle),
    });

    this.menu = new MenuScreens(this.profile, this.settings, {
      onNavigate: (screen) => this.navigate(screen),
      onStartMatch: (cfg) => this.startNewMatch(cfg),
      onStartPractice: () => this.startPracticeMatch(),
      onSettingsChanged: (s) => this.applySettings(s),
      onUnlockOrEquip: (cat, id) => this.handleUnlockOrEquip(cat, id),
      onClaimDailyBonus: () => this.handleClaimDaily(),
      onUpdateProfile: (name, avatarId) => this.handleUpdateProfile(name, avatarId),
      onPlayClickSfx: () => {
        this.sound.unlock();
        this.sound.playUiClick();
      },
    });

    this.hud = new GameplayHUD({
      onViewModeChange: (mode) => this.handleViewModeChange(mode),
      onRotateBoard: () => {
        this.scene.rotateBoard90();
        this.syncHUD();
      },
      onResetCamera: () => {
        this.scene.resetCamera();
        this.syncHUD();
      },
      onUndo: () => this.handleUndo(),
      onReplay: () => this.replayLastShot(),
      onToggleSound: () => {
        this.sound.muted = !this.sound.muted;
        if (this.sound.muted) this.sound.stopAmbientLoop();
        else this.sound.unlock();
        return this.sound.muted;
      },
      onOpenSettings: () => {
        this.isPaused = true;
        this.scene.setPaused(true);
        this.menu.openSettingsTab('general', 'gameplay');
      },
      onOpenPause: () => {
        this.isPaused = true;
        this.scene.setPaused(true);
        this.hud.showPauseModal(true);
      },
      onResumePause: () => {
        this.isPaused = false;
        this.scene.setPaused(false);
        this.hud.showPauseModal(false);
      },
      onRestartMatch: () => {
        this.hud.showPauseModal(false);
        this.startNewMatch(this.state.config);
      },
      onExitToHome: () => {
        this.hud.showPauseModal(false);
        this.cleanupRunningMatch();
        this.navigate('home');
      },
      onPauseToSettingsTab: (tab) => {
        this.hud.showPauseModal(false);
        this.menu.openSettingsTab(tab, 'gameplay');
      },
      onPauseToRulesTab: (tab) => {
        this.hud.showPauseModal(false);
        this.menu.openRulesTab(tab, 'gameplay');
      },
      onStrikerSlide: (coord) => this.moveHumanStriker(coord),
      onCenterStriker: () => {
        const coord = findNearestValidStrikerCoord(
          this.state.coins,
          this.state.turn,
          this.state.config.playerCountMode,
          0
        );
        this.moveHumanStriker(coord);
      },
      onPowerPreview: (p) => this.scene.previewAimPower(p),
      onPowerRelease: (p) => {
        if (!this.isHumanTurn()) return;
        this.sound.unlock();
        this.scene.fireWithCurrentAim(p);
      },
      onResultAction: (action) => {
        this.hud.hideResultScreen();
        if (action === 'home') {
          this.cleanupRunningMatch();
          this.navigate('home');
        } else if (action === 'mode') {
          this.cleanupRunningMatch();
          this.navigate('modes');
        } else {
          this.startNewMatch(this.state.config);
        }
      },
      onPlayClickSfx: () => {
        this.sound.unlock();
        this.sound.playUiClick();
      },
    });

    this.applySettings(this.settings);
    this.applyEquippedCosmetics();
    this.scene.syncCoins(this.state.coins);
    this.startTicker();
    this.runSplashSequence();
  }

          runSplashSequence()       {
    this.navigate('splash');
    this.scene.setShowcaseMode(true);

    // Trigger a smooth silent demo break shot behind the Splash overlay
    const demoTimeline = simulateShot(
      this.state.coins,
      { x: 0, z: 25.4 },
      { x: 4, z: -112 },
      1,
      'classic'
    );
    window.setTimeout(() => {
      if (this.currentScreen === 'splash') {
        this.scene.playTimeline(demoTimeline, false);
      }
    }, 240);

    let pct = 0;
    const finishSplash = () => {
      window.clearInterval(stepTimer);
      if (this.currentScreen === 'splash') {
        this.scene.cancelPlayback();
        this.scene.syncCoins(this.state.coins);
        this.navigate('home');
      }
    };

    document.getElementById('screen-splash')?.addEventListener('click', () => {
      if (pct >= 20) finishSplash();
    });

    const stepTimer = window.setInterval(() => {
      pct += 10;
      this.menu.updateSplashProgress(pct);
      if (pct >= 100) {
        finishSplash();
      }
    }, 85);
  }

          navigate(screen          )       {
    this.currentScreen = screen;
    for (const id of ALL_SCREENS) {
      const el = document.getElementById(`screen-${id}`);
      el?.classList.toggle('hidden', id !== screen);
    }

    const inGameplay = screen === 'gameplay';
    this.scene.setShowcaseMode(!inGameplay);

    if (inGameplay && this.isPaused) {
      this.hud.showPauseModal(true);
    } else if (!inGameplay) {
      this.hud.showPauseModal(false);
    }

    if (screen === 'home') {
      this.menu.refreshProfileUI(this.profile);
    }
  }

          applySettings(s              )       {
    this.settings = { ...s };
    saveSettings(this.settings);

    this.sound.syncSettings({
      masterVolume: s.masterVolume,
      sfxVolume: s.sfxVolume,
      musicVolume: s.musicVolume,
      sfxEnabled: s.sfxEnabled,
      musicEnabled: s.musicEnabled,
      vibrationEnabled: s.vibrationEnabled,
    });
    this.scene.setAutoComboCinema(s.cinematicCamera);
    this.scene.setAimGuideFull(s.aimGuide);
    this.scene.setGraphicsSettings(
      s.graphicsQuality,
      s.shadowQuality,
      s.cameraSensitivity,
      s.cameraRotSpeed
    );
    this.hud.syncSoundButton(this.sound.muted || !s.sfxEnabled);
  }

          applyEquippedCosmetics()       {
    this.scene.setStrikerStyle(this.profile.equippedStriker);
    this.scene.setBoardTheme(this.profile.equippedBoard);
    this.scene.setCoinSkin(this.profile.equippedCoinSkin);
    this.scene.setArenaTheme(this.profile.equippedArena);
  }

          handleUnlockOrEquip(
    category                                         ,
    id        
  )       {
    let price = 0;
    let unlocked = false;

    if (category === 'striker') {
      const st = STRIKER_STYLES.find((x) => x.id === id);
      if (!st) return;
      price = st.price;
      unlocked = this.profile.unlockedStrikers.includes(st.id);
      if (!unlocked) {
        if (this.profile.coins < price) {
          this.menu.showToast('Not enough coins!');
          return;
        }
        this.profile.coins -= price;
        this.profile.unlockedStrikers.push(st.id);
      }
      this.profile.equippedStriker = st.id;
    } else if (category === 'board') {
      const b = BOARD_THEMES.find((x) => x.id === id);
      if (!b) return;
      price = b.price;
      unlocked = this.profile.unlockedBoards.includes(b.id);
      if (!unlocked) {
        if (this.profile.coins < price) {
          this.menu.showToast('Not enough coins!');
          return;
        }
        this.profile.coins -= price;
        this.profile.unlockedBoards.push(b.id);
      }
      this.profile.equippedBoard = b.id;
    } else if (category === 'coins') {
      const c = COIN_SKINS.find((x) => x.id === id);
      if (!c) return;
      price = c.price;
      unlocked = this.profile.unlockedCoinSkins.includes(c.id);
      if (!unlocked) {
        if (this.profile.coins < price) {
          this.menu.showToast('Not enough coins!');
          return;
        }
        this.profile.coins -= price;
        this.profile.unlockedCoinSkins.push(c.id);
      }
      this.profile.equippedCoinSkin = c.id;
    } else {
      const a = ARENA_THEMES.find((x) => x.id === id);
      if (!a) return;
      price = a.price;
      unlocked = this.profile.unlockedArenas.includes(a.id);
      if (!unlocked) {
        if (this.profile.coins < price) {
          this.menu.showToast('Not enough coins!');
          return;
        }
        this.profile.coins -= price;
        this.profile.unlockedArenas.push(a.id);
      }
      this.profile.equippedArena = a.id;
    }

    if (!unlocked) {
      const ach = unlockAchievement(this.profile, 'collector');
      this.profile = ach.profile;
      this.menu.showToast('Unlocked & Equipped!');
    } else {
      this.menu.showToast('Equipped!');
    }

    saveProfile(this.profile);
    this.applyEquippedCosmetics();
    this.menu.refreshProfileUI(this.profile);
  }

          handleClaimDaily()       {
    const res = claimDailyBonus(this.profile);
    this.profile = res.profile;
    this.menu.refreshProfileUI(this.profile);
    if (res.claimed) {
      this.sound.playComboFanfare();
      this.menu.showToast('Daily Bonus Claimed: +500 Coins, +15 Gems!');
    }
  }

          handleUpdateProfile(name        , avatarId        )       {
    this.profile = { ...this.profile, name, avatarId };
    saveProfile(this.profile);
    this.menu.refreshProfileUI(this.profile);
    this.menu.showToast('Profile Updated!');
  }

          startPracticeMatch()       {
    this.startNewMatch({
      gameMode: 'practice',
      playerCountMode: '1p_ai',
      aiDifficulty: 'medium',
      queenEnabled: true,
      p1CoinColor: 'white',
      targetScore: 999,
      matchDurationSec: 0,
      turnDurationSec: 30,
      powderMode: 'classic',
      players: [
        {
          seat: 1,
          name: this.profile.name,
          avatarId: this.profile.avatarId,
          isAI: false,
        },
      ],
    });
  }

          cleanupRunningMatch()       {
    if (this.aiTimer !== null) {
      window.clearTimeout(this.aiTimer);
      this.aiTimer = null;
    }
    this.isAnimatingShot = false;
    this.isPaused = false;
    this.scene.setPaused(false);
    this.scene.cancelPlayback();
    this.hud.hideCinemaBanner();
    this.hud.hideResultScreen();
  }

          startNewMatch(config             )       {
    this.cleanupRunningMatch();
    this.undoStack = [];
    this.lastTimeline = null;
    this.stats = createEmptyStats();
    this.state = createNewGameState(config);
    this.turnRemainingSec = config.turnDurationSec;

    this.navigate('gameplay');
    this.scene.setViewMode(this.scene.cameraCtrl.viewMode);
    this.hud.syncCameraButtons(this.scene.cameraCtrl.viewMode);
    this.applyEquippedCosmetics();
    this.syncBoardAndHUD();
  }

          hasWinner(state           )          {
    return Boolean(state.winnerSeat || state.winnerTeam || state.isDraw);
  }

          isHumanTurn()          {
    if (
      this.currentScreen !== 'gameplay' ||
      this.isPaused ||
      this.isAnimatingShot ||
      this.hasWinner(this.state)
    ) {
      return false;
    }
    const active = this.state.players.find((p) => p.seat === this.state.turn);
    return active ? !active.isAI : false;
  }

          getSliderDir()         {
    if (this.scene.cameraCtrl.viewMode === 'normal') return 1;
    const base = getSeatBaseline(
      this.state.turn,
      this.state.config.playerCountMode
    );
    const az = this.scene.cameraCtrl.azimuth;
    if (base.axis === 'x') {
      return Math.cos(az) < 0 ? -1 : 1;
    }
    return -Math.sin(az) < 0 ? -1 : 1;
  }

          handleViewModeChange(mode          )       {
    this.scene.setViewMode(mode);
    this.hud.syncCameraButtons(mode);
    this.syncHUD();
  }

          moveHumanStriker(sliderCoord        )       {
    if (!this.isHumanTurn()) return;
    const striker = this.state.coins.find((c) => c.type === 'striker');
    if (!striker) return;
    const clamped = Math.max(-20.4, Math.min(20.4, sliderCoord));
    const pos = getStrikerCoordsForSlider(
      this.state.turn,
      this.state.config.playerCountMode,
      clamped
    );
    striker.x = pos.x;
    striker.z = pos.z;
    const valid = isStrikerPositionValid(
      this.state.coins,
      striker.x,
      striker.z,
      this.state.turn,
      this.state.config.playerCountMode
    );
    this.scene.strikerValid = valid;
    this.scene.syncCoins(this.state.coins);
    this.syncHUD();
  }

          canUseUndo()          {
    if (this.state.config.playerCountMode === '1p_ai' && this.state.config.gameMode !== 'practice') {
      return false;
    }
    return this.undoStack.length > 0;
  }

          handleUndo()       {
    if (!this.isHumanTurn() || !this.canUseUndo()) return;
    const prev = this.undoStack.pop();
    if (!prev) return;
    this.state = prev.state;
    this.stats = prev.stats;
    this.turnRemainingSec = this.state.config.turnDurationSec;
    this.state.statusMessage = 'Undo Applied — Take Your Shot';
    this.syncBoardAndHUD();
  }

          handleHumanShot(velocity      )       {
    if (!this.isHumanTurn()) return;
    this.sound.unlock();
    const striker = this.state.coins.find((c) => c.type === 'striker');
    if (!striker) return;
    if (
      !isStrikerPositionValid(
        this.state.coins,
        striker.x,
        striker.z,
        this.state.turn,
        this.state.config.playerCountMode
      )
    ) {
      this.menu.showToast('Move striker to a clear spot on the baseline');
      return;
    }

    // Save undo snapshot for local/practice modes
    if (
      this.state.config.gameMode === 'practice' ||
      this.state.config.playerCountMode !== '1p_ai'
    ) {
      this.undoStack.push({
        state: {
          ...this.state,
          coins: cloneCoins(this.state.coins),
          players: this.state.players.map((p) => ({ ...p })),
        },
        stats: {
          ...this.stats,
          perSeatShots: { ...this.stats.perSeatShots },
          perSeatHits: { ...this.stats.perSeatHits },
          perSeatStreak: { ...this.stats.perSeatStreak },
          perSeatBestStreak: { ...this.stats.perSeatBestStreak },
        },
      });
      if (this.undoStack.length > 10) this.undoStack.shift();
    }

    this.executeShot({ x: striker.x, z: striker.z }, velocity);
  }

          executeShot(strikerPos      , velocity      )       {
    this.isAnimatingShot = true;
    this.scene.interactable = false;

    const timeline = simulateShot(
      this.state.coins,
      strikerPos,
      velocity,
      this.state.turn,
      this.state.config.powderMode
    );
    this.lastTimeline = timeline;

    const h = timeline.highlights;
    if (
      this.settings.cinematicCamera &&
      (this.scene.cameraCtrl.viewMode === 'cinematic' ||
        h.totalPocketed >= 1 ||
        h.isCombo ||
        h.isQueenShot ||
        h.isMultiPocket ||
        h.isBankShot ||
        h.isBigBreak)
    ) {
      this.hud.showCinemaBanner(h.cinematicStyle, h.labelEn);
    } else if (h.totalPocketed > 0) {
      this.hud.showCinemaBanner('Shot Highlight', h.labelEn);
    }

    this.syncHUD();
    this.scene.playTimeline(timeline, false);
  }

          replayLastShot()       {
    if (!this.lastTimeline || this.isAnimatingShot || this.isPaused) return;
    this.sound.unlock();
    this.isAnimatingShot = true;
    this.scene.interactable = false;
    const h = this.lastTimeline.highlights;
    this.hud.showCinemaBanner(`REPLAY • ${h.cinematicStyle}`, h.labelEn);
    this.scene.playTimeline(this.lastTimeline, true);
  }

          handleSoundEvent(ev              )       {
    if (ev.type === 'coin') {
      const isStriker = ev.coinType === 'striker' || ev.otherCoinType === 'striker';
      this.sound.playCoinHit(ev.impulse, isStriker);
    } else if (ev.type === 'wall') {
      this.sound.playWallHit(ev.impulse);
    } else if (ev.type === 'pocket' && ev.coinType !== 'striker') {
      this.sound.playPocketDrop(ev.coinType === 'queen');
    }
  }

          updateMatchStats(timeline              )       {
    const seat = timeline.shooter;
    const hitPocket = timeline.pocketedThisShot.length > 0 && !timeline.strikerPocketed;

    this.stats.totalShots += 1;
    this.stats.perSeatShots[seat] += 1;
    if (timeline.strikerPocketed) this.stats.totalFouls += 1;

    if (hitPocket) {
      this.stats.totalHits += 1;
      this.stats.perSeatHits[seat] += 1;
      this.stats.perSeatStreak[seat] += 1;
      this.stats.perSeatBestStreak[seat] = Math.max(
        this.stats.perSeatBestStreak[seat],
        this.stats.perSeatStreak[seat]
      );
    } else {
      this.stats.perSeatStreak[seat] = 0;
    }

    this.stats.whitePocketedTotal += timeline.pocketedThisShot.filter(
      (c) => c.type === 'white'
    ).length;
    this.stats.blackPocketedTotal += timeline.pocketedThisShot.filter(
      (c) => c.type === 'black'
    ).length;

    if (timeline.highlights.isCombo) {
      this.stats.totalCombos += 1;
      this.sound.playComboFanfare();
      if (seat === 1) {
        const ach = unlockAchievement(this.profile, 'combo_strike');
        this.profile = ach.profile;
        if (ach.unlocked) this.menu.showToast(`Achievement: ${ach.unlocked.title}!`);
      }
    }

    if (timeline.pocketedThisShot.length > this.stats.bestShotPocketCount) {
      this.stats.bestShotPocketCount = timeline.pocketedThisShot.length;
      this.stats.bestShotLabel = timeline.highlights.labelEn;
    } else if (
      this.stats.bestShotLabel === '—' &&
      timeline.highlights.isBigBreak
    ) {
      this.stats.bestShotLabel = timeline.highlights.labelEn;
    }
  }

          handlePlaybackEnd(timeline              , wasReplay         )       {
    if (this.currentScreen === 'splash') {
      this.scene.syncCoins(this.state.coins);
      return;
    }

    this.isAnimatingShot = false;
    this.hud.hideCinemaBanner();

    if (wasReplay) {
      this.syncBoardAndHUD();
      return;
    }

    this.updateMatchStats(timeline);
    const { nextState, summary } = applyShotResult(this.state, timeline);
    this.state = nextState;
    this.turnRemainingSec = this.state.config.turnDurationSec;

    if (summary.queenCovered && timeline.shooter === 1) {
      const ach = unlockAchievement(this.profile, 'queen_master');
      this.profile = ach.profile;
      if (ach.unlocked) this.menu.showToast(`Achievement: ${ach.unlocked.title}!`);
    }

    if (this.hasWinner(this.state)) {
      this.finishMatch();
      return;
    }

    this.syncBoardAndHUD();
    this.maybeScheduleAI();
  }

          finishMatch()       {
    this.sound.playWinFanfare();
    this.syncBoardAndHUD();

    const p1 = this.state.players[0];
    const p1Won =
      this.state.winnerSeat === 1 ||
      (this.state.winnerTeam === 'A' && p1.team === 'A');

    const rewardCoins = p1Won ? 250 : 90;
    const rewardXp = p1Won ? 180 : 75;

    this.profile = {
      ...this.profile,
      matchesPlayed: this.profile.matchesPlayed + 1,
      wins: this.profile.wins + (p1Won ? 1 : 0),
      bestScore: Math.max(this.profile.bestScore, p1?.points ?? 0),
    };
    this.profile = awardXPAndCoins(this.profile, rewardXp, rewardCoins, p1Won ? 5 : 1);

    if (p1Won) {
      this.profile = unlockAchievement(this.profile, 'first_win').profile;
      if (this.profile.wins >= 5) {
        this.profile = unlockAchievement(this.profile, 'veteran').profile;
      }
    }

    recordLocalScore(
      this.profile.name,
      this.profile.avatarId,
      this.profile.level,
      p1?.points ?? 0
    );
    this.menu.refreshProfileUI(this.profile);
    this.hud.showResultScreen(this.state, this.stats, rewardCoins, rewardXp);
  }

          maybeScheduleAI()       {
    const active = this.state.players.find((p) => p.seat === this.state.turn);
    if (!active || !active.isAI || this.hasWinner(this.state) || this.isPaused) return;

    if (this.aiTimer !== null) {
      window.clearTimeout(this.aiTimer);
    }
    this.aiTimer = window.setTimeout(() => {
      this.aiTimer = null;
      if (
        this.currentScreen !== 'gameplay' ||
        this.isPaused ||
        this.isAnimatingShot ||
        this.hasWinner(this.state)
      ) {
        return;
      }
      const cur = this.state.players.find((p) => p.seat === this.state.turn);
      if (!cur || !cur.isAI) return;

      const plan = chooseAIShot(this.state, this.state.turn);
      const striker = this.state.coins.find((c) => c.type === 'striker');
      if (striker) {
        striker.x = plan.strikerPos.x;
        striker.z = plan.strikerPos.z;
        this.scene.syncCoins(this.state.coins);
      }
      this.executeShot(plan.strikerPos, plan.shotVelocity);
    }, 850);
  }

          syncHUD()       {
    this.hud.updateState(
      this.state,
      this.isHumanTurn(),
      this.canUseUndo(),
      this.lastTimeline !== null,
      this.getSliderDir()
    );
    this.hud.updateTimers(
      this.state,
      this.turnRemainingSec,
      this.state.config.turnDurationSec
    );
  }

          syncBoardAndHUD()       {
    const striker = this.state.coins.find((c) => c.type === 'striker');
    const valid = striker
      ? isStrikerPositionValid(
          this.state.coins,
          striker.x,
          striker.z,
          this.state.turn,
          this.state.config.playerCountMode
        )
      : true;
    this.scene.interactable = this.isHumanTurn();
    this.scene.syncCoins(this.state.coins);
    this.scene.setTurn(
      this.state.turn,
      this.state.config.playerCountMode,
      valid
    );
    this.syncHUD();
  }

          startTicker()       {
    window.setInterval(() => {
      if (
        this.currentScreen !== 'gameplay' ||
        this.isPaused ||
        this.isAnimatingShot ||
        this.hasWinner(this.state)
      ) {
        return;
      }

      this.stats.elapsedMatchSec += 0.1;

      if (this.state.config.gameMode === 'timed') {
        this.state.remainingMatchSec = Math.max(
          0,
          this.state.remainingMatchSec - 0.1
        );
        if (this.state.remainingMatchSec <= 0) {
          this.state = resolveTimedMatchEnd(this.state);
          this.finishMatch();
          return;
        }
      }

      if (this.state.config.gameMode !== 'practice') {
        this.turnRemainingSec = Math.max(0, this.turnRemainingSec - 0.1);
        if (this.turnRemainingSec <= 0) {
          this.state = handleTurnTimeout(this.state);
          this.turnRemainingSec = this.state.config.turnDurationSec;
          this.menu.showToast("TIME'S UP!");
          this.syncBoardAndHUD();
          this.maybeScheduleAI();
          return;
        }
      }

      this.hud.updateTimers(
        this.state,
        this.turnRemainingSec,
        this.state.config.turnDurationSec
      );
    }, 100);
  }
}

new CarromGameApp();
