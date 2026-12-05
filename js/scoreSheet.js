import { computeGameState, calculateSettlement } from './sochiEngine.js';

/**
 * უსაფრთხო HTML ესქეიპი
 */
export function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * აგებს კლასიკური პულიის ფურცლის HTML-ს
 */
export function renderPaperScoreSheet(game, { showLiveBalance = false } = {}) {
  const state = computeGameState(game);
  const settlement = showLiveBalance ? calculateSettlement(game) : null;
  const n = game.players.length;
  const target = game.settings.targetBullet;

  const sectorsHtml = game.players
    .map((player) => {
      const i = player.id;
      const isDealer = n === 4 && game.dealerIndex === i;
      const bulletVal = state.bullets[i];
      const mountainVal = state.mountains[i];
      const bulletTrail = state.bulletHistory[i].join(' · ');
      const mountainTrail = state.mountainHistory[i].join(' · ');

      let balanceBadge = '';
      if (settlement) {
        const bal = settlement.balances[i];
        const cls = bal > 0 ? 'pos' : bal < 0 ? 'neg' : 'zero';
        const sign = bal > 0 ? '+' : '';
        balanceBadge = `<span class="live-balance ${cls}" title="მიმდინარე ბალანსი ვიზტებში">${sign}${bal}</span>`;
      }

      const opponents = game.players.filter((p) => p.id !== i);
      const whistsHtml = opponents
        .map((opp) => {
          const total = state.whists[i][opp.id];
          const trail = state.whistHistory[i][opp.id].join(' · ');
          return `
            <div class="whist-col">
              <div class="whist-opp" title="${escapeHtml(opp.name)}-ზე">→ ${escapeHtml(opp.name)}</div>
              <div class="whist-total">${total}</div>
              <div class="whist-trail">${trail || '—'}</div>
            </div>
          `;
        })
        .join('');

      const closedMark = bulletVal >= target ? ' ✓' : '';

      return `
        <section class="player-sector ${isDealer ? 'is-dealer' : ''}">
          <div class="sector-head">
            <div class="sector-name">
              <span>${escapeHtml(player.name)}</span>
              ${isDealer ? '<span class="dealer-pill">პრიკუპზე</span>' : ''}
            </div>
            ${balanceBadge}
          </div>

          <div class="sector-top-row">
            <div class="metric-box">
              <div class="metric-label">
                <span>პულია</span>
                <span>/ ${target}${closedMark}</span>
              </div>
              <div class="metric-value bullet">${bulletVal}</div>
              <div class="metric-trail">${bulletTrail || '—'}</div>
            </div>

            <div class="metric-box">
              <div class="metric-label">
                <span>მთა</span>
              </div>
              <div class="metric-value mountain">${mountainVal}</div>
              <div class="metric-trail">${mountainTrail || '—'}</div>
            </div>
          </div>

          <div class="whists-area">
            <div class="whists-title">ვიზტები</div>
            <div class="whists-cols">
              ${whistsHtml}
            </div>
          </div>
        </section>
      `;
    })
    .join('');

  return `
    <div class="paper-sheet">
      <div class="paper-header">
        <div class="paper-target">
          <div class="target-circle">${target}</div>
          <div>
            <div>სოჭის პულია (${n} მოთამაშე)</div>
            <small style="color: var(--sheet-muted); font-weight: 500;">
              დარიგებები: ${game.rounds.length}
              ${state.allClosed ? ' · ყველა პულია დახურულია!' : ''}
            </small>
          </div>
        </div>
        <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
          <button class="btn btn-sm sheet-toggle-btn" id="toggleLiveBalanceBtn">
            ${showLiveBalance ? '👁 ბალანსის დამალვა' : '👁 მიმდინარე ბალანსი'}
          </button>
        </div>
      </div>

      <div class="sheet-grid players-${n}">
        ${sectorsHtml}
      </div>
    </div>
  `;
}
