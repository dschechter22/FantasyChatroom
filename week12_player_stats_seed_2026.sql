-- Fantasy Chatroom 2026-27 Week 12 individual player fantasy points and roster.
-- Companion to week12_results_seed_2026.sql. Same fields /api/espn-sync writes:
--   stats.actual[12]  -- real fantasy points scored
--   stats.started[12] -- true for a starting slot, false for bench/IR
--   stats.proj[12]    -- ESPN's pre-game projection
--   stats.teamId[12]  -- which team owned the player in Week 12 (roster snapshot)
--
-- Rosters come straight from the Week 12 box scores: players new to a team get
-- teamId[12] and their team_id moved there; players who left a team simply have
-- no Week 12 snapshot. New pickups are added to players / roster_entries first.
-- league_id is taken from the team row, never a managers subquery.
--
-- Bye-week players (*BYE* on the box score) get no actual/proj for Week 12: no
-- game was played, and a 0 would drag down their season average and the
-- bye-week analysis. They are still on the roster and still bench.
--
-- Safe to re-run: every write sets the same absolute Week 12 values and never
-- touches any other week.

-- 1. Players not in the players table yet
insert into players (name, position)
select v.name, v.position from (values
  ('Justice Hill', 'RB'),
  ('Will Shipley', 'RB'),
  ('Jason Sanders', 'K'),
  ('Deshaun Watson', 'QB'),
  ('Mike Gesicki', 'TE'),
  ('Josh Cameron', 'WR'),
  ('Brian Thomas Jr.', 'WR'),
  ('Tommy Tremble', 'TE'),
  ('Andre Szmyt', 'K'),
  ('Drew Stevens', 'K')
) as v(name, position)
where not exists (
  select 1 from players p where regexp_replace(lower(p.name), '[^a-z0-9]', '', 'g') = regexp_replace(lower(v.name), '[^a-z0-9]', '', 'g')
);

