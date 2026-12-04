import {
  AIDifficulty,
  ARENA_THEMES,
  ArenaThemeId,
  BOARD_THEMES,
  BoardThemeId,
  COIN_SKINS,
  CoinSkinId,
  GameMode,
  GameSettings,
  MatchConfig,
  PlayerConfig,
  PlayerCountMode,
  PlayerProfile,
  PowderMode,
  STRIKER_STYLES,
  ScreenId,
  StrikerStyleId,
} from '../types/game';
import {
  ACHIEVEMENTS_CATALOG,
  canClaimDailyBonus,
  getLeaderboard,
} from '../state/Persistence';
import { AVATARS, createAvatarElement, createCarromLogoMarkup } from './Avatars.js';

                                
                                         
                                              
                              
                                                      
                    
                                                      
              
            
                                
                                                            
                             
 

export class MenuScreens {
          cb               ;
          profile               ;
          settings              ;
          backTargetForSettings           = 'home';
          backTargetForRules           = 'home';

  // Match draft config
          draftGameMode           = 'classic';
          draftCountMode                  = '1p_ai';
          draftDiff               = 'medium';
          draftP1Color                    = 'white';
          draftQueen = true;
          draftTurnSec = 30;
          draftMatchSec = 180;
          draftTargetScore = 160;
          draftPowder             = 'classic';
          draftPlayers                 = [];

  // UI tab states
          activeSettingsTab                                                           =
    'general';
          activeCustTab                                          = 'striker';
          activeCustSelectedId = 'star';
          activeRulesTab 
               
             
             
               
             
                 = 'classic';
          activeLbTab                                 = 'global';

  constructor(
    initialProfile               ,
    initialSettings              ,
    callbacks               
  ) {
    this.profile = initialProfile;
    this.settings = initialSettings;
    this.draftTurnSec = initialSettings.turnDurationSec;
    this.cb = callbacks;

    document.getElementById('splash-logo-slot') .innerHTML = createCarromLogoMarkup(false);
    document.getElementById('home-logo-slot') .innerHTML = createCarromLogoMarkup(true);

    this.resetDraftPlayers();
    this.bindHomeEvents();
    this.bindModeEvents();
    this.bindSetupEvents();
    this.bindSettingsEvents();
    this.bindCustomizeEvents();
    this.bindRulesEvents();
    this.bindLeaderboardEvents();
    this.bindInfoModal();

    this.refreshProfileUI(initialProfile);
    this.renderSetupPlayers();
    this.renderSettingsPanel();
    this.renderCustomize();
    this.renderRulesPanel();
    this.renderLeaderboard();
  }

         setBackTargets(opts                                           )       {
    if (opts.settings) this.backTargetForSettings = opts.settings;
    if (opts.rules) this.backTargetForRules = opts.rules;
  }

         openSettingsTab(
    tab                                                          ,
    backTo          
  )       {
    this.backTargetForSettings = backTo;
    this.activeSettingsTab = tab;
    document.querySelectorAll                   ('#settings-tabs .side-tab').forEach((b) => {
      b.classList.toggle('active', b.dataset.stab === tab);
    });
    this.renderSettingsPanel();
    this.cb.onNavigate('settings');
  }

         openRulesTab(
    tab                                                                  ,
    backTo          
  )       {
    this.backTargetForRules = backTo;
    this.activeRulesTab = tab;
    document.querySelectorAll                   ('#rules-tabs .side-tab').forEach((b) => {
      b.classList.toggle('active', b.dataset.rtab === tab);
    });
    this.renderRulesPanel();
    this.cb.onNavigate('rules');
  }

         showToast(msg        )       {
    const el = document.getElementById('app-toast') ;
    el.textContent = msg;
    el.classList.remove('hidden');
    window.setTimeout(() => {
      el.classList.add('hidden');
    }, 2200);
  }

         refreshProfileUI(profile               )       {
    this.profile = profile;
    document.getElementById('home-player-name') .textContent = profile.name;
    document.getElementById('home-player-level') .textContent = `Lv. ${profile.level}`;
    const pct = Math.min(100, Math.round((profile.xp / profile.xpToNext) * 100));
    (document.getElementById('home-xp-bar')               ).style.width = `${pct}%`;

    const avatarSlot = document.getElementById('home-avatar-slot') ;
    avatarSlot.replaceChildren(createAvatarElement(profile.avatarId, 38));

    document.getElementById('home-coins') .textContent = profile.coins.toLocaleString();
    document.getElementById('home-gems') .textContent = profile.gems.toLocaleString();
    document.getElementById('cust-coins') .textContent = profile.coins.toLocaleString();

    document
      .getElementById('daily-dot') 
      .classList.toggle('hidden', !canClaimDailyBonus(profile));

    if (this.draftPlayers.length > 0) {
      this.draftPlayers[0].name = profile.name;
      this.draftPlayers[0].avatarId = profile.avatarId;
      this.renderSetupPlayers();
    }
    this.renderCustomize();
    this.renderLeaderboard();
  }

