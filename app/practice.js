// practice.js: the Benchmark and practice card on the training log (2026-12-12, docs/plans/practice_cloud_plan.md
// step 4): where the player is on the practice ladder, each set against the target, the sets and the
// benchmarks. From benchmark_runs and practice_sets, which the phone sends; the database decides who sees
// them (the player, their coach, admins). Nothing here changes anything.
// Uses index.html's $, esc, fmt, mock, db, me, playerCode, playerIds, fromMock, legendHtml, longDate, shortDate, card.

// ---- The practice rules: a copy of the phone's (Cue Coach Android, Focus.kt). Change them there first,
// then here; both are checked against the same examples, practice_rules_cases.json
// (cloud/production/tests/practice_rules_test.ts here, PracticeRulesCasesTest.kt there).
const LADDER = {
  PRACTICE_PER_TEST: 10, PASSES_TO_MOVE_UP: 2,
  stages: ["Focus drill", "D10 Center line 10-ball", "D07 Mighty X Follow"],
  fundamentals: {
    follow: { title: "Follow-through", good: "settled", measure: "strokes where the cue settled", part: "Follow-through" },
    tempo: { title: "Tempo and rhythm", good: "smooth", measure: "backswings 0.5 s or longer", part: "Rushed backswing" },
  },
  pct: (good, strokes) => (strokes ? Math.round((100 * good) / strokes) : 0),
  /** Halfway from the benchmark's number to 100, rounded up. */
  target: (start) => start + Math.ceil((100 - start) / 2),
  needed: (target, strokes) => Math.ceil((target * strokes) / 100 - 1e-9),
  at: (t) => new Date(t).getTime(),

  /** The practice a benchmark's "work on" leads to (follow, tempo), or null when there is none in the app yet. */
  forWorkOn(scores) {
    const f = scores?.fundamentals?.find((x) => x.name === scores.work_on);
    if (!f) return null;
    const weakest = f.parts.filter((p) => p.score != null).reduce((a, p) => (a && a.score <= p.score ? a : p), null);
    return Object.keys(this.fundamentals).find((k) => this.fundamentals[k].title === f.name && this.fundamentals[k].part === weakest?.name) || null;
  },

  /** What the player is practicing now: what the last benchmark says until they practice, then whatever they practiced last. */
  current(sets, runs) {
    const last = sets.filter((s) => this.fundamentals[s.fundamental]).reduce((a, s) => (a && this.at(a.started_at) >= this.at(s.started_at) ? a : s), null);
    const run = this.newest(runs)[0], workOn = run ? this.forWorkOn(run.scores) : null;
    return !last || (workOn && this.at(last.started_at) < this.at(run.finished_at)) ? workOn : last.fundamental;
  },
  newest(runs) { return [...runs].sort((a, b) => this.at(b.finished_at) - this.at(a.finished_at)); },

  /** Where the player stands on one fundamental's ladder, from their sets and benchmarks. stage 4: all three passed. */
  path(allSets, runs, fundamental) {
    const run = this.newest(runs).find((r) => r.scores?.starts?.[fundamental] != null);
    const since = run ? this.at(run.finished_at) : null;
    let start = run ? run.scores.starts[fundamental] : null, stage = 1, practice = 0, passes = 0, lastPass = null;
    const sets = allSets.filter((s) => s.fundamental === fundamental && (since == null || this.at(s.started_at) >= since))
      .sort((a, b) => this.at(a.started_at) - this.at(b.started_at));
    for (const s of sets) {
      const kind = run && s.kind === "start" ? "practice" : s.kind;
      if (kind === "start") { if (start == null) start = this.pct(s.good, s.strokes); }
      else if (s.stage !== stage) continue;
      else if (kind === "practice") practice++;
      else {
        practice = 0;
        if (!s.passed) { passes = 0; lastPass = null; }
        // A second pass counts only on another day than the first.
        else if (passes >= 1 && lastPass !== s.set_date) { stage++; passes = 0; lastPass = null; }
        else { passes = 1; lastPass = s.set_date; }
      }
    }
    const finished = stage > this.stages.length;
    const next = start == null ? "start" : finished ? null : practice < this.PRACTICE_PER_TEST ? "practice" : "test";
    return { start, target: start == null ? null : this.target(start), stage, practice, passes, lastPass, next, finished, sets, fromBenchmark: !!run };
  },
};

