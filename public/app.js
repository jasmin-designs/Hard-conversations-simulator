// Everything that happens in the learner's browser: screens, speech, and
// sending the conversation to the server. The browser never sees the API key;
// it only talks to this site's own /api/... addresses.

import { SCENARIO } from "./scenario.js";
import { POLICY_LIBRARY } from "./policy.js";
import { TOOLKIT } from "./toolkit.js";
import { PROFILE } from "./profile.js";

// Same six skills as prompts/coach.js (labels shown on the debrief).
const SKILLS = {
  tone: "Respectful tone",
  specifics: "Specific behavior and impact",
  questions: "Open questions and listening",
  emotions: "Acknowledging emotions",
  focus: "Staying on topic",
  plan: "Clear, shared plan with follow-up",
};

const $ = (id) => document.getElementById(id);
const name = SCENARIO.employeeName;

// ---------- Conversation state ----------
let transcript = []; // [{ role: "manager" | "employee", text }]
let coachNotes = []; // one per manager turn: { status, verdict, why, tryInstead, scores, el }
let coachRequests = [];
let busy = false;
let startedAt = 0;
let timerId = null;
let voiceOn = true;

// ---------- Start screen ----------
$("start-avatar").textContent = name[0];
$("call-avatar").textContent = name[0];
$("call-name").textContent = name;
$("scenario-title").textContent = SCENARIO.title;
$("scenario-role").textContent = `${name} · ${SCENARIO.employeeRole}`;
$("scenario-summary").textContent = SCENARIO.summary;
$("scenario-goal").textContent = SCENARIO.goal;
for (const d of SCENARIO.details) {
  const li = document.createElement("li");
  li.textContent = d;
  $("scenario-details").append(li);
}
$("message").placeholder = `Say something to ${name}…`;

// ---------- HR policy library and manager toolkit ----------
// One pop-up window shows either guide. Buttons say which with data-guide="policy" or "toolkit".
// The policy library opens as a list of policies; the toolkit is a single page.
const GUIDES = { policy: POLICY_LIBRARY, toolkit: TOOLKIT, profile: PROFILE };

function renderSections(sections) {
  $("guide-sections").replaceChildren();
  for (const section of sections) {
    const div = document.createElement("section");
    div.className = "policy-section";
    const h = document.createElement("h3");
    h.textContent = section.heading;
    const ul = document.createElement("ul");
    for (const point of section.points) {
      const li = document.createElement("li");
      li.textContent = point;
      ul.append(li);
    }
    div.append(h, ul);
    $("guide-sections").append(div);
  }
  $("guide-dialog").querySelector(".policy-body").scrollTop = 0;
}

// The policy library: a plain list of policies...
function showPolicyIndex(library) {
  if (phase() === "before") prepLog.libraryBefore = true;
  if (phase() === "during") prepLog.libraryDuring = true;
  $("guide-title").textContent = "All policies";
  $("guide-intro").textContent = "";
  const ul = document.createElement("ul");
  ul.className = "policy-index";
  library.policies.forEach((p, i) => {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    const num = document.createElement("span");
    num.className = "num";
    num.textContent = p.number;
    const ttl = document.createElement("span");
    ttl.className = "ttl";
    ttl.textContent = p.title;
    const date = document.createElement("span");
    date.className = "date";
    date.textContent = `Rev. ${p.revised}`;
    btn.append(num, ttl, date);
    btn.addEventListener("click", () => showPolicyDoc(library, i));
    li.append(btn);
    ul.append(li);
  });
  $("guide-sections").replaceChildren(ul);
  $("guide-dialog").querySelector(".policy-body").scrollTop = 0;
}

// ...and each policy as a plain document with numbered clauses.
function showPolicyDoc(library, index) {
  const p = library.policies[index];
  logPolicy(p.number);
  $("guide-title").textContent = `${p.number} ${p.title}`;
  $("guide-intro").textContent = "";

  const back = document.createElement("button");
  back.type = "button";
  back.className = "back-link";
  back.textContent = "← All policies";
  back.addEventListener("click", () => showPolicyIndex(library));

  const doc = document.createElement("article");
  doc.className = "policy-doc";
  const h = document.createElement("h3");
  h.textContent = `${library.company} Policy ${p.number}: ${p.title}`;
  const table = document.createElement("table");
  for (const [k, v] of [
    ["Policy owner", p.owner],
    ["Applies to", p.appliesTo],
    ["Effective date", p.effective],
    ["Last revised", p.revised],
  ]) {
    const tr = document.createElement("tr");
    const th = document.createElement("th");
    th.textContent = k;
    const td = document.createElement("td");
    td.textContent = v;
    tr.append(th, td);
    table.append(tr);
  }
  doc.append(h, table);

  const purpose = document.createElement("h4");
  purpose.textContent = "Purpose";
  const pp = document.createElement("p");
  pp.style.cssText = "padding-left:0;text-indent:0";
  pp.textContent = p.purpose;
  doc.append(purpose, pp);

  p.sections.forEach((section, i) => {
    const sh = document.createElement("h4");
    sh.textContent = `${i + 1}. ${section.heading}`;
    doc.append(sh);
    section.points.forEach((point, j) => {
      const para = document.createElement("p");
      const n = document.createElement("span");
      n.className = "clause-num";
      n.textContent = `${i + 1}.${j + 1}`;
      para.append(n, document.createTextNode(point));
      doc.append(para);
    });
  });

  $("guide-sections").replaceChildren(back, doc);
  $("guide-dialog").querySelector(".policy-body").scrollTop = 0;
}

