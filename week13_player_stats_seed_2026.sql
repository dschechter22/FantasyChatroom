-- Fantasy Chatroom 2026-27 Week 13 individual player fantasy points and roster.
-- Companion to week13_results_seed_2026.sql. Same fields /api/espn-sync writes:
--   stats.actual[13]  -- real fantasy points scored
--   stats.started[13] -- true for a starting slot, false for bench/IR
--   stats.proj[13]    -- ESPN's pre-game projection
--   stats.teamId[13]  -- which team owned the player in Week 13 (roster snapshot)
--
-- Rosters come straight from the Week 13 box scores: players new to a team get
-- teamId[13] and their team_id moved there; players who left a team simply have
-- no Week 13 snapshot. New pickups are added to players / roster_entries first.
-- league_id is taken from the team row, never a managers subquery.
--
-- Bye-week players (*BYE* on the box score) get no actual/proj for Week 13: no
-- game was played, and a 0 would drag down their season average and the
-- bye-week analysis. They are still on the roster and still bench.
--
-- Safe to re-run: every write sets the same absolute Week 13 values and never
-- touches any other week.

-- 1. Players not in the players table yet
insert into players (name, position)
select v.name, v.position from (values
  ('Sam Darnold', 'QB'),
  ('Ameer Abdullah', 'RB'),
  ('AJ Barner', 'TE'),
  ('Joey Slye', 'K'),
  ('Sione Vaki', 'RB'),
  ('Evan McPherson', 'K'),
  ('Michael Mayer', 'TE'),
  ('Joe Milton III', 'QB'),
  ('Jaylen Wright', 'RB'),
  ('Malachi Fields', 'WR'),
  ('Greg Dulcich', 'TE'),
  ('J.K. Dobbins', 'RB'),
  ('Tyrone Tracy Jr.', 'RB'),
  ('Devin Singletary', 'RB'),
  ('Brandon Aiyuk', 'WR'),
  ('Sean Tucker', 'RB'),
  ('Kyle Pitts Sr.', 'TE'),
  ('Chase McLaughlin', 'K'),
  ('Jordan Addison', 'WR'),
  ('Austin Ekeler', 'RB'),
  ('Keaton Mitchell', 'RB'),
  ('Sam Roush', 'TE')
) as v(name, position)
where not exists (
  select 1 from players p where regexp_replace(lower(p.name), '[^a-z0-9]', '', 'g') = regexp_replace(lower(v.name), '[^a-z0-9]', '', 'g')
);

