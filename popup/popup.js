const EVENT_LABELS = {
  OPENED: 'Messenger Opened',
  FAILED_ATTEMPT: 'Wrong Password',
  UNLOCKED: 'Unlocked',
  LOCKED: 'Locked'
};

function formatTime(ts) {
  const d = new Date(ts);
  return d.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
}

async function renderPopup() {
  const statusPill = document.getElementById('statusPill');
  const totalOpens = document.getElementById('totalOpens');
  const failedCount = document.getElementById('failedCount');
  const cameraStatus = document.getElementById('cameraStatus');
  const recentList = document.getElementById('recentList');

  const res = await chrome.runtime.sendMessage({ type: 'GET_DASHBOARD_DATA' });
  if (!res?.ok) return;

  const { state, settings, accessLogs } = res;

  if (!state.hasPassword) {
    statusPill.textContent = 'Password Not Set';
    statusPill.className = 'status-pill setup';
  } else if (state.isUnlocked) {
    statusPill.textContent = 'Unlocked';
    statusPill.className = 'status-pill unlocked';
  } else {
    statusPill.textContent = 'Protected & Locked';
    statusPill.className = 'status-pill locked';
  }

  const opens = accessLogs.filter((l) => l.eventType === 'OPENED').length;
  const fails = accessLogs.filter((l) => l.eventType === 'FAILED_ATTEMPT').length;

  totalOpens.textContent = String(opens);
  failedCount.textContent = String(fails);
  cameraStatus.textContent = settings.cameraEnabled ? 'On' : 'Off';

  recentList.textContent = '';
  const recent = accessLogs.slice(0, 6);
  if (recent.length === 0) {
    const p = document.createElement('p');
    p.className = 'empty-state';
    p.textContent = 'No Messenger activity recorded yet.';
    recentList.appendChild(p);
  } else {
    for (const entry of recent) {
      const item = document.createElement('div');
      item.className = 'log-item';

      if (entry.photo) {
        const img = document.createElement('img');
        img.className = 'log-thumb';
        img.src = entry.photo;
        img.alt = 'Captured snapshot';
        img.title = 'Click to view in full dashboard';
        img.addEventListener('click', async () => {
          await chrome.tabs.create({ url: chrome.runtime.getURL('options/options.html#log') });
        });
        item.appendChild(img);
      } else {
        const dot = document.createElement('span');
        dot.className = `log-badge ${entry.eventType}`;
        item.appendChild(dot);
      }

      const info = document.createElement('div');
      info.className = 'log-info';

      const title = document.createElement('div');
      title.className = 'log-title';
      title.textContent = EVENT_LABELS[entry.eventType] || entry.eventType;

      const meta = document.createElement('div');
      meta.className = 'log-meta';
      meta.textContent = formatTime(entry.timestamp);

      info.appendChild(title);
      info.appendChild(meta);
      item.appendChild(info);
      recentList.appendChild(item);
    }
  }

  // Clear unread alert badge since the user viewed the popup
  await chrome.runtime.sendMessage({ type: 'CLEAR_ALERTS' });
}

document.addEventListener('DOMContentLoaded', async () => {
  await renderPopup();

  document.getElementById('lockNowBtn').addEventListener('click', async () => {
    const btn = document.getElementById('lockNowBtn');
    btn.disabled = true;
    btn.textContent = 'Locking...';
    await chrome.runtime.sendMessage({ type: 'LOCK_ALL', reason: 'Locked from popup' });
    btn.textContent = 'Locked';
    setTimeout(async () => {
      btn.disabled = false;
      btn.textContent = 'Lock Now';
      await renderPopup();
    }, 600);
  });

  document.getElementById('openDashboardBtn').addEventListener('click', async () => {
    await chrome.tabs.create({ url: chrome.runtime.getURL('options/options.html#log') });
  });

  document.getElementById('openSettingsBtn').addEventListener('click', async () => {
    await chrome.tabs.create({ url: chrome.runtime.getURL('options/options.html#settings') });
  });
});
