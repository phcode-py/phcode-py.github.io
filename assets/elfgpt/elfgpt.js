// ElfGPT post: chat windows that replay stored generations as if streamed, and scrollable token-activation lists.
//   examples.json (from the notebook): { latents: { "<name>": { latent, k } },
//                                        examples: [ { category, prompt, clean, "<name> (<latent>, k=<k>)": answer } ] }
//   tokens.json:   { latents: { "<id>": { name, max, profile? } },
//                    texts: [ { group, tokens: [..], acts: { "<id>": [[tokenIndex, activation], ..] } } ] }
(function () {
  "use strict";
  var script = document.currentScript;
  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function escapeHtml(t) { return t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  // Enough Markdown for the answers: headings, **bold**, *italic*; everything else stays text.
  function mdLite(t) {
    return escapeHtml(t)
      .replace(/^#{1,6}\s*(.*)$/gm, "<strong>$1</strong>")
      .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>")
      .replace(/^---$/gm, "");
  }
  // Answers were cut at 150 tokens; mark the ones that stop mid-sentence.
  function finish(t) { return /[.!?)"'’”\p{Extended_Pictographic}]\s*$/u.test(t) ? t : t + " …"; }
  // Token-sized pieces: whitespace stays attached, long words are cut into 2-5 character chunks.
  function tokenize(text) {
    var out = [];
    (text.match(/\s*\S+|\s+/g) || []).forEach(function (w) {
      var lead = w.match(/^\s*/)[0], word = w.slice(lead.length);
      if (word.length <= 5) { out.push(w); return; }
      out.push(lead + word.slice(0, 3));
      for (var i = 3; i < word.length;) { var n = 2 + Math.floor(Math.random() * 4); out.push(word.slice(i, i + n)); i += n; }
    });
    return out;
  }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  // =============================================================== chat windows
  function initChat(root, data) {
    var prefix = root.dataset.column;
    var keys = Object.keys(data.examples[0] || {});
    var col = keys.filter(function (k) { return k === prefix || k.indexOf(prefix + " (") === 0; })[0];
    var log = root.querySelector("[data-log]");
    if (!col) { log.textContent = "No answers found for " + prefix + "."; return; }
    var meta = (data.latents || {})[prefix];
    if (meta) root.querySelector("[data-meta]").textContent = "Qwen3-1.7B · latent " + meta.latent + " clamped to " + meta.k + "× max";

    var items = data.examples.map(function (e) { return { prompt: e.prompt, answer: finish(e[col]), clean: finish(e.clean), category: e.category }; });
    var box = root.querySelector("[data-suggestions]"), form = root.querySelector("[data-form]");
    var input = root.querySelector("[data-input]"), ghost = root.querySelector("[data-ghost]"), send = root.querySelector(".chat-send");
    var botName = root.querySelector(".chat-header strong").textContent, avatar = root.dataset.avatar || "";
    var used = new Set(), busy = false, matches = [], sel = 0, fallback = false;

    var list = el("ul", "chat-matches"); list.setAttribute("role", "listbox"); list.hidden = true;
    form.insertBefore(list, form.firstChild);

    function pool() { var u = items.filter(function (it) { return !used.has(it.prompt); }); return u.length ? u : items; }

    // ---- suggestion chips: two typical prompts and two fun ones while they last ----
    function renderSuggestions() {
      box.textContent = "";
      var p = pool();
      var avg = shuffle(p.filter(function (it) { return it.category === "average"; })).slice(0, 2);
      var fun = shuffle(p.filter(function (it) { return it.category !== "average"; })).slice(0, 2);
      var pick = avg.concat(fun);
      if (pick.length < 4) pick = pick.concat(shuffle(p.filter(function (it) { return pick.indexOf(it) < 0; })).slice(0, 4 - pick.length));
      pick.forEach(function (it) {
        var b = el("button", "chat-chip", it.prompt);
        b.type = "button"; b.disabled = busy;
        b.addEventListener("click", function () { if (!busy) typeThenSend(it); });
        box.appendChild(b);
      });
    }

    // ---- autocomplete: what you type stays; the closest stored questions are offered ----
    function score(it, q) {
      var p = it.prompt.toLowerCase();
      if (p.indexOf(q) === 0) return 1000 + q.length;
      if (p.indexOf(q) > 0) return 500 + q.length;
      var words = p.split(/[^a-z0-9']+/), s = 0;
      q.split(/\s+/).forEach(function (w) {
        if (w.length > 1 && words.some(function (x) { return x.indexOf(w) === 0; })) s += w.length;
      });
      return s;
    }
    function updateMatches() {
      var q = input.value.toLowerCase().replace(/\s+/g, " ").trimStart();
      if (!q) { matches = []; renderMatches(); return; }
      var ranked = items.map(function (it) { return { it: it, s: score(it, q) }; })
        .filter(function (x) { return x.s > 0; })
        .sort(function (a, b) { return b.s - a.s; });
      fallback = ranked.length === 0;
      matches = fallback ? shuffle(pool().slice()).slice(0, 3) : ranked.slice(0, 4).map(function (x) { return x.it; });
      sel = 0;
      renderMatches();
    }
    function renderMatches() {
      list.textContent = "";
      list.hidden = matches.length === 0;
      if (fallback && matches.length) list.appendChild(el("li", "chat-match-note", botName + " only knows a few questions. Try one of these:"));
      matches.forEach(function (it, i) {
        var li = el("li", "chat-match" + (i === sel ? " is-selected" : ""), it.prompt);
        li.setAttribute("role", "option"); li.setAttribute("aria-selected", i === sel ? "true" : "false");
        li.addEventListener("mousedown", function (e) { e.preventDefault(); input.value = it.prompt; submit(it); });
        list.appendChild(li);
      });
      renderGhost();
    }
    function renderGhost() {
      ghost.textContent = "";
      var top = matches[sel], v = input.value;
      if (!top || fallback || !v || top.prompt.toLowerCase().indexOf(v.toLowerCase()) !== 0) return;
      ghost.appendChild(el("span", "typed", v));
      ghost.appendChild(document.createTextNode(top.prompt.slice(v.length)));
      ghost.scrollLeft = input.scrollLeft;
    }
    input.addEventListener("input", updateMatches);
    input.addEventListener("scroll", renderGhost);
    input.addEventListener("blur", function () { list.hidden = true; });
    input.addEventListener("focus", function () { if (matches.length) list.hidden = false; });
    input.addEventListener("keydown", function (e) {
      if (busy || !matches.length) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        sel = (sel + (e.key === "ArrowDown" ? 1 : matches.length - 1)) % matches.length;
        renderMatches();
      } else if (e.key === "Tab" || (e.key === "ArrowRight" && input.selectionStart === input.value.length)) {
        if (input.value !== matches[sel].prompt) { e.preventDefault(); input.value = matches[sel].prompt; updateMatches(); }
      } else if (e.key === "Escape") {
        list.hidden = true;
      }
    });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (busy || !input.value.trim()) return;
      var exact = items.filter(function (it) { return it.prompt.toLowerCase() === input.value.trim().toLowerCase(); })[0];
      var it = exact || matches[sel];
      if (it) { input.value = it.prompt; submit(it); }
    });

    // ---- sending and streaming ----
    function setBusy(b) {
      busy = b; input.disabled = b; send.disabled = b;
      log.setAttribute("aria-busy", b ? "true" : "false");
      box.querySelectorAll("button").forEach(function (x) { x.disabled = b; });
    }
    function scroll() { log.scrollTop = log.scrollHeight; }

    async function typeThenSend(it) {
      setBusy(true);
      input.value = "";
      if (!reduceMotion) {
        for (var i = 1; i <= it.prompt.length; i++) { input.value = it.prompt.slice(0, i); await sleep(16 + Math.random() * 28); }
        await sleep(220);
      }
      submit(it);
    }

    async function submit(it) {
      setBusy(true);
      used.add(it.prompt);
      matches = []; renderMatches();
      var empty = log.querySelector(".chat-empty"); if (empty) empty.remove();

      var urow = el("div", "chat-row user"); urow.appendChild(el("div", "chat-bubble", it.prompt)); log.appendChild(urow);
      input.value = "";

      var brow = el("div", "chat-row bot");
      brow.appendChild(el("span", "chat-avatar small", avatar)).setAttribute("aria-hidden", "true");
      var bubble = el("div", "chat-bubble"), body = el("div", "chat-body");
      var dots = el("span", "chat-dots"); dots.innerHTML = "<i></i><i></i><i></i>"; dots.setAttribute("aria-label", botName + " is typing");
      bubble.appendChild(dots); brow.appendChild(bubble); log.appendChild(brow); scroll();

      if (!reduceMotion) await sleep(500 + Math.random() * 600);      // time to first token
      dots.remove(); bubble.appendChild(body);
      var caret = el("span", "chat-caret");
      if (reduceMotion) {
        body.innerHTML = mdLite(it.answer);
      } else {
        var toks = tokenize(it.answer), shown = "";
        for (var i = 0; i < toks.length; i++) {
          shown += toks[i];
          body.innerHTML = mdLite(shown);
          body.appendChild(caret);
          if (i % 3 === 0) scroll();
          var d = 14 + Math.random() * 38;
          if (/[.!?]\s*$/.test(toks[i])) d += 60;
          if (Math.random() < 0.03) d += 150;
          await sleep(d);
        }
      }
      caret.remove();
      if (it.clean) {
        var det = el("details", "chat-clean"); det.appendChild(el("summary", null, "What the unsteered model said"));
        var cp = el("div"); cp.innerHTML = mdLite(it.clean); det.appendChild(cp); bubble.appendChild(det);
      }
      scroll();
      setBusy(false);
      renderSuggestions();
    }

    renderSuggestions();
  }

  // =============================================================== token lists
  var GROUP = {
    "love/q": "Christmas-love query", "love/cf": "Christmas-love counterfactual",
    "hate/q": "Christmas-hate query", "hate/cf": "Christmas-hate counterfactual",
    "holiday/q": "holiday query", "holiday/cf": "holiday counterfactual",
    "jolly/q": "cheerful query", "jolly/cf": "cheerful counterfactual",
  };
  var PROFILE = [["love", "Christmas love"], ["hate", "Christmas hate"], ["holiday", "Other holidays"], ["jolly", "Cheerful"]];

  function initTokens(fig, data) {
    var id = fig.dataset.latent, L = data.latents[id];
    var scroller = fig.querySelector("[data-rows]");
    if (!L) { scroller.textContent = "No data for latent " + id + "."; return; }
    // a text without an entry for this latent was not measured for it (the full export lists every latent for every text)
    var rows = data.texts.filter(function (t) { return t.acts && t.acts[id]; }).map(function (t) {
      var a = {}, peak = 0;
      (t.acts[id] || []).forEach(function (p) { a[p[0]] = p[1]; if (p[1] > peak) peak = p[1]; });
      return { t: t, a: a, peak: peak };
    });
    var active = rows.filter(function (r) { return r.peak > 0; }).length;
    fig.querySelector("[data-count]").textContent = rows.length + " texts · fires on " + active;

    if (L.profile) {
      var prof = fig.querySelector("[data-profile]"), vmax = Math.max.apply(null, Object.values(L.profile)) || 1;
      PROFILE.forEach(function (g) {
        var row = el("div", "profile-row");
        row.appendChild(el("span", "profile-label", g[1]));
        var bars = el("span", "profile-bars");
        [["q", "queries"], ["cf", "counterfactuals"]].forEach(function (s) {
          var v = L.profile[g[0] + "/" + s[0]] || 0;
          var bar = el("span", "profile-bar " + s[0]);
          bar.style.width = (100 * v / vmax).toFixed(1) + "%";
          bar.title = s[1] + ": " + v.toFixed(2) + "% of max";
          var lab = el("span", "profile-value", v.toFixed(1) + "%");
          var line = el("span", "profile-line"); line.appendChild(bar); line.appendChild(lab);
          bars.appendChild(line);
        });
        row.appendChild(bars); prof.appendChild(row);
      });
      var legend = el("p", "profile-legend", "Mean activation as a share of the latent’s maximum: queries (dark) and their counterfactuals (light).");
      prof.appendChild(legend);
      prof.hidden = false;
    }

    var order = "desc", shownCount = 0, CHUNK = 30, sorted = [];
    function renderRow(r) {
      var div = el("div", "token-row");
      var src = el("div", "token-source", GROUP[r.t.group] || r.t.group);
      src.appendChild(el("span", "token-peak", r.peak > 0 ? "peak " + r.peak.toFixed(1) : "not active"));
      div.appendChild(src);
      var p = el("p", "token-text");
      r.t.tokens.forEach(function (tok, k) {
        var v = r.a[k];
        if (v > 0) {
          var s = el("span", "tok", tok);
          s.style.setProperty("--a", (0.15 + 0.75 * Math.min(v / L.max, 1)).toFixed(2));
          s.title = v.toFixed(1);
          p.appendChild(s);
        } else {
          p.appendChild(document.createTextNode(tok));
        }
      });
      div.appendChild(p);
      return div;
    }
    function more() {
      var end = Math.min(sorted.length, shownCount + CHUNK);
      for (; shownCount < end; shownCount++) scroller.appendChild(renderRow(sorted[shownCount]));
    }
    function reset() {
      sorted = rows.slice().sort(function (x, y) { return order === "desc" ? y.peak - x.peak : x.peak - y.peak; });
      scroller.textContent = ""; scroller.scrollTop = 0; shownCount = 0; more();
    }
    scroller.addEventListener("scroll", function () {
      if (scroller.scrollTop + scroller.clientHeight > scroller.scrollHeight - 300) more();
    });
    fig.querySelectorAll("[data-sort]").forEach(function (b) {
      b.addEventListener("click", function () {
        order = b.dataset.sort;
        fig.querySelectorAll("[data-sort]").forEach(function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
        reset();
      });
    });
    reset();
  }

  // =============================================================== load
  function load(url) { return fetch(url).then(function (r) { if (!r.ok) throw new Error(url); return r.json(); }); }
  var ex = script && script.dataset.examples, tk = script && script.dataset.tokens;
  if (ex) load(ex).then(function (d) {
    document.querySelectorAll(".chat-terminal").forEach(function (root) { initChat(root, d); });
  }).catch(function () {
    document.querySelectorAll(".chat-terminal [data-log]").forEach(function (l) { l.textContent = "The answers could not be loaded."; });
  });
  if (tk) load(tk).then(function (d) {
    document.querySelectorAll(".token-figure").forEach(function (f) { initTokens(f, d); });
  }).catch(function () {
    document.querySelectorAll(".token-figure [data-rows]").forEach(function (l) { l.textContent = "The token data could not be loaded."; });
  });
})();
