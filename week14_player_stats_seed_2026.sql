-- Fantasy Chatroom 2026-27 Week 14 individual player fantasy points and roster.
-- Companion to week14_results_seed_2026.sql. Same fields /api/espn-sync writes:
--   stats.actual[14]  -- real fantasy points scored
--   stats.started[14] -- true for a starting slot, false for bench/IR
--   stats.proj[14]    -- ESPN's pre-game projection
--   stats.teamId[14]  -- which team owned the player in Week 14 (roster snapshot)
--
-- Rosters come straight from the Week 14 box scores: players new to a team get
-- teamId[14] and their team_id moved there; players who left a team simply have
-- no Week 14 snapshot. New pickups are added to players / roster_entries first.
-- league_id is taken from the team row, never a managers subquery.
--
-- Bye-week players (*BYE* on the box score) get no actual/proj for Week 14: no
-- game was played, and a 0 would drag down their season average and the
-- bye-week analysis. They are still on the roster and still bench.
--
-- Safe to re-run: every write sets the same absolute Week 14 values and never
-- touches any other week.

-- 1. Players not in the players table yet
insert into players (name, position)
select v.name, v.position from (values
  ('Emanuel Wilson', 'RB'),
  ('Anthony Richardson Sr.', 'QB'),
  ('Pat Bryant', 'WR'),
  ('Audric Estime', 'RB'),
  ('Spencer Shrader', 'K'),
  ('Romeo Doubs', 'WR'),
  ('Kirk Cousins', 'QB'),
  ('Cade Otton', 'TE'),
  ('Isiah Pacheco', 'RB'),
  ('Eli Raridon', 'TE'),
  ('Cameron Dicker', 'K'),
  ('Jaylen Wright', 'RB'),
  ('Chig Okonkwo', 'TE'),
  ('Germie Bernard', 'WR')
) as v(name, position)
where not exists (
  select 1 from players p where regexp_replace(lower(p.name), '[^a-z0-9]', '', 'g') = regexp_replace(lower(v.name), '[^a-z0-9]', '', 'g')
);

