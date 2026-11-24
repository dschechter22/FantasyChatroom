-- Fantasy Chatroom 2026-27 Week 11 individual player fantasy points and roster.
-- Companion to week11_results_seed_2026.sql. Same fields /api/espn-sync writes:
--   stats.actual[11]  -- real fantasy points scored
--   stats.started[11] -- true for a starting slot, false for bench/IR
--   stats.proj[11]    -- ESPN's pre-game projection
--   stats.teamId[11]  -- which team owned the player in Week 11 (roster snapshot)
--
-- Rosters come straight from the Week 11 box scores: players new to a team get
-- teamId[11] and their team_id moved there; players who left a team simply have
-- no Week 11 snapshot. New pickups are added to players / roster_entries first.
-- league_id is taken from the team row, never a managers subquery.
--
-- Bye-week players (*BYE* on the box score) get no actual/proj for Week 11: no
-- game was played, and a 0 would drag down their season average and the
-- bye-week analysis. They are still on the roster and still bench.
--
-- Safe to re-run: every write sets the same absolute Week 11 values and never
-- touches any other week.

-- 1. Players not in the players table yet
insert into players (name, position)
select v.name, v.position from (values
  ('Cam Ward', 'QB'),
  ('Elic Ayomanor', 'WR'),
  ('Chig Okonkwo', 'TE'),
  ('Ryan Flournoy', 'WR'),
  ('Courtland Sutton', 'WR'),
  ('Mark Andrews', 'TE'),
  ('Pat Bryant', 'WR'),
  ('Pat Freiermuth', 'TE'),
  ('Chimere Dike', 'WR'),
  ('Michael Mayer', 'TE'),
  ('Samaje Perine', 'RB'),
  ('Cameron Dicker', 'K')
) as v(name, position)
where not exists (
  select 1 from players p where regexp_replace(lower(p.name), '[^a-z0-9]', '', 'g') = regexp_replace(lower(v.name), '[^a-z0-9]', '', 'g')
);

