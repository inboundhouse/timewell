const presets = {
  focus: [
    { label: "15 min", minutes: 15 },
    { label: "30 min", minutes: 30 },
    { label: "45 min", minutes: 45 },
    { label: "1 hr 30", minutes: 90 }
  ],
  rest: [
    { label: "15 min", minutes: 15 },
    { label: "30 min", minutes: 30 },
    { label: "1 hour", minutes: 60 }
  ]
};

const state = {
  mode: "focus",
  selectedMinutes: { focus: 30, rest: 15 },
  timers: {
    focus: { remainingSeconds: 30 * 60, totalSeconds: 30 * 60, elapsedSeconds: 0, running: false, endTime: null },
    rest: { remainingSeconds: 15 * 60, totalSeconds: 15 * 60, elapsedSeconds: 0, running: false, endTime: null }
  },
  interval: null,
  soundOn: localStorage.getItem("timewell-sound") !== "off",
  logs: JSON.parse(localStorage.getItem("timewell-logs") || "[]")
};

const $ = (selector) => document.querySelector(selector);
const display = $("#timerDisplay");
const statusText = $("#timerStatus");
const startButton = $("#startButton");
const progressBar = $("#progressBar");
const activityInput = $("#activityInput");
const soundToggle = $("#soundToggle");
const timer = () => state.timers[state.mode];

