-- =====================================================================
--  SkillMatch v2  ·  DATABASE + BACKEND RULES  (Supabase / PostgreSQL)
-- =====================================================================
--  HOW TO USE:  Supabase dashboard > SQL Editor > New query >
--               paste this WHOLE file > Run.   (Safe to run again.)
--
--  WHAT IS IN HERE?  This one file replaces your whole Spring Boot backend:
--    1. TABLES      -> where the data is stored (same tables as v1)
--    2. SECURITY    -> "Row Level Security": who may read / write what
--    3. FUNCTIONS   -> the few actions that need real server-side logic
--                      (grading a test, proposing a team, approving a team)
--
--  BEFORE YOU RUN:  change the faculty access code in section 0 below.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 0. SETTINGS  (secret values the website can never read)
-- ---------------------------------------------------------------------
create table if not exists public.app_settings (
  key   text primary key,
  value text not null
);
alter table public.app_settings enable row level security;   -- no policy = nobody can read it through the API
revoke all on public.app_settings from anon, authenticated;

-- !!! CHANGE THIS CODE !!!  Only people who know it can register as FACULTY.
insert into public.app_settings (key, value)
values ('faculty_code', 'CHANGE-ME-FACULTY-CODE')
on conflict (key) do nothing;
-- To change it later:  update public.app_settings set value = 'new-code' where key = 'faculty_code';


-- ---------------------------------------------------------------------
-- 1. TABLES
-- ---------------------------------------------------------------------

-- One row per person. "id" is the same id Supabase Auth gives the login.
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text not null,
  full_name   text not null,
  role        text not null default 'STUDENT' check (role in ('STUDENT', 'FACULTY')),
  roll_number text unique,
  created_at  timestamptz not null default now()
);

create table if not exists public.skills (
  id       bigint generated always as identity primary key,
  name     text not null,
  category text not null default 'General'
);
create unique index if not exists skills_name_lower_idx on public.skills (lower(name));

