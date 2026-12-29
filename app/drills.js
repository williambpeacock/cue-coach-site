// drills.js: the Drills page, for everyone with a login (Billy, 2026-12-20: "move the drills and definitions out of
// coachs and into an area that everyone with a login can see. should be organized by skill type"). Two tabs:
// the drill list by skill (#drills; it was on Coaches Corner from 2026-11-27) and the definitions (#drills/definitions).
// The zone rules are docs/drill_zones.md: change them there first, then the words here.
// Uses index.html's $, esc, me, show, setAddr, status; coaching.js's ctable, DRILL_GROUPS, drillGroup, ASSIGNABLE;
// drill_table.js's drillTableSvg, drillZoneSvg, drillSpacingSvgs, drillZoneBalls, drillRoundZone.
let libDrills = [];      // the newest active version of each drill and level
let libGroup = "All";
const libLevel = {};     // drill_id -> level shown
const libOpen = new Set();  // drills whose whole description is showing

async function loadDrills(tab = "list") {
  setAddr(tab === "defs" ? "#drills/definitions" : "#drills");
  show("who", "drills");
  $("title").textContent = "Drills";
  $("drills-list").hidden = tab === "defs"; $("drills-defs").hidden = tab !== "defs";
  $("drills-tab-list").setAttribute("aria-selected", String(tab !== "defs"));
  $("drills-tab-defs").setAttribute("aria-selected", String(tab === "defs"));
  status(libDrills.length ? "" : "Loading…");
  try {
    // The database gives admins-only drills to admins only (policy drills_read); the check here is for the mock page.
    const all = (await ctable("drills", (q) => q.eq("active", true), (d) => d.active)).filter((d) => me.role === "admin" || !d.spec?.admin_only);
    const latest = new Map();
    for (const d of all) {
      const k = `${d.drill_id}|${d.level}`;
      if (!latest.has(k) || latest.get(k).version < d.version) latest.set(k, d);
    }
    libDrills = [...latest.values()].sort((a, b) => a.drill_id.localeCompare(b.drill_id) || a.level - b.level);
    if (!$("drills").hidden) status("");
  } catch (e) { if (!$("drills").hidden) status(`Drills: ${e.message}`, true); }
  drawDrillList(); drawDefinitions();
}

const zoneWords = (n) => (n === 0.5 ? "½ ball" : n === 1 ? "1 ball" : `${n} balls`);

// The phones' names for the metrics: the "name" of each one in the Android repo's app/src/main/assets/metrics.json.
// Change them there first, then here. A metric not listed shows its ID with spaces.
const METRIC_NAMES = {
  address: "Cue angle at address", impact: "Cue angle at impact", twist: "Cue twist", pause: "Pause",
  straightness: "Forward stroke straightness", straightness_overall: "Straightness", side_to_side: "Side to side",
  decel: "Decel at impact", level: "Speed levelled off", quiet: "Follow-through quiet time", speed: "Impact speed",
  backstroke: "Backstroke length", follow_through: "Follow-through length", tempo: "Tempo",
  straight_score: "Straightness score", elbow: "Elbow drop", ball_speed: "Ball speed",
  twist_after: "Cue twist after impact", ramp: "Speed ramp", speed_lost_peak: "Speed lost from peak",
  ft_stop: "Follow-through stop time", timing_overall: "Timing", settled_address: "Settled at address",
  still_finish: "Still at the finish", forward_stroke: "Forward stroke length", ft_time: "Follow-through time",
  backswing: "Backswing time",
};
const metricName = (id) => METRIC_NAMES[id] || String(id).replace(/_/g, " ");

