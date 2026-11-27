import { hashPassword, verifyPassword } from '../lib/crypto.js';

const MAX_LOG_ENTRIES = 50;
const MAX_FAILED_BEFORE_LOCKOUT = 5;
const LOCKOUT_DURATION_MS = 30_000;
const AUTO_LOCK_ALARM = 'messenger-auto-lock';
const OFFSCREEN_PATH = 'offscreen/camera.html';

const DEFAULT_SETTINGS = {
  autoLockMinutes: 5, // 0 = never auto-lock during session, -1 = lock on every new tab/reload
  cameraEnabled: false,
  captureMode: 'all', // 'all' (on open + failed) | 'failed_only'
  notifyOnFailed: true
};

function isMessengerUrl(url = '') {
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    if (host === 'messenger.com' || host === 'www.messenger.com') {
      return true;
    }
    if ((host === 'www.facebook.com' || host === 'm.facebook.com') && u.pathname.startsWith('/messages')) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

async function getSettings() {
  const { settings } = await chrome.storage.local.get('settings');
  return { ...DEFAULT_SETTINGS, ...(settings || {}) };
}

async function getLockState() {
  const [{ passwordHash }, session] = await Promise.all([
    chrome.storage.local.get('passwordHash'),
    chrome.storage.session.get(['unlockedUntil', 'lockoutUntil', 'failedStreak'])
  ]);

  const hasPassword = Boolean(passwordHash?.hash);
  const now = Date.now();
  const unlockedUntil = session.unlockedUntil || 0;
  const isUnlocked = hasPassword && unlockedUntil > now;
  const lockoutUntil = session.lockoutUntil && session.lockoutUntil > now ? session.lockoutUntil : 0;

  return {
    hasPassword,
    isUnlocked,
    unlockedUntil,
    lockoutUntil,
    failedStreak: session.failedStreak || 0
  };
}

async function updateBadge(unreadAlerts) {
  try {
    const count = unreadAlerts ?? (await chrome.storage.local.get('unreadAlerts')).unreadAlerts ?? 0;
    if (count > 0) {
      await chrome.action.setBadgeText({ text: count > 99 ? '99+' : String(count) });
      await chrome.action.setBadgeBackgroundColor({ color: '#E11D48' });
    } else {
      await chrome.action.setBadgeText({ text: '' });
    }
  } catch (err) {
    console.error('Badge update failed:', err);
  }
}

async function captureWebcamSnapshot() {
  const { cameraCaptureBusy = false } = await chrome.storage.session.get('cameraCaptureBusy');
  if (cameraCaptureBusy) {
    return { ok: false, error: 'Capture already in progress' };
  }

  await chrome.storage.session.set({ cameraCaptureBusy: true });
  try {
    const existing = await chrome.runtime.getContexts({
      contextTypes: ['OFFSCREEN_DOCUMENT'],
      documentUrls: [chrome.runtime.getURL(OFFSCREEN_PATH)]
    });

    if (existing.length === 0) {
      await chrome.offscreen.createDocument({
        url: OFFSCREEN_PATH,
        reasons: ['USER_MEDIA'],
        justification: 'Capture a single webcam snapshot when Messenger is opened or an unlock fails.'
      });
    }

    const response = await chrome.runtime.sendMessage({
      target: 'offscreen',
      type: 'CAPTURE_SNAPSHOT'
    });

    return response || { ok: false, error: 'No response from camera capture' };
  } catch (err) {
    return { ok: false, error: err?.message || 'Offscreen camera capture failed' };
  } finally {
    try {
      const existing = await chrome.runtime.getContexts({
        contextTypes: ['OFFSCREEN_DOCUMENT'],
        documentUrls: [chrome.runtime.getURL(OFFSCREEN_PATH)]
      });
      if (existing.length > 0) {
        await chrome.offscreen.closeDocument();
      }
    } catch {
      // Ignore close errors
    }
    await chrome.storage.session.set({ cameraCaptureBusy: false });
  }
}

async function appendAccessLog({ eventType, url, title, note = '', shouldTryCamera = false }) {
  const settings = await getSettings();
  let photo = null;
  let cameraNote = '';

  if (shouldTryCamera && settings.cameraEnabled) {
    const allowForEvent =
      settings.captureMode === 'all' ||
      (settings.captureMode === 'failed_only' && eventType === 'FAILED_ATTEMPT');

    if (allowForEvent) {
      const snap = await captureWebcamSnapshot();
      if (snap?.ok && snap.photo) {
        photo = snap.photo;
      } else if (snap?.error) {
        cameraNote = `Camera: ${snap.error}`;
      }
    }
  }

  const entry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: Date.now(),
    eventType,
    url: url || '',
    title: title || 'Messenger',
    note: [note, cameraNote].filter(Boolean).join(' • '),
    photo
  };

  const { accessLogs = [], unreadAlerts = 0 } = await chrome.storage.local.get([
    'accessLogs',
    'unreadAlerts'
  ]);

  const updatedLogs = [entry, ...accessLogs].slice(0, MAX_LOG_ENTRIES);
  const incrementAlert = eventType === 'OPENED' || eventType === 'FAILED_ATTEMPT';
  const nextUnread = incrementAlert ? unreadAlerts + 1 : unreadAlerts;

  await chrome.storage.local.set({
    accessLogs: updatedLogs,
    unreadAlerts: nextUnread
  });

  if (incrementAlert) {
    await updateBadge(nextUnread);
  }

  if (eventType === 'FAILED_ATTEMPT' && settings.notifyOnFailed) {
    try {
      await chrome.notifications.create(`intruder-${entry.id}`, {
        type: 'basic',
        iconUrl: chrome.runtime.getURL('icons/icon-128.png'),
        title: 'Focus Lock: Wrong Password Attempt',
        message: photo
          ? 'Someone entered the wrong password on a protected page. A snapshot was captured.'
          : 'Someone entered the wrong password on a protected page. Check the Access Log.'
      });
    } catch (err) {
      console.error('Notification failed:', err);
    }
  }

  return entry;
}