-- 2. Week 12 box scores (166 rows)
create table if not exists week_box_2026 (
  week integer not null,
  manager_name text not null,
  player_name text not null,
  proj numeric,
  actual numeric,
  started boolean not null
);
delete from week_box_2026 where week = 12;
insert into week_box_2026 (week, manager_name, player_name, proj, actual, started)
select 12, v.manager_name, v.player_name, v.proj, v.actual, v.started
from (values
  ('Dan','Caleb Williams',16.6,25.8,true),
  ('Dan','Emmett Johnson',21.1,20.1,true),
  ('Dan','Jonah Coleman',16.8,12.7,true),
  ('Dan','Amon-Ra St. Brown',16.6,21.6,true),
  ('Dan','Matthew Golden',14.8,4.9,true),
  ('Dan','Colston Loveland',9.4,-1.0,true),
  ('Dan','Luther Burden III',12.0,7.0,true),
  ('Dan','Malik Nabers',15.3,10.7,true),
  ('Dan','Brandon Aubrey',11.2,9.9,true),
  ('Dan','Germie Bernard',5.8,6.8,false),
  ('Dan','Dalton Kincaid',7.4,2.8,false),
  ('Dan','Harold Fannin Jr.',10.6,9.4,false),
  ('Dan','Kirk Cousins',17.6,9.74,false),
  ('Dan','Kaleb Johnson',5.9,4.2,false),
  ('Dan','Justice Hill',9.1,16.0,false),
  ('Dan','Konata Mumpfield',7.8,10.9,false),
  ('Dan','Kenneth Walker III',0.0,0.0,false),

  ('Freed','Patrick Mahomes',17.7,7.66,true),
  ('Freed','Blake Corum',15.4,32.0,true),
  ('Freed','Saquon Barkley',15.9,0.7,true),
  ('Freed','Christian Watson',12.4,16.0,true),
  ('Freed','KC Concepcion',11.8,9.8,true),
  ('Freed','Tommy Tremble',5.2,1.0,true),
  ('Freed','Derrick Henry',15.8,10.6,true),
  ('Freed','Chimere Dike',11.6,10.9,true),
  ('Freed','Cameron Dicker',9.5,3.8,true),
  ('Freed','Brock Bowers',0.0,0.0,false),
  ('Freed','Jaylen Waddle',9.0,9.3,false),
  ('Freed','Rashee Rice',9.8,3.4,false),
  ('Freed','Rachaad White',1.7,2.6,false),
  ('Freed','Corey Kiner',10.1,5.8,false),
  ('Freed','Samaje Perine',9.5,8.4,false),
  ('Freed','Brian Thomas Jr.',11.4,1.2,false),
  ('Freed','Bhayshul Tuten',0.0,0.0,false),

  ('Braden','Joe Burrow',22.8,20.64,true),
  ('Braden','Christian McCaffrey',18.6,20.1,true),
  ('Braden','Kyren Williams',18.0,16.0,true),
  ('Braden','Justin Jefferson',19.0,13.9,true),
  ('Braden','Josh Downs',7.5,2.3,true),
  ('Braden','George Kittle',11.3,13.5,true),
  ('Braden','Zay Flowers',13.4,21.0,true),
  ('Braden','Tetairoa McMillan',12.6,13.2,true),
  ('Braden','Cam Little',13.1,16.3,true),
  ('Braden','Tyler Warren',6.7,11.3,false),
  ('Braden','Xavier Worthy',6.1,0.0,false),
  ('Braden','Tyler Shough',14.2,14.22,false),
  ('Braden','Alvin Kamara',6.0,2.3,false),
  ('Braden','Jordan Love',12.4,9.12,false),
  ('Braden','Chase McLaughlin',9.8,1.0,false),
  ('Braden','Josh Cameron',12.3,9.8,false),

  ('Reid','Jayden Daniels',23.0,8.1,true),
  ('Reid','Travis Etienne Jr.',11.7,11.4,true),
  ('Reid','Jaylen Warren',15.5,6.1,true),
  ('Reid','Jaxon Smith-Njigba',19.6,25.3,true),
  ('Reid','Tee Higgins',0.0,0.0,true),
  ('Reid','Sam LaPorta',10.1,13.9,true),
  ('Reid','Mike Evans',12.3,5.4,true),
  ('Reid','Chris Rodriguez Jr.',17.9,23.3,true),
  ('Reid','Harrison Butker',7.6,2.6,true),
  ('Reid','Ladd McConkey',10.9,5.8,false),
  ('Reid','Dallas Goedert',7.3,1.9,false),
  ('Reid','Tre Tucker',7.9,3.4,false),
  ('Reid','Bo Nix',13.2,1.96,false),
  ('Reid','Dylan Sampson',11.4,5.6,false),
  ('Reid','Will Shipley',5.9,5.1,false),
  ('Reid','Jalen Coker',8.5,27.7,false),
  ('Reid','Jonathon Brooks',0.0,0.0,false),

  ('John','C.J. Stroud',21.8,25.54,true),
  ('John','James Cook III',16.1,24.0,true),
  ('John','Breece Hall',14.5,2.8,true),
  ('John','CeeDee Lamb',19.2,19.9,true),
  ('John','DJ Moore',11.8,2.5,true),
  ('John','Trey McBride',12.7,17.7,true),
  ('John','David Montgomery',12.4,7.4,true),
  ('John','Deebo Samuel Sr.',11.6,14.9,true),
  ('John','Jason Sanders',10.8,11.9,true),
  ('John','DK Metcalf',9.2,11.6,false),
  ('John','Kyle Monangai',8.5,16.9,false),
  ('John','Woody Marks',9.0,7.3,false),
  ('John','Braelon Allen',9.2,8.4,false),
  ('John','Tyler Allgeier',8.8,20.1,false),
  ('John','Kyle Pitts Sr.',7.5,3.4,false),
  ('John','DeMario Douglas',8.2,3.5,false),

  ('Mamby/Tenner','Deshaun Watson',20.0,17.4,true),
  ('Mamby/Tenner','Bijan Robinson',19.2,29.8,true),
  ('Mamby/Tenner','D''Andre Swift',14.9,29.2,true),
  ('Mamby/Tenner','Nico Collins',14.5,15.2,true),
  ('Mamby/Tenner','Garrett Wilson',13.1,10.9,true),
  ('Mamby/Tenner','T.J. Hockenson',9.7,17.8,true),
  ('Mamby/Tenner','Tony Pollard',15.3,14.2,true),
  ('Mamby/Tenner','Jakobi Meyers',13.5,10.5,true),
  ('Mamby/Tenner','Ka''imi Fairbairn',10.2,18.1,true),
  ('Mamby/Tenner','A.J. Brown',0.0,0.0,false),
  ('Mamby/Tenner','Stefon Diggs',11.8,11.6,false),
  ('Mamby/Tenner','Aaron Jones Sr.',11.1,14.0,false),
  ('Mamby/Tenner','Brian Robinson Jr.',0.0,0.0,false),
  ('Mamby/Tenner','Khalil Shakir',8.3,5.8,false),
  ('Mamby/Tenner','Darren Waller',6.7,2.4,false),
  ('Mamby/Tenner','Cam Ward',12.5,26.92,false),
  ('Mamby/Tenner','RJ Harvey',0.0,0.0,false),

  ('Caden','Josh Allen',19.1,5.54,true),
  ('Caden','Ashton Jeanty',16.0,14.8,true),
  ('Caden','Bucky Irving',22.7,32.7,true),
  ('Caden','Ja''Marr Chase',22.1,2.5,true),
  ('Caden','Chris Olave',12.5,19.9,true),
  ('Caden','Mike Gesicki',8.9,2.1,true),
  ('Caden','Rhamondre Stevenson',13.8,44.0,true),
  ('Caden','Jacory Croskey-Merritt',12.7,16.2,true),
  ('Caden','Will Reichard',11.6,4.0,true),
  ('Caden','Jordan Mason',13.0,15.0,false),
  ('Caden','Mike Washington Jr.',8.6,2.4,false),
  ('Caden','Jared Goff',17.2,16.32,false),
  ('Caden','Omar Cooper Jr.',0.0,0.0,false),
  ('Caden','Caleb Douglas',10.1,7.4,false),
  ('Caden','Kenny Gainwell',9.4,4.8,false),
  ('Caden','Tank Dell',9.9,9.9,false),

  ('Big E','Trevor Lawrence',23.7,16.92,true),
  ('Big E','Jonathan Taylor',15.5,34.9,true),
  ('Big E','Chuba Hubbard',18.8,47.5,true),
  ('Big E','George Pickens',14.1,10.7,true),
  ('Big E','Emeka Egbuka',9.9,18.9,true),
  ('Big E','Isaiah Likely',11.2,4.0,true),
  ('Big E','Travis Kelce',10.5,10.6,true),
  ('Big E','Zach Charbonnet',12.6,9.5,true),
  ('Big E','Dominic Zvada',11.1,9.5,true),
  ('Big E','Rome Odunze',10.2,26.2,false),
  ('Big E','Parker Washington',0.0,0.0,false),
  ('Big E','Rico Dowdle',8.9,7.9,false),
  ('Big E','Chris Boswell',9.2,11.0,false),
  ('Big E','Devaughn Vele',6.9,11.2,false),
  ('Big E','Keenan Allen',5.2,2.3,false),
  ('Big E','Seth McGowan',0.0,0.0,false),
  ('Big E','Davante Adams',0.0,0.0,false),

  ('Wally','Dak Prescott',20.0,26.04,true),
  ('Wally','Chase Brown',16.5,3.5,true),
  ('Wally','Javonte Williams',18.6,34.8,true),
  ('Wally','DeVonta Smith',13.2,40.5,true),
  ('Wally','Jameson Williams',11.8,12.5,true),
  ('Wally','Tucker Kraft',7.9,1.9,true),
  ('Wally','Omarion Hampton',15.5,21.9,true),
  ('Wally','Antonio Williams',10.7,6.2,true),
  ('Wally','Andre Szmyt',10.1,9.4,true),
  ('Wally','Jadarian Price',9.2,4.4,false),
  ('Wally','Kaelon Black',7.1,0.6,false),
  ('Wally','Jordyn Tyson',8.8,6.3,false),
  ('Wally','Bryce Young',14.4,20.16,false),
  ('Wally','Denzel Boston',0.0,0.0,false),
  ('Wally','Tyler Bass',10.7,12.1,false),
  ('Wally','Pat Freiermuth',6.8,0.6,false),

  ('JM/Cameron','Fernando Mendoza',15.7,12.46,true),
  ('JM/Cameron','Jahmyr Gibbs',27.8,50.7,true),
  ('JM/Cameron','Cam Skattebo',18.9,7.8,true),
  ('JM/Cameron','Drake London',13.2,15.8,true),
  ('JM/Cameron','Carnell Tate',10.6,20.6,true),
  ('JM/Cameron','Chig Okonkwo',8.5,5.3,true),
  ('JM/Cameron','Quinshon Judkins',17.3,9.6,true),
  ('JM/Cameron','Ollie Gordon II',15.4,17.3,true),
  ('JM/Cameron','Drew Stevens',10.8,12.5,true),
  ('JM/Cameron','Jeremiyah Love',0.0,0.0,false),
  ('JM/Cameron','Marvin Harrison Jr.',7.9,16.3,false),
  ('JM/Cameron','Josh Jacobs',0.0,0.0,false),
  ('JM/Cameron','Brock Purdy',0.0,0.0,false),
  ('JM/Cameron','Makai Lemon',6.3,15.1,false),
  ('JM/Cameron','Adonai Mitchell',10.4,14.5,false),
  ('JM/Cameron','Ryan Flournoy',7.4,0.0,false),
  ('JM/Cameron','Lamar Jackson',0.0,0.0,false)
) as v(manager_name, player_name, proj, actual, started);

