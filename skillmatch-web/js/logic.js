/* =====================================================================
   logic.js · the "brain": matching, skill gap, performance, reports
   ---------------------------------------------------------------------
   In v1 this lived in MatchingService.java on the server.
   In v2 it is plain JavaScript that works on a "snapshot": one copy of
   all the tables, loaded once per page. The functions below are PURE
   (data in -> answer out), so they are easy to read and to test.
   ===================================================================== */
(function () {
  const SM = (window.SM = window.SM || {});
  const same = (a, b) => String(a) === String(b);

  const RANK = { BEGINNER: 1, INTERMEDIATE: 2, ADVANCED: 3, EXPERT: 4 };
  const LEVEL_SCORE = { BEGINNER: 0.4, INTERMEDIATE: 0.65, ADVANCED: 0.85, EXPERT: 1.0 };
  const rank = (l) => RANK[l] || 1;
  const round1 = (n) => Math.round(n * 10) / 10;

  /* ---------- load everything once ---------- */
  async function snapshot() {
    const names = ["profiles", "skills", "student_skills", "projects", "project_required_skills", "teams", "team_members", "tasks"];
    const results = await Promise.all(names.map((n) => SM.db.list(n)));
    const snap = {};
    names.forEach((n, i) => (snap[n] = results[i]));
    snap.skillById = new Map(snap.skills.map((s) => [String(s.id), s]));
    snap.userById = new Map(snap.profiles.map((p) => [String(p.id), p]));
    snap.projectById = new Map(snap.projects.map((p) => [String(p.id), p]));
    snap.students = snap.profiles.filter((p) => p.role === "STUDENT");
    return snap;
  }

  const skillName = (snap, id) => (snap.skillById.get(String(id)) || {}).name || "Unknown";
  const userName = (snap, id) => (snap.userById.get(String(id)) || {}).full_name || "Unknown";
  const requiredOf = (snap, projectId) => snap.project_required_skills.filter((r) => same(r.project_id, projectId));
  const tasksOf = (snap, projectId) => snap.tasks.filter((t) => same(t.project_id, projectId));
  const skillsOf = (snap, studentId) => snap.student_skills.filter((s) => same(s.student_id, studentId));
  const membersOf = (snap, teamId) => snap.team_members.filter((m) => same(m.team_id, teamId));
  const teamsOf = (snap, projectId) => snap.teams.filter((t) => same(t.project_id, projectId));
  const assignedTeam = (snap, project) =>
    project.assigned_team_id == null ? null : snap.teams.find((t) => same(t.id, project.assigned_team_id)) || null;

  /* ---------- 1. who fits a project? (faculty "Recommend" page) ---------- */
  // score = average over the project's required skills that the student has of:
  //         60% of the level score + 40% of the test score
  function recommendStudents(snap, projectId) {
    const req = requiredOf(snap, projectId);
    const out = [];
    for (const st of snap.students) {
      const mine = skillsOf(snap, st.id);
      const relevant = req.length ? mine.filter((s) => req.some((r) => same(r.skill_id, s.skill_id))) : mine;
      if (req.length && !relevant.length) continue;
      const parts = relevant.map((s) => (LEVEL_SCORE[s.level] || 0.4) * 0.6 + (Number(s.test_score) || 0) / 100 * 0.4);
      const score = parts.length ? (parts.reduce((a, b) => a + b, 0) / parts.length) * 100 : 0;
      out.push({
        student: st,
        score: round1(score),
        matched: relevant.length,
        required: req.length,
        skills: relevant.map((s) => `${skillName(snap, s.skill_id)} (${SM.pretty(s.level)}, ${round1(s.test_score)})`)
      });
    }
    return out.sort((a, b) => b.score - a.score);
  }

  /* ---------- 2. skill gap of a group of students against a project ---------- */
  // For each required skill we take the BEST member of the group.
  function skillGap(snap, projectId, studentIds) {
    const req = requiredOf(snap, projectId);
    const rows = req.map((r) => {
      let best = null;
      for (const sid of studentIds) {
        const s = skillsOf(snap, sid).find((x) => same(x.skill_id, r.skill_id));
        if (s && (!best || rank(s.level) > rank(best.level) || (rank(s.level) === rank(best.level) && s.test_score > best.test_score))) best = s;
      }
      let status = "MISSING";
      if (best) status = rank(best.level) < rank(r.min_level) || Number(best.test_score) < 50 ? "DEFICIENT" : "SATISFIED";
      return {
        skill: skillName(snap, r.skill_id),
        required: r.min_level,
        status,
        level: best ? best.level : null,
        score: best ? Number(best.test_score) : null
      };
    });
    const sat = rows.filter((r) => r.status === "SATISFIED").length;
    const def = rows.filter((r) => r.status === "DEFICIENT").length;
    const coverage = rows.length ? ((sat + 0.5 * def) / rows.length) * 100 : 100;
    const verdict = coverage >= 85 ? "EXCELLENT_MATCH" : coverage >= 65 ? "ACCEPTABLE_MATCH" : coverage >= 40 ? "MODERATE_GAP" : "CRITICAL_GAP";
    return { rows, coverage: round1(coverage), verdict };
  }

  /* ---------- 3. team performance ---------- */
  // Which skill matters for which module (used to judge each module owner).
  const MODULE_SKILL = [
    [/front|ui|react/i, ["React", "Java"]],
    [/back|api|server/i, ["Spring Boot", "Java", "Python"]],
    [/data|db|sql/i, ["MySQL"]],
    [/test|qa/i, ["Java", "Python"]],
    [/report/i, ["Project Management", "Python"]],
    [/doc/i, ["Project Management"]]
  ];
  const moduleSkills = (title) => (MODULE_SKILL.find(([re]) => re.test(title)) || [null, []])[1];

  function teamPerformance(snap, project) {
    const team = assignedTeam(snap, project);
    const tasks = tasksOf(snap, project.id);
    const avgProgress = tasks.length ? tasks.reduce((a, t) => a + (Number(t.progress_percent) || 0), 0) / tasks.length : 0;
    if (!team) {
      return { team: null, members: [], tasks, avgProgress: round1(avgProgress), skillAvg: 75, index: 75, rating: "ON_TRACK", assigned: false };
    }
    const members = membersOf(snap, team.id).map((m) => {
      const sk = skillsOf(snap, m.student_id);
      // students with no skills at all count as 70; skills the student lacks count as 0
      const avg = sk.length ? sk.reduce((a, s) => a + (Number(s.test_score) || 0), 0) / sk.length : 70;
      return { member: m, name: userName(snap, m.student_id), avgSkill: round1(avg), skills: sk.length };
    });
    const skillAvg = members.length ? members.reduce((a, m) => a + m.avgSkill, 0) / members.length : 70;
    const index = avgProgress * 0.6 + skillAvg * 0.4;
    const rating = index >= 80 ? "EXCELLENT" : index >= 60 ? "HIGH_PERFORMER" : index >= 40 ? "ON_TRACK" : "NEEDS_ATTENTION";
    return { team, members, tasks, avgProgress: round1(avgProgress), skillAvg: round1(skillAvg), index: round1(index), rating, assigned: true };
  }

  /* ---------- 4. projects that fit ONE student (student "Projects" page) ---------- */
  function matchProjectsForStudent(snap, studentId) {
    const mine = skillsOf(snap, studentId);
    return snap.projects
      .filter((p) => p.status === "OPEN")
      .map((p) => {
        const req = requiredOf(snap, p.id);
        const matched = req.filter((r) => mine.some((s) => same(s.skill_id, r.skill_id)));
        return { project: p, matched: matched.length, total: req.length, pct: req.length ? round1((matched.length / req.length) * 100) : 0,
                 missing: req.filter((r) => !matched.includes(r)).map((r) => skillName(snap, r.skill_id)) };
      })
      .sort((a, b) => b.pct - a.pct);
  }

  /* ---------- 5. the student's own numbers ---------- */
  // v2 averages VERIFIED skills only (those with a test score). v1 also counted unverified ones as 0.
  function studentSummary(snap, studentId) {
    const sk = skillsOf(snap, studentId);
    const verified = sk.filter((s) => Number(s.test_score) > 0);
    const avg = verified.length ? verified.reduce((a, s) => a + Number(s.test_score), 0) / verified.length : 0;
    return { total: sk.length, verified: verified.length, avg: round1(avg) };
  }

  // teams a student belongs to (with project + role)
  function teamsForStudent(snap, studentId) {
    return snap.team_members.filter((m) => same(m.student_id, studentId)).map((m) => {
      const team = snap.teams.find((t) => same(t.id, m.team_id));
      return team ? { team, role: m.role_in_team, project: snap.projectById.get(String(team.project_id)) } : null;
    }).filter(Boolean);
  }

  /* ---------- 6. the downloadable faculty report ---------- */
  function reportText(snap, facultyName, pendingCount, questionCount) {
    const line = "=".repeat(60);
    const out = [line, "SKILLMATCH COMPREHENSIVE FACULTY REPORT", `Faculty: ${facultyName}`, `Generated: ${new Date().toLocaleString()}`, line, ""];
    snap.projects.forEach((p, i) => {
      const team = assignedTeam(snap, p);
      const tasks = tasksOf(snap, p.id);
      const members = team ? membersOf(snap, team.id).map((m) => userName(snap, m.student_id)) : [];
      const gap = skillGap(snap, p.id, team ? membersOf(snap, team.id).map((m) => m.student_id) : []);
      out.push(`${i + 1}. ${p.title}`);
      out.push(`   Status:           ${SM.pretty(p.status)}`);
      out.push(`   Team Size:        ${p.team_size}`);
      out.push(`   Assigned To:      ${team ? `Team #${team.id} (${members.join(", ")})` : "Not assigned"}`);
      out.push(`   Req. Skills:      ${requiredOf(snap, p.id).map((r) => `${skillName(snap, r.skill_id)} (${SM.pretty(r.min_level)})`).join(", ") || "None"}`);
      out.push(`   Module Progress:  ${tasks.map((t) => `${t.title} ${Math.round(t.progress_percent)}%`).join(" | ") || "No modules"}`);
      out.push(`   Skill Gap Status: ${SM.pretty(gap.verdict)} (Coverage ${gap.coverage}%)`);
      out.push("");
    });
    out.push(line, `Total Projects:         ${snap.projects.length}`, `Questions in Bank:      ${questionCount}`, `Pending Team Approvals: ${pendingCount}`, line);
    return out.join("\n");
  }

  SM.logic = {
    RANK, snapshot, skillName, userName, requiredOf, tasksOf, skillsOf, membersOf, teamsOf, assignedTeam,
    recommendStudents, skillGap, teamPerformance, matchProjectsForStudent, studentSummary, teamsForStudent,
    reportText, moduleSkills
  };
})();