function formatClock(seconds) {
  const mins = Math.floor(Math.max(seconds, 0) / 60);
  const secs = Math.max(seconds, 0) % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatDuration(seconds) {
  if (seconds <= 0) return "0m";
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder ? `${hours}h ${remainder}m` : `${hours}h`;
}

function renderPresets() {
  $("#presetRow").innerHTML = presets[state.mode].map(item => `
    <button class="preset ${item.minutes === state.selectedMinutes[state.mode] ? "active" : ""}" data-minutes="${item.minutes}" type="button">${item.label}</button>
  `).join("");
}

function renderTimer() {
  const current = timer();
  display.textContent = formatClock(current.remainingSeconds);
  document.title = current.running ? `${formatClock(current.remainingSeconds)} · ${state.mode === "focus" ? "Focus" : "Rest"}` : "Timewell — Focus Timer";
  const progress = current.totalSeconds ? (current.elapsedSeconds / current.totalSeconds) * 100 : 0;
  progressBar.style.width = `${Math.min(progress, 100)}%`;
  startButton.innerHTML = current.running
    ? "<span>Pause</span><span class='play-icon'>Ⅱ</span>"
    : `<span>${current.elapsedSeconds ? "Continue" : `Start ${state.mode}`}</span><span class="play-icon">▶</span>`;
  statusText.textContent = current.running
    ? (state.mode === "focus" ? "Focus in progress" : "Resting in progress")
    : (current.elapsedSeconds ? "Paused — your time is held" : "Ready when you are");
}

function selectDuration(minutes) {
  const current = timer();
  if ((current.running || current.elapsedSeconds > 0) && !confirm("Change duration and reset this timer?")) return;
  stopInterval();
  state.selectedMinutes[state.mode] = minutes;
  current.totalSeconds = minutes * 60;
  current.remainingSeconds = current.totalSeconds;
  current.elapsedSeconds = 0;
  renderPresets();
  renderTimer();
}

function switchMode(mode) {
  if (mode === state.mode) return;
  syncTime();
  stopInterval();
  state.mode = mode;
  document.body.classList.toggle("rest-mode", mode === "rest");
  document.querySelectorAll(".mode-button").forEach(button => {
    const active = button.dataset.mode === mode;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", active);
  });
  renderPresets();
  renderTimer();
}

function startTimer() {
  const current = timer();
  if (current.running) {
    pauseTimer();
    return;
  }
  playSound("start");
  current.running = true;
  current.endTime = Date.now() + current.remainingSeconds * 1000;
  state.interval = setInterval(tick, 250);
  renderTimer();
}

function pauseTimer() {
  syncTime();
  stopInterval();
  renderTimer();
}

function stopInterval() {
  const current = timer();
  clearInterval(state.interval);
  state.interval = null;
  current.running = false;
  current.endTime = null;
}

function syncTime() {
  const current = timer();
  if (!current.running) return;
  current.remainingSeconds = Math.max(0, Math.ceil((current.endTime - Date.now()) / 1000));
  current.elapsedSeconds = current.totalSeconds - current.remainingSeconds;
}

function tick() {
  syncTime();
  renderTimer();
  if (timer().remainingSeconds <= 0) completeTimer();
}

function resetTimer() {
  const current = timer();
  stopInterval();
  current.remainingSeconds = current.totalSeconds;
  current.elapsedSeconds = 0;
  renderTimer();
  showToast("Timer reset");
}

function completeTimer() {
  const current = timer();
  stopInterval();
  const completedSeconds = current.totalSeconds;
  playSound("complete");
  addLog(completedSeconds, true);
  current.remainingSeconds = current.totalSeconds;
  current.elapsedSeconds = 0;
  renderTimer();
  showToast(`${state.mode === "focus" ? "Focus" : "Rest"} session complete`);
}

function stopAndLog() {
  const current = timer();
  syncTime();
  if (current.elapsedSeconds < 30) {
    showToast("Let the timer run a little longer first");
    return;
  }
  const elapsed = current.elapsedSeconds;
  stopInterval();
  addLog(elapsed, false);
  current.remainingSeconds = current.totalSeconds;
  current.elapsedSeconds = 0;
  renderTimer();
  showToast(`${formatDuration(elapsed)} added to your log`);
}

function addLog(seconds, completed) {
  addLogEntry({
    id: createLogId(),
    date: new Date().toISOString().slice(0, 10),
    time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    activity: activityInput.value.trim() || (state.mode === "focus" ? "Untitled focus" : "Rest"),
    mode: state.mode,
    seconds,
    completed
  });
}

function addLogEntry(entry) {
  state.logs.unshift(entry);
  saveLogs();
  renderLog();
}

function addManualLog() {
  const activity = $("#manualActivity").value.trim();
  const minutes = Number($("#manualMinutes").value);
  const mode = $("#manualMode").value;
  if (!activity || !Number.isFinite(minutes) || minutes < 1) return;
  addLogEntry({
    id: createLogId(),
    date: new Date().toISOString().slice(0, 10),
    time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    activity,
    mode,
    seconds: minutes * 60,
    completed: false,
    manual: true
  });
  $("#manualLogForm").reset();
  $("#manualMinutes").value = 30;
  showToast(`${formatDuration(minutes * 60)} manually added`);
}

function createLogId() {
  return window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function saveReceipt() {
  const today = new Date().toISOString().slice(0, 10);
  const todayLogs = state.logs.filter(log => log.date === today).reverse();
  if (!todayLogs.length) {
    showToast("There’s no time to save yet");
    return;
  }
  const total = todayLogs.reduce((sum, log) => sum + log.seconds, 0);
  const focusTotal = todayLogs.filter(log => log.mode === "focus").reduce((sum, log) => sum + log.seconds, 0);
  const restTotal = todayLogs.filter(log => log.mode === "rest").reduce((sum, log) => sum + log.seconds, 0);
  const lines = [
    "TIMEWELL — DAILY TIME RECEIPT",
    new Date().toLocaleDateString([], { weekday: "long", year: "numeric", month: "long", day: "numeric" }),
    "================================",
    "",
    ...todayLogs.map(log => `${log.time}  ${log.mode.toUpperCase().padEnd(5)}  ${formatDuration(log.seconds).padStart(7)}  ${log.activity}${log.manual ? " (manual)" : ""}`),
    "",
    "--------------------------------",
    `TOTAL LOGGED: ${formatDuration(total)}`,
    `FOCUS TIME:   ${formatDuration(focusTotal)}`,
    `REST TIME:    ${formatDuration(restTotal)}`,
    "",
    "Made with Timewell"
  ];
  const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `timewell-receipt-${today}.txt`;
  link.click();
  URL.revokeObjectURL(url);
  showToast("Today’s receipt saved");
}

function saveLogs() {
  localStorage.setItem("timewell-logs", JSON.stringify(state.logs));
}

function renderLog() {
  const today = new Date().toISOString().slice(0, 10);
  const todayLogs = state.logs.filter(log => log.date === today);
  const totalSeconds = todayLogs.reduce((sum, log) => sum + log.seconds, 0);
  const focusSeconds = todayLogs.filter(log => log.mode === "focus").reduce((sum, log) => sum + log.seconds, 0);
  const restSeconds = todayLogs.filter(log => log.mode === "rest").reduce((sum, log) => sum + log.seconds, 0);
  $("#totalTime").textContent = formatDuration(totalSeconds);
  $("#focusTime").textContent = formatDuration(focusSeconds);
  $("#restTime").textContent = formatDuration(restSeconds);
  $("#sessionCount").textContent = `Total · ${todayLogs.length} ${todayLogs.length === 1 ? "session" : "sessions"}`;
  if (!todayLogs.length) {
    $("#logList").innerHTML = $("#emptyLogTemplate").innerHTML;
    return;
  }
  $("#logList").innerHTML = todayLogs.map(log => `
    <article class="log-entry ${log.mode}">
      <span class="log-dot"></span>
      <div class="log-copy">
        <strong>${escapeHtml(log.activity)}</strong>
        <span>${log.time} · ${log.mode}${log.completed ? " · complete" : ""}</span>
      </div>
      <span class="log-duration">${formatDuration(log.seconds)}</span>
      <button class="delete-log" data-id="${log.id}" aria-label="Delete log entry" type="button">×</button>
    </article>
  `).join("");
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[char]);
}

function playSound(type) {
  if (!state.soundOn) return;
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return;
  const audio = new AudioContext();
  const notes = type === "complete" ? [523.25, 659.25, 783.99] : [440, 587.33];
  notes.forEach((frequency, index) => {
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0, audio.currentTime + index * 0.13);
    gain.gain.linearRampToValueAtTime(0.12, audio.currentTime + index * 0.13 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + index * 0.13 + 0.3);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(audio.currentTime + index * 0.13);
    oscillator.stop(audio.currentTime + index * 0.13 + 0.32);
  });
  setTimeout(() => audio.close(), 1000);
}