function openGuide(guide) {
  if (guide === TOOLKIT && phase() === "before") prepLog.toolkitBefore = true;
  if (guide === PROFILE && phase() === "before") prepLog.profileBefore = true;
  $("guide-eyebrow").textContent = `${guide.company} · ${guide.label}`;
  $("guide-footnote").textContent = guide.footnote || "";
  if (guide.policies) {
    showPolicyIndex(guide);
  } else {
    $("guide-title").textContent = guide.title;
    $("guide-intro").textContent = guide.intro;
    renderSections(guide.sections);
  }
  $("guide-dialog").showModal();
}
for (const btn of document.querySelectorAll("[data-guide]")) {
  btn.addEventListener("click", () => openGuide(GUIDES[btn.dataset.guide]));
}
// ✕ on a single policy goes back to the list of policies; ✕ on the list closes.
$("guide-close").addEventListener("click", () => {
  if ($("guide-sections").querySelector(".policy-doc")) return showPolicyIndex(POLICY_LIBRARY);
  $("guide-dialog").close();
});
$("guide-dialog").addEventListener("close", updatePrepCards);
$("guide-dialog").addEventListener("click", (e) => {
  if (e.target === $("guide-dialog")) $("guide-dialog").close(); // tap outside to close
});

// Summary line on the "Call settings" box, e.g. "Coach on · 'Try instead' on".
function updateSettingsState() {
  const el = document.getElementById("settings-state");
  if (!el) return;
  const coach = document.querySelector(".coach-toggle")?.checked ?? true;
  const tips = document.querySelector(".tips-toggle")?.checked ?? true;
  el.textContent = coach ? `Coach on · "Try instead" ${tips ? "on" : "off"}` : "Coach off (everything comes with your debrief)";
}

// ---------- "Try instead" on/off ----------
// On by default. Remembered on this device. Suggestions always appear in the debrief.
let showTips = true;
try { showTips = localStorage.getItem("showTips") !== "off"; } catch { /* storage unavailable: keep default */ }
function applyTips() {
  document.body.classList.toggle("tips-off", !showTips);
  for (const box of document.querySelectorAll(".tips-toggle")) box.checked = showTips;
  updateSettingsState();
}
for (const box of document.querySelectorAll(".tips-toggle")) {
  box.addEventListener("change", () => {
    showTips = box.checked;
    try { localStorage.setItem("showTips", showTips ? "on" : "off"); } catch { /* fine */ }
    applyTips();
  });
}
applyTips();

// ---------- Coach on/off during the call ----------
// On by default. Off = the coach still reviews everything silently, and it all shows in the debrief.
let showCoach = true;
try { showCoach = localStorage.getItem("showCoach") !== "off"; } catch { /* keep default */ }
function applyCoach() {
  document.body.classList.toggle("coach-off", !showCoach);
  for (const box of document.querySelectorAll(".coach-toggle")) box.checked = showCoach;
  $("coach-btn").setAttribute("aria-pressed", String(showCoach));
  $("coach-label").textContent = showCoach ? "Coach on" : "Coach off";
  updateSettingsState();
}
function setCoach(on) {
  showCoach = on;
  try { localStorage.setItem("showCoach", on ? "on" : "off"); } catch { /* fine */ }
  applyCoach();
}
for (const box of document.querySelectorAll(".coach-toggle")) box.addEventListener("change", () => setCoach(box.checked));
$("coach-btn").addEventListener("click", () => setCoach(!showCoach));
applyCoach();

// ---------- What the learner looked at (for the debrief) ----------
// Which HR policies were opened, and when: before, during, or after the call.
let prepLog = { policies: {}, libraryBefore: false, libraryDuring: false, toolkitBefore: false, profileBefore: false };
queueMicrotask(updatePrepCards); // set the reminder text once the page is ready
function phase() {
  if (!$("call-screen").hidden) return "during";
  if (!$("debrief-screen").hidden) return "after";
  return "before";
}
function logPolicy(number) {
  const when = phase();
  if (when === "after") return;
  prepLog.policies[number] = prepLog.policies[number] === "before" ? "before" : when;
}

// Mark the preparation cards once they've been opened, and update the reminder.
function updatePrepCards() {
  const done = {
    profile: prepLog.profileBefore,
    policy: Object.keys(prepLog.policies).length > 0 || prepLog.libraryBefore,
    toolkit: prepLog.toolkitBefore,
  };
  for (const [key, isDone] of Object.entries(done)) {
    const card = document.querySelector(`.prep-card[data-guide="${key}"]`);
    card.classList.toggle("done", isDone);
    card.querySelector(".prep-status").textContent = isDone ? "✓ Reviewed" : "Open →";
  }
  const names = { profile: "Jordan's profile", policy: "the HR policies", toolkit: "the manager toolkit" };
  const missing = Object.keys(done).filter((k) => !done[k]).map((k) => names[k]);
  const r = $("prep-reminder");
  r.hidden = missing.length === 0;
  const list = missing.length > 1 ? `${missing.slice(0, -1).join(", ")} or ${missing.at(-1)}` : missing[0];
  r.textContent = `📋 Tip: you haven't opened ${list} yet.`;
}

function show(screen) {
  for (const id of ["start-screen", "call-screen", "debrief-screen"]) $(id).hidden = id !== screen;
  window.scrollTo(0, 0);
}