create table if not exists public.student_skills (
  id         bigint generated always as identity primary key,
  student_id uuid   not null references public.profiles(id) on delete cascade,
  skill_id   bigint not null references public.skills(id)   on delete cascade,
  level      text   not null default 'BEGINNER'
             check (level in ('BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'EXPERT')),
  test_score numeric(5,2) not null default 0,
  unique (student_id, skill_id)
);

create table if not exists public.projects (
  id               bigint generated always as identity primary key,
  faculty_id       uuid not null references public.profiles(id) on delete cascade,
  title            text not null,
  description      text not null default '',
  team_size        int  not null default 3 check (team_size between 1 and 20),
  status           text not null default 'OPEN'
                   check (status in ('OPEN', 'MATCHING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')),
  assigned_team_id bigint,                     -- foreign key added below (teams does not exist yet)
  created_at       timestamptz not null default now()
);

create table if not exists public.project_required_skills (
  id         bigint generated always as identity primary key,
  project_id bigint not null references public.projects(id) on delete cascade,
  skill_id   bigint not null references public.skills(id)   on delete cascade,
  min_level  text   not null default 'INTERMEDIATE'
             check (min_level in ('BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'EXPERT')),
  unique (project_id, skill_id)
);

create table if not exists public.teams (
  id         bigint generated always as identity primary key,
  project_id bigint not null references public.projects(id) on delete cascade,
  status     text   not null default 'PROPOSED'
             check (status in ('PROPOSED', 'APPROVED', 'REJECTED', 'ACTIVE', 'COMPLETED')),
  created_by uuid references public.profiles(id) on delete set null,
  note       text   not null default '',
  created_at timestamptz not null default now()
);

alter table public.projects drop constraint if exists projects_assigned_team_fk;
alter table public.projects add constraint projects_assigned_team_fk
  foreign key (assigned_team_id) references public.teams(id) on delete set null;

create table if not exists public.team_members (
  id           bigint generated always as identity primary key,
  team_id      bigint not null references public.teams(id)    on delete cascade,
  student_id   uuid   not null references public.profiles(id)  on delete cascade,
  role_in_team text   not null default 'MEMBER' check (role_in_team in ('LEADER', 'MEMBER')),
  unique (team_id, student_id)
);

-- "tasks" are the work modules (Frontend, Backend, ...) of a project.
create table if not exists public.tasks (
  id               bigint generated always as identity primary key,
  project_id       bigint not null references public.projects(id) on delete cascade,
  title            text   not null,
  description      text   not null default '',
  status           text   not null default 'PENDING'
                   check (status in ('PENDING', 'IN_PROGRESS', 'COMPLETED')),
  progress_percent int    not null default 0 check (progress_percent between 0 and 100),
  due_date         date
);

create table if not exists public.questions (
  id            bigint generated always as identity primary key,
  course        text not null,
  question_text text not null,
  option_a      text not null,
  option_b      text not null,
  option_c      text not null,
  option_d      text not null,
  correct_option text not null check (correct_option in ('A', 'B', 'C', 'D')),
  author_id     uuid references public.profiles(id) on delete set null,
  author_name   text not null default 'Unknown',
  created_at    timestamptz not null default now()
);

create index if not exists idx_student_skills_student on public.student_skills(student_id);
create index if not exists idx_prs_project            on public.project_required_skills(project_id);
create index if not exists idx_teams_project          on public.teams(project_id);
create index if not exists idx_team_members_team      on public.team_members(team_id);
create index if not exists idx_team_members_student   on public.team_members(student_id);
create index if not exists idx_tasks_project          on public.tasks(project_id);
create index if not exists idx_questions_course       on public.questions(lower(course));


-- ---------------------------------------------------------------------
-- 2. SMALL HELPER FUNCTIONS + TRIGGERS
-- ---------------------------------------------------------------------

create or replace function public.is_faculty() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'FACULTY');
$$;

create or replace function public.is_student() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'STUDENT');
$$;

-- When someone registers, create their profile automatically.
-- A person only becomes FACULTY if they typed the correct faculty code.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_wanted text := upper(coalesce(new.raw_user_meta_data ->> 'role', 'STUDENT'));
  v_code   text := coalesce(new.raw_user_meta_data ->> 'faculty_code', '');
  v_role   text := 'STUDENT';
  v_roll   text := nullif(upper(trim(coalesce(new.raw_user_meta_data ->> 'roll_number', ''))), '');
  v_name   text := nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), '');
begin
  if v_wanted = 'FACULTY'
     and exists (select 1 from public.app_settings where key = 'faculty_code' and value = v_code) then
    v_role := 'FACULTY';
  end if;

  insert into public.profiles (id, email, full_name, role, roll_number)
  values (new.id, lower(new.email), coalesce(v_name, split_part(new.email, '@', 1)), v_role,
          case when v_role = 'STUDENT' then v_roll else null end);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Keep a module's status in step with its progress %  (0 = pending, 1-99 = in progress, 100 = done)
create or replace function public.sync_task_status() returns trigger
language plpgsql as $$
begin
  new.progress_percent := least(100, greatest(0, coalesce(new.progress_percent, 0)));
  new.status := case
    when new.progress_percent >= 100 then 'COMPLETED'
    when new.progress_percent > 0    then 'IN_PROGRESS'
    else 'PENDING' end;
  return new;
end;
$$;

drop trigger if exists trg_sync_task_status on public.tasks;
create trigger trg_sync_task_status
  before insert or update on public.tasks
  for each row execute function public.sync_task_status();


-- ---------------------------------------------------------------------
-- 3. SECURITY  (Row Level Security)
--    Rule of thumb: nobody gets in unless a policy below says yes.
-- ---------------------------------------------------------------------
alter table public.profiles               enable row level security;
alter table public.skills                 enable row level security;
alter table public.student_skills         enable row level security;
alter table public.projects               enable row level security;
alter table public.project_required_skills enable row level security;
alter table public.teams                  enable row level security;
alter table public.team_members           enable row level security;
alter table public.tasks                  enable row level security;
alter table public.questions              enable row level security;

