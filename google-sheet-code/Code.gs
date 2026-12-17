/**
 * 200 Days of Vocabulary — Google Sheet backend
 * Paste this whole file into Extensions → Apps Script, Save, then Deploy → New deployment → Web app
 * (Execute as: Me · Who has access: Anyone). Copy the Web app URL into config.js.
 *
 * Tabs created automatically:
 *   Scores    – every quiz attempt (private details: last 4 digits, answers)
 *   Reviews   – every review; tick the "Show on site" box to publish it
 *   Visits    – one row per page visit
 *   Dashboard – daily visitors, quiz takers, reviews (only you can see this)
 */
const TZ = "Asia/Kolkata";
const HEAD = {
  Scores: ["Time", "Date", "Name", "Last 4 digits", "User ID", "Quiz", "Quiz name", "Correct", "Wrong", "Skipped", "Score", "Max", "Time (sec)", "Answers", "Visitor"],
  Reviews: ["Time", "Date", "Name", "Last 4 digits", "User ID", "Stars", "Difficulty", "Day", "Review", "Show on site"],
  Visits: ["Time", "Date", "Visitor", "Page", "New visitor", "Name"]
};

function sheet_(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(HEAD[name]);
    sh.getRange(1, 1, 1, HEAD[name].length).setFontWeight("bold").setBackground("#2B2622").setFontColor("#FBF7EF");
    sh.setFrozenRows(1);
  }
  return sh;
}