$("start-btn").addEventListener("click", () => {
  resetConversation();
  // Browsers only allow sound that starts from a click, so "unlock" it now.
  unlockAudio();
  show("call-screen");
  startedAt = Date.now();
  timerId = setInterval(updateTimer, 1000);
  updateTimer();
  setStatus(`Connected with ${name}. You start the conversation.`);
  // Show how to talk with Jordan at the start of every call (for now).
  // To show it only on someone's first call, set this to true.
  const HOWTO_FIRST_CALL_ONLY = false;
  let seenHowTo = false;
  try { seenHowTo = HOWTO_FIRST_CALL_ONLY && localStorage.getItem("seenHowTo") === "yes"; } catch { /* show it */ }
  if (!seenHowTo) {
    if (!SpeechRecognition) $("howto-mic").innerHTML = "<strong>Type your message</strong> in the box at the bottom.";
    setTimeout(() => $("howto-dialog").showModal(), 150);
  }
  $("message").focus();
});

function resetConversation() {
  transcript = [];
  coachNotes = [];
  coachRequests = [];
  busy = false;
  $("transcript").replaceChildren();
  $("coach-feed").replaceChildren($("coach-empty"));
  $("coach-empty").hidden = false;
  $("message").value = "";
  $("send-btn").disabled = false;
  $("mic-btn").disabled = false;
}

function updateTimer() {
  $("call-timer").textContent = formatTime(Date.now() - startedAt);
}
function formatTime(ms) {
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}
function setStatus(text) {
  $("stage-status").textContent = text;
}

// ---------- Talking to the server ----------
async function api(path, body) {
  const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status}).`);
  return data;
}

function toast(text) {
  const t = $("toast");
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.hidden = true), 5000);
}

// ---------- One turn of the conversation ----------
// The message box grows with the text, so long messages are easy to read and fix.
function fitMessageBox() {
  const box = $("message");
  box.style.height = "auto";
  box.style.height = `${Math.min(box.scrollHeight + 2, box.offsetHeight > 0 ? 9999 : 9999)}px`;
}
$("message").addEventListener("input", fitMessageBox);
// Enter sends; Shift+Enter starts a new line (on computers). Phones use the Send button.
$("message").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing && !/iP(hone|ad|od)|Android/.test(navigator.userAgent)) {
    e.preventDefault();
    $("composer").requestSubmit();
  }
});
// Text set by the mic also resizes the box.
const messageValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value");
Object.defineProperty($("message"), "value", {
  get() { return messageValue.get.call(this); },
  set(v) { messageValue.set.call(this, v); requestAnimationFrame(fitMessageBox); },
});

$("composer").addEventListener("submit", (e) => {
  e.preventDefault();
  if (recording) return stopRecording(true);
  if (transcribing) return;
  if (listening) {
    userStopped = true;
    recognition.stop(); // sending happens when the mic finishes
  }
  else sendTurn($("message").value);
});

function sendTurn(raw) {
  const text = raw.trim();
  if (!text || busy) return;
  $("message").value = "";
  stopSpeaking();

  transcript.push({ role: "manager", text });
  addBubble("manager", text);
  const turn = transcript.filter((t) => t.role === "manager").length;

  // The coach's card appears now, but the coach waits for Jordan's reply,
  // so it can see how the message actually landed.
  const note = addPendingNote(turn, text);
  coachNotes.push(note);

  // AI #1: Jordan replies, then AI #2 (the coach) reviews.
  getReply(note);
}

// AI #2: the coach reviews the manager's message together with Jordan's reply.
function runCoach(note) {
  if (!note || note.requested) return;
  note.requested = true;
  note.el.lastElementChild.textContent = "Coach is reviewing…";
  const req = api("/api/coach", { transcript: transcript.slice() })
    .then((fb) => fillNote(note, fb))
    .catch((err) => failNote(note, err.message));
  coachRequests.push(req);
}

async function getReply(note) {
  busy = true;
  $("send-btn").disabled = true;
  $("mic-btn").disabled = true;
  const typing = addBubble("employee", "", { typing: true });
  $("call-avatar").className = "avatar avatar-lg thinking";
  setStatus(`${name} is thinking…`);

  try {
    const { reply } = await api("/api/employee", { transcript });
    typing.remove();
    transcript.push({ role: "employee", text: reply });
    addBubble("employee", reply);
    setStatus("");
    $("call-avatar").className = "avatar avatar-lg";
    speak(reply);
    runCoach(note);
  } catch (err) {
    typing.remove();
    $("call-avatar").className = "avatar avatar-lg";
    setStatus("");
    addRetry(err.message, note);
  } finally {
    busy = false;
    $("send-btn").disabled = false;
    $("mic-btn").disabled = false;
  }
}

function addBubble(role, text, { typing = false } = {}) {
  const b = document.createElement("div");
  b.className = `bubble ${role}${typing ? " typing" : ""}`;
  const who = document.createElement("span");
  who.className = "who";
  who.textContent = role === "manager" ? "You" : name;
  b.append(who);
  if (typing) {
    const dots = document.createElement("span");
    dots.className = "dots";
    dots.innerHTML = "<span></span><span></span><span></span>";
    b.append(dots);
  } else {
    b.append(document.createTextNode(text));
  }
  $("transcript").append(b);
  b.scrollIntoView({ block: "end", behavior: "smooth" });
  return b;
}

function addRetry(message, note) {
  const b = document.createElement("div");
  b.className = "bubble employee typing";
  b.textContent = `${message} `;
  const btn = document.createElement("button");
  btn.className = "btn btn-ghost";
  btn.style.cssText = "color:#eef3f5;box-shadow:inset 0 0 0 1.5px #9db0ba;padding:4px 12px;margin-top:6px";
  btn.textContent = "Retry";
  btn.onclick = () => { b.remove(); getReply(note); };
  b.append(document.createElement("br"), btn);
  $("transcript").append(b);
  b.scrollIntoView({ block: "end" });
}

// ---------- Coach panel ----------
function addPendingNote(turn, said) {
  $("coach-empty").hidden = true;
  for (const n of $("coach-feed").querySelectorAll(".note")) n.classList.remove("latest");
  const el = document.createElement("article");
  el.className = "note pending latest";
  el.innerHTML = `<p class="note-said"></p><p>Coach will review once Jordan responds…</p>`;
  el.querySelector(".note-said").textContent = `“${said.length > 140 ? said.slice(0, 140) + "…" : said}”`;
  $("coach-feed").prepend(el);
  return { status: "pending", turn, said, el, scores: {} };
}

function fillNote(note, fb) {
  Object.assign(note, fb, { status: "done" });
  const el = note.el;
  el.classList.remove("pending");

  // A greeting at the start: no rating yet.
  if (fb.verdict === "Warm-up") {
    el.classList.add("warmup");
    el.innerHTML = `<div class="note-top"><span class="note-turn">You said</span><span class="chip Warm-up">Warm-up</span></div><p class="note-said"></p><p class="note-why">👋 Warm-up noted. Your coach will rate your opener together with what you say next.</p>`;
    el.querySelector(".note-said").textContent = `“${note.said}”`;
    return;
  }

  // The message after a warm-up is rated together with it, as the opener.
  const prev = coachNotes[coachNotes.indexOf(note) - 1];
  const isOpener = prev?.verdict === "Warm-up";
  if (isOpener && !note.combined) {
    note.combined = true;
    note.said = `${prev.said} … ${note.said}`;
  }
  el.innerHTML = `
    <div class="note-top"><span class="note-turn"></span><span class="chip"></span></div>
    <p class="note-said"></p>
    <p class="note-why"></p>`;
  el.querySelector(".note-turn").textContent = isOpener ? "Your opener" : "You said";
  const chip = el.querySelector(".chip");
  chip.textContent = fb.verdict;
  chip.classList.add(fb.verdict.split(" ")[0]);
  el.querySelector(".note-said").textContent = `“${note.said.length > 140 ? note.said.slice(0, 140) + "…" : note.said}”`;
  el.querySelector(".note-why").textContent = fb.why;
  // During the call, "Try instead" shows only for Needs work. Okay suggestions
  // are kept for the debrief ("Phrasings to practice").
  if (fb.tryInstead && fb.verdict === "Needs work") {
    const t = document.createElement("p");
    t.className = "note-try";
    t.innerHTML = "<strong>Try instead</strong>";
    t.append(document.createTextNode(`“${fb.tryInstead}”`));
    const saved = document.createElement("p");
    saved.className = "note-saved";
    saved.textContent = "💡 Suggestion saved for your debrief.";
    el.append(t, saved);
  } else if (fb.tryInstead) {
    const later = document.createElement("p");
    later.className = "note-later";
    later.textContent = "💡 A phrasing to practice is waiting in your debrief.";
    el.append(later);
  }
}

function failNote(note, message) {
  note.status = "error";
  note.el.classList.add("pending");
  note.el.lastElementChild.textContent = `Coach feedback isn't available for this one. (${message})`;
}

