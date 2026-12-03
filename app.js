import { firebaseConfig } from './firebase.js';

// ===== ЗВУКИ =====
const AudioCtx = window.AudioContext || window.webkitAudioContext;
let audioCtx = null;
function initAudio() { if (!audioCtx) audioCtx = new AudioCtx(); }
function playTone(freq, duration, volume = 0.1, type = "sine") {
  initAudio();
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(volume, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + duration);
}
function soundMessage() { playTone(800, 0.08, 0.05); setTimeout(() => playTone(1200, 0.1, 0.04), 60); }
function soundVoiceJoin() { playTone(600, 0.1, 0.08); setTimeout(() => playTone(900, 0.1, 0.08), 100); setTimeout(() => playTone(1200, 0.15, 0.06), 200); }

// ===== FIREBASE SDK =====
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getDatabase, ref, push, onValue, set, remove, onDisconnect, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

// ===== СОСТОЯНИЕ =====
let profile = { name: "Alpha", status: "Online", color: "#5865f2" };
let currentChannel = "general";
let currentVoice = null;
let isMuted = false;
let myUserId = "user_" + Math.random().toString(36).substring(2, 9); // рандомный ID

// ===== ЭКРАН ВХОДА =====
const loginScreen = document.getElementById("login-screen");
const appEl = document.getElementById("app");
const loginName = document.getElementById("login-name");
const loginBtn = document.getElementById("login-btn");

loginBtn.addEventListener("click", async () => {
  const name = loginName.value.trim();
  if (!name) return;
  profile.name = name;
  
  loginBtn.textContent = "Загрузка...";
  loginBtn.disabled = true;

  try {
    // Сразу пишем в базу без авторизации
    await set(ref(db, `users/${myUserId}`), {
      name: profile.name,
      status: profile.status,
      color: profile.color
    });

    // Переключаем экраны
    loginScreen.style.display = "none";
    appEl.style.display = "flex";
    
    // Запускаем интерфейс
    applyProfile();
    loadChat();
    loadMembers();
    loadVoice("general");
    loadVoice("chill");
    setupPresence();
    
    document.getElementById("chat-input").focus();
  } catch (e) {
    console.error("Ошибка записи в базу:", e);
    alert("Ошибка подключения к базе. Проверь, создана ли база и стоят ли правила .read/.write = true.");
    loginBtn.textContent = "Войти";
    loginBtn.disabled = false;
  }
});

// ===== ПРИСУТСТВИЕ =====
function setupPresence() {
  const userRef = ref(db, `users/${myUserId}`);
  onDisconnect(userRef).remove();
  onDisconnect(ref(db, `voice/${currentVoice}/users/${myUserId}`)).remove();
}

// ===== ЧАТ =====
const messagesEl = document.getElementById("messages");

function loadChat() {
  const chatRef = ref(db, `chats/${currentChannel}`);
  onValue(chatRef, (snap) => {
    renderMessages(snap.val() || {});
  });
}

