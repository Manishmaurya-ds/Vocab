/* 200 Days of Vocabulary · web app (no build step, plain JS) */
(() => {
"use strict";
const C = window.CONFIG || {}, V = window.VOCAB || { days: [], revisions: [], lookup: {} };
const $ = (s, r = document) => r.querySelector(s);
const app = $("#app");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const SHEET = /^https:\/\/script\.google(usercontent)?\.com\//.test(C.SHEET_URL || "");
const DAYMS = 864e5;

/* ---------- storage ---------- */
const S = {
  get(k, d) { try { const v = localStorage.getItem("v200_" + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem("v200_" + k, JSON.stringify(v)); } catch {} }
};
const ssGet = k => { try { return sessionStorage.getItem(k); } catch { return null; } };
const ssSet = k => { try { sessionStorage.setItem(k, "1"); } catch {} };

/* ---------- time (India) ---------- */
function startMs() {
  const [y, m, d] = (C.START_DATE || "2026-12-05").split("-").map(Number);
  return Date.UTC(y, m - 1, d) + ((C.UNLOCK_HOUR ?? 6) * 3600 - 19800) * 1000;
}
/* Calendar steps: Day 1..10 → Revision 1 → Revision Quiz 1 → Day 11..20 → Revision 2 → Revision Quiz 2 → ... */
const curStep = () => Math.max(1, Math.floor((Date.now() - startMs()) / DAYMS) + 1);
const dayStep = n => n + 2 * Math.floor((n - 1) / 10);
const revSheetStep = r => dayStep(r.after) + 1;
const revQuizStep = r => dayStep(r.after) + 2;
function stepInfo(st) {            // what is scheduled on calendar step st
  const m = st % 12;
  if (m === 11) return { type: "rev", id: (st + 1) / 12 };
  if (m === 0) return { type: "rquiz", id: st / 12 };
  return { type: "day", n: st - 2 * Math.floor(st / 12) };
}
const istDate = (t = Date.now()) => new Date(t + 19800000).toISOString().slice(0, 10);
const stepDate = st => new Date(startMs() + (st - 1) * DAYMS + 19800000);
const unlockDate = n => stepDate(dayStep(n));
const fmtDate = d => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const maxDay = () => V.days.length;
const dayOpen = n => n >= 1 && n <= maxDay() && dayStep(n) <= curStep();
const openDay = () => { let n = maxDay(); while (n > 1 && !dayOpen(n)) n--; return n; };
const dayData = n => V.days.find(d => d.day === n);
const revOpen = r => !!r && revSheetStep(r) <= curStep();
const rquizOpen = r => !!r && revQuizStep(r) <= curStep();
const revById = id => (V.revisions || []).find(x => x.id === id);

/* ---------- profile & local results ---------- */
const profile = () => S.get("profile", null);
let vid = S.get("vid", null), firstVisit = false;
if (!vid) { vid = Math.random().toString(36).slice(2) + Date.now().toString(36); S.set("vid", vid); firstVisit = true; }
const results = () => S.get("results", {});
function localStats() {
  const R = results(), ids = Object.keys(R);
  const dates = [...new Set(ids.map(k => R[k].date))].sort();
  let streak = 0;
  if (dates.length) {
    const today = istDate(), yest = istDate(Date.now() - DAYMS);
    let cur = dates.includes(today) ? today : dates.includes(yest) ? yest : null;
    while (cur && dates.includes(cur)) { streak++; cur = istDate(Date.parse(cur) - DAYMS + 19800000 - 19800000); }
  }
  const sc = ids.filter(k => R[k].max > 0);
  const pct = sc.length ? Math.round(sc.reduce((a, k) => a + Math.max(0, R[k].score) / R[k].max, 0) / sc.length * 100) : 0;
  return { done: ids.filter(k => k.startsWith("day-")).length, streak, avg: pct };
}

/* ---------- sheet API ---------- */
async function post(obj) {
  if (!SHEET) return { ok: false, offline: true };
  try {
    const r = await fetch(C.SHEET_URL, { method: "POST", body: JSON.stringify(obj) });
    return await r.json();
  } catch (e) {
    // the request usually reached Google even if the reply could not be read; never send it twice
    return navigator.onLine === false ? { ok: false } : { ok: true, blind: true };
  }
}
let boardCache = null, boardAt = 0;
async function board(force) {
  if (!SHEET) return null;
  if (!force && boardCache && Date.now() - boardAt < 60000) return boardCache;
  const r = await fetch(C.SHEET_URL + "?action=all&t=" + Date.now());
  boardCache = await r.json(); boardAt = Date.now(); return boardCache;
}
function visit(page) {
  const k = "seen_" + page;
  if (ssGet(k)) return; ssSet(k);
  post({ type: "visit", vid, page, isNew: firstVisit, name: (profile() || {}).name || "" });
  firstVisit = false;
}

/* ---------- ui helpers ---------- */
function toast(t) { const el = $("#toast"); el.textContent = t; el.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove("on"), 2600); }
function speak(w) {
  try { const u = new SpeechSynthesisUtterance(w); u.lang = "en-IN"; u.rate = .85; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch {}
}
window.__speak = speak;
const stag = (i, base = 0) => `style="animation-delay:${base + i * 45}ms"`;
const reviewBox = () => `<div class="rvbox"><div class="rvk"><span></span>Your feedback matters<span></span></div><div class="rvh">Please write your review on</div>
  <div class="rvd"><span></span><i></i><span></span></div>
  ${(C.EMAILS || []).map(e => `<a class="crow" href="mailto:${esc(e)}"><img src="assets/mail.png" alt="Email"><div><small>Email</small><b>${esc(e)}</b></div><span class="go">Write ›</span></a>`).join("")}
  <a class="crow" href="https://wa.me/${esc(C.WHATSAPP_NUMBER)}" target="_blank" rel="noopener"><img src="assets/whatsapp.png" alt="WhatsApp"><div><small>WhatsApp</small><b>+${esc(String(C.WHATSAPP_NUMBER).replace(/^91/, "91 "))}</b></div><span class="go">Chat ›</span></a>
  <a class="crow jn" href="${esc(C.WHATSAPP_GROUP)}" target="_blank" rel="noopener"><img src="assets/whatsapp.png" alt="WhatsApp group"><div><small>Join the daily learning series</small><b>Tap on this link to join</b><em>${esc(String(C.WHATSAPP_GROUP).replace(/^https?:\/\//, ""))}</em></div><span class="go">Join ›</span></a>
  <a class="rvl" href="#/reviews">✍ Or write a review right here on the site ›</a>
  <div class="rvf">Your suggestions help make every next day better.</div></div>`;
const foot = (box = true) => `${box ? reviewBox() : ""}<footer class="foot"><div class="fl1">Made by <b>${esc(C.MADE_BY)}</b><span>Student ID: ${esc(C.STUDENT_ID)}</span></div>
  <div class="cdl"><span>Creative &amp; Design Lead</span><b>${esc(C.DESIGN_LEAD || "Riya.S")}</b></div>
  <div class="sig"><small>With regards...</small>Observer</div></footer>`;
const back = (href, t) => `<a class="back" href="${href}">← ${esc(t)}</a>`;
const levelTag = l => l ? `<span class="lv ${esc(l)}">${esc(l)}</span>` : "";

function askProfile() {
  return new Promise(res => {
    const m = $("#modal"), p = profile() || {};
    m.innerHTML = `<div class="mbox card"><div class="kick">One-time setup</div><div class="h2">What should we call you?</div>
      <p>Your name appears on the leaderboard and streak board. The last 4 digits of your phone only tell people with the same name apart. Nobody will ever see them.</p>
      <label class="fl">Name</label><input type="text" id="pn" maxlength="24" placeholder="e.g. Rahul Kumar" value="${esc(p.name || "")}">
      <label class="fl">Last 4 digits of your phone</label><input type="tel" id="pd" inputmode="numeric" maxlength="4" placeholder="e.g. 4521" value="${esc(p.last4 || "")}">
      <div class="err" id="pe"></div>
      <div class="acts"><button class="btn ghost sm" id="px">Cancel</button><button class="btn rust sm" id="ps">Save & continue</button></div></div>`;
    m.hidden = false; setTimeout(() => $("#pn").focus(), 100);
    const close = v => { m.hidden = true; m.innerHTML = ""; res(v); };
    $("#px").onclick = () => close(null);
    $("#ps").onclick = () => {
      const name = $("#pn").value.replace(/\s+/g, " ").trim(), last4 = $("#pd").value.trim();
      if (!/^[\p{L}\p{M} .'-]{2,24}$/u.test(name)) return ($("#pe").textContent = "Please enter a name (2–24 letters).");
      if (!/^\d{4}$/.test(last4)) return ($("#pe").textContent = "Please enter the last 4 digits of your phone.");
      const pr = { name, last4, uid: name.toLowerCase() + "#" + last4 };
      S.set("profile", pr); close(pr);
    };
  });
}

/* ---------- router ---------- */
const routes = {};
function go() {
  const h = location.hash.replace(/^#\/?/, "") || "";
  const [r, a] = h.split("/");
  const fn = routes[r || "home"] || routes.home;
  document.querySelectorAll("[data-r]").forEach(x => x.classList.toggle("on", x.dataset.r === (r || "home")));
  if (go.cleanup) { go.cleanup(); go.cleanup = null; }
  app.innerHTML = ""; window.scrollTo(0, 0);
  fn(a ? Number(a) || a : undefined);
  visit((r || "home") + (a ? "-" + a : ""));
}
window.addEventListener("hashchange", go);

/* ---------- HOME ---------- */
routes.home = () => {
  const p = profile(), st = localStats(), od = openDay(), R = results(), cs = curStep();
  let cards = "";
  const wordsOf = d => (d.sections || []).slice(0, 3).map(s => s.items[0] && (s.items[0].word || s.items[0].title)).filter(Boolean).join(" · ");
  for (let k = 1; k <= cs + 2; k++) {
    const it = stepInfo(k), open = k <= cs, today = k === cs, when = "🔒 Opens " + fmtDate(stepDate(k));
    if (it.type === "day") {
      const d = dayData(it.n), done = R["day-" + it.n];
      if (open && d) cards += `<a class="dc rv ${done ? "done" : ""} ${today ? "now" : ""}" href="#/day/${it.n}" ${stag(k)}>
        <div class="n"><small>Day</small>${it.n}</div><div class="w">${esc(wordsOf(d))}</div><span class="st">${done ? "✓" : ""}</span></a>`;
      else cards += `<div class="dc lock"><div class="n"><small>Day</small>${it.n}</div><div class="w">${open ? "Coming soon" : when}</div></div>`;
    } else {
      const r = revById(it.id), quiz = it.type === "rquiz", f = (it.id - 1) * 10 + 1, t = it.id * 10;
      const done = quiz ? R["rev-" + it.id] : R["revsheet-" + it.id];
      const title = quiz ? "Revision Quiz" : "Revision";
      if (open && r) cards += `<a class="dc rev rv ${today ? "now" : ""}" href="#/${quiz ? "rquiz" : "rev"}/${it.id}" ${stag(k)}><div class="n"><small>${title}</small>Days ${f}–${t}</div>
        <div class="w">${quiz ? r.quiz.length + " tough questions · all from Days " + f + "–" + t : r.groups.reduce((a, g) => a + g.words.length, 0) + " words to revise · Sheet + PDF"}</div><span class="st">${done ? "✓" : quiz ? "🧠" : "★"}</span></a>`;
      else cards += `<div class="dc lock rev"><div class="n"><small>${title}</small>Days ${f}–${t}</div><div class="w">${open ? "Coming soon" : when}</div></div>`;
    }
  }
  const now = stepInfo(cs), nr = now.type !== "day" ? revById(now.id) : null;
  let tk, th, tp, ta;
  if (now.type === "rev" && nr) {
    tk = "Today · Revision Day"; th = `Revision Day! Days ${nr.from}–${nr.to}`;
    tp = `No new words today. Revise all ${nr.groups.reduce((a, g) => a + g.words.length, 0)} words from Days ${nr.from}–${nr.to}, then tap "Revision done" to keep your streak alive. Tomorrow: a tough ${nr.quiz.length}-question Revision Quiz.`;
    ta = `<a class="btn gold" href="#/rev/${nr.id}">Start revising →</a>`;
  } else if (now.type === "rquiz" && nr) {
    tk = "Today · Revision Quiz"; th = `Revision Quiz! Days ${nr.from}–${nr.to}`;
    tp = `${nr.quiz.length} tough questions, every one from the words of Days ${nr.from}–${nr.to}. Day ${nr.to + 1} begins tomorrow.`;
    ta = `<a class="btn gold" href="#/rquiz/${nr.id}">Start Revision Quiz →</a><a class="btn ghost" href="#/rev/${nr.id}">Revise first</a>`;
  } else if (now.type === "day" && !dayOpen(now.n)) {
    tk = "Today · Day " + now.n; th = `Day ${now.n} is coming soon ✨`;
    tp = "The new day will appear here shortly. Meanwhile, revisit the Revision Sheet or the words from earlier days.";
    ta = `<a class="btn gold" href="#/day/${od}">Open Day ${od}</a>${(V.revisions || []).filter(revOpen).length ? `<a class="btn ghost" href="#/rev/${(V.revisions || []).filter(revOpen).slice(-1)[0].id}">Revision</a>` : ""}`;
  } else {
    tk = "Today · Day " + od; th = countWords(dayData(od)) + " new words are ready for you";
    tp = "Learn the words, then take the 16-question exam-style quiz. Your score goes straight to the leaderboard.";
    ta = `<a class="btn gold" href="#/day/${od}">Open Day ${od}</a><a class="btn ghost" href="#/quiz/${od}">Take quiz</a>`;
  }
  app.innerHTML = `<div class="page">
  <section class="hero"><div class="kick rv">Learn daily · Defence · SSC · Bank · UPSC</div>
    <h1 class="h1 rv" ${stag(1)}>200 Days <em>of</em> Vocabulary</h1>
    <p class="sub rv" ${stag(2)}>Words, meanings in English & हिंदी, exam quizzes, leaderboard and streaks.</p>
    <div class="orn rv" ${stag(3)}><span></span>✦<span></span></div></section>
  ${p ? `<div class="me card rv" ${stag(4)}><div class="av">${esc(p.name[0].toUpperCase())}</div>
      <div class="nm">${esc(p.name)}<small>${st.done} of ${od} days completed</small></div>
      <div class="stats"><div class="stat"><b>🔥 ${st.streak}</b><span>Streak</span></div><div class="stat"><b>${st.done}</b><span>Days</span></div><div class="stat"><b>${st.avg}%</b><span>Average</span></div></div></div>`
      : `<div class="me card rv" ${stag(4)}><div class="av">?</div><div class="nm">Welcome!<small>Add your name and join the leaderboard</small></div>
      <div class="stats"><button class="btn sm rust" id="setp">Add my name</button></div></div>`}
  <section class="today rv" ${stag(5)}><div class="kick">${tk}</div><div class="h2">${th}</div><p>${tp}</p><div class="acts">${ta}</div></section>
  <div class="sec-h"><h2 class="h2">All days</h2><span class="pill">${od} of ${V.total_days || 200}</span></div>
  <div class="days">${cards}</div>
  <a class="join rv" href="${esc(C.WHATSAPP_GROUP)}" target="_blank" rel="noopener"><img src="assets/whatsapp.png" alt="">
    <div><b>Join the daily learning series</b><span>Tap to join the WhatsApp group</span></div><span class="go">Join</span></a>
  ${foot()}</div>`;
  const b = $("#setp"); if (b) b.onclick = async () => { if (await askProfile()) go(); };
};
const countWords = d => d ? (d.sections || []).reduce((a, s) => a + s.items.reduce((b, it) => b + (it.parts ? it.parts.length : 1), 0), 0)
  + (d.extras || []).reduce((a, x) => a + x.items.length, 0) : 0;

/* ---------- DAY ---------- */
function chips(label, arr, cls) { return arr && arr.length ? `<div class="chips"><span class="lb">${label}</span>${arr.map(x => `<span class="chip ${cls}">${esc(x)}</span>`).join("")}</div>` : ""; }
function wordCard(it, c) {
  const ex = (it.examples || []).concat(it.example_line ? [it.example_line] : []);
  const extra = (it.extra || []).map(x => `<div class="sense"><span class="hi">${esc(x.hindi)}</span><div class="mn">${esc(x.meaning)}</div></div>`).join("");
  const senses = (it.senses || []).map((s, i) => `<div class="${i ? "sense" : ""}"><div class="hi">${esc(s.hindi)}</div><div class="mn">${esc(s.meaning)}</div>
     ${s.examples && s.examples.length ? `<ul class="ex">${s.examples.map(e => `<li>${esc(e)}</li>`).join("")}</ul>` : ""}</div>`).join("");
  const note = it.note ? `<div class="box t"><b>${esc(it.note.label)}</b>${it.note.pron ? `<span class="pr">${esc(it.note.pron)}</span> ` : ""}${esc(it.note.text)}</div>` : "";
  return `<article class="wc card" style="--c:${c}">
    <div class="top1"><span class="wd">${esc(it.word)}</span>${it.pron ? `<span class="pr">${esc(it.pron)}</span>` : ""}
      <button class="spk" onclick="__speak('${esc(String(it.word).replace(/'/g, ""))}')" aria-label="Listen">🔊</button>
      ${it.pos ? `<span class="pos">${esc(it.pos)}</span>` : ""}${levelTag(it.level)}</div>
    ${senses || `<div class="hi">${esc(it.hindi)}</div><div class="mn">${esc(it.meaning)}</div>${ex.length ? `<ul class="ex">${ex.map(e => `<li>${esc(e)}</li>`).join("")}</ul>` : ""}`}
    ${extra}${note}
    ${chips("Synonyms", it.syno, "")}${chips("Hard syn", it.hard_syn, "s")}${chips("Antonyms", it.ant, "a")}
    ${it.hint ? `<div class="box"><b>Trick</b>${esc(it.hint)}</div>` : ""}${it.tip ? `<div class="box t"><b>Note</b>${esc(it.tip)}</div>` : ""}
  </article>`;
}
routes.day = n => {
  const d = dayData(n);
  if (!d || !dayOpen(n)) { app.innerHTML = `<div class="page"><div class="empty">${back("#/", "Home")}<div class="h2">🔒 Day ${n} is locked</div><p>It opens on ${fmtDate(unlockDate(n))}.</p></div>${foot()}</div>`; return; }
  const secs = d.sections.map((s, i) => {
    const c = s.color || "#A3472F";
    const body = s.items.map(it => it.parts
      ? `<div class="ccw"><div class="ttl"><span>${esc(it.title)}</span>${levelTag(it.level)}</div><div class="pair">${it.parts.map(p => wordCard(p, c)).join("")}</div>
         ${it.trick ? `<div class="box"><b>Trick</b>${esc(it.trick)}</div>` : ""}</div>`
      : wordCard(it, c)).join("");
    return `<section class="sect" id="s${i}" style="--c:${c}"><div class="sect-h"><span class="no">${String(i + 1).padStart(2, "0")}</span>
      <h3>${esc(s.title)}</h3><small>${esc(s.meta || "")}</small></div>${s.subtopic ? `<p class="sub" style="margin:-6px 0 10px">${esc(s.subtopic)}</p>` : ""}${body}</section>`;
  }).join("");
  const xs = (d.extras || []).map((x, j) => `<section class="sect" id="x${j}" style="--c:${j ? "#5B6B2E" : "#9A3B5C"}"><div class="sect-h"><span class="no">★</span><h3>${esc(x.title)}</h3><small>${esc(x.meta || "")}</small></div>
     <p class="sub" style="margin:-4px 0 10px">${esc(x.intro || "")}</p><div class="card xt">${x.items.map(it => `<div class="xr"><div><b>${esc(it.w)}</b> <span class="pr pill">${esc(it.pron)}</span></div>
     <span class="tg">${esc(it.tag)}</span><div class="ln"><span class="hi">${esc(it.hi)}</span> · ${esc(it.m)}</div></div>`).join("")}</div></section>`).join("");
  const notes = (d.notes_b || []).length ? `<section class="sect" id="nb"><div class="sect-h"><span class="no">✎</span><h3>Margin Notes</h3></div>
     <div class="notes">${d.notes_b.map(nb => `<div class="note card"><h4>${esc(nb.t)}</h4><p>${nb.en}</p><div class="hn">${esc(nb.hi)}</div></div>`).join("")}</div></section>` : "";
  const cz = (d.challenge || []).length ? `<section class="cz"><div class="kick">Challenge Zone · toughest words today</div><div class="czg">
     ${d.challenge.map(c => `<div class="czi"><b>${esc(c.w)}</b><span><span class="hi">${esc(c.hi)}</span> · ${esc(c.m)}</span></div>`).join("")}</div></section>` : "";
  const toc = d.sections.map((s, i) => `<a href="javascript:void(0)" data-t="s${i}">${esc(s.title)}</a>`).join("")
    + (d.extras || []).map((x, j) => `<a href="javascript:void(0)" data-t="x${j}">${esc(x.title)}</a>`).join("");
  const R = results()["day-" + n];
  app.innerHTML = `<div class="page">${back("#/", "All days")}
    <header class="dh"><div class="kick">Day ${n} of learning</div><div class="big">Day ${n}</div><div class="sub">200 Days of Vocabulary</div>
      <div class="meta"><span class="pill teal">${countWords(d)} words today</span><span class="pill">${d.words_so_far || ""} words so far</span>${R ? `<span class="pill gold">Your score ${R.score}/${R.max}</span>` : ""}</div></header>
    <nav class="toc">${toc}</nav>${cz}${secs}${xs}${notes}
    <div class="dl card"><div class="ic">PDF</div><div class="tx"><b>Download Day ${n} PDF</b><span>The full day in one PDF: notes, drill, quiz and answers.</span></div>
      <a class="btn rust" href="${esc(d.pdf)}" download>⤓ Download</a></div>
    <div class="startq"><a class="btn rust" href="#/quiz/${n}">${R ? "Retake" : "Start"} Day ${n} Quiz →</a></div>
    ${foot()}</div>`;
  app.querySelectorAll(".toc a").forEach(a => a.onclick = () => document.getElementById(a.dataset.t).scrollIntoView({ behavior: "smooth" }));
};

/* ---------- QUIZ ENGINE ---------- */
function meaningOf(o, om) {
  const k = String(o).toLowerCase(), m = (om && om[k]) || V.lookup[k];
  return m ? `<b>${esc(o)}</b>${m[2] ? ` <span class="pr pill">${esc(m[2])}</span>` : ""} = ${esc(m[0])} · <span class="hi">${esc(m[1])}</span>` : "";
}
function runQuiz({ id, label, qs, seconds, om, backHref }) {
  let i = 0, ans = new Array(qs.length).fill(-1), left = seconds, t0 = Date.now(), timer;
  const prior = results()[id];
  const tick = () => {
    left--; const el = $(".qtime");
    if (el) { el.textContent = mmss(Math.max(0, left)); el.classList.toggle("warn", left <= 60); }
    if (left <= 0) finish();
  };
  const mmss = s => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  function show() {
    const q = qs[i], cap = /^[A-Z][A-Z \-']+$/.test(q.stem);
    const stem = esc(q.stem).replace(/_{3,}/g, '<span class="blank"></span>');
    app.innerHTML = `<div class="page qz">${back(backHref, "Back")}
      <div class="qbar"><div class="qprog"><i style="width:${i / qs.length * 100}%"></i></div><span class="qtime">${mmss(left)}</span></div>
      <div class="qsec">${esc(q.sec)}</div><div class="qins">${esc(q.ins)}</div>
      <div class="qcard card"><div class="qn">Question ${i + 1} of ${qs.length}</div><div class="qs ${cap ? "cap" : ""}">${stem}</div>
        <div class="opts">${q.opts.map((o, k) => `<button class="opt" data-k="${k}"><span class="k">${"abcd"[k]}</span>${esc(o)}</button>`).join("")}</div>
        <div id="why"></div>
        <div class="qnav"><button class="btn ghost sm" id="skip">Skip</button><button class="btn rust sm" id="next" hidden>${i + 1 < qs.length ? "Next →" : "See result"}</button></div></div>${foot(false)}</div>`;
    app.querySelectorAll(".opt").forEach(b => b.onclick = () => pick(+b.dataset.k));
    $("#skip").onclick = () => next(); $("#next").onclick = () => next();
  }
  function pick(k) {
    const q = qs[i]; ans[i] = k;
    const box = $(".opts"); box.classList.add("locked");
    box.querySelectorAll(".opt").forEach((b, j) => b.classList.add(j === q.ans ? "ok" : j === k ? "bad" : "dim"));
    const right = k === q.ans;
    const reason = q.why ? esc(q.why) : `${k !== q.ans ? `<div class="om">${meaningOf(q.opts[k], om)}</div>` : ""}<div class="om">${meaningOf(q.opts[q.ans], om)}</div>`;
    $("#why").innerHTML = `<div class="why ${right ? "ok" : "bad"}"><b>${right ? "✓ Correct! +2" : "✗ Not quite. −0.5 · Answer: " + esc(q.opts[q.ans])}</b><div class="om">${reason}</div></div>`;
    $("#skip").hidden = true; $("#next").hidden = false;
    try { navigator.vibrate && navigator.vibrate(right ? 15 : [30, 40, 30]); } catch {}
  }
  function next() {
    const card = $(".qcard"); card.classList.add("out");
    setTimeout(() => { if (finish.done) return; i++; i < qs.length ? show() : finish(); }, 250);
  }
  function finish() {
    if (finish.done) return; finish.done = true; clearInterval(timer);
    const correct = ans.filter((a, k) => a === qs[k].ans).length, skipped = ans.filter(a => a < 0).length, wrong = qs.length - correct - skipped;
    const score = correct * 2 - wrong * .5, max = qs.length * 2, time = Math.min(seconds, Math.round((Date.now() - t0) / 1000));
    const pct = Math.max(0, score) / max;
    const R = results(); const first = !R[id];
    R[id] = { score, max, correct, wrong, skipped, time, date: istDate(), first: first ? undefined : R[id].first || null };
    if (first) R[id].first = { score, correct, wrong, skipped };
    S.set("results", R);
    const verdict = pct >= .9 ? "Word master! 🏆" : pct >= .7 ? "Excellent! A strong performance" : pct >= .5 ? "Good effort. A little more revision will help" : "Revise the words and try again tomorrow";
    const mist = qs.map((q, k) => ans[k] === q.ans ? "" : `<div class="mi"><div class="q">${k + 1}. ${esc(q.stem)}</div>
      ${ans[k] >= 0 ? `<div class="y">Your answer: ${esc(q.opts[ans[k]])}</div>` : `<div class="y">Skipped</div>`}<div class="c">Correct: ${esc(q.opts[q.ans])}</div></div>`).join("");
    const L = 2 * Math.PI * 70;
    app.innerHTML = `<div class="page qz"><div class="res card"><div class="confetti" id="cf"></div><div class="kick">${esc(label)} · Result</div>
      <div class="ring"><svg width="170" height="170"><circle cx="85" cy="85" r="70" fill="none" style="stroke:var(--line2)" stroke-width="12"/>
        <circle id="arc" cx="85" cy="85" r="70" fill="none" stroke="url(#gr)" stroke-width="12" stroke-linecap="round" stroke-dasharray="${L}" stroke-dashoffset="${L}" style="transition:stroke-dashoffset 1.4s cubic-bezier(.2,.8,.2,1)"/>
        <defs><linearGradient id="gr"><stop offset="0" style="stop-color:var(--rust)"/><stop offset="1" style="stop-color:var(--gold)"/></linearGradient></defs></svg>
        <div class="v"><b id="sc">0</b><span>out of ${max}</span></div></div>
      <div class="verdict">${verdict}</div>
      <div class="rg"><div class="g"><b>${correct}</b><span>Correct</span></div><div class="r"><b>${wrong}</b><span>Wrong</span></div><div><b>${skipped}</b><span>Skipped</span></div><div><b>${mmss(time)}</b><span>Time</span></div></div>
      <div class="sync" id="sync">${SHEET ? "Saving to leaderboard…" : "The leaderboard is not set up yet. Your score is saved on this device."}</div>
      ${!first ? `<div class="sync">Only your first attempt counts on the leaderboard.</div>` : ""}
      <div class="qnav" style="justify-content:center;flex-wrap:wrap"><a class="btn" href="#/leaderboard">🏆 Leaderboard</a><a class="btn ghost" href="${backHref}">Back</a></div></div>
      ${mist ? `<div class="mist card"><div class="mi"><b class="kick">Review your mistakes</b></div>${mist}</div>` : ""}${foot()}</div>`;
    requestAnimationFrame(() => setTimeout(() => { const a = $("#arc"); if (a) a.style.strokeDashoffset = L * (1 - pct); }, 80));
    let s0 = 0; const step = Math.max(.5, Math.abs(score) / 40), cnt = setInterval(() => { const sc = $("#sc"); if (!sc) { clearInterval(cnt); return; } s0 = Math.min(score, s0 + step); sc.textContent = (Math.round(s0 * 2) / 2); if (s0 >= score) { clearInterval(cnt); sc.textContent = score; } }, 30);
    if (score <= 0) $("#sc").textContent = score;
    if (pct >= .7) { const cf = $("#cf"); const cols = ["#A3472F", "#C9A24B", "#1F5E5B", "#E2674A", "#4A5BD4"];
      for (let k = 0; k < 60; k++) cf.insertAdjacentHTML("beforeend", `<i style="left:${Math.random() * 100}%;background:${cols[k % 5]};animation-delay:${Math.random() * .6}s;transform:rotate(${Math.random() * 180}deg)"></i>`); }
    if (SHEET) {
      const p = profile() || { uid: "guest#" + vid, name: "Guest", last4: "0000" };
      post({ type: "score", uid: p.uid, name: p.name, last4: p.last4, quiz: id, label, correct, wrong, skipped, score, max, time, vid,
        answers: ans.map((a, k) => (k + 1) + (a < 0 ? "-" : "abcd"[a])).join(" ") })
        .then(r => { const el = $("#sync"); if (el) el.textContent = r && r.ok ? "✓ Score saved to the leaderboard" : "Could not save your score. Please check your internet connection."; boardCache = null; });
    }
  }
  const begin = async () => {
    if (SHEET && !profile() && !(await askProfile())) { location.hash = backHref; return; }
    timer = setInterval(tick, 1000); go.cleanup = () => clearInterval(timer); show();
  };
  app.innerHTML = `<div class="page qz">${back(backHref, "Back")}<div class="card res"><div class="kick">${esc(label)}</div><div class="h2" style="margin:8px 0">Ready?</div>
    <div class="rg"><div><b>${qs.length}</b><span>Questions</span></div><div class="g"><b>+2</b><span>Correct</span></div><div class="r"><b>−0.5</b><span>Wrong</span></div><div><b>${seconds / 60}m</b><span>Time</span></div></div>
    <p class="sub">After every answer you will see at once whether it was right, and why.${prior ? " Your previous score: " + prior.score + "/" + prior.max + "." : ""}</p>
    <div class="qnav" style="justify-content:center"><button class="btn rust" id="go">Start quiz →</button></div></div>${foot()}</div>`;
  $("#go").onclick = begin;
}
routes.quiz = n => {
  const d = dayData(n);
  if (!d || !dayOpen(n) || !d.mcq) { location.hash = "#/"; return; }
  const qs = d.mcq.sections.flatMap(s => s.q.map(([stem, opts, ans]) => ({ sec: s.t, ins: s.i, stem, opts, ans })));
  runQuiz({ id: "day-" + n, label: "Day " + n + " Quiz", qs, seconds: 600, om: d.option_meanings, backHref: "#/day/" + n });
};
routes.rquiz = id => {
  const r = revById(id);
  if (!rquizOpen(r)) { app.innerHTML = `<div class="page"><div class="empty">${back("#/", "Home")}<div class="h2">🔒 The Revision Quiz is locked</div><p>It opens ${r ? "on " + fmtDate(stepDate(revQuizStep(r))) : "soon"}.</p></div>${foot()}</div>`; return; }
  runQuiz({ id: "rev-" + id, label: `Revision Quiz · Days ${r.from}–${r.to}`, qs: r.quiz.map(q => ({ ...q })), seconds: 1800, backHref: "#/rev/" + id });
};

/* ---------- REVISION ---------- */
routes.rev = id => {
  const r = revById(id);
  if (!revOpen(r)) { app.innerHTML = `<div class="page"><div class="empty">${back("#/", "Home")}<div class="h2">🔒 The Revision is locked</div><p>It opens ${r ? "on " + fmtDate(stepDate(revSheetStep(r))) : "soon"}.</p></div>${foot()}</div>`; return; }
  const total = r.groups.reduce((a, g) => a + g.words.length, 0), R = results()["rev-" + id], qOpen = rquizOpen(r), doneRev = results()["revsheet-" + id];
  const markBtn = () => doneRev || results()["revsheet-" + id] ? `<button class="btn sm" disabled>✓ Revision done</button>` : `<button class="btn rust mark">✓ I have finished today's revision</button>`;
  const list = q => r.groups.map(g => {
    let last = null;
    const rows = g.words.filter(w => !q || (w.w + " " + w.m + " " + w.h).toLowerCase().includes(q)).map(w => {
      const gh = w.g && w.g !== last && (g.key === "cc" || g.key === "rw") ? `<div class="grph" style="grid-column:1/-1;margin:-11px -16px 6px">${g.key === "cc" ? "Set · " : "Root · "}${esc(w.g)}</div>` : "";
      last = w.g;
      return `<div class="rw">${gh}<div><b>${esc(w.w)}</b><span class="rw pr" style="display:inline;padding:0;border:0">${esc(w.p)}</span></div><span class="d">D${w.d}</span>
        <div class="m"><span class="hi">${esc(w.h)}</span>${esc(w.m)}</div>${w.s.length || w.a.length ? `<div class="sa">${w.s.length ? "≈ " + esc(w.s.join(", ")) : ""}${w.s.length && w.a.length ? " &nbsp; " : ""}${w.a.length ? "≠ " + esc(w.a.join(", ")) : ""}</div>` : ""}</div>`;
    }).join("");
    return rows ? `<section class="sect"><div class="sect-h"><h3>${esc(g.title)}</h3><small>${g.words.length} words</small></div><div class="card rvw">${rows}</div></section>` : "";
  }).join("") || `<div class="empty">No matching words found.</div>`;
  app.innerHTML = `<div class="page">${back("#/", "Home")}
    <header class="dh"><div class="kick">Revision Sheet</div><div class="big" style="font-size:clamp(44px,10vw,72px)">Days ${r.from}–${r.to}</div>
      <div class="meta"><span class="pill teal">${total} words</span><span class="pill gold">${r.quiz.length}-question tough quiz</span>${R ? `<span class="pill">Your score ${R.score}/${R.max}</span>` : ""}</div></header>
    <div class="today" style="margin-top:14px"><div class="kick">How to revise</div><p>Read each word, say its meaning aloud, then check. Go over the ones you missed once more. When you are done, tap the button below to keep today's streak.
      ${qOpen ? "" : `The tough Revision Quiz opens on <b>${fmtDate(stepDate(revQuizStep(r)))}</b>, and Day ${r.to + 1} the day after.`}</p>
      <div class="acts">${qOpen ? `<a class="btn gold" href="#/rquiz/${id}">Start Revision Quiz →</a>` : ""}<span class="mk">${markBtn()}</span></div></div>
    <div class="search"><input type="text" id="q" placeholder="Search a word, meaning or हिंदी…"></div>
    <div id="rl">${list("")}</div>
    <div class="dl card"><div class="ic">PDF</div><div class="tx"><b>Download Revision Sheet</b><span>All ${total} words, ready to print and tick off.</span></div><a class="btn rust" href="${esc(r.pdf)}" download>⤓ Download</a></div>
    ${qOpen ? `<div class="dl card" style="margin-top:12px"><div class="ic">PDF</div><div class="tx"><b>Download Revision Quiz PDF</b><span>${r.quiz.length} questions with an answer sheet and the reason for every answer.</span></div><a class="btn rust" href="${esc(r.quizPdf)}" download>⤓ Download</a></div>` : ""}
    <div style="text-align:center;margin-top:22px" class="mk">${markBtn()}</div>
    ${foot()}</div>`;
  $("#q").oninput = e => { $("#rl").innerHTML = list(e.target.value.trim().toLowerCase()); };
  app.querySelectorAll(".mark").forEach(b => b.onclick = async () => {
    const p = profile() || (await askProfile()); if (!p) return;
    const Rs = results(); Rs["revsheet-" + id] = { score: 0, max: 0, correct: 0, wrong: 0, skipped: 0, time: 0, date: istDate() }; S.set("results", Rs);
    app.querySelectorAll(".mk").forEach(x => x.innerHTML = `<button class="btn sm" disabled>✓ Revision done</button>`);
    toast("Well done! Today's streak is safe 🔥");
    post({ type: "score", uid: p.uid, name: p.name, last4: p.last4, quiz: "revsheet-" + id, label: `Revision Day · Days ${r.from}–${r.to}`,
      correct: 0, wrong: 0, skipped: 0, score: 0, max: 0, time: 0, vid, answers: "revision done" });
  });
};

/* ---------- LEADERBOARD ---------- */
const DOTS = ["#A3472F", "#1F5E5B", "#4A5BD4", "#C9A24B", "#8A4FA8", "#2A9D8F"];
const nameCell = (r, meName) => `<div class="nm">${r.dot >= 0 ? `<i class="dot" style="background:${DOTS[r.dot % 6]}"></i>` : ""}<span>${esc(r.name)}</span>${meName && r.name.toLowerCase() === meName ? " <span class='pill gold'>You</span>" : ""}</div>`;
const setupMsg = () => `<div class="card empty"><div class="h2">⏳ The leaderboard is coming soon</div><p>Setup is still in progress. Keep taking quizzes; your scores are saved on this device.</p></div>`;
async function loadBoard(el, render) {
  if (!SHEET) { el.innerHTML = setupMsg(); return; }
  el.innerHTML = `<div class="spin"></div>`;
  try { render(await board()); } catch { el.innerHTML = `<div class="card empty">Could not load. Please check your internet connection and refresh.</div>`; }
}
routes.leaderboard = () => {
  const quizzes = [];
  for (let k = curStep(); k >= 1; k--) {
    const it = stepInfo(k);
    if (it.type === "day" && dayOpen(it.n)) quizzes.push({ id: "day-" + it.n, t: "Day " + it.n });
    if (it.type === "rquiz" && rquizOpen(revById(it.id))) { const r = revById(it.id); quizzes.push({ id: "rev-" + r.id, t: "Revision " + r.from + "–" + r.to }); }
  }
  if (!quizzes.length) quizzes.push({ id: "day-1", t: "Day 1" });
  let cur = quizzes[0].id;
  app.innerHTML = `<div class="page"><header class="hero" style="padding-top:8px"><div class="kick">Leaderboard</div><h1 class="h1" style="font-size:clamp(32px,7vw,46px)">Top <em>scorers</em></h1>
    <p class="sub">First attempts only. Correct, wrong and time, open for everyone to see.</p></header>
    <div class="tabs">${quizzes.map(q => `<button data-q="${q.id}" class="${q.id === cur ? "on" : ""}">${q.t}</button>`).join("")}</div><div id="lb"></div>${foot()}</div>`;
  const el = $("#lb"), me = (profile() || {}).name;
  const draw = B => {
    const rows = (B && B.boards && B.boards[cur]) || [];
    if (!rows.length) { el.innerHTML = `<div class="card empty"><div class="h2">No scores yet</div><p>Be the first to take this quiz and claim #1! 🥇</p></div>`; return; }
    const pod = rows.slice(0, 3), med = ["🥇", "🥈", "🥉"], order = pod.length === 3 ? [1, 0, 2] : pod.map((_, k) => k);
    const mm = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    el.innerHTML = `${pod.length >= 3 ? `<div class="podium">${order.map(k => `<div class="pd ${k === 0 ? "p1" : ""}"><div class="md">${med[k]}</div><b>${esc(pod[k].name)}</b><span>${pod[k].score}/${pod[k].max}</span></div>`).join("")}</div>` : ""}
      <div class="card lb">${rows.map((r, k) => `<div class="lr ${me && r.name.toLowerCase() === me.toLowerCase() ? "me" : ""}" style="animation-delay:${k * 35}ms">
        <div class="rk">${k < 3 ? med[k] : k + 1}</div><div>${nameCell(r, me && me.toLowerCase())}<div class="sub2"><span>✅ ${r.correct} correct</span><span>❌ ${r.wrong} wrong</span><span>⏭️ ${r.skipped} skipped</span><span>⏱ ${mm(r.time)}</span></div></div>
        <div class="sc"><b>${r.score}</b><span>/ ${r.max}</span></div></div>`).join("")}</div>
      <p class="note-s">Updated every minute · ${rows.length} learners</p>`;
  };
  app.querySelectorAll(".tabs button").forEach(b => b.onclick = () => { cur = b.dataset.q; app.querySelectorAll(".tabs button").forEach(x => x.classList.toggle("on", x === b)); loadBoard(el, draw); });
  loadBoard(el, draw);
};

/* ---------- STREAKS ---------- */
const badges = s => (s >= 100 ? "👑" : s >= 30 ? "🥇" : s >= 7 ? "🥈" : s >= 3 ? "🥉" : "");
routes.streaks = () => {
  app.innerHTML = `<div class="page"><header class="hero" style="padding-top:8px"><div class="kick">Consistency Board</div><h1 class="h1" style="font-size:clamp(32px,7vw,46px)">Who keeps <em>going</em></h1>
    <p class="sub">Take at least one quiz every day to grow your streak. 🥉 3 days · 🥈 7 days · 🥇 30 days · 👑 100 days</p></header><div id="sb"></div>${foot()}</div>`;
  const el = $("#sb"), me = ((profile() || {}).name || "").toLowerCase();
  loadBoard(el, B => {
    const rows = (B && B.streaks) || [];
    if (!rows.length) { el.innerHTML = `<div class="card empty"><div class="h2">Start your streak! 🔥</div><p>Take today's quiz and your name will be at the top.</p></div>`; return; }
    el.innerHTML = `<div class="card lb">${rows.map((r, k) => `<div class="lr ${me && r.name.toLowerCase() === me ? "me" : ""}" style="animation-delay:${k * 35}ms">
      <div class="rk">${k + 1}</div><div>${nameCell(r, me)}<div class="sub2"><span>📅 ${r.days} days done</span><span>✅ ${r.correct} correct</span><span>❌ ${r.wrong} wrong</span><span>⭐ ${r.avg}% avg</span><span>Best 🔥${r.best}</span></div></div>
      <div class="sc"><b>🔥 ${r.streak}</b><span>${badges(r.streak) || "day streak"}</span></div></div>`).join("")}</div>
      <p class="note-s">Your streak continues as long as you complete at least one quiz (or revision) every day, India time.</p>`;
  });
};

/* ---------- REVIEWS ---------- */
routes.reviews = () => {
  let stars = 0, diff = "";
  const od = openDay();
  app.innerHTML = `<div class="page"><header class="hero" style="padding-top:8px"><div class="kick">Your feedback matters</div><h1 class="h1" style="font-size:clamp(32px,7vw,46px)">Write your <em>review</em></h1>
    <p class="sub">Your suggestions help make every next day better.</p></header>
    <div class="card" style="padding:20px">
      <label class="fl">Rating</label><div class="stars">${[1, 2, 3, 4, 5].map(k => `<button data-s="${k}" aria-label="${k} stars">★</button>`).join("")}</div>
      <label class="fl">How did today feel?</label><div class="seg" id="df">${["Easy", "Medium", "Hard"].map(x => `<button data-d="${x}">${x}</button>`).join("")}</div>
      <label class="fl">Which day is this about? (optional)</label><div class="seg" id="dy"><button data-y="" class="on">General</button>${Array.from({ length: od }, (_, k) => `<button data-y="${k + 1}">Day ${k + 1}</button>`).reverse().slice(0, 5).join("")}</div>
      <label class="fl">Your review</label><textarea id="rt" maxlength="800" placeholder="What did you like? What could be better?"></textarea>
      <div class="err" id="re"></div><div style="text-align:right;margin-top:8px"><button class="btn rust" id="rs">Submit review</button></div></div>
    <div class="sec-h"><h2 class="h2">What learners say</h2></div><div id="rvl"></div>
    <div class="card contact"><div class="kick">Or reach out directly</div>
      ${(C.EMAILS || []).map(e => `<a class="crow" href="mailto:${esc(e)}"><img src="assets/mail.png" alt=""><div><small>Email</small><b>${esc(e)}</b></div><span class="go">Write ›</span></a>`).join("")}
      <a class="crow" href="https://wa.me/${esc(C.WHATSAPP_NUMBER)}" target="_blank" rel="noopener"><img src="assets/whatsapp.png" alt=""><div><small>WhatsApp</small><b>+${esc(String(C.WHATSAPP_NUMBER).replace(/^91/, "91 "))}</b></div><span class="go">Chat ›</span></a>
      <a class="crow jn" href="${esc(C.WHATSAPP_GROUP)}" target="_blank" rel="noopener"><img src="assets/whatsapp.png" alt=""><div><small>Join the daily learning series</small><b>Tap on this link to join</b></div><span class="go">Join ›</span></a>
    </div>${foot(false)}</div>`;
  let day = "";
  app.querySelectorAll(".stars button").forEach(b => b.onclick = () => { stars = +b.dataset.s; app.querySelectorAll(".stars button").forEach(x => x.classList.toggle("on", +x.dataset.s <= stars)); });
  app.querySelectorAll("#df button").forEach(b => b.onclick = () => { diff = b.dataset.d; app.querySelectorAll("#df button").forEach(x => x.classList.toggle("on", x === b)); });
  app.querySelectorAll("#dy button").forEach(b => b.onclick = () => { day = b.dataset.y; app.querySelectorAll("#dy button").forEach(x => x.classList.toggle("on", x === b)); });
  $("#rs").onclick = async () => {
    const text = $("#rt").value.trim();
    if (!stars) return ($("#re").textContent = "Please choose a star rating.");
    if (text.length < 5) return ($("#re").textContent = "Please write a little more (at least 5 letters).");
    if (!SHEET) return ($("#re").textContent = "Reviews are not set up yet. Please email or WhatsApp instead.");
    const p = profile() || (await askProfile()); if (!p) return;
    $("#rs").disabled = true; $("#rs").textContent = "Sending…";
    const r = await post({ type: "review", uid: p.uid, name: p.name, last4: p.last4, rating: stars, difficulty: diff, day, text, vid });
    if (r && r.ok) { $("#rt").value = ""; toast("Thank you! Your review has been received 🙏"); $("#rs").textContent = "Sent ✓"; }
    else { $("#rs").disabled = false; $("#rs").textContent = "Submit review"; $("#re").textContent = "Could not send. Please try again."; }
  };
  const el = $("#rvl");
  loadBoard(el, B => {
    const rv = (B && B.reviews) || [];
    el.innerHTML = rv.length ? `<div class="rvs">${rv.map((r, k) => `<div class="card rvc rv" ${stag(k)}><div class="st2">${"★".repeat(r.rating)}${"☆".repeat(5 - r.rating)}</div><p>“${esc(r.text)}”</p>
      <small>— ${esc(r.name)}${r.day ? " · Day " + esc(r.day) : ""}${r.difficulty ? " · found it " + esc(r.difficulty) : ""}</small></div>`).join("")}</div>`
      : `<div class="card empty">Be the first to write a review! ✍️</div>`;
  });
};

/* ---------- theme toggle (circular reveal) ---------- */
const themeBtn = $("#theme");
const setMeta = t => { const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = t === "dark" ? "#2C241E" : "#FBF7EF"; };
setMeta(document.documentElement.dataset.theme);
themeBtn.onclick = e => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  const apply = () => { document.documentElement.dataset.theme = next; setMeta(next); try { localStorage.setItem("v200_theme", next); } catch {} };
  if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) { apply(); return; }
  const r = themeBtn.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  const rad = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  document.startViewTransition(apply).ready.then(() => {
    document.documentElement.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${rad}px at ${x}px ${y}px)`] },
      { duration: 650, easing: "cubic-bezier(.2,.8,.2,1)", pseudoElement: "::view-transition-new(root)" });
  });
};

go();
})();