// ---------- Text-to-speech (Jordan's voice) ----------
let voice = null;
function pickVoice() {
  const voices = speechSynthesis.getVoices().filter((v) => v.lang?.startsWith("en"));
  const preferred = ["Google US English", "Samantha", "Microsoft Aria", "Microsoft Jenny", "Alex"];
  voice =
    preferred.map((p) => voices.find((v) => v.name.includes(p))).find(Boolean) ||
    voices.find((v) => v.lang === "en-US") ||
    voices[0] ||
    null;
}
if ("speechSynthesis" in window) {
  pickVoice();
  speechSynthesis.addEventListener?.("voiceschanged", pickVoice);
} else {
  $("voice-toggle").hidden = true;
}

// ---------- Natural voice (ElevenLabs, via /api/voice) ----------
// If it's set up on the server, Jordan speaks with a natural voice. If not,
// or if anything fails, the browser's built-in voice is used instead.
let naturalVoice = false;
fetch("/api/voice")
  .then((r) => (r.ok ? r.json() : { enabled: false }))
  .then((d) => (naturalVoice = Boolean(d.enabled)))
  .catch(() => {});
const player = new Audio();
let speakToken = 0;

// Phones only allow sound that starts from a tap, so unlock the player on "Start call".
function unlockAudio() {
  player.muted = true;
  player.src = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
  player.play().then(() => { player.pause(); player.muted = false; }).catch(() => { player.muted = false; });
  if ("speechSynthesis" in window) speechSynthesis.speak(new SpeechSynthesisUtterance(""));
}

