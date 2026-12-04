import {
  AchievementDef,
  GameSettings,
  LeaderboardEntry,
  PlayerProfile,
} from '../types/game';

const PROFILE_KEY = 'carrom3d_profile_v2';
const SETTINGS_KEY = 'carrom3d_settings_v2';
const LOCAL_SCORES_KEY = 'carrom3d_local_scores_v2';

export const ACHIEVEMENTS_CATALOG                            = [
  {
    id: 'first_win',
    title: 'First Victory',
    desc: 'Win your first Carrom match',
    rewardCoins: 300,
    icon: 'trophy',
  },
  {
    id: 'queen_master',
    title: 'Queen Monarch',
    desc: 'Pocket and cover the Red Queen',
    rewardCoins: 450,
    icon: 'crown',
  },
  {
    id: 'combo_strike',
    title: 'Double Trouble',
    desc: 'Land a multi-coin combo shot',
    rewardCoins: 400,
    icon: 'bolt',
  },
  {
    id: 'collector',
    title: 'Collector',
    desc: 'Unlock a new striker or board theme',
    rewardCoins: 250,
    icon: 'sparkle',
  },
  {
    id: 'veteran',
    title: 'Carrom Pro',
    desc: 'Win 5 matches in any mode',
    rewardCoins: 1000,
    icon: 'medal',
  },
]         ;

export const DEFAULT_PROFILE                = {
  name: 'Player',
  avatarId: 'av1',
  level: 12,
  xp: 640,
  xpToNext: 1000,
  coins: 12500,
  gems: 240,
  wins: 0,
  matchesPlayed: 0,
  bestScore: 0,
  lastDailyClaimIso: null,
  unlockedStrikers: ['star', 'royal'],
  unlockedBoards: ['maple'],
  unlockedCoinSkins: ['classic'],
  unlockedArenas: ['navy'],
  equippedStriker: 'star',
  equippedBoard: 'maple',
  equippedCoinSkin: 'classic',
  equippedArena: 'navy',
  unlockedAchievements: [],
};

export const DEFAULT_SETTINGS               = {
  masterVolume: 0.85,
  sfxVolume: 0.9,
  musicVolume: 0.35,
  musicEnabled: true,
  sfxEnabled: true,
  vibrationEnabled: true,
  cinematicCamera: true,
  aimGuide: true,
  cameraSensitivity: 1.0,
  cameraRotSpeed: 1.0,
  graphicsQuality: 'high',
  shadowQuality: 'standard',
  turnDurationSec: 30,
  language: 'English',
};

function safeStorageGet(key        )                {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeStorageSet(key        , val        )       {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, val);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function loadProfile()                {
  const raw = safeStorageGet(PROFILE_KEY);
  if (!raw) return { ...DEFAULT_PROFILE };
  try {
    const parsed = JSON.parse(raw)                          ;
    return {
      ...DEFAULT_PROFILE,
      ...parsed,
      unlockedStrikers: parsed.unlockedStrikers?.length
        ? parsed.unlockedStrikers
        : [...DEFAULT_PROFILE.unlockedStrikers],
      unlockedBoards: parsed.unlockedBoards?.length
        ? parsed.unlockedBoards
        : [...DEFAULT_PROFILE.unlockedBoards],
      unlockedCoinSkins: parsed.unlockedCoinSkins?.length
        ? parsed.unlockedCoinSkins
        : [...DEFAULT_PROFILE.unlockedCoinSkins],
      unlockedArenas: parsed.unlockedArenas?.length
        ? parsed.unlockedArenas
        : [...DEFAULT_PROFILE.unlockedArenas],
      unlockedAchievements: parsed.unlockedAchievements ?? [],
    };
  } catch {
    return { ...DEFAULT_PROFILE };
  }
}

export function saveProfile(profile               )       {
  safeStorageSet(PROFILE_KEY, JSON.stringify(profile));
}

export function loadSettings()               {
  const raw = safeStorageGet(SETTINGS_KEY);
  if (!raw) return { ...DEFAULT_SETTINGS };
  try {
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw)                         ) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings              )       {
  safeStorageSet(SETTINGS_KEY, JSON.stringify(settings));
}