let toastTimeout;
function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => toast.classList.remove("show"), 2300);
}

$("#presetRow").addEventListener("click", event => {
  const button = event.target.closest(".preset");
  if (button) selectDuration(Number(button.dataset.minutes));
});
document.querySelectorAll(".mode-button").forEach(button => button.addEventListener("click", () => switchMode(button.dataset.mode)));
startButton.addEventListener("click", startTimer);
$("#resetButton").addEventListener("click", resetTimer);
$("#logButton").addEventListener("click", stopAndLog);
soundToggle.addEventListener("click", () => {
  state.soundOn = !state.soundOn;
  localStorage.setItem("timewell-sound", state.soundOn ? "on" : "off");
  soundToggle.classList.toggle("muted", !state.soundOn);
  showToast(state.soundOn ? "Sounds on" : "Sounds off");
});
$("#logList").addEventListener("click", event => {
  const button = event.target.closest(".delete-log");
  if (!button) return;
  state.logs = state.logs.filter(log => String(log.id) !== button.dataset.id);
  saveLogs();
  renderLog();
});
$("#clearLog").addEventListener("click", () => {
  const today = new Date().toISOString().slice(0, 10);
  if (!state.logs.some(log => log.date === today) || !confirm("Clear today's time log?")) return;
  state.logs = state.logs.filter(log => log.date !== today);
  saveLogs();
  renderLog();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && timer().running) tick();
});
$("#manualLogButton").addEventListener("click", () => $("#manualDialog").showModal());
$("#manualDialogClose").addEventListener("click", () => $("#manualDialog").close());
$("#manualDialog").addEventListener("click", event => {
  if (event.target === $("#manualDialog")) $("#manualDialog").close();
});
$("#manualLogForm").addEventListener("submit", event => {
  addManualLog();
});
$("#saveReceiptButton").addEventListener("click", saveReceipt);

soundToggle.classList.toggle("muted", !state.soundOn);
renderPresets();
renderTimer();
renderLog();
