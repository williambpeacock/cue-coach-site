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
    read("benchmark_runs", "started_at, finished_at, run_date, table_size_ft, total_score, max_score, scores"),
    read("practice_sets", "started_at, set_date, fundamental, stage, kind, strokes, good, target_pct, passed")]);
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
  drawPracticeChart(p, f);
  const newest = [...sets].sort((a, b) => LADDER.at(b.started_at) - LADDER.at(a.started_at));
  $("bench-sets-all").hidden = !newest.length;
  $("bench-sets-all").querySelector("summary").textContent = newest.length === 1 ? "Show the set" : `Show all ${newest.length} sets`;
  $("bench-sets").innerHTML = `<tr><th>Date</th><th>Practice</th><th>Stage</th><th>Good</th><th></th><th title="the target when the set was shot">Target</th><th></th></tr>` + newest.map((s) => {
    const what = LADDER.fundamentals[s.fundamental];
    const tag = s.kind === "test" ? `<span class="tag ${s.passed ? "passed" : ""}">Test ${s.passed ? "passed" : "not passed"}</span>` : "";
    return `<tr><td>${shortDate(s.set_date)}</td><td>${esc(what?.title || s.fundamental)}</td><td>${s.stage}</td><td>${s.good} of ${s.strokes}</td>
      <td>${LADDER.pct(s.good, s.strokes)}%</td><td>${s.target_pct == null ? "–" : `${s.target_pct}%`}</td><td>${tag}</td></tr>`;
  }).join("");
  $("bench-runs-wrap").hidden = !runs.length;
  $("bench-runs").innerHTML = runs.map((r) => {
    const fs = (r.scores?.fundamentals || []).filter((x) => x.ranked && x.score != null).sort((a, b) => a.score - b.score);
    return `<details class="bench-run"><summary><b>${longDate(r.run_date)}</b> · ${r.table_size_ft} ft table · <b>${r.total_score}</b> of ${r.max_score} points${r.scores?.work_on ? ` · work on ${esc(r.scores.work_on)}` : ""}</summary>
      ${fs.length ? `<table>${fs.map((x) => `<tr><td>${esc(x.name)}</td><td class="bench-bar"><i style="width:${Math.max(0, Math.min(100, Number(x.score)))}%"></i></td><td>${fmt(x.score, 0)}</td></tr>`).join("")}</table>
      <div class="small">Stroke scores out of 100, lowest first, from ${fmt(r.scores.strokes, 0)} measured strokes. The whole report is in the app, on the Training page.</div>` : `<div class="small">No strokes were measured.</div>`}</details>`;
  }).join("");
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