-- profiles: any logged-in user can read. Nobody can edit them through the API
-- (so nobody can promote themselves to FACULTY).
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated using (true);

-- skills: anyone logged in can read and add a new skill name.
drop policy if exists skills_read on public.skills;
drop policy if exists skills_add  on public.skills;
create policy skills_read on public.skills for select to authenticated using (true);
create policy skills_add  on public.skills for insert to authenticated
  with check (length(trim(name)) between 1 and 60);

-- student_skills: everyone logged in can read; a student can only add/change THEIR OWN
-- skill level. The test score can NOT be written directly (only submit_test() below can),
-- so nobody can give themselves 100%.
drop policy if exists ss_read   on public.student_skills;
drop policy if exists ss_insert on public.student_skills;
drop policy if exists ss_update on public.student_skills;
create policy ss_read   on public.student_skills for select to authenticated using (true);
create policy ss_insert on public.student_skills for insert to authenticated
  with check (student_id = auth.uid() and public.is_student());
create policy ss_update on public.student_skills for update to authenticated
  using (student_id = auth.uid()) with check (student_id = auth.uid());

revoke all on public.student_skills from anon, authenticated;
grant select on public.student_skills to authenticated;
grant insert (student_id, skill_id, level) on public.student_skills to authenticated;
grant update (level) on public.student_skills to authenticated;

-- projects: everyone logged in can read; only faculty manage THEIR OWN projects.
drop policy if exists projects_read   on public.projects;
drop policy if exists projects_insert on public.projects;
drop policy if exists projects_update on public.projects;
drop policy if exists projects_delete on public.projects;
create policy projects_read   on public.projects for select to authenticated using (true);
create policy projects_insert on public.projects for insert to authenticated
  with check (faculty_id = auth.uid() and public.is_faculty());
create policy projects_update on public.projects for update to authenticated
  using (faculty_id = auth.uid() and public.is_faculty())
  with check (faculty_id = auth.uid() and public.is_faculty());
create policy projects_delete on public.projects for delete to authenticated
  using (faculty_id = auth.uid() and public.is_faculty());

-- project_required_skills and tasks: read for all, write only by the project's faculty owner.
drop policy if exists prs_read   on public.project_required_skills;
drop policy if exists prs_insert on public.project_required_skills;
drop policy if exists prs_delete on public.project_required_skills;
create policy prs_read   on public.project_required_skills for select to authenticated using (true);
create policy prs_insert on public.project_required_skills for insert to authenticated
  with check (exists (select 1 from public.projects p where p.id = project_id and p.faculty_id = auth.uid()));
create policy prs_delete on public.project_required_skills for delete to authenticated
  using (exists (select 1 from public.projects p where p.id = project_id and p.faculty_id = auth.uid()));

drop policy if exists tasks_read   on public.tasks;
drop policy if exists tasks_insert on public.tasks;
drop policy if exists tasks_update on public.tasks;
drop policy if exists tasks_delete on public.tasks;
create policy tasks_read   on public.tasks for select to authenticated using (true);
create policy tasks_insert on public.tasks for insert to authenticated
  with check (exists (select 1 from public.projects p where p.id = project_id and p.faculty_id = auth.uid()));
create policy tasks_update on public.tasks for update to authenticated
  using (exists (select 1 from public.projects p where p.id = project_id and p.faculty_id = auth.uid()))
  with check (exists (select 1 from public.projects p where p.id = project_id and p.faculty_id = auth.uid()));
create policy tasks_delete on public.tasks for delete to authenticated
  using (exists (select 1 from public.projects p where p.id = project_id and p.faculty_id = auth.uid()));