async function broadcastToMessengerTabs(message) {
  try {
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      if (tab.id && isMessengerUrl(tab.url)) {
        try {
          await chrome.tabs.sendMessage(tab.id, message);
        } catch {
          // Tab might not have content script ready yet
        }
      }
    }
  } catch (err) {
    console.error('Broadcast failed:', err);
  }
}

async function lockAllMessengerTabs(reason = 'Manual lock') {
  await chrome.storage.session.set({ unlockedUntil: 0 });
  await chrome.alarms.clear(AUTO_LOCK_ALARM);
  await broadcastToMessengerTabs({ type: 'LOCK_NOW' });
  await appendAccessLog({
    eventType: 'LOCKED',
    url: 'https://www.messenger.com/',
    title: 'Messenger',
    note: reason,
    shouldTryCamera: false
  });
}

chrome.runtime.onInstalled.addListener(async (details) => {
  const { settings } = await chrome.storage.local.get('settings');
  if (!settings) {
    await chrome.storage.local.set({ settings: DEFAULT_SETTINGS });
  }
  await updateBadge();

  if (details.reason === 'install') {
    await chrome.tabs.create({ url: chrome.runtime.getURL('options/options.html#settings') });
  }
});

chrome.runtime.onStartup.addListener(async () => {
  await chrome.storage.session.set({ unlockedUntil: 0, cameraCaptureBusy: false });
  await updateBadge();
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === AUTO_LOCK_ALARM) {
    await lockAllMessengerTabs('Auto-locked after inactivity timeout');
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'lock-messenger') {
    await lockAllMessengerTabs('Locked via keyboard shortcut');
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.target === 'offscreen') {
    return false;
  }

  (async () => {
    try {
      switch (message?.type) {
        case 'GET_LOCK_STATE': {
          const state = await getLockState();
          sendResponse({ ok: true, ...state });
          break;
        }

        case 'MESSENGER_OPENED': {
          const state = await getLockState();
          const url = message.url || sender?.tab?.url || '';
          const title = message.title || sender?.tab?.title || 'Messenger';

          // Log every open event and optionally snap webcam photo
          await appendAccessLog({
            eventType: 'OPENED',
            url,
            title,
            note: state.isUnlocked ? 'Opened while session unlocked' : 'Opened while locked',
            shouldTryCamera: !state.isUnlocked
          });

          sendResponse({ ok: true, ...state });
          break;
        }

        case 'SETUP_PASSWORD': {
          const { password } = message;
          if (!password || password.length < 4) {
            sendResponse({ ok: false, error: 'Password must be at least 4 characters.' });
            break;
          }
          const { passwordHash: existing } = await chrome.storage.local.get('passwordHash');
          if (existing?.hash) {
            sendResponse({ ok: false, error: 'Password is already configured. Change it in Settings.' });
            break;
          }
          const hashed = await hashPassword(password);
          await chrome.storage.local.set({ passwordHash: hashed });

          const settings = await getSettings();
          const unlockedUntil =
            settings.autoLockMinutes > 0
              ? Date.now() + settings.autoLockMinutes * 60_000
              : Date.now() + 24 * 60 * 60_000;

          await chrome.storage.session.set({
            unlockedUntil,
            failedStreak: 0,
            lockoutUntil: 0
          });

          if (settings.autoLockMinutes > 0) {
            await chrome.alarms.create(AUTO_LOCK_ALARM, {
              delayInMinutes: settings.autoLockMinutes
            });
          }

          await broadcastToMessengerTabs({ type: 'UNLOCK_NOW' });
          sendResponse({ ok: true });
          break;
        }

        case 'VERIFY_UNLOCK': {
          const { password, url, title } = message;
          const state = await getLockState();

          if (!state.hasPassword) {
            sendResponse({ ok: false, error: 'No password set yet.' });
            break;
          }

          if (state.lockoutUntil > Date.now()) {
            const secs = Math.ceil((state.lockoutUntil - Date.now()) / 1000);
            sendResponse({
              ok: false,
              lockedOut: true,
              lockoutUntil: state.lockoutUntil,
              error: `Too many wrong attempts. Try again in ${secs}s.`
            });
            break;
          }

          const { passwordHash } = await chrome.storage.local.get('passwordHash');
          const valid = await verifyPassword(password || '', passwordHash);

          if (!valid) {
            const nextStreak = (state.failedStreak || 0) + 1;
            const lockoutUntil =
              nextStreak >= MAX_FAILED_BEFORE_LOCKOUT ? Date.now() + LOCKOUT_DURATION_MS : 0;

            await chrome.storage.session.set({
              failedStreak: lockoutUntil ? 0 : nextStreak,
              lockoutUntil
            });

            await appendAccessLog({
              eventType: 'FAILED_ATTEMPT',
              url: url || sender?.tab?.url || '',
              title: title || sender?.tab?.title || 'Messenger',
              note: lockoutUntil
                ? `Failed attempt #${nextStreak} (30s cooldown triggered)`
                : `Failed attempt #${nextStreak}`,
              shouldTryCamera: true
            });

            sendResponse({
              ok: false,
              failedStreak: nextStreak,
              lockoutUntil,
              error: lockoutUntil
                ? 'Too many wrong passwords. Locked for 30 seconds.'
                : 'Incorrect password. This attempt has been logged.'
            });
            break;
          }

          // Correct password!
          const settings = await getSettings();
          const unlockedUntil =
            settings.autoLockMinutes > 0
              ? Date.now() + settings.autoLockMinutes * 60_000
              : settings.autoLockMinutes === 0
                ? Date.now() + 24 * 60 * 60_000
                : Date.now() + 30_000; // -1 = per-tab unlock window

          await chrome.storage.session.set({
            unlockedUntil,
            failedStreak: 0,
            lockoutUntil: 0
          });

          if (settings.autoLockMinutes > 0) {
            await chrome.alarms.create(AUTO_LOCK_ALARM, {
              delayInMinutes: settings.autoLockMinutes
            });
          } else {
            await chrome.alarms.clear(AUTO_LOCK_ALARM);
          }

          await appendAccessLog({
            eventType: 'UNLOCKED',
            url: url || sender?.tab?.url || '',
            title: title || sender?.tab?.title || 'Messenger',
            note: 'Unlocked with correct password',
            shouldTryCamera: false
          });

          await broadcastToMessengerTabs({ type: 'UNLOCK_NOW' });
          sendResponse({ ok: true });
          break;
        }

        case 'LOCK_ALL': {
          await lockAllMessengerTabs(message.reason || 'Locked from extension');
          sendResponse({ ok: true });
          break;
        }

        case 'CHANGE_PASSWORD': {
          const { currentPassword, newPassword } = message;
          if (!newPassword || newPassword.length < 4) {
            sendResponse({ ok: false, error: 'New password must be at least 4 characters.' });
            break;
          }
          const { passwordHash } = await chrome.storage.local.get('passwordHash');
          if (passwordHash?.hash) {
            const ok = await verifyPassword(currentPassword || '', passwordHash);
            if (!ok) {
              sendResponse({ ok: false, error: 'Current password is incorrect.' });
              break;
            }
          }
          const hashed = await hashPassword(newPassword);
          await chrome.storage.local.set({ passwordHash: hashed });
          sendResponse({ ok: true });
          break;
        }

        case 'GET_DASHBOARD_DATA': {
          const [state, settings, local] = await Promise.all([
            getLockState(),
            getSettings(),
            chrome.storage.local.get(['accessLogs', 'unreadAlerts'])
          ]);
          sendResponse({
            ok: true,
            state,
            settings,
            accessLogs: local.accessLogs || [],
            unreadAlerts: local.unreadAlerts || 0
          });
          break;
        }

        case 'UPDATE_SETTINGS': {
          const current = await getSettings();
          const next = { ...current, ...(message.settings || {}) };
          await chrome.storage.local.set({ settings: next });
          sendResponse({ ok: true, settings: next });
          break;
        }

        case 'CLEAR_ALERTS': {
          await chrome.storage.local.set({ unreadAlerts: 0 });
          await updateBadge(0);
          sendResponse({ ok: true });
          break;
        }

        case 'CLEAR_LOGS': {
          await chrome.storage.local.set({ accessLogs: [], unreadAlerts: 0 });
          await updateBadge(0);
          sendResponse({ ok: true });
          break;
        }

        case 'OPEN_OPTIONS': {
          await chrome.runtime.openOptionsPage();
          sendResponse({ ok: true });
          break;
        }

        default:
          sendResponse({ ok: false, error: 'Unknown message type' });
      }
    } catch (err) {
      console.error('Service worker message error:', err);
      sendResponse({ ok: false, error: err?.message || 'Internal error' });
    }
  })();

  return true;
});