-- 2. Week 13 box scores (168 rows)
create table if not exists week_box_2026 (
  week integer not null,
  manager_name text not null,
  player_name text not null,
  proj numeric,
  actual numeric,
  started boolean not null
);
delete from week_box_2026 where week = 13;
insert into week_box_2026 (week, manager_name, player_name, proj, actual, started)
select 13, v.manager_name, v.player_name, v.proj, v.actual, v.started
from (values
  ('Mamby/Tenner','Cam Ward',15.5,26.6,true),
  ('Mamby/Tenner','Bijan Robinson',22.8,14.2,true),
  ('Mamby/Tenner','D''Andre Swift',14.7,4.0,true),
  ('Mamby/Tenner','Nico Collins',11.8,3.5,true),
  ('Mamby/Tenner','Stefon Diggs',11.8,5.5,true),
  ('Mamby/Tenner','T.J. Hockenson',10.7,10.3,true),
  ('Mamby/Tenner','Tony Pollard',18.4,13.7,true),
  ('Mamby/Tenner','Jakobi Meyers',11.8,14.3,true),
  ('Mamby/Tenner','Ka''imi Fairbairn',8.5,4.7,true),
  ('Mamby/Tenner','Garrett Wilson',null,null,false),
  ('Mamby/Tenner','Aaron Jones Sr.',11.6,18.3,false),
  ('Mamby/Tenner','RJ Harvey',8.6,16.1,false),
  ('Mamby/Tenner','Brian Robinson Jr.',0.0,0.0,false),
  ('Mamby/Tenner','Khalil Shakir',9.9,18.5,false),
  ('Mamby/Tenner','Darren Waller',6.1,11.6,false),
  ('Mamby/Tenner','Malachi Fields',9.6,3.9,false),
  ('Mamby/Tenner','A.J. Brown',0.0,0.0,false),

  ('Reid','Jayden Daniels',22.6,0.4,true),
  ('Reid','Travis Etienne Jr.',13.8,15.4,true),
  ('Reid','Jaylen Warren',15.1,11.7,true),
  ('Reid','Jaxon Smith-Njigba',23.7,5.2,true),
  ('Reid','Mike Evans',14.0,9.4,true),
  ('Reid','Sam LaPorta',10.0,4.3,true),
  ('Reid','Ladd McConkey',10.0,17.2,true),
  ('Reid','Chris Rodriguez Jr.',14.2,3.2,true),
  ('Reid','Evan McPherson',7.7,2.9,true),
  ('Reid','Tee Higgins',0.0,0.0,false),
  ('Reid','Tre Tucker',null,null,false),
  ('Reid','Bo Nix',15.6,22.92,false),
  ('Reid','Dylan Sampson',8.8,11.1,false),
  ('Reid','Will Shipley',5.7,6.1,false),
  ('Reid','Jalen Coker',10.9,2.0,false),
  ('Reid','Keaton Mitchell',10.7,1.8,false),
  ('Reid','Dallas Goedert',0.0,0.0,false),

  ('Braden','Jordan Love',16.7,23.76,true),
  ('Braden','Christian McCaffrey',20.8,25.3,true),
  ('Braden','Kyren Williams',16.6,2.0,true),
  ('Braden','Justin Jefferson',17.0,38.9,true),
  ('Braden','Tetairoa McMillan',12.7,21.9,true),
  ('Braden','George Kittle',13.1,14.3,true),
  ('Braden','Ameer Abdullah',11.2,9.4,true),
  ('Braden','Devin Singletary',13.4,12.2,true),
  ('Braden','Cam Little',10.4,2.3,true),
  ('Braden','Zay Flowers',null,null,false),
  ('Braden','Tyler Warren',null,null,false),
  ('Braden','Joe Burrow',19.6,10.24,false),
  ('Braden','Josh Downs',6.6,16.1,false),
  ('Braden','Josh Cameron',9.6,3.0,false),
  ('Braden','Sam Roush',5.3,0.0,false),
  ('Braden','J.K. Dobbins',0.0,0.0,false),
  ('Braden','Tyrone Tracy Jr.',0.0,0.0,false),

  ('Freed','Patrick Mahomes',14.9,13.7,true),
  ('Freed','Blake Corum',16.6,14.0,true),
  ('Freed','Saquon Barkley',14.4,26.3,true),
  ('Freed','Jaylen Waddle',8.7,9.6,true),
  ('Freed','Rashee Rice',9.2,8.7,true),
  ('Freed','AJ Barner',9.0,17.6,true),
  ('Freed','Christian Watson',13.7,19.8,true),
  ('Freed','Samaje Perine',9.8,6.2,true),
  ('Freed','Chase McLaughlin',9.6,11.7,true),
  ('Freed','Derrick Henry',null,null,false),
  ('Freed','Bhayshul Tuten',0.0,0.0,false),
  ('Freed','KC Concepcion',8.6,16.9,false),
  ('Freed','Corey Kiner',7.9,2.6,false),
  ('Freed','Sione Vaki',5.8,7.9,false),
  ('Freed','Brandon Aiyuk',null,null,false),
  ('Freed','Jordan Addison',10.0,4.6,false),
  ('Freed','Brock Bowers',null,null,false),

  ('John','C.J. Stroud',15.6,11.82,true),
  ('John','James Cook III',20.7,15.3,true),
  ('John','David Montgomery',9.9,6.9,true),
  ('John','CeeDee Lamb',18.9,20.4,true),
  ('John','DJ Moore',13.0,6.0,true),
  ('John','Trey McBride',13.7,12.9,true),
  ('John','Kyle Monangai',9.3,8.8,true),
  ('John','Tyler Allgeier',14.1,26.8,true),
  ('John','Joey Slye',7.9,8.5,true),
  ('John','Breece Hall',null,null,false),
  ('John','DK Metcalf',9.4,9.4,false),
  ('John','Deebo Samuel Sr.',0.0,0.0,false),
  ('John','Woody Marks',7.4,8.9,false),
  ('John','Braelon Allen',null,null,false),
  ('John','DeMario Douglas',6.1,12.1,false),
  ('John','Jason Sanders',null,null,false),

  ('Big E','Trevor Lawrence',17.6,12.06,true),
  ('Big E','Chuba Hubbard',20.8,13.7,true),
  ('Big E','Zach Charbonnet',17.8,29.0,true),
  ('Big E','George Pickens',13.8,4.3,true),
  ('Big E','Rome Odunze',10.5,28.9,true),
  ('Big E','Isaiah Likely',10.1,17.2,true),
  ('Big E','Emeka Egbuka',11.2,10.7,true),
  ('Big E','Travis Kelce',10.2,5.4,true),
  ('Big E','Chris Boswell',8.7,7.1,true),
  ('Big E','Jonathan Taylor',null,null,false),
  ('Big E','Parker Washington',0.0,0.0,false),
  ('Big E','Rico Dowdle',8.3,-0.2,false),
  ('Big E','Devaughn Vele',7.3,11.5,false),
  ('Big E','Keenan Allen',8.9,22.9,false),
  ('Big E','Dominic Zvada',10.7,4.1,false),
  ('Big E','Seth McGowan',null,null,false),
  ('Big E','Davante Adams',0.0,0.0,false),

  ('Dan','Joe Milton III',16.9,10.3,true),
  ('Dan','Kenneth Walker III',19.3,20.5,true),
  ('Dan','Jonah Coleman',16.9,18.3,true),
  ('Dan','Amon-Ra St. Brown',17.4,11.1,true),
  ('Dan','Matthew Golden',15.3,24.6,true),
  ('Dan','Harold Fannin Jr.',8.7,9.6,true),
  ('Dan','Malik Nabers',14.3,4.7,true),
  ('Dan','Sean Tucker',10.0,3.0,true),
  ('Dan','Brandon Aubrey',10.5,3.9,true),
  ('Dan','Luther Burden III',10.8,7.0,false),
  ('Dan','Emmett Johnson',9.9,7.0,false),
  ('Dan','Dalton Kincaid',7.4,13.1,false),
  ('Dan','Caleb Williams',15.0,21.16,false),
  ('Dan','Justice Hill',null,null,false),
  ('Dan','Konata Mumpfield',7.8,6.3,false),
  ('Dan','Greg Dulcich',6.5,4.0,false),
  ('Dan','Colston Loveland',0.0,0.0,false),

  ('JM/Cameron','Brock Purdy',21.1,29.82,true),
  ('JM/Cameron','Jahmyr Gibbs',30.4,24.0,true),
  ('JM/Cameron','Josh Jacobs',14.3,10.2,true),
  ('JM/Cameron','Drake London',14.7,21.8,true),
  ('JM/Cameron','Carnell Tate',11.7,30.2,true),
  ('JM/Cameron','Chig Okonkwo',8.0,2.2,true),
  ('JM/Cameron','Quinshon Judkins',12.7,10.9,true),
  ('JM/Cameron','Ollie Gordon II',14.5,5.1,true),
  ('JM/Cameron','Drew Stevens',9.5,11.1,true),
  ('JM/Cameron','Jeremiyah Love',0.0,0.0,false),
  ('JM/Cameron','Cam Skattebo',0.0,0.0,false),
  ('JM/Cameron','Marvin Harrison Jr.',6.4,7.8,false),
  ('JM/Cameron','Makai Lemon',7.0,4.1,false),
  ('JM/Cameron','Adonai Mitchell',null,null,false),
  ('JM/Cameron','Fernando Mendoza',null,null,false),
  ('JM/Cameron','Ryan Flournoy',6.3,6.8,false),
  ('JM/Cameron','Lamar Jackson',null,null,false),

  ('Caden','Josh Allen',21.4,24.18,true),
  ('Caden','Bucky Irving',24.3,21.8,true),
  ('Caden','Rhamondre Stevenson',15.2,16.1,true),
  ('Caden','Ja''Marr Chase',19.2,27.2,true),
  ('Caden','Chris Olave',12.7,1.9,true),
  ('Caden','Kyle Pitts Sr.',7.7,6.4,true),
  ('Caden','Jordan Mason',12.2,13.0,true),
  ('Caden','Jacory Croskey-Merritt',13.9,13.4,true),
  ('Caden','Will Reichard',10.2,13.7,true),
  ('Caden','Ashton Jeanty',null,null,false),
  ('Caden','Mike Washington Jr.',null,null,false),
  ('Caden','Jared Goff',18.9,15.32,false),
  ('Caden','Omar Cooper Jr.',null,null,false),
  ('Caden','Caleb Douglas',8.9,10.5,false),
  ('Caden','Tank Dell',7.3,6.0,false),
  ('Caden','Austin Ekeler',12.4,7.7,false),
  ('Caden','Kenny Gainwell',0.0,0.0,false),

  ('Wally','Dak Prescott',17.7,7.82,true),
  ('Wally','Omarion Hampton',15.6,6.4,true),
  ('Wally','Javonte Williams',16.1,6.6,true),
  ('Wally','DeVonta Smith',15.6,16.0,true),
  ('Wally','Jameson Williams',12.2,3.4,true),
  ('Wally','Tucker Kraft',8.6,3.7,true),
  ('Wally','Chase Brown',13.0,10.3,true),
  ('Wally','Jordyn Tyson',7.6,5.8,true),
  ('Wally','Tyler Bass',11.6,7.9,true),
  ('Wally','Jadarian Price',0.0,0.0,false),
  ('Wally','Kaelon Black',8.4,4.1,false),
  ('Wally','Bryce Young',14.9,20.2,false),
  ('Wally','Denzel Boston',8.8,2.9,false),
  ('Wally','Sam Darnold',18.2,6.28,false),
  ('Wally','Michael Mayer',null,null,false),
  ('Wally','Antonio Williams',0.0,0.0,false)
) as v(manager_name, player_name, proj, actual, started);