function drawDrillList() {
  const byDrill = new Map();
  for (const d of libDrills) byDrill.set(d.drill_id, [...(byDrill.get(d.drill_id) || []), d]);
  const q = $("dl-search").value.trim().toLowerCase();
  const found = [...byDrill.values()].filter((levels) => !q || levels.some((d) =>
    [d.drill_id, d.name, drillGroup(d), d.shot_type, d.scoring, d.description, d.credit, (d.key_metrics || []).map(metricName).join(" ")].join(" ").toLowerCase().includes(q)));
  const groups = [...DRILL_GROUPS.map(([g]) => g), "Other"].map((g) => [g, found.filter((levels) => drillGroup(levels[0]) === g)]).filter(([, l]) => l.length);
  const shown = groups.some(([g]) => g === libGroup) ? libGroup : "All";  // a search can empty the group that was picked
  $("dl-groups").innerHTML = [["All", found], ...groups].map(([g, l]) => `<button data-group="${esc(g)}" aria-pressed="${g === shown}">${esc(g)} <i>${l.length}</i></button>`).join("");
  $("drill-lib").innerHTML = groups.filter(([g]) => shown === "All" || g === shown).map(([g, l]) =>
    `<div class="skill"><h2>${esc(g)}</h2><span class="small">${l.length} drill${l.length === 1 ? "" : "s"}</span></div><div class="dcards">${l.map(drillCard).join("")}</div>`).join("")
    || (libDrills.length ? `<p class="small">No drills match.</p>` : "");
  $("dl-groups").querySelectorAll("button").forEach((b) => (b.onclick = () => { libGroup = b.dataset.group; drawDrillList(); }));
  const id = (b) => b.closest(".dcard").dataset.drill;
  $("drill-lib").querySelectorAll(".dlevels button").forEach((b) => (b.onclick = () => { libLevel[id(b)] = Number(b.dataset.level); drawDrillList(); }));
  $("drill-lib").querySelectorAll(".dmore").forEach((b) => (b.onclick = () => { if (!libOpen.delete(id(b))) libOpen.add(id(b)); drawDrillList(); }));
  $("drill-lib").querySelectorAll(".dzone").forEach((b) => (b.onclick = () => { loadDrills("defs"); window.scrollTo(0, 0); }));
}