// ---- The card
let benchChart = null;
async function practiceRows(id) {
  if (mock) {
    const own = (r) => r.owner_id === id;
    return [(await fromMock("benchmark_runs")).filter(own), (await fromMock("practice_sets")).filter(own)];
  }
  const read = async (table, cols) => {
    const { data, error } = await db.from(table).select(cols).eq("owner_id", id).order("started_at", { ascending: false });
    if (error) throw new Error(`${table}: ${error.message}`);
    return data || [];
  };
  return Promise.all([
    read("benchmark_runs", "started_at, finished_at, run_date, template_id, template_version, table_size_ft, total_score, max_score, shots, scores"),
    read("practice_sets", "started_at, set_date, fundamental, stage, kind, strokes, good, target_pct, passed, pots, cue_balls")]);
}

async function loadPractice() {
  const panel = $("bench-panel"), code = playerCode, id = playerIds[code] || (code === me?.player_code ? me.id : null);
  benchChart?.destroy(); benchChart = null;
  panel.hidden = true;
  if (!id) return;
  let runs, sets;
  // A coach or player whose rows can't be read just doesn't get the card; the rest of the log is fine.
  try { [runs, sets] = await practiceRows(id); } catch (e) { console.warn(e.message); return; }
  if (code !== playerCode || (!runs.length && !sets.length)) return;  // another player was picked meanwhile, or nothing yet
  panel.hidden = false;
  drawPractice(LADDER.newest(runs), sets);
}

function practiceTest(p) {
  const last = p.sets.filter((s) => s.kind === "test" && s.stage === p.stage).pop();
  if (p.passes) return ["1 of 2 passed", `${shortDate(p.lastPass)} · 1 more, on another day, to move up`];
  return [last && !last.passed ? "Last one not passed" : "None yet", `${last && !last.passed ? `${shortDate(last.set_date)} · ` : ""}2 in a row, on different days, to move up`];
}

