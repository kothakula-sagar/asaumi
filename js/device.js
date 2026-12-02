// 🔋📶 Phone status: battery, internet type and real speed of both phones, with caring tips.
//  • Each phone writes a small "device" map into its own presence/{uid} document (no new collection,
//    no rule change). Writes are throttled: at most one a minute unless something important changes.
//  • Battery comes from navigator.getBattery() (Android WebView / Chrome), the network type from
//    navigator.connection, and the speed from a small download test (Cloudflare, free, no key).
//  • Sharing can be turned off from the card (users/{uid}.shareDevice = false); the data is then removed.
import { doc, setDoc, deleteField, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  db, state, uid, esc, myName, partnerName, scheduleRender, toast, actions, ago, toDate, isOnline, confirmDialog
} from "./core.js";

const MIN_WRITE_MS = 60 * 1000;          // normal changes: at most one write a minute
const SPEED_EVERY_MS = 20 * 60 * 1000;   // automatic speed check while the app is open
const SPEED_URL = "https://speed.cloudflare.com/__down";
const AUTO_BYTES = 250000;               // ~0.25 MB automatic test (≈ 0.75 MB an hour at most)
const MANUAL_BYTES = 1000000;            // ~1 MB when "Test speed" is tapped
const STALE_MS = 30 * 60 * 1000;         // older than this → shown as "last known"

const local = {
  battery: null,      // { level 0-100, charging }
  net: null,          // { online, type, eff, downlink, rtt, saveData }
  speed: null,        // { mbps, ping, at }
  testing: false,
  started: false
};
let batt = null, lastWrite = 0, lastSig = "", writeTimer = 0, speedTimer = 0, conn = null;

// Android app only: the real network (Wi-Fi / mobile) and generation (5G+, 5G, 4G…) from native/NetworkInfoPlugin.
// The browser's navigator.connection.effectiveType is only a speed class and never says more than "4g".
const NetInfo = (() => {
  const Cap = window.Capacitor;
  try { return Cap?.isNativePlatform?.() ? Cap.Plugins?.NetworkInfo || Cap.registerPlugin?.("NetworkInfo") || null : null; } catch { return null; }
})();
let nativeNet = null; // { transport, gen }
let netListener = null;
async function readNativeNet() {
  if (!NetInfo) return;
  try { nativeNet = await NetInfo.getInfo(); } catch { nativeNet = null; }
  readNet();
}

export const sharingDevice = () => state.me?.shareDevice !== false;

/* ------------------------------------------------------------------ reading this phone */
function readBattery() {
  if (!batt) return;
  local.battery = { level: Math.round(batt.level * 100), charging: !!batt.charging };
  changed();
}

function readNet() {
  const c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  local.net = {
    online: navigator.onLine,
    type: (nativeNet?.transport && nativeNet.transport !== "unknown" && nativeNet.transport !== "other" ? nativeNet.transport : c?.type) || null, // "wifi" | "cellular" | …
    gen: nativeNet?.gen || null,                   // "5G+" | "5G" | "4G+" | "4G" | "3G" | "2G" (Android app only)
    eff: c?.effectiveType || null,                 // "slow-2g" | "2g" | "3g" | "4g"
    downlink: typeof c?.downlink === "number" ? c.downlink : null, // Mbps estimate
    rtt: typeof c?.rtt === "number" ? c.rtt : null,
    saveData: !!c?.saveData
  };
  changed();
}