-- 3. Roster rows for players who don't have one yet
insert into roster_entries (player_id, team_id, season_id, league_id, stats)
select distinct on (regexp_replace(lower(w.player_name), '[^a-z0-9]', '', 'g')) p.id, t.id, s.id, t.league_id, '{}'::jsonb
from week_box_2026 w
join managers m on m.name = w.manager_name
cross join (select id from seasons where year = 2026) s
join teams t on t.manager_id = m.id and t.season_id = s.id
join players p on regexp_replace(lower(p.name), '[^a-z0-9]', '', 'g') = regexp_replace(lower(w.player_name), '[^a-z0-9]', '', 'g')
where w.week = 13
  and not exists (
    select 1 from roster_entries re
    join players p2 on p2.id = re.player_id
    where re.team_id in (select t.id from teams t join seasons s on s.id = t.season_id and s.year = 2026) and regexp_replace(lower(p2.name), '[^a-z0-9]', '', 'g') = regexp_replace(lower(w.player_name), '[^a-z0-9]', '', 'g')
  )
order by regexp_replace(lower(w.player_name), '[^a-z0-9]', '', 'g'), p.id;

-- 4. Week 13 stats + ownership snapshot, and point team_id at the current team
update roster_entries re
set team_id = t.id,
    stats = coalesce(re.stats, '{}'::jsonb) || jsonb_build_object(
      'teamId', coalesce(re.stats->'teamId', '{}'::jsonb) || jsonb_build_object('13', t.id::text),
      'started', coalesce(re.stats->'started', '{}'::jsonb) || jsonb_build_object('13', w.started),
      'actual', case when w.actual is null then coalesce(re.stats->'actual', '{}'::jsonb) - '13'
                     else coalesce(re.stats->'actual', '{}'::jsonb) || jsonb_build_object('13', w.actual) end,
      'proj', case when w.proj is null then coalesce(re.stats->'proj', '{}'::jsonb) - '13'
                   else coalesce(re.stats->'proj', '{}'::jsonb) || jsonb_build_object('13', w.proj) end
    )