function drawPractice(runs, sets) {
  const key = LADDER.current(sets, runs), f = LADDER.fundamentals[key], own = playerCode === me?.player_code;
  const p = f && LADDER.path(sets, runs, key), workOn = runs[0]?.scores?.work_on;
  $("bench-now").hidden = !p;
  if (!f) $("bench-head").textContent = workOn ? `Work on: ${workOn}. Its practice isn't in the app yet.` : "The last benchmark has no strokes to pick a practice from.";
  else if (p.finished) $("bench-head").innerHTML = `<b>${f.title}</b>: all three stages passed ✓ ${own ? "Re-take" : "Time to re-take"} the Benchmark to see what to work on next.`;
  else $("bench-head").innerHTML = `Practicing <b>${f.title}</b>: ${f.measure}.`;
  if (p) {
    const good = p.sets.reduce((a, s) => a + s.good, 0), all = p.sets.reduce((a, s) => a + s.strokes, 0), last = p.sets[p.sets.length - 1];
    const [test, testSub] = practiceTest(p), per = p.stage === 1 ? 15 : 10;
    $("bench-now").innerHTML = [
      p.finished ? "" : card("Stage", `${p.stage} of ${LADDER.stages.length}`, LADDER.stages[p.stage - 1]),
      p.finished ? "" : card("Practice sets", `${Math.min(p.practice, LADDER.PRACTICE_PER_TEST)} of ${LADDER.PRACTICE_PER_TEST}`, p.next === "test" ? "test next" : "before the next test"),
      p.finished ? "" : card("Test", test, testSub),
      p.start == null ? "" : card("Target", `${p.target}%`, `${p.finished ? "" : `${LADDER.needed(p.target, per)} of ${per} strokes · `}${p.fromBenchmark ? "benchmark" : "started at"} ${p.start}%`),
      all ? card(p.fromBenchmark ? "Since the benchmark" : "So far", `${LADDER.pct(good, all)}% ${f.good}`, `${good} of ${all} strokes, ${p.sets.length} set${p.sets.length === 1 ? "" : "s"}`) : "",
      last ? card("Last set", `${LADDER.pct(last.good, last.strokes)}%`, `${last.good} of ${last.strokes} · ${shortDate(last.set_date)}`) : "",
    ].join("");
  }
  $("bench-plan").innerHTML = planHtml(p, f, workOn, own);
  drawPracticeChart(p, f);
  const newest = [...sets].sort((a, b) => LADDER.at(b.started_at) - LADDER.at(a.started_at));
  $("bench-sets-all").hidden = !newest.length;
  $("bench-sets-all").querySelector("summary").textContent = newest.length === 1 ? "Show the set" : `Show all ${newest.length} sets`;
  $("bench-sets").innerHTML = `<tr><th>Date</th><th>Practice</th><th>Stage</th><th>Good</th><th></th><th title="the target when the set was shot">Target</th><th title="balls made, as marked on the phone (since Dec 17)">Balls</th><th></th></tr>` + newest.map((s) => {
    const what = LADDER.fundamentals[s.fundamental];
    const tag = s.kind === "test" ? `<span class="tag ${s.passed ? "passed" : ""}">Test ${s.passed ? "passed" : "not passed"}</span>` : "";
    return `<tr><td>${shortDate(s.set_date)}</td><td>${esc(what?.title || s.fundamental)}</td><td>${s.stage}</td><td>${s.good} of ${s.strokes}</td>
      <td>${LADDER.pct(s.good, s.strokes)}%</td><td>${s.target_pct == null ? "–" : `${s.target_pct}%`}</td><td>${ballsWords(s)}</td><td>${tag}</td></tr>`;
  }).join("");
  $("bench-runs-wrap").hidden = !runs.length;
  shownRuns = runs;
  $("bench-runs").innerHTML = runs.map((r, i) => {
    const fs = (r.scores?.fundamentals || []).filter((x) => x.ranked && x.score != null).sort((a, b) => a.score - b.score);
    return `<details class="bench-run"><summary><b>${longDate(r.run_date)}</b> · ${r.table_size_ft} ft table · <b>${r.total_score}</b> of ${r.max_score} points${r.scores?.work_on ? ` · work on ${esc(r.scores.work_on)}` : ""}</summary>
      ${fs.length ? `<table>${fs.map((x) => `<tr><td>${esc(x.name)}</td><td class="bench-bar"><i style="width:${Math.max(0, Math.min(100, Number(x.score)))}%"></i></td><td>${fmt(x.score, 0)}</td></tr>`).join("")}</table>
      <div class="small">Stroke scores out of 100, lowest first, from ${fmt(r.scores.strokes, 0)} measured strokes.</div>` : `<div class="small">No strokes were measured.</div>`}
      <div class="bench-open"><button class="link" data-run="${i}">Open the full report →</button></div></details>`;
  }).join("");
  $("bench-runs").querySelectorAll("button[data-run]").forEach((b) => (b.onclick = () => openBenchReport(shownRuns[b.dataset.run])));
}

/**
 * The training plan (2026-12-17, Billy: "make it so people can see their training plan on the website"):
 * the three stages, which are done, and the next step in plain words. From LADDER.path, the same rules as
 * the phones; nothing new is worked out here.
 */