async function speak(text) {
  if (!voiceOn) return;
  const token = ++speakToken;
  if (naturalVoice) {
    try {
      const res = await fetch("/api/voice", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
      if (!res.ok) throw new Error(`voice ${res.status}`);
      const blob = await res.blob();
      if (token !== speakToken || !voiceOn) return; // something else was said, or voice stopped, meanwhile
      const avatar = $("call-avatar");
      if (player.src.startsWith("blob:")) URL.revokeObjectURL(player.src);
      player.muted = false;
      player.src = URL.createObjectURL(blob);
      player.onplay = () => avatar.classList.add("speaking");
      player.onended = player.onpause = player.onerror = () => avatar.classList.remove("speaking");
      await player.play();
      return;
    } catch (err) {
      console.warn("Natural voice unavailable, using the built-in voice.", err);
      if (token !== speakToken) return;
    }
  }
  speakBuiltIn(text);
}

function speakBuiltIn(text) {
  if (!voiceOn || !("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  if (voice) u.voice = voice;
  u.rate = 1;
  const avatar = $("call-avatar");
  u.onstart = () => avatar.classList.add("speaking");
  u.onend = u.onerror = () => avatar.classList.remove("speaking");
  speechSynthesis.speak(u);
}
function stopSpeaking() {
  speakToken++;
  player.pause();
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  $("call-avatar").classList.remove("speaking");
}

$("voice-toggle").addEventListener("click", () => {
  voiceOn = !voiceOn;
  $("voice-toggle").setAttribute("aria-pressed", String(voiceOn));
  $("voice-label").textContent = voiceOn ? "Voice on" : "Voice off";
  if (!voiceOn) stopSpeaking();
});

// ---------- Speech-to-text (the learner's mic) ----------
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;
let listening = false;
let userStopped = false; // true only when the learner taps to finish (or the call ends)
let restarts = 0; // automatic restarts for the current message
let sessionStart = 0;
// iPhones and iPads: Safari's voice input is more reliable one phrase at a time.
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
function startListening() {
  sessionStart = Date.now();
  recognition.start();
}
let spokenSoFar = ""; // text from earlier listening sessions in this same message

if (!SpeechRecognition) {
  $("mic-btn").hidden = true;
  $("mic-note").hidden = false;
  $("mic-note").textContent = "Voice input isn't supported in this browser. Type instead, or use Chrome, Edge, or Safari.";
} else {
  recognition = new SpeechRecognition();
  recognition.lang = "en-US";
  recognition.interimResults = true;
  recognition.continuous = !isIOS;

  recognition.onresult = (e) => {
    let text = "";
    for (const r of e.results) text += r[0].transcript;
    $("message").value = (spokenSoFar ? spokenSoFar + " " : "") + text.trim();
    restarts = 0; // they're still talking, so keep listening as long as they need
  };
  recognition.onerror = (e) => {
    if (e.error === "not-allowed" || e.error === "service-not-allowed") {
      // Reset the mic button right away (some browsers never fire "end" here).
      userStopped = true;
      listening = false;
      $("mic-btn").setAttribute("aria-pressed", "false");
      $("message").placeholder = `Say something to ${name}…`;
      toast("Microphone access is blocked. Allow it in your browser or phone settings, or type instead.");
    } else if (e.error !== "no-speech" && e.error !== "aborted") {
      // Stop cleanly and point to something that works (phone keyboards have reliable dictation).
      userStopped = true;
      listening = false;
      $("mic-btn").setAttribute("aria-pressed", "false");
      $("message").placeholder = `Say something to ${name}…`;
      toast(
        isIOS || /Android/.test(navigator.userAgent)
          ? "The mic stopped. Tip: tap the text box and use your keyboard's 🎙️ dictation instead, then tap Send."
          : "The mic stopped. Tap it to try again, or type instead."
      );
    }
  };
  recognition.onend = () => {
    // The browser sometimes stops listening on its own after a pause.
    // Unless the learner tapped to finish, quietly keep listening.
    if (!userStopped && listening && !$("call-screen").hidden) {
      spokenSoFar = $("message").value.trim();
      if (restarts < 30) {
        restarts++;
        // If it stopped almost immediately, wait a moment before listening again,
        // so we don't restart so fast that speech gets missed.
        const quick = Date.now() - sessionStart < 1200;
        setTimeout(() => {
          if (!listening || userStopped || $("call-screen").hidden) return;
          try {
            startListening();
          } catch {
            stopListeningUI();
            toast("Voice input paused. Tap the mic to keep going, or type instead.");
          }
        }, quick ? 700 : 150);
        return;
      }
      stopListeningUI();
      toast("Voice input paused. Tap the mic to keep going, or type instead.");
      return; // don't send a half-finished message
    }
    listening = false;
    $("mic-btn").setAttribute("aria-pressed", "false");
    $("message").placeholder = `Say something to ${name}…`;
    if (!$("call-screen").hidden) sendTurn($("message").value);
  };

  $("mic-btn").addEventListener("click", () => {
    if (listening) {
      userStopped = true;
      return recognition.stop(); // stop and send
    }
    stopSpeaking(); // don't let the mic hear Jordan
    // Keep anything already in the box (for example, after a pause) and add to it.
    spokenSoFar = $("message").value.trim();
    userStopped = false;
    restarts = 0;
    try {
      startListening();
      listening = true;
      $("mic-btn").setAttribute("aria-pressed", "true");
      $("message").placeholder = "Listening… tap the mic again to send";
    } catch {
      /* already started */
    }
  });
}

function stopListeningUI() {
  listening = false;
  $("mic-btn").setAttribute("aria-pressed", "false");
  $("message").placeholder = `Say something to ${name}…`;
}

// ---------- Voice input via speech-to-text service (preferred) ----------
// Records the learner's voice and sends it to /api/transcribe. Much more
// reliable than browser listening, especially on iPhones. If the service is
// unavailable, the browser's built-in listening (above) is used instead.
let serverSTT = false;
let recording = false;
let transcribing = false;
let recorder = null;
let micStream = null;
let chunks = [];
let sendAfterStop = false;
const canRecord = Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);

if (canRecord) {
  fetch("/api/transcribe")
    .then((r) => (r.ok ? r.json() : { enabled: false }))
    .then((d) => {
      serverSTT = Boolean(d.enabled);
      if (serverSTT) {
        $("mic-btn").hidden = false;
        $("mic-note").hidden = true;
      }
    })
    .catch(() => {});
}

function pickMimeType() {
  for (const t of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"]) {
    if (MediaRecorder.isTypeSupported?.(t)) return t;
  }
  return "";
}

async function startRecording() {
  stopSpeaking(); // don't record Jordan
  try {
    micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch {
    toast("Microphone access is blocked. Allow it in your browser or phone settings, or type instead.");
    return;
  }
  const mimeType = pickMimeType();
  recorder = new MediaRecorder(micStream, mimeType ? { mimeType } : undefined);
  chunks = [];
  recorder.ondataavailable = (e) => e.data && e.data.size && chunks.push(e.data);
  recorder.onstop = onRecordingStopped;
  recorder.start();
  recording = true;
  $("mic-btn").setAttribute("aria-pressed", "true");
  $("message").placeholder = "Recording… tap the mic again (or Send) when you're done";
}

function stopRecording(send) {
  if (!recording) return;
  sendAfterStop = send;
  recording = false;
  $("mic-btn").setAttribute("aria-pressed", "false");
  try { recorder.stop(); } catch { onRecordingStopped(); }
}

async function onRecordingStopped() {
  micStream?.getTracks().forEach((t) => t.stop());
  micStream = null;
  $("message").placeholder = `Say something to ${name}…`;
  if (!sendAfterStop || $("call-screen").hidden) return;
  const blob = new Blob(chunks, { type: recorder?.mimeType || "audio/webm" });
  if (!blob.size) return toast("I didn't catch anything. Tap the mic and try again.");

  transcribing = true;
  $("mic-btn").disabled = true;
  $("send-btn").disabled = true;
  $("message").placeholder = "Turning your words into text…";
  try {
    const audio = await new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result).split(",")[1] || "");
      fr.onerror = reject;
      fr.readAsDataURL(blob);
    });
    const res = await fetch("/api/transcribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ audio, type: blob.type }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (data.code === "no_permission" || data.code === "not_setup") serverSTT = false; // use browser listening from now on
      throw new Error(data.error || "Speech-to-text failed");
    }
    const typed = $("message").value.trim();
    const text = [typed, data.text].filter(Boolean).join(" ").trim();
    if (!text) {
      toast("I didn't catch that. Tap the mic and try again, or type instead.");
      return;
    }
    $("message").value = "";
    sendTurn(text);
  } catch (err) {
    console.warn(err);
    toast("Sorry, I couldn't hear that clearly. Please try again, or type instead.");
  } finally {
    transcribing = false;
    $("mic-btn").disabled = false;
    $("send-btn").disabled = false;
    $("message").placeholder = `Say something to ${name}…`;
  }
}

