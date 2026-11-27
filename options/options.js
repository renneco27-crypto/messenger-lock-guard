const EVENT_LABELS = {
  OPENED: 'Opened',
  FAILED_ATTEMPT: 'Wrong Password',
  UNLOCKED: 'Unlocked',
  LOCKED: 'Locked'
};

let currentFilter = 'ALL';
let cachedLogs = [];

function formatTime(ts) {
  return new Date(ts).toLocaleString([], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
}

function setActiveTab(tabName) {
  document.querySelectorAll('.tab').forEach((btn) => {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('.panel').forEach((panel) => {
    panel.classList.toggle('active', panel.id === `panel-${tabName}`);
  });
}

function renderLogs() {
  const grid = document.getElementById('logGrid');
  grid.textContent = '';

  const filtered =
    currentFilter === 'ALL'
      ? cachedLogs
      : cachedLogs.filter((entry) => entry.eventType === currentFilter);

  if (filtered.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'empty-state';
    empty.textContent = 'No matching access events recorded yet.';
    grid.appendChild(empty);
    return;
  }

  const dialog = document.getElementById('photoDialog');
  const dialogImg = document.getElementById('dialogImg');
  const dialogCaption = document.getElementById('dialogCaption');

  for (const entry of filtered) {
    const card = document.createElement('article');
    card.className = `log-card ${entry.eventType}`;

    if (entry.photo) {
      const wrap = document.createElement('div');
      wrap.className = 'log-photo-wrap';
      const img = document.createElement('img');
      img.src = entry.photo;
      img.alt = 'Webcam snapshot';
      wrap.appendChild(img);
      wrap.addEventListener('click', () => {
        dialogImg.src = entry.photo;
        dialogCaption.textContent = `${EVENT_LABELS[entry.eventType] || entry.eventType} — ${formatTime(entry.timestamp)}`;
        dialog.showModal();
      });
      card.appendChild(wrap);
    }

    const body = document.createElement('div');
    body.className = 'log-body';

    const head = document.createElement('div');
    head.className = 'log-head';

    const badge = document.createElement('span');
    badge.className = `badge ${entry.eventType}`;
    badge.textContent = EVENT_LABELS[entry.eventType] || entry.eventType;

    const time = document.createElement('span');
    time.className = 'log-time';
    time.textContent = formatTime(entry.timestamp);

    head.appendChild(badge);
    head.appendChild(time);
    body.appendChild(head);

    if (entry.url) {
      const urlEl = document.createElement('div');
      urlEl.className = 'log-url';
      urlEl.textContent = entry.url;
      body.appendChild(urlEl);
    }

    if (entry.note) {
      const noteEl = document.createElement('div');
      noteEl.className = 'log-note';
      noteEl.textContent = entry.note;
      body.appendChild(noteEl);
    }

    card.appendChild(body);
    grid.appendChild(card);
  }
}

async function loadDashboard() {
  const res = await chrome.runtime.sendMessage({ type: 'GET_DASHBOARD_DATA' });
  if (!res?.ok) return;

  const { state, settings, accessLogs } = res;
  cachedLogs = accessLogs || [];

  // Update password form state
  const heading = document.getElementById('passwordHeading');
  const currentGroup = document.getElementById('currentPasswordGroup');
  const currentInput = document.getElementById('currentPassword');
  if (state.hasPassword) {
    heading.textContent = 'Change Lockscreen Password';
    currentGroup.hidden = false;
    currentInput.required = true;
  } else {
    heading.textContent = 'Set Lockscreen Password';
    currentGroup.hidden = true;
    currentInput.required = false;
  }

  // Update settings controls
  document.getElementById('cameraEnabledToggle').checked = Boolean(settings.cameraEnabled);
  document.getElementById('captureModeSelect').value = settings.captureMode || 'all';
  document.getElementById('autoLockSelect').value = String(settings.autoLockMinutes ?? 5);
  document.getElementById('notifyFailedToggle').checked = Boolean(settings.notifyOnFailed);

  renderLogs();
  await chrome.runtime.sendMessage({ type: 'CLEAR_ALERTS' });
}

async function saveSettingPatch(patch) {
  const settingsMsg = document.getElementById('settingsMsg');
  const res = await chrome.runtime.sendMessage({
    type: 'UPDATE_SETTINGS',
    settings: patch
  });
  if (res?.ok) {
    settingsMsg.textContent = 'Settings saved.';
    settingsMsg.className = 'status-msg ok';
    setTimeout(() => {
      if (settingsMsg.textContent === 'Settings saved.') {
        settingsMsg.textContent = '';
      }
    }, 2000);
  }
}

async function testAndGrantCamera() {
  const cameraMsg = document.getElementById('cameraMsg');
  const preview = document.getElementById('cameraPreview');
  cameraMsg.textContent = 'Requesting camera permission...';
  cameraMsg.className = 'status-msg';

  let stream = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 320 }, height: { ideal: 240 }, facingMode: 'user' },
      audio: false
    });

    const video = document.createElement('video');
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    await video.play();
    await new Promise((r) => setTimeout(r, 250));

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 320;
    canvas.height = video.videoHeight || 240;
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);

    preview.src = canvas.toDataURL('image/jpeg', 0.7);
    preview.hidden = false;

    document.getElementById('cameraEnabledToggle').checked = true;
    await saveSettingPatch({ cameraEnabled: true });

    cameraMsg.textContent = 'Camera permission granted & webcam snapshots enabled!';
    cameraMsg.className = 'status-msg ok';
  } catch (err) {
    cameraMsg.textContent = `Camera permission failed: ${err?.message || 'Permission denied'}`;
    cameraMsg.className = 'status-msg err';
  } finally {
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
    }
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  // Initial tab from URL hash
  if (location.hash === '#settings') {
    setActiveTab('settings');
  }

  await loadDashboard();

  // Tab switching
  document.querySelectorAll('.tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      setActiveTab(tab);
      history.replaceState(null, '', `#${tab}`);
    });
  });

  // Log filters
  document.querySelectorAll('.chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.chip').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      currentFilter = chip.dataset.filter;
      renderLogs();
    });
  });

  document.getElementById('refreshBtn').addEventListener('click', loadDashboard);

  document.getElementById('exportBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(cachedLogs, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `messenger-access-log-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById('clearLogBtn').addEventListener('click', async () => {
    if (!confirm('Clear all recorded access events and snapshots?')) return;
    await chrome.runtime.sendMessage({ type: 'CLEAR_LOGS' });
    await loadDashboard();
  });

  document.getElementById('lockAllBtn').addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ type: 'LOCK_ALL', reason: 'Locked from dashboard' });
    await loadDashboard();
  });

  // Password form
  document.getElementById('passwordForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('passwordMsg');
    msg.textContent = '';

    const currentPassword = document.getElementById('currentPassword').value;
    const newPassword = document.getElementById('newPassword').value;
    const confirmPassword = document.getElementById('confirmPassword').value;

    if (newPassword.length < 4) {
      msg.textContent = 'Password must be at least 4 characters.';
      msg.className = 'status-msg err';
      return;
    }
    if (newPassword !== confirmPassword) {
      msg.textContent = 'Passwords do not match.';
      msg.className = 'status-msg err';
      return;
    }

    const res = await chrome.runtime.sendMessage({
      type: 'CHANGE_PASSWORD',
      currentPassword,
      newPassword
    });

    if (res?.ok) {
      msg.textContent = 'Lockscreen password saved securely!';
      msg.className = 'status-msg ok';
      e.target.reset();
      await loadDashboard();
    } else {
      msg.textContent = res?.error || 'Could not update password.';
      msg.className = 'status-msg err';
    }
  });

  // Settings listeners
  document.getElementById('cameraEnabledToggle').addEventListener('change', async (e) => {
    await saveSettingPatch({ cameraEnabled: e.target.checked });
  });

  document.getElementById('captureModeSelect').addEventListener('change', async (e) => {
    await saveSettingPatch({ captureMode: e.target.value });
  });

  document.getElementById('autoLockSelect').addEventListener('change', async (e) => {
    await saveSettingPatch({ autoLockMinutes: Number(e.target.value) });
  });

  document.getElementById('notifyFailedToggle').addEventListener('change', async (e) => {
    await saveSettingPatch({ notifyOnFailed: e.target.checked });
  });

  document.getElementById('testCameraBtn').addEventListener('click', testAndGrantCamera);

  document.getElementById('closeDialogBtn').addEventListener('click', () => {
    document.getElementById('photoDialog').close();
  });
});
