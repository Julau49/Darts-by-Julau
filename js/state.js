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
    isTeamMode: false,
    outMode: 'double',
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