         updateSplashProgress(pct        )       {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    document.getElementById('splash-percent') .textContent = `${clamped}%`;
    (document.getElementById('splash-bar')               ).style.width = `${clamped}%`;
  }

          resetDraftPlayers()       {
    const p1Name = this.profile?.name || 'Player 1';
    const p1Av = this.profile?.avatarId || 'av1';
    if (this.draftCountMode === '1p_ai') {
      this.draftPlayers = [
        { seat: 1, name: p1Name, avatarId: p1Av, isAI: false, coinColor: this.draftP1Color },
        {
          seat: 2,
          name: 'Carrom AI',
          avatarId: 'av8',
          isAI: true,
          coinColor: this.draftP1Color === 'white' ? 'black' : 'white',
        },
      ];
    } else if (this.draftCountMode === '2p_local') {
      this.draftPlayers = [
        { seat: 1, name: p1Name, avatarId: p1Av, isAI: false, coinColor: this.draftP1Color },
        {
          seat: 2,
          name: 'Player 2',
          avatarId: 'av3',
          isAI: false,
          coinColor: this.draftP1Color === 'white' ? 'black' : 'white',
        },
      ];
    } else if (this.draftCountMode === '4p_team') {
      this.draftPlayers = [
        { seat: 1, name: p1Name, avatarId: p1Av, isAI: false, team: 'A', coinColor: 'white' },
        { seat: 2, name: 'Player 2', avatarId: 'av3', isAI: false, team: 'B', coinColor: 'black' },
        { seat: 3, name: 'Player 3', avatarId: 'av4', isAI: false, team: 'A', coinColor: 'white' },
        { seat: 4, name: 'Player 4', avatarId: 'av6', isAI: false, team: 'B', coinColor: 'black' },
      ];
    } else {
      this.draftPlayers = [
        { seat: 1, name: p1Name, avatarId: p1Av, isAI: false },
        { seat: 2, name: 'Player 2', avatarId: 'av3', isAI: false },
        { seat: 3, name: 'Player 3', avatarId: 'av4', isAI: false },
        { seat: 4, name: 'Player 4', avatarId: 'av6', isAI: false },
      ];
    }
  }

