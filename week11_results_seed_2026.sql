-- Fantasy Chatroom 2026-27 Week 11 results.
-- Inserts the Week 11 matchups (with final scores) and sets each team's
-- record/points through Week 11 on the teams table. Power Rankings, the
-- LJ Index and the bye-week analysis all compute live from matchups + teams.
--
-- Safe to re-run. The ESPN sync creates the current week's matchups mid-week
-- with partial scores and no league_id, so this script (0) repairs league_id on
-- any existing Week 11 row, (1) inserts the pairs that don't exist yet (either
-- home/away orientation counts as existing), (1b) overwrites the scores on the
-- ones that do, and (2) sets each team's absolute through-Week-11 totals.
-- league_id always comes from the home team's own row, never a managers subquery.

-- 0. Repair league_id on any Week 11 row the sync (or an earlier run) created
update matchups m set league_id = ht.league_id
from teams ht, (select id from seasons where year = 2026) s
where m.home_team_id = ht.id and m.season_id = s.id and m.week = 11
  and (m.league_id is distinct from ht.league_id);

-- 1. Matchups (home/away per the league's fixed schedule)
insert into matchups (season_id, week, home_team_id, away_team_id, home_score, away_score, league_id)
select s.id, 11, ht.id, at.id, v.home_score, v.away_score, ht.league_id
from (values
  ('John', 'Reid', 156.16, 107.56),
  ('Dan', 'Braden', 138.54, 116.80),
  ('Caden', 'Mamby/Tenner', 102.76, 108.02),
  ('Wally', 'Freed', 136.80, 113.66),
  ('JM/Cameron', 'Big E', 101.58, 116.04)
) as v(home_manager, away_manager, home_score, away_score)
join managers hm on hm.name = v.home_manager
join managers am on am.name = v.away_manager
cross join (select id from seasons where year = 2026) s
join teams ht on ht.season_id = s.id and ht.manager_id = hm.id
join teams at on at.season_id = s.id and at.manager_id = am.id
where not exists (
  select 1 from matchups m2
  where m2.season_id = s.id and m2.week = 11
    and ((m2.home_team_id = ht.id and m2.away_team_id = at.id)
      or (m2.home_team_id = at.id and m2.away_team_id = ht.id))
);

-- 1b. Overwrite the scores on Week 11 rows that already exist (the sync's
-- partial mid-week scores), whichever way round home/away was stored.
update matchups m set
  home_score = case when m.home_team_id = ht.id then v.home_score else v.away_score end,
  away_score = case when m.home_team_id = ht.id then v.away_score else v.home_score end
from (values
  ('John', 'Reid', 156.16, 107.56),
  ('Dan', 'Braden', 138.54, 116.80),
  ('Caden', 'Mamby/Tenner', 102.76, 108.02),
  ('Wally', 'Freed', 136.80, 113.66),
  ('JM/Cameron', 'Big E', 101.58, 116.04)
) as v(home_manager, away_manager, home_score, away_score)
join managers hm on hm.name = v.home_manager
join managers am on am.name = v.away_manager
cross join (select id from seasons where year = 2026) s
join teams ht on ht.season_id = s.id and ht.manager_id = hm.id
join teams at on at.season_id = s.id and at.manager_id = am.id
where m.season_id = s.id and m.week = 11
  and ((m.home_team_id = ht.id and m.away_team_id = at.id)
    or (m.home_team_id = at.id and m.away_team_id = ht.id));

-- 2. Team records/points through Week 11 (Week 10 totals + Week 11 result)
update teams t set
  wins = v.wins,
  losses = v.losses,
  points_for = v.points_for,
  points_against = v.points_against
from (values
  ('Dan', 8, 3, 1458.24, 1270.54),
  ('Braden', 7, 4, 1446.96, 1337.50),
  ('John', 8, 3, 1405.78, 1340.68),
  ('Reid', 3, 8, 1285.10, 1519.28),
  ('Caden', 7, 4, 1434.28, 1218.62),
  ('Mamby/Tenner', 4, 7, 1340.12, 1430.72),
  ('Wally', 4, 7, 1140.52, 1410.52),
  ('Freed', 6, 5, 1412.62, 1482.74),
  ('JM/Cameron', 2, 9, 1315.40, 1370.44),
  ('Big E', 6, 5, 1422.48, 1280.46)
) as v(manager_name, wins, losses, points_for, points_against)
join managers m on m.name = v.manager_name
join seasons s on s.year = 2026
where t.manager_id = m.id and t.season_id = s.id;

-- 3. Team names as ESPN has them now (Waddle Waddle became Team Toot; the
-- database still had the pre-season names for a couple of teams)
update teams t set team_name = v.team_name
from (values
  ('Wally', 'Team Wal'),
  ('Mamby/Tenner', 'Team Tenner n Mamby'),
  ('Big E', 'Run achane on her'),
  ('Freed', 'Team Toot'),
  ('John', 'Team Ittounas'),
  ('Braden', 'Kittle and Friends'),
  ('Caden', 'Greg''s Gang'),
  ('Reid', 'Team Rats'),
  ('JM/Cameron', 'UNITED FRONT'),
  ('Dan', 'The Dans')
) as v(manager_name, team_name)
join managers m on m.name = v.manager_name
join seasons s on s.year = 2026
where t.manager_id = m.id and t.season_id = s.id;