-- teams and team_members: read only. They are changed ONLY by propose_team() and decide_team().
drop policy if exists teams_read on public.teams;
drop policy if exists tm_read    on public.team_members;
create policy teams_read on public.teams        for select to authenticated using (true);
create policy tm_read    on public.team_members for select to authenticated using (true);

-- questions: the table holds the correct answers, so ONLY faculty can read it.
-- Students read the "question_bank" view below, which has no answers.
drop policy if exists q_read   on public.questions;
drop policy if exists q_insert on public.questions;
drop policy if exists q_delete on public.questions;
create policy q_read   on public.questions for select to authenticated using (public.is_faculty());
create policy q_insert on public.questions for insert to authenticated
  with check (public.is_faculty() and author_id = auth.uid());
create policy q_delete on public.questions for delete to authenticated
  using (public.is_faculty() and author_id = auth.uid());

create or replace view public.question_bank as
  select id, course, question_text, option_a, option_b, option_c, option_d, author_name, created_at
  from public.questions;
revoke all on public.question_bank from anon, authenticated;
grant select on public.question_bank to authenticated;


-- ---------------------------------------------------------------------
-- 4. ACTIONS THAT NEED SERVER-SIDE LOGIC  (called from JavaScript with sb.rpc())
-- ---------------------------------------------------------------------

-- Login helper: turn a roll number into the email used to sign in.
create or replace function public.email_for_login(identifier text) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select email from public.profiles where roll_number = upper(trim(identifier)) limit 1),
    lower(trim(identifier)));
$$;

-- Registration helper: is this faculty code correct?
create or replace function public.check_faculty_code(code text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.app_settings where key = 'faculty_code' and value = coalesce(code, ''));
$$;