          bindHomeEvents()       {
    const clickNav = (id        , screen          ) => {
      document.getElementById(id) .addEventListener('click', () => {
        this.cb.onPlayClickSfx();
        this.cb.onNavigate(screen);
      });
    };

    clickNav('btn-home-play', 'modes');
    clickNav('btn-home-modes', 'modes');
    clickNav('btn-nav-customize', 'customize');
    clickNav('btn-nav-shop', 'customize');
    clickNav('btn-nav-leaderboard', 'leaderboard');

    document.getElementById('btn-home-rules') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.openRulesTab('classic', 'home');
    });

    document.getElementById('btn-home-settings') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.openSettingsTab('general', 'home');
    });
    document.getElementById('btn-home-settings-foot') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.openSettingsTab('general', 'home');
    });

    document.getElementById('btn-home-local') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.selectCountModeInUI('2p_local');
      this.cb.onNavigate('setup');
    });

    document.getElementById('btn-home-friends') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.selectCountModeInUI('4p_team');
      this.cb.onNavigate('setup');
    });

    document.getElementById('btn-home-ai') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.selectCountModeInUI('1p_ai');
      this.cb.onNavigate('setup');
    });

    document.getElementById('btn-home-practice') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.cb.onStartPractice();
    });

    document.getElementById('btn-nav-daily') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.openDailyModal();
    });
    document.getElementById('btn-nav-rewards') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.openDailyModal();
    });
    document.getElementById('btn-home-coins') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.openDailyModal();
    });
    document.getElementById('btn-home-gems') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.openDailyModal();
    });
    document.getElementById('btn-nav-achievements') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.openAchievementsModal();
    });
    document.getElementById('btn-edit-profile') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.openProfileModal();
    });
  }

          bindModeEvents()       {
    document.getElementById('btn-modes-back') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.cb.onNavigate('home');
    });

    const cards = document.querySelectorAll                   ('[data-select-mode]');
    cards.forEach((card) => {
      card.addEventListener('click', () => {
        this.cb.onPlayClickSfx();
        cards.forEach((c) => c.classList.toggle('active', c === card));
        this.draftGameMode = card.dataset.selectMode            ;
        this.updateModeExtraConfig();
      });
    });

    document.querySelectorAll                   ('[data-target-score]').forEach((b) => {
      b.addEventListener('click', () => {
        this.cb.onPlayClickSfx();
        document
          .querySelectorAll('[data-target-score]')
          .forEach((o) => o.classList.toggle('active', o === b));
        this.draftTargetScore = Number(b.dataset.targetScore);
      });
    });

    document.querySelectorAll                   ('[data-match-sec]').forEach((b) => {
      b.addEventListener('click', () => {
        this.cb.onPlayClickSfx();
        document
          .querySelectorAll('[data-match-sec]')
          .forEach((o) => o.classList.toggle('active', o === b));
        this.draftMatchSec = Number(b.dataset.matchSec);
      });
    });

    document.getElementById('btn-modes-continue') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.updateSetupModeBadge();
      this.renderSetupPlayers();
      this.cb.onNavigate('setup');
    });
  }

          updateModeExtraConfig()       {
    const extra = document.getElementById('mode-extra-config') ;
    const targetRow = document.getElementById('mode-target-row') ;
    const durRow = document.getElementById('mode-duration-row') ;

    const showTarget =
      this.draftGameMode === 'freestyle' || this.draftGameMode === 'points';
    const showDur = this.draftGameMode === 'timed';

    extra.classList.toggle('hidden', !showTarget && !showDur);
    targetRow.classList.toggle('hidden', !showTarget);
    durRow.classList.toggle('hidden', !showDur);
  }

          updateSetupModeBadge()       {
    const labels                           = {
      classic: 'Classic Carrom',
      freestyle: `Freestyle (${this.draftTargetScore} pts)`,
      points: `Points (${this.draftTargetScore} pts)`,
      timed: `Timed (${Math.round(this.draftMatchSec / 60)} min)`,
      practice: 'Practice',
    };
    document.getElementById('setup-mode-badge') .textContent =
      labels[this.draftGameMode];

    const coinRow = document.getElementById('setup-coin-row') ;
    coinRow.classList.toggle(
      'hidden',
      this.draftGameMode !== 'classic' ||
        this.draftCountMode === '4p_ffa' ||
        this.draftCountMode === '4p_team'
    );
  }

          selectCountModeInUI(mode                 )       {
    this.draftCountMode = mode;
    document.querySelectorAll                   ('[data-count-mode]').forEach((b) => {
      b.classList.toggle('active', b.dataset.countMode === mode);
    });
    document
      .getElementById('setup-ai-row') 
      .classList.toggle('hidden', mode !== '1p_ai');
    this.resetDraftPlayers();
    this.updateSetupModeBadge();
    this.renderSetupPlayers();
  }

          bindSetupEvents()       {
    document.getElementById('btn-setup-back') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.cb.onNavigate('modes');
    });

    document.querySelectorAll                   ('[data-count-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onPlayClickSfx();
        this.selectCountModeInUI(btn.dataset.countMode                   );
      });
    });

    document.querySelectorAll                   ('[data-p1-color]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onPlayClickSfx();
        document
          .querySelectorAll('[data-p1-color]')
          .forEach((b) => b.classList.toggle('active', b === btn));
        this.draftP1Color = btn.dataset.p1Color                     ;
        this.resetDraftPlayers();
        this.renderSetupPlayers();
      });
    });

    document.querySelectorAll                   ('[data-queen-rule]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onPlayClickSfx();
        document
          .querySelectorAll('[data-queen-rule]')
          .forEach((b) => b.classList.toggle('active', b === btn));
        this.draftQueen = btn.dataset.queenRule === 'on';
      });
    });

    document.querySelectorAll                   ('[data-ai-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onPlayClickSfx();
        document
          .querySelectorAll('[data-ai-diff]')
          .forEach((b) => b.classList.toggle('active', b === btn));
        this.draftDiff = btn.dataset.aiDiff                ;
      });
    });

    document.querySelectorAll                   ('[data-turn-sec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onPlayClickSfx();
        document
          .querySelectorAll('[data-turn-sec]')
          .forEach((b) => b.classList.toggle('active', b === btn));
        this.draftTurnSec = Number(btn.dataset.turnSec);
      });
    });

    document.querySelectorAll                   ('[data-powder]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onPlayClickSfx();
        document
          .querySelectorAll('[data-powder]')
          .forEach((b) => b.classList.toggle('active', b === btn));
        this.draftPowder = btn.dataset.powder              ;
      });
    });

    document.getElementById('btn-start-match') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.cb.onStartMatch({
        gameMode: this.draftGameMode,
        playerCountMode: this.draftCountMode,
        aiDifficulty: this.draftDiff,
        queenEnabled: this.draftQueen,
        p1CoinColor: this.draftP1Color,
        targetScore: this.draftTargetScore,
        matchDurationSec: this.draftMatchSec,
        turnDurationSec: this.draftTurnSec,
        powderMode: this.draftPowder,
        players: this.draftPlayers.map((p) => ({ ...p })),
      });
    });
  }

          renderSetupPlayers()       {
    const list = document.getElementById('setup-players-list') ;
    list.replaceChildren();

    for (const player of this.draftPlayers) {
      const card = document.createElement('div');
      card.className = 'setup-player-item';

      const avBtn = document.createElement('button');
      avBtn.className = 'setup-avatar-btn';
      avBtn.title = 'Tap to cycle avatar';
      avBtn.appendChild(createAvatarElement(player.avatarId, 40));
      avBtn.addEventListener('click', () => {
        const idx = AVATARS.findIndex((a) => a.id === player.avatarId);
        player.avatarId = AVATARS[(idx + 1) % AVATARS.length].id;
        this.renderSetupPlayers();
      });

      const inputs = document.createElement('div');
      inputs.className = 'setup-player-inputs';

      const nameIn = document.createElement('input');
      nameIn.className = 'setup-name-input';
      nameIn.maxLength = 16;
      nameIn.value = player.name;
      nameIn.addEventListener('input', () => {
        player.name = nameIn.value.trim() || `Player ${player.seat}`;
      });

      const role = document.createElement('span');
      role.className = 'setup-role-tag';
      if (this.draftCountMode === '4p_team') {
        role.textContent =
          player.team === 'A' ? 'Team A • White Coins' : 'Team B • Black Coins';
      } else if (player.isAI) {
        role.textContent = `AI Opponent (${this.draftDiff.toUpperCase()})`;
      } else if (this.draftGameMode === 'classic' && player.coinColor) {
        role.textContent =
          player.coinColor === 'white' ? 'White Coins' : 'Black Coins';
      } else {
        role.textContent = `Seat ${player.seat}`;
      }

      inputs.append(nameIn, role);
      card.append(avBtn, inputs);
      list.appendChild(card);
    }
  }

          bindSettingsEvents()       {
    document.getElementById('btn-settings-back') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.cb.onNavigate(this.backTargetForSettings);
    });

    document
      .querySelectorAll                   ('#settings-tabs .side-tab')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          this.cb.onPlayClickSfx();
          this.activeSettingsTab = btn.dataset.stab                                 ;
          document
            .querySelectorAll('#settings-tabs .side-tab')
            .forEach((b) => b.classList.toggle('active', b === btn));
          this.renderSettingsPanel();
        });
      });
  }

          renderSettingsPanel()       {
    const panel = document.getElementById('settings-panel') ;
    panel.replaceChildren();

    const addToggle = (label        , val         , onToggle                         ) => {
      const row = document.createElement('div');
      row.className = 'setting-row';
      const span = document.createElement('span');
      span.className = 'setting-label';
      span.textContent = label;
      const sw = document.createElement('button');
      sw.className = `switch-btn${val ? ' on' : ''}`;
      sw.setAttribute('aria-pressed', String(val));
      sw.addEventListener('click', () => {
        const next = !val;
        this.cb.onPlayClickSfx();
        onToggle(next);
        this.cb.onSettingsChanged(this.settings);
        this.renderSettingsPanel();
      });
      row.append(span, sw);
      panel.appendChild(row);
    };

    const addRange = (
      label        ,
      min        ,
      max        ,
      step        ,
      val        ,
      onChange                     
    ) => {
      const row = document.createElement('div');
      row.className = 'setting-row';
      const span = document.createElement('span');
      span.className = 'setting-label';
      span.textContent = label;
      const input = document.createElement('input');
      input.type = 'range';
      input.className = 'range-input';
      input.min = String(min);
      input.max = String(max);
      input.step = String(step);
      input.value = String(val);
      input.addEventListener('input', () => {
        onChange(parseFloat(input.value));
        this.cb.onSettingsChanged(this.settings);
      });
      row.append(span, input);
      panel.appendChild(row);
    };

    const addPills =                            (
      label        ,
      options                                    ,
      current   ,
      onPick                
    ) => {
      const row = document.createElement('div');
      row.className = 'setting-row';
      const span = document.createElement('span');
      span.className = 'setting-label';
      span.textContent = label;
      const grp = document.createElement('div');
      grp.className = 'pill-group';
      for (const opt of options) {
        const btn = document.createElement('button');
        btn.className = `pill-btn${opt.value === current ? ' active' : ''}`;
        btn.textContent = opt.label;
        btn.addEventListener('click', () => {
          this.cb.onPlayClickSfx();
          onPick(opt.value);
          this.cb.onSettingsChanged(this.settings);
          this.renderSettingsPanel();
        });
        grp.appendChild(btn);
      }
      row.append(span, grp);
      panel.appendChild(row);
    };

    if (this.activeSettingsTab === 'general') {
      addToggle('Cinematic Camera', this.settings.cinematicCamera, (v) => {
        this.settings.cinematicCamera = v;
      });
      addToggle('Aim Guide', this.settings.aimGuide, (v) => {
        this.settings.aimGuide = v;
      });
      addToggle('Vibration', this.settings.vibrationEnabled, (v) => {
        this.settings.vibrationEnabled = v;
      });
      addPills(
        'Default Turn Time',
        [
          { label: '15s', value: 15 },
          { label: '30s', value: 30 },
          { label: '45s', value: 45 },
          { label: '60s', value: 60 },
        ],
        this.settings.turnDurationSec,
        (v) => {
          this.settings.turnDurationSec = v;
          this.draftTurnSec = v;
        }
      );
      addPills(
        'Language',
        [{ label: 'English', value: 'English'          }],
        this.settings.language,
        () => {}
      );
    } else if (this.activeSettingsTab === 'graphics') {
      addPills(
        'Graphics Quality',
        [
          { label: 'Low', value: 'low'          },
          { label: 'Medium', value: 'medium'          },
          { label: 'High', value: 'high'          },
        ],
        this.settings.graphicsQuality,
        (v) => {
          this.settings.graphicsQuality = v;
        }
      );
      addPills(
        'Shadow Quality',
        [
          { label: 'Off', value: 'off'          },
          { label: 'Standard', value: 'standard'          },
          { label: 'High', value: 'high'          },
        ],
        this.settings.shadowQuality,
        (v) => {
          this.settings.shadowQuality = v;
        }
      );
    } else if (this.activeSettingsTab === 'camera') {
      addToggle('Cinematic Shot Angles', this.settings.cinematicCamera, (v) => {
        this.settings.cinematicCamera = v;
      });
      addRange('Camera Sensitivity', 0.4, 1.8, 0.1, this.settings.cameraSensitivity, (v) => {
        this.settings.cameraSensitivity = v;
      });
      addRange('Camera Rotation Speed', 0.5, 2.0, 0.1, this.settings.cameraRotSpeed, (v) => {
        this.settings.cameraRotSpeed = v;
      });
    } else if (this.activeSettingsTab === 'controls') {
      addToggle('Trajectory & Deflection Guide', this.settings.aimGuide, (v) => {
        this.settings.aimGuide = v;
      });
      addToggle('Haptic Vibration', this.settings.vibrationEnabled, (v) => {
        this.settings.vibrationEnabled = v;
      });
      const tip = document.createElement('p');
      tip.style.fontSize = '12px';
      tip.style.color = '#94a3b8';
      tip.textContent =
        'Use the bottom slider to position your striker along the baseline. Drag back on the striker (or drag the right power bar) to aim and shoot. Swipe outside the striker in 3D view to rotate the board.';
      panel.appendChild(tip);
    } else {
      addToggle('Sound Effects', this.settings.sfxEnabled, (v) => {
        this.settings.sfxEnabled = v;
      });
      addToggle('Ambient Music', this.settings.musicEnabled, (v) => {
        this.settings.musicEnabled = v;
      });
      addRange('Master Volume', 0, 1, 0.05, this.settings.masterVolume, (v) => {
        this.settings.masterVolume = v;
      });
      addRange('SFX Volume', 0, 1, 0.05, this.settings.sfxVolume, (v) => {
        this.settings.sfxVolume = v;
      });
      addRange('Music Volume', 0, 1, 0.05, this.settings.musicVolume, (v) => {
        this.settings.musicVolume = v;
      });
    }
  }

          bindCustomizeEvents()       {
    document.getElementById('btn-customize-back') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.cb.onNavigate('home');
    });

    document
      .querySelectorAll                   ('#screen-customize .cust-tab')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          this.cb.onPlayClickSfx();
          this.activeCustTab = btn.dataset.ctab                             ;
          document
            .querySelectorAll('#screen-customize .cust-tab')
            .forEach((b) => b.classList.toggle('active', b === btn));
          if (this.activeCustTab === 'striker') {
            this.activeCustSelectedId = this.profile.equippedStriker;
          } else if (this.activeCustTab === 'board') {
            this.activeCustSelectedId = this.profile.equippedBoard;
          } else if (this.activeCustTab === 'coins') {
            this.activeCustSelectedId = this.profile.equippedCoinSkin;
          } else {
            this.activeCustSelectedId = this.profile.equippedArena;
          }
          this.renderCustomize();
        });
      });

    document.getElementById('btn-cust-action') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.cb.onUnlockOrEquip(this.activeCustTab, this.activeCustSelectedId);
    });
  }

          renderCustomize()       {
    const grid = document.getElementById('cust-items-grid') ;
    grid.replaceChildren();

                        
                 
                   
                  
                    
                       
                        
                        
      

    let items                = [];
    if (this.activeCustTab === 'striker') {
      items = STRIKER_STYLES.map((s) => ({
        id: s.id,
        name: s.name,
        tag: s.tag,
        price: s.price,
        gradient: `radial-gradient(circle at 35% 35%, #fff, ${s.accentHex}, ${s.sideColor})`,
        unlocked: this.profile.unlockedStrikers.includes(s.id                  ),
        equipped: this.profile.equippedStriker === s.id,
      }));
    } else if (this.activeCustTab === 'board') {
      items = BOARD_THEMES.map((b) => ({
        id: b.id,
        name: b.name,
        tag: b.tag,
        price: b.price,
        gradient: `linear-gradient(135deg, ${b.trimColor}, ${b.frameColor})`,
        unlocked: this.profile.unlockedBoards.includes(b.id                ),
        equipped: this.profile.equippedBoard === b.id,
      }));
    } else if (this.activeCustTab === 'coins') {
      items = COIN_SKINS.map((c) => ({
        id: c.id,
        name: c.name,
        tag: c.tag,
        price: c.price,
        gradient: `linear-gradient(135deg, ${c.whiteHex} 35%, ${c.queenHex} 65%, ${c.blackHex})`,
        unlocked: this.profile.unlockedCoinSkins.includes(c.id              ),
        equipped: this.profile.equippedCoinSkin === c.id,
      }));
    } else {
      items = ARENA_THEMES.map((a) => ({
        id: a.id,
        name: a.name,
        tag: a.tag,
        price: a.price,
        gradient: `radial-gradient(circle, ${a.tableHex}, ${a.bgHex})`,
        unlocked: this.profile.unlockedArenas.includes(a.id                ),
        equipped: this.profile.equippedArena === a.id,
      }));
    }

    if (!items.some((i) => i.id === this.activeCustSelectedId)) {
      this.activeCustSelectedId = items[0].id;
    }

    for (const item of items) {
      const card = document.createElement('button');
      card.className = `cust-item-card${item.id === this.activeCustSelectedId ? ' active' : ''}`;
      const swatch = document.createElement('div');
      swatch.className = 'cust-swatch';
      swatch.style.background = item.gradient;
      const name = document.createElement('strong');
      name.textContent = item.name;
      const badge = document.createElement('small');
      badge.textContent = item.equipped
        ? '✓ Equipped'
        : item.unlocked
          ? 'Unlocked'
          : `🔒 ${item.price}`;
      card.append(swatch, name, badge);
      card.addEventListener('click', () => {
        this.cb.onPlayClickSfx();
        this.activeCustSelectedId = item.id;
        this.renderCustomize();
      });
      grid.appendChild(card);
    }

    const sel = items.find((i) => i.id === this.activeCustSelectedId) ?? items[0];
    (document.getElementById('cust-pedestal-visual')               ).style.background =
      sel.gradient;
    document.getElementById('cust-item-name') .textContent = sel.name;
    document.getElementById('cust-item-desc') .textContent = sel.tag;

    const btn = document.getElementById('btn-cust-action')                     ;
    if (sel.equipped) {
      btn.textContent = 'Equipped';
      btn.className = 'btn-green-pill';
      btn.disabled = true;
    } else if (sel.unlocked) {
      btn.textContent = 'Equip Now';
      btn.className = 'btn-gold-hero compact';
      btn.disabled = false;
    } else {
      btn.textContent = `Unlock (${sel.price} Coins)`;
      btn.className = 'btn-gold-hero compact';
      btn.disabled = false;
    }
  }

          bindRulesEvents()       {
    document.getElementById('btn-rules-back') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.cb.onNavigate(this.backTargetForRules);
    });

    document
      .querySelectorAll                   ('#rules-tabs .side-tab')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          this.cb.onPlayClickSfx();
          this.activeRulesTab = btn.dataset.rtab                              ;
          document
            .querySelectorAll('#rules-tabs .side-tab')
            .forEach((b) => b.classList.toggle('active', b === btn));
          this.renderRulesPanel();
        });
      });
  }

          renderRulesPanel()       {
    const panel = document.getElementById('rules-panel') ;
    panel.replaceChildren();

    const sections                                                                           = {
      classic: {
        title: 'Classic Carrom Rules',
        bullets: [
          'Each player or team owns one color: White or Black coins.',
          'Pocket your own coins cleanly to keep your turn active.',
          'Pocket the Red Queen and cover it immediately with one of your own coins.',
          'The player or team that clears all of their coins (with Queen covered) wins the match.',
        ],
      },
      queen: {
        title: 'Red Queen & Cover Rule',
        bullets: [
          'The Red Queen is worth 50 bonus points (or 3 Classic bonus points).',
          'After pocketing the Queen, you must pocket a valid cover coin on the same shot or the very next shot.',
          'If you fail to cover or pocket the striker, the Queen returns to the center of the board.',
        ],
      },
      fouls: {
        title: 'Fouls & Penalties',
        bullets: [
          'Pocketing the striker results in a Foul and ends your turn.',
          'In Classic Carrom, 1 of your pocketed coins is returned to the board.',
          'In Freestyle / Points / Timed modes, a Striker Foul deducts 10 points.',
          'Any pending Queen cover is cancelled if a foul occurs.',
        ],
      },
      scoring: {
        title: 'Game Modes & Scoring',
        bullets: [
          'Classic Carrom: 10 pts per own coin + 50 pts for covered Queen.',
          'Freestyle Mode: White = 20 pts, Black = 10 pts, Red Queen = 50 pts.',
          'Points Mode: White = 10 pts, Black = 10 pts, Queen = 50 pts up to target score.',
          'Timed Mode: Score as many points as possible before the match timer ends.',
        ],
      },
      turns: {
        title: 'Turn Timer & Rotation',
        bullets: [
          'Each player has a live turn countdown (configurable: 15s, 30s, 45s, or 60s).',
          'When the timer reaches 00:00, a TIME\'S UP alert appears and play rotates automatically.',
          'In 4-Player Team Match, Team A (Seats 1 & 3, White) plays against Team B (Seats 2 & 4, Black).',
        ],
      },
      controls: {
        title: 'Striker & 3D Camera Controls',
        bullets: [
          'Slide the bottom bar horizontally to position your striker along your baseline.',
          'Touch and drag backwards from the striker to aim, check trajectory, and shoot.',
          'Or use the right-side vertical Power Slider for one-handed shot control.',
          'Switch freely between 2D Normal, 3D Orbit (drag outside striker to rotate), and Cinematic View.',
        ],
      },
    };

    const data = sections[this.activeRulesTab];
    const h2 = document.createElement('h2');
    h2.textContent = data.title;
    const ul = document.createElement('ul');
    ul.className = 'rules-list';
    for (const line of data.bullets) {
      const li = document.createElement('li');
      li.textContent = line;
      ul.appendChild(li);
    }
    panel.append(h2, ul);
  }

          bindLeaderboardEvents()       {
    document.getElementById('btn-lb-back') .addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.cb.onNavigate('home');
    });

    document
      .querySelectorAll                   ('#screen-leaderboard .cust-tab')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          this.cb.onPlayClickSfx();
          this.activeLbTab = btn.dataset.lbtab                           ;
          document
            .querySelectorAll('#screen-leaderboard .cust-tab')
            .forEach((b) => b.classList.toggle('active', b === btn));
          this.renderLeaderboard();
        });
      });
  }

         renderLeaderboard()       {
    const list = document.getElementById('lb-list') ;
    list.replaceChildren();
    const entries = getLeaderboard(this.activeLbTab, this.profile);

    for (const row of entries) {
      const el = document.createElement('div');
      el.className = `lb-row${row.rank <= 3 ? ` r${row.rank}` : ''}${row.isSelf ? ' self' : ''}`;

      const rank = document.createElement('div');
      rank.className = 'lb-rank';
      rank.textContent = String(row.rank);

      const av = createAvatarElement(row.avatarId, 38);

      const meta = document.createElement('div');
      meta.className = 'lb-meta';
      const strong = document.createElement('strong');
      strong.textContent = row.isSelf ? `${row.name} (You)` : row.name;
      const sub = document.createElement('span');
      sub.textContent = `Lv. ${row.level}`;
      meta.append(strong, sub);

      const score = document.createElement('div');
      score.className = 'lb-score';
      score.textContent = `🏆 ${row.score.toLocaleString()}`;

      el.append(rank, av, meta, score);
      list.appendChild(el);
    }
  }

          bindInfoModal()       {
    document.getElementById('btn-info-close') .addEventListener('click', () => {
      document.getElementById('modal-info') .classList.add('hidden');
    });
  }

          openDailyModal()       {
    const modal = document.getElementById('modal-info') ;
    document.getElementById('info-modal-title') .textContent = 'Daily Bonus & Rewards';
    const body = document.getElementById('info-modal-body') ;
    body.replaceChildren();

    const p = document.createElement('p');
    p.style.fontSize = '13px';
    p.style.color = '#cbd5e1';
    const claimable = canClaimDailyBonus(this.profile);
    p.textContent = claimable
      ? 'Claim your daily login pack: +500 Coins, +15 Gems, and +150 XP!'
      : 'Today\'s Daily Bonus has already been claimed. Come back tomorrow or win matches for more Coins & XP!';

    const btn = document.createElement('button');
    btn.className = claimable ? 'btn-gold-hero compact' : 'btn-navy-card';
    btn.textContent = claimable ? 'Claim +500 Coins & +15 Gems' : 'Already Claimed Today';
    btn.disabled = !claimable;
    btn.addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.cb.onClaimDailyBonus();
      modal.classList.add('hidden');
    });

    body.append(p, btn);
    modal.classList.remove('hidden');
  }

          openAchievementsModal()       {
    const modal = document.getElementById('modal-info') ;
    document.getElementById('info-modal-title') .textContent = 'Achievements';
    const body = document.getElementById('info-modal-body') ;
    body.replaceChildren();

    for (const ach of ACHIEVEMENTS_CATALOG) {
      const done = this.profile.unlockedAchievements.includes(ach.id);
      const row = document.createElement('div');
      row.className = `ach-row${done ? ' done' : ''}`;
      const left = document.createElement('div');
      const strong = document.createElement('strong');
      strong.style.display = 'block';
      strong.style.fontSize = '13px';
      strong.textContent = `${done ? '✅ ' : '🔒 '}${ach.title}`;
      const span = document.createElement('span');
      span.style.fontSize = '11px';
      span.style.color = '#94a3b8';
      span.textContent = ach.desc;
      left.append(strong, span);

      const reward = document.createElement('span');
      reward.style.fontSize = '12px';
      reward.style.fontWeight = '800';
      reward.style.color = '#fde047';
      reward.textContent = `+${ach.rewardCoins}`;

      row.append(left, reward);
      body.appendChild(row);
    }

    modal.classList.remove('hidden');
  }

          openProfileModal()       {
    const modal = document.getElementById('modal-info') ;
    document.getElementById('info-modal-title') .textContent = 'Player Profile';
    const body = document.getElementById('info-modal-body') ;
    body.replaceChildren();

    let draftName = this.profile.name;
    let draftAv = this.profile.avatarId;

    const input = document.createElement('input');
    input.className = 'setup-name-input';
    input.value = draftName;
    input.maxLength = 16;
    input.addEventListener('input', () => {
      draftName = input.value;
    });

    const avGrid = document.createElement('div');
    avGrid.style.display = 'grid';
    avGrid.style.gridTemplateColumns = 'repeat(4, 1fr)';
    avGrid.style.gap = '8px';

    const renderAvs = () => {
      avGrid.replaceChildren();
      for (const av of AVATARS) {
        const b = document.createElement('button');
        b.style.padding = '6px';
        b.style.borderRadius = '12px';
        b.style.background =
          av.id === draftAv ? 'rgba(56, 189, 248, 0.25)' : 'rgba(30, 41, 59, 0.7)';
        b.style.border =
          av.id === draftAv ? '2px solid #fde047' : '1px solid rgba(148,163,184,0.25)';
        b.style.cursor = 'pointer';
        b.appendChild(createAvatarElement(av.id, 44));
        b.addEventListener('click', () => {
          draftAv = av.id;
          renderAvs();
        });
        avGrid.appendChild(b);
      }
    };
    renderAvs();

    const saveBtn = document.createElement('button');
    saveBtn.className = 'btn-gold-hero compact';
    saveBtn.textContent = 'Save Profile';
    saveBtn.addEventListener('click', () => {
      this.cb.onPlayClickSfx();
      this.cb.onUpdateProfile(draftName.trim() || 'Player', draftAv);
      modal.classList.add('hidden');
    });

    body.append(input, avGrid, saveBtn);
    modal.classList.remove('hidden');
  }
}