-- 2. Week 14 box scores (167 rows)
create table if not exists week_box_2026 (
  week integer not null,
  manager_name text not null,
  player_name text not null,
  proj numeric,
  actual numeric,
  started boolean not null
);
delete from week_box_2026 where week = 14;
insert into week_box_2026 (week, manager_name, player_name, proj, actual, started)
select 14, v.manager_name, v.player_name, v.proj, v.actual, v.started
from (values
  ('Wally','Omarion Hampton',17.9,13.9,true),
  ('Wally','Chase Brown',11.8,22.5,true),
  ('Wally','DeVonta Smith',16.9,0.0,true),
  ('Wally','Jameson Williams',14.1,31.0,true),
  ('Wally','Tucker Kraft',7.0,8.2,true),
  ('Wally','Jordyn Tyson',7.1,11.1,true),
  ('Wally','Bryce Young',17.9,28.18,true),
  ('Wally','Denzel Boston',10.7,2.7,true),
  ('Wally','Tyler Bass',10.6,2.0,true),
  ('Wally','Jadarian Price',0.0,0.0,false),
  ('Wally','Kaelon Black',5.8,14.0,false),
  ('Wally','Antonio Williams',0.0,0.0,false),
  ('Wally','Javonte Williams',null,null,false),
  ('Wally','Dak Prescott',null,null,false),
  ('Wally','Sam Darnold',13.2,29.36,false),
  ('Wally','Michael Mayer',5.5,5.2,false),

  ('Dan','Amon-Ra St. Brown',20.8,24.2,true),
  ('Dan','Kenneth Walker III',23.6,11.5,true),
  ('Dan','Luther Burden III',12.0,13.6,true),
  ('Dan','Matthew Golden',15.9,24.9,true),
  ('Dan','Jonah Coleman',18.1,10.9,true),
  ('Dan','Harold Fannin Jr.',10.3,16.0,true),
  ('Dan','Malik Nabers',12.6,11.6,true),
  ('Dan','Caleb Williams',19.5,17.88,true),
  ('Dan','Spencer Shrader',10.7,8.9,true),
  ('Dan','Colston Loveland',0.0,0.0,false),
  ('Dan','Brandon Aubrey',null,null,false),
  ('Dan','Emmett Johnson',9.5,7.4,false),
  ('Dan','Dalton Kincaid',6.9,6.8,false),
  ('Dan','Justice Hill',10.3,14.9,false),
  ('Dan','Konata Mumpfield',8.6,8.2,false),
  ('Dan','Romeo Doubs',8.7,9.4,false),
  ('Dan','Kirk Cousins',16.1,4.54,false),

  ('Mamby/Tenner','Bijan Robinson',19.6,13.9,true),
  ('Mamby/Tenner','Nico Collins',13.2,13.3,true),
  ('Mamby/Tenner','Garrett Wilson',12.0,8.6,true),
  ('Mamby/Tenner','Tony Pollard',18.3,26.3,true),
  ('Mamby/Tenner','RJ Harvey',10.7,14.6,true),
  ('Mamby/Tenner','Ka''imi Fairbairn',10.6,15.0,true),
  ('Mamby/Tenner','T.J. Hockenson',10.3,7.8,true),
  ('Mamby/Tenner','Jakobi Meyers',11.8,22.3,true),
  ('Mamby/Tenner','Cam Ward',17.0,23.54,true),
  ('Mamby/Tenner','A.J. Brown',0.0,0.0,false),
  ('Mamby/Tenner','D''Andre Swift',0.0,0.0,false),
  ('Mamby/Tenner','Stefon Diggs',9.5,7.3,false),
  ('Mamby/Tenner','Aaron Jones Sr.',11.3,9.2,false),
  ('Mamby/Tenner','Brian Robinson Jr.',0.0,0.0,false),
  ('Mamby/Tenner','Khalil Shakir',9.6,18.8,false),
  ('Mamby/Tenner','Darren Waller',0.0,0.0,false),
  ('Mamby/Tenner','Malachi Fields',9.0,0.0,false),

  ('Big E','Jonathan Taylor',18.8,25.5,true),
  ('Big E','Emeka Egbuka',10.9,7.9,true),
  ('Big E','Rome Odunze',12.4,9.8,true),
  ('Big E','Chuba Hubbard',24.6,45.5,true),
  ('Big E','Trevor Lawrence',15.8,8.2,true),
  ('Big E','Isaiah Likely',10.1,17.1,true),
  ('Big E','Zach Charbonnet',19.3,17.9,true),
  ('Big E','Chris Boswell',9.3,12.2,true),
  ('Big E','Keenan Allen',7.6,5.9,true),
  ('Big E','George Pickens',null,null,false),
  ('Big E','Davante Adams',0.0,0.0,false),
  ('Big E','Parker Washington',0.0,0.0,false),
  ('Big E','Rico Dowdle',7.4,3.0,false),
  ('Big E','Travis Kelce',10.1,22.5,false),
  ('Big E','Devaughn Vele',7.7,5.1,false),
  ('Big E','Seth McGowan',0.0,0.0,false),
  ('Big E','Emanuel Wilson',8.8,8.2,false),

  ('Freed','Derrick Henry',18.0,9.1,true),
  ('Freed','Brock Bowers',14.8,8.5,true),
  ('Freed','Christian Watson',13.4,15.8,true),
  ('Freed','Blake Corum',18.7,13.1,true),
  ('Freed','KC Concepcion',11.4,14.4,true),
  ('Freed','Saquon Barkley',15.1,6.6,true),
  ('Freed','Sione Vaki',18.0,6.4,true),
  ('Freed','Chase McLaughlin',8.8,2.0,true),
  ('Freed','Anthony Richardson Sr.',17.7,29.5,true),
  ('Freed','Jaylen Waddle',9.0,9.2,false),
  ('Freed','Bhayshul Tuten',13.2,15.4,false),
  ('Freed','Rashee Rice',9.4,4.5,false),
  ('Freed','Patrick Mahomes',17.7,14.92,false),
  ('Freed','AJ Barner',8.2,2.0,false),
  ('Freed','Jordan Addison',9.2,9.5,false),
  ('Freed','Germie Bernard',5.5,4.6,false),

  ('John','James Cook III',19.9,28.2,true),
  ('John','Breece Hall',13.2,8.6,true),
  ('John','DJ Moore',11.6,20.0,true),
  ('John','Kyle Monangai',18.9,18.7,true),
  ('John','Deebo Samuel Sr.',13.9,11.7,true),
  ('John','Woody Marks',11.1,9.5,true),
  ('John','C.J. Stroud',19.3,13.76,true),
  ('John','Jason Sanders',11.4,19.6,true),
  ('John','Cade Otton',6.9,18.5,true),
  ('John','CeeDee Lamb',null,null,false),
  ('John','Trey McBride',null,null,false),
  ('John','DK Metcalf',9.3,12.1,false),
  ('John','Braelon Allen',10.1,10.3,false),
  ('John','Tyler Allgeier',null,null,false),
  ('John','DeMario Douglas',7.6,8.1,false),
  ('John','Joey Slye',9.4,6.1,false),

  ('Braden','Christian McCaffrey',19.1,13.6,true),
  ('Braden','Justin Jefferson',18.5,14.3,true),
  ('Braden','Kyren Williams',12.3,4.5,true),
  ('Braden','Zay Flowers',13.0,17.8,true),
  ('Braden','Tetairoa McMillan',14.2,17.6,true),
  ('Braden','Joe Burrow',19.0,15.18,true),
  ('Braden','George Kittle',12.5,11.0,true),
  ('Braden','Josh Downs',10.1,2.7,true),
  ('Braden','Cam Little',11.0,8.0,true),
  ('Braden','Tyler Warren',8.1,6.4,false),
  ('Braden','Jordan Love',15.9,29.78,false),
  ('Braden','Josh Cameron',9.9,8.9,false),
  ('Braden','Ameer Abdullah',3.6,2.0,false),
  ('Braden','J.K. Dobbins',4.0,12.2,false),
  ('Braden','Tyrone Tracy Jr.',3.7,1.7,false),
  ('Braden','Devin Singletary',2.4,1.8,false),
  ('Braden','Isiah Pacheco',11.1,11.7,false),

  ('Caden','Ja''Marr Chase',19.0,13.5,true),
  ('Caden','Ashton Jeanty',17.0,12.5,true),
  ('Caden','Chris Olave',12.9,27.1,true),
  ('Caden','Josh Allen',20.3,36.64,true),
  ('Caden','Bucky Irving',22.0,10.3,true),
  ('Caden','Rhamondre Stevenson',17.2,5.5,true),
  ('Caden','Will Reichard',10.6,6.7,true),
  ('Caden','Jacory Croskey-Merritt',11.3,17.9,true),
  ('Caden','Chig Okonkwo',7.5,2.7,true),
  ('Caden','Jordan Mason',11.4,11.5,false),
  ('Caden','Jared Goff',22.4,27.34,false),
  ('Caden','Omar Cooper Jr.',7.3,3.9,false),
  ('Caden','Caleb Douglas',9.7,11.9,false),
  ('Caden','Kenny Gainwell',0.0,0.0,false),
  ('Caden','Austin Ekeler',9.5,10.3,false),
  ('Caden','Pat Bryant',9.0,17.9,false),
  ('Caden','Audric Estime',7.9,2.8,false),

  ('Reid','Jaxon Smith-Njigba',18.8,42.1,true),
  ('Reid','Travis Etienne Jr.',13.5,15.4,true),
  ('Reid','Tee Higgins',12.2,7.6,true),
  ('Reid','Jayden Daniels',18.7,16.16,true),
  ('Reid','Sam LaPorta',11.6,4.8,true),
  ('Reid','Jaylen Warren',13.8,8.9,true),
  ('Reid','Mike Evans',13.6,2.8,true),
  ('Reid','Dylan Sampson',13.9,14.1,true),
  ('Reid','Evan McPherson',7.7,18.0,true),
  ('Reid','Ladd McConkey',11.1,16.0,false),
  ('Reid','Dallas Goedert',0.0,0.0,false),
  ('Reid','Tre Tucker',7.9,19.2,false),
  ('Reid','Bo Nix',17.4,18.16,false),
  ('Reid','Chris Rodriguez Jr.',0.0,0.0,false),
  ('Reid','Will Shipley',3.6,1.0,false),
  ('Reid','Jalen Coker',10.8,15.0,false),
  ('Reid','Keaton Mitchell',10.2,3.0,false),

  ('JM/Cameron','Drake London',12.3,26.6,true),
  ('JM/Cameron','Cam Skattebo',9.1,7.7,true),
  ('JM/Cameron','Carnell Tate',14.0,22.2,true),
  ('JM/Cameron','Marvin Harrison Jr.',9.0,6.8,true),
  ('JM/Cameron','Josh Jacobs',16.2,20.1,true),
  ('JM/Cameron','Brock Purdy',20.5,21.48,true),
  ('JM/Cameron','Eli Raridon',6.3,0.0,true),
  ('JM/Cameron','Cameron Dicker',10.5,5.0,true),
  ('JM/Cameron','Jaylen Wright',15.7,14.2,true),
  ('JM/Cameron','Jahmyr Gibbs',0.0,0.0,false),
  ('JM/Cameron','Jeremiyah Love',null,null,false),
  ('JM/Cameron','Quinshon Judkins',0.0,0.0,false),
  ('JM/Cameron','Ollie Gordon II',0.0,0.0,false),
  ('JM/Cameron','Makai Lemon',7.0,7.7,false),
  ('JM/Cameron','Adonai Mitchell',9.4,7.1,false),
  ('JM/Cameron','Lamar Jackson',0.0,0.0,false),
  ('JM/Cameron','Fernando Mendoza',18.6,10.84,false)
) as v(manager_name, player_name, proj, actual, started);