-- Grade a skill test ON THE SERVER, so the answers never reach the browser.
-- p_answers looks like {"12": "B", "13": "A"}  (question id -> chosen option)
create or replace function public.submit_test(p_course text, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid      uuid := auth.uid();
  v_total    int;
  v_correct  int;
  v_score    numeric(5,2);
  v_level    text;
  v_skill_id bigint;
begin
  if v_uid is null or not public.is_student() then
    raise exception 'Only students can take skill tests';
  end if;

  select count(*) into v_total from public.questions where lower(course) = lower(p_course);
  if v_total = 0 then
    raise exception 'No questions found for %', p_course;
  end if;

  select count(*) into v_correct
  from public.questions q
  join jsonb_each_text(coalesce(p_answers, '{}'::jsonb)) as a(key, value) on a.key = q.id::text
  where lower(q.course) = lower(p_course) and upper(a.value) = q.correct_option;

  v_score := round(v_correct * 100.0 / v_total, 2);
  v_level := case when v_score >= 80 then 'ADVANCED' when v_score >= 50 then 'INTERMEDIATE' else 'BEGINNER' end;

  select id into v_skill_id from public.skills where lower(name) = lower(p_course);
  if v_skill_id is null then
    insert into public.skills (name) values (trim(p_course)) returning id into v_skill_id;
  end if;

  insert into public.student_skills (student_id, skill_id, level, test_score)
  values (v_uid, v_skill_id, v_level, v_score)
  on conflict (student_id, skill_id)
  do update set level = excluded.level, test_score = excluded.test_score;

  return jsonb_build_object('score', v_score, 'correct', v_correct, 'total', v_total,
                            'level', v_level, 'skill_id', v_skill_id);
end;
$$;

-- A student proposes a team. The proposer becomes the LEADER.
create or replace function public.propose_team(p_project_id bigint, p_member_ids uuid[], p_note text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid     uuid := auth.uid();
  v_project public.projects%rowtype;
  v_team_id bigint;
begin
  if v_uid is null or not public.is_student() then
    raise exception 'Only students can propose a team';
  end if;

  select * into v_project from public.projects where id = p_project_id;
  if not found then
    raise exception 'Project not found';
  end if;
  if v_project.assigned_team_id is not null then
    raise exception 'This project is already assigned to Team #%. Choose a different project.', v_project.assigned_team_id;
  end if;
  if exists (select 1 from public.teams where project_id = p_project_id and status in ('APPROVED', 'ACTIVE')) then
    raise exception 'A team is already approved for this project.';
  end if;

  insert into public.teams (project_id, created_by, note, status)
  values (p_project_id, v_uid, left(coalesce(p_note, ''), 500), 'PROPOSED')
  returning id into v_team_id;

  insert into public.team_members (team_id, student_id, role_in_team) values (v_team_id, v_uid, 'LEADER');

  insert into public.team_members (team_id, student_id, role_in_team)
  select v_team_id, p.id, 'MEMBER'
  from public.profiles p
  where p.id = any (coalesce(p_member_ids, '{}'::uuid[])) and p.id <> v_uid and p.role = 'STUDENT';

  return jsonb_build_object('id', v_team_id, 'status', 'PROPOSED');
end;
$$;

-- Faculty approves or rejects a proposed team.
create or replace function public.decide_team(p_team_id bigint, p_action text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_action  text := upper(coalesce(p_action, ''));
  v_team    public.teams%rowtype;
  v_project public.projects%rowtype;
begin
  if not public.is_faculty() then
    raise exception 'Only faculty can approve or reject teams';
  end if;

  select * into v_team from public.teams where id = p_team_id;
  if not found then
    raise exception 'Team not found';
  end if;
  select * into v_project from public.projects where id = v_team.project_id;

  if v_action = 'APPROVE' then
    if v_project.assigned_team_id is not null and v_project.assigned_team_id <> p_team_id then
      raise exception 'Project already assigned to Team #%', v_project.assigned_team_id;
    end if;
    update public.teams    set status = 'APPROVED' where id = p_team_id;
    update public.projects set assigned_team_id = p_team_id, status = 'IN_PROGRESS' where id = v_project.id;
    -- one team per project: reject the other waiting proposals
    update public.teams set status = 'REJECTED'
    where project_id = v_project.id and id <> p_team_id and status = 'PROPOSED';
  elsif v_action = 'REJECT' then
    update public.teams set status = 'REJECTED' where id = p_team_id;
  else
    raise exception 'Action must be APPROVE or REJECT';
  end if;

  return jsonb_build_object('team_id', p_team_id, 'action', v_action);
end;
$$;

-- Faculty, or the LEADER of the project's approved team, can update a module's progress.
create or replace function public.set_task_progress(p_task_id bigint, p_percent int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_project_id bigint;
begin
  select project_id into v_project_id from public.tasks where id = p_task_id;
  if not found then
    raise exception 'Module not found';
  end if;

  if not (
    public.is_faculty()
    or exists (
      select 1
      from public.projects pr
      join public.team_members tm on tm.team_id = pr.assigned_team_id
      where pr.id = v_project_id and tm.student_id = auth.uid() and tm.role_in_team = 'LEADER')
  ) then
    raise exception 'Only faculty or the team leader can update progress';
  end if;

  update public.tasks set progress_percent = least(100, greatest(0, coalesce(p_percent, 0)))
  where id = p_task_id;

  return jsonb_build_object('task_id', p_task_id);
end;
$$;

-- Who may call which function
revoke execute on function public.submit_test(text, jsonb)            from public, anon;
revoke execute on function public.propose_team(bigint, uuid[], text)  from public, anon;
revoke execute on function public.decide_team(bigint, text)           from public, anon;
revoke execute on function public.set_task_progress(bigint, int)      from public, anon;
grant  execute on function public.submit_test(text, jsonb)            to authenticated;
grant  execute on function public.propose_team(bigint, uuid[], text)  to authenticated;
grant  execute on function public.decide_team(bigint, text)           to authenticated;
grant  execute on function public.set_task_progress(bigint, int)      to authenticated;
grant  execute on function public.email_for_login(text)               to anon, authenticated;
grant  execute on function public.check_faculty_code(text)            to anon, authenticated;