function renderMessages(data) {
  messagesEl.innerHTML = "";
  const msgs = Object.entries(data).sort((a, b) => (a[1].ts || 0) - (b[1].ts || 0));
  if (msgs.length === 0) {
    messagesEl.innerHTML = `<div class="empty-state">Это начало канала #${currentChannel}</div>`;
    return;
  }
  msgs.forEach(([id, m]) => {
    const div = document.createElement("div");
    div.className = "message";
    div.innerHTML = `
      <div class="avatar small" style="background:${m.color || '#5865f2'}">${m.author.charAt(0).toUpperCase()}</div>
      <div class="msg-content">
        <div class="msg-header">
          <span class="msg-author">${m.author}</span>
          <span class="msg-time">${m.time}</span>
        </div>
        <div class="msg-text">${escapeHtml(m.text)}</div>
      </div>
    `;
    messagesEl.appendChild(div);
  });
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function escapeHtml(t) {
  const d = document.createElement("div");
  d.textContent = t;
  return d.innerHTML;
}

// ===== УЧАСТНИКИ =====
const membersPanel = document.getElementById("members-panel");
function loadMembers() {
  onValue(ref(db, "users"), (snap) => {
    membersPanel.innerHTML = "";
    const users = snap.val() || {};
    Object.values(users).forEach(u => {
      const d = document.createElement("div");
      d.className = "member";
      d.innerHTML = `
        <div class="avatar small" style="background:${u.color || '#5865f2'}">${u.name.charAt(0).toUpperCase()}</div>
        <div class="member-info">
          <div class="member-name">${u.name}</div>
          <div class="member-status">${u.status || "Online"}</div>
        </div>
      `;
      membersPanel.appendChild(d);
    });
  });
}

// ===== ВОЙС =====
function loadVoice(channel) {
  const voiceRef = ref(db, `voice/${channel}/users`);
  onValue(voiceRef, (snap) => {
    const users = snap.val() || {};
    const container = document.getElementById(`voice-users-${channel}`);
    if (!container) return;
    container.innerHTML = "";
    Object.values(users).forEach(u => {
      const d = document.createElement("div");
      d.className = "voice-user-item" + (u.muted ? " muted" : "");
      d.innerHTML = `
        <div class="vu-avatar" style="background:${u.color || '#5865f2'}">${u.name.charAt(0).toUpperCase()}</div>
        <div class="vu-name">${u.name}</div>
        ${u.muted ? '<span class="vu-mute">🔇</span>' : ''}
      `;
      container.appendChild(d);
    });
  });
}

document.querySelectorAll(".voice-channel").forEach(el => {
  el.addEventListener("click", async () => {
    const channel = el.dataset.ch.replace("voice-", "");
    if (currentVoice === channel) {
      await remove(ref(db, `voice/${channel}/users/${myUserId}`));
      currentVoice = null;
      el.classList.remove("joined");
      return;
    }
    if (currentVoice) {
      await remove(ref(db, `voice/${currentVoice}/users/${myUserId}`));
      document.querySelector(`.voice-channel[data-ch="voice-${currentVoice}"]`).classList.remove("joined");
    }
    currentVoice = channel;
    await set(ref(db, `voice/${channel}/users/${myUserId}`), {
      name: profile.name, color: profile.color, muted: isMuted
    });
    el.classList.add("joined");
    soundVoiceJoin();
  });
});

// ===== МУТ =====
document.getElementById("btn-mute").addEventListener("click", async (e) => {
  e.stopPropagation();
  isMuted = !isMuted;
  document.getElementById("btn-mute").textContent = isMuted ? "🔇" : "🎤";
  if (currentVoice) {
    await set(ref(db, `voice/${currentVoice}/users/${myUserId}/muted`), isMuted);
  }
});

// ===== КАНАЛЫ =====
document.querySelectorAll(".channel").forEach(el => {
  el.addEventListener("click", () => {
    document.querySelectorAll(".channel").forEach(c => c.classList.remove("active"));
    el.classList.add("active");
    currentChannel = el.dataset.ch;
    document.getElementById("chat-title").textContent = currentChannel;
    document.getElementById("chat-input").placeholder = `Написать в #${currentChannel}...`;
    loadChat();
    soundMessage();
  });
});

// ===== ОТПРАВКА =====
function sendMessage() {
  const input = document.getElementById("chat-input");
  const text = input.value.trim();
  if (!text) return;
  const now = new Date();
  const time = `${now.getHours().toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}`;
  push(ref(db, `chats/${currentChannel}`), {
    author: profile.name, color: profile.color, text, time, ts: serverTimestamp()
  });
  input.value = "";
  soundMessage();
}

document.getElementById("send-btn").addEventListener("click", sendMessage);
document.getElementById("chat-input").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); }
});

// ===== ЭМОДЗИ =====
const emojiPicker = document.getElementById("emoji-picker");
document.getElementById("emoji-btn").addEventListener("click", (e) => {
  e.stopPropagation();
  emojiPicker.classList.toggle("active");
});
emojiPicker.querySelectorAll(".emoji").forEach(em => {
  em.addEventListener("click", () => {
    document.getElementById("chat-input").value += em.textContent;
    document.getElementById("chat-input").focus();
    emojiPicker.classList.remove("active");
  });
});
document.addEventListener("click", (e) => {
  if (!emojiPicker.contains(e.target) && e.target.id !== "emoji-btn") {
    emojiPicker.classList.remove("active");
  }
});

// ===== ПРОФИЛЬ =====
const modal = document.getElementById("profile-modal");
document.getElementById("user-panel").addEventListener("click", (e) => {
  if (e.target.closest(".controls")) return;
  document.getElementById("edit-name").value = profile.name;
  document.getElementById("edit-status").value = profile.status;
  document.getElementById("edit-color").value = profile.color;
  modal.classList.add("active");
});
document.getElementById("modal-cancel").addEventListener("click", () => modal.classList.remove("active"));
document.getElementById("modal-save").addEventListener("click", async () => {
  profile.name = document.getElementById("edit-name").value.trim() || profile.name;
  profile.status = document.getElementById("edit-status").value.trim() || "Online";
  profile.color = document.getElementById("edit-color").value;
  
  await set(ref(db, `users/${myUserId}`), {
    name: profile.name, status: profile.status, color: profile.color
  });
  if (currentVoice) {
    await set(ref(db, `voice/${currentVoice}/users/${myUserId}`), {
      name: profile.name, color: profile.color, muted: isMuted
    });
  }
  applyProfile();
  modal.classList.remove("active");
});
modal.addEventListener("click", (e) => {
  if (e.target === modal) modal.classList.remove("active");
});

function applyProfile() {
  document.getElementById("my-avatar").textContent = profile.name.charAt(0).toUpperCase();
  document.getElementById("my-avatar").style.background = profile.color;
  document.getElementById("my-name").textContent = profile.name;
  document.getElementById("my-status").textContent = profile.status;
}