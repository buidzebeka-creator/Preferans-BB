import {
  CONTRACT_PRICES,
  REQUIRED_WHISTS,
  DEFAULT_SETTINGS,
  createGame,
  getRaspasMultiplier,
  calculateContractDelta,
  calculateMisereDelta,
  calculateRaspasDelta,
  computeGameState,
  calculateSettlement,
} from './sochiEngine.js';
import {
  loadActiveGame,
  saveActiveGame,
  loadGameHistory,
  saveGameToHistory,
  deleteGameFromHistory,
} from './storage.js';
import { renderPaperScoreSheet, escapeHtml } from './scoreSheet.js';

// აპლიკაციის მდგომარეობა
let activeGame = loadActiveGame();
let currentView = activeGame ? 'game' : 'setup'; // 'setup' | 'game' | 'settlement' | 'history'
let activeTab = 'sheet'; // 'sheet' | 'log' | 'rules'
let showLiveBalance = false;
let historyPreviewGame = null;
let deferredInstallPrompt = null;

// PWA Service Worker რეგისტრაცია (Offline მხარდაჭერა)
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  renderHeader();
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  showToast('Preferans-BB დაინსტალირდა!');
  renderHeader();
});

// Setup ფორმის დროებითი მდგომარეობა
let setupState = {
  playerCount: 3,
  names: ['გიორგი', 'ნიკა', 'ლევანი', 'დავითი'],
  targetBullet: 20,
  whistRule: DEFAULT_SETTINGS.whistRule,
  raspasMode: DEFAULT_SETTINGS.raspasMode,
  raspasZeroBullet: DEFAULT_SETTINGS.raspasZeroBullet,
  amerikanka: DEFAULT_SETTINGS.amerikanka,
  stalingrad: DEFAULT_SETTINGS.stalingrad,
  whistValue: 0,
};

const appRoot = document.getElementById('appRoot');
const headerActions = document.getElementById('headerActions');
const mobileBottomBar = document.getElementById('mobileBottomBar');
const modalBackdrop = document.getElementById('modalBackdrop');
const modalContent = document.getElementById('modalContent');
const toastContainer = document.getElementById('toastContainer');

function getTheme() {
  return document.documentElement.getAttribute('data-theme') || 'dark';
}

function toggleTheme() {
  const next = getTheme() === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  try {
    localStorage.setItem('preferans_bb_theme', next);
  } catch {}
  const meta = document.getElementById('metaThemeColor');
  if (meta) meta.setAttribute('content', next === 'dark' ? '#091510' : '#0f3320');
  renderHeader();
}

document.getElementById('brandHome').addEventListener('click', () => {
  if (activeGame) {
    currentView = 'game';
  } else {
    currentView = 'setup';
  }
  historyPreviewGame = null;
  render();
});

modalBackdrop.addEventListener('click', (e) => {
  if (e.target === modalBackdrop) closeModal();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !modalBackdrop.classList.contains('hidden')) {
    closeModal();
  }
});

function showToast(message) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  toastContainer.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 2800);
}

function openModal(html) {
  modalContent.innerHTML = html;
  modalBackdrop.classList.remove('hidden');
}

function closeModal() {
  modalBackdrop.classList.add('hidden');
  modalContent.innerHTML = '';
}

function whistRuleLabel(rule) {
  if (rule === 'responsible') return 'პასუხისმგებელი (სტანდარტული)';
  if (rule === 'half') return 'ნახევრად პასუხისმგებელი';
  return 'ჯენტლმენური';
}

function raspasModeLabel(mode) {
  if (mode === 'fixed1') return 'ფიქსირებული (1 ქულა)';
  if (mode === 'prog123') return 'პროგრესული (1–2–3)';
  return 'პროგრესული (1–2–4)';
}

/* ==================== HEADER ==================== */

function renderHeader() {
  const historyCount = loadGameHistory().length;
  const btns = [];

  if (activeGame) {
    btns.push(
      `<button class="btn btn-sm ${currentView === 'game' ? 'btn-gold' : 'btn-outline'}" id="navGameBtn">მიმდინარე პულია</button>`
    );
  }
  btns.push(
    `<button class="btn btn-sm ${currentView === 'setup' ? 'btn-gold' : 'btn-outline'}" id="navNewBtn">+ ახალი თამაში</button>`
  );
  btns.push(
    `<button class="btn btn-sm ${currentView === 'history' ? 'btn-gold' : 'btn-outline'}" id="navHistoryBtn">არქივი (${historyCount})</button>`
  );

  if (deferredInstallPrompt) {
    btns.push(
      `<button class="btn btn-sm btn-gold" id="installPwaBtn" title="აპლიკაციის დაინსტალირება">📲 დაყენება</button>`
    );
  }

  const isDark = getTheme() === 'dark';
  btns.push(
    `<button class="btn btn-sm btn-outline theme-toggle-btn" id="themeToggleBtn" title="${
      isDark ? 'ნათელი თემა' : 'მუქი თემა'
    }" aria-label="${isDark ? 'ნათელი თემა' : 'მუქი თემა'}">${isDark ? '☀️' : '🌙'}</button>`
  );

  headerActions.innerHTML = btns.join('');

  document.getElementById('installPwaBtn')?.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    renderHeader();
  });

  document.getElementById('navGameBtn')?.addEventListener('click', () => {
    historyPreviewGame = null;
    currentView = 'game';
    render();
  });
  document.getElementById('navNewBtn')?.addEventListener('click', () => {
    historyPreviewGame = null;
    currentView = 'setup';
    render();
  });
  document.getElementById('navHistoryBtn')?.addEventListener('click', () => {
    historyPreviewGame = null;
    currentView = 'history';
    render();
  });
  document.getElementById('themeToggleBtn')?.addEventListener('click', toggleTheme);
}

/* ==================== SETUP VIEW ==================== */