function planHtml(p, f, workOn, own) {
  const your = own ? "Your" : "Their";
  if (!f) return workOn
    ? `<div class="lbl">${your} training plan</div><div class="next">Work on ${esc(workOn)}.</div>
       <div class="small">Practice for it isn't in the app yet, so for now a coach sets the drills for it.</div>`
    : "";
  const steps = LADDER.stages.map((name, i) => {
    const n = i + 1, cls = p.finished || n < p.stage ? "done" : n === p.stage ? "now" : "";
    return `<li class="${cls}">${cls === "done" ? "✓ " : ""}${n}. ${esc(name)}</li>`;
  }).join("");
  const per = p.stage === 1 ? 15 : 10, sets = (k) => `${k} practice set${k === 1 ? "" : "s"}`;
  const pass = p.target == null ? "" : ` To pass: ${LADDER.needed(p.target, per)} of ${per} strokes ${f.good} (${p.target}%).`;
  const stageName = `stage ${p.stage}, ${LADDER.stages[p.stage - 1]}`, them = own ? "you" : "them";
  const up = p.stage < LADDER.stages.length ? `moves ${them} up to stage ${p.stage + 1}` : `finishes all three stages`;
  let next, then = "";
  if (p.finished) next = `All three stages passed. Next: re-take the Benchmark Test to see what to work on next.`;
  else if (p.next === "start") next = `Next: a first set of ${per} strokes. It sets ${own ? "your" : "their"} target.`;
  else if (p.next === "practice") {
    const left = LADDER.PRACTICE_PER_TEST - Math.min(p.practice, LADDER.PRACTICE_PER_TEST);
    next = `Next: ${sets(left)} of ${per} strokes on ${stageName}, then a test.`;
    const held = p.passes ? ` Test passed on ${shortDate(p.lastPass)}: one more, on another day, ${up}.` : "";
    then = `${LADDER.PRACTICE_PER_TEST} practice sets before each test.${held}${pass}`;
  } else {
    next = `Next: a test on ${stageName}, ${per} strokes.`;
    then = (p.passes
      ? `${own ? "You" : "They"} passed one on ${shortDate(p.lastPass)}; one more, on another day, ${up}.`
      : `Two passed tests in a row, on different days: that ${up}.`) + pass;
  }
  return `<div class="lbl">${your} training plan: ${esc(f.title)}</div><ol>${steps}</ol>
    <div class="next">${next}</div>${then ? `<div class="small">${then}</div>` : ""}
    ${p.finished ? "" : `<div class="small">${own ? "Shoot" : "They shoot"} the sets in the app, on the Training page.</div>`}`;
}

/** Each set since the benchmark, in percent, against the target. */
function drawPracticeChart(p, f) {
  benchChart?.destroy(); benchChart = null;
  const sets = p?.sets || [];
  $("bench-chart-wrap").hidden = !sets.length; $("bench-legend").hidden = !sets.length;
  if (!sets.length) return;
  const test = (s) => s.kind === "test", line = (label, v, color) => ({ label, data: sets.map(() => v), borderColor: color, borderWidth: 2, borderDash: [5, 4], pointRadius: 0, order: 1 });
  const datasets = [{ label: "Set", data: sets.map((s) => LADDER.pct(s.good, s.strokes)), borderColor: "#e8792e", borderWidth: 1.5, order: 0, clip: false,
    pointStyle: sets.map((s) => (test(s) ? "triangle" : "circle")), pointRadius: sets.map((s) => (test(s) ? 7 : 4.5)), pointHoverRadius: 8,
    pointBackgroundColor: sets.map((s) => (test(s) ? "#f4f4f5" : "#e8792e")), pointBorderColor: "#2a2a2e", pointBorderWidth: 2 }];
  const items = [["Practice set", "#e8792e", "dot"]];
  if (sets.some(test)) items.push(["Test", "#f4f4f5", "tri"]);
  if (p.target != null) {
    datasets.push(line("Target", p.target, "#3987e5"), line(p.fromBenchmark ? "Benchmark" : "Started at", p.start, "#b4b4bb"));
    items.push([`Target ${p.target}%`, "#3987e5", "ln dash"], [`${p.fromBenchmark ? "Benchmark" : "Started at"} ${p.start}%`, "#b4b4bb", "ln dash"]);
  }
  $("bench-legend").innerHTML = legendHtml(items);
  benchChart = new Chart($("c-bench"), {
    type: "line", data: { labels: sets.map((s) => shortDate(s.set_date)), datasets },
    options: {
      maintainAspectRatio: false, animation: { duration: 250 }, interaction: { mode: "index", intersect: false }, layout: { padding: { top: 8 } },
      plugins: { legend: { display: false }, tooltip: { filter: (it) => it.datasetIndex === 0, callbacks: {
        title: (it) => { const s = sets[it[0].dataIndex]; return `${longDate(s.set_date)}, stage ${s.stage}${test(s) ? ` (test ${s.passed ? "passed" : "not passed"})` : ""}`; },
        label: (it) => { const s = sets[it.dataIndex]; return ` ${s.good} of ${s.strokes} ${f.good} (${it.raw}%)`; } } } },
      scales: {
        x: { ticks: { color: "#b4b4bb", autoSkip: true, maxTicksLimit: 8, maxRotation: 0 }, grid: { display: false } },
        y: { min: 0, max: 100, ticks: { color: "#b4b4bb", stepSize: 25, callback: (v) => `${v}%` }, grid: { color: "#3a3a40" } },
      },
    },
  });
}