from week_box_2026 w
join managers m on m.name = w.manager_name
join seasons s on s.year = 2026
join teams t on t.manager_id = m.id and t.season_id = s.id,
players pe
where w.week = 13
  and pe.id = re.player_id
  and regexp_replace(lower(pe.name), '[^a-z0-9]', '', 'g') = regexp_replace(lower(w.player_name), '[^a-z0-9]', '', 'g')
  and re.team_id in (select t.id from teams t join seasons s on s.id = t.season_id and s.year = 2026);

-- Check 1: players on each team's Week 13 roster by snapshot. Expect 16-17 per
-- team, identical to the ESPN box score (John and Wally have 16).
select m.name as manager, count(*) as wk11_roster
from teams t
join seasons s on s.id = t.season_id and s.year = 2026
join managers m on m.id = t.manager_id
join roster_entries re on re.stats->'teamId'->>'13' = t.id::text
group by m.name order by m.name;

-- Check 2: box-score rows that matched no roster_entries row (send me any).
select w.manager_name, w.player_name
from week_box_2026 w
left join managers m on m.name = w.manager_name
left join seasons s on s.year = 2026
left join teams t on t.manager_id = m.id and t.season_id = s.id
where w.week = 13
  and not exists (
    select 1 from roster_entries re
    join players pe on pe.id = re.player_id
    where re.team_id = t.id and re.stats->'teamId'->>'13' = t.id::text
      and regexp_replace(lower(pe.name), '[^a-z0-9]', '', 'g') = regexp_replace(lower(w.player_name), '[^a-z0-9]', '', 'g')
  );

drop table week_box_2026;
