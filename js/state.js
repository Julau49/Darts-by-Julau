/* =====================================================================
   ÉTAT GLOBAL PARTAGÉ DE L'APPLICATION
===================================================================== */
export const state = {
  customRules: [],
  savedPlayers: [],
  playerStats: {},
  game: null,
  multiplier: 1,
  statsMode: '501',
  statsVariant: 'all',
  statsMgFilter: { holes: 'all', scoring: 'all', obstacles: 'all' },
  statsMgFiltersOpen: false,
  statsScope: 'human',
  statsBotDiff: 'all',
  statsSort: 'wins',
  expandedStats: {},
  botTimer: null,
  setup: {
    mode: '501',
    customRuleId: null,
    customTurnOrder: 'alternating',
    customTargetWins: 3,
    customTwoAhead: true,
    customBullMode: 'win',
    customBoostedSector: false,
    koTurnOrder: 'alternating',
    koMaxHp: 100,
    koBoostedSector: false,
    decathlonRounds: 6,
    minigolfHoles: 9,
    minigolfOrder: 'random',
    minigolfScoring: 'stroke',
    minigolfObstacles: true,
    bowlingFrames: 10,
    isTeamMode: false,
    outMode: 'straight',
    legsToWin: 1,
    cricketVariant: 'classic',
    horlogeBull: true,
    horlogeFast: false,
    vsBot: false,
    botDifficulty: 'intermediaire',
    selectedPlayers: ['Jules', 'Thibaut'],
    teams: [
      { name: 'Équipe 1', members: [] },
      { name: 'Équipe 2', members: [] }
    ],
    activeTeamIdx: 0
  }
};
