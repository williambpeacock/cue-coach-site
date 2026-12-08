// Player updates (2026-12-07, docs/plans/player_updates_plan.md): admins email the players about app
// and website news from the Team page; everyone else gets an "Update emails: on/off" switch in the
// account menu. The `updates` edge function sends (cloud/production/supabase/functions/updates);
// this page shows who it would go to, sends the admin a test, then sends the tested words.
// Uses index.html's $, esc, mock, db, me, show, setAddr, callFunction, fromMock, loadTeam.

let upTested = null;     // { id, key }: the update the admin last tested, and the words it had
let upAudience = [];
const upKey = () => `${$("up-subject").value.trim()}\n\u0000\n${$("up-body").value.trim()}`;
const upWhen = (t) => (t ? new Date(t).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");

async function updatesCall(body) {
  if (mock) {
    if (body.action === "audience") return { ok: true, max: 90, people: await fromMock("player_update_audience") };
    if (body.action === "test") return { ok: true, update_id: "mock-update", to: "you@example.test" };
    if (body.action === "send") return { ok: true, sent: upAudience.length, failed: 0 };
    return { ok: true, retried: 0, note: "mock: nothing sent" };
  }
  const res = await callFunction("updates", { method: "POST", body: JSON.stringify(body) });
  const answer = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  if (!answer.ok) throw new Error(answer.error || `HTTP ${res.status}`);
  return answer;
}

function upMsg(text, bad) { $("up-msg").textContent = text || ""; $("up-msg").className = bad ? "err" : "msg"; }

/** The email as a player sees it (the same layout as the function's email, _shared/updates.ts). */
function upPreview() {
  const first = (upAudience.find((p) => p.why === "player") || upAudience[0] || {}).name?.split(/\s+/)[0] || "Alex";
  const linkify = (t) => esc(t).replace(/\bhttps?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]]/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
  const body = $("up-body").value.trim();
  const paras = body ? body.split(/\n\s*\n/).map((p) => `<p>${linkify(p).replace(/\n/g, "<br>")}</p>`).join("") : `<p><i>Your message goes here.</i></p>`;
  $("up-preview").innerHTML = `<p><b>${esc($("up-subject").value.trim() || "(no subject)")}</b></p>
    <p>Hi ${esc(first)},</p>${paras}<p>The Cue Coach team<br><a>cue-coach.com/app</a></p>
    <p class="foot">You're getting this because you use Cue Coach. Coaching and account emails still come either way.<br><a>Turn off update emails</a></p>`;
}

function upSendState() {
  const n = upAudience.length, ready = upTested && upTested.key === upKey();
  $("up-send").textContent = `Send to ${n} ${n === 1 ? "person" : "people"}`;
  $("up-send").disabled = !ready || !n;
  if (upTested && !ready) upMsg("Changed since your test: send yourself a new test first.");
}

async function loadUpdates() {
  setAddr("#team/updates");
  show("who", "updates");
  $("title").textContent = "Player updates";
  upPreview(); upSendState();
  try {
    const a = await updatesCall({ action: "audience" });
    upAudience = a.people;
    const by = (w) => upAudience.filter((p) => p.why === w).length;
    $("up-audience").innerHTML = `This goes to <b>${upAudience.length}</b> ${upAudience.length === 1 ? "person" : "people"} today:
      ${by("player")} player${by("player") === 1 ? "" : "s"}, ${by("coach")} coach${by("coach") === 1 ? "" : "es"}, ${by("staff")} staff.
      <details><summary>Who</summary>${upAudience.map((p) => `${esc(p.name)}${p.player_code ? ` (${esc(p.player_code)})` : ""} <span class="tag">${esc(p.why)}</span>`).join("<br>") || "Nobody yet."}</details>
      ${upAudience.length > a.max ? `<span class="err">That's over the limit of ${a.max} a send: move Resend to a bigger plan first.</span>` : ""}`;
  } catch (e) { $("up-audience").innerHTML = `<span class="err">Couldn't count: ${esc(e.message)}</span>`; }
  upPreview(); upSendState();
  upHistory();
}