// Runs before the browser-listening handler; takes over when the service is available.
$("composer").addEventListener(
  "click",
  (e) => {
    if (!e.target.closest("#mic-btn")) return;
    if (!serverSTT || !canRecord) return; // fall back to browser listening
    e.stopPropagation();
    if (transcribing || busy) return;
    if (recording) stopRecording(true);
    else startRecording();
  },
  { capture: true }
);

// ---------- End call and debrief ----------
// Ask before ending, so one accidental tap doesn't end the conversation.
$("end-btn").addEventListener("click", () => {
  const managerTurns = transcript.filter((t) => t.role === "manager").length;
  if (managerTurns === 0) return endCall();
  $("confirm-dialog").showModal();
});
// "Want tips while you talk?" Each answer sets the coach and closes the pop-up.
for (const btn of document.querySelectorAll("#howto-dialog [data-tips]")) {
  btn.addEventListener("click", () => {
    setCoach(btn.dataset.tips === "on");
    $("howto-dialog").close();
    try { localStorage.setItem("seenHowTo", "yes"); } catch { /* fine */ }
    $("message").focus();
  });
}
// Closing the pop-up any other way (for example Escape) keeps the current setting.
$("howto-dialog").addEventListener("cancel", () => {
  try { localStorage.setItem("seenHowTo", "yes"); } catch { /* fine */ }
});
$("confirm-keep").addEventListener("click", () => $("confirm-dialog").close());
$("confirm-end").addEventListener("click", () => {
  $("confirm-dialog").close();
  endCall();
});

function endCall() {
  if (recording) stopRecording(false);
  if (listening) {
    userStopped = true;
    recognition.abort();
  }
  stopSpeaking();
  clearInterval(timerId);
  const managerTurns = transcript.filter((t) => t.role === "manager").length;
  if (managerTurns === 0) {
    show("start-screen");
    return;
  }
  const lastEmployeePending = busy;
  if (lastEmployeePending) toast(`Ending the call before ${name} replied.`);
  // Anything the coach hasn't reviewed yet (Jordan never replied) gets reviewed now.
  for (const n of coachNotes) runCoach(n);
  show("debrief-screen");
  loadDebrief();
}

let durationText = "";
async function loadDebrief() {
  durationText = formatTime(Date.now() - startedAt);
  $("debrief-loading").hidden = false;
  $("debrief-error").hidden = true;
  $("debrief-body").hidden = true;

  await Promise.allSettled(coachRequests); // make sure every turn has its scores
  try {
    const data = await api("/api/debrief", {
      transcript,
      turnScores: coachNotes.map((n) => n.scores || {}),
      policyUse: policyUse(),
    });
    renderDebrief(data);
  } catch (err) {
    $("debrief-loading").hidden = true;
    $("debrief-error").hidden = false;
    $("debrief-error-text").textContent = err.message;
  }
}
$("debrief-retry").addEventListener("click", loadDebrief);

