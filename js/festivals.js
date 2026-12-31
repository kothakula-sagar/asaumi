import { openModal, state } from "./core.js";

// Karnataka observances, using the Bengaluru civil date throughout 2027.
const holidays = {
  "01-01": ["✨", "Happy New Year!", "What is one thing you want to do together in 2027?"],
  "01-14": ["🔥", "Happy Bhogi!", "Share something from last year you want to carry into this one."],
  "01-15": ["🪁", "Happy Makara Sankranti!", "May your home be full of sweet ellu-bella and good company."],
  "02-11": ["🌼", "Happy Vasant Panchami!", "Pick something new you would love to learn together."],
  "03-06": ["🌙", "Maha Shivaratri", "Wishing you both a peaceful evening of reflection."],
  "04-07": ["🌿", "Happy Ugadi!", "Here’s to all the flavours of a new year together."],
  "04-15": ["🏹", "Sri Rama Navami", "May kindness find its way into the little things you do for each other."],
  "05-08": ["🌾", "Happy Akshaya Tritiya!", "Plant a wish today that you can watch grow together."],
  "07-18": ["🙏", "Guru Purnima", "Tell each other about someone who taught you something that stayed with you."],
  "08-13": ["🪷", "Varalakshmi Vratam", "Wishing your home happiness and abundance."],
  "08-17": ["🧵", "Happy Raksha Bandhan!", "Send a little love to the people who look out for you."],
  "08-24": ["🪈", "Happy Krishna Janmashtami!", "May your evening be filled with music and laughter."],
  "09-04": ["🌺", "Happy Ganesh Chaturthi!", "Wishing you a sweet beginning to your next adventure together."],
  "10-09": ["🌼", "Happy Ayudha Puja!", "Celebrate the tools and hands that make everyday life possible."],
  "10-10": ["🏹", "Happy Dasara!", "May today bring you both courage for a fresh start."],
  "10-27": ["🪔", "Happy Dhanteras!", "Light a lamp and make a wish for the year ahead."],
  "10-28": ["🪔", "Naraka Chaturdashi", "Wishing you both a bright start to the festival of lights."],
  "10-29": ["🪔", "Happy Deepavali!", "Even when you’re apart, may a little light from one home reach the other."],
  "11-11": ["🌿", "Tulasi Vivaha", "Wishing you warmth and harmony at home."],
  "12-13": ["🙏", "Datta Jayanti", "Take a quiet moment to share what you are grateful for."]
};

const calendar = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });
const seen = new Set();
export function checkFestival(now = new Date()) {
  if (!state.user || state.locked || document.hidden || document.querySelector("#modal-root .modal-wrap")) return;
  const date = calendar.format(now);
  const festival = date.startsWith("2027-") && holidays[date.slice(5)];
  if (!festival) return;
  const key = "asaumi-festival-" + state.user.uid + "-" + date;
  if (seen.has(key)) return;
  try { if (localStorage.getItem(key)) return; } catch {}
  const [icon, title, message] = festival;
  openModal(`<div class="icon-orb" aria-hidden="true">${icon}</div><h2>${title}</h2><p>${message}</p><div class="modal-actions"><button class="btn btn-primary" data-close>Done</button></div>`);
  seen.add(key);
  try { localStorage.setItem(key, "1"); } catch {}
}
