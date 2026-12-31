/* =====================================================================
   app.js · starts the site: login screen, sidebar, and page routing
   ---------------------------------------------------------------------
   "Routing" = showing a different page when the address changes.
   We use the part after # in the URL:  index.html#/progress  ->  "progress" page.
   ===================================================================== */
(function () {
  const SM = (window.SM = window.SM || {});
  const { h } = SM;
  const root = () => document.getElementById("app");
  let user = null;
  let renderToken = 0;

  /* ---------- URL helpers ---------- */
  function parseHash() {
    const raw = location.hash.replace(/^#\/?/, "");
    const [route, query] = raw.split("?");
    const params = {};
    new URLSearchParams(query || "").forEach((v, k) => (params[k] = v));
    return { route: route || "", params };
  }
  function go(route, params) {
    const q = params ? "?" + new URLSearchParams(params).toString() : "";
    const next = "#/" + route + q;
    if (location.hash === next) render(); else location.hash = next;
  }

  /* ---------- login / register screen ---------- */
  function authScreen() {
    let mode = "login";
    let role = "STUDENT";
    const box = h("div", { class: "auth-card" });

    function draw() {
      const id = h("input", { type: "text", autocomplete: "username", required: true, placeholder: "Email or roll number" });
      const pw = h("input", { type: "password", autocomplete: mode === "login" ? "current-password" : "new-password", required: true, minlength: 6, placeholder: "Password (min 6 characters)" });
      const name = h("input", { type: "text", autocomplete: "name", maxlength: 80, placeholder: "Your full name" });
      const email = h("input", { type: "email", autocomplete: "email", placeholder: "you@college.edu" });
      const roll = h("input", { type: "text", maxlength: 30, placeholder: "e.g. 23CS101" });
      const code = h("input", { type: "password", autocomplete: "off", placeholder: "Given by your department" });
      const msg = h("div", { class: "form-msg", role: "alert" });
      const submit = h("button", { class: "btn btn-block", type: "submit" }, mode === "login" ? "Log in" : "Create account");

      const form = h("form", { class: "auth-form", novalidate: true },
        mode === "login"
          ? [SM.field("Email or roll number", id), SM.field("Password", pw)]
          : [
              h("div", { class: "seg", role: "tablist", "aria-label": "I am a" },
                ["STUDENT", "FACULTY"].map((r) =>
                  h("button", { type: "button", role: "tab", "aria-selected": r === role, class: r === role ? "on" : "", onclick: () => { role = r; draw(); } }, SM.pretty(r)))),
              SM.field("Full name", name),
              SM.field("Email", email),
              role === "STUDENT" ? SM.field("Roll number", roll, "You can log in with it later") : SM.field("Faculty access code", code, "Only faculty know this code"),
              SM.field("Password", pw)
            ],
        msg, submit);

      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        msg.textContent = "";
        submit.disabled = true;
        try {
          if (mode === "login") {
            if (!id.value.trim() || !pw.value) throw new Error("Enter your email/roll number and password.");
            user = await SM.auth.signIn(id.value.trim(), pw.value);
          } else {
            if (!name.value.trim() || !email.value.trim()) throw new Error("Please fill in your name and email.");
            if (role === "STUDENT" && !roll.value.trim()) throw new Error("Please enter your roll number.");
            if (pw.value.length < 6) throw new Error("Password must be at least 6 characters.");
            const res = await SM.auth.signUp({
              full_name: name.value.trim(), email: email.value.trim(), password: pw.value, role,
              roll_number: role === "STUDENT" ? roll.value.trim() : "", faculty_code: role === "FACULTY" ? code.value : ""
            });
            if (res.needsConfirmation) {
              msg.className = "form-msg ok";
              msg.textContent = "Account created! Check your email and click the confirmation link, then log in.";
              return;
            }
            user = res.user;
          }
          location.hash = "";
          render();
        } catch (err) {
          msg.className = "form-msg bad";
          msg.textContent = err.message || String(err);
        } finally {
          submit.disabled = false;
        }
      });

      const demo = SM.isDemo ? h("div", { class: "demo-box" },
        h("p", { class: "small muted" }, "Demo mode — one click to look around:"),
        h("div", { class: "btn-row" },
          ["student1@college.edu|Demo student", "faculty1@college.edu|Demo faculty"].map((s) => {
            const [em, label] = s.split("|");
            return h("button", { class: "btn btn-ghost btn-small", type: "button", onclick: async () => { user = await SM.auth.signIn(em, "Password123"); location.hash = ""; render(); } }, label);
          }))) : null;

      box.replaceChildren(
        h("div", { class: "auth-tabs" },
          ["login", "register"].map((m) => h("button", { type: "button", class: m === mode ? "on" : "", onclick: () => { mode = m; draw(); } }, m === "login" ? "Log in" : "Register"))),
        form, demo);
    }
    draw();

    return h("main", { class: "auth" },
      h("section", { class: "auth-hero" },
        h("div", { class: "brand" }, h("span", { class: "logo" }, "SM"), "SkillMatch"),
        h("h1", null, "Right skills.", h("br"), "Right team."),
        h("p", null, "Students prove their skills with tests. Faculty see who fits which project, approve teams and track progress."),
        h("ul", { class: "hero-points" }, ["Skill tests with instant levels", "Match score for every project", "Skill-gap and team performance views"].map((t) => h("li", null, t)))),
      h("section", { class: "auth-panel" }, box));
  }

  /* ---------- logged-in shell ---------- */
  async function render() {
    const token = ++renderToken;
    if (!user) { root().replaceChildren(authScreen()); return; }

    const cfg = SM.pages[user.role];
    let { route, params } = parseHash();
    if (!cfg.routes[route]) route = cfg.home;

    const content = h("main", { class: "content", id: "content", tabindex: "-1" }, SM.loading());
    const nav = h("nav", { class: "nav", "aria-label": "Main" },
      Object.entries(cfg.routes).map(([key, r]) =>
        h("a", { href: "#/" + key, class: key === route ? "on" : "", "aria-current": key === route ? "page" : null, onclick: () => document.body.classList.remove("nav-open") }, SM.icon(r.icon, 18), r.label)));

    const shell = h("div", { class: "shell" },
      h("aside", { class: "sidebar" },
        h("div", { class: "brand" }, h("span", { class: "logo" }, "SM"), "SkillMatch"),
        nav,
        h("div", { class: "me" },
          h("div", { class: "me-name" }, user.full_name),
          h("div", { class: "muted small" }, SM.pretty(user.role)),
          h("button", { class: "btn btn-ghost btn-small", type: "button", onclick: async () => { await SM.auth.signOut(); user = null; location.hash = ""; render(); } }, SM.icon("logout", 16), "Log out"))),
      h("div", { class: "main-col" },
        h("header", { class: "topbar" },
          h("button", { class: "icon-btn", type: "button", "aria-label": "Open menu", onclick: () => document.body.classList.toggle("nav-open") }, SM.icon("menu", 22)),
          h("strong", null, cfg.routes[route].label)),
        SM.isDemo ? h("div", { class: "demo-banner" }, "Demo mode: sample data stored only in this browser. ",
          h("button", { class: "linklike", type: "button", onclick: () => confirm("Reset all demo data?") && SM.demo.reset() }, "Reset demo")) : null,
        content),
      h("div", { class: "scrim", onclick: () => document.body.classList.remove("nav-open") }));
    root().replaceChildren(shell);

    const ctx = {
      user, params, route, go,
      rerender: () => render(),
      mount: (node) => content.replaceChildren(node)
    };
    try {
      const node = await cfg.routes[route].render(ctx);
      if (token === renderToken) content.replaceChildren(node);
    } catch (err) {
      console.error(err);
      if (token === renderToken) content.replaceChildren(h("div", { class: "error-box" }, h("h2", null, "Something went wrong"), h("p", null, err.message || String(err)),
        h("button", { class: "btn", type: "button", onclick: render }, "Try again")));
    }
  }

  /* ---------- start ---------- */
  async function start() {
    root().replaceChildren(SM.loading());
    try {
      await SM.auth.init();
      user = await SM.auth.restore();
    } catch (err) {
      console.error(err);
      root().replaceChildren(h("div", { class: "error-box" }, h("h2", null, "Could not start"), h("p", null, err.message || String(err))));
      return;
    }
    window.addEventListener("hashchange", render);
    render();
  }
  document.addEventListener("DOMContentLoaded", start);
})();