-- 3. Roster rows for players who don't have one yet
insert into roster_entries (player_id, team_id, season_id, league_id, stats)
select distinct on (regexp_replace(lower(w.player_name), '[^a-z0-9]', '', 'g')) p.id, t.id, s.id, t.league_id, '{}'::jsonb
from week_box_2026 w
join managers m on m.name = w.manager_name
cross join (select id from seasons where year = 2026) s
join teams t on t.manager_id = m.id and t.season_id = s.id
join players p on regexp_replace(lower(p.name), '[^a-z0-9]', '', 'g') = regexp_replace(lower(w.player_name), '[^a-z0-9]', '', 'g')
where w.week = 14
  and not exists (
    select 1 from roster_entries re
    join players p2 on p2.id = re.player_id
    where re.team_id in (select t.id from teams t join seasons s on s.id = t.season_id and s.year = 2026) and regexp_replace(lower(p2.name), '[^a-z0-9]', '', 'g') = regexp_replace(lower(w.player_name), '[^a-z0-9]', '', 'g')
  )
order by regexp_replace(lower(w.player_name), '[^a-z0-9]', '', 'g'), p.id;

-- 4. Week 14 stats + ownership snapshot, and point team_id at the current team
update roster_entries re
set team_id = t.id,
    stats = coalesce(re.stats, '{}'::jsonb) || jsonb_build_object(
      'teamId', coalesce(re.stats->'teamId', '{}'::jsonb) || jsonb_build_object('14', t.id::text),
      'started', coalesce(re.stats->'started', '{}'::jsonb) || jsonb_build_object('14', w.started),
      'actual', case when w.actual is null then coalesce(re.stats->'actual', '{}'::jsonb) - '14'
                     else coalesce(re.stats->'actual', '{}'::jsonb) || jsonb_build_object('14', w.actual) end,
      'proj', case when w.proj is null then coalesce(re.stats->'proj', '{}'::jsonb) - '14'
                   else coalesce(re.stats->'proj', '{}'::jsonb) || jsonb_build_object('14', w.proj) end
    )
