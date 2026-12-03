// 🌙 Good night / ☀️ good morning.
//  • "Going to sleep" (Home / Asaumi page) puts you in sleep mode and tells your person (in-app + phone
//    notification, with an optional little note). Their app shows "Sleeping 😴 since 11:40 PM" everywhere.
//  • When you open the app again after a real sleep (2 h or more), you're woken up automatically and your
//    person gets "☀️ … is awake. Good morning!". Opened sooner (couldn't sleep?) → a "☀️ I'm awake" button.
//  • Calling someone who is asleep asks first.
//  • Stored in your own presence/{uid} document (sleep: { on, at, wokeAt, note }), no new collection.
import { doc, setDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  db, state, uid, esc, toast, myName, partnerName, actions, openModal, confirmDialog, fmtTime, $, scheduleRender
} from "./core.js";
import { notifyPartner } from "./notify.js";

export const AUTO_WAKE_MS = 2 * 3600e3;    // asleep at least this long → opening the app = good morning
const WOKE_SHOWN_MS = 3 * 3600e3;          // "woke up at 7:10" stays on Home this long
const NOTE_MAX = 120;

const sleepOf = id => state.presence?.[id]?.sleep || null;
export const isSleeping = id => !!sleepOf(id)?.on;
export const sleepingSince = id => (isSleeping(id) ? sleepOf(id).at : null);

// "Sleeping 😴 since 11:40 PM" (used by statusText in core.js)
export function sleepStatus(id, online) {
  const s = sleepOf(id);
  if (!s?.on) return null;
  return online ? "Online · sleep mode 😴" : `Sleeping 😴 since ${fmtTime(new Date(s.at))}`;
}

// one line under the greeting on Home (pure: exported for the tests)
export function sleepLine({ me, partner, now = Date.now(), partnerLabel = "Your person" }) {
  if (me?.on) {
    return { kind: "me-asleep", text: `😴 You're in sleep mode since ${fmtTime(new Date(me.at))}`, button: "☀️ I'm awake" };
  }
  if (partner?.on) return { kind: "partner-asleep", text: `😴 ${partnerLabel} is sleeping since ${fmtTime(new Date(partner.at))} · sleep well 💜` };
  if (partner?.wokeAt && now - partner.wokeAt < WOKE_SHOWN_MS) {
    return { kind: "partner-woke", text: `☀️ ${partnerLabel} woke up at ${fmtTime(new Date(partner.wokeAt))}` };
  }
  const h = new Date(now).getHours();
  if (h >= 21 || h < 4) return { kind: "bedtime", text: "🌙 Getting late…", button: "😴 Going to sleep" };
  return null;
}

export function sleepLineHtml() {
  if (!state.user) return "";
  const l = sleepLine({ me: sleepOf(uid()), partner: state.partner ? sleepOf(state.partner.uid) : null, partnerLabel: partnerName() });
  if (!l) return "";
  const btn = l.button
    ? `<button class="sleep-btn" data-action="${l.kind === "me-asleep" ? "wakeUp" : "goodNight"}">${esc(l.button)}</button>` : "";
  return `<p class="sleep-line ${l.kind}">${esc(l.text)}${btn}</p>`;
}

/* ------------------------------------------------------------------ going to sleep */
async function goodNight() {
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
    m.close();
    try {
      await setDoc(doc(db, "presence", uid()), { sleep: { on: true, at: Date.now(), wokeAt: null, note: note || null } }, { merge: true });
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
async function wakeUp({ auto = false } = {}) {
  const s = sleepOf(uid());
  if (!s?.on || waking) return;
  waking = true;
  try {
    await setDoc(doc(db, "presence", uid()), { sleep: { on: false, at: s.at, wokeAt: Date.now(), note: null } }, { merge: true });
    // a quick "couldn't sleep" undo doesn't need a good morning
    if (auto || Date.now() - s.at >= 30 * 60e3) notifyPartner("goodmorning", `☀️ ${myName()} is awake. Good morning!`);
    if (auto) showMorning();
    else toast("☀️ You're awake");
    scheduleRender();
  } catch (err) {
    console.warn("[asaumi] wake up", err);
  } finally {
    waking = false;
  }
}

function showMorning() {
  const p = state.partner;
  const ps = p ? sleepOf(p.uid) : null;
  const theirLine = !p ? "" : ps?.on
    ? `${partnerName()} is still sleeping 😴`
    : ps?.wokeAt && Date.now() - ps.wokeAt < WOKE_SHOWN_MS ? `${partnerName()} is up too ☀️` : `${partnerName()} has been told you're up 💌`;
  const m = openModal(`
    <div class="detail-emoji">☀️</div>
    <h2>Good morning, ${esc(myName())}!</h2>
    <p>${esc(theirLine)}</p>
    <div class="modal-actions">
      <button class="btn btn-ghost" data-close>Close</button>
      <button class="btn btn-primary" data-act="thinkOfYou" data-close>❤️ Send a heart</button>
    </div>`, { cls: "morning-modal" });
  $("[data-act]", m)?.addEventListener("click", () => actions.thinkOfYou?.({}, null));
}

/* ------------------------------------------------------------------ watching presence (app.js) */
let partnerSeen = null; // last partner sleep change shown on this phone
export function checkSleep() {
  // me: opened the app after a real sleep → good morning
  const mine = sleepOf(uid());
  if (mine?.on && !document.hidden && !state.locked && Date.now() - mine.at >= AUTO_WAKE_MS) wakeUp({ auto: true });

  // partner: show a soft card when they go to sleep / wake up while my app is open
  const p = state.partner;
  const s = p ? sleepOf(p.uid) : null;
  const key = s ? `${s.on ? "on" : "off"}:${s.on ? s.at : s.wokeAt}` : "";
  if (partnerSeen === null) { partnerSeen = key; return; } // first load: no popup for old news
  if (key === partnerSeen) return;
  partnerSeen = key;
  if (!s || document.hidden || state.locked) return;
  const fresh = Date.now() - (s.on ? s.at : s.wokeAt || 0) < 60e3;
  if (fresh) showPartnerCard(s.on ? `🌙 ${partnerName()} is going to sleep${s.note ? `: “${s.note}”` : ""}` : `☀️ ${partnerName()} is awake. Good morning!`, s.on);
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

// back to the app: check if this was the morning
document.addEventListener("visibilitychange", () => { if (!document.hidden && uid()) checkSleep(); });

Object.assign(actions, {
  goodNight: () => goodNight(),
  wakeUp: () => wakeUp()
});