function setup() {
  Object.keys(HEAD).forEach(sheet_);
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let d = ss.getSheetByName("Dashboard");
  if (!d) d = ss.insertSheet("Dashboard", 0);
  d.clear();
  d.getRange("A1").setValue("200 Days of Vocabulary — Dashboard").setFontSize(16).setFontWeight("bold");
  d.getRange("A3").setValue("Total unique visitors").setFontWeight("bold");
  d.getRange("B3").setFormula('=COUNTUNIQUE(Visits!C2:C)');
  d.getRange("A4").setValue("Total learners who took a quiz").setFontWeight("bold");
  d.getRange("B4").setFormula('=COUNTUNIQUE(Scores!E2:E)');
  d.getRange("A5").setValue("Total quiz attempts").setFontWeight("bold");
  d.getRange("B5").setFormula('=COUNTA(Scores!A2:A)');
  d.getRange("A6").setValue("Total reviews").setFontWeight("bold");
  d.getRange("B6").setFormula('=COUNTA(Reviews!A2:A)');
  d.getRange("A8").setValue("Daily visitors (unique)").setFontWeight("bold");
  d.getRange("A9").setFormula('=IFERROR(QUERY(UNIQUE(Visits!B2:C),"select Col1, count(Col2) where Col1 is not null group by Col1 order by Col1 desc label Col1 \'Date\', count(Col2) \'Visitors\'",0),"No visits yet")');
  d.getRange("D8").setValue("Daily quiz takers").setFontWeight("bold");
  d.getRange("D9").setFormula('=IFERROR(QUERY(UNIQUE({Scores!B2:B,Scores!E2:E}),"select Col1, count(Col2) where Col1 is not null group by Col1 order by Col1 desc label Col1 \'Date\', count(Col2) \'Learners\'",0),"No quizzes yet")');
  d.getRange("G8").setValue("Most opened pages").setFontWeight("bold");
  d.getRange("G9").setFormula('=IFERROR(QUERY(Visits!D2:D,"select D, count(D) where D is not null group by D order by count(D) desc limit 15 label D \'Page\', count(D) \'Opens\'",0),"")');
  d.getRange("J8").setValue("New visitors per day").setFontWeight("bold");
  d.getRange("J9").setFormula('=IFERROR(QUERY(Visits!B2:E,"select B, count(E) where E = TRUE group by B order by B desc label B \'Date\', count(E) \'New\'",0),"")');
  d.setColumnWidth(1, 230);
  // Each new review gets its own "Show on site" checkbox (see doPost).
  // Empty pre-made checkboxes would push new reviews down to row 1001, so remove them.
  const rv = sheet_("Reviews");
  if (rv.getMaxRows() > 1) {
    const filled = rv.getRange(2, 1, rv.getMaxRows() - 1, 1).getValues().filter(r => r[0] !== "").length;
    if (filled === 0) rv.getRange(2, 10, rv.getMaxRows() - 1, 1).removeCheckboxes();
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.tryLock(10000);
  try {
    const b = JSON.parse(e.postData.contents);
    const now = new Date(), date = Utilities.formatDate(now, TZ, "yyyy-MM-dd");
    const clean = (s, n) => { const v = String(s == null ? "" : s).slice(0, n || 200); return /^[=+\-@]/.test(v) ? "'" + v : v; };
    if (b.type === "score") {
      if (Object.keys(HEAD).some(n => !SpreadsheetApp.getActiveSpreadsheet().getSheetByName(n))) setup();
      sheet_("Scores").appendRow([now, date, clean(b.name, 24), "'" + clean(b.last4, 4), clean(b.uid, 40), clean(b.quiz, 20), clean(b.label, 60),
        +b.correct || 0, +b.wrong || 0, +b.skipped || 0, +b.score || 0, +b.max || 0, +b.time || 0, clean(b.answers, 400), clean(b.vid, 40)]);
      CacheService.getScriptCache().remove("all");
    } else if (b.type === "review") {
      if (!SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Reviews")) setup();
      const sh = sheet_("Reviews");
      sh.appendRow([now, date, clean(b.name, 24), "'" + clean(b.last4, 4), clean(b.uid, 40), Math.max(1, Math.min(5, +b.rating || 0)),
        clean(b.difficulty, 10), clean(b.day, 4), clean(b.text, 800), false]);
      sh.getRange(sh.getLastRow(), 10).insertCheckboxes();
    } else if (b.type === "visit") {
      sheet_("Visits").appendRow([now, date, clean(b.vid, 40), clean(b.page, 30), !!b.isNew, clean(b.name, 24)]);
    }
    return json_({ ok: true });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function doGet(e) {
  const cache = CacheService.getScriptCache();
  const hit = cache.get("all");
  if (hit) return ContentService.createTextOutput(hit).setMimeType(ContentService.MimeType.JSON);
  const out = JSON.stringify(build_());
  try { cache.put("all", out, 60); } catch (x) {}
  return ContentService.createTextOutput(out).setMimeType(ContentService.MimeType.JSON);
}

function build_() {
  const rows = sheet_("Scores").getDataRange().getValues().slice(1);
  // first attempt per user per quiz
  const first = {}, users = {};
  rows.forEach(r => {
    const uid = String(r[4]), quiz = String(r[5]), date = Utilities.formatDate(new Date(r[0]), TZ, "yyyy-MM-dd");
    const rec = { uid, name: String(r[2]), correct: +r[7], wrong: +r[8], skipped: +r[9], score: +r[10], max: +r[11], time: +r[12] };
    const k = quiz + "|" + uid;
    if (!first[k]) first[k] = Object.assign({ quiz }, rec);
    const u = users[uid] || (users[uid] = { uid, name: rec.name, dates: {}, quizzes: {}, correct: 0, wrong: 0, pct: [] });
    u.name = rec.name; u.dates[date] = 1;
    if (!u.quizzes[quiz]) { u.quizzes[quiz] = 1; u.correct += rec.correct; u.wrong += rec.wrong; if (rec.max > 0) u.pct.push(Math.max(0, rec.score) / rec.max); }
  });
  // colour dot only when two different people share a name
  const byName = {};
  Object.values(users).forEach(u => { const n = u.name.toLowerCase(); (byName[n] = byName[n] || []).push(u.uid); });
  const dot = (uid, name) => { const l = byName[name.toLowerCase()] || []; return l.length > 1 ? l.indexOf(uid) : -1; };
  const boards = {};
  Object.values(first).filter(r => r.max > 0).forEach(r => (boards[r.quiz] = boards[r.quiz] || []).push(r));
  Object.keys(boards).forEach(q => {
    boards[q] = boards[q].sort((a, b) => b.score - a.score || a.time - b.time).slice(0, 50)
      .map(r => ({ name: r.name, dot: dot(r.uid, r.name), correct: r.correct, wrong: r.wrong, skipped: r.skipped, score: r.score, max: r.max, time: r.time }));
  });
  const today = Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd");
  const yest = Utilities.formatDate(new Date(Date.now() - 864e5), TZ, "yyyy-MM-dd");
  const prev = d => Utilities.formatDate(new Date(new Date(d + "T12:00:00+05:30").getTime() - 864e5), TZ, "yyyy-MM-dd");
  const streaks = Object.values(users).map(u => {
    const ds = Object.keys(u.dates).sort();
    let best = 0, run = 0, last = null;
    ds.forEach(d => { run = last && prev(d) === last ? run + 1 : 1; best = Math.max(best, run); last = d; });
    let cur = 0, c = u.dates[today] ? today : u.dates[yest] ? yest : null;
    while (c && u.dates[c]) { cur++; c = prev(c); }
    const days = Object.keys(u.quizzes).filter(q => q.indexOf("day-") === 0).length;
    const avg = u.pct.length ? Math.round(u.pct.reduce((a, b) => a + b, 0) / u.pct.length * 100) : 0;
    return { name: u.name, dot: dot(u.uid, u.name), streak: cur, best, days, avg, correct: u.correct, wrong: u.wrong };
  }).sort((a, b) => b.streak - a.streak || b.days - a.days || b.avg - a.avg).slice(0, 100);
  const reviews = sheet_("Reviews").getDataRange().getValues().slice(1).filter(r => r[9] === true).reverse().slice(0, 30)
    .map(r => ({ name: String(r[2]), rating: +r[5], difficulty: String(r[6]), day: String(r[7]), text: String(r[8]) }));
  return { ok: true, boards, streaks, reviews, updated: new Date().toISOString() };
}

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