// ---- The Benchmark report (2026-12-17, Billy: "I would like to see the benchmark report on the website").
// The phone's report, section for section: a copy of Cue Coach Android's BenchmarkReport.kt and
// BenchmarkReportScreen.kt (iPhone: Benchmark.swift, BenchmarkViews.swift). Change those first, then here.
// The shots' names come from benchmark.json, a copy of the app's app/src/main/assets/benchmark.json:
// copy it again whenever the app's changes.
let shownRuns = [], benchTemplate = null;
async function benchmarkTemplate() {
  benchTemplate ??= fetch("benchmark.json").then((r) => { if (!r.ok) throw new Error(`benchmark.json: HTTP ${r.status}`); return r.json(); });
  return benchTemplate;
}
const BENCH = {
  POINTS: { passFail: 1, zoneOnly: 1, potOnly: 1, potPlusZone: 2 },
  DISTANCE_TYPES: ["stop", "cut"], STRAIGHT_POTS: ["stop", "follow", "draw"],
  ZONE_WORDS: { short: "cue ball short", long: "cue ball long", rail: "cue ball hit a rail" },
  /** Why a shot lost points, or null when it earned them all. */
  missWords(seg, s) {
    if (!s || (s.gate == null && s.pot == null && s.zone == null)) return "not marked";
    if (s.points >= this.POINTS[seg.scoring]) return null;
    const zone = this.ZONE_WORDS[s.zone] || "cue ball missed the zone";
    return { passFail: "fail", zoneOnly: zone, potOnly: "ball missed", potPlusZone: s.pot === true ? `ball made, ${zone}` : "ball missed" }[seg.scoring] || "no points";
  },
  /** Each segment's points and misses, aim by distance, aim by angle: BenchmarkReport.of. */
  report(t, shots) {
    const segs = t.segments.map((seg, i) => ({ ...seg, order: i + 1, per: this.POINTS[seg.scoring] }));
    const shot = (seg, k) => shots.find((s) => s.segment === seg.order && s.rung === k + 1);
    const segments = segs.map((seg) => ({
      seg, points: seg.rungs.reduce((a, _, k) => a + (shot(seg, k)?.points || 0), 0),
      misses: seg.rungs.map((r, k) => [r, this.missWords(seg, shot(seg, k))]).filter(([, w]) => w).map(([r, w]) => `${r.label}: ${w}`),
    }));
    const distance = segs.filter((seg) => this.DISTANCE_TYPES.includes(seg.shot_type) && seg.scoring !== "passFail").map((seg) => {
      const made = seg.rungs.map((_, k) => shot(seg, k)?.pot ?? null), miss = made.indexOf(false);
      return { seg, made, firstMiss: miss < 0 ? null : miss + 1 };
    });
    const misses = distance.map((d) => d.firstMiss).filter((m) => m != null);
    const potted = segs.filter((seg) => seg.scoring === "potOnly" || seg.scoring === "potPlusZone");
    const rate = (degrees, list) => {
      const marks = list.flatMap((seg) => seg.rungs.map((_, k) => shot(seg, k)?.pot ?? null));
      return { degrees, made: marks.filter((m) => m === true).length, shots: marks.length };
    };
    const straight = potted.filter((seg) => this.STRAIGHT_POTS.includes(seg.shot_type) && (seg.cut_degrees ?? 0) === 0);
    const cutAngles = [...new Set(potted.filter((seg) => seg.shot_type === "cut" && seg.cut_degrees != null).map((seg) => seg.cut_degrees))].sort((a, b) => a - b);
    const angles = [...(straight.length ? [rate(0, straight)] : []), ...cutAngles.map((d) => rate(d, potted.filter((seg) => seg.shot_type === "cut" && seg.cut_degrees === d)))];
    return { segments, distance, workStartsAt: misses.length ? Math.min(...misses) : null, angles };
  },
  /** The fundamentals ranked for work: lowest first, ties in order, unscored last, Aim (not ranked) at the end. */
  ranking(fs) {
    const ranked = fs.filter((f) => f.ranked);
    return [...ranked.filter((f) => f.score != null).sort((a, b) => a.score - b.score), ...ranked.filter((f) => f.score == null), ...fs.filter((f) => !f.ranked)];
  },
};