// download test → Mbps, plus a tiny request for the ping
export async function testSpeed(bytes = AUTO_BYTES) {
  if (local.testing || !navigator.onLine) return local.speed;
  local.testing = true;
  scheduleRender();
  try {
    const t0 = performance.now();
    await fetch(`${SPEED_URL}?bytes=0&r=${Math.random()}`, { cache: "no-store" });
    const ping = Math.round(performance.now() - t0);
    const t1 = performance.now();
    const res = await fetch(`${SPEED_URL}?bytes=${bytes}&r=${Math.random()}`, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const got = (await res.arrayBuffer()).byteLength;
    const secs = Math.max(0.05, (performance.now() - t1) / 1000);
    local.speed = { mbps: Math.round(((got * 8) / secs / 1e6) * 10) / 10, ping, at: Date.now() };
    changed(true);
  } catch (err) {
    console.warn("[asaumi] speed test", err);
  } finally {
    local.testing = false;
    scheduleRender();
  }
  return local.speed;
}

/* ------------------------------------------------------------------ sharing it */
function payload() {
  const b = local.battery, n = local.net, s = local.speed;
  return {
    bat: b ? b.level : null,
    chg: b ? b.charging : null,
    online: n ? n.online : navigator.onLine,
    net: n?.type || null,
    gen: n?.gen || null,
    eff: n?.eff || null,
    est: n?.downlink ?? null,
    rtt: n?.rtt ?? null,
    mbps: s?.mbps ?? null,
    ping: s?.ping ?? null,
    speedAt: s?.at ?? null
  };
}

// a short fingerprint of what matters, so tiny changes (1% battery) don't cause writes
function signature(p) {
  const batBucket = p.bat == null ? "?" : p.bat <= 20 ? p.bat : Math.floor(p.bat / 5);
  return [batBucket, p.chg, p.online, p.net, p.gen, p.eff, p.speedAt].join("|");
}

function changed(important = false) {
  scheduleRender();
  if (!uid() || !sharingDevice()) return;
  const p = payload();
  const sig = signature(p);
  if (sig === lastSig && !important) return;
  const wait = important ? 0 : Math.max(0, MIN_WRITE_MS - (Date.now() - lastWrite));
  clearTimeout(writeTimer);
  writeTimer = setTimeout(writeNow, wait);
}

function writeNow() {
  clearTimeout(writeTimer);
  if (!uid() || !sharingDevice()) return;
  const p = payload();
  lastSig = signature(p);
  lastWrite = Date.now();
  setDoc(doc(db, "presence", uid()), { device: { ...p, at: serverTimestamp() } }, { merge: true })
    .catch(err => console.warn("[asaumi] device status", err));
}

function maybeAutoTest() {
  if (document.hidden || !navigator.onLine) return;
  if (local.speed && Date.now() - local.speed.at < SPEED_EVERY_MS) return;
  testSpeed(AUTO_BYTES);
}

/* ------------------------------------------------------------------ start / stop */
const onVisible = () => { if (!document.hidden) { readNet(); readNativeNet(); maybeAutoTest(); } };
const onNetEvent = () => { readNet(); readNativeNet(); if (navigator.onLine) setTimeout(maybeAutoTest, 3000); };

export async function startDevice() {
  if (local.started) return;
  local.started = true;
  lastSig = "";
  readNet();
  readNativeNet();
  try { netListener = await NetInfo?.addListener?.("change", info => { nativeNet = info; readNet(); }); } catch { netListener = null; }
  conn = navigator.connection || null;
  conn?.addEventListener?.("change", onNetEvent);
  addEventListener("online", onNetEvent);
  addEventListener("offline", onNetEvent);
  document.addEventListener("visibilitychange", onVisible);
  try {
    if (navigator.getBattery) {
      batt = await navigator.getBattery();
      batt.addEventListener("levelchange", readBattery);
      batt.addEventListener("chargingchange", readBattery);
      readBattery();
    }
  } catch { batt = null; /* not available on this device */ }
  changed(true);
  setTimeout(maybeAutoTest, 4000); // after the app has settled
  clearInterval(speedTimer);
  speedTimer = setInterval(maybeAutoTest, SPEED_EVERY_MS);
}

export function stopDevice() {
  if (!local.started) return;
  local.started = false;
  clearTimeout(writeTimer);
  clearInterval(speedTimer);
  conn?.removeEventListener?.("change", onNetEvent);
  removeEventListener("online", onNetEvent);
  removeEventListener("offline", onNetEvent);
  document.removeEventListener("visibilitychange", onVisible);
  batt?.removeEventListener?.("levelchange", readBattery);
  batt?.removeEventListener?.("chargingchange", readBattery);
  batt = null;
  try { netListener?.remove?.(); } catch { /* ignore */ }
  netListener = null;
}

/* ------------------------------------------------------------------ understanding the numbers */
// → { level: "off" | "vweak" | "weak" | "ok" | "good" | "?", label }
export function netQuality(d) {
  if (!d) return { level: "?", label: "Unknown" };
  if (d.online === false || d.net === "none") return { level: "off", label: "Offline" };
  const fresh = d.speedAt && Date.now() - d.speedAt < STALE_MS * 2;
  const mbps = fresh && d.mbps != null ? d.mbps : d.est;
  if (mbps == null) {
    if (d.eff === "slow-2g" || d.eff === "2g") return { level: "vweak", label: "Very weak" };
    if (d.eff === "3g") return { level: "weak", label: "Weak" };
    if (d.eff === "4g") return { level: "good", label: "Good" };
    return { level: "?", label: "Unknown" };
  }
  if (mbps < 0.5 || d.eff === "slow-2g") return { level: "vweak", label: "Very weak" };
  if (mbps < 2 || d.eff === "2g") return { level: "weak", label: "Weak" };
  if (mbps < 5) return { level: "ok", label: "Okay" };
  return { level: "good", label: "Great" };
}

export function batteryLevel(d) {
  if (d?.bat == null) return "?";
  if (d.chg) return "charging";
  if (d.bat <= 10) return "critical";
  if (d.bat <= 20) return "low";
  return "fine";
}

const typeLabel = t => ({ wifi: "Wi-Fi", cellular: "Mobile data", ethernet: "Cable", bluetooth: "Bluetooth", wimax: "WiMAX", none: "No network" }[t] || "Internet");

// Caring suggestions for both phones (most important first). Exported for the tests.
export function suggestions(mine, theirs, { myName: me = "You", theirName: them = "your person", theirOnline = true } = {}) {
  const tips = [];
  const add = (prio, icon, text) => tips.push({ prio, icon, text });
  const mb = batteryLevel(mine), tb = theirs ? batteryLevel(theirs) : "?";
  const mq = netQuality(mine), tq = theirs ? netQuality(theirs) : { level: "?" };

  // 🔋 battery
  if (mb === "critical") add(10, "🔴", `Your battery is almost empty (${mine.bat}%). Plug in now, a call would drain it fast.`);
  else if (mb === "low") add(7, "🪫", `Your battery is low (${mine.bat}%). Charge soon, and lower the brightness to make it last.`);
  else if (mb === "charging" && mine.bat >= 95) add(2, "🔌", "Fully charged. You can unplug now, it's kinder to the battery 💚");
  if (theirs && tb === "critical") add(9, "🔴", `${them}'s phone is almost dead (${theirs.bat}%). Remind them to charge, keep it short 💛`);
  else if (theirs && tb === "low") add(6, "🪫", `${them} is on ${theirs.bat}%. Maybe text instead of a long video call 💬`);
  else if (theirs && tb === "charging") add(1, "⚡", `${them}'s phone is charging.`);

  // 📶 internet
  if (mq.level === "off") add(8, "📵", "You're offline. Messages will send as soon as you're back.");
  else if (mq.level === "vweak") add(7, "🐢", "Your internet is very weak. Text works; send photos and videos later or switch to Wi-Fi.");
  else if (mq.level === "weak") add(5, "📶", "Your internet is weak. An audio call will work better than video 🎧");
  if (theirs && tq.level === "off") add(6, "📵", `${them} is offline right now. They'll get your messages when they're back 💌`);
  else if (theirs && tq.level === "vweak") add(6, "🐢", `${them}'s internet is very weak. Send a text or voice note instead of calling.`);
  else if (theirs && tq.level === "weak") add(4, "📶", `${them}'s internet is weak. Try an audio call instead of video 🎧`);
  if (mine?.net === "cellular" && mq.level !== "off") add(1, "📱", "You're on mobile data. Big videos use a lot of data, Wi-Fi is better for those.");

  // 📹 the call idea (only when nothing is wrong)
  const goodNet = l => l === "good" || l === "ok";
  const okBat = b => b === "fine" || b === "charging" || b === "?";
  if (theirs && theirOnline && goodNet(mq.level) && goodNet(tq.level) && okBat(mb) && okBat(tb)) {
    add(3, "📹", mq.level === "good" && tq.level === "good"
      ? "Both phones are ready: perfect time for a video call 💞"
      : "Good enough for a call. If video gets blurry, switch to audio 🎧");
  }
  if (!tips.length) add(0, "💜", `All good with your phone, ${me} ✨`);
  return tips.sort((a, b) => b.prio - a.prio);
}

/* ------------------------------------------------------------------ Home card */
function batteryHtml(d) {
  if (d?.bat == null) return `<span class="ds-bat unknown"><i></i></span><b class="ds-val">–</b>`;
  const lv = batteryLevel(d);
  return `<span class="ds-bat ${lv}"><i style="width:${Math.max(4, Math.min(100, d.bat))}%"></i></span>` +
    `<b class="ds-val">${d.bat}%${d.chg ? " ⚡" : ""}</b>`;
}

function netHtml(d) {
  const q = netQuality(d);
  if (q.level === "off") return `<span class="ds-net off">📵 Offline</span>`;
  const fresh = d?.speedAt && Date.now() - d.speedAt < STALE_MS * 2;
  const speed = fresh && d.mbps != null ? `${d.mbps} Mbps` : d?.est != null ? `≈ ${d.est} Mbps` : "";
  const ping = fresh && d.ping != null ? ` · ${d.ping} ms` : d?.rtt ? ` · ${d.rtt} ms` : "";
  const bars = { vweak: 1, weak: 2, ok: 3, good: 4 }[q.level] || 0;
  return `<span class="ds-net ${q.level}"><span class="ds-bars">${[1, 2, 3, 4].map(i => `<i class="${i <= bars ? "on" : ""}"></i>`).join("")}</span>` +
    `${esc(typeLabel(d?.net))}${d?.gen && d.net === "cellular" ? ` (${esc(d.gen)})` : ""}</span>` +
    `<small class="ds-speed">${esc(q.label)}${speed ? ` · ${esc(speed)}` : ""}${esc(ping)}</small>`;
}

function rowHtml(who, d, note = "") {
  return `
    <div class="ds-row">
      <div class="ds-who"><b>${esc(who)}</b>${note ? `<small>${esc(note)}</small>` : ""}</div>
      <div class="ds-cells">
        <div class="ds-cell">${batteryHtml(d)}</div>
        <div class="ds-cell ds-netcell">${netHtml(d)}</div>
      </div>
    </div>`;
}

export function deviceCard() {
  if (!state.user) return "";
  const p = state.partner;
  const mine = payload();
  const theirs = p ? state.presence?.[p.uid]?.device || null : null;
  const theirAt = toDate(theirs?.at);
  const theirOnline = p ? isOnline(p.uid) : false;
  const stale = theirs && (!theirOnline || (theirAt && Date.now() - theirAt.getTime() > STALE_MS));
  const theirNote = !p ? "" : !theirs ? "Not shared yet" : stale ? `Last known · ${theirAt ? ago(theirAt) : "a while ago"}` : "Now";
  // old numbers from a phone that isn't open aren't used for advice; we only say they're away
  const tips = suggestions(mine, theirs && !stale ? theirs : null, {
    myName: myName(), theirName: partnerName(), theirOnline
  });
  if (p && theirs && stale) {
    tips.push({ prio: 2, icon: "💤", text: `${partnerName()}'s app isn't open right now, so this is their last known status.` });
    tips.sort((a, b) => b.prio - a.prio);
  }
  const shown = tips.filter(t => t.prio > 0 || tips.length === 1).slice(0, 3);

  return `
    <article class="glass hcard device-card">
      <header class="hcard-head">
        <span class="hcard-ico">📶</span>
        <h3>Phone status</h3>
        <button class="btn btn-ghost btn-sm" data-action="deviceSpeedTest" ${local.testing || !navigator.onLine ? "disabled" : ""}>
          ${local.testing ? "Testing…" : "⚡ Test speed"}</button>
      </header>
      ${rowHtml(`${myName()} (you)`, mine, sharingDevice() ? "" : "Not shared")}
      ${p ? rowHtml(partnerName(), theirs, theirNote) : ""}
      <ul class="ds-tips">${shown.map(t => `<li><span>${t.icon}</span><p>${esc(t.text)}</p></li>`).join("")}</ul>
      <button class="link-btn ds-share" data-action="deviceShareToggle">${sharingDevice()
        ? `Sharing your battery & internet with ${esc(partnerName())} · Turn off`
        : "Your battery & internet aren't shared · Turn on"}</button>
    </article>`;
}

/* ------------------------------------------------------------------ actions */
Object.assign(actions, {
  deviceSpeedTest: async () => {
    if (!navigator.onLine) { toast("You're offline 📵"); return; }
    const before = local.speed?.at;
    const s = await testSpeed(MANUAL_BYTES);
    if (s && s.at !== before) toast(`📶 ${s.mbps} Mbps · ${s.ping} ms`);
    else toast("Couldn't test the speed right now. Try again.");
  },
  deviceShareToggle: async () => {
    const on = !sharingDevice();
    if (!on) {
      const ok = await confirmDialog({ icon: "📶", title: "Stop sharing phone status?", text: `${partnerName()} won't see your battery and internet anymore.`, ok: "Stop sharing" });
      if (!ok) return;
    }
    try {
      await setDoc(doc(db, "users", uid()), { shareDevice: on }, { merge: true });
      state.me = { ...state.me, shareDevice: on };
      if (on) { lastSig = ""; writeNow(); }
      else await setDoc(doc(db, "presence", uid()), { device: deleteField() }, { merge: true });
      toast(on ? "Sharing phone status ❤️" : "Phone status is private now");
      scheduleRender();
    } catch (err) {
      console.warn("[asaumi] share device", err);
      toast("Couldn't change that. Try again.");
    }
  }
});