-- 2. Week 11 box scores (167 rows)
create table if not exists week_box_2026 (
  week integer not null,
  manager_name text not null,
  player_name text not null,
  proj numeric,
  actual numeric,
  started boolean not null
);
delete from week_box_2026 where week = 11;
insert into week_box_2026 (week, manager_name, player_name, proj, actual, started)
select 11, v.manager_name, v.player_name, v.proj, v.actual, v.started
from (values
  ('Braden','Joe Burrow',23.2,19.9,true),
  ('Braden','Christian McCaffrey',20.5,14.7,true),
  ('Braden','Alvin Kamara',9.0,7.2,true),
  ('Braden','Justin Jefferson',18.6,11.2,true),
  ('Braden','Tetairoa McMillan',13.2,18.6,true),
  ('Braden','George Kittle',12.1,17.9,true),
  ('Braden','Zay Flowers',12.8,14.9,true),
  ('Braden','Josh Downs',8.7,9.4,true),
  ('Braden','Chase McLaughlin',10.1,3.0,true),
  ('Braden','Kyren Williams',null,null,false),
  ('Braden','Tyler Warren',7.7,3.2,false),
  ('Braden','Xavier Worthy',7.3,11.8,false),
  ('Braden','Tyler Shough',15.5,14.78,false),
  ('Braden','Jordan Love',null,null,false),
  ('Braden','Cam Little',11.4,13.4,false),
  ('Braden','CJ Daniels',null,null,false),

  ('Dan','Caleb Williams',19.7,14.84,true),
  ('Dan','Emmett Johnson',22.9,26.8,true),
  ('Dan','Jonah Coleman',20.6,36.9,true),
  ('Dan','Amon-Ra St. Brown',16.3,12.7,true),
  ('Dan','Malik Nabers',14.6,17.0,true),
  ('Dan','Colston Loveland',11.7,10.9,true),
  ('Dan','Luther Burden III',14.2,2.8,true),
  ('Dan','Elic Ayomanor',8.9,5.7,true),
  ('Dan','Brandon Aubrey',11.8,10.9,true),
  ('Dan','Kenneth Walker III',0.0,0.0,false),
  ('Dan','Matthew Golden',null,null,false),
  ('Dan','Germie Bernard',6.2,8.5,false),
  ('Dan','Dalton Kincaid',0.0,0.0,false),
  ('Dan','Harold Fannin Jr.',null,null,false),
  ('Dan','Kirk Cousins',14.8,7.4,false),
  ('Dan','Kaleb Johnson',null,null,false),
  ('Dan','TreVeyon Henderson',null,null,false),

  ('Reid','Jayden Daniels',20.6,18.06,true),
  ('Reid','Travis Etienne Jr.',12.3,8.1,true),
  ('Reid','Jaylen Warren',17.0,4.4,true),
  ('Reid','Tee Higgins',15.5,12.3,true),
  ('Reid','Courtland Sutton',9.8,0.0,true),
  ('Reid','Sam LaPorta',8.7,8.7,true),
  ('Reid','Ladd McConkey',10.1,20.7,true),
  ('Reid','Mike Evans',10.8,22.9,true),
  ('Reid','Harrison Butker',9.5,12.4,true),
  ('Reid','Jaxon Smith-Njigba',null,null,false),
  ('Reid','J.K. Dobbins',9.3,0.0,false),
  ('Reid','Dallas Goedert',7.1,4.8,false),
  ('Reid','Tre Tucker',9.1,7.0,false),
  ('Reid','Bo Nix',21.4,11.5,false),
  ('Reid','Chris Rodriguez Jr.',6.6,6.1,false),
  ('Reid','Dylan Sampson',null,null,false),
  ('Reid','Jonathon Brooks',0.0,0.0,false),

  ('John','C.J. Stroud',22.3,20.96,true),
  ('John','James Cook III',23.6,19.2,true),
  ('John','David Montgomery',15.1,16.9,true),
  ('John','CeeDee Lamb',21.2,29.2,true),
  ('John','DJ Moore',13.3,22.1,true),
  ('John','Trey McBride',11.2,11.3,true),
  ('John','Breece Hall',13.8,21.0,true),
  ('John','Deebo Samuel Sr.',12.0,9.7,true),
  ('John','Matt Gay',8.5,5.8,true),
  ('John','DK Metcalf',10.7,0.7,false),
  ('John','Kyle Monangai',9.7,1.8,false),
  ('John','Woody Marks',0.0,0.0,false),
  ('John','Braelon Allen',8.3,12.4,false),
  ('John','Tyler Allgeier',7.5,2.8,false),
  ('John','Kyle Pitts Sr.',null,null,false),
  ('John','DeMario Douglas',null,null,false),

  ('Mamby/Tenner','Cam Ward',17.6,22.72,true),
  ('Mamby/Tenner','D''Andre Swift',18.1,12.9,true),
  ('Mamby/Tenner','Tony Pollard',22.3,15.5,true),
  ('Mamby/Tenner','Nico Collins',15.1,14.8,true),
  ('Mamby/Tenner','Garrett Wilson',12.9,6.4,true),
  ('Mamby/Tenner','T.J. Hockenson',10.2,10.5,true),
  ('Mamby/Tenner','Stefon Diggs',11.9,7.5,true),
  ('Mamby/Tenner','Jakobi Meyers',10.4,12.0,true),
  ('Mamby/Tenner','Ka''imi Fairbairn',11.2,5.7,true),
  ('Mamby/Tenner','Bijan Robinson',null,null,false),
  ('Mamby/Tenner','A.J. Brown',null,null,false),
  ('Mamby/Tenner','Drake Maye',null,null,false),
  ('Mamby/Tenner','Aaron Jones Sr.',8.7,12.3,false),
  ('Mamby/Tenner','Brian Robinson Jr.',null,null,false),
  ('Mamby/Tenner','Khalil Shakir',9.4,14.3,false),
  ('Mamby/Tenner','Darren Waller',7.9,6.7,false),
  ('Mamby/Tenner','RJ Harvey',0.0,0.0,false),

  ('Caden','Josh Allen',24.5,12.16,true),
  ('Caden','Ashton Jeanty',14.0,26.4,true),
  ('Caden','Bucky Irving',18.8,21.5,true),
  ('Caden','Ja''Marr Chase',23.7,5.6,true),
  ('Caden','Chris Olave',12.9,18.2,true),
  ('Caden','Mark Andrews',6.5,2.4,true),
  ('Caden','Jordan Mason',9.4,5.7,true),
  ('Caden','Caleb Douglas',9.0,5.0,true),
  ('Caden','Will Reichard',10.7,5.8,true),
  ('Caden','Rhamondre Stevenson',null,null,false),
  ('Caden','Mike Washington Jr.',7.4,4.7,false),
  ('Caden','Jared Goff',14.9,21.86,false),
  ('Caden','Omar Cooper Jr.',0.0,0.0,false),
  ('Caden','Kenny Gainwell',9.1,8.9,false),
  ('Caden','Tank Dell',10.2,5.2,false),
  ('Caden','Pat Bryant',7.4,5.7,false),
  ('Caden','Jacory Croskey-Merritt',8.5,17.2,false),

  ('Freed','Patrick Mahomes',22.3,24.96,true),
  ('Freed','Derrick Henry',16.0,20.1,true),
  ('Freed','Bhayshul Tuten',18.6,7.8,true),
  ('Freed','Jaylen Waddle',11.8,9.1,true),
  ('Freed','Rashee Rice',11.8,10.8,true),
  ('Freed','Michael Mayer',7.6,0.9,true),
  ('Freed','Saquon Barkley',13.1,15.0,true),
  ('Freed','Chimere Dike',11.7,16.8,true),
  ('Freed','Cameron Dicker',10.8,8.2,true),
  ('Freed','Brock Bowers',0.0,0.0,false),
  ('Freed','Christian Watson',null,null,false),
  ('Freed','Blake Corum',null,null,false),
  ('Freed','KC Concepcion',null,null,false),
  ('Freed','Rachaad White',8.0,1.0,false),
  ('Freed','Corey Kiner',null,null,false),
  ('Freed','Samaje Perine',8.1,14.2,false),
  ('Freed','Terrance Ferguson',null,null,false),

  ('Wally','Dak Prescott',22.3,37.4,true),
  ('Wally','Chase Brown',15.5,6.6,true),
  ('Wally','Javonte Williams',21.3,25.1,true),
  ('Wally','DeVonta Smith',12.2,8.1,true),
  ('Wally','Jordyn Tyson',10.5,2.0,true),
  ('Wally','Pat Freiermuth',7.1,8.0,true),
  ('Wally','Omarion Hampton',15.0,12.3,true),
  ('Wally','Jameson Williams',10.6,18.8,true),
  ('Wally','Tyler Bass',11.5,18.5,true),
  ('Wally','Jadarian Price',null,null,false),
  ('Wally','Tucker Kraft',null,null,false),
  ('Wally','Kaelon Black',7.1,2.5,false),
  ('Wally','Bryce Young',17.7,15.96,false),
  ('Wally','Denzel Boston',null,null,false),
  ('Wally','Jalen Coker',8.4,7.2,false),
  ('Wally','Antonio Williams',8.1,19.2,false),

  ('Big E','Trevor Lawrence',20.0,12.74,true),
  ('Big E','Jonathan Taylor',17.9,5.2,true),
  ('Big E','Chuba Hubbard',22.1,30.0,true),
  ('Big E','George Pickens',14.8,22.8,true),
  ('Big E','Parker Washington',16.0,17.3,true),
  ('Big E','Isaiah Likely',11.6,4.5,true),
  ('Big E','Emeka Egbuka',10.3,3.3,true),
  ('Big E','Rome Odunze',10.9,7.5,true),
  ('Big E','Chris Boswell',10.8,12.7,true),
  ('Big E','Rico Dowdle',9.7,6.4,false),
  ('Big E','Travis Kelce',10.7,24.9,false),
  ('Big E','Zach Charbonnet',null,null,false),
  ('Big E','Devaughn Vele',5.5,13.6,false),
  ('Big E','Keenan Allen',7.0,6.8,false),
  ('Big E','Dominic Zvada',9.6,16.0,false),
  ('Big E','Seth McGowan',9.1,5.3,false),
  ('Big E','Davante Adams',null,null,false),

  ('JM/Cameron','Fernando Mendoza',15.0,23.88,true),
  ('JM/Cameron','Jahmyr Gibbs',23.3,29.8,true),
  ('JM/Cameron','Cam Skattebo',15.5,5.3,true),
  ('JM/Cameron','Carnell Tate',12.0,13.3,true),
  ('JM/Cameron','Ryan Flournoy',8.9,2.1,true),
  ('JM/Cameron','Chig Okonkwo',8.9,10.1,true),
  ('JM/Cameron','Ollie Gordon II',15.3,9.2,true),
  ('JM/Cameron','Adonai Mitchell',10.2,4.5,true),
  ('JM/Cameron','Spencer Shrader',9.9,3.4,true),
  ('JM/Cameron','Jeremiyah Love',0.0,0.0,false),
  ('JM/Cameron','Drake London',null,null,false),
  ('JM/Cameron','Quinshon Judkins',null,null,false),
  ('JM/Cameron','Marvin Harrison Jr.',0.0,0.0,false),
  ('JM/Cameron','Josh Jacobs',null,null,false),
  ('JM/Cameron','Brock Purdy',18.3,22.2,false),
  ('JM/Cameron','Makai Lemon',6.7,0.8,false),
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
where w.week = 11
  and not exists (
    select 1 from roster_entries re
    join players p2 on p2.id = re.player_id
    where re.team_id in (select t.id from teams t join seasons s on s.id = t.season_id and s.year = 2026) and regexp_replace(lower(p2.name), '[^a-z0-9]', '', 'g') = regexp_replace(lower(w.player_name), '[^a-z0-9]', '', 'g')
  )
order by regexp_replace(lower(w.player_name), '[^a-z0-9]', '', 'g'), p.id;

-- 4. Week 11 stats + ownership snapshot, and point team_id at the current team
update roster_entries re
set team_id = t.id,
    stats = coalesce(re.stats, '{}'::jsonb) || jsonb_build_object(
      'teamId', coalesce(re.stats->'teamId', '{}'::jsonb) || jsonb_build_object('11', t.id::text),
      'started', coalesce(re.stats->'started', '{}'::jsonb) || jsonb_build_object('11', w.started),
      'actual', case when w.actual is null then coalesce(re.stats->'actual', '{}'::jsonb) - '11'
                     else coalesce(re.stats->'actual', '{}'::jsonb) || jsonb_build_object('11', w.actual) end,
      'proj', case when w.proj is null then coalesce(re.stats->'proj', '{}'::jsonb) - '11'
                   else coalesce(re.stats->'proj', '{}'::jsonb) || jsonb_build_object('11', w.proj) end
    )
from week_box_2026 w
join managers m on m.name = w.manager_name
join seasons s on s.year = 2026
join teams t on t.manager_id = m.id and t.season_id = s.id,
players pe
where w.week = 11
  and pe.id = re.player_id
  and regexp_replace(lower(pe.name), '[^a-z0-9]', '', 'g') = regexp_replace(lower(w.player_name), '[^a-z0-9]', '', 'g')
  and re.team_id in (select t.id from teams t join seasons s on s.id = t.season_id and s.year = 2026);

-- Check 1: players on each team's Week 11 roster by snapshot. Expect 16-17 per
-- team, identical to the ESPN box score (John, Wally and Braden have 16).
select m.name as manager, count(*) as wk11_roster
from teams t
join seasons s on s.id = t.season_id and s.year = 2026
join managers m on m.id = t.manager_id
join roster_entries re on re.stats->'teamId'->>'11' = t.id::text
group by m.name order by m.name;

-- Check 2: box-score rows that matched no roster_entries row (send me any).
select w.manager_name, w.player_name
from week_box_2026 w
left join managers m on m.name = w.manager_name
left join seasons s on s.year = 2026
left join teams t on t.manager_id = m.id and t.season_id = s.id
where w.week = 11
  and not exists (
    select 1 from roster_entries re
    join players pe on pe.id = re.player_id
    where re.team_id = t.id and re.stats->'teamId'->>'11' = t.id::text
      and regexp_replace(lower(pe.name), '[^a-z0-9]', '', 'g') = regexp_replace(lower(w.player_name), '[^a-z0-9]', '', 'g')
  );

drop table week_box_2026;
