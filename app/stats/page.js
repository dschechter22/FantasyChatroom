'use client'
import Nav from '../../components/Nav'
import { useLayout } from '../../hooks/useLayout'

export default function StatsPage() {
  const { d, effectiveMobile, bg, text, muted, border, cardBg, gold, blue, green, red } = useLayout()

  const Section = ({ id, title, color, children }) => (
    <div id={id} style={{ marginBottom: '48px', scrollMarginTop: '90px' }}>
      <h2 style={{ fontFamily: "'Playfair Display', serif", fontSize: effectiveMobile ? '22px' : '28px', fontWeight: '400', color: text, marginBottom: '20px', paddingBottom: '12px', borderBottom: `2px solid ${color || border}` }}>
        {title}
      </h2>
      {children}
    </div>
  )

  const Metric = ({ name, tagline, formula, inputs, notes }) => (
    <div style={{ background: cardBg, padding: effectiveMobile ? '16px' : '24px', marginBottom: '1px', borderLeft: `3px solid ${border}` }}>
      <div style={{ marginBottom: '10px' }}>
        <span style={{ fontFamily: "'Playfair Display', serif", fontSize: effectiveMobile ? '16px' : '20px', color: text }}>{name}</span>
        {tagline && <span style={{ fontSize: '12px', color: muted, marginLeft: '12px' }}>{tagline}</span>}
      </div>
      {formula && (
        <div style={{ background: d ? '#2b3242' : '#e4e0d8', padding: '12px 16px', fontFamily: 'monospace', fontSize: effectiveMobile ? '11px' : '13px', color: text, marginBottom: '12px', lineHeight: 1.6, overflowX: 'auto', whiteSpace: 'pre' }}>
          {formula}
        </div>
      )}
      {inputs && (
        <div style={{ marginBottom: '10px' }}>
          {inputs.map(([label, desc]) => (
            <div key={label} style={{ display: 'flex', gap: '12px', padding: '6px 0', borderBottom: `1px solid ${border}`, flexWrap: 'wrap' }}>
              <span style={{ fontSize: '12px', color: gold, minWidth: '140px', flexShrink: 0, fontFamily: 'monospace' }}>{label}</span>
              <span style={{ fontSize: '12px', color: muted, flex: 1 }}>{desc}</span>
            </div>
          ))}
        </div>
      )}
      {notes && <p style={{ fontSize: '12px', color: muted, lineHeight: 1.6, marginTop: '8px' }}>{notes}</p>}
    </div>
  )

  const Example = ({ title, setup, steps, result }) => (
    <div style={{ background: cardBg, padding: effectiveMobile ? '16px' : '24px', marginBottom: '1px', borderLeft: `3px solid ${border}` }}>
      <div style={{ fontFamily: "'Playfair Display', serif", fontSize: effectiveMobile ? '16px' : '18px', color: text, marginBottom: '8px' }}>{title}</div>
      <p style={{ fontSize: '12px', color: muted, lineHeight: 1.6, marginBottom: '8px' }}>{setup}</p>
      <ol style={{ fontSize: '12px', color: text, lineHeight: 1.7, paddingLeft: '18px', marginBottom: '8px' }}>
        {steps.map(s => <li key={s}>{s}</li>)}
      </ol>
      <div style={{ fontSize: '12px', color: gold, fontWeight: '600' }}>{result}</div>
    </div>
  )

  return (
    <div style={{ background: bg, minHeight: '100vh', color: text, fontFamily: "'Inter', sans-serif" }}>
      <Nav />
      <div style={{ maxWidth: '860px', margin: '0 auto', padding: effectiveMobile ? '90px 16px 60px' : '120px 24px 80px' }}>

        <h1 style={{ fontFamily: "'Playfair Display', serif", fontSize: effectiveMobile ? '36px' : 'clamp(40px, 6vw, 72px)', fontWeight: '400', marginBottom: '8px', letterSpacing: '-0.02em' }}>
          Stats
        </h1>
        <p style={{ color: muted, fontSize: '12px', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: '48px' }}>
          How every metric on this site is calculated
        </p>

        <Section id="tiebreakers" title="Playoff Seeding & Tiebreakers" color={green}>
          <Metric
            name="How seeds are set"
            tagline="ESPN's default for head-to-head points leagues"
            inputs={[
              ['Record', 'Teams are ranked by regular season record first. Tiebreakers only apply to teams with identical records.'],
              ['Playoff field', '6 teams make the playoffs. Seeds 1 and 2 get a first-round bye.'],
              ['Standings marks', 'y = clinched a playoff berth. z = clinched a first-round bye.'],
            ]}
          />
          <Metric
            name="Tiebreakers, in order"
            tagline="Move down only if the step above does not settle it"
            inputs={[
              ['1. Head-to-head', 'Best record in games among the tied teams. Only used if every tied team has played every other tied team the same number of times. Otherwise skip to step 2.'],
              ['2. Points For', 'Most total points scored in the regular season.'],
              ['3. Division record', 'Skipped here, since the league has no divisions.'],
              ['4. Points Against', 'The team with more points scored against it ranks higher.'],
              ['5. Coin flip', 'A virtual coin flip by ESPN.'],
            ]}
            notes="Steps 4 and 5 would only matter if two teams had exactly the same Points For, so the standings and clinch scenarios on this site stop at Points For."
          />
          <Metric
            name="Three or more teams tied"
            tagline="One seed at a time"
            inputs={[
              ['Seed one team', 'Run the tiebreakers on the whole group to find the one team that gets the highest open seed.'],
              ['Start over', 'The teams still tied go back to step 1 (head-to-head) with the seeded team removed.'],
              ['Equal meetings', 'Weeks 10-14 repeat weeks 1-5, so some pairs play twice and others once. That is when head-to-head gets skipped for a group.'],
              ['No sweep rule', "ESPN's article gives no exception for a team that beat (or lost to) everyone else in the group when meetings are unequal."],
            ]}
          />

          <Example
            title="Example 1: two teams, one has the head-to-head edge"
            setup="Team A and Team B are both 8-6. A beat B in their only meeting. B has scored 100 more points."
            steps={['Head-to-head: A is 1-0 against B.']}
            result="A gets the higher seed. Points For never comes into it."
          />
          <Example
            title="Example 2: two teams split their games"
            setup="Team A and Team B are both 8-6. They played twice and each won once. A has 1,810 points, B has 1,795."
            steps={['Head-to-head: 1-1, so it does not settle the tie.', 'Points For: A has more.']}
            result="A gets the higher seed."
          />
          <Example
            title="Example 3: three teams, equal meetings"
            setup="A, B and C are all 8-6 and each pair played once. A beat B and C. B beat C."
            steps={['Everyone met the same number of times, so head-to-head counts: A is 2-0, B is 1-1, C is 0-2.', 'A is seeded. B and C start over: B beat C.']}
            result="Order: A, B, C."
          />
          <Example
            title="Example 4: three teams, everyone 1-1"
            setup="All 8-6, each pair played once. A beat B, B beat C, C beat A. Points For: C 1,850, B 1,820, A 1,780."
            steps={['Head-to-head: all three are 1-1.', 'Points For: C has the most and is seeded first.', 'A and B start over at head-to-head: A beat B.']}
            result="Order: C, A, B. A finishes above B despite scoring fewer points."
          />
          <Example
            title="Example 5: three teams, unequal meetings"
            setup="All 8-6. A played B twice and won both, and played C once and won. B and C played once. Points For: C 1,850, B 1,820, A 1,780."
            steps={['The pairs did not all meet the same number of times, so head-to-head is skipped, even though A is 3-0 against the group.', 'Points For: C is seeded first.', 'A and B start over at head-to-head: A is 2-0 against B.']}
            result="Order: C, A, B."
          />
          <Metric
            name="Tied playoff game"
            notes="If a playoff matchup ends in a tie, the higher seed advances."
          />
          <p style={{ fontSize: '11px', color: muted, marginTop: '12px', lineHeight: 1.6 }}>
            Source: <a href="https://support.espn.com/hc/en-us/articles/360058038711" target="_blank" rel="noreferrer" style={{ color: blue }}>ESPN: H2H Points League Playoff Seeding, How Tiebreakers Work</a>
          </p>
        </Section>

        <Section title="Power Score" color={gold}>
          <Metric
            name="Power Score"
            tagline="How dominant a team was over its regular season, on one all-time scale"
            formula={`Step 1. Compare each team to its own league that season
  PPG_rel    = team PPG    / league average PPG
  Median_rel = team median / league average median
  AllPlay    = all-play win %

Step 2. Season-length adjustment (n = games played)
  keep       = n / (n + 16)
  PPG_adj    = 1   + (PPG_rel    - 1)   × keep
  Median_adj = 1   + (Median_rel - 1)   × keep
  AllPlay_adj = 0.5 + (AllPlay   - 0.5) × keep

Step 3. Weighted score
  Raw = ( PPG_adj     / best_PPG_adj     × 100 × 4
        + Median_adj  / best_Median_adj  × 100 × 2
        + AllPlay_adj / best_AllPlay_adj × 100 × 2 ) / 8

Step 4. All-time scale
  PowerScore = 50 + 15 × (Raw - average Raw) / SD of Raw`}
            inputs={[
              ['PPG / median vs league', 'Points per game and median score divided by that season\'s league average, so a high-scoring year and a low-scoring year compare fairly'],
              ['All-play win %', 'Share of the rest of the league a team outscored each week, averaged over the season (see below)'],
              ['16 games', 'Each stat is pulled toward league average as if the team had also played 16 average games. Measured from league history: weekly scores swing about 20% while real team-to-team differences are about 5%. A 10-game season keeps 38% of its edge, a 14-game season 47%'],
              ['best_X', 'The best adjusted value of that stat by any team-season in league history'],
              ['average / SD of Raw', 'Average and standard deviation of Raw across every team-season in league history, the current season included'],
            ]}
            notes="Win % is not part of Power Score: who you happened to play is luck, and all-play already measures how often a team would have won. 50 is an average team-season in league history and every 15 points is one standard deviation, so about two in three seasons land between 35 and 65 and only a handful ever clear 80. There is no ceiling or floor, and no single great or awful season sets the scale for everyone else. A score within a season compares directly with any other season. Mid-season and week-by-week scores use the same scale, with the adjustment pulling short samples harder toward average."
          />
        </Section>

        <Section title="Luck" color={green}>
          <Metric
            name="Luck"
            tagline="Wins above or below expectation"
            formula={`Luck = ActualWins - ExpectedWins

ExpectedWins = Σ (AllPlayWinRate per week)`}
            inputs={[
              ['ActualWins', 'Real wins recorded in the regular season standings'],
              ['ExpectedWins', 'Sum of all-play win rate across all weeks -- how many wins a team "deserved" based on scoring'],
              ['AllPlayWinRate', 'In a given week: (number of teams you would have beaten) / (total teams - 1)'],
            ]}
            notes="A positive Luck score means the team won more games than their scoring deserved. A negative Luck score means they were good but got unlucky with scheduling. For example, a team that scores above the median every week but keeps facing the one team that scores higher will have negative luck. Luck is always relative to the league average that season."
          />
          <Metric
            name="All-Play Win %"
            tagline="How you would do against every team every week"
            formula={`AllPlayWin% = Average of weekly all-play win rates

Weekly rate = (teams beaten that week) / (total teams - 1)`}
            notes="All-play win rate is the purest measure of team strength because it removes schedule luck entirely. A team that scores above the median 12 out of 14 weeks has a high all-play rate regardless of their actual record. Used as an input to both Power Score and Luck."
          />
        </Section>

        <Section title="LJ Index" color={blue}>
          <Metric
            name="LJ Index"
            tagline="Luck vs skill scatter plot"
            formula={`X axis = All-Play Win% relative to league average
Y axis = Luck (winning % over expected) relative to league average
Bubble size = Power Score`}
            inputs={[
              ['X > 0', 'Above-average all-play performance -- team is genuinely strong'],
              ['X < 0', 'Below-average all-play performance -- team is weak relative to league'],
              ['Y > 0', 'Won more games than scoring deserved -- lucky schedule'],
              ['Y < 0', 'Won fewer games than scoring deserved -- unlucky schedule'],
            ]}
            notes="Both axes are centered at zero (league average). The four quadrants tell the story: top-right is good and lucky, bottom-right is good but unlucky, top-left is lucky but not actually strong, bottom-left is bad and unlucky. The all-time view aggregates data across multiple seasons, giving each manager a career position on the chart."
          />
        </Section>

        <Section title="Rivalry Score" color={red}>
          <Metric
            name="Rivalry Score"
            tagline="How intense is this matchup?"
            formula={`RivalryScore = (StatsScore × 0.60) + (InterpersonalScore × 0.40)

StatsScore = (
  Closeness    × 0.35 +
  Volume       × 0.25 +
  AvgMargin    × 0.25 +
  PlayoffMeets × 0.15
)`}
            inputs={[
              ['Closeness', '1 minus the ratio of win differential to total games. A 10-10 record = 1.0, a 18-2 record ≈ 0.2'],
              ['Volume', 'Total games played, normalized to a max of ~20 games'],
              ['AvgMargin', 'Inverse of average point margin -- tighter games score higher, normalized to 50 pts max'],
              ['PlayoffMeets', 'Number of playoff matchups between the two managers, normalized to 3 meetings'],
              ['InterpersonalScore', '1 if either manager named the other as a rival, 0 otherwise'],
            ]}
            notes="The rivalry score is on a 0-100 scale. A pure stats rivalry with no interpersonal history maxes out at 60. A named rivalry with no head-to-head history scores 40. Most top rivalries combine both. The score determines the ordering on the rivalry page and each manager's top 3 rivals."
          />
        </Section>

        <Section title="Career Power Rank" color={gold}>
          <Metric
            name="Career Power Rank"
            tagline="All-time manager ranking"
            formula={`CareerScore = (NormAvgPowerScore × 0.50) + (NormChampionships × 0.50)

Normalized = (value - min) / (max - min)`}
            inputs={[
              ['NormAvgPowerScore', 'Career average Power Score, normalized against the best and worst career averages in the league'],
              ['NormChampionships', 'Championship count, normalized against the manager with the most rings'],
            ]}
            notes="Career rank gives equal weight to sustained excellence (power score) and winning when it counts (championships). A manager who wins 3 rings but plays inconsistently will rank similarly to a manager who plays at an elite level every season but never wins. Both are considered equally valid paths to the top."
          />
        </Section>

        <Section title="Draft" color={blue}>
          <Metric
            name="Pick Grade  (A+ → F)"
            tagline="Per-pick grade based on where a player finished vs where they were drafted"
            formula={`delta = fptsRank − draftPosRank

  negative delta  →  outperformed draft slot  (good)
  positive delta  →  underperformed draft slot (bad)`}
            inputs={[
              ['fptsRank', 'Where this player finished in half-PPR scoring at their position that season (WR12 = 12th-best WR)'],
              ['draftPosRank', 'Where this player was drafted positionally across the whole league (WR3 = 3rd WR off the board)'],
              ['delta', 'fptsRank − draftPosRank. A pick drafted WR3 who finishes as WR1 has delta = −2 (great). A WR1 pick who finishes WR18 has delta = +17 (bust).'],
            ]}
            notes="Thresholds are tighter in early rounds because those picks carry higher expectations. A delta of 0 in round 1 (you got exactly what the market expected) grades B+. The same delta in round 10 grades A. Picks without fpts data — injured players, guys who were cut, anyone missing from PFR records — are treated as scoring 0 actual points and grade F or D in early rounds."
          />

          {/* Grade threshold table */}
          <div style={{ background: cardBg, padding: effectiveMobile ? '16px' : '24px', marginBottom: '1px', borderLeft: `3px solid ${blue}` }}>
            <div style={{ fontFamily: "'Playfair Display', serif", fontSize: effectiveMobile ? '16px' : '20px', color: text, marginBottom: '16px' }}>Grade Thresholds by Round</div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: '12px' }}>
                <thead>
                  <tr style={{ background: d ? '#2b3242' : '#e4e0d8' }}>
                    <th style={{ padding: '8px 12px', textAlign: 'left', color: muted, fontWeight: '600', letterSpacing: '0.08em', fontSize: '10px', textTransform: 'uppercase', borderBottom: `1px solid ${border}` }}>Grade</th>
                    <th style={{ padding: '8px 12px', textAlign: 'center', color: muted, fontWeight: '600', letterSpacing: '0.08em', fontSize: '10px', textTransform: 'uppercase', borderBottom: `1px solid ${border}` }}>Rds 1–4 (delta ≤)</th>
                    <th style={{ padding: '8px 12px', textAlign: 'center', color: muted, fontWeight: '600', letterSpacing: '0.08em', fontSize: '10px', textTransform: 'uppercase', borderBottom: `1px solid ${border}` }}>Rds 5–9 (delta ≤)</th>
                    <th style={{ padding: '8px 12px', textAlign: 'center', color: muted, fontWeight: '600', letterSpacing: '0.08em', fontSize: '10px', textTransform: 'uppercase', borderBottom: `1px solid ${border}` }}>Rd 10+ (delta ≤)</th>
                    <th style={{ padding: '8px 12px', textAlign: 'left', color: muted, fontWeight: '600', letterSpacing: '0.08em', fontSize: '10px', textTransform: 'uppercase', borderBottom: `1px solid ${border}` }}>Meaning</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ['A+', '−3', '−2', '−5', green, 'Significantly outperformed slot — elite find'],
                    ['A',  '0',  '−1', '−3', green, 'Outperformed or matched at the top — clear hit'],
                    ['B+', '1',  '0',  '−1', green, 'Slightly outperformed — solid pick'],
                    ['B−', '2',  '1',  '0',  green, 'Matched expectation — acceptable'],
                    ['C+', '5',  '3',  '2',  muted, 'Minor miss — got most of the value'],
                    ['C−', '8',  '5',  '3',  muted, 'Meaningful miss — below expectations'],
                    ['D+', '11', '7',  '6',  red,   'Significant underperformance'],
                    ['D−', '15', '10', '9',  red,   'Near-bust — little value relative to slot'],
                    ['F',  '16+','11+','10+', red,   'Bust — did not contribute at their draft cost'],
                  ].map(([grade, r4, r9, r10, color, meaning], i) => (
                    <tr key={grade} style={{ background: i % 2 === 0 ? 'transparent' : (d ? '#0d0d0d' : '#f0ede6') }}>
                      <td style={{ padding: '8px 12px', fontFamily: "'Playfair Display', serif", fontSize: '16px', fontWeight: '700', color }}>{grade}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', color: text, fontFamily: 'monospace' }}>{r4}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', color: text, fontFamily: 'monospace' }}>{r9}</td>
                      <td style={{ padding: '8px 12px', textAlign: 'center', color: text, fontFamily: 'monospace' }}>{r10}</td>
                      <td style={{ padding: '8px 12px', color: muted }}>{meaning}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p style={{ fontSize: '11px', color: muted, marginTop: '12px', lineHeight: 1.6 }}>
              B− or better = "hit." A+ through B− count toward a manager's hit rate. Note: grades in rounds 10+ are easier to achieve because the expectation bar is lower — even a modest contributor can beat their slot.
            </p>
          </div>

          <Metric
            name="Pts vs Slot  (rawValue)"
            tagline="Actual fantasy points minus the expected fantasy points at that draft slot"
            formula={`rawValue = fpts − expectedFpts

expectedFpts = season fpts of whoever finished at the same
               positional rank as your pick was drafted`}
            inputs={[
              ['fpts', 'Half-PPR fantasy points for the full season, sourced from Pro Football Reference'],
              ['expectedFpts', 'If you drafted the 3rd WR in the league, expectedFpts = the half-PPR total of whoever actually finished as WR3 that year'],
              ['Pool cap', 'Top 70 RB/WR by fpts; top 32 QB/TE by fpts. Picks beyond the cap are evaluated against the last pool value.'],
              ['Null fpts', 'If no fpts data exists (injured, cut, not in PFR), the pick is treated as scoring 0. rawValue = 0 − expectedFpts.'],
            ]}
            notes="A positive rawValue means the player outscored what a pick at their slot should have produced. This is the foundational metric underlying most draft intelligence stats on the site. It is capped to prevent fringe players from dominating the pool."
          />

          <Metric
            name="Draft Grade  (per-draft or career)"
            tagline="Aggregate grade across an entire draft or a manager's career — same A+ → F scale"
            formula={`valueScore  = z-score of rawValue (across all picks, all seasons)
Draft Grade = gradeLabel( avg valueScore for all picks in draft )`}
            inputs={[
              ['valueScore', 'rawValue normalized to a bell curve. 0 = exactly league average. +1 = one standard deviation above average.'],
              ['avg valueScore', 'Average valueScore across all graded picks in a single draft or across a manager\'s career'],
            ]}
            notes="Z-scoring makes draft grades comparable across seasons with different scoring environments. A 2019 draft and a 2023 draft are graded on the same relative scale regardless of how fantasy scores changed."
          />

          <Metric
            name="Hit Rate"
            tagline="Percentage of picks graded B− or better"
            formula={`Hit = grade is A+, A, B+, or B−
Hit Rate = Hits ÷ Total graded picks`}
            notes="A hit means the pick at least matched its slot's expectation. Hit rate rewards consistency — a manager who finds solid contributors throughout the draft will outscore one who lands one star and busts everything else."
          />

          <Metric
            name="Blended Value Score"
            tagline="Used in Position ROI and Positional Value Cliff — corrects for round bias"
            formula={`BlendedScore = 0.5 × z(rawValue) + 0.5 × z(fpts)

z(rawValue)  captures efficiency vs slot expectation
z(fpts)      captures absolute fantasy impact`}
            notes="Pure rawValue is biased by round: early picks look worse because busts are costly against a high expectation, and late picks look better because any contribution beats a near-zero floor. The blended score corrects this — a round-12 player who scores 200 pts gets credit for real impact even if they only barely beat their slot. Both components are z-scored so they're on the same scale before averaging."
          />

          <Metric
            name="Strategy Tags"
            tagline="Draft archetype labels based on positional distribution in the first 4–5 rounds"
            inputs={[
              ['Zero RB', 'Fewer than 2 RBs in rounds 1–5, no Hero RB — leaning away from the position early'],
              ['Zero WR', 'Fewer than 2 WRs in rounds 1–5, no Hero WR'],
              ['Early RBs', '3 or more RBs drafted in rounds 1–4'],
              ['Early WRs', '3 or more WRs drafted in rounds 1–4'],
              ['Hero RB', 'RB drafted in round 1, but only 1 total RB in rounds 1–5 — bet big on one player'],
              ['Hero WR', 'WR drafted in round 1, but only 1 total WR in rounds 1–5'],
              ['Balanced', 'At least 2 RBs and 2 WRs in rounds 1–4, no single-position lean — mutually exclusive with RB/WR tags'],
              ['Early QB', 'First QB drafted in rounds 1–4'],
              ['Late QB', 'First QB not drafted until round 10 or later'],
              ['Early TE', 'First TE drafted in rounds 1–4'],
              ['Late TE', 'First TE not drafted until round 10 or later'],
            ]}
            notes="A draft can have multiple tags. Hero RB/WR takes precedence over Early/Zero tags for that position. QB and TE tags are evaluated independently from the RB/WR tags."
          />

          <Metric
            name="Carry Rate"
            tagline="What % of a team's season scoring came from their top 3 drafted players"
            formula={`CarryRate = fpts(top-3 picks by season score) ÷ total team fpts
Career carry rate = average CarryRate across all seasons`}
            notes="High carry rate (>55%) means the roster was star-dependent — great if those players hit, risky if they bust. Low carry rate (<45%) suggests the team built depth rather than relying on stars. Carry rate reflects the result of the draft, not the intent."
          />

          <Metric
            name="Sleeper Pick"
            tagline="A late-round pick that finished top 12 at their position"
            formula={`Sleeper = drafted in round 8 or later
          AND finished top-12 at position (fptsRank ≤ 12)`}
            notes="Sleepers are the best-case late-round outcome — real value the rest of the league missed at the draft table. Sleeper rate measures how often a manager finds these relative to their total late-round skill-position picks."
          />

          <Metric
            name="QB–WR Stack ROI"
            tagline="Whether pairing a QB and WR from the same NFL team in a draft improves overall draft results"
            formula={`Stack = a draft that contains both a QB and a WR
        from the same NFL team
Stack ROI = avg blended score of stacked drafts
          − avg blended score of unstacked drafts`}
            notes="Stacking exploits real-game target share: a QB and their top WR benefit from the same big game. Positive stack ROI means stacked drafts historically outperform in this league. Negative means no advantage — or that the commitment cost more than it returned."
          />
        </Section>

        <Section title="Other Stats" color={muted}>
          <Metric
            name="Points For (PF) / Points Against (PA)"
            tagline="Raw scoring totals"
            formula="PF = Sum of all scores in regular season games\nPA = Sum of all opponent scores in regular season games\nDiff = PF - PA\nPPG Diff = Diff / Games played"
            notes="All point totals on this site are regular season only unless explicitly noted. Playoff games and Mol Bowl games are excluded from career and season totals."
          />
          <Metric
            name="Win %"
            formula="Win% = Wins / (Wins + Losses)"
            notes="Ties are excluded from win percentage calculations. Playoff games are excluded unless the toggle is enabled."
          />
          <Metric
            name="Mol Bowl"
            tagline="The consolation bracket final"
            formula="The Mol Bowl is the final game of the consolation bracket -- played between the two teams that lost their first two playoff games. The loser of the Mol Bowl finishes last."
            notes="Mol Bowl games are tracked separately from the winner's bracket and are excluded from power score, luck, and all-play calculations. On the H2H page, Mol Bowl games are labeled separately from playoff games."
          />
        </Section>

      </div>
    </div>
  )
}
