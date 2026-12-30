import { collection, deleteDoc, doc, writeBatch } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { db, state, uid, esc, toast, myName, partnerName, actions, openModal, scheduleRender } from "./core.js";
import { pushPartner } from "./notify.js";

let sentDay = '';
let sentCount = 0;
let pending = [];
let popup = null;
const displayed = new Set();
const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

const thoughtOf = id => state.presence?.[id]?.thought;
// how many thoughts that person sent today
export function thoughtsToday(id) {
  const t = thoughtOf(id);
  return t && t.day === today() ? t.count || 0 : 0;
}

async function sendThought(btn) {
  if (!state.partner) { toast("Your person hasn't signed in yet."); return; }
  const tappedAt = Date.now();
  const day = today();
  const count = Math.max(thoughtsToday(uid()), sentDay === day ? sentCount : 0) + 1;
  sentDay = day;
  sentCount = count;
  btn?.classList.remove("think-pop");
  void btn?.offsetWidth;
  btn?.classList.add("think-pop");
  navigator.vibrate?.(20);
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, "presence", uid()), { thought: { n: tappedAt, day, count } }, { merge: true });
    batch.set(doc(collection(db, "notifications")), {
      type: "heartTap", from: uid(), to: state.partner.uid, tappedAt
    });
    await batch.commit();
    pushPartner({ body: `💭 ${myName()} is thinking of you`, page: "home", tag: "thinking" });
    toast(`💭 Sent to ${partnerName()}${count > 1 ? ` · ${count} today` : ""}`);
  } catch (err) {
    console.warn("[asaumi] thought", err);
    toast("Couldn't send. Check your internet.");
  }
}

export function setPendingThoughts(items) {
  pending = items;
  const ids = new Set(items.map(item => item.id));
  for (const id of displayed) if (!ids.has(id)) displayed.delete(id);
}

export function checkThoughts() {
  if (popup || state.locked || document.hidden || !state.partner || !state.user) return;
  const taps = pending.filter(t => t.from === state.partner.uid && t.to === uid() && !displayed.has(t.id))
    .sort((a, b) => a.tappedAt - b.tappedAt || a.id.localeCompare(b.id));
  if (!taps.length) return;
  const name = partnerName();
  const rows = taps.map((t, i) => {
    const when = new Date(t.tappedAt);
    return `<tr><td>${i + 1}</td><td>${esc(when.toLocaleDateString())}</td><td>${esc(when.toLocaleTimeString())}</td></tr>`;
  }).join("");
  popup = openModal(`<h2>❤️ Thinking of you</h2><p>${esc(name)} sent you ${taps.length} ${taps.length === 1 ? "heart" : "hearts"}.</p>
    <div style="max-height:45vh;overflow:auto"><table style="width:100%;text-align:start"><thead><tr><th>Tap</th><th>Date</th><th>Time</th></tr></thead><tbody>${rows}</tbody></table></div>
    <div class="modal-actions"><button class="btn btn-primary" data-close>Done</button></div>`);
  popup.onclose = () => { popup = null; scheduleRender(); };
  showThought(name);
  for (const tap of taps) {
    displayed.add(tap.id);
    deleteDoc(doc(db, "notifications", tap.id)).catch(() => {
      displayed.delete(tap.id);
    });
  }
}

export function resetThoughts() {
  pending = [];
  sentDay = '';
  sentCount = 0;
  displayed.clear();
  popup?.close();
  popup = null;
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) scheduleRender(); });

function showThought(name) {
  document.querySelector(".think-fx")?.remove();
  const fx = document.createElement("div");
  fx.className = "think-fx";
  fx.innerHTML = `
    ${Array.from({ length: 16 }, (_, i) => `<i style="left:${(i * 53) % 100}%;animation-delay:${(i % 8) * 0.11}s;font-size:${22 + (i % 4) * 8}px">${["❤️", "💖", "💕", "💗"][i % 4]}</i>`).join("")}
    <div class="think-card">💭 <b>${esc(name)}</b> is thinking of you</div>`;
  document.body.append(fx);
  navigator.vibrate?.([80, 60, 80, 60, 200]);
  setTimeout(() => fx.remove(), 3200);
}

actions.thinkOfYou = (d, btn) => sendThought(btn);