function drillCard(levels) {
  const id = levels[0].drill_id, d = levels.find((x) => x.level === libLevel[id]) || levels[0];
  const spec = { ...(d.spec || {}), pocket: d.spec?.pocket ?? d.pocket, shot_type: d.shot_type };
  const zone = drillRoundZone(spec), long = (d.description || "").length > 170, open = libOpen.has(id);
  const metrics = (d.key_metrics || []).map((m) => esc(metricName(m))).join(", ");
  return `<div class="dcard" data-drill="${esc(id)}">
    <div class="dtable">${drillTableSvg(spec)}${zone ? `<div class="dclose">${drillZoneSvg(spec)}<div class="small">The zone, close up</div></div>` : ""}${drillSpacingSvgs(spec).map(([name, svg]) => `<div class="dclose">${svg}<div class="small">${name}, close up</div></div>`).join("")}</div>
    <div class="dinfo">
      <div><span class="small">${esc(id)}</span> <span class="sname">${esc(d.name)}</span>${d.spec?.admin_only ? ` <span class="tag">admins only</span>` : ""}</div>
      ${levels.length > 1 ? `<div class="dlevels">${levels.map((x) => `<button data-level="${x.level}" aria-pressed="${x === d}">Level ${x.level}</button>`).join("")}</div>` : `<div class="small">Level ${d.level}</div>`}
      <div class="small">${[d.scoring, d.scoring === "High run" ? `${d.shots} balls, no top score` : `${d.shots} shots`, d.max_score ? `best ${d.max_score} a set` : ""].filter(Boolean).map(esc).join(" · ")}</div>
      ${zone ? `<div class="small">Zone: within ${zoneWords(zone)} · <button class="link dzone">what's this?</button></div>` : ""}
      ${d.description ? `<div class="${long && !open ? "dcut" : ""}">${esc(d.description)}</div>` : ""}
      ${long ? `<button class="link dmore">${open ? "Show less" : "Show more"}</button>` : ""}
      <div class="small">${[metrics && `Key metrics: ${metrics}`, d.credit && `From ${esc(d.credit)}`].filter(Boolean).join(" · ")}</div>
      ${ASSIGNABLE.includes(d.scoring) || !["admin", "coach"].includes(me.role) ? "" : `<div class="small">Can't be assigned yet (${esc(d.scoring)} scoring); players can still practice it.</div>`}
    </div></div>`;
}

// ---- Definitions (the pictures approved by Billy on the mock-up, 2026-12-20). Drawn in the table drawing's own
// units: one diamond = 1, the cloth from (.35, .35) to (4.35, 8.35), the foot rail at the top.
function drawDefinitions() {
  const BALL = 0.18, at = ([x, y]) => [0.35 + y, 8.35 - x];
  const crop = (svg, box, extra = "") => svg.replace(/viewBox="[^"]*"/, `viewBox="${box}"`).replace("</svg>", extra + "</svg>");
  const text = (x, y, s, size, fill = "#f0f0f0") => `<text x="${x}" y="${y}" font-size="${size}" font-weight="600" text-anchor="middle" fill="${fill}">${s}</text>`;
  const ball = (x, y) => `<circle cx="${x}" cy="${y}" r=".09" fill="#f0f0f0"/><circle cx="${x}" cy="${y}" r=".014" fill="#111"/>`;
  const card = (svg, title, words) => `<div class="def">${svg}<b class="dname">${title}</b><div>${words}</div></div>`;

  // Round zones, on plain cloth.
  const round = (n) => {
    const zone = [4, 2], [cx, cy] = at(zone), r = (n + 0.5) * BALL;
    return `<svg viewBox="${cx - 0.85} ${cy - 0.7} 1.7 1.4"><circle cx="${cx}" cy="${cy}" r="${r}" fill="var(--orange)" fill-opacity=".3"/>${drillZoneBalls({ zone, zone_radius: r })}</svg>`;
  };

  // In or out of a band: the center of the ball decides.
  const marked = (x, y, good) => `<circle cx="${x}" cy="${y}" r=".09" fill="#fff" fill-opacity=".85" stroke="${good ? "#a6e3a1" : "#fca5a5"}" stroke-width=".014"/><circle cx="${x}" cy="${y}" r=".016" fill="#111"/>`;
  const inOut = `<svg viewBox="0 0 1.2 .98"><rect y=".32" width="1.2" height=".46" fill="var(--orange)" fill-opacity=".25"/>
    <path d="M0 .32H1.2M0 .78H1.2" stroke="var(--orange)" stroke-width=".012"/>${marked(0.22, 0.55, true)}${marked(0.6, 0.36, true)}${marked(0.98, 0.28, false)}
    ${text(0.22, 0.16, "In", 0.085, "#a6e3a1")}${text(0.6, 0.16, "In", 0.085, "#a6e3a1")}${text(0.98, 0.16, "Out", 0.085, "#fca5a5")}${text(0.6, 0.9, "the band, between two lines", 0.06)}</svg>`;

  // 5 and 6R: the same strip by the foot rail, reached without the rail and off it.
  const dots = 'fill="none" stroke="#f0f0f0" stroke-width=".035" stroke-linecap="round" stroke-dasharray=".001 .09"';
  const stopped = (x, y) => `<circle cx="${x}" cy="${y}" r=".11" fill="#f0f0f0"/>`;
  const offRail = crop(drillTableSvg({}), "0 0 4.7 2.75",
    `<rect x=".35" y=".35" width="4" height="1" fill="var(--orange)" fill-opacity=".25" stroke="var(--orange)" stroke-width=".02"/>
    <path d="M1.35 2.3V.95" ${dots}/>${stopped(1.35, 0.85)}<path d="M3.1 2.3L3.25 .46L3.4 .95" ${dots}/>
    <circle cx="3.25" cy=".35" r=".1" fill="none" stroke="var(--orange)" stroke-width=".05"/>${stopped(3.41, 0.95)}${text(1.35, 2.62, "5: no rail", 0.24)}${text(3.25, 2.62, "6R: off the rail", 0.24)}`);

  // Placing a ball. "N balls off" = N balls fit in the gap (Billy, 2026-12-05, benchmark_solo_path_plan.md),
  // so one ball off puts its center 1½ ball widths from the rail.
  const rails = '<path d="M4.65 0H9V8H4.65ZM-4 0H.05V8H-4Z" fill="var(--rail)"/>';
  const half = crop(drillTableSvg({}), "0 1.75 4.7 3.4",
    `${rails}<path d="M3.35 1.7V5.2M3.85 1.7V5.2" stroke="#f0f0f0" stroke-opacity=".55" stroke-width=".022" stroke-dasharray=".09 .07"/>
    <path d="M3.97 2.6H4.33M4.25 2.52L4.33 2.6L4.25 2.68" fill="none" stroke="var(--orange)" stroke-width=".035"/>
    <path d="M3.37 3.4H4.33M3.45 3.32L3.37 3.4L3.45 3.48M4.25 3.32L4.33 3.4L4.25 3.48" fill="none" stroke="#f0f0f0" stroke-width=".028"/>
    ${ball(3.85, 2.6)}${text(4.1, 2.44, "½", 0.28, "var(--orange)")}${text(3.85, 3.73, "1 diamond", 0.22)}`);
  const oneBall = crop(drillTableSvg({}), "1 2.2 3.7 2.68",
    `<path d="M4.65 0H9V8H4.65Z" fill="var(--rail)"/><path d="M-4 0H1V8H-4Z" fill="var(--felt)"/>${ball(4.35 - 1.5 * BALL, 3.1)}
    <circle cx="${4.35 - BALL / 2}" cy="3.1" r=".084" fill="#fff" fill-opacity=".15" stroke="#fff" stroke-width=".014" stroke-dasharray=".035 .02"/>
    <path d="M${4.35 - BALL} 3.25V3.32H4.35V3.25" fill="none" stroke="var(--orange)" stroke-width=".024"/>${text(4.06, 3.55, "1 ball", 0.19)}`);

  // Table words: [word, meaning, where its number goes].
  const words = [["Foot rail", "The short rail at the far end, where the balls are racked.", [7.75, 1]], ["Foot spot", "Two diamonds up from the foot rail, in the middle.", [6.28, 2.28]],
    ["Foot string", "The line across the table through the foot spot.", [6, 0.7]], ["Center spot", "The middle of the table.", [4.28, 2.28]],
    ["Center line", "The line from side pocket to side pocket.", [4, 0.7]], ["Head string", "The line across the table two diamonds from the head rail.", [2, 0.7]],
    ["Kitchen", "The area between the head string and the head rail, shaded here. You break from it.", [1, 3.2]], ["Head rail", "The short rail at the end you break from.", [0.25, 1]],
    ["Long rail", "Either of the two long sides.", [5, 3.75]], ["Long string", "The line down the middle of the table, from end to end.", [1, 2]]];
  const line = (a, b) => { const [x1, y1] = at(a), [x2, y2] = at(b); return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#f0f0f0" stroke-opacity=".75" stroke-width=".03" stroke-dasharray=".12 .08"/>`; };
  const spot = (p) => { const [x, y] = at(p); return `<circle cx="${x}" cy="${y}" r=".07" fill="#f0f0f0"/>`; };
  const number = (n, p) => { const [x, y] = at(p); return `<circle cx="${x}" cy="${y}" r=".2" fill="var(--orange)"/>${text(x, y + 0.085, n, 0.25, "#1c1e22")}`; };
  const named = drillTableSvg({}).replace("</svg>", `<rect x=".35" y="6.35" width="4" height="2" fill="var(--orange)" fill-opacity=".2"/>` +
    line([2, 0], [2, 4]) + line([4, 0], [4, 4]) + line([6, 0], [6, 4]) + line([0, 2], [8, 2]) + [[6, 2], [4, 2], [2, 2]].map(spot).join("") +
    words.map(([, , p], i) => number(i + 1, p)).join("") + "</svg>");

  const bands = libDrills.find((d) => d.drill_id === "D11" && (d.spec?.balls || []).some((b) => b.zone));
  $("drills-defs").innerHTML = `
    <h2>Target zones</h2>
    <p>Some drills ask you to stop the cue ball in a zone. You get <strong>1 point for making the ball, and 1 more if the cue ball stops in the zone</strong>. If you miss the ball, the shot scores 0.</p>
    <div class="defs">
      ${card(round(0.5), "Within ½ ball", "For stop shots. The cue ball still covers the spot where it hit the object ball.")}
      ${card(round(2), "Within 2 balls", "The cue ball stops no more than 2 ball widths from the spot. The whole ball must be inside the circle. No drill uses this one yet.")}
      ${card(round(3), "Within 3 balls", "For position shots. The cue ball stops no more than 3 ball widths from the spot. The whole ball must be inside the circle.")}
    </div>
    <div class="def"><b class="dname">Too close to call?</b><div>After the cue ball stops, put a ball on the spot. Then try to pass balls, side by side, through the gap between it and the cue ball: <strong>two balls</strong> for "within 3 balls", <strong>one ball</strong> for "within 2 balls". If they pass with room to spare, the cue ball is out.</div></div>
    <h2>Bands and boxes</h2>
    <p>Speed drills mark their zones in diamonds. A <strong>band</strong> runs the full width of the table. A <strong>box</strong> has sides too. Each zone has a number: stop the cue ball in zone 1 on the first shot, zone 2 on the second, and so on.</p>
    <div class="defs">
      ${bands ? card(crop(drillTableSvg({ ...bands.spec, shot_type: bands.shot_type }), "0 0 4.7 4.6"), "The numbers", `The bands of D11, ${esc(bands.name)}. Ball 1 goes with band 1, ball 2 with band 2.`) : ""}
      ${card(inOut, "In or out?", "The <strong>center</strong> of the cue ball decides, not its edge. A ball on the line is in if its center is inside the band.")}
      ${card(offRail, "What the R means", "<strong>R means off the rail.</strong> For 6R, the cue ball must touch the rail first, then come back and stop in the zone. For 5, it must stop before it touches the rail. Both use the same part of the table.")}
    </div>
    <h2>How drills are scored</h2>
    <div class="defs">
      ${card("", "Make/miss", "1 point for each ball made. With 10 shots, the best score is 10.")}
      ${card("", "Make + cue ball", "2 points a shot: 1 for making the ball, 1 more if the cue ball does what the drill asks. With 10 shots, the best score is 20.")}
      ${card("", "High run", "Shoot until you miss. Your score is the balls you made in a row. A scratch ends the run, and that ball doesn't count. If the drill says where the cue ball must stop, missing that spot ends the run the same way. Made them all? Set the balls up again and keep shooting from where the cue ball is. There is no top score.")}
    </div>
    <h2>Placing the balls</h2>
    <div class="defs">
      ${card(half, "Half a diamond off the rail", "The <strong>center</strong> of the ball is halfway between the rail and the first diamond line.")}
      ${card(oneBall, "One ball off the rail", "Exactly one ball fits in the gap between the ball and the rail. Put a ball against the rail, set yours touching it, then take the first one away.")}
    </div>
    <h2>Table words</h2>
    <div class="def dwords">${named}<dl>${words.map(([w, t], i) => `<dt><span class="dnum">${i + 1}</span>${w}</dt><dd>${t}</dd>`).join("")}
      <dt>Diamonds</dt><dd>The marks on the rails. The table is 8 diamonds long and 4 wide, and drills use them to say where the balls go.</dd></dl></div>`;
}

$("drills-link").onclick = () => loadDrills();
$("drills-tab-list").onclick = () => loadDrills();
$("drills-tab-defs").onclick = () => loadDrills("defs");
$("cc-drills").onclick = () => loadDrills();
$("dl-search").oninput = () => drawDrillList();