function renderSetup() {
  const nameInputs = Array.from({ length: setupState.playerCount }, (_, i) => `
    <div class="form-group">
      <label class="form-label" for="playerName_${i}">მოთამაშე ${i + 1}</label>
      <input class="form-input" id="playerName_${i}" type="text" maxlength="20"
        value="${escapeHtml(setupState.names[i] || '')}" placeholder="სახელი..." />
    </div>
  `).join('');

  const bulletPresets = [10, 20, 30, 50];

  appRoot.innerHTML = `
    <div class="setup-grid">
      <div class="panel">
        <h2 class="panel-title">ახალი სოჭის პულია</h2>

        <div class="form-group">
          <label class="form-label">მოთამაშეების რაოდენობა</label>
          <div class="segmented">
            <button type="button" class="seg-btn ${setupState.playerCount === 3 ? 'active' : ''}" data-pcount="3">3 მოთამაშე</button>
            <button type="button" class="seg-btn ${setupState.playerCount === 4 ? 'active' : ''}" data-pcount="4">4 მოთამაშე (პრიკუპით)</button>
          </div>
        </div>

        ${nameInputs}

        <div class="form-group">
          <label class="form-label">პულიის ზომა</label>
          <div class="segmented" style="margin-bottom:8px;">
            ${bulletPresets
              .map(
                (v) =>
                  `<button type="button" class="seg-btn ${setupState.targetBullet === v ? 'active' : ''}" data-bullet="${v}">${v}</button>`
              )
              .join('')}
          </div>
          <input class="form-input" id="customBulletInput" type="number" min="4" max="500"
            value="${setupState.targetBullet}" placeholder="სასურველი ზომა" />
        </div>
      </div>

      <div class="panel">
        <h2 class="panel-title">სოჭის კონვენციის პარამეტრები</h2>

        <div class="form-group">
          <label class="form-label" for="whistRuleSelect">ვიზტის წესი</label>
          <select class="form-select" id="whistRuleSelect">
            <option value="responsible" ${setupState.whistRule === 'responsible' ? 'selected' : ''}>პასუხისმგებელი (სტანდარტული სოჭი)</option>
            <option value="half" ${setupState.whistRule === 'half' ? 'selected' : ''}>ნახევრად პასუხისმგებელი</option>
            <option value="gentleman" ${setupState.whistRule === 'gentleman' ? 'selected' : ''}>ჯენტლმენური (ჯარიმის გარეშე)</option>
          </select>
        </div>

        <div class="form-group">
          <label class="form-label" for="raspasModeSelect">რასპასი</label>
          <select class="form-select" id="raspasModeSelect">
            <option value="fixed1" ${setupState.raspasMode === 'fixed1' ? 'selected' : ''}>ფიქსირებული (1 ქულა წრეზე)</option>
            <option value="prog123" ${setupState.raspasMode === 'prog123' ? 'selected' : ''}>პროგრესული (1 – 2 – 3)</option>
            <option value="prog124" ${setupState.raspasMode === 'prog124' ? 'selected' : ''}>პროგრესული (1 – 2 – 4)</option>
          </select>
        </div>

        <label class="checkbox-row">
          <input type="checkbox" id="raspasZeroChk" ${setupState.raspasZeroBullet ? 'checked' : ''} />
          <div>
            <strong>რასპასზე 0 წრე = +1 პულიაში</strong>
            <small>სუფთა რასპასის გამომსვლელს ემატება 1 ქულა პულიაში</small>
          </div>
        </label>

        <label class="checkbox-row">
          <input type="checkbox" id="amerikankaChk" ${setupState.amerikanka ? 'checked' : ''} />
          <div>
            <strong>ამერიკანკა (დახმარება პულიის დახურვაში)</strong>
            <small>დახურვის შემდეგ ზედმეტი პულია ეხმარება სხვას (+10× ვიზტი)</small>
          </div>
        </label>

        <label class="checkbox-row">
          <input type="checkbox" id="stalingradChk" ${setupState.stalingrad ? 'checked' : ''} />
          <div>
            <strong>სტალინგრადი (6♠ სავალდებულო ვიზტი)</strong>
            <small>მინიშნება ჩაწერის ფორმაში 6-იან თამაშზე</small>
          </div>
        </label>

        <div class="form-group" style="margin-top:12px;">
          <label class="form-label" for="whistValueInput">1 ვიზტის ფასი ₾-ში (არასავალდებულო, 0 = მხოლოდ ვიზტები)</label>
          <input class="form-input" id="whistValueInput" type="number" min="0" step="0.01" value="${setupState.whistValue}" />
        </div>

        <button class="btn btn-gold btn-lg" id="startGameBtn" style="width:100%; margin-top:8px;">
          ♠ თამაშის დაწყება
        </button>

        ${
          activeGame
            ? `<p style="font-size:0.78rem; color:var(--text-muted); margin-top:10px; text-align:center;">
                 შენიშვნა: გაქვთ მიმდინარე დაუსრულებელი პულია. ახლის დაწყება შეცვლის მას.
               </p>`
            : ''
        }
      </div>
    </div>
  `;

  // ივენთები
  appRoot.querySelectorAll('[data-pcount]').forEach((btn) => {
    btn.addEventListener('click', () => {
      syncSetupInputs();
      setupState.playerCount = Number(btn.dataset.pcount);
      render();
    });
  });

  appRoot.querySelectorAll('[data-bullet]').forEach((btn) => {
    btn.addEventListener('click', () => {
      syncSetupInputs();
      setupState.targetBullet = Number(btn.dataset.bullet);
      render();
    });
  });

  document.getElementById('startGameBtn').addEventListener('click', () => {
    syncSetupInputs();
    const names = setupState.names.slice(0, setupState.playerCount);
    const targetBullet = Math.max(4, Math.round(Number(setupState.targetBullet) || 20));

    activeGame = createGame({
      players: names,
      settings: {
        targetBullet,
        whistRule: setupState.whistRule,
        raspasMode: setupState.raspasMode,
        raspasZeroBullet: setupState.raspasZeroBullet,
        amerikanka: setupState.amerikanka,
        stalingrad: setupState.stalingrad,
        whistValue: Math.max(0, Number(setupState.whistValue) || 0),
      },
    });
    saveActiveGame(activeGame);
    currentView = 'game';
    activeTab = 'sheet';
    showToast('ახალი სოჭის პულია დაიწყო!');
    render();
  });
}

