/* =====================================================================
   ui.js · small helpers for building the page
   ---------------------------------------------------------------------
   h("div", {class: "card"}, "Hello")  builds  <div class="card">Hello</div>

   WHY NOT innerHTML?  Names and titles come from users. If we pasted them
   into innerHTML, someone could register as "<script>...</script>" and run
   code in other people's browsers (this attack is called XSS).
   h() always inserts text as plain text, so that cannot happen.
   ===================================================================== */
(function () {
  const SM = (window.SM = window.SM || {});

  function append(el, children) {
    for (const c of children) {
      if (c === null || c === undefined || c === false) continue;
      if (Array.isArray(c)) append(el, c);
      else if (c instanceof Node) el.appendChild(c);
      else el.appendChild(document.createTextNode(String(c)));
    }
  }

  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    let value;
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === null || v === undefined || v === false) continue;
        if (k === "class") el.className = v;
        else if (k === "value") value = v;
        else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
        else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v);
        else if (k === "dataset") Object.assign(el.dataset, v);
        else if (k === "for") el.setAttribute("for", v);
        else if (k in el && !k.includes("-") && k !== "list") { // "list" is read-only on <input>: needs setAttribute
          try { el[k] = v; } catch (e) { el.setAttribute(k, v); }
        } else el.setAttribute(k, v === true ? "" : v);
      }
    }
    append(el, children);
    if (value !== undefined) el.value = value; // select values must be set AFTER the options exist
    return el;
  }

  const same = (a, b) => String(a) === String(b);

  /* ---------- icons (simple outline shapes) ---------- */
  const ICONS = {
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
    plus: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
    test: '<circle cx="12" cy="12" r="9"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.5 3-5.5 6.5-5.5s6.5 2 6.5 5.5"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14.5c2.5 0 4.5 1.5 4.5 4"/>',
    alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    file: '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5M9 13h7M9 17h7"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.7M12 17h.01"/>',
    logout: '<path d="M10 4H5v16h5M16 8l4 4-4 4M20 12H9"/>',
    approve: '<path d="M9 4h6v3H9z"/><path d="M7 5H5v16h14V5h-2"/><path d="M9 14l2 2 4-4"/>',
    layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    home: '<path d="M3 11l9-8 9 8v10H3z"/><path d="M9 21v-7h6v7"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>'
  };
  SM.icon = (name, size = 20) => {
    const t = document.createElement("template");
    t.innerHTML = `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;
    return t.content.firstChild;
  };

  /* ---------- text helpers ---------- */
  SM.pretty = (s) => {
    const t = String(s ?? "").replace(/_/g, " ").toLowerCase();
    return t.charAt(0).toUpperCase() + t.slice(1);
  };
  SM.pct = (n) => `${Math.round((Number(n) || 0) * 10) / 10}%`;
  SM.date = (ts) => {
    if (!ts) return "—";
    const d = new Date(ts);
    return isNaN(d) ? "—" : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  };

  /* ---------- small components ---------- */
  const KIND = {
    OPEN: "info", MATCHING: "info", IN_PROGRESS: "warn", COMPLETED: "ok", CANCELLED: "bad",
    PROPOSED: "warn", APPROVED: "ok", ACTIVE: "ok", REJECTED: "bad",
    EXCELLENT_MATCH: "ok", ACCEPTABLE_MATCH: "info", MODERATE_GAP: "warn", CRITICAL_GAP: "bad",
    SATISFIED: "ok", DEFICIENT: "warn", MISSING: "bad",
    EXCELLENT: "ok", HIGH_PERFORMER: "ok", ON_TRACK: "info", NEEDS_ATTENTION: "bad",
    PENDING: "neutral", LEADER: "info", MEMBER: "neutral"
  };
  SM.badge = (text, kind) =>
    h("span", { class: `badge badge-${kind || KIND[String(text).toUpperCase()] || "neutral"}` }, SM.pretty(text));
  SM.chip = (text, kind) => h("span", { class: `chip ${kind ? "chip-" + kind : ""}` }, text);

  SM.bar = (pct, kind) => {
    const v = Math.max(0, Math.min(100, Number(pct) || 0));
    const k = kind || (v >= 70 ? "ok" : v >= 40 ? "warn" : "bad");
    return h("div", { class: "bar", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": Math.round(v) },
      h("div", { class: `bar-fill bar-${k}`, style: { width: v + "%" } }));
  };
  SM.barWithLabel = (pct, kind) =>
    h("div", { class: "bar-row" }, SM.bar(pct, kind), h("span", { class: "bar-label" }, SM.pct(pct)));

  SM.stat = (label, value, sub, accent) =>
    h("div", { class: `stat ${accent ? "stat-" + accent : ""}` },
      h("div", { class: "stat-label" }, label),
      h("div", { class: "stat-value" }, value),
      sub ? h("div", { class: "stat-sub" }, sub) : null);

  SM.empty = (msg) => h("div", { class: "empty" }, msg);

  SM.card = (title, body, actions) =>
    h("section", { class: "card" },
      title || actions ? h("div", { class: "card-head" }, title ? h("h2", null, title) : null, actions || null) : null,
      body);

  SM.field = (label, control, hint) =>
    h("label", { class: "field" }, h("span", { class: "field-label" }, label), control,
      hint ? h("span", { class: "field-hint" }, hint) : null);

  SM.select = (options, value, attrs) =>
    h("select", { ...(attrs || {}), value }, options.map((o) => h("option", { value: o.value }, o.label)));

  SM.table = (cols, rows, opts = {}) => {
    if (!rows.length) return SM.empty(opts.empty || "Nothing here yet.");
    return h("div", { class: "table-wrap" },
      h("table", { class: "table" },
        h("thead", null, h("tr", null, cols.map((c) => h("th", { class: c.class || "" }, c.label)))),
        h("tbody", null, rows.map((r) =>
          h("tr", { class: opts.rowClass ? opts.rowClass(r) : "" },
            cols.map((c) => h("td", { class: c.class || "" }, c.render ? c.render(r) : (r[c.key] ?? "—"))))))));
  };

  SM.pageHeader = (title, subtitle, actions) =>
    h("div", { class: "page-head" },
      h("div", null, h("h1", null, title), subtitle ? h("p", { class: "muted" }, subtitle) : null),
      actions ? h("div", { class: "page-actions" }, actions) : null);

  SM.loading = () => h("div", { class: "loading" }, h("div", { class: "spinner" }), "Loading…");

  /* ---------- feedback ---------- */
  SM.toast = (message, type = "info") => {
    let box = document.getElementById("toasts");
    if (!box) {
      box = h("div", { id: "toasts", "aria-live": "polite", role: "status" });
      document.body.appendChild(box);
    }
    const t = h("div", { class: `toast toast-${type}` }, message);
    box.appendChild(t);
    setTimeout(() => t.remove(), type === "error" ? 6000 : 3500);
  };

  // Run an async action from a button: disables it while working and shows errors as a toast.
  SM.run = async (btn, fn) => {
    const label = btn ? btn.textContent : "";
    if (btn) { btn.disabled = true; btn.textContent = "Please wait…"; }
    try {
      return await fn();
    } catch (e) {
      console.error(e);
      SM.toast(e.message || String(e), "error");
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = label; }
    }
  };

  SM.download = (filename, text) => {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const a = h("a", { href: url, download: filename });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  SM.h = h;
  SM.same = same;
})();
