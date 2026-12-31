/* =====================================================================
   pages/shared.js · building blocks used by BOTH the student and faculty pages
   ===================================================================== */
(function () {
  const SM = (window.SM = window.SM || {});
  const { h } = SM;
  const L = () => SM.logic;
  SM.shared = {};

  // Dropdown of projects. `onchange` gets the chosen id.
  SM.shared.projectPicker = (projects, selected, onchange, label = "Project") =>
    SM.field(label, SM.select(projects.map((p) => ({ value: p.id, label: p.title })), selected, {
      onchange: (e) => onchange(e.target.value)
    }));

  // Skill gap table + coverage summary.
  SM.shared.gapPanel = (snap, projectId, studentIds, who) => {
    const g = L().skillGap(snap, projectId, studentIds);
    if (!g.rows.length) return SM.empty("This project has no required skills, so there is no gap to show.");
    return h("div", null,
      h("div", { class: "gap-summary" },
        SM.stat("Coverage", SM.pct(g.coverage), who, g.coverage >= 65 ? "ok" : "warn"),
        h("div", null, SM.badge(g.verdict), h("p", { class: "muted small" },
          "Satisfied = full point · Deficient = half a point · Missing = zero."))),
      SM.table(
        [
          { label: "Skill", key: "skill" },
          { label: "Needed", render: (r) => SM.pretty(r.required) },
          { label: "Best level", render: (r) => (r.level ? SM.pretty(r.level) : "—") },
          { label: "Test score", render: (r) => (r.score == null ? "—" : SM.pct(r.score)) },
          { label: "Status", render: (r) => SM.badge(r.status) }
        ], g.rows));
  };

  // Team performance: index, rating and per-member skill averages.
  SM.shared.perfView = (snap, project) => {
    const p = L().teamPerformance(snap, project);
    const head = h("div", { class: "stats" },
      SM.stat("Performance index", SM.pct(p.index), "60% progress + 40% team skill", p.index >= 60 ? "ok" : "warn"),
      SM.stat("Average progress", SM.pct(p.avgProgress)),
      SM.stat("Team skill average", SM.pct(p.skillAvg)),
      h("div", { class: "stat" }, h("div", { class: "stat-label" }, "Rating"), h("div", { class: "stat-value" }, SM.badge(p.rating))));
    if (!p.assigned) {
      return h("div", null, head, h("p", { class: "muted" }, "No team is approved for this project yet, so default values are shown."));
    }
    return h("div", null, head,
      h("h3", null, `Team #${p.team.id}`),
      SM.table([
        { label: "Member", key: "name" },
        { label: "Role", render: (r) => SM.badge(r.member.role_in_team) },
        { label: "Skills", key: "skills" },
        { label: "Average test score", render: (r) => SM.barWithLabel(r.avgSkill) }
      ], p.members));
  };

  // Module progress. canEdit(project) decides whether sliders appear.
  SM.shared.progressView = (snap, project, canEdit, onSaved) => {
    const tasks = L().tasksOf(snap, project.id);
    if (!tasks.length) return SM.empty("This project has no modules.");
    const avg = tasks.reduce((a, t) => a + (Number(t.progress_percent) || 0), 0) / tasks.length;
    return h("div", null,
      h("div", { class: "stats" }, SM.stat("Overall progress", SM.pct(avg), `${tasks.length} modules`, avg >= 60 ? "ok" : "warn")),
      SM.table([
        { label: "Module", key: "title" },
        { label: "Status", render: (t) => SM.badge(t.status) },
        { label: "Progress", render: (t) => SM.barWithLabel(t.progress_percent) },
        canEdit ? { label: "Update", render: (t) => {
          const input = h("input", { type: "range", min: 0, max: 100, step: 5, value: t.progress_percent, "aria-label": "Progress for " + t.title });
          const out = h("span", { class: "range-out" }, t.progress_percent + "%");
          input.addEventListener("input", () => (out.textContent = input.value + "%"));
          const btn = h("button", { class: "btn btn-small", type: "button" }, "Save");
          btn.addEventListener("click", () => SM.run(btn, async () => {
            await SM.db.rpc("set_task_progress", { p_task_id: t.id, p_percent: Number(input.value) });
            SM.toast("Progress saved", "success");
            if (onSaved) onSaved();
          }));
          return h("div", { class: "range-cell" }, input, out, btn);
        } } : null
      ].filter(Boolean), tasks));
  };

  // Compact list of projects (used by both roles).
  SM.shared.projectsTable = (snap) =>
    SM.table([
      { label: "Project", render: (p) => h("div", null, h("strong", null, p.title), p.description ? h("div", { class: "muted small" }, p.description) : null) },
      { label: "Needs", render: (p) => h("div", { class: "chips" }, L().requiredOf(snap, p.id).map((r) => SM.chip(L().skillName(snap, r.skill_id)))) },
      { label: "Team size", key: "team_size" },
      { label: "Status", render: (p) => SM.badge(p.status) },
      { label: "Team", render: (p) => (p.assigned_team_id ? "Team #" + p.assigned_team_id : "—") }
    ], snap.projects, { empty: "No projects yet." });

  SM.shared.levels = ["BEGINNER", "INTERMEDIATE", "ADVANCED", "EXPERT"].map((l) => ({ value: l, label: SM.pretty(l) }));
})();
