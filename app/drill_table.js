// A drill's table, drawn from its spec (the drills table's spec column, as drills.json).
// Copied from Drill Manager (Cue Coach Android tools/drill_manager.html, tableSvg), which draws
// like the phones' DrillTable.kt / DrillListView.swift; change them together (2026-11-27).
// Drill Manager has its own copy, the same but for the close-ups, which only the web has (2026-12-22).
// Colors come from CSS: --rail, --felt, --pocket, --orange.
(() => {
const DT_BALL_DIAMONDS = 0.18;  // one ball in diamonds (9 ft table)
const num = (v) => typeof v === "number" && isFinite(v);
const ok = (p) => Array.isArray(p) && num(p[0]) && num(p[1]);
const RAIL = 0.35, BALL = 0.11, POCKET = 0.2, LEN = 8, WID = 4;
const POCKETS = {
  "top-left corner": [0, 0], "top-right corner": [0, 4], "bottom-left corner": [8, 0],
  "bottom-right corner": [8, 4], "left side": [4, 0], "right side": [4, 4],
};
function tableSvg(d, opts = {}) {
  const across = WID + 2 * RAIL, along = LEN + 2 * RAIL;
  const at = p => [RAIL + p[1], RAIL + LEN - p[0]];  // head rail (x 0) at the bottom, where the shooter stands (Billy, 2026-12-05)
  const pocket = POCKETS[(d.pocket || "").trim().toLowerCase()];
  const s = [];
  s.push(`<svg viewBox="0 0 ${across} ${along}" xmlns="http://www.w3.org/2000/svg" ${opts.id ? `id="${opts.id}"` : ""}>`);
  s.push(`<rect width="${across}" height="${along}" rx="${RAIL * 0.6}" fill="var(--rail)"/>`);
  s.push(`<rect x="${RAIL}" y="${RAIL}" width="${WID}" height="${LEN}" fill="var(--felt)"/>`);
  const mid = RAIL / 2;
  for (let x = 1; x < LEN; x++) if (x !== LEN / 2) {
    s.push(`<circle cx="${mid}" cy="${RAIL + x}" r=".045" fill="#f0f0f0"/><circle cx="${across - mid}" cy="${RAIL + x}" r=".045" fill="#f0f0f0"/>`);
  }
  for (let y = 1; y < WID; y++) {
    s.push(`<circle cx="${RAIL + y}" cy="${mid}" r=".045" fill="#f0f0f0"/><circle cx="${RAIL + y}" cy="${along - mid}" r=".045" fill="#f0f0f0"/>`);
  }
  if (opts.grid) {  // faint diamond grid, to help place balls
    for (let x = 0.5; x < LEN; x += 0.5) s.push(`<line x1="${RAIL}" x2="${RAIL + WID}" y1="${RAIL + x}" y2="${RAIL + x}" stroke="#fff" stroke-opacity="${x % 1 ? .04 : .09}" stroke-width=".015"/>`);
    for (let y = 0.5; y < WID; y += 0.5) s.push(`<line y1="${RAIL}" y2="${RAIL + LEN}" x1="${RAIL + y}" x2="${RAIL + y}" stroke="#fff" stroke-opacity="${y % 1 ? .04 : .09}" stroke-width=".015"/>`);
  }
  Object.values(POCKETS).forEach(p => { const [cx, cy] = at(p); s.push(`<circle cx="${cx}" cy="${cy}" r="${POCKET}" fill="var(--pocket)"/>`); });
  if (pocket) { const [cx, cy] = at(pocket); s.push(`<circle cx="${cx}" cy="${cy}" r="${POCKET * 1.35}" fill="none" stroke="var(--orange)" stroke-width=".06"/>`); }
  s.push(positionLines(d));
  if (boxZone(d)) {  // its circle is only for older apps
    const [a, b, c, e] = d.zone_box, [x1, y1] = at([b, c]), [x2, y2] = at([a, e]);
    s.push(`<rect x="${x1}" y="${y1}" width="${x2 - x1}" height="${y2 - y1}" fill="var(--orange)" fill-opacity=".3" stroke="var(--orange)" stroke-width=".03"/>`);
  } else if (ok(d.zone)) {
    const [cx, cy] = at(d.zone);
    if (num(d.near_radius)) {
      s.push(`<circle cx="${cx}" cy="${cy}" r="${d.near_radius}" fill="#f0f0f0" fill-opacity=".08"/>`);
      s.push(`<circle cx="${cx}" cy="${cy}" r="${d.near_radius}" fill="none" stroke="#f0f0f0" stroke-opacity=".6" stroke-width=".03" stroke-dasharray=".12 .08"/>`);
    }
    s.push(`<circle cx="${cx}" cy="${cy}" r="${num(d.zone_radius) ? d.zone_radius : BALL * 2}" fill="var(--orange)" fill-opacity=".3"/>`);
  }
  const legs = [d.cue_ball, d.object_ball, ok(d.object_ball) ? pocket : null].filter(ok);
  for (let i = 0; i + 1 < legs.length; i++) {
    const [x1, y1] = at(legs[i]), [x2, y2] = at(legs[i + 1]);
    s.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#9a9da2" stroke-width=".03" stroke-dasharray=".1 .08"/>`);
  }
  // Preview only (the app doesn't draw these): the contact spot ("ghost ball") for Stop and Stun
  // drills, and for a Stun the cue ball's path after impact, at right angles to the object
  // ball's path (Billy, 2026-11-15), drawn to the rail.
  const g = ghost(d);
  if (g && (d.shot_type === "Stop" || d.shot_type === "Stun")) {
    const [gx, gy] = at(g.spot), bd = DT_BALL_DIAMONDS;
    s.push(`<circle cx="${gx}" cy="${gy}" r="${bd / 2}" fill="none" stroke="#f0f0f0" stroke-opacity=".7" stroke-width=".02" stroke-dasharray=".04 .03"/>`);
    if (d.shot_type === "Stun" && ok(d.cue_ball)) {
      let p = [-g.u[1], g.u[0]];
      const v = [g.spot[0] - d.cue_ball[0], g.spot[1] - d.cue_ball[1]];
      const side = p[0] * v[0] + p[1] * v[1];
      if (side < 0) p = [-p[0], -p[1]];
      // Straight in (under about 1°): the cue ball stops, so there is no path to draw.
      if (Math.abs(side) < 0.0175 * Math.hypot(v[0], v[1])) p = [0, 0];
      const ts = [p[0] > 0 ? (LEN - g.spot[0]) / p[0] : p[0] < 0 ? -g.spot[0] / p[0] : Infinity,
                  p[1] > 0 ? (WID - g.spot[1]) / p[1] : p[1] < 0 ? -g.spot[1] / p[1] : Infinity];
      const t = Math.min(...ts);
      if (isFinite(t) && t > 0) {
        const [ex, ey] = at([g.spot[0] + p[0] * t, g.spot[1] + p[1] * t]);
        s.push(`<line x1="${gx}" y1="${gy}" x2="${ex}" y2="${ey}" stroke="#f0f0f0" stroke-opacity=".75" stroke-width=".03" stroke-dasharray=".06 .06"/>`);
      }
    }
  }
  // The cue ball's path of travel (export_drills.cue_path): a dotted line through its points.
  const path = (d.path || []).filter(ok).map(at);
  if (path.length > 1) s.push(`<polyline points="${path.map(p => p.join(",")).join(" ")}" fill="none" stroke="#f0f0f0" stroke-opacity=".75" stroke-width=".035" stroke-linecap="round" stroke-dasharray=".001 .09"/>`);
  // A many-ball layout (export_drills.layout): each ball's line to its pocket, the pockets used
  // ringed, the cue ball line (in hand anywhere on it) with a cue ball in its middle.
  const balls = (d.balls || []).filter(b => ok(b.at));
  const used = [...new Set(balls.map(b => (b.pocket || "").toLowerCase()))].map(n => POCKETS[n]).filter(Boolean);
  used.forEach(p => { if (p !== pocket) { const [cx, cy] = at(p); s.push(`<circle cx="${cx}" cy="${cy}" r="${POCKET * 1.35}" fill="none" stroke="var(--orange)" stroke-width=".06"/>`); } });
  balls.forEach(b => {
    const p = POCKETS[(b.pocket || "").toLowerCase()];
    if (!p) return;
    const [x1, y1] = at(b.at), [x2, y2] = at(p);
    s.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#9a9da2" stroke-opacity=".45" stroke-width=".02" stroke-dasharray=".1 .08"/>`);
  });
  if (Array.isArray(d.cue_line) && ok(d.cue_line[0]) && ok(d.cue_line[1])) {
    const [x1, y1] = at(d.cue_line[0]), [x2, y2] = at(d.cue_line[1]);
    s.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#f0f0f0" stroke-opacity=".7" stroke-width=".03" stroke-dasharray=".12 .08"/>`);
    const [cx, cy] = at([(d.cue_line[0][0] + d.cue_line[1][0]) / 2, (d.cue_line[0][1] + d.cue_line[1][1]) / 2]);
    s.push(`<circle cx="${cx}" cy="${cy}" r="${BALL}" fill="#f0f0f0"/>`);
  }
  // Each ball's cue ball zone (export_drills.ball_zones): a band across the table, numbered on the
  // left, or on the right with "R" when it is reached off the foot rail.
  // A box zone ([x from, x to, y from, y to], Eckert Part 5, 2026-12-09) is numbered inside: before a
  // rail high in the box, after it ("R") low. One ball shot again and again gets no number.
  const zoned = balls.filter(b => Array.isArray(b.zone));
  const spots = new Set(balls.map(b => b.at.join(" "))).size;
  zoned.forEach(b => {
    const k = balls.indexOf(b) + 1, left = !b.rail, box = b.zone.length === 4;
    const [ya, yb] = box ? [Math.min(b.zone[2], b.zone[3]), Math.max(b.zone[2], b.zone[3])] : [0, WID];
    const [x1, y1] = at([Math.max(b.zone[0], b.zone[1]), ya]), [x2, y2] = at([Math.min(b.zone[0], b.zone[1]), yb]);
    s.push(`<rect x="${x1}" y="${y1}" width="${x2 - x1}" height="${y2 - y1}" fill="var(--orange)" fill-opacity="${k % 2 ? .2 : .1}" stroke="var(--orange)" stroke-opacity=".7" stroke-width=".015"${b.rail ? ' stroke-dasharray=".06 .04"' : ""}/>`);
    // A band centered on a diamond line has its number moved up, off the diamond mark or the side pocket (2026-12-20).
    const mid = (b.zone[0] + b.zone[1]) / 2, off = !box && Math.abs(mid - Math.round(mid)) < .15 ? .4 : 0;
    const ty = (box ? y1 + (y2 - y1) * (b.rail ? .7 : .3) : (y1 + y2) / 2 - off) + 0.05;
    const tx = box ? (x1 + x2) / 2 : left ? RAIL / 2 : across - RAIL / 2;
    s.push(`<text x="${tx}" y="${ty}" font-size=".16" text-anchor="middle" fill="#f0f0f0">${k}${b.rail ? "R" : ""}</text>`);
  });
  // Next to shadow balls a ball is drawn at true size, so they touch as they will on the table.
  const gap = (d.gap_balls || []).filter(ok), real = DT_BALL_DIAMONDS / 2;
  gap.forEach((p) => s.push(shadowBall(p, "#f0f0f0")));
  balls.forEach((b, i) => {
    const [cx, cy] = at(b.at);
    s.push(`<circle cx="${cx}" cy="${cy}" r="${gap.length ? real : BALL}" fill="var(--orange)"/>`);
    // The number goes above the ball, or beside it when the ball is against the foot rail, clear of the rail's marks (D26, 2026-12-26).
    const beside = b.at[0] > LEN - .25;
    if (spots > 1 && (zoned.length || d.numbered)) s.push(`<text x="${cx + (beside ? BALL + .1 : 0)}" y="${beside ? cy + .05 : cy - BALL - .05}" font-size=".14" text-anchor="middle" fill="#f0f0f0">${i + 1}</text>`);
  });
  for (const [p, spot, color] of [[d.object_ball, d.object_ball_spot, "var(--orange)"], [d.cue_ball, d.cue_ball_spot, "#f0f0f0"]]) {
    if (!ok(p)) continue;
    const [cx, cy] = at(p);
    s.push(spacing(p, spot, color), `<circle cx="${cx}" cy="${cy}" r="${ok(spot) || gap.length ? real : BALL}" fill="${color}"/>`);
  }
  s.push(zoneBalls(d), `</svg>`);
  return s.join("");
}
// ---- Placing balls (docs/drill_standard.md; copied from Drill Manager, 2026-12-22).
function onTable(p) { return [RAIL + p[1], RAIL + LEN - p[0]]; }
/** Dotted lines along each full or half diamond line a ball sits on; for a ball set off a spot, through the spot. */
function positionLines(d) {
  const on = v => Math.abs(v * 2 - Math.round(v * 2)) < 1e-6, xs = new Set(), ys = new Set();
  for (const [p, spot] of [[d.cue_ball, d.cue_ball_spot], [d.object_ball, d.object_ball_spot]]) {
    if (!ok(p)) continue;
    const [x, y] = ok(spot) ? [on(p[0]) ? p[0] : spot[0], on(p[1]) ? p[1] : spot[1]] : p;
    if (on(x) && x > 0 && x < LEN) xs.add(x);
    if (on(y) && y > 0 && y < WID) ys.add(y);
  }
  const line = (a, b) => {
    const [x1, y1] = onTable(a), [x2, y2] = onTable(b);
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#f0f0f0" stroke-opacity=".45" stroke-width=".02" stroke-dasharray=".04 .06"/>`;
  };
  return [...xs].map(x => line([x, 0], [x, WID])).join("") + [...ys].map(y => line([0, y], [LEN, y])).join("");
}
function shadowBall(p, color) {
  const [cx, cy] = onTable(p);
  return `<circle cx="${cx}" cy="${cy}" r="${DT_BALL_DIAMONDS / 2 - .006}" fill="${color}" fill-opacity=".25" stroke="${color}" stroke-opacity=".9" stroke-width=".014"/>`;
}
/** A ball set off a spot by whole balls: a dot on the spot and the shadow balls between, the last touching the ball. */
function spacing(p, spot, color) {
  if (!ok(spot)) return "";
  const w = DT_BALL_DIAMONDS, dx = p[0] - spot[0], dy = p[1] - spot[1], far = Math.hypot(dx, dy), n = Math.round(far / w - .5);
  const balls = n >= 1 && n <= 3 ? Array.from({length: n}, (_, k) => shadowBall([spot[0] + dx / far * (k + .5) * w, spot[1] + dy / far * (k + .5) * w], color)) : [];
  const [cx, cy] = onTable(spot);
  return balls.join("") + `<circle cx="${cx}" cy="${cy}" r=".045" fill="#111"/><circle cx="${cx}" cy="${cy}" r=".03" fill="#fff"/>`;
}
/** The table zoomed in on each ball set off a spot or rail, 1.7 diamonds across: [["Object ball", svg], ...]. */
function spacingSvgs(d) {
  const w = 1.7, inside = (v, size) => Math.min(Math.max(v - w / 2, 0), size - w);
  return [["Object ball", d.object_ball, d.object_ball_spot], ["Cue ball", d.cue_ball, d.cue_ball_spot]].filter(([, p, spot]) => ok(p) && ok(spot)).map(([name, p, spot]) => {
    const [cx, cy] = onTable([(p[0] + spot[0]) / 2, (p[1] + spot[1]) / 2]);
    return [name, tableSvg(d).replace(/viewBox="[^"]*"/, `viewBox="${inside(cx, WID + 2 * RAIL)} ${inside(cy, LEN + 2 * RAIL)} ${w} ${w}"`)];
  });
}
// The contact spot (export_drills.contact): one ball width behind the object ball on its line to the pocket.
function ghost(d) {
  const pocket = POCKETS[(d.pocket || "").trim().toLowerCase()];
  if (!ok(d.object_ball) || !pocket) return null;
  const dx = pocket[0] - d.object_ball[0], dy = pocket[1] - d.object_ball[1], n = Math.hypot(dx, dy);
  if (!n) return null;
  const u = [dx / n, dy / n], bd = DT_BALL_DIAMONDS;
  return {spot: [d.object_ball[0] - bd * u[0], d.object_ball[1] - bd * u[1]], u};
}
/** A drill's own box zone (export_drills.zone_box, D05 levels 3 and 4): [x from, x to, y from, y to]. The ball's center decides. */
function boxZone(d) { return Array.isArray(d.zone_box) && d.zone_box.length === 4; }
// ---- Round zones (docs/drill_zones.md, "How a round zone is drawn"; approved by Billy 2026-12-20).
/** N of a "within N balls" zone (1/2, 1, 2 or 3), or null: no round zone, or an older one of another size. */
function roundZone(d) {
  if (boxZone(d) || !ok(d.zone) || num(d.near_radius) || !num(d.zone_radius)) return null;
  return [0.5, 1, 2, 3].find((n) => Math.abs(d.zone_radius / DT_BALL_DIAMONDS - 0.5 - n) < 0.06) ?? null;
}
/** The thin edge, the ghost balls at true size (the last one brighter: it touches the edge) and the dot on the spot. */
function zoneBalls(d) {
  const n = roundZone(d);
  if (n === null) return "";
  const cx = RAIL + d.zone[1], cy = RAIL + LEN - d.zone[0], bd = DT_BALL_DIAMONDS;
  const away = ok(d.object_ball) && d.object_ball[1] < d.zone[1] ? 1 : -1;  // within 1/2 ball: the side away from the object ball
  const xs = n === 0.5 ? [0, away * bd / 2] : Array.from({ length: n + 1 }, (_, i) => i * bd);
  return `<circle cx="${cx}" cy="${cy}" r="${d.zone_radius}" fill="none" stroke="var(--orange)" stroke-width=".025"/>` +
    xs.map((x, i) => `<circle cx="${cx + x}" cy="${cy}" r="${bd / 2 - .006}" fill="#fff" fill-opacity="${i === xs.length - 1 ? .75 : .15}" stroke="#fff" stroke-width=".014"/>`).join("") +
    `<circle cx="${cx}" cy="${cy}" r=".022" fill="#111"/>`;
}
/** The same table zoomed in on its round zone, 1.7 diamonds across. */
function zoneSvg(d) {
  const w = 1.7;
  return tableSvg(d).replace(/viewBox="[^"]*"/, `viewBox="${RAIL + d.zone[1] - w / 2} ${RAIL + LEN - d.zone[0] - w / 2} ${w} ${w}"`);
}
Object.assign(window, { drillTableSvg: tableSvg, drillZoneSvg: zoneSvg, drillSpacingSvgs: spacingSvgs, drillZoneBalls: zoneBalls, drillRoundZone: roundZone });
})();