async function openBenchReport(run) {
  let t;
  try { t = await benchmarkTemplate(); } catch (e) { benchTemplate = null; return status(`Couldn't open the report: ${e.message}`, true); }
  const sec = (title, body) => `<div class="sec"><h3>${esc(title)}</h3>${body}</div>`;
  const small = (text) => `<div class="small">${text}</div>`;
  const bar = (pct, color) => `<td class="bench-bar"><i style="width:${Math.max(0, Math.min(100, pct))}%${color ? `;background:${color}` : ""}"></i></td>`;
  const sc = run.scores || {}, out = [];
  out.push(`<div class="score">${run.total_score} / ${run.max_score}</div>`,
    small(`${esc(longDate(run.run_date))} · ${run.table_size_ft} ft table · ${esc(t.name)}`));
  if (run.template_version != null && run.template_version !== t.version)
    out.push(`<div class="small" style="color:var(--accent)">Shot on benchmark version ${run.template_version}; the shots are named as in version ${t.version}.</div>`);

  // What to work on and why, then the fundamentals (the sensor's part).
  const e = sc.explain;
  if (e) {
    const key = LADDER.forWorkOn(sc), f = key && LADDER.fundamentals[key], pct = key ? sc.starts?.[key] : null;
    let body = `<div class="lbl">What we saw</div><div>${esc(e.saw)}</div>`;
    if (e.good) body += `<div class="lbl">What good looks like</div><div>${esc(e.good)}</div>`;
    if (e.why) body += `<div class="lbl">Why it matters</div><div>${esc(e.why)}</div>`;
    if (f && pct != null) {
      const target = LADDER.target(pct);
      body += `<div class="lbl">Your practice target</div><div>${target}% ${f.good}: ${LADDER.needed(target, 15)} of 15 strokes. You were at ${pct}% in this benchmark; the target is halfway from there to 100.</div>`;
    }
    out.push(sec(e.title, body));
  } else out.push(sec("Your fundamentals", small("No stroke numbers yet: the scores need the sensor's strokes.")));
  if (sc.work_on && sc.fundamentals?.length) {
    const rows = BENCH.ranking(sc.fundamentals).map((f) => {
      const cls = f.name === sc.work_on ? "work" : !f.ranked ? "off" : "";
      return `<tr class="${cls}"><td>${esc(f.name)}${f.ranked ? "" : " (not ranked)"}</td>${bar(f.score ?? 0, cls === "off" ? "var(--muted)" : cls ? "" : "var(--fg)")}<td>${f.score ?? "–"}</td></tr>
        <tr class="parts"><td colspan="3">${(f.parts || []).map((p) => `${esc(p.name)} ${p.score ?? "–"} (${esc(p.detail)})`).join(" · ")}</td></tr>`;
    }).join("");
    out.push(sec("Your fundamentals, lowest first", `<table>${rows}</table>` +
      small(`Each fundamental counts as its lowest score. Aim is shown but not ranked: it improves with the other practice. Scores from ${sc.strokes} strokes.`)));
  }

  // The player's marks: by segment, aim by distance, aim by angle.
  const shots = Array.isArray(run.shots) ? run.shots : [];
  if (!shots.length) out.push(sec("By segment", small("This benchmark's shot marks aren't in the account.")));
  else {
    const r = BENCH.report(t, shots);
    out.push(sec("By segment", `<table>${r.segments.map((s) => `<tr><td>${esc(s.seg.name)}</td><td>${s.points} / ${s.seg.per * s.seg.rungs.length}</td></tr>` +
      (s.misses.length ? `<tr class="parts"><td colspan="2">${esc(s.misses.join(" · "))}</td></tr>` : "")).join("")}</table>`));
    if (r.distance.length) {
      const cols = Math.max(...r.distance.map((d) => d.made.length)), n = [...Array(cols).keys()];
      const where = r.workStartsAt && r.distance.filter((d) => d.firstMiss === r.workStartsAt).map((d) => d.seg.name.replace(/ ladder$/, "")).join(" and ");
      out.push(sec("Aim by distance", small("Each position is farther from the object ball than the one before. ✓ ball made, ✗ missed.") +
        `<table class="bench-dist"><tr><th></th>${n.map((k) => `<th class="small">${k + 1}</th>`).join("")}</tr>` +
        r.distance.map((d) => `<tr><td>${esc(d.seg.name.replace(/ ladder$/, ""))}</td>${n.map((k) => {
          const m = d.made[k];
          return m === true ? `<td class="made">✓</td>` : m === false ? `<td class="miss">✗</td>` : `<td class="small">–</td>`;
        }).join("")}</tr>`).join("") + `</table>` +
        `<div class="lbl">${r.workStartsAt ? `Work starts here: position ${r.workStartsAt} (${esc(where)}).` : "Every ball made at every distance."}</div>`));
    }
    if (r.angles.length) out.push(sec("Aim by angle", `<table>${r.angles.map((a) => {
      const pct = a.shots ? Math.round((100 * a.made) / a.shots) : 0;
      return `<tr><td>${a.degrees === 0 ? "Straight in" : `${a.degrees}° cut`}</td>${bar(pct)}<td>${a.made} of ${a.shots}${a.shots ? ` · ${pct}%` : ""}</td></tr>`;
    }).join("")}</table>` + small("Straight in: the stop, follow and draw ladders' balls.")));
  }
  $("bench-report-title").textContent = `Benchmark report · ${shortDate(run.run_date)}`;
  $("bench-report-body").innerHTML = out.join("");
  show("who", "bench-report");
  window.scrollTo(0, 0);
}
$("bench-report-back").onclick = () => show("who", "home");