-- 3. Roster rows for players who don't have one yet
insert into roster_entries (player_id, team_id, season_id, league_id, stats)
select distinct on (regexp_replace(lower(w.player_name), '[^a-z0-9]', '', 'g')) p.id, t.id, s.id, t.league_id, '{}'::jsonb
from week_box_2026 w
join managers m on m.name = w.manager_name
cross join (select id from seasons where year = 2026) s
join teams t on t.manager_id = m.id and t.season_id = s.id
join players p on regexp_replace(lower(p.name), '[^a-z0-9]', '', 'g') = regexp_replace(lower(w.player_name), '[^a-z0-9]', '', 'g')
where w.week = 12
  and not exists (
    select 1 from roster_entries re
    join players p2 on p2.id = re.player_id
    where re.team_id in (select t.id from teams t join seasons s on s.id = t.season_id and s.year = 2026) and regexp_replace(lower(p2.name), '[^a-z0-9]', '', 'g') = regexp_replace(lower(w.player_name), '[^a-z0-9]', '', 'g')
  )
order by regexp_replace(lower(w.player_name), '[^a-z0-9]', '', 'g'), p.id;

-- 4. Week 12 stats + ownership snapshot, and point team_id at the current team
update roster_entries re
set team_id = t.id,
    stats = coalesce(re.stats, '{}'::jsonb) || jsonb_build_object(
      'teamId', coalesce(re.stats->'teamId', '{}'::jsonb) || jsonb_build_object('12', t.id::text),
      'started', coalesce(re.stats->'started', '{}'::jsonb) || jsonb_build_object('12', w.started),
      'actual', case when w.actual is null then coalesce(re.stats->'actual', '{}'::jsonb) - '12'
                     else coalesce(re.stats->'actual', '{}'::jsonb) || jsonb_build_object('12', w.actual) end,
      'proj', case when w.proj is null then coalesce(re.stats->'proj', '{}'::jsonb) - '12'
                   else coalesce(re.stats->'proj', '{}'::jsonb) || jsonb_build_object('12', w.proj) end
    )
