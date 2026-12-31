/* =====================================================================
   pages/faculty.js · everything a FACULTY member sees
   ctx = { user, params, go(route, params), rerender(), mount(node) }
   ===================================================================== */
(function () {
  const SM = (window.SM = window.SM || {});
  const { h } = SM;
  const L = () => SM.logic;
  const S = () => SM.shared;

  const DEFAULT_MODULES = ["Frontend", "Backend", "Database", "Testing", "Reporting", "Documentation"];

  // A page with a project dropdown. The chosen project lives in the URL (?project=2),
  // so reloading or re-rendering the page keeps your choice.
  function withProject(ctx, title, subtitle, snap, build) {
    if (!snap.projects.length) return h("div", null, SM.pageHeader(title), SM.empty("Create a project first."));
    const chosen = snap.projectById.get(String(ctx.params.project)) || snap.projects[0];
    return h("div", null, SM.pageHeader(title, subtitle),
      SM.card(null, S().projectPicker(snap.projects, chosen.id, (id) => ctx.go(ctx.route, { project: id }))),
      build(chosen));
  }

  const routes = {
    /* ---------------- Projects ---------------- */
    projects: {
      label: "Projects", icon: "folder",
      async render(ctx) {
        const snap = await L().snapshot();
        return h("div", null,
          SM.pageHeader("Projects", "All projects. You can change the status of your own.",
            h("button", { class: "btn", type: "button", onclick: () => ctx.go("create") }, "New project")),
          SM.card(null, SM.table([
            { label: "Project", render: (p) => h("div", null, h("strong", null, p.title), p.description ? h("div", { class: "muted small" }, p.description) : null) },
            { label: "Needs", render: (p) => h("div", { class: "chips" }, L().requiredOf(snap, p.id).map((r) => SM.chip(L().skillName(snap, r.skill_id)))) },
            { label: "Team size", key: "team_size" },
            { label: "Status", render: (p) => (SM.same(p.faculty_id, ctx.user.id)
              ? SM.select(["OPEN", "IN_PROGRESS", "COMPLETED", "CANCELLED"].map((s) => ({ value: s, label: SM.pretty(s) })), p.status, {
                  "aria-label": "Status of " + p.title,
                  onchange: (e) => SM.run(null, async () => { await SM.db.update("projects", p.id, { status: e.target.value }); SM.toast("Status updated", "success"); })
                })
              : SM.badge(p.status)) },
            { label: "Team", render: (p) => (p.assigned_team_id ? "Team #" + p.assigned_team_id : "—") }
          ], snap.projects, { empty: "No projects yet." })));
      }
    },

    /* ---------------- Create project ---------------- */
    create: {
      label: "Create Project", icon: "plus",
      async render(ctx) {
        const skills = await SM.db.list("skills", { order: "name" });
        const title = h("input", { type: "text", maxlength: 120, placeholder: "e.g. Library Management System" });
        const desc = h("textarea", { rows: 3, maxlength: 600, placeholder: "What will the team build?" });
        const size = h("input", { type: "number", min: 1, max: 10, value: 3 });
        const modules = h("textarea", { rows: 6, value: DEFAULT_MODULES.join("\n") });
        const chosen = new Map(); // skill id -> level select
        const skillRows = h("div", { class: "pick-list" }, skills.map((s) => {
          const lvl = SM.select(S().levels, "INTERMEDIATE", { disabled: true, "aria-label": "Minimum level for " + s.name });
          const box = h("input", { type: "checkbox", onchange: (e) => { lvl.disabled = !e.target.checked; e.target.checked ? chosen.set(s.id, lvl) : chosen.delete(s.id); } });
          return h("label", { class: "pick-row" }, box, h("span", null, h("strong", null, s.name), " ", h("span", { class: "muted small" }, s.category)), lvl);
        }));
        const save = h("button", { class: "btn", type: "button" }, "Create project");
        save.addEventListener("click", () => SM.run(save, async () => {
          if (!title.value.trim()) throw new Error("Please enter a project title.");
          const [p] = await SM.db.insert("projects", {
            faculty_id: ctx.user.id, title: title.value.trim(), description: desc.value.trim(),
            team_size: Math.max(1, Math.min(10, Number(size.value) || 3)), status: "OPEN"
          });
          if (chosen.size) await SM.db.insert("project_required_skills", [...chosen].map(([id, sel]) => ({ project_id: p.id, skill_id: id, min_level: sel.value })));
          const mods = modules.value.split("\n").map((m) => m.trim()).filter(Boolean);
          if (mods.length) await SM.db.insert("tasks", mods.map((m) => ({ project_id: p.id, title: m, progress_percent: 0 })));
          SM.toast("Project created", "success");
          ctx.go("projects");
        }));
        return h("div", null,
          SM.pageHeader("Create Project", "Students will see it under “Matching Projects”."),
          SM.card("Basics", h("div", null, SM.field("Title", title), SM.field("Description", desc), SM.field("Recommended team size", size))),
          SM.card("Required skills", skillRows),
          SM.card("Modules (one per line)", modules),
          h("div", { class: "btn-row" }, save));
      }
    },

    /* ---------------- Recommend students ---------------- */
    recommend: {
      label: "Recommend Students", icon: "search",
      async render(ctx) {
        const snap = await L().snapshot();
        return withProject(ctx, "Recommend Students", "Ranked by 60% skill level + 40% test score on the skills the project needs.", snap, (p) =>
          SM.card(p.title, SM.table([
            { label: "Student", render: (r) => h("div", null, h("strong", null, r.student.full_name), h("div", { class: "muted small" }, r.student.roll_number || "")) },
            { label: "Match score", render: (r) => SM.barWithLabel(r.score) },
            { label: "Skills", render: (r) => `${r.matched}/${r.required || r.matched}` },
            { label: "Details", render: (r) => h("span", { class: "small muted" }, r.skills.join(", ")) }
          ], L().recommendStudents(snap, p.id), { empty: "No student has the skills this project needs yet." })));
      }
    },

    /* ---------------- Skill gap of a team ---------------- */
    gap: {
      label: "Skill Gap", icon: "alert",
      async render(ctx) {
        const snap = await L().snapshot();
        return withProject(ctx, "Skill Gap", "How well does a team cover the skills the project needs?", snap, (p) => {
          const teams = L().teamsOf(snap, p.id);
          if (!teams.length) return SM.card(null, SM.empty("No team has been proposed for this project yet."));
          return h("div", null, teams.map((t) => {
            const ids = L().membersOf(snap, t.id).map((m) => m.student_id);
            return SM.card(`Team #${t.id} · ${ids.map((i) => L().userName(snap, i)).join(", ")}`, S().gapPanel(snap, p.id, ids, "Best member for each skill"), SM.badge(t.status));
          }));
        });
      }
    },

    /* ---------------- Approvals ---------------- */
    approvals: {
      label: "Team Approvals", icon: "approve",
      async render(ctx) {
        const snap = await L().snapshot();
        const pending = snap.teams.filter((t) => t.status === "PROPOSED");
        const decide = (btn, team, action) => SM.run(btn, async () => {
          await SM.db.rpc("decide_team", { p_team_id: team.id, p_action: action });
          SM.toast(action === "APPROVE" ? "Team approved — project is now in progress" : "Team rejected", "success");
          ctx.rerender();
        });
        return h("div", null,
          SM.pageHeader("Team Approvals", "Approving a team assigns the project to it and rejects other proposals for that project."),
          pending.length ? pending.map((t) => {
            const p = snap.projectById.get(String(t.project_id));
            const ids = L().membersOf(snap, t.id).map((m) => m.student_id);
            const ok = h("button", { class: "btn", type: "button" }, "Approve");
            const no = h("button", { class: "btn btn-danger", type: "button" }, "Reject");
            ok.addEventListener("click", () => decide(ok, t, "APPROVE"));
            no.addEventListener("click", () => decide(no, t, "REJECT"));
            const already = p && p.assigned_team_id != null;
            return SM.card(`${p ? p.title : "Project"} · Team #${t.id}`, h("div", null,
              h("p", null, h("strong", null, "Members: "), L().membersOf(snap, t.id).map((m) => `${L().userName(snap, m.student_id)}${m.role_in_team === "LEADER" ? " (leader)" : ""}`).join(", ")),
              p && ids.length !== p.team_size ? h("p", { class: "warn-text" }, `Heads up: ${ids.length} members, project recommends ${p.team_size}.`) : null,
              t.note ? h("p", { class: "muted" }, "“" + t.note + "”") : null,
              p ? S().gapPanel(snap, p.id, ids, "Best member for each skill") : null,
              already ? h("p", { class: "warn-text" }, "This project already has an approved team.") : h("div", { class: "btn-row" }, ok, no)));
          }) : SM.card(null, SM.empty("No pending proposals 🎉")),
          SM.card("History", SM.table([
            { label: "Project", render: (t) => (snap.projectById.get(String(t.project_id)) || {}).title },
            { label: "Team", render: (t) => "#" + t.id },
            { label: "Date", render: (t) => SM.date(t.created_at) },
            { label: "Status", render: (t) => SM.badge(t.status) }
          ], snap.teams.filter((t) => t.status !== "PROPOSED"), { empty: "Nothing decided yet." })));
      }
    },

    /* ---------------- Progress ---------------- */
    progress: {
      label: "Project Progress", icon: "layers",
      async render(ctx) {
        const snap = await L().snapshot();
        return withProject(ctx, "Project Progress", "Faculty can update any module.", snap, (p) =>
          SM.card(p.title, S().progressView(snap, p, true, ctx.rerender)));
      }
    },

    /* ---------------- Performance ---------------- */
    performance: {
      label: "Team Performance", icon: "chart",
      async render(ctx) {
        const snap = await L().snapshot();
        return withProject(ctx, "Team Performance", "Index = 60% average module progress + 40% team skill average.", snap, (p) =>
          SM.card(p.title, S().perfView(snap, p)));
      }
    },

    /* ---------------- Question bank ---------------- */
    questions: {
      label: "Question Bank", icon: "help",
      async render(ctx) {
        const [qs, skills] = await Promise.all([SM.db.list("questions", { order: "course" }), SM.db.list("skills", { order: "name" })]);
        const course = h("input", { type: "text", list: "course-list", placeholder: "e.g. Java", maxlength: 60 });
        const list = h("datalist", { id: "course-list" }, skills.map((s) => h("option", { value: s.name })));
        const q = h("textarea", { rows: 2, maxlength: 400, placeholder: "Type the question" });
        const opts = ["a", "b", "c", "d"].map((k) => h("input", { type: "text", maxlength: 200, placeholder: "Option " + k.toUpperCase() }));
        const correct = SM.select(["A", "B", "C", "D"].map((k) => ({ value: k, label: k })), "A");
        const add = h("button", { class: "btn", type: "button" }, "Add question");
        add.addEventListener("click", () => SM.run(add, async () => {
          if (!course.value.trim() || !q.value.trim() || opts.some((o) => !o.value.trim())) throw new Error("Fill in the course, the question and all four options.");
          await SM.db.insert("questions", {
            course: course.value.trim(), question_text: q.value.trim(),
            option_a: opts[0].value.trim(), option_b: opts[1].value.trim(), option_c: opts[2].value.trim(), option_d: opts[3].value.trim(),
            correct_option: correct.value
          });
          SM.toast("Question added", "success");
          ctx.rerender();
        }));
        return h("div", null,
          SM.pageHeader("Question Bank", `${qs.length} questions. Students never see the correct answers.`),
          SM.card("Add a question", h("div", null, list, SM.field("Course / skill", course), SM.field("Question", q),
            h("div", { class: "grid-2" }, opts.map((o, i) => SM.field("Option " + "ABCD"[i], o))), SM.field("Correct answer", correct), h("div", { class: "btn-row" }, add))),
          SM.card("All questions", SM.table([
            { label: "Course", key: "course" },
            { label: "Question", key: "question_text" },
            { label: "Answer", render: (r) => r.correct_option },
            { label: "Author", render: (r) => r.author_name || "—" },
            { label: "", render: (r) => (SM.same(r.author_id, ctx.user.id)
              ? h("button", { class: "btn btn-small btn-danger", type: "button", onclick: (e) => confirm("Delete this question?") && SM.run(e.target, async () => { await SM.db.remove("questions", r.id); ctx.rerender(); }) }, "Delete")
              : null) }
          ], qs, { empty: "No questions yet." })));
      }
    },

    /* ---------------- Reports ---------------- */
    reports: {
      label: "Reports", icon: "file",
      async render(ctx) {
        const [snap, qs] = await Promise.all([L().snapshot(), SM.db.list("questions")]);
        const pending = snap.teams.filter((t) => t.status === "PROPOSED").length;
        const text = L().reportText(snap, ctx.user.full_name, pending, qs.length);
        return h("div", null,
          SM.pageHeader("Reports", "A summary of every project. Download it or print it.", [
            h("button", { class: "btn", type: "button", onclick: () => SM.download("skillmatch-report.txt", text) }, "Download .txt"),
            h("button", { class: "btn btn-ghost", type: "button", onclick: () => window.print() }, "Print")
          ]),
          h("div", { class: "stats" },
            SM.stat("Projects", snap.projects.length), SM.stat("Students", snap.students.length),
            SM.stat("Questions", qs.length), SM.stat("Pending approvals", pending, null, pending ? "warn" : null)),
          h("pre", { class: "report" }, text));
      }
    }
  };

  SM.pages = SM.pages || {};
  SM.pages.FACULTY = { home: "projects", routes };
})();