// A set's balls (practice_sets.pots, 2026-12-17): "12 of 15 made", with the misses' sides on hover; "–" on older sets.
// A stage whose drill has a cue ball result adds it (cue_balls, 2026-12-20): "9 of 10 · followed in 5 of 9 (1 not marked)",
// out of the balls made, as on the phones (Focus.kt, Practice.swift). Not marked is never counted as a no.
// The words are the drill list's "Result 2 label" for the stage's drill; stage 3 is D07 Mighty X Follow.
const CUE_BALL_WORDS = { 3: "followed in" };
function ballsWords({ pots, cue_balls, stage }) {
  const marked = (pots || []).filter((p) => p);
  if (!marked.length) return "–";
  const made = marked.filter((p) => p === "made").length, left = marked.filter((p) => p === "miss_left").length;
  const balls = `<span title="missed left ${left}, missed right ${marked.length - made - left}">${made} of ${marked.length}</span>`;
  const answers = pots.map((p, i) => (p === "made" ? cue_balls?.[i] : null)).filter((c) => c);
  if (!answers.length) return balls;
  const open = made - answers.length;
  return `${balls} · ${CUE_BALL_WORDS[stage] || "cue ball"} ${answers.filter((c) => c === "yes").length} of ${made}${open ? ` (${open} not marked)` : ""}`;
}
