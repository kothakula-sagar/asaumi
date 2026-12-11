// 🌙 Good night / ☀️ good morning.
//  • "Going to sleep" (Home / Asaumi page) puts you in sleep mode and tells your person (in-app + phone
//    notification, with an optional little note). Their app shows the elapsed time on Home.
//  • "I'm awake" ends the session and shows the estimated duration.
//  • Calling someone who is asleep asks first.
//  • Stored in your own presence/{uid} document (sleep: { on, at, wokeAt, note }), no new collection.
import { doc, runTransaction } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  db, state, uid, esc, toast, myName, partnerName, actions, openModal, confirmDialog, fmtTime, $, scheduleRender
} from "./core.js";
import { notifyPartner } from "./notify.js";
import { formatSleepDuration, sleepMinutes, sleepSummary } from "./sleep-duration.js";

const WOKE_SHOWN_MS = 3 * 3600e3;          // "woke up at 7:10" stays on Home this long
const NOTE_MAX = 120;

const sleepOf = id => state.presence?.[id]?.sleep || null;
export const isSleeping = id => !!sleepOf(id)?.on;
export const sleepingSince = id => (isSleeping(id) ? sleepOf(id).at : null);

function elapsed(start, now) {
  const minutes = sleepMinutes(start, now);
  return minutes === null ? "" : ` for ${formatSleepDuration(minutes)}`;
}

// one line under the greeting on Home (pure: exported for the tests)
export function sleepLine({ me, partner, now = Date.now(), partnerLabel = "Your person" }) {
  if (me?.on) {
    return { kind: "me-asleep", text: `😴 You've been in sleep mode${elapsed(me.at, now)}.`, button: "☀️ I'm awake" };
  }
  if (partner?.on) return { kind: "partner-asleep", text: `😴 ${partnerLabel} has been sleeping${elapsed(partner.at, now)}. You can still message them.`, button: "Message" };
  if (partner?.wokeAt && now >= partner.wokeAt && now - partner.wokeAt < WOKE_SHOWN_MS) {
    const summary = sleepSummary(partner.at, partner.wokeAt);
    return { kind: "partner-woke", text: `☀️ ${partnerLabel} woke up at ${fmtTime(new Date(partner.wokeAt))}${summary ? `. ${summary}` : ""}` };
  }
  const h = new Date(now).getHours();
  if (h >= 21 || h < 4) return { kind: "bedtime", text: "🌙 Getting late…", button: "😴 Going to sleep" };
  return null;
}

export function sleepLineHtml() {
  if (!state.user) return "";
  const me = sleepOf(uid());
  const partner = sleepOf(state.partner?.uid);
  const partnerLabel = partnerName();
  const lines = [sleepLine({ me, partner, partnerLabel })];
  if (me?.on && partner?.on) lines.push(sleepLine({ partner, partnerLabel }));
  return lines.filter(Boolean).map(l => {
    const control = l.kind === "partner-asleep" ? 'data-nav="chat"' : `data-action="${l.kind === "me-asleep" ? "wakeUp" : "goodNight"}"`;
    const btn = l.button ? `<button class="sleep-btn" ${control}>${esc(l.button)}</button>` : "";
    return `<p class="sleep-line ${l.kind}">${esc(l.text)}${btn}</p>`;
  }).join("");
}

/* ------------------------------------------------------------------ going to sleep */
async function goodNight() {
  if (isSleeping(uid())) return wakeUp();
  if (!state.partner) { toast("Your person hasn't signed in yet."); return; }
  const m = openModal(`
    <div class="detail-emoji">🌙</div>
    <h2>Going to sleep?</h2>
    <p>${esc(partnerName())} will get a good night from you.</p>
    <label class="field">
      <span>A little note (optional)</span>
      <input type="text" maxlength="${NOTE_MAX}" data-note placeholder="Sweet dreams, see you in the morning ❤️" />
    </label>
    <div class="modal-actions">
      <button class="btn btn-ghost" data-close>Not yet</button>
      <button class="btn btn-primary" data-ok>😴 Good night</button>
    </div>`);
  const input = $("[data-note]", m);
  $("[data-ok]", m).addEventListener("click", async () => {
    const note = (input.value || "").trim().slice(0, NOTE_MAX);
    const at = Date.now();
    const ref = doc(db, "presence", uid());
    m.close();
    try {
      const started = await runTransaction(db, async tx => {
        if ((await tx.get(ref)).data()?.sleep?.on) return false;
        tx.set(ref, { sleep: { on: true, at, wokeAt: null, note: note || null } }, { merge: true });
        return true;
      });
      if (!started) return;
      notifyPartner("goodnight", `🌙 ${myName()} is going to sleep. Good night!${note ? ` “${note}”` : ""}`);
      toast(`Good night 😴 ${partnerName()} has been told`);
      scheduleRender();
    } catch (err) {
      console.warn("[asaumi] good night", err);
      toast("Couldn't send. Check your internet.");
    }
  });
}

