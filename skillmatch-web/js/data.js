/* =====================================================================
   data.js · HOW THE FRONTEND TALKS TO THE BACKEND
   ---------------------------------------------------------------------
   The rest of the website only ever calls these few functions:

     SM.db.list("projects")              -> read rows from a table
     SM.db.insert("projects", {...})     -> add a row
     SM.db.update("projects", id, {...}) -> change a row
     SM.db.remove("questions", id)       -> delete a row
     SM.db.rpc("submit_test", {...})     -> run a function that lives in the database
     SM.auth.signIn / signUp / signOut   -> login

   There are TWO versions of these functions behind the same names:

     LIVE mode : talks to Supabase over the internet (needs js/config.js filled in).
                 In v1 this was your Spring Boot API + MySQL.
     DEMO mode : keeps sample data in this browser (localStorage). Great for trying
                 the site, and for presenting without any internet.

   Because both have the same shape, no page needs to know which one is running.
   ===================================================================== */
(function () {
  const SM = (window.SM = window.SM || {});
  const cfg = SM.config || {};
  const same = (a, b) => String(a) === String(b);
  const clone = (x) => JSON.parse(JSON.stringify(x));

  const hasKeys =
    !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY) && !/YOUR[-_ ]/i.test(cfg.SUPABASE_URL + cfg.SUPABASE_ANON_KEY);
  SM.isDemo = !hasKeys;

  /* =====================================================================
     LIVE MODE  ·  Supabase
     ===================================================================== */
  let sb = null;

  function loadSupabaseLibrary() {
    if (window.supabase) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.39.3/dist/umd/supabase.min.js";
      s.onload = resolve;
      s.onerror = () => reject(new Error("Could not load the Supabase library. Check your internet connection."));
      document.head.appendChild(s);
    });
  }

  async function sbProfile(id) {
    const { data, error } = await sb.from("profiles").select("*").eq("id", id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error("Your profile was not found. Did you run supabase/schema.sql?");
    return data;
  }

  const sbAuth = {
    async init() {
      await loadSupabaseLibrary();
      sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
    },
    async restore() {
      const { data } = await sb.auth.getSession();
      return data.session ? sbProfile(data.session.user.id) : null;
    },
    async signIn(identifier, password) {
      // Login works with an email OR a roll number: the database turns a roll number into an email.
      const { data: email, error: e1 } = await sb.rpc("email_for_login", { identifier });
      if (e1) throw new Error(e1.message);
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw new Error(error.message);
      return sbProfile(data.user.id);
    },
    async signUp(info) {
      if (info.role === "FACULTY") {
        const { data: ok, error } = await sb.rpc("check_faculty_code", { code: info.faculty_code || "" });
        if (error) throw new Error(error.message);
        if (!ok) throw new Error("That faculty access code is not correct.");
      }
      const { data, error } = await sb.auth.signUp({
        email: info.email,
        password: info.password,
        options: { data: { full_name: info.full_name, role: info.role, roll_number: info.roll_number, faculty_code: info.faculty_code } }
      });
      if (error) throw new Error(error.message);
      if (!data.session) return { needsConfirmation: true }; // Supabase is set to "confirm email"
      return { user: await sbProfile(data.user.id) };
    },
    async signOut() { await sb.auth.signOut(); }
  };

  const sbCheck = (res) => { if (res.error) throw new Error(res.error.message); return res.data; };

  const sbDb = {
    async list(table, opts = {}) {
      let q = sb.from(table).select("*");
      for (const [k, v] of Object.entries(opts.eq || {})) q = q.eq(k, v);
      if (opts.order) q = q.order(opts.order, { ascending: opts.asc !== false });
      return sbCheck(await q);
    },
    async insert(table, rows) {
      return sbCheck(await sb.from(table).insert(Array.isArray(rows) ? rows : [rows]).select());
    },
    async update(table, id, patch) {
      return sbCheck(await sb.from(table).update(patch).eq("id", id).select());
    },
    async remove(table, id) {
      return sbCheck(await sb.from(table).delete().eq("id", id));
    },
    async rpc(fn, args) {
      return sbCheck(await sb.rpc(fn, args));
    }
  };

  /* =====================================================================
     DEMO MODE  ·  sample data in the browser
     (the rules below copy what supabase/schema.sql enforces in live mode)
     ===================================================================== */
  const KEY = "skillmatch_demo_v1";
  let store = null;

  const LEVEL_FROM_SCORE = (s) => (s >= 80 ? "ADVANCED" : s >= 50 ? "INTERMEDIATE" : "BEGINNER");
  const syncTask = (t) => {
    t.progress_percent = Math.max(0, Math.min(100, Number(t.progress_percent) || 0));
    t.status = t.progress_percent >= 100 ? "COMPLETED" : t.progress_percent > 0 ? "IN_PROGRESS" : "PENDING";
    return t;
  };

  function seedDemo() {
    const iso = (daysAgo) => new Date(Date.now() - daysAgo * 86400000).toISOString();
    const s = { v: 1, seq: {}, session: null, credentials: {},
      t: { profiles: [], skills: [], student_skills: [], projects: [], project_required_skills: [],
           teams: [], team_members: [], tasks: [], questions: [] } };
    const nid = (table) => (s.seq[table] = (s.seq[table] || 0) + 1);
    const ins = (table, row) => { const r = { id: nid(table), ...row }; s.t[table].push(r); return r; };
    const person = (n, name, email, role, roll) => {
      const id = "u" + n;
      s.t.profiles.push({ id, email, full_name: name, role, roll_number: roll || null, created_at: iso(40) });
      s.credentials[id] = "Password123";
      return id;
    };
    const setSkill = (uid, skillId, level, score) => {
      const ex = s.t.student_skills.find((x) => x.student_id === uid && x.skill_id === skillId);
      if (ex) { ex.level = level; ex.test_score = score; }
      else ins("student_skills", { student_id: uid, skill_id: skillId, level, test_score: score });
    };

    // skills (ids 1-8, same order as supabase/seed.sql)
    [["Java", "Programming"], ["Spring Boot", "Backend"], ["MySQL", "Database"], ["React", "Frontend"],
     ["Python", "Programming"], ["Machine Learning", "AI"], ["Project Management", "Soft Skill"], ["Git", "Tools"]]
      .forEach(([name, category]) => ins("skills", { name, category }));

    // people (all passwords: Password123)  ·  all names are made up
    person(1, "Demo Faculty", "faculty1@college.edu", "FACULTY");
    person(2, "Demo Student", "student1@college.edu", "STUDENT", "DEMO001");
    const NAMES = ["Aarav Mehta", "Diya Nair", "Kabir Rao", "Ishita Verma", "Rohan Das", "Meera Iyer", "Vihaan Reddy",
                   "Ananya Pillai", "Arjun Kulkarni", "Saanvi Bhat", "Aditya Menon", "Navya Joshi", "Karthik Shetty", "Tara Malhotra"];
    NAMES.forEach((name, i) => {
      const uid = person(3 + i, name, name.toLowerCase().replace(" ", ".") + "@college.edu", "STUDENT", "DEMO" + String(i + 2).padStart(3, "0"));
      const scores = [70 + ((i * 3) % 25), 65 + ((i * 5) % 30), 55 + ((i * 7) % 40)];
      [i % 8, (i + 3) % 8, (i + 5) % 8].forEach((p, k) => setSkill(uid, p + 1, LEVEL_FROM_SCORE(scores[k]), scores[k]));
    });
    setSkill("u2", 1, "ADVANCED", 88.5); setSkill("u2", 2, "INTERMEDIATE", 76); setSkill("u2", 3, "ADVANCED", 91);
    // a strong AI team for project 2
    setSkill("u5", 5, "ADVANCED", 91); setSkill("u5", 6, "ADVANCED", 88);
    setSkill("u6", 5, "ADVANCED", 84); setSkill("u6", 6, "INTERMEDIATE", 79);
    setSkill("u7", 5, "INTERMEDIATE", 72); setSkill("u7", 6, "ADVANCED", 81);

    // projects, required skills, modules
    const projects = [
      ["Campus Event Management System", "Full-stack system for college events.", 4, "OPEN", [1, 2, 3]],
      ["AI-Based Attendance System", "Face recognition attendance prototype.", 3, "IN_PROGRESS", [5, 6]],
      ["Skill Portfolio Web App", "Students showcase verified skills.", 3, "OPEN", [4, 8]],
      ["Smart Campus Parking", "AI-based parking slot detection.", 4, "OPEN", [5, 6]]
    ];
    projects.forEach(([title, description, team_size, status, req], i) => {
      const p = ins("projects", { faculty_id: "u1", title, description, team_size, status, assigned_team_id: null, created_at: iso(20 - i) });
      req.forEach((skill_id) => ins("project_required_skills", { project_id: p.id, skill_id, min_level: "INTERMEDIATE" }));
      ["Frontend", "Backend", "Database", "Testing", "Reporting", "Documentation"].forEach((title2, k) =>
        ins("tasks", syncTask({ project_id: p.id, title: title2, description: "", progress_percent: i === 1 ? [20, 10, 15, 0, 0, 0][k] : 0, due_date: null })));
    });

    // teams: #1 approved for project 2, #2 waiting for approval on project 3
    const t1 = ins("teams", { project_id: 2, status: "APPROVED", created_by: "u5", note: "AI team", created_at: iso(8) });
    ["u5", "u6", "u7"].forEach((uid, k) => ins("team_members", { team_id: t1.id, student_id: uid, role_in_team: k === 0 ? "LEADER" : "MEMBER" }));
    s.t.projects[1].assigned_team_id = t1.id;
    const t2 = ins("teams", { project_id: 3, status: "PROPOSED", created_by: "u2", note: "request for approval", created_at: iso(1) });
    ["u2", "u8", "u9"].forEach((uid, k) => ins("team_members", { team_id: t2.id, student_id: uid, role_in_team: k === 0 ? "LEADER" : "MEMBER" }));

    // questions (same 17 as supabase/seed.sql)
    [
      ["Java", "Which keyword is used to inherit a class in Java?", "implements", "extends", "inherits", "super", "B"],
      ["Java", "What is the default value of a boolean in Java?", "true", "false", "null", "0", "B"],
      ["Java", "Which of these is not a Java primitive type?", "int", "boolean", "String", "char", "C"],
      ["Spring Boot", "Which annotation marks a Spring Boot main class?", "@SpringBootApplication", "@EnableAutoConfiguration", "@Configuration", "@Component", "A"],
      ["Spring Boot", "What does @RestController combine?", "@Controller + @ResponseBody", "@Service + @Repository", "@Entity + @Table", "@Bean + @Component", "A"],
      ["MySQL", "Which SQL clause filters rows?", "ORDER BY", "GROUP BY", "WHERE", "HAVING", "C"],
      ["MySQL", "Which command creates a new table?", "MAKE TABLE", "CREATE TABLE", "NEW TABLE", "ADD TABLE", "B"],
      ["React", "What is used to pass data to a child component?", "state", "props", "context", "redux", "B"],
      ["React", "Which hook is used for side effects?", "useState", "useEffect", "useContext", "useReducer", "B"],
      ["Python", "How do you create a list in Python?", "list = {}", "list = []", "list = ()", "list = <>", "B"],
      ["Python", "Which keyword defines a function?", "func", "def", "function", "lambda", "B"],
      ["Git", "Which command stages all changes?", "git add .", "git commit -a", "git stage", "git push", "A"],
      ["Git", "Which command creates a new branch?", "git branch new", "git checkout -b new", "git new branch", "Both A and B", "D"],
      ["Project Management", "What does Agile emphasize?", "Heavy documentation", "Iterative development", "Waterfall phases", "No testing", "B"],
      ["Project Management", "What is a common Agile ceremony?", "Daily Standup", "Annual Review", "Quarterly Audit", "None", "A"],
      ["Machine Learning", "What is supervised learning?", "Learning without labels", "Learning with labeled data", "Reinforcement only", "Unsupervised clustering", "B"],
      ["Machine Learning", "Which library is popular for ML in Python?", "NumPy", "Pandas", "Scikit-learn", "All of the above", "D"]
    ].forEach(([course, question_text, option_a, option_b, option_c, option_d, correct_option]) =>
      ins("questions", { course, question_text, option_a, option_b, option_c, option_d, correct_option, author_id: null, author_name: "System Default", created_at: iso(40) }));
    return s;
  }

  function load() {
    try { const raw = localStorage.getItem(KEY); if (raw) { store = JSON.parse(raw); return; } } catch (e) { /* private mode */ }
    store = seedDemo();
    save();
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* ignore */ } }

  const me = () => (store.session ? store.t.profiles.find((p) => p.id === store.session) : null);
  const needUser = () => { const u = me(); if (!u) throw new Error("Please log in first."); return u; };
  const needFaculty = () => { const u = needUser(); if (u.role !== "FACULTY") throw new Error("Only faculty can do this."); return u; };
  const needStudent = () => { const u = needUser(); if (u.role !== "STUDENT") throw new Error("Only students can do this."); return u; };
  const nextId = (table) => (store.seq[table] = (store.seq[table] || 0) + 1);
  const table = (name) => { const t = store.t[name]; if (!t) throw new Error("Unknown table: " + name); return t; };

  const demoDb = {
    async list(name, opts = {}) {
      needUser();
      let rows;
      if (name === "question_bank") rows = store.t.questions.map(({ correct_option, author_id, ...rest }) => rest); // no answers
      else if (name === "questions") rows = me().role === "FACULTY" ? store.t.questions : [];
      else rows = table(name);
      rows = clone(rows);
      for (const [k, v] of Object.entries(opts.eq || {})) rows = rows.filter((r) => same(r[k], v));
      if (opts.order) {
        const k = opts.order, dir = opts.asc === false ? -1 : 1;
        rows.sort((a, b) => (typeof a[k] === "string" ? a[k].localeCompare(b[k]) : a[k] - b[k]) * dir);
      }
      return rows;
    },

    async insert(name, rows) {
      const user = needUser();
      const out = [];
      for (const raw of Array.isArray(rows) ? rows : [rows]) {
        if (["teams", "team_members", "profiles"].includes(name)) throw new Error("permission denied for table " + name);
        if (["projects", "project_required_skills", "tasks", "questions"].includes(name)) needFaculty();
        let row = { ...raw };
        const now = new Date().toISOString();
        if (name === "skills") {
          if (table("skills").some((x) => x.name.toLowerCase() === String(row.name).toLowerCase())) throw new Error("This skill already exists.");
          row = { category: "General", ...row };
        } else if (name === "student_skills") {
          needStudent();
          if (!same(row.student_id, user.id)) throw new Error("new row violates row-level security policy for table student_skills");
          if (table(name).some((x) => same(x.student_id, row.student_id) && same(x.skill_id, row.skill_id))) throw new Error("You already have this skill.");
          row = { student_id: row.student_id, skill_id: row.skill_id, level: row.level || "BEGINNER", test_score: 0 }; // score can never be written directly
        } else if (name === "projects") {
          if (!same(row.faculty_id, user.id)) throw new Error("new row violates row-level security policy for table projects");
          row = { description: "", team_size: 3, status: "OPEN", assigned_team_id: null, created_at: now, ...row };
        } else if (name === "project_required_skills") {
          row = { min_level: "INTERMEDIATE", ...row };
        } else if (name === "tasks") {
          row = syncTask({ description: "", progress_percent: 0, due_date: null, ...row });
        } else if (name === "questions") {
          row = { ...row, author_id: user.id, author_name: user.full_name, created_at: now };
        }
        row.id = nextId(name);
        table(name).push(row);
        out.push(clone(row));
      }
      save();
      return out;
    },

    async update(name, id, patch) {
      const user = needUser();
      const row = table(name).find((r) => same(r.id, id));
      if (!row) throw new Error("Row not found.");
      if (name === "student_skills") {
        if (!same(row.student_id, user.id)) throw new Error("You can only change your own skills.");
        if (patch.level) row.level = patch.level;
      } else if (name === "projects" || name === "tasks") {
        needFaculty();
        Object.assign(row, patch);
        if (name === "tasks") syncTask(row);
      } else throw new Error("permission denied for table " + name);
      save();
      return [clone(row)];
    },

    async remove(name, id) {
      const user = needUser();
      const arr = table(name);
      const i = arr.findIndex((r) => same(r.id, id));
      if (i < 0) return null;
      if (name === "questions") { needFaculty(); if (!same(arr[i].author_id, user.id)) throw new Error("You can only delete your own questions."); }
      else if (name === "tasks" || name === "project_required_skills") needFaculty();
      else throw new Error("permission denied for table " + name);
      arr.splice(i, 1);
      save();
      return null;
    },

    // The same four actions that supabase/schema.sql defines as database functions.
    async rpc(fn, a) {
      const t = store.t;
      if (fn === "submit_test") {
        const user = needStudent();
        const qs = t.questions.filter((q) => q.course.toLowerCase() === String(a.p_course).toLowerCase());
        if (!qs.length) throw new Error("No questions found for " + a.p_course);
        const answers = a.p_answers || {};
        const correct = qs.filter((q) => String(answers[String(q.id)] || "").toUpperCase() === q.correct_option).length;
        const score = Math.round((correct * 10000) / qs.length) / 100;
        const level = LEVEL_FROM_SCORE(score);
        let skill = t.skills.find((x) => x.name.toLowerCase() === String(a.p_course).toLowerCase());
        if (!skill) { skill = { id: nextId("skills"), name: String(a.p_course).trim(), category: "General" }; t.skills.push(skill); }
        const ex = t.student_skills.find((x) => same(x.student_id, user.id) && same(x.skill_id, skill.id));
        if (ex) { ex.level = level; ex.test_score = score; }
        else t.student_skills.push({ id: nextId("student_skills"), student_id: user.id, skill_id: skill.id, level, test_score: score });
        save();
        return { score, correct, total: qs.length, level, skill_id: skill.id };
      }

      if (fn === "propose_team") {
        const user = needStudent();
        const project = t.projects.find((p) => same(p.id, a.p_project_id));
        if (!project) throw new Error("Project not found");
        if (project.assigned_team_id != null) throw new Error(`This project is already assigned to Team #${project.assigned_team_id}. Choose a different project.`);
        if (t.teams.some((x) => same(x.project_id, project.id) && ["APPROVED", "ACTIVE"].includes(x.status))) throw new Error("A team is already approved for this project.");
        const team = { id: nextId("teams"), project_id: project.id, status: "PROPOSED", created_by: user.id, note: String(a.p_note || "").slice(0, 500), created_at: new Date().toISOString() };
        t.teams.push(team);
        t.team_members.push({ id: nextId("team_members"), team_id: team.id, student_id: user.id, role_in_team: "LEADER" });
        new Set(a.p_member_ids || []).forEach((sid) => {
          const p = t.profiles.find((x) => same(x.id, sid));
          if (p && p.role === "STUDENT" && p.id !== user.id) t.team_members.push({ id: nextId("team_members"), team_id: team.id, student_id: p.id, role_in_team: "MEMBER" });
        });
        save();
        return { id: team.id, status: "PROPOSED" };
      }

      if (fn === "decide_team") {
        needFaculty();
        const team = t.teams.find((x) => same(x.id, a.p_team_id));
        if (!team) throw new Error("Team not found");
        const project = t.projects.find((p) => same(p.id, team.project_id));
        const action = String(a.p_action || "").toUpperCase();
        if (action === "APPROVE") {
          if (project.assigned_team_id != null && !same(project.assigned_team_id, team.id)) throw new Error(`Project already assigned to Team #${project.assigned_team_id}`);
          team.status = "APPROVED";
          project.assigned_team_id = team.id;
          project.status = "IN_PROGRESS";
          t.teams.forEach((o) => { if (same(o.project_id, project.id) && o.id !== team.id && o.status === "PROPOSED") o.status = "REJECTED"; });
        } else if (action === "REJECT") team.status = "REJECTED";
        else throw new Error("Action must be APPROVE or REJECT");
        save();
        return { team_id: team.id, action };
      }

      if (fn === "set_task_progress") {
        const user = needUser();
        const task = t.tasks.find((x) => same(x.id, a.p_task_id));
        if (!task) throw new Error("Module not found");
        const project = t.projects.find((p) => same(p.id, task.project_id));
        const isLeader = project.assigned_team_id != null &&
          t.team_members.some((m) => same(m.team_id, project.assigned_team_id) && same(m.student_id, user.id) && m.role_in_team === "LEADER");
        if (user.role !== "FACULTY" && !isLeader) throw new Error("Only faculty or the team leader can update progress");
        task.progress_percent = a.p_percent;
        syncTask(task);
        save();
        return { task_id: task.id };
      }
      throw new Error("Unknown function: " + fn);
    }
  };

  const demoAuth = {
    async init() { load(); },
    async restore() { const u = me(); return u ? clone(u) : null; },
    async signIn(identifier, password) {
      const id = String(identifier || "").trim().toLowerCase();
      const p = store.t.profiles.find((x) => x.email === id || (x.roll_number || "").toLowerCase() === id);
      if (!p || store.credentials[p.id] !== password) throw new Error("Invalid login credentials");
      store.session = p.id;
      save();
      return clone(p);
    },
    async signUp(info) {
      const email = String(info.email).trim().toLowerCase();
      const roll = info.role === "STUDENT" && info.roll_number ? String(info.roll_number).trim().toUpperCase() : null;
      if (store.t.profiles.some((p) => p.email === email)) throw new Error("This email is already registered.");
      if (roll && store.t.profiles.some((p) => p.roll_number === roll)) throw new Error("This roll number is already registered.");
      if (info.role === "FACULTY" && info.faculty_code !== cfg.DEMO_FACULTY_CODE) throw new Error("That faculty access code is not correct.");
      const id = "u" + (store.t.profiles.length + 1 + Math.floor(Math.random() * 100000));
      const profile = { id, email, full_name: info.full_name.trim(), role: info.role, roll_number: roll, created_at: new Date().toISOString() };
      store.t.profiles.push(profile);
      store.credentials[id] = info.password;
      store.session = id;
      save();
      return { user: clone(profile) };
    },
    async signOut() { store.session = null; save(); }
  };

  SM.demo = { reset() { try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ } location.reload(); } };
  SM.db = SM.isDemo ? demoDb : sbDb;
  SM.auth = SM.isDemo ? demoAuth : sbAuth;
})();
