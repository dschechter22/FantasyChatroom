// Every page on the site, in the order and grouping the nav and the home page
// both use. Kept in one place because the two had drifted: the home page was
// still listing ten cards long after the weekly pages shipped.
//
// A section with `items` rolls up into a dropdown; one without is a single
// top-level link. `featured` is the large tile the home page gives a section,
// and points at the page you land on when you mean "just take me there".
//
// The weekly trio appears under both 2026-27 and Betting & Predictions on
// purpose, so either mental route finds them. Both menus light up as active
// when you are on one of those pages — that is accurate, not a bug.

export const SECTIONS = [
  {
    label: '2026-27',
    featured: { label: '2026-27', href: '/current-season', desc: 'Live dashboard — updates as scores come in' },
    items: [
      ['Dashboard', '/current-season', 'Live scores as they land'],
      ['Scoreboard', '/scoreboard', 'Live scores, computed from real-time NFL stats'],
      ['Rosters', '/current-season#rosters', 'Every team’s current roster'],
      ['Roster Moves', '/roster-moves', 'Trades and waiver pickups the sync detected'],
      ['Report Cards', '/report-cards', 'Each manager’s season graded: outcome, power, draft, lineups and moves'],
      ['Standings', '/current-season#standings', 'Where the league sits right now'],
      ['Playoff Bracket', '/current-season#bracket', 'The bracket as it fills in, title odds, and the Mol Bowl'],
      ['Clinch Scenarios', '/current-season#clinch', 'Who can lock up a playoff spot or bye this week'],
      ['Power Rankings', '/current-season#power-rankings', 'This season’s rankings'],
      ['Strength of Schedule', '/current-season#sos', 'Opponent strength so far, rest of season and overall'],
      ['Bye Weeks', '/current-season#bye-weeks', 'Whose schedule dodges the most opposing bye weeks'],
      ['LJ Index', '/current-season#lj-index', 'All-play win % this season'],
      ['Preweek', '/preweek', 'Stakes, rooting guide and the week’s lines'],
      ['Predictions', '/predictions', 'Weekly lines and season futures'],
      ['Postweek', '/postweek', 'Awards, results and what the week moved'],
    ],
  },
  {
    label: 'Betting & Predictions',
    featured: { label: 'Sportsbook', href: '/sportsbook', desc: 'Moneylines, parlays and settled bets' },
    items: [
      ['Sportsbook', '/sportsbook', 'Moneylines, parlays and settled bets'],
      ['Preweek', '/preweek', 'Stakes, rooting guide and the week’s lines'],
      ['Predictions', '/predictions', 'Weekly lines and season futures'],
      ['Postweek', '/postweek', 'Awards, results and what the week moved'],
    ],
  },
  {
    label: 'Managers & Teams',
    items: [
      ['All-Time Standings', '/standings', 'Career records across all seasons'],
      ['All-Time Teams', '/all-time-teams', 'Every team season ranked'],
      ['Champions', '/champions', 'Hall of fame, year by year'],
      ['Report Cards', '/report-cards', 'Every manager’s season graded, any year'],
      ['Record Book', '/graphs#records', 'Top 5 all-time: player games, team games, playoff runs, seasons'],
      ['Greatest Games', '/graphs#games', 'Every game ranked by scoring, closeness, big days and stakes'],
      ['Managers', '/managers', 'Career profiles'],
      ['H2H', '/h2h', 'Head-to-head matchup history'],
      ['Rivalries', '/rivalries', 'The great feuds'],
    ],
  },
  {
    label: 'Seasons & Data',
    items: [
      ['Seasons', '/season', 'Browse any season'],
      ['Power Rankings', '/power-rankings', 'Weekly power rankings'],
      ['Players', '/players', 'Player scoring across seasons'],
      ['LJ Index', '/lj-index', 'Luck vs skill scatter plot'],
      ['All-Time Team Comparison', '/team-comparison', 'Compare up to four team seasons side by side'],
      ['What If', '/what-if', 'Replay any season on someone else’s schedule'],
      ['Drafts', '/drafts', 'Every draft, graded pick by pick'],
      ['Draft Prep', '/draft-prep', 'When positions go, points by round, and every manager’s draft habits'],
      ['Almanac', '/graphs', 'Charts, the record book and the greatest games in league history'],
    ],
  },
  { label: 'Writeups', href: '/writeups', desc: 'Recaps and running commentary' },
  { label: 'Glossary', href: '/stats', desc: 'How every metric on this site is calculated' },
  { label: 'Export', href: '/export', desc: 'Download the raw data' },
]

/** Rolled-up sections, which the home page renders as labelled card rows. */
export const GROUPS = SECTIONS.filter(s => s.items)

/** Single top-level links, shown as a plain row at the foot of the home page. */
export const SINGLES = SECTIONS.filter(s => !s.items)

/** Large home page tiles, in section order. */
export const FEATURED = SECTIONS.filter(s => s.featured).map(s => s.featured)

/** Strips an anchor so /current-season#standings still matches /current-season. */
const basePath = href => href.split('#')[0]

/** True when `pathname` is the section itself or any page inside it. */
export const sectionHasPath = (section, pathname) =>
  basePath(section.href || '') === pathname ||
  !!section.items?.some(([, href]) => basePath(href) === pathname)