function syncSetupInputs() {
  for (let i = 0; i < setupState.playerCount; i++) {
    const el = document.getElementById(`playerName_${i}`);
    if (el) setupState.names[i] = el.value;
  }
  const cb = document.getElementById('customBulletInput');
  if (cb) setupState.targetBullet = Number(cb.value) || 20;
  const wr = document.getElementById('whistRuleSelect');
  if (wr) setupState.whistRule = wr.value;
  const rm = document.getElementById('raspasModeSelect');
  if (rm) setupState.raspasMode = rm.value;
  const rz = document.getElementById('raspasZeroChk');
  if (rz) setupState.raspasZeroBullet = rz.checked;
  const am = document.getElementById('amerikankaChk');
  if (am) setupState.amerikanka = am.checked;
  const st = document.getElementById('stalingradChk');
  if (st) setupState.stalingrad = st.checked;
  const wv = document.getElementById('whistValueInput');
  if (wv) setupState.whistValue = Number(wv.value) || 0;
}

/* ==================== ACTIVE GAME VIEW ==================== */

function renderGame() {
  if (!activeGame) {
    currentView = 'setup';
    render();
    return;
  }

  const state = computeGameState(activeGame);
  const n = activeGame.players.length;
  const dealerName = activeGame.players[activeGame.dealerIndex]?.name || '';
  const nextRaspasMult = getRaspasMultiplier(
    activeGame.rounds,
    activeGame.settings.raspasMode
  );

  let tabContent = '';
  if (activeTab === 'sheet') {
    tabContent = renderPaperScoreSheet(activeGame, { showLiveBalance });
  } else if (activeTab === 'log') {
    tabContent = renderRoundsLog(activeGame);
  } else {
    tabContent = renderRulesTab(activeGame);
  }

  appRoot.innerHTML = `
    <div class="status-bar">
      <div class="status-meta">
        <div class="progress-wrap">
          <span class="badge ${state.allClosed ? 'badge-green' : 'badge-gold'}">
            პულია ${state.progressPercent}%
          </span>
          <div class="progress-track">
            <div class="progress-fill" style="width:${state.progressPercent}%"></div>
          </div>
        </div>

        ${
          n === 4
            ? `<span class="badge" id="rotateDealerBtn" style="cursor:pointer;" title="დააწკაპეთ დამრიგებლის გადასაწევად">
                 🃏 პრიკუპზე: <strong>${escapeHtml(dealerName)}</strong> ↻
               </span>`
            : ''
        }

        ${
          nextRaspasMult > 1
            ? `<span class="badge badge-gold">შემდეგი რასპასი: ×${nextRaspasMult}</span>`
            : ''
        }
      </div>

      <div class="desktop-game-actions">
        <button class="btn btn-gold" id="addRoundBtn">+ ხელის ჩაწერა</button>
        <button class="btn btn-outline btn-sm" id="undoRoundBtn" ${activeGame.rounds.length === 0 ? 'disabled' : ''}>↩ გაუქმება</button>
        <button class="btn btn-outline btn-sm" id="settleBtn">🧮 პულიის დახურვა</button>
      </div>
    </div>

    <div class="tabs">
      <button class="tab-btn ${activeTab === 'sheet' ? 'active' : ''}" data-tab="sheet">პულიის ფურცელი</button>
      <button class="tab-btn ${activeTab === 'log' ? 'active' : ''}" data-tab="log">დარიგებები (${activeGame.rounds.length})</button>
      <button class="tab-btn ${activeTab === 'rules' ? 'active' : ''}" data-tab="rules">სოჭის წესები და პარამეტრები</button>
    </div>

    ${tabContent}
  `;

  // ივენთები
  document.getElementById('addRoundBtn').addEventListener('click', () => openRoundModal());

  document.getElementById('undoRoundBtn')?.addEventListener('click', () => {
    if (activeGame.rounds.length === 0) return;
    const removed = activeGame.rounds.pop();
    if (activeGame.players.length === 4) {
      activeGame.dealerIndex =
        (activeGame.dealerIndex - 1 + activeGame.players.length) %
        activeGame.players.length;
    }
    saveActiveGame(activeGame);
    showToast(`გაუქმდა: ${removed.summary}`);
    render();
  });

  document.getElementById('settleBtn').addEventListener('click', () => {
    currentView = 'settlement';
    render();
  });

  document.getElementById('rotateDealerBtn')?.addEventListener('click', () => {
    activeGame.dealerIndex = (activeGame.dealerIndex + 1) % activeGame.players.length;
    saveActiveGame(activeGame);
    render();
  });

  document.getElementById('toggleLiveBalanceBtn')?.addEventListener('click', () => {
    showLiveBalance = !showLiveBalance;
    render();
  });

  appRoot.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.tab;
      render();
    });
  });

  // დარიგების წაშლა ლოგიდან
  appRoot.querySelectorAll('[data-del-round]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.delRound);
      if (!confirm('ნამდვილად გსურთ ამ დარიგების წაშლა?')) return;
      activeGame.rounds.splice(idx, 1);
      saveActiveGame(activeGame);
      showToast('დარიგება წაიშალა');
      render();
    });
  });
}

function formatDeltaSummary(delta, players) {
  const parts = [];
  for (const [id, val] of Object.entries(delta.bulletDelta || {})) {
    if (val) parts.push(`${players[id].name}: ${val > 0 ? '+' : ''}${val} პულია`);
  }
  for (const [id, val] of Object.entries(delta.mountainDelta || {})) {
    if (val) parts.push(`${players[id].name}: ${val > 0 ? '+' : ''}${val} მთა`);
  }
  for (const [fromId, targets] of Object.entries(delta.whistDelta || {})) {
    for (const [onId, val] of Object.entries(targets)) {
      if (val) parts.push(`${players[fromId].name}→${players[onId].name}: ${val > 0 ? '+' : ''}${val} ვ.`);
    }
  }
  return parts.join(' · ') || 'ცვლილების გარეშე';
}