async function upHistory() {
  let rows, names = {};
  try {
    if (mock) rows = await fromMock("player_updates");
    else {
      const { data, error } = await db.from("player_updates").select("*").eq("status", "sent").order("sent_at", { ascending: false }).limit(200);
      if (error) throw error;
      rows = data;
      const ids = [...new Set(rows.map((r) => r.sent_by).filter(Boolean))];
      if (ids.length) {
        const { data: P } = await db.from("profiles").select("id, display_name").in("id", ids);
        (P || []).forEach((p) => (names[p.id] = p.display_name));
      }
    }
  } catch (e) { $("up-history").innerHTML = `<tr><td class="err">Couldn't load: ${esc(e.message)}</td></tr>`; return; }
  if (!rows.length) { $("up-history").innerHTML = `<tr><td class="small">Nothing sent yet.</td></tr>`; return; }
  $("up-history").innerHTML = "<tr><th>Sent</th><th>Subject</th><th>By</th><th>To</th><th>Failed</th><th></th></tr>" +
    rows.map((r) => `<tr data-id="${esc(r.id)}">
      <td>${esc(upWhen(r.sent_at))}</td>
      <td><details><summary>${esc(r.subject)}</summary><div class="up-body">${esc(r.body)}</div></details></td>
      <td>${esc(names[r.sent_by] || r.sent_by_name || "")}</td>
      <td>${r.sent_count}</td>
      <td>${r.failed_count ? `<span class="err">${r.failed_count}</span>` : "0"}</td>
      <td>${r.failed_count ? `<button class="link up-retry">Retry the failed ones</button>` : ""}</td></tr>`).join("");
  $("up-history").querySelectorAll(".up-retry").forEach((b) => b.addEventListener("click", async () => {
    const id = b.closest("tr").dataset.id;
    b.disabled = true; upMsg("Sending again…");
    try {
      const r = await updatesCall({ action: "retry", update_id: id });
      upMsg(r.note || `Sent again to ${r.retried}. Now ${r.sent} sent, ${r.failed} failed.`, r.failed > 0);
    } catch (e) { upMsg(e.message, true); }
    upHistory();
  }));
}

/** The Team tile's line: when the last update went. */
async function updatesTileCount() {
  if (mock) return "";
  const { data, error } = await db.from("player_updates").select("sent_at").eq("status", "sent").order("sent_at", { ascending: false }).limit(1);
  if (error) throw error;
  return data.length ? `Last sent <b>${esc(new Date(data[0].sent_at).toLocaleDateString([], { month: "short", day: "numeric" }))}</b>` : "None sent yet";
}

$("up-subject").addEventListener("input", () => { upPreview(); upSendState(); });
$("up-body").addEventListener("input", () => { upPreview(); upSendState(); });
$("up-test").onclick = async () => {
  if (!$("up-subject").value.trim() || !$("up-body").value.trim()) return upMsg("Write a subject and a message first.", true);
  $("up-test").disabled = true; upMsg("Sending your test…");
  const key = upKey();
  try {
    const r = await updatesCall({ action: "test", subject: $("up-subject").value, body: $("up-body").value });
    upTested = { id: r.update_id, key };
    upMsg(`Test sent to ${r.to}. Check how it looks, then Send to players.`);
  } catch (e) { upMsg(e.message, true); }
  $("up-test").disabled = false;
  upSendState();
};
$("up-send").onclick = async () => {
  const n = upAudience.length, subject = $("up-subject").value.trim();
  if (!upTested || upTested.key !== upKey()) return upSendState();
  if (!confirm(`Send "${subject}" to ${n} ${n === 1 ? "person" : "people"}?\n\nThis can't be undone.`)) return;
  $("up-send").disabled = true; $("up-test").disabled = true; upMsg(`Sending to ${n}…`);
  try {
    const r = await updatesCall({ action: "send", update_id: upTested.id });
    upMsg(`Sent to ${r.sent}${r.failed ? `; ${r.failed} failed (Retry below)` : ""}.`, r.failed > 0);
    upTested = null; $("up-subject").value = ""; $("up-body").value = ""; upPreview();
  } catch (e) { upMsg(e.message, true); }
  $("up-test").disabled = false;
  upSendState();
  upHistory();
};
$("updates-link").onclick = () => loadUpdates();
$("up-back").onclick = () => loadTeam();

// ---- Everyone but admins: "Update emails: on/off" in the account menu. On unless they turned it off
// (a consents row, kind product_updates; the newest one counts).
let upOn = true;
async function updatesPref() {
  const btn = $("updates-pref");
  btn.hidden = mock || me.role === "admin" || !!me.shared_login;
  if (btn.hidden) return;
  try {
    const { data } = await db.from("current_consents").select("granted").eq("user_id", me.id).eq("kind", "product_updates").maybeSingle();
    upOn = data ? data.granted : true;
  } catch (_) { /* leave it showing on */ }
  btn.textContent = `Update emails: ${upOn ? "on" : "off"}`;
  btn.title = upOn ? "You get occasional emails about new things in Cue Coach. Click to turn them off." : "Click to get occasional emails about new things in Cue Coach.";
}
$("updates-pref").onclick = async () => {
  const on = !upOn;
  if (!on && !confirm("Turn off emails about Cue Coach updates? Coaching and account emails still come.")) return;
  const { error } = await db.from("consents").insert({ user_id: me.id, kind: "product_updates", version: "1", granted: on, source: "web" });
  if (error) return alert("Couldn't save that: " + error.message);
  upOn = on;
  $("updates-pref").textContent = `Update emails: ${on ? "on" : "off"}`;
  closeAcct();
};
