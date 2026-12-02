# Asaumi update: test report (2 Dec 2026)

## What changed

### 1. New: 📶 Phone status card (Home)
- Shows **both phones**: battery %, charging ⚡, internet type (Wi-Fi / mobile data + 2G/3G/4G), **real speed (Mbps)** and ping (ms).
- **Suggestions**, most important first (up to 3), for example:
  - "Your battery is almost empty (8%). Plug in now…"
  - "Sam is on 14%. Maybe text instead of a long video call 💬"
  - "Sam's internet is weak. Try an audio call instead of video 🎧"
  - "Both phones are ready: perfect time for a video call 💞"
  - "You're on mobile data…", "Fully charged, you can unplug…", "offline" notices
- **⚡ Test speed** button runs a ~1 MB test. An automatic ~0.25 MB test runs when the app opens, then at most every 20 min while the app is open.
- If the partner's app isn't open, their numbers are labelled **"Last known · X ago"** and no advice is based on them.
- **Privacy switch** on the card ("Turn off"). When it's off, the data is removed from Firebase.
- Data goes into each person's existing `presence/{uid}` document as a small `device` field. **No Firestore rules change needed.** Writes are throttled (about once a minute, or sooner when something important changes).
- Files: `js/device.js` (new), `js/home.js`, `js/app.js` (start/stop only), `css/style.css` (new styles at the end).

### 2. Games fixes
- **Turn timer was only 6 seconds** for every game, too short to think. Now each game sets its own: Tic-Tac-Toe **20 s**, Ludo **15 s** (roll, then pick a token), Snake & Ladder **12 s**.
- **Wrong error message fixed.** When both phones acted at the same moment (for example, one moves just as the other phone's timer passes the turn, or both tap "Play again"), the app said *"Games need the latest firestore.rules"*. That was misleading. The app now checks first: a timer race or a double "Play again" is silent, and a normal clash shows "The game moved on just then". The rules message only appears when it's really a rules problem.
- The rules for Ludo and Snake & Ladder were moved into small functions (`ludoMove`, `snakeStep`) so they can be tested. Game behaviour is unchanged.

### Not changed
Chat, calls, memories, encryption, stored data, Firestore rules and the APK build are untouched. Existing games in progress keep working.

## Tests run

| Test | Result |
|---|---|
| `npm test`: 16 game rule tests (TTT wins/draws; Snake ladders, snakes, win at 100, 2 000 random games; Ludo yard/6, exact home, capture, safe squares, home lane, 300 random full games) | ✅ 16/16 pass |
| `tests/device.html` in a browser: 23 tests (speed and battery levels, every suggestion rule, card rendering, stale partner data, **live speed test** ≈ 9–11 Mbps) | ✅ 23/23 pass |
| Syntax check of every JS file | ✅ |
| App loads in a browser: login screen appears, all modules including `device.js` load, no new console errors | ✅ |
| `npm run build:web` produces `www/` with `device.js` | ✅ |

## Not tested (needs the phones)
- Anything after login (live Firebase data, a real two-phone game, the partner's status updating). Signing in needs your real account passwords, which I can't enter.
- Battery reading on the Android phones. It uses the WebView battery API. Desktop browsers without it show "–", and the card still works.

**Please check on the phones after installing the new APK:** Home → Phone status shows both phones; tap *Test speed*; play one game of each with the new timers.