function renderRoundsLog(game) {
  if (game.rounds.length === 0) {
    return `
      <div class="panel empty-state">
        ჯერ დარიგება არ ჩაწერილა. დააჭირეთ <strong>„+ ხელის ჩაწერა“</strong> ღილაკს.
      </div>
    `;
  }

  const items = [...game.rounds]
    .reverse()
    .map((round, revIdx) => {
      const realIdx = game.rounds.length - 1 - revIdx;
      return `
        <div class="round-item">
          <div class="round-num">#${realIdx + 1}</div>
          <div class="round-info">
            <div class="round-summary">${escapeHtml(round.summary)}</div>
            <div class="round-details">${escapeHtml(formatDeltaSummary(round.delta, game.players))}</div>
          </div>
          <button class="btn btn-danger btn-sm" data-del-round="${realIdx}" title="წაშლა">✕</button>
        </div>
      `;
    })
    .join('');

  return `<div class="panel"><div class="round-list">${items}</div></div>`;
}

function renderRulesTab(game) {
  const s = game.settings;
  return `
    <div class="panel">
      <h3 class="panel-title">მიმდინარე პარამეტრები და სოჭის ცნობარი</h3>
      <div class="rules-grid">
        <div class="rule-box">
          <h4>მიმდინარე კონვენცია</h4>
          <ul>
            <li>პულიის ზომა: <strong>${s.targetBullet}</strong></li>
            <li>ვიზტი: <strong>${whistRuleLabel(s.whistRule)}</strong></li>
            <li>რასპასი: <strong>${raspasModeLabel(s.raspasMode)}</strong></li>
            <li>რასპასზე 0 წრე +1 პულია: <strong>${s.raspasZeroBullet ? 'კი' : 'არა'}</strong></li>
            <li>ამერიკანკა: <strong>${s.amerikanka ? 'ჩართული' : 'გამორთული'}</strong></li>
            <li>სტალინგრადი: <strong>${s.stalingrad ? 'ჩართული' : 'გამორთული'}</strong></li>
            <li>მთის გაყოფა: <strong>კლასიკური დამრგვალება</strong></li>
          </ul>
        </div>
        <div class="rule-box">
          <h4>თამაშების ფასები (სოჭი)</h4>
          <ul>
            <li>6-იანი: <strong>2 ქულა</strong> (ვიზტის ნორმა: 4 წრე)</li>
            <li>7-იანი: <strong>4 ქულა</strong> (ვიზტის ნორმა: 2 წრე)</li>
            <li>8-იანი: <strong>6 ქულა</strong> (ვიზტის ნორმა: 1 წრე)</li>
            <li>9-იანი: <strong>8 ქულა</strong> (ვიზტის ნორმა: 1 წრე)</li>
            <li>10-იანი: <strong>10 ქულა</strong></li>
            <li>მიზერი: <strong>+10 პულია</strong> / <strong>10×წრე მთაზე</strong></li>
          </ul>
        </div>
        <div class="rule-box">
          <h4>პულიის დახურვის წესი</h4>
          <ul>
            <li>დარჩენილი პულია ემატება მთას.</li>
            <li>ყველას აკლდება მინიმალური მთა (ამნისტია).</li>
            <li>მთა იყოფა მოთამაშეთა რაოდენობაზე (×10 ვიზტში, კლასიკური დამრგვალებით).</li>
            <li>ურთიერთვიზტები იქვითება — ჯამი ყოველთვის 0-ია.</li>
          </ul>
        </div>
      </div>
    </div>
  `;
}

/* ==================== ROUND ENTRY MODAL ==================== */