let lastDebrief = null;

function renderDebrief(d) {
  lastDebrief = d;
  $("debrief-loading").hidden = true;
  $("debrief-body").hidden = false;

  const turns = coachNotes.length;
  $("debrief-meta").textContent = `${durationText} · you spoke ${turns} time${turns === 1 ? "" : "s"}`;
  $("debrief-overall").textContent = d.overall;

  setOutcome(
    "outcome-issue",
    d.uncoveredRealIssue ? "yes" : "no",
    d.uncoveredRealIssue ? "Yes" : "Not yet",
    d.realIssueNote
  );
  const planState = d.planAgreed && d.followUpAgreed ? "yes" : d.planAgreed ? "partial" : "no";
  setOutcome(
    "outcome-plan",
    planState,
    { yes: "Yes", partial: "Plan, but no follow-up", no: "Not yet" }[planState],
    d.planNote
  );

  // Policy: Yes / Mostly / Not yet. (Older debriefs used a true/false field.)
  const policy = d.policyResult || (d.policyAligned ? "yes" : "no");
  setOutcome(
    "outcome-policy",
    policy === "yes" ? "yes" : policy === "mostly" ? "partial" : "no",
    { yes: "Yes", mostly: "Mostly", no: "Not yet" }[policy],
    d.policyNote
  );
  // Which policies they actually opened (counted by the app, not the AI).
  const policyBox = $("outcome-policy").querySelector(".outcome-note").parentElement;
  policyBox.querySelector(".policy-check")?.remove();
  const check = document.createElement("p");
  check.className = "policy-check";
  check.textContent = policyUseText(policyUse());
  policyBox.append(check);

  // No reveal: if the real issue wasn't uncovered, encourage another try.
  $("try-again").hidden = Boolean(d.uncoveredRealIssue);

  fillList("debrief-strengths", d.strengths);

  // Every "Try instead" from the call, whether or not it was shown during it.
  // "Try instead" lives inside the conversation review (with its context).
  // This line points to it and opens it.
  const tryCount = coachNotes.filter((n) => n.tryInstead).length;
  $("tries-link").hidden = tryCount === 0;
  $("tries-link").textContent = `💡 ${tryCount} phrasing${tryCount === 1 ? "" : "s"} to practice. See ${tryCount === 1 ? "it" : "them"} in your conversation below.`;
  fillList("debrief-growth", d.growthAreas);

  // Skill averages from the coach's hidden per-turn scores.
  // Tap a skill to see why: the coach's one-line reason, and each scored moment.
  const skills = $("debrief-skills");
  skills.replaceChildren();
  for (const [key, label] of Object.entries(SKILLS)) {
    const scored = coachNotes.filter((n) => typeof n.scores?.[key] === "number");
    const vals = scored.map((n) => n.scores[key]);
    const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    const row = document.createElement(avg === null ? "div" : "summary");
    row.className = `skill${avg === null ? " untouched" : ""}`;
    row.innerHTML = `<span class="skill-name"></span><div class="skill-bar"><div class="skill-fill"></div></div><span class="skill-num"></span>`;
    row.querySelector(".skill-name").textContent = label;
    row.querySelector(".skill-fill").style.width = avg === null ? "0" : `${(avg / 5) * 100}%`;
    row.querySelector(".skill-num").textContent = avg === null ? "—" : avg.toFixed(1);
    if (avg === null) {
      row.title = "Not used in this conversation";
      skills.append(row);
      continue;
    }
    const details = document.createElement("details");
    details.className = "skill-detail";
    const body = document.createElement("div");
    body.className = "skill-why";
    const reason = d.skillReasons?.[key];
    if (reason) {
      const p = document.createElement("p");
      p.textContent = reason;
      body.append(p);
    }
    const ul = document.createElement("ul");
    for (const n of scored) {
      const li = document.createElement("li");
      const num = document.createElement("span");
      num.className = `moment-score s${n.scores[key]}`;
      num.textContent = n.scores[key];
      const said = document.createElement("span");
      said.textContent = `“${n.said.length > 120 ? n.said.slice(0, 120) + "…" : n.said}”`;
      li.append(num, said);
      ul.append(li);
    }
    body.append(ul);
    details.append(row, body);
    skills.append(details);
  }

  // Full transcript with the coach's verdict beside each of your turns.
  const review = $("debrief-transcript");
  review.replaceChildren();
  let turn = 0;
  for (const t of transcript) {
    const line = document.createElement("div");
    line.className = "review-line";
    const who = document.createElement("div");
    who.className = "review-who";
    if (t.role === "manager") {
      const note = coachNotes[turn++];
      who.textContent = "You";
      if (note?.verdict) {
        const chip = document.createElement("span");
        chip.className = `chip ${note.verdict.split(" ")[0]}`;
        chip.textContent = note.verdict;
        who.append(chip);
      }
    } else {
      who.textContent = name;
    }
    const p = document.createElement("p");
    p.textContent = t.text;
    line.append(who, p);
    // The coach's note for this turn, under what you said.
    const note = t.role === "manager" ? coachNotes[turn - 1] : null;
    if (note?.why) {
      const c = document.createElement("p");
      c.className = "review-coach";
      c.innerHTML = "<strong>Why: </strong>";
      c.append(document.createTextNode(note.why));
      line.append(c);
    }
    if (note?.tryInstead) {
      const tip = document.createElement("p");
      tip.className = "try-new review-try";
      tip.innerHTML = "<strong>Try instead: </strong>";
      tip.append(document.createTextNode(`“${note.tryInstead}”`));
      line.append(tip);
    }
    review.append(line);
  }
}