/* ------------------------------------------------------------------ waking up */
let waking = false;
async function wakeUp() {
  const s = sleepOf(uid());
  if (!s?.on || waking) return;
  waking = true;
  const wokeAt = Date.now();
  const ref = doc(db, "presence", uid());
  try {
    const ended = await runTransaction(db, async tx => {
      const current = (await tx.get(ref)).data()?.sleep;
      if (!current?.on || current.at !== s.at) return false;
      tx.set(ref, { sleep: { on: false, wokeAt, note: null } }, { merge: true });
      return true;
    });
    if (!ended) return;
    const summary = sleepSummary(s.at, wokeAt);
    const toldPartner = !!state.partner && wokeAt - s.at >= 30 * 60e3;
    if (toldPartner) notifyPartner("goodmorning", morningMessage(myName(), summary));
    showMorning(summary, toldPartner);
    scheduleRender();
  } catch (err) {
    console.warn("[asaumi] wake up", err);
    toast("Couldn't update sleep mode. Check your internet and try again.");
  } finally {
    waking = false;
  }
}

function morningMessage(name, summary) {
  return `☀️ ${name} is awake. Good morning!${summary ? ` ${summary}` : ""}`;
}

function showMorning(summary, toldPartner) {
  const p = state.partner;
  const ps = p ? sleepOf(p.uid) : null;
  const theirLine = !p ? "" : ps?.on
    ? `${partnerName()} is still sleeping 😴`
    : ps?.wokeAt && Date.now() - ps.wokeAt < WOKE_SHOWN_MS ? `${partnerName()} is up too ☀️` : toldPartner ? `${partnerName()} has been told you're up 💌` : "";
  const m = openModal(`
    <div class="detail-emoji">☀️</div>
    <h2>Good morning, ${esc(myName())}!</h2>
    ${summary ? `<p>${esc(summary)}</p>` : ""}
    ${theirLine ? `<p>${esc(theirLine)}</p>` : ""}
    <div class="modal-actions">
      <button class="btn btn-ghost" data-close>Close</button>
      <button class="btn btn-primary" data-act="thinkOfYou" data-close>❤️ Send a heart</button>
    </div>`, { cls: "morning-modal" });
  $("[data-act]", m)?.addEventListener("click", () => actions.thinkOfYou?.({}, null));
}

/* ------------------------------------------------------------------ watching presence (app.js) */
let partnerSeen = null; // last partner sleep change shown on this phone
export function checkSleep() {
  // partner: show a soft card when they go to sleep / wake up while my app is open
  const p = state.partner;
  const s = p ? sleepOf(p.uid) : null;
  const key = s ? `${s.on ? "on" : "off"}:${s.on ? s.at : s.wokeAt}` : "";
  if (partnerSeen === null) { partnerSeen = key; return; } // first load: no popup for old news
  if (key === partnerSeen) return;
  partnerSeen = key;
  if (!s || document.hidden || state.locked) return;
  const fresh = Date.now() - (s.on ? s.at : s.wokeAt || 0) < 60e3;
  if (fresh) showPartnerCard(s.on ? `🌙 ${partnerName()} is going to sleep${s.note ? `: “${s.note}”` : ""}` : morningMessage(partnerName(), sleepSummary(s.at, s.wokeAt)), s.on);
}
export function resetSleep() { partnerSeen = null; }

function showPartnerCard(text, night) {
  document.querySelector(".sleep-fx")?.remove();
  const fx = document.createElement("div");
  fx.className = `sleep-fx ${night ? "night" : "day"}`;
  fx.innerHTML = `
    ${Array.from({ length: 12 }, (_, i) => `<i style="left:${(i * 47) % 100}%;animation-delay:${(i % 6) * 0.14}s">${night ? ["⭐", "✨", "🌙", "💤"][i % 4] : ["☀️", "🌼", "✨", "💛"][i % 4]}</i>`).join("")}
    <div class="sleep-card">${esc(text)}</div>`;
  document.body.append(fx);
  navigator.vibrate?.(night ? [60, 80, 60] : [40, 40, 40]);
  setTimeout(() => fx.remove(), 4200);
}

// call.js asks before calling someone who is asleep
export async function okToCall() {
  const p = state.partner;
  if (!p || !isSleeping(p.uid)) return true;
  return confirmDialog({
    icon: "😴", title: `${partnerName()} is sleeping`,
    text: `They went to sleep at ${fmtTime(new Date(sleepingSince(p.uid)))}. Call anyway?`, ok: "Call anyway"
  });
}

document.addEventListener("visibilitychange", () => { if (!document.hidden && uid()) scheduleRender(); });

Object.assign(actions, {
  goodNight: () => goodNight(),
  wakeUp: () => wakeUp()
});