function openRoundModal() {
  const n = activeGame.players.length;
  const activePlayerIds =
    n === 4
      ? activeGame.players
          .map((p) => p.id)
          .filter((id) => id !== activeGame.dealerIndex)
      : activeGame.players.map((p) => p.id);

  const form = {
    type: 'contract', // 'contract' | 'misere' | 'raspas' | 'manual'
    // contract
    level: 6,
    declarerId: activePlayerIds[0],
    whisterIds: [activePlayerIds[1]],
    declarerTricks: 6,
    whister1Tricks: 2,
    // misere
    misereDeclarerId: activePlayerIds[0],
    misereTricks: 0,
    // raspas
    raspasTricks: Object.fromEntries(activePlayerIds.map((id, idx) => [id, idx === 0 ? 4 : 3])),
    // manual
    manualPlayerId: activeGame.players[0].id,
    manualField: 'bullet', // 'bullet' | 'mountain' | 'whist'
    manualTargetId: activeGame.players[1].id,
    manualAmount: 2,
    manualNote: '',
  };

  function computeCurrentDelta() {
    if (form.type === 'contract') {
      const defenders = activePlayerIds.filter((id) => id !== form.declarerId);
      const validWhisters = form.whisterIds.filter((id) => defenders.includes(id));
      const defenseTricks = 10 - form.declarerTricks;
      const whisterTricks = {};

      if (validWhisters.length === 2) {
        const t1 = Math.max(0, Math.min(defenseTricks, Number(form.whister1Tricks) || 0));
        whisterTricks[validWhisters[0]] = t1;
        whisterTricks[validWhisters[1]] = defenseTricks - t1;
      }

      return {
        valid: true,
        delta: calculateContractDelta({
          level: form.level,
          declarerId: form.declarerId,
          activePlayerIds,
          whisterIds: validWhisters,
          declarerTricks: form.declarerTricks,
          whisterTricks,
          whistRule: activeGame.settings.whistRule,
        }),
      };
    }

    if (form.type === 'misere') {
      return {
        valid: true,
        delta: calculateMisereDelta({
          declarerId: form.misereDeclarerId,
          tricksTaken: form.misereTricks,
        }),
      };
    }

    if (form.type === 'raspas') {
      const sum = activePlayerIds.reduce((acc, id) => acc + (Number(form.raspasTricks[id]) || 0), 0);
      if (sum !== 10) {
        return {
          valid: false,
          error: `რასპასზე წრეების ჯამი უნდა იყოს 10 (ახლა არის ${sum})`,
        };
      }
      const mult = getRaspasMultiplier(activeGame.rounds, activeGame.settings.raspasMode);
      return {
        valid: true,
        delta: calculateRaspasDelta({
          tricksByPlayer: form.raspasTricks,
          multiplier: mult,
          raspasZeroBullet: activeGame.settings.raspasZeroBullet,
        }),
      };
    }

    // manual
    const amt = Number(form.manualAmount);
    if (!amt || Number.isNaN(amt)) {
      return { valid: false, error: 'შეიყვანეთ ნულისგან განსხვავებული რიცხვი' };
    }
    const bulletDelta = {};
    const mountainDelta = {};
    const whistDelta = {};
    if (form.manualField === 'bullet') bulletDelta[form.manualPlayerId] = amt;
    else if (form.manualField === 'mountain') mountainDelta[form.manualPlayerId] = amt;
    else {
      if (form.manualPlayerId === form.manualTargetId) {
        return { valid: false, error: 'აირჩიეთ სხვა მოწინააღმდეგე ვიზტისთვის' };
      }
      whistDelta[form.manualPlayerId] = { [form.manualTargetId]: amt };
    }
    return {
      valid: true,
      delta: {
        bulletDelta,
        mountainDelta,
        whistDelta,
        summary: form.manualNote.trim() || 'ხელით ჩაწერა',
      },
    };
  }

  function renderModal() {
    const pName = (id) => escapeHtml(activeGame.players[id].name);
    const defenders = activePlayerIds.filter((id) => id !== form.declarerId);
    const validWhisters = form.whisterIds.filter((id) => defenders.includes(id));
    const defenseTricks = 10 - form.declarerTricks;
    const calc = computeCurrentDelta();

    let bodyHtml = '';

    if (form.type === 'contract') {
      const stalingradHint =
        activeGame.settings.stalingrad && form.level === 6
          ? `<div style="font-size:0.78rem; color:var(--gold); margin-bottom:8px;">★ სტალინგრადი ჩართულია: 6♠-ზე ვიზტი სავალდებულოა</div>`
          : '';

      const whister2SplitHtml =
        validWhisters.length === 2 && defenseTricks > 0
          ? `
            <div class="form-group">
              <label class="form-label">წრეების განაწილება მოვიზტეებზე (სულ დაცვა: ${defenseTricks})</label>
              <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                <div>
                  <small style="color:var(--text-muted);">${pName(validWhisters[0])}</small>
                  <input class="form-input" type="number" id="w1TricksInput" min="0" max="${defenseTricks}" value="${Math.min(form.whister1Tricks, defenseTricks)}" />
                </div>
                <div>
                  <small style="color:var(--text-muted);">${pName(validWhisters[1])} (ავტო)</small>
                  <input class="form-input" type="number" id="w2TricksDisplay" disabled value="${defenseTricks - Math.min(form.whister1Tricks, defenseTricks)}" />
                </div>
              </div>
            </div>
          `
          : '';

      bodyHtml = `
        <div class="form-group">
          <label class="form-label">კონტრაქტი</label>
          <div class="segmented">
            ${[6, 7, 8, 9, 10]
              .map(
                (lvl) =>
                  `<button type="button" class="seg-btn ${form.level === lvl ? 'active' : ''}" data-lvl="${lvl}">${lvl} (${CONTRACT_PRICES[lvl]}ქ)</button>`
              )
              .join('')}
          </div>
        </div>
        ${stalingradHint}

        <div class="form-group">
          <label class="form-label">ვინ ითამაშა?</label>
          <div class="segmented">
            ${activePlayerIds
              .map(
                (id) =>
                  `<button type="button" class="seg-btn ${form.declarerId === id ? 'active' : ''}" data-decl="${id}">${pName(id)}</button>`
              )
              .join('')}
          </div>
        </div>

        <div class="form-group">
          <label class="form-label">ვინ ივიზტა? (დააწკაპეთ ასარჩევად / მოსახსნელად)</label>
          <div class="segmented">
            ${defenders
              .map(
                (id) =>
                  `<button type="button" class="seg-btn ${validWhisters.includes(id) ? 'active' : ''}" data-whist="${id}">
                     ${validWhisters.includes(id) ? '✓ ' : ''}${pName(id)}
                   </button>`
              )
              .join('')}
            <button type="button" class="seg-btn ${validWhisters.length === 0 ? 'active' : ''}" id="noWhistBtn">უვიზტო (პასი)</button>
          </div>
        </div>

        ${
          validWhisters.length > 0
            ? `
              <div class="form-group">
                <label class="form-label">მოთამაშის (${pName(form.declarerId)}) აღებული წრეები: <strong>${form.declarerTricks}</strong> (დაცვა: ${defenseTricks})</label>
                <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(42px, 1fr)); gap:6px;">
                  ${Array.from({ length: 11 }, (_, t) => t)
                    .map(
                      (t) =>
                        `<button type="button" class="seg-btn" style="min-width:0; padding:7px 4px; ${
                          form.declarerTricks === t ? 'background:var(--gold); color:#102418; border-color:var(--gold);' : ''
                        }" data-dtricks="${t}">${t}</button>`
                    )
                    .join('')}
                </div>
                <small style="color:var(--text-muted); display:block; margin-top:4px;">
                  საჭირო ვიზტი: ${REQUIRED_WHISTS[form.level]} წრე
                </small>
              </div>
              ${whister2SplitHtml}
            `
            : ''
        }
      `;
    } else if (form.type === 'misere') {
      bodyHtml = `
        <div class="form-group">
          <label class="form-label">ვინ ითამაშა მიზერი?</label>
          <div class="segmented">
            ${activePlayerIds
              .map(
                (id) =>
                  `<button type="button" class="seg-btn ${form.misereDeclarerId === id ? 'active' : ''}" data-mdecl="${id}">${pName(id)}</button>`
              )
              .join('')}
          </div>
        </div>

        <div class="form-group">
          <label class="form-label">აღებული წრეები (0 = შესრულდა)</label>
          <div class="segmented">
            ${[0, 1, 2, 3, 4, 5, 6]
              .map(
                (t) =>
                  `<button type="button" class="seg-btn" style="min-width:46px; ${
                    form.misereTricks === t ? 'background:var(--gold); color:#102418; border-color:var(--gold);' : ''
                  }" data-mtricks="${t}">${t}</button>`
              )
              .join('')}
          </div>
        </div>
      `;
    } else if (form.type === 'raspas') {
      const mult = getRaspasMultiplier(activeGame.rounds, activeGame.settings.raspasMode);
      bodyHtml = `
        <div style="margin-bottom:10px; font-size:0.86rem; color:var(--gold);">
          მიმდინარე კოეფიციენტი: <strong>×${mult}</strong>
          ${activeGame.settings.raspasZeroBullet ? ' · 0 წრე = +1 პულია' : ''}
        </div>
        ${activePlayerIds
          .map(
            (id) => `
              <div class="form-group">
                <label class="form-label">${pName(id)} — აღებული წრეები</label>
                <input class="form-input" type="number" min="0" max="10" data-rtricks="${id}" value="${form.raspasTricks[id] ?? 0}" />
              </div>
            `
          )
          .join('')}
      `;
    } else {
      bodyHtml = `
        <div class="form-group">
          <label class="form-label">მოთამაშე</label>
          <select class="form-select" id="manualPlayerSelect">
            ${activeGame.players
              .map((p) => `<option value="${p.id}" ${form.manualPlayerId === p.id ? 'selected' : ''}>${escapeHtml(p.name)}</option>`)
              .join('')}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">სად ჩაიწეროს?</label>
          <select class="form-select" id="manualFieldSelect">
            <option value="bullet" ${form.manualField === 'bullet' ? 'selected' : ''}>პულია</option>
            <option value="mountain" ${form.manualField === 'mountain' ? 'selected' : ''}>მთა</option>
            <option value="whist" ${form.manualField === 'whist' ? 'selected' : ''}>ვიზტი (მოწინააღმდეგეზე)</option>
          </select>
        </div>
        ${
          form.manualField === 'whist'
            ? `
              <div class="form-group">
                <label class="form-label">ვისზე ეწერება ვიზტი?</label>
                <select class="form-select" id="manualTargetSelect">
                  ${activeGame.players
                    .map((p) => `<option value="${p.id}" ${form.manualTargetId === p.id ? 'selected' : ''}>${escapeHtml(p.name)}</option>`)
                    .join('')}
                </select>
              </div>
            `
            : ''
        }
        <div class="form-group">
          <label class="form-label">რაოდენობა (შეიძლება უარყოფითიც შესასწორებლად)</label>
          <input class="form-input" type="number" id="manualAmountInput" value="${form.manualAmount}" />
        </div>
        <div class="form-group">
          <label class="form-label">კომენტარი (არასავალდებულო)</label>
          <input class="form-input" type="text" id="manualNoteInput" value="${escapeHtml(form.manualNote)}" placeholder="მაგ., შეცდომის გასწორება" />
        </div>
      `;
    }

    function buildPreviewHtml(c) {
      return c.valid
        ? `
          <div class="preview-box">
            <h4>წინასწარი შედეგი</h4>
            <div class="preview-line"><strong>${escapeHtml(c.delta.summary)}</strong></div>
            <div class="preview-line" style="color:var(--text-muted);">${escapeHtml(formatDeltaSummary(c.delta, activeGame.players))}</div>
          </div>
        `
        : `<div class="error-text">⚠ ${escapeHtml(c.error)}</div>`;
    }

    function updatePreviewOnly() {
      const c = computeCurrentDelta();
      const box = document.getElementById('modalPreviewSlot');
      if (box) box.innerHTML = buildPreviewHtml(c);
      const saveBtn = document.getElementById('saveRoundBtn');
      if (saveBtn) saveBtn.disabled = !c.valid;
    }

    const previewHtml = `<div id="modalPreviewSlot">${buildPreviewHtml(calc)}</div>`;

    openModal(`
      <div class="modal-head">
        <h2>ხელის ჩაწერა (#${activeGame.rounds.length + 1})</h2>
        <button class="icon-close" id="closeModalBtn" aria-label="დახურვა">✕</button>
      </div>

      <div class="tabs" style="margin-bottom:14px;">
        <button class="tab-btn ${form.type === 'contract' ? 'active' : ''}" data-mtype="contract">კონტრაქტი</button>
        <button class="tab-btn ${form.type === 'misere' ? 'active' : ''}" data-mtype="misere">მიზერი</button>
        <button class="tab-btn ${form.type === 'raspas' ? 'active' : ''}" data-mtype="raspas">რასპასი</button>
        <button class="tab-btn ${form.type === 'manual' ? 'active' : ''}" data-mtype="manual">ხელით</button>
      </div>

      ${bodyHtml}
      ${previewHtml}

      <div class="modal-footer">
        <button class="btn btn-outline" id="cancelModalBtn">გაუქმება</button>
        <button class="btn btn-gold" id="saveRoundBtn" ${calc.valid ? '' : 'disabled'}>✓ შენახვა</button>
      </div>
    `);

    // მოდალის ივენთები
    document.getElementById('closeModalBtn').addEventListener('click', closeModal);
    document.getElementById('cancelModalBtn').addEventListener('click', closeModal);

    modalContent.querySelectorAll('[data-mtype]').forEach((btn) => {
      btn.addEventListener('click', () => {
        form.type = btn.dataset.mtype;
        renderModal();
      });
    });

    modalContent.querySelectorAll('[data-lvl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        form.level = Number(btn.dataset.lvl);
        form.declarerTricks = form.level;
        form.whister1Tricks = Math.floor((10 - form.level) / 2);
        renderModal();
      });
    });

    modalContent.querySelectorAll('[data-decl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        form.declarerId = Number(btn.dataset.decl);
        const nextDefs = activePlayerIds.filter((id) => id !== form.declarerId);
        form.whisterIds = [nextDefs[0]];
        renderModal();
      });
    });

    modalContent.querySelectorAll('[data-whist]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.whist);
        if (form.whisterIds.includes(id)) {
          form.whisterIds = form.whisterIds.filter((x) => x !== id);
        } else {
          form.whisterIds = [...form.whisterIds, id];
        }
        renderModal();
      });
    });

    document.getElementById('noWhistBtn')?.addEventListener('click', () => {
      form.whisterIds = [];
      renderModal();
    });

    modalContent.querySelectorAll('[data-dtricks]').forEach((btn) => {
      btn.addEventListener('click', () => {
        form.declarerTricks = Number(btn.dataset.dtricks);
        form.whister1Tricks = Math.floor((10 - form.declarerTricks) / 2);
        renderModal();
      });
    });

    document.getElementById('w1TricksInput')?.addEventListener('input', (e) => {
      form.whister1Tricks = Number(e.target.value) || 0;
      const w2El = document.getElementById('w2TricksDisplay');
      if (w2El) w2El.value = Math.max(0, defenseTricks - Math.min(form.whister1Tricks, defenseTricks));
      updatePreviewOnly();
    });

    modalContent.querySelectorAll('[data-mdecl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        form.misereDeclarerId = Number(btn.dataset.mdecl);
        renderModal();
      });
    });

    modalContent.querySelectorAll('[data-mtricks]').forEach((btn) => {
      btn.addEventListener('click', () => {
        form.misereTricks = Number(btn.dataset.mtricks);
        renderModal();
      });
    });

    modalContent.querySelectorAll('[data-rtricks]').forEach((inp) => {
      inp.addEventListener('input', (e) => {
        form.raspasTricks[Number(inp.dataset.rtricks)] = Number(e.target.value) || 0;
        updatePreviewOnly();
      });
    });

    document.getElementById('manualPlayerSelect')?.addEventListener('change', (e) => {
      form.manualPlayerId = Number(e.target.value);
      renderModal();
    });
    document.getElementById('manualFieldSelect')?.addEventListener('change', (e) => {
      form.manualField = e.target.value;
      renderModal();
    });
    document.getElementById('manualTargetSelect')?.addEventListener('change', (e) => {
      form.manualTargetId = Number(e.target.value);
      renderModal();
    });
    document.getElementById('manualAmountInput')?.addEventListener('input', (e) => {
      form.manualAmount = e.target.value;
      updatePreviewOnly();
    });
    document.getElementById('manualNoteInput')?.addEventListener('input', (e) => {
      form.manualNote = e.target.value;
    });

    document.getElementById('saveRoundBtn')?.addEventListener('click', () => {
      const finalCalc = computeCurrentDelta();
      if (!finalCalc.valid) return;

      const declarerTag =
        form.type === 'contract'
          ? `${activeGame.players[form.declarerId].name}: `
          : form.type === 'misere'
          ? `${activeGame.players[form.misereDeclarerId].name}: `
          : '';

      activeGame.rounds.push({
        id: `r_${Date.now()}`,
        type: form.type,
        summary: `${declarerTag}${finalCalc.delta.summary}`,
        delta: finalCalc.delta,
      });

      if (activeGame.players.length === 4) {
        activeGame.dealerIndex = (activeGame.dealerIndex + 1) % activeGame.players.length;
      }

      saveActiveGame(activeGame);
      closeModal();
      showToast('დარიგება ჩაიწერა!');
      render();
    });
  }

  renderModal();
}

/* ==================== SETTLEMENT VIEW ==================== */

function renderSettlement() {
  const game = historyPreviewGame || activeGame;
  if (!game) {
    currentView = 'setup';
    render();
    return;
  }

  const res = calculateSettlement(game);
  const isReadOnly = Boolean(historyPreviewGame);
  const hasMoney = game.settings.whistValue > 0;
  const cur = game.settings.currency || '₾';

  const rowsHtml = game.players
    .map((p) => {
      const i = p.id;
      const bal = res.balances[i];
      const balCls = bal > 0 ? 'val-pos' : bal < 0 ? 'val-neg' : '';
      const sign = bal > 0 ? '+' : '';
      const moneyStr = hasMoney
        ? ` (${sign}${(bal * game.settings.whistValue).toFixed(2)} ${cur})`
        : '';

      return `
        <tr>
          <td><strong>${escapeHtml(p.name)}</strong></td>
          <td>${res.initialBullets[i]}</td>
          <td>${res.initialMountains[i]}${res.bulletGapToMountain[i] > 0 ? ` (+${res.bulletGapToMountain[i]})` : ''}</td>
          <td>${res.afterAmnestyMountains[i]}</td>
          <td>${res.mountainWhistsPerOpponent[i]} × ${game.players.length - 1}</td>
          <td class="${balCls}">${sign}${bal}${moneyStr}</td>
        </tr>
      `;
    })
    .join('');

  const transfersHtml =
    res.transfers.length > 0
      ? res.transfers
          .map(
            (t) => `
              <div class="transfer-card">
                <div>
                  <strong>${escapeHtml(t.fromName)}</strong> → <strong>${escapeHtml(t.toName)}</strong>
                </div>
                <div style="font-weight:800; color:var(--gold);">
                  ${t.whists} ვიზტი${t.money !== null ? ` (${t.money.toFixed(2)} ${cur})` : ''}
                </div>
              </div>
            `
          )
          .join('')
      : `<p style="color:var(--text-muted);">ყველა მოთამაშე ნულზეა — გადახდა არავის უწევს.</p>`;

  const mobileCardsHtml = game.players
    .map((p) => {
      const i = p.id;
      const bal = res.balances[i];
      const balCls = bal > 0 ? 'val-pos' : bal < 0 ? 'val-neg' : '';
      const sign = bal > 0 ? '+' : '';
      const moneyStr = hasMoney
        ? ` (${sign}${(bal * game.settings.whistValue).toFixed(2)} ${cur})`
        : '';

      return `
        <div class="settle-card">
          <div class="settle-card-head">
            <span>${escapeHtml(p.name)}</span>
            <span class="${balCls}">${sign}${bal} ვ.${moneyStr}</span>
          </div>
          <div class="settle-card-grid">
            <div>პულია: <strong>${res.initialBullets[i]}</strong></div>
            <div>მთა: <strong>${res.initialMountains[i]}${res.bulletGapToMountain[i] > 0 ? ` (+${res.bulletGapToMountain[i]})` : ''}</strong></div>
            <div>ამნისტია: <strong>${res.afterAmnestyMountains[i]}</strong></div>
            <div>მთის ვიზტი: <strong>${res.mountainWhistsPerOpponent[i]} × ${game.players.length - 1}</strong></div>
          </div>
        </div>
      `;
    })
    .join('');

  appRoot.innerHTML = `
    <div class="panel">
      <div class="panel-title">
        <span>🧮 სოჭის პულიის საბოლოო გაანგარიშება</span>
        <span class="badge badge-gold">კლასიკური დამრგვალება · ${game.rounds.length} დარიგება</span>
      </div>

      <div class="settle-table-wrap">
        <table class="settle-table">
          <thead>
            <tr>
              <th>მოთამაშე</th>
              <th>პულია</th>
              <th>მთა (+პულიის დანაკლისი)</th>
              <th>ამნისტიის შემდეგ</th>
              <th>მთის ვიზტი (თითოზე)</th>
              <th>საბოლოო ბალანსი</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>

      <div class="settle-mobile-cards">
        ${mobileCardsHtml}
      </div>

      <h3 style="color:var(--gold); font-size:1rem; margin:14px 0 10px;">ვინ ვის უხდის</h3>
      ${transfersHtml}

      <div style="display:flex; gap:10px; flex-wrap:wrap; margin-top:20px;">
        <button class="btn btn-outline" id="backFromSettleBtn">
          ← ${isReadOnly ? 'დაბრუნება არქივში' : 'დაბრუნება პულიაზე'}
        </button>
        <button class="btn btn-outline" id="copyResultBtn">📋 შედეგის კოპირება</button>
        ${
          !isReadOnly
            ? `<button class="btn btn-gold" id="finishArchiveBtn">✓ დასრულება და არქივში შენახვა</button>`
            : ''
        }
      </div>
    </div>
  `;

  document.getElementById('backFromSettleBtn').addEventListener('click', () => {
    if (isReadOnly) {
      historyPreviewGame = null;
      currentView = 'history';
    } else {
      currentView = 'game';
    }
    render();
  });

  document.getElementById('copyResultBtn').addEventListener('click', async () => {
    const lines = [
      `♠ Preferans-BB — სოჭის პულია (${game.players.length} მოთამაშე, ${game.rounds.length} დარიგება)`,
      '',
      ...game.players.map((p) => {
        const b = res.balances[p.id];
        const sign = b > 0 ? '+' : '';
        const m = hasMoney ? ` (${sign}${(b * game.settings.whistValue).toFixed(2)} ${cur})` : '';
        return `• ${p.name}: ${sign}${b} ვიზტი${m}`;
      }),
    ];
    if (res.transfers.length > 0) {
      lines.push('', 'გადახდები:');
      res.transfers.forEach((t) => {
        const m = t.money !== null ? ` (${t.money.toFixed(2)} ${cur})` : '';
        lines.push(`  ${t.fromName} → ${t.toName}: ${t.whists} ვიზტი${m}`);
      });
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      showToast('შედეგი დაკოპირდა!');
    } catch {
      showToast('კოპირება ვერ მოხერხდა');
    }
  });

  document.getElementById('finishArchiveBtn')?.addEventListener('click', () => {
    activeGame.status = 'finished';
    activeGame.finishedAt = new Date().toISOString();
    saveGameToHistory(activeGame);
    activeGame = null;
    saveActiveGame(null);
    currentView = 'history';
    showToast('თამაში დასრულდა და შეინახა არქივში!');
    render();
  });
}

/* ==================== HISTORY VIEW ==================== */

function renderHistory() {
  const history = loadGameHistory();

  if (history.length === 0) {
    appRoot.innerHTML = `
      <div class="panel empty-state">
        არქივი ჯერ ცარიელია. დასრულებული პულიები აქ გამოჩნდება.
      </div>
    `;
    return;
  }

  const cards = history
    .map((g) => {
      const res = calculateSettlement(g);
      const dateStr = new Date(g.finishedAt || g.createdAt).toLocaleString('ka-GE', {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
      const summary = g.players
        .map((p) => {
          const b = res.balances[p.id];
          return `${escapeHtml(p.name)} (${b > 0 ? '+' : ''}${b})`;
        })
        .join(' · ');

      return `
        <div class="history-card">
          <div>
            <div style="font-weight:700;">${summary}</div>
            <div style="font-size:0.8rem; color:var(--text-muted); margin-top:3px;">
              ${dateStr} · პულია ${g.settings.targetBullet} · ${g.rounds.length} დარიგება
            </div>
          </div>
          <div style="display:flex; gap:8px;">
            <button class="btn btn-outline btn-sm" data-open-hist="${g.id}">ნახვა</button>
            <button class="btn btn-danger btn-sm" data-del-hist="${g.id}">წაშლა</button>
          </div>
        </div>
      `;
    })
    .join('');

  appRoot.innerHTML = `
    <div class="panel">
      <h2 class="panel-title">დასრულებული პულიების არქივი</h2>
      <div class="history-grid">${cards}</div>
    </div>
  `;

  appRoot.querySelectorAll('[data-open-hist]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const found = loadGameHistory().find((g) => g.id === btn.dataset.openHist);
      if (!found) return;
      historyPreviewGame = found;
      currentView = 'settlement';
      render();
    });
  });

  appRoot.querySelectorAll('[data-del-hist]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!confirm('წავშალოთ ეს თამაში არქივიდან?')) return;
      deleteGameFromHistory(btn.dataset.delHist);
      showToast('წაიშალა არქივიდან');
      render();
    });
  });
}

/* ==================== MAIN RENDER ==================== */

function renderMobileBottomBar() {
  if (currentView !== 'game' || !activeGame) {
    mobileBottomBar.classList.add('hidden');
    mobileBottomBar.innerHTML = '';
    return;
  }

  mobileBottomBar.classList.remove('hidden');
  mobileBottomBar.innerHTML = `
    <button class="btn btn-gold" id="mobAddRoundBtn">+ ხელის ჩაწერა</button>
    <button class="btn btn-outline" id="mobUndoBtn" ${activeGame.rounds.length === 0 ? 'disabled' : ''} aria-label="გაუქმება">↩</button>
    <button class="btn btn-outline" id="mobSettleBtn">🧮 დახურვა</button>
  `;

  document.getElementById('mobAddRoundBtn').addEventListener('click', () => openRoundModal());
  document.getElementById('mobUndoBtn')?.addEventListener('click', () => {
    document.getElementById('undoRoundBtn')?.click();
  });
  document.getElementById('mobSettleBtn').addEventListener('click', () => {
    currentView = 'settlement';
    render();
  });
}

function render() {
  renderHeader();
  if (currentView === 'setup') renderSetup();
  else if (currentView === 'game') renderGame();
  else if (currentView === 'settlement') renderSettlement();
  else if (currentView === 'history') renderHistory();
  renderMobileBottomBar();
}

render();