function setOutcome(id, state, value, note) {
  const el = $(id);
  el.className = `outcome ${state}`;
  el.querySelector(".outcome-value").textContent = value;
  el.querySelector(".outcome-note").textContent = note || "";
}
function fillList(id, items = []) {
  const ul = $(id);
  ul.replaceChildren();
  for (const item of items) {
    const li = document.createElement("li");
    li.textContent = item;
    ul.append(li);
  }
}

$("try-again-btn").addEventListener("click", () => $("again-btn").click());
$("tries-link").addEventListener("click", () => {
  const review = $("debrief-transcript").parentElement;
  review.open = true;
  const first = review.querySelector(".review-try");
  (first || review).scrollIntoView({ behavior: "smooth", block: "center" });
});
$("again-btn").addEventListener("click", () => {
  prepLog = { policies: {}, libraryBefore: false, libraryDuring: false, toolkitBefore: false, profileBefore: false };
  updatePrepCards();
  show("start-screen");
});

// A plain summary of which policies were opened, and when.
function policyUse() {
  const before = Object.keys(prepLog.policies).filter((k) => prepLog.policies[k] === "before");
  const during = Object.keys(prepLog.policies).filter((k) => prepLog.policies[k] === "during");
  return { before, during, toolkitBefore: prepLog.toolkitBefore };
}
function policyUseText(u) {
  const parts = [];
  if (u.before.length) parts.push(`${u.before.join(", ")} before the call`);
  if (u.during.length) parts.push(`${u.during.join(", ")} during the call`);
  return parts.length ? `📋 Policies you opened: ${parts.join("; ")}.` : "📋 You didn't open any HR policies.";
}
$("print-btn").addEventListener("click", () => window.print());

// Show the full conversation in the PDF, then put things back afterwards.
let reviewWasOpen = false;
window.addEventListener("beforeprint", () => {
  reviewWasOpen = $("debrief-transcript").parentElement.open;
  $("debrief-transcript").parentElement.open = true;
  for (const d of document.querySelectorAll(".skill-detail")) d.open = true;
});
window.addEventListener("afterprint", () => {
  $("debrief-transcript").parentElement.open = reviewWasOpen;
});

// ---------- Download the transcript as a text file ----------
$("download-btn").addEventListener("click", () => {
  const text = buildTranscript(lastDebrief);
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `hard-conversation-${name.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.txt`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

function buildTranscript(d) {
  const line = "=".repeat(60);
  const out = [
    "HARD CONVERSATIONS SIMULATOR: PRACTICE TRANSCRIPT",
    line,
    `Scenario: ${SCENARIO.title}`,
    SCENARIO.summary,
    `Date: ${new Date().toLocaleString()}`,
    `Length: ${durationText}, you spoke ${coachNotes.length} times`,
    "",
    "CONVERSATION",
    line,
  ];

  let turn = 0;
  for (const t of transcript) {
    if (t.role === "manager") {
      const note = coachNotes[turn++];
      out.push("", `YOU: ${t.text}`);
      if (note?.verdict) {
        out.push(`   Coach: ${note.verdict}. ${note.why}`);
      }
    } else {
      out.push("", `${name.toUpperCase()}: ${t.text}`);
    }
  }

  if (d) {
    const yesNo = (v) => (v ? "Yes" : "Not yet");
    out.push(
      "",
      "",
      "DEBRIEF",
      line,
      d.overall,
      "",
      `Uncovered the real issue: ${d.uncoveredRealIssue ? "Yes" : "Not yet"}`,
      `   ${d.realIssueNote}`,
      ...(d.uncoveredRealIssue ? [] : ["   Jordan didn't share what's really going on this time. We highly recommend practicing again with a different approach."]),
      `Agreed a plan: ${yesNo(d.planAgreed)} · Follow-up agreed: ${yesNo(d.followUpAgreed)}`,
      `   ${d.planNote}`,
      `Followed company policy: ${{ yes: "Yes", mostly: "Mostly", no: "Not yet" }[d.policyResult || (d.policyAligned ? "yes" : "no")]}`,
      `   ${d.policyNote || ""}`,
      `   ${policyUseText(policyUse()).replace("📋 ", "")}`,
      "",
      "What you did well:",
      ...(d.strengths || []).map((s) => `  - ${s}`),
      "",
      "Where to grow:",
      ...(d.growthAreas || []).map((s) => `  - ${s}`),
      "",
      "Skill scores (average, 1-5):"
    );
    for (const [key, label] of Object.entries(SKILLS)) {
      const vals = coachNotes.map((n) => n.scores?.[key]).filter((v) => typeof v === "number");
      const avg = vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : "not used";
      out.push(`  - ${label}: ${avg}`);
      if (d.skillReasons?.[key]) out.push(`      ${d.skillReasons[key]}`);
    }
    const tries = coachNotes.filter((n) => n.tryInstead);
    if (tries.length) {
      out.push("", "Try instead: phrasings to practice:");
      for (const n of tries) out.push(`  - You said: "${n.said}"`, ...(n.why ? [`    Why: ${n.why}`] : []), `    Try instead: "${n.tryInstead}"`);
    }
  }
  return out.join("\n") + "\n";
}
