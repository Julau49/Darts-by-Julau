/* =====================================================================
   CONSTANTES GLOBALES & CLÉS LOCALSTORAGE (COMPATIBILITÉ V4)
===================================================================== */
export const KEYS = {
  rules: 'flechettesV4_rules',
  stats: 'flechettesV4_stats',
  players: 'flechettesV4_players',
  playersSeeded: 'flechettesV4_playersSeeded',
  lastPlayers: 'flechettesV4_lastPlayers',
  activeMatch: 'flechettesV4_activeMatch',
  wakeLock: 'flechettesV4_wakeLock',
  sound: 'flechettesV4_sound'
};

export const DEFAULT_PLAYERS = [
  'Jules', 'Thibaut', 'Lucas', 'Grégoire', 'Quentin', 'Mathieu', 'Florian', 'Clément'
];

export const BOT_LEVELS = {
  novice: {
    label: 'Novice',
    name: '🤖 Bot Novice',
    sigma: 37,
    maxSpread: 2.6,
    aimRing: 'S',
    checkoutMax: 40,
    bullChase: 0.02
  },
  intermediaire: {
    label: 'Intermédiaire',
    name: '🤖 Bot Intermédiaire',
    sigma: 21.5,
    maxSpread: 2.5,
    aimRing: 'T',
    checkoutMax: 100,
    bullChase: 0.07
  },
  expert: {
    label: 'Expert',
    name: '🤖 Bot Expert',
    sigma: 16,
    maxSpread: 2.4,
    aimRing: 'T',
    checkoutMax: 170,
    bullChase: 0.11
  }
};

export const CRICKET_TARGETS = [20, 19, 18, 17, 16, 15, 25];

export const BOARD_ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];

export const DOUBLE_SEQ = [
  'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10',
  'D11', 'D12', 'D13', 'D14', 'D15', 'D16', 'D17', 'D18', 'D19', 'D20', 'B50'
];

export const RANDOM_POOL = [
  'BULL', 'B50',
  ...Array.from({ length: 20 }, (_, i) => 'T' + (i + 1)),
  ...Array.from({ length: 20 }, (_, i) => 'D' + (i + 1)),
  ...Array.from({ length: 20 }, (_, i) => 'S' + (i + 1))
];
