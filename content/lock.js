(() => {
  if (window.__MLG_INITIALIZED__) return;
  window.__MLG_INITIALIZED__ = true;

  const HOST_ID = '__mlg_lock_host__';
  const CLOAK_ID = '__mlg_cloak__';

  let isLocked = false;
  let lastCheckedUrl = '';
  let lockoutTimer = null;
  let observer = null;

  function isProtectedPage(urlStr = location.href) {
    try {
      const u = new URL(urlStr);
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

  function applyCloak() {
    if (document.getElementById(CLOAK_ID)) return;
    const style = document.createElement('style');
    style.id = CLOAK_ID;
    style.textContent = `
      html, body {
        overflow: hidden !important;
      }
      body {
        visibility: hidden !important;
        pointer-events: none !important;
        user-select: none !important;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function removeCloak() {
    const style = document.getElementById(CLOAK_ID);
    if (style) style.remove();
  }

  function removeOverlay() {
    isLocked = false;
    if (lockoutTimer) {
      clearInterval(lockoutTimer);
      lockoutTimer = null;
    }
    const host = document.getElementById(HOST_ID);
    if (host) host.remove();
    removeCloak();
  }

  function mountOverlay({ hasPassword = true, lockoutUntil = 0 }) {
    isLocked = true;
    applyCloak();

    const existing = document.getElementById(HOST_ID);
    if (existing) existing.remove();

    const host = document.createElement('div');
    host.id = HOST_ID;
    host.style.cssText = [
      'position: fixed',
      'inset: 0',
      'z-index: 2147483647',
      'isolation: isolate',
      'pointer-events: auto',
      'visibility: visible',
      'display: block'
    ].join(' !important;') + ' !important;';

    const shadow = host.attachShadow({ mode: 'closed' });

    shadow.innerHTML = `
      <style>
        *, *::before, *::after {
          box-sizing: border-box;
          margin: 0;
          padding: 0;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
        }
        .backdrop {
          position: fixed;
          inset: 0;
          background: radial-gradient(circle at 20% 20%, #172554 0%, #090d1a 55%, #05070e 100%);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 24px;
          color: #f8fafc;
        }
        .card {
          width: 100%;
          max-width: 400px;
          background: rgba(15, 23, 42, 0.88);
          border: 1px solid rgba(148, 163, 184, 0.22);
          border-radius: 20px;
          padding: 32px 28px;
          box-shadow: 0 24px 64px rgba(0, 0, 0, 0.65);
          backdrop-filter: blur(18px);
          text-align: center;
        }
        .card.shake {
          animation: shake 0.36s cubic-bezier(.36,.07,.19,.97) both;
        }
        @keyframes shake {
          10%, 90% { transform: translateX(-3px); }
          20%, 80% { transform: translateX(5px); }
          30%, 50%, 70% { transform: translateX(-7px); }
          40%, 60% { transform: translateX(7px); }
        }
        .icon-wrap {
          width: 64px;
          height: 64px;
          margin: 0 auto 18px;
          border-radius: 18px;
          background: linear-gradient(135deg, #0084ff 0%, #7b2ff7 100%);
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: 0 10px 28px rgba(0, 132, 255, 0.35);
        }
        .icon-wrap svg {
          width: 32px;
          height: 32px;
          fill: none;
          stroke: #ffffff;
          stroke-width: 2.2;
          stroke-linecap: round;
          stroke-linejoin: round;
        }
        h1 {
          font-size: 21px;
          font-weight: 700;
          letter-spacing: -0.02em;
          margin-bottom: 6px;
          color: #f8fafc;
        }
        .subtitle {
          font-size: 13.5px;
          color: #94a3b8;
          margin-bottom: 22px;
          line-height: 1.45;
        }
        form {
          display: flex;
          flex-direction: column;
          gap: 12px;
          text-align: left;
        }
        .input-group {
          position: relative;
        }
        input {
          width: 100%;
          padding: 13px 44px 13px 14px;
          border-radius: 12px;
          border: 1px solid rgba(148, 163, 184, 0.28);
          background: rgba(2, 6, 23, 0.72);
          color: #f8fafc;
          font-size: 15px;
          outline: none;
          transition: border-color 0.15s ease, box-shadow 0.15s ease;
        }
        input:focus {
          border-color: #38bdf8;
          box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.2);
        }
        input::placeholder {
          color: #64748b;
        }
        .toggle-vis {
          position: absolute;
          right: 10px;
          top: 50%;
          transform: translateY(-50%);
          background: transparent;
          border: none;
          color: #94a3b8;
          cursor: pointer;
          padding: 6px;
          border-radius: 8px;
          font-size: 12px;
          font-weight: 600;
        }
        .toggle-vis:hover {
          color: #e2e8f0;
          background: rgba(148, 163, 184, 0.12);
        }
        .submit-btn {
          width: 100%;
          padding: 13px 16px;
          border: none;
          border-radius: 12px;
          background: linear-gradient(135deg, #0084ff 0%, #6366f1 100%);
          color: #ffffff;
          font-size: 15px;
          font-weight: 600;
          cursor: pointer;
          transition: opacity 0.15s ease, transform 0.1s ease;
        }
        .submit-btn:hover:not(:disabled) {
          opacity: 0.94;
        }
        .submit-btn:active:not(:disabled) {
          transform: scale(0.99);
        }
        .submit-btn:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }
        .error {
          min-height: 18px;
          font-size: 13px;
          color: #fb7185;
          text-align: center;
          margin-top: 2px;
        }
        .footer-note {
          margin-top: 18px;
          padding-top: 14px;
          border-top: 1px solid rgba(148, 163, 184, 0.14);
          font-size: 12px;
          color: #64748b;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
        }
        .dot {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #22c55e;
          display: inline-block;
        }
      </style>
      <div class="backdrop" id="backdrop">
        <div class="card" id="card">
          <div class="icon-wrap" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <rect x="4" y="11" width="16" height="10" rx="2.5"></rect>
              <path d="M8 11V7a4 4 0 0 1 8 0v4"></path>
            </svg>
          </div>
          <h1 id="title">${hasPassword ? 'Messenger is Locked' : 'Set Lockscreen Password'}</h1>
          <p class="subtitle" id="subtitle">
            ${
              hasPassword
                ? 'Enter your lockscreen password to access Messenger.'
                : 'Create your lockscreen password to protect Messenger and monitor access.'
            }
          </p>
          <form id="lockForm" autocomplete="off">
            <div class="input-group">
              <input
                type="password"
                id="passwordInput"
                placeholder="${hasPassword ? 'Enter lockscreen password' : 'New lockscreen password (min 4 chars)'}"
                required
                autofocus
              />
              <button type="button" class="toggle-vis" id="toggleVis">Show</button>
            </div>
            ${
              hasPassword
                ? ''
                : `
            <div class="input-group">
              <input
                type="password"
                id="confirmInput"
                placeholder="Confirm lockscreen password"
                required
              />
            </div>`
            }
            <button type="submit" class="submit-btn" id="submitBtn">
              ${hasPassword ? 'Unlock Messenger' : 'Save Password & Unlock'}
            </button>
            <div class="error" id="errorMsg" role="alert"></div>
          </form>
          <div class="footer-note">
            <span class="dot"></span>
            <span>Access attempts are monitored &amp; logged locally</span>
          </div>
        </div>
      </div>
    `;

    // Prevent keyboard shortcuts from leaking to Messenger underneath
    const stopLeak = (e) => e.stopPropagation();
    shadow.addEventListener('keydown', stopLeak);
    shadow.addEventListener('keyup', stopLeak);
    shadow.addEventListener('keypress', stopLeak);

    const card = shadow.getElementById('card');
    const form = shadow.getElementById('lockForm');
    const passwordInput = shadow.getElementById('passwordInput');
    const confirmInput = shadow.getElementById('confirmInput');
    const toggleVis = shadow.getElementById('toggleVis');
    const submitBtn = shadow.getElementById('submitBtn');
    const errorMsg = shadow.getElementById('errorMsg');

    toggleVis.addEventListener('click', () => {
      const nextType = passwordInput.type === 'password' ? 'text' : 'password';
      passwordInput.type = nextType;
      if (confirmInput) confirmInput.type = nextType;
      toggleVis.textContent = nextType === 'password' ? 'Show' : 'Hide';
      passwordInput.focus();
    });

    function triggerShake() {
      card.classList.remove('shake');
      void card.offsetWidth;
      card.classList.add('shake');
    }

    function startLockoutCountdown(until) {
      if (lockoutTimer) clearInterval(lockoutTimer);
      const tick = () => {
        const remaining = Math.ceil((until - Date.now()) / 1000);
        if (remaining <= 0) {
          clearInterval(lockoutTimer);
          lockoutTimer = null;
          submitBtn.disabled = false;
          passwordInput.disabled = false;
          errorMsg.textContent = '';
          passwordInput.focus();
        } else {
          submitBtn.disabled = true;
          passwordInput.disabled = true;
          errorMsg.textContent = `Too many failed attempts. Try again in ${remaining}s.`;
        }
      };
      tick();
      lockoutTimer = setInterval(tick, 500);
    }

    if (lockoutUntil && lockoutUntil > Date.now()) {
      startLockoutCountdown(lockoutUntil);
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      errorMsg.textContent = '';

      const password = passwordInput.value;
      if (!password) return;

      if (!hasPassword) {
        if (password.length < 4) {
          errorMsg.textContent = 'Password must be at least 4 characters.';
          triggerShake();
          return;
        }
        if (confirmInput && password !== confirmInput.value) {
          errorMsg.textContent = 'Passwords do not match.';
          triggerShake();
          return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = 'Saving...';
        try {
          const res = await chrome.runtime.sendMessage({
            type: 'SETUP_PASSWORD',
            password
          });
          if (res?.ok) {
            removeOverlay();
          } else {
            errorMsg.textContent = res?.error || 'Could not save password.';
            triggerShake();
            submitBtn.disabled = false;
            submitBtn.textContent = 'Save Password & Unlock';
          }
        } catch {
          errorMsg.textContent = 'Extension connection error. Reload the page.';
          submitBtn.disabled = false;
          submitBtn.textContent = 'Save Password & Unlock';
        }
        return;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = 'Verifying...';
      try {
        const res = await chrome.runtime.sendMessage({
          type: 'VERIFY_UNLOCK',
          password,
          url: location.href,
          title: document.title || 'Messenger'
        });

        if (res?.ok) {
          removeOverlay();
        } else {
          passwordInput.value = '';
          errorMsg.textContent = res?.error || 'Incorrect password.';
          triggerShake();
          if (res?.lockoutUntil && res.lockoutUntil > Date.now()) {
            startLockoutCountdown(res.lockoutUntil);
          } else {
            submitBtn.disabled = false;
            passwordInput.focus();
          }
          submitBtn.textContent = 'Unlock Messenger';
        }
      } catch {
        errorMsg.textContent = 'Extension connection error. Reload the page.';
        submitBtn.disabled = false;
        submitBtn.textContent = 'Unlock Messenger';
      }
    });

    document.documentElement.appendChild(host);
    requestAnimationFrame(() => {
      passwordInput.focus();
    });
  }

  function ensureAntiTamperObserver() {
    if (observer) return;
    observer = new MutationObserver(() => {
      if (!isLocked || !isProtectedPage()) return;
      if (!document.getElementById(CLOAK_ID)) {
        applyCloak();
      }
      if (!document.getElementById(HOST_ID)) {
        requestAnimationFrame(async () => {
          if (!isLocked) return;
          try {
            const state = await chrome.runtime.sendMessage({ type: 'GET_LOCK_STATE' });
            if (state?.ok && !state.isUnlocked) {
              mountOverlay({
                hasPassword: state.hasPassword,
                lockoutUntil: state.lockoutUntil
              });
            }
          } catch {
            mountOverlay({ hasPassword: true, lockoutUntil: 0 });
          }
        });
      }
    });
    observer.observe(document.documentElement, { childList: true });
  }

  async function evaluateCurrentUrl(isNewNavigation = false) {
    const currentUrl = location.href;
    if (!isNewNavigation && currentUrl === lastCheckedUrl) return;
    lastCheckedUrl = currentUrl;

    if (!isProtectedPage(currentUrl)) {
      if (isLocked) removeOverlay();
      return;
    }

    // Immediately cloak to prevent zero-flash message leak
    applyCloak();
    ensureAntiTamperObserver();

    try {
      const state = await chrome.runtime.sendMessage({
        type: 'MESSENGER_OPENED',
        url: currentUrl,
        title: document.title || 'Messenger'
      });

      if (state?.ok && state.isUnlocked) {
        removeOverlay();
      } else {
        mountOverlay({
          hasPassword: state?.hasPassword ?? true,
          lockoutUntil: state?.lockoutUntil ?? 0
        });
      }
    } catch {
      // If service worker was waking up, keep locked safely
      mountOverlay({ hasPassword: true, lockoutUntil: 0 });
    }
  }

  // Listen for Lock Now / Unlock Now broadcasts from service worker
  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === 'LOCK_NOW') {
      if (isProtectedPage()) {
        (async () => {
          try {
            const state = await chrome.runtime.sendMessage({ type: 'GET_LOCK_STATE' });
            mountOverlay({
              hasPassword: state?.hasPassword ?? true,
              lockoutUntil: state?.lockoutUntil ?? 0
            });
          } catch {
            mountOverlay({ hasPassword: true, lockoutUntil: 0 });
          }
        })();
      }
    } else if (message?.type === 'UNLOCK_NOW') {
      removeOverlay();
    }
  });

  // Watch SPA route changes (especially facebook.com -> facebook.com/messages)
  const origPushState = history.pushState;
  history.pushState = function (...args) {
    const ret = origPushState.apply(this, args);
    evaluateCurrentUrl(true);
    return ret;
  };

  const origReplaceState = history.replaceState;
  history.replaceState = function (...args) {
    const ret = origReplaceState.apply(this, args);
    evaluateCurrentUrl(true);
    return ret;
  };

  window.addEventListener('popstate', () => evaluateCurrentUrl(true));
  setInterval(() => {
    if (location.href !== lastCheckedUrl) {
      evaluateCurrentUrl(true);
    }
  }, 800);

  // Initial check at document_start
  evaluateCurrentUrl(true);
})();
