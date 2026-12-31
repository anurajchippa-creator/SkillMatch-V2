/* =====================================================================
   pages/student.js · everything a STUDENT sees
   Each route is { label, icon, render(ctx) } and render returns a DOM node.
   ctx = { user, params, go(route, params), rerender() }
   ===================================================================== */
(function () {
  const SM = (window.SM = window.SM || {});
  const { h } = SM;
  const L = () => SM.logic;
  const S = () => SM.shared;

  const myTeamProjects = (snap, user) =>
    L().teamsForStudent(snap, user.id).filter((x) => x.project && ["APPROVED", "ACTIVE"].includes(x.team.status) && SM.same(x.project.assigned_team_id, x.team.id));

  const routes = {
    /* ---------------- My profile ---------------- */
    profile: {
      label: "My Profile", icon: "user",
      async render(ctx) {
        const snap = await L().snapshot();
        const sum = L().studentSummary(snap, ctx.user.id);
        const mine = L().skillsOf(snap, ctx.user.id);
        const teams = L().teamsForStudent(snap, ctx.user.id);
        return h("div", null,
          SM.pageHeader("My Profile", `Welcome back, ${ctx.user.full_name}`),
          h("div", { class: "stats" },
            SM.stat("Roll number", ctx.user.roll_number || "—"),
            SM.stat("Skills added", sum.total),
            SM.stat("Skills verified by test", sum.verified, "Take a test to verify a skill", "ok"),
            SM.stat("Average test score", SM.pct(sum.avg), "verified skills only", sum.avg >= 60 ? "ok" : "warn")),
          SM.card("My skills", SM.table([
            { label: "Skill", render: (s) => L().skillName(snap, s.skill_id) },
            { label: "Level", render: (s) => SM.badge(s.level, "info") },
            { label: "Test score", render: (s) => (Number(s.test_score) > 0 ? SM.barWithLabel(s.test_score) : h("span", { class: "muted" }, "Not tested")) }
          ], mine, { empty: "You have not added any skills yet. Open “Add Skill”." })),
          SM.card("My teams", SM.table([
            { label: "Project", render: (x) => (x.project ? x.project.title : "—") },
            { label: "Team", render: (x) => "#" + x.team.id },
            { label: "My role", render: (x) => SM.badge(x.role) },
            { label: "Status", render: (x) => SM.badge(x.team.status) }
          ], teams, { empty: "You are not in any team yet." })));
      }
    },

    /* ---------------- Add / edit skills ---------------- */
    skills: {
      label: "Add Skill", icon: "plus",
      async render(ctx) {
        const snap = await L().snapshot();
        const mine = L().skillsOf(snap, ctx.user.id);
        const available = snap.skills.filter((s) => !mine.some((m) => SM.same(m.skill_id, s.id)));
        const skillSel = SM.select(available.map((s) => ({ value: s.id, label: `${s.name} · ${s.category}` })), available[0] && available[0].id);
        const levelSel = SM.select(S().levels, "BEGINNER");
        const addBtn = h("button", { class: "btn", type: "button" }, "Add skill");
        addBtn.addEventListener("click", () => SM.run(addBtn, async () => {
          if (!available.length) throw new Error("You already have every skill. Create a new one below.");
          await SM.db.insert("student_skills", { student_id: ctx.user.id, skill_id: skillSel.value, level: levelSel.value });
          SM.toast("Skill added. Now take a test to verify it!", "success");
          ctx.rerender();
        }));

        const nameIn = h("input", { type: "text", placeholder: "e.g. Docker", maxlength: 60 });
        const catIn = h("input", { type: "text", placeholder: "e.g. Tools", maxlength: 40 });
        const newBtn = h("button", { class: "btn btn-ghost", type: "button" }, "Create new skill");
        newBtn.addEventListener("click", () => SM.run(newBtn, async () => {
          const name = nameIn.value.trim();
          if (!name) throw new Error("Type a skill name first.");
          const [created] = await SM.db.insert("skills", { name, category: catIn.value.trim() || "General" });
          await SM.db.insert("student_skills", { student_id: ctx.user.id, skill_id: created.id, level: "BEGINNER" });
          SM.toast(`“${name}” created and added to your profile`, "success");
          ctx.rerender();
        }));

        return h("div", null,
          SM.pageHeader("Add Skill", "Pick the skills you have and say how good you think you are. A test later gives the real score."),
          SM.card("Choose an existing skill", h("div", { class: "form-row" },
            SM.field("Skill", skillSel), SM.field("My level", levelSel), addBtn)),
          SM.card("Skill not in the list?", h("div", { class: "form-row" },
            SM.field("Skill name", nameIn), SM.field("Category", catIn), newBtn)),
          SM.card("My skills — change level", SM.table([
            { label: "Skill", render: (s) => L().skillName(snap, s.skill_id) },
            { label: "Level", render: (s) => SM.select(S().levels, s.level, {
              "aria-label": "Level for " + L().skillName(snap, s.skill_id),
              onchange: (e) => SM.run(null, async () => { await SM.db.update("student_skills", s.id, { level: e.target.value }); SM.toast("Level updated", "success"); })
            }) },
            { label: "Test score", render: (s) => (Number(s.test_score) > 0 ? SM.pct(s.test_score) : "Not tested") }
          ], mine, { empty: "Nothing yet." })));
      }
    },

    /* ---------------- Skill test ---------------- */
    test: {
      label: "Take Test", icon: "test",
      async render(ctx) {
        const bank = await SM.db.list("question_bank");
        const courses = [...new Set(bank.map((q) => q.course))].sort();
        if (!courses.length) return h("div", null, SM.pageHeader("Skill Test"), SM.empty("No questions have been added yet."));
        const course = ctx.params.course && courses.includes(ctx.params.course) ? ctx.params.course : null;

        if (!course) {
          return h("div", null,
            SM.pageHeader("Skill Test", "Pick a course. Your score sets the level of that skill on your profile."),
            h("div", { class: "grid-cards" }, courses.map((c) => {
              const n = bank.filter((q) => q.course === c).length;
              return h("button", { class: "pick-card", type: "button", onclick: () => ctx.go("test", { course: c }) },
                h("strong", null, c), h("span", { class: "muted small" }, `${n} questions`));
            })));
        }

        const qs = bank.filter((q) => q.course === course);
        const answers = {};
        const form = h("div", { class: "quiz" }, qs.map((q, i) =>
          h("fieldset", { class: "question" },
            h("legend", null, `${i + 1}. ${q.question_text}`),
            ["A", "B", "C", "D"].map((k) =>
              h("label", { class: "option" },
                h("input", { type: "radio", name: "q" + q.id, onchange: () => (answers[q.id] = k) }),
                h("span", null, `${k}. ${q["option_" + k.toLowerCase()]}`))))));
        const submit = h("button", { class: "btn", type: "button" }, "Submit test");
        submit.addEventListener("click", () => SM.run(submit, async () => {
          if (Object.keys(answers).length < qs.length && !confirm(`You answered ${Object.keys(answers).length} of ${qs.length}. Submit anyway?`)) return;
          const res = await SM.db.rpc("submit_test", { p_course: course, p_answers: answers });
          const r = Array.isArray(res) ? res[0] : res;
          ctx.mount(h("div", null,
            SM.pageHeader("Test result", course),
            h("div", { class: "stats" },
              SM.stat("Score", SM.pct(r.score), `${r.correct} of ${r.total} correct`, r.score >= 50 ? "ok" : "warn"),
              h("div", { class: "stat" }, h("div", { class: "stat-label" }, "New level"), h("div", { class: "stat-value" }, SM.badge(r.level, "info")))),
            h("p", null, "Your profile now shows this verified score."),
            h("div", { class: "btn-row" },
              h("button", { class: "btn", type: "button", onclick: () => ctx.go("profile") }, "View my profile"),
              h("button", { class: "btn btn-ghost", type: "button", onclick: () => ctx.go("test") }, "Take another test"))));
        }));
        return h("div", null,
          SM.pageHeader(`${course} test`, `${qs.length} questions · one correct answer each`,
            h("button", { class: "btn btn-ghost", type: "button", onclick: () => ctx.go("test") }, "Back")),
          form, h("div", { class: "btn-row" }, submit));
      }
    },

    /* ---------------- Projects that match me ---------------- */
    matching: {
      label: "Matching Projects", icon: "target",
      async render(ctx) {
        const snap = await L().snapshot();
        const rows = L().matchProjectsForStudent(snap, ctx.user.id);
        return h("div", null,
          SM.pageHeader("Matching Projects", "Open projects ranked by how many required skills you already have."),
          SM.table([
            { label: "Project", render: (r) => h("strong", null, r.project.title) },
            { label: "Match", render: (r) => SM.barWithLabel(r.pct) },
            { label: "Skills matched", render: (r) => `${r.matched} / ${r.total}` },
            { label: "Still missing", render: (r) => (r.missing.length ? h("div", { class: "chips" }, r.missing.map((m) => SM.chip(m, "warn"))) : "Nothing 🎉") },
            { label: "", render: (r) => h("button", { class: "btn btn-small", type: "button", onclick: () => ctx.go("propose", { project: r.project.id }) }, "Propose team") }
          ], rows, { empty: "There are no open projects right now." }));
      }
    },

    /* ---------------- Propose a team ---------------- */
    propose: {
      label: "Propose Team", icon: "users",
      async render(ctx) {
        const snap = await L().snapshot();
        const open = snap.projects.filter((p) => p.status === "OPEN" && p.assigned_team_id == null);
        const mineProposals = L().teamsForStudent(snap, ctx.user.id).filter((x) => x.role === "LEADER");
        const proposals = SM.card("My proposals", SM.table([
          { label: "Project", render: (x) => (x.project ? x.project.title : "—") },
          { label: "Team", render: (x) => "#" + x.team.id },
          { label: "Members", render: (x) => L().membersOf(snap, x.team.id).length },
          { label: "Status", render: (x) => SM.badge(x.team.status) }
        ], mineProposals, { empty: "You have not proposed a team yet." }));
        if (!open.length) return h("div", null, SM.pageHeader("Propose a Team"), SM.empty("No open projects to propose for."), proposals);

        const wanted = open.find((p) => SM.same(p.id, ctx.params.project)) || open[0];
        const picked = new Set();
        const note = h("textarea", { rows: 2, maxlength: 500, placeholder: "Why is this a good team? (optional)" });
        const counter = h("p", { class: "muted small" });
        const gapBox = h("div");
        let current = wanted;
        const update = () => {
          const need = current.team_size;
          counter.textContent = `You + ${picked.size} teammate(s) = ${picked.size + 1} of ${need} recommended.` +
            (picked.size + 1 !== need ? " (You can still send it — faculty decides.)" : "");
          gapBox.replaceChildren(S().gapPanel(snap, current.id, [ctx.user.id, ...picked], "You + selected teammates"));
        };
        const projSel = S().projectPicker(open, wanted.id, (id) => { current = open.find((p) => SM.same(p.id, id)); update(); });
        const others = snap.students.filter((s) => s.id !== ctx.user.id);
        const list = h("div", { class: "pick-list" }, others.map((s) => {
          const sk = L().skillsOf(snap, s.id).map((x) => L().skillName(snap, x.skill_id)).join(", ") || "no skills yet";
          return h("label", { class: "pick-row" },
            h("input", { type: "checkbox", onchange: (e) => { e.target.checked ? picked.add(s.id) : picked.delete(s.id); update(); } }),
            h("span", null, h("strong", null, s.full_name), " ", h("span", { class: "muted small" }, `${s.roll_number || ""} · ${sk}`)));
        }));
        const send = h("button", { class: "btn", type: "button" }, "Send proposal");
        send.addEventListener("click", () => SM.run(send, async () => {
          await SM.db.rpc("propose_team", { p_project_id: current.id, p_member_ids: [...picked], p_note: note.value });
          SM.toast("Proposal sent to faculty", "success");
          ctx.rerender();
        }));
        update();
        return h("div", null,
          SM.pageHeader("Propose a Team", "Choose a project and your teammates. You become the team leader."),
          SM.card(null, h("div", null, projSel, SM.field("Note", note))),
          SM.card("Pick teammates", h("div", null, counter, list)),
          SM.card("Skill gap of this team", gapBox),
          h("div", { class: "btn-row" }, send), proposals);
      }
    },

    /* ---------------- Skill gap (me alone) ---------------- */
    gap: {
      label: "Skill Gap", icon: "alert",
      async render(ctx) {
        const snap = await L().snapshot();
        if (!snap.projects.length) return h("div", null, SM.pageHeader("Skill Gap"), SM.empty("No projects yet."));
        const holder = h("div");
        const show = (id) => holder.replaceChildren(S().gapPanel(snap, id, [ctx.user.id], "Based on your own skills"));
        show(snap.projects[0].id);
        return h("div", null,
          SM.pageHeader("Skill Gap", "See how your skills compare with what a project asks for."),
          SM.card(null, S().projectPicker(snap.projects, snap.projects[0].id, show)), SM.card("Result", holder));
      }
    },

    /* ---------------- Progress ---------------- */
    progress: {
      label: "Project Progress", icon: "layers",
      async render(ctx) {
        const snap = await L().snapshot();
        const mine = myTeamProjects(snap, ctx.user);
        if (!mine.length) return h("div", null, SM.pageHeader("Project Progress"), SM.empty("Your team has no approved project yet. Once faculty approves a proposal it appears here."));
        return h("div", null, SM.pageHeader("Project Progress", "Team leaders can update module progress."),
          mine.map((x) => SM.card(x.project.title, S().progressView(snap, x.project, x.role === "LEADER", ctx.rerender))));
      }
    },

    /* ---------------- Performance ---------------- */
    performance: {
      label: "Team Performance", icon: "chart",
      async render(ctx) {
        const snap = await L().snapshot();
        const mine = myTeamProjects(snap, ctx.user);
        if (!mine.length) return h("div", null, SM.pageHeader("Team Performance"), SM.empty("Your team has no approved project yet."));
        return h("div", null, SM.pageHeader("Team Performance"), mine.map((x) => SM.card(x.project.title, S().perfView(snap, x.project))));
      }
    },

    /* ---------------- All projects ---------------- */
    projects: {
      label: "All Projects", icon: "folder",
      async render() {
        const snap = await L().snapshot();
        return h("div", null, SM.pageHeader("All Projects"), SM.card(null, S().projectsTable(snap)));
      }
    }
  };

  SM.pages = SM.pages || {};
  SM.pages.STUDENT = { home: "profile", routes };
})();