export function awardXPAndCoins(
  profile               ,
  xpEarned        ,
  coinsEarned        ,
  gemsEarned = 0
)                {
  let level = profile.level;
  let xp = profile.xp + xpEarned;
  let xpToNext = profile.xpToNext;
  while (xp >= xpToNext) {
    xp -= xpToNext;
    level += 1;
    xpToNext = Math.round(xpToNext * 1.15);
  }
  const updated                = {
    ...profile,
    level,
    xp,
    xpToNext,
    coins: profile.coins + coinsEarned,
    gems: profile.gems + gemsEarned,
  };
  saveProfile(updated);
  return updated;
}

export function canClaimDailyBonus(profile               )          {
  if (!profile.lastDailyClaimIso) return true;
  const lastDay = profile.lastDailyClaimIso.slice(0, 10);
  const today = new Date().toISOString().slice(0, 10);
  return lastDay !== today;
}

export function claimDailyBonus(profile               )   
                         
                   
  {
  if (!canClaimDailyBonus(profile)) {
    return { profile, claimed: false };
  }
  const updated = awardXPAndCoins(
    { ...profile, lastDailyClaimIso: new Date().toISOString() },
    150,
    500,
    15
  );
  saveProfile(updated);
  return { profile: updated, claimed: true };
}

export function unlockAchievement(
  profile               ,
  achievementId        
)                                                              {
  if (profile.unlockedAchievements.includes(achievementId)) {
    return { profile, unlocked: null };
  }
  const def = ACHIEVEMENTS_CATALOG.find((a) => a.id === achievementId);
  if (!def) return { profile, unlocked: null };
  const next = awardXPAndCoins(
    {
      ...profile,
      unlockedAchievements: [...profile.unlockedAchievements, achievementId],
    },
    100,
    def.rewardCoins,
    5
  );
  saveProfile(next);
  return { profile: next, unlocked: def };
}

export function recordLocalScore(
  name        ,
  avatarId        ,
  level        ,
  score        
)       {
  const raw = safeStorageGet(LOCAL_SCORES_KEY);
  let list                                                                          = [];
  if (raw) {
    try {
      list = JSON.parse(raw);
    } catch {
      list = [];
    }
  }
  list.push({ name, avatarId, level, score });
  list.sort((a, b) => b.score - a.score);
  safeStorageSet(LOCAL_SCORES_KEY, JSON.stringify(list.slice(0, 12)));
}

export function getLeaderboard(
  tab                                ,
  profile               
)                     {
  const selfScore = Math.max(profile.bestScore, 5200 + profile.wins * 350);

  if (tab === 'local') {
    const raw = safeStorageGet(LOCAL_SCORES_KEY);
    let list                                                                          = [];
    if (raw) {
      try {
        list = JSON.parse(raw);
      } catch {
        list = [];
      }
    }
    if (list.length === 0) {
      return [
        {
          rank: 1,
          name: profile.name,
          avatarId: profile.avatarId,
          level: profile.level,
          score: profile.bestScore,
          isSelf: true,
        },
      ];
    }
    return list.map((item, i) => ({
      rank: i + 1,
      ...item,
      isSelf: item.name === profile.name,
    }));
  }

  const base =
    tab === 'global'
      ? [
          { name: 'CarromKing', avatarId: 'av2', level: 45, score: 8420 },
          { name: 'ProPlayer', avatarId: 'av3', level: 38, score: 7950 },
          { name: 'GameStar', avatarId: 'av4', level: 36, score: 7210 },
          { name: 'LuckyShot', avatarId: 'av5', level: 32, score: 6980 },
          { name: 'Master92', avatarId: 'av6', level: 30, score: 6750 },
          { name: profile.name, avatarId: profile.avatarId, level: profile.level, score: selfScore, isSelf: true },
        ]
      : [
          { name: 'AlexStriker', avatarId: 'av3', level: 24, score: 6150 },
          { name: profile.name, avatarId: profile.avatarId, level: profile.level, score: selfScore, isSelf: true },
          { name: 'MayaQueen', avatarId: 'av7', level: 19, score: 5490 },
          { name: 'SamPocket', avatarId: 'av8', level: 16, score: 4820 },
          { name: 'RohanAce', avatarId: 'av5', level: 14, score: 4310 },
        ];

  return base
    .sort((a, b) => b.score - a.score)
    .map((row, idx) => ({
      ...row,
      rank: idx + 1,
    }));
}