from week_box_2026 w
join managers m on m.name = w.manager_name
join seasons s on s.year = 2026
join teams t on t.manager_id = m.id and t.season_id = s.id,
players pe
where w.week = 12
  and pe.id = re.player_id
  and regexp_replace(lower(pe.name), '[^a-z0-9]', '', 'g') = regexp_replace(lower(w.player_name), '[^a-z0-9]', '', 'g')
  and re.team_id in (select t.id from teams t join seasons s on s.id = t.season_id and s.year = 2026);

-- Check 1: players on each team's Week 12 roster by snapshot. Expect 16-17 per
-- team, identical to the ESPN box score (Braden, John, Caden and Wally have 16).
select m.name as manager, count(*) as wk11_roster
from teams t
join seasons s on s.id = t.season_id and s.year = 2026
join managers m on m.id = t.manager_id
join roster_entries re on re.stats->'teamId'->>'12' = t.id::text
group by m.name order by m.name;

-- Check 2: box-score rows that matched no roster_entries row (send me any).
select w.manager_name, w.player_name
from week_box_2026 w
left join managers m on m.name = w.manager_name
left join seasons s on s.year = 2026
left join teams t on t.manager_id = m.id and t.season_id = s.id
where w.week = 12
  and not exists (
    select 1 from roster_entries re
    join players pe on pe.id = re.player_id
    where re.team_id = t.id and re.stats->'teamId'->>'12' = t.id::text
      and regexp_replace(lower(pe.name), '[^a-z0-9]', '', 'g') = regexp_replace(lower(w.player_name), '[^a-z0-9]', '', 'g')
  );

drop table week_box_2026;