from week_box_2026 w
join managers m on m.name = w.manager_name
join seasons s on s.year = 2026
join teams t on t.manager_id = m.id and t.season_id = s.id,
players pe
where w.week = 14
  and pe.id = re.player_id
  and regexp_replace(lower(pe.name), '[^a-z0-9]', '', 'g') = regexp_replace(lower(w.player_name), '[^a-z0-9]', '', 'g')
  and re.team_id in (select t.id from teams t join seasons s on s.id = t.season_id and s.year = 2026);

-- Check 1: players on each team's Week 14 roster by snapshot. Expect 16-17 per
-- team, identical to the ESPN box score (Wally, Freed and John have 16).
select m.name as manager, count(*) as wk11_roster
from teams t
join seasons s on s.id = t.season_id and s.year = 2026
join managers m on m.id = t.manager_id
join roster_entries re on re.stats->'teamId'->>'14' = t.id::text
group by m.name order by m.name;

-- Check 2: box-score rows that matched no roster_entries row (send me any).
select w.manager_name, w.player_name
from week_box_2026 w
left join managers m on m.name = w.manager_name
left join seasons s on s.year = 2026
left join teams t on t.manager_id = m.id and t.season_id = s.id
where w.week = 14
  and not exists (
    select 1 from roster_entries re
    join players pe on pe.id = re.player_id
    where re.team_id = t.id and re.stats->'teamId'->>'14' = t.id::text
      and regexp_replace(lower(pe.name), '[^a-z0-9]', '', 'g') = regexp_replace(lower(w.player_name), '[^a-z0-9]', '', 'g')
  );

drop table week_box_2026;
