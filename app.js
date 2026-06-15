const presets = {
  focus: [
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
  remainingSeconds: 30 * 60,
  totalSeconds: 30 * 60,
  elapsedSeconds: 0,
  running: false,
  endTime: null,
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
  display.textContent = formatClock(state.remainingSeconds);
  document.title = state.running ? `${formatClock(state.remainingSeconds)} · ${state.mode === "focus" ? "Focus" : "Rest"}` : "Timewell — Focus Timer";
  const progress = state.totalSeconds ? (state.elapsedSeconds / state.totalSeconds) * 100 : 0;
  progressBar.style.width = `${Math.min(progress, 100)}%`;
  startButton.innerHTML = state.running
    ? "<span>Pause</span><span class='play-icon'>Ⅱ</span>"
    : `<span>${state.elapsedSeconds ? "Continue" : `Start ${state.mode}`}</span><span class="play-icon">▶</span>`;
  statusText.textContent = state.running
    ? (state.mode === "focus" ? "Focus in progress" : "Resting in progress")
    : (state.elapsedSeconds ? "Paused — your time is held" : "Ready when you are");
}

function selectDuration(minutes) {
  if ((state.running || state.elapsedSeconds > 0) && !confirm("Change duration and reset the current timer?")) return;
  stopInterval();
  state.selectedMinutes[state.mode] = minutes;
  state.totalSeconds = minutes * 60;
  state.remainingSeconds = state.totalSeconds;
  state.elapsedSeconds = 0;
  renderPresets();
  renderTimer();
}

function switchMode(mode) {
  if (mode === state.mode) return;
  if ((state.running || state.elapsedSeconds > 0) && !confirm("Switch modes and reset the current timer?")) return;
  stopInterval();
  state.mode = mode;
  state.totalSeconds = state.selectedMinutes[mode] * 60;
  state.remainingSeconds = state.totalSeconds;
  state.elapsedSeconds = 0;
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
  if (state.running) {
    pauseTimer();
    return;
  }
  playSound("start");
  state.running = true;
  state.endTime = Date.now() + state.remainingSeconds * 1000;
  state.interval = setInterval(tick, 250);
  renderTimer();
}

function pauseTimer() {
  syncTime();
  stopInterval();
  renderTimer();
}

function stopInterval() {
  clearInterval(state.interval);
  state.interval = null;
  state.running = false;
  state.endTime = null;
}

function syncTime() {
  if (!state.running) return;
  state.remainingSeconds = Math.max(0, Math.ceil((state.endTime - Date.now()) / 1000));
  state.elapsedSeconds = state.totalSeconds - state.remainingSeconds;
}

function tick() {
  syncTime();
  renderTimer();
  if (state.remainingSeconds <= 0) completeTimer();
}

function resetTimer() {
  stopInterval();
  state.remainingSeconds = state.totalSeconds;
  state.elapsedSeconds = 0;
  renderTimer();
  showToast("Timer reset");
}

function completeTimer() {
  stopInterval();
  state.remainingSeconds = 0;
  state.elapsedSeconds = state.totalSeconds;
  playSound("complete");
  addLog(state.totalSeconds, true);
  renderTimer();
  showToast(`${state.mode === "focus" ? "Focus" : "Rest"} session complete`);
}

function stopAndLog() {
  syncTime();
  if (state.elapsedSeconds < 30) {
    showToast("Let the timer run a little longer first");
    return;
  }
  const elapsed = state.elapsedSeconds;
  stopInterval();
  addLog(elapsed, false);
  state.remainingSeconds = state.totalSeconds;
  state.elapsedSeconds = 0;
  renderTimer();
  showToast(`${formatDuration(elapsed)} added to your log`);
}

function addLog(seconds, completed) {
  state.logs.unshift({
    id: Date.now(),
    date: new Date().toISOString().slice(0, 10),
    time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    activity: activityInput.value.trim() || (state.mode === "focus" ? "Untitled focus" : "Rest"),
    mode: state.mode,
    seconds,
    completed
  });
  saveLogs();
  renderLog();
}

function saveLogs() {
  localStorage.setItem("timewell-logs", JSON.stringify(state.logs));
}

function renderLog() {
  const today = new Date().toISOString().slice(0, 10);
  const todayLogs = state.logs.filter(log => log.date === today);
  $("#totalTime").textContent = formatDuration(todayLogs.reduce((sum, log) => sum + log.seconds, 0));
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
  state.logs = state.logs.filter(log => log.id !== Number(button.dataset.id));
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
  if (document.visibilityState === "visible" && state.running) tick();
});

soundToggle.classList.toggle("muted", !state.soundOn);
renderPresets();
renderTimer();
renderLog();
