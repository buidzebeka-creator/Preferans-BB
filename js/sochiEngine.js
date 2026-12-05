/**
 * სოჭის პრეფერანსის დათვლის ძრავა (Sochi Preferans Scoring Engine)
 * სუფთა ფუნქციები — DOM-ის გარეშე, 100% ტესტირებადი.
 */

export const CONTRACT_PRICES = {
  6: 2,
  7: 4,
  8: 6,
  9: 8,
  10: 10,
};

export const REQUIRED_WHISTS = {
  6: 4,
  7: 2,
  8: 1,
  9: 1,
  10: 0,
};

export const DEFAULT_SETTINGS = {
  targetBullet: 20,
  whistRule: 'responsible', // 'responsible' | 'half' | 'gentleman'
  raspasMode: 'fixed1', // 'fixed1' | 'prog123' | 'prog124'
  raspasZeroBullet: true, // 0 წრეზე +1 პულიაში
  amerikanka: true, // პულიის დახურვის შემდეგ სხვისი დახმარება
  stalingrad: false, // 6♠-ზე სავალდებულო ვიზტი (მინიშნება)
  whistValue: 0, // 1 ვიზტის ფასი (0 = მხოლოდ ვიზტები)
  currency: '₾',
};

/**
 * ქმნის ახალ თამაშს
 */
export function createGame({ players, settings = {} }) {
  const cleanPlayers = players.map((name, idx) => ({
    id: idx,
    name: name.trim() || `მოთამაშე ${idx + 1}`,
  }));

  return {
    id: `game_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
    finishedAt: null,
    status: 'active', // 'active' | 'finished'
    players: cleanPlayers,
    settings: { ...DEFAULT_SETTINGS, ...settings },
    dealerIndex: 0,
    rounds: [],
  };
}

/**
 * აბრუნებს რასპასის კოეფიციენტს მიმდინარე მიყოლებითი რასპასების მიხედვით
 */
export function getRaspasMultiplier(rounds, raspasMode) {
  if (raspasMode === 'fixed1') return 1;

  let consecutive = 0;
  for (let i = rounds.length - 1; i >= 0; i--) {
    if (rounds[i].type === 'raspas') {
      consecutive++;
    } else {
      break;
    }
  }

  if (raspasMode === 'prog123') {
    const seq = [1, 2, 3];
    return seq[Math.min(consecutive, seq.length - 1)];
  }
  if (raspasMode === 'prog124') {
    const seq = [1, 2, 4];
    return seq[Math.min(consecutive, seq.length - 1)];
  }
  return 1;
}

/**
 * ითვლის ერთი კონტრაქტის (6..10) შედეგს
 * @param {Object} params
 * @param {number} params.level - 6..10
 * @param {number} params.declarerId - მოთამაშის ID
 * @param {number[]} params.activePlayerIds - ამ ხელში მონაწილე 3 მოთამაშე
 * @param {number[]} params.whisterIds - მოვიზტეების ID-ები (0, 1 ან 2)
 * @param {number} params.declarerTricks - მოთამაშის აღებული წრეები (0..10)
 * @param {Object<number, number>} params.whisterTricks - თითოეული მოვიზტის წრეები
 * @param {string} params.whistRule - 'responsible' | 'half' | 'gentleman'
 */
export function calculateContractDelta({
  level,
  declarerId,
  activePlayerIds,
  whisterIds,
  declarerTricks,
  whisterTricks = {},
  whistRule = 'responsible',
}) {
  const price = CONTRACT_PRICES[level];
  const reqWhists = REQUIRED_WHISTS[level];
  const defenders = activePlayerIds.filter((id) => id !== declarerId);

  const bulletDelta = {};
  const mountainDelta = {};
  const whistDelta = {}; // whistDelta[fromId][onId] = amount

  const addBullet = (id, v) => {
    if (!v) return;
    bulletDelta[id] = (bulletDelta[id] || 0) + v;
  };
  const addMountain = (id, v) => {
    if (!v) return;
    mountainDelta[id] = (mountainDelta[id] || 0) + v;
  };
  const addWhist = (fromId, onId, v) => {
    if (!v) return;
    if (!whistDelta[fromId]) whistDelta[fromId] = {};
    whistDelta[fromId][onId] = (whistDelta[fromId][onId] || 0) + v;
  };

  // უვიზტო (ორივემ პასი)
  if (whisterIds.length === 0) {
    addBullet(declarerId, price);
    return {
      bulletDelta,
      mountainDelta,
      whistDelta,
      summary: `${level}-იანი (უვიზტო) — +${price} პულიაში`,
    };
  }

  const totalDefenseTricks = 10 - declarerTricks;

  // მოთამაშემ შეასრულა კონტრაქტი
  if (declarerTricks >= level) {
    addBullet(declarerId, price);

    // ვიზტები მოვიზტეებს
    if (whisterIds.length === 1) {
      const wId = whisterIds[0];
      // 1 მოვიზტეს ეწერება მთელი დაცვის წრეები
      const wTricks = totalDefenseTricks;
      addWhist(wId, declarerId, wTricks * price);

      // ქვემოთ წასული ვიზტი (ნორმის ვერშესრულება)
      if (wTricks < reqWhists && whistRule !== 'gentleman') {
        const shortfall = reqWhists - wTricks;
        const penaltyPerTrick = whistRule === 'half' ? price / 2 : price;
        addMountain(wId, shortfall * penaltyPerTrick);
      }
    } else if (whisterIds.length === 2) {
      const [w1, w2] = whisterIds;
      const t1 = Number(whisterTricks[w1] ?? 0);
      const t2 = Number(whisterTricks[w2] ?? totalDefenseTricks - t1);

      addWhist(w1, declarerId, t1 * price);
      addWhist(w2, declarerId, t2 * price);

      const combined = t1 + t2;
      if (combined < reqWhists && whistRule !== 'gentleman') {
        const penaltyPerTrick = whistRule === 'half' ? price / 2 : price;

        if (reqWhists === 1) {
          // 8-იანზე და 9-იანზე (ნორმა 1): ორივემ 0 აიღო -> შუაზე ნაწილდება
          // price არის 6 ან 8 -> ნახევარი ყოველთვის მთელი რიცხვია (3 ან 4)
          const halfPenalty = (1 * penaltyPerTrick) / 2;
          addMountain(w1, halfPenalty);
          addMountain(w2, halfPenalty);
        } else {
          // 6-იანი (ნორმა 4, თითოს 2) ან 7-იანი (ნორმა 2, თითოს 1)
          const indivNorm = reqWhists / 2;
          if (t1 < indivNorm && t2 < indivNorm) {
            addMountain(w1, (indivNorm - t1) * penaltyPerTrick);
            addMountain(w2, (indivNorm - t2) * penaltyPerTrick);
          } else if (t1 < indivNorm) {
            const shortfall = reqWhists - combined;
            addMountain(w1, shortfall * penaltyPerTrick);
          } else if (t2 < indivNorm) {
            const shortfall = reqWhists - combined;
            addMountain(w2, shortfall * penaltyPerTrick);
          }
        }
      }
    }

    return {
      bulletDelta,
      mountainDelta,
      whistDelta,
      summary: `${level}-იანი შესრულდა (${declarerTricks} წრე) — +${price} პულია`,
    };
  }

  // რემიზი (მოთამაშემ წააგო)
  const undertricks = level - declarerTricks;
  addMountain(declarerId, undertricks * price);

  // კონსოლაცია + აღებული წრეების ვიზტები
  if (whisterIds.length === 1) {
    const wId = whisterIds[0];
    const passerId = defenders.find((id) => id !== wId);

    // მოვიზტე იღებს თავის წრეებს + კონსოლაციას
    addWhist(wId, declarerId, (totalDefenseTricks + undertricks) * price);
    // პასის მიმცემი სოჭში იღებს კონსოლაციას
    if (passerId !== undefined) {
      addWhist(passerId, declarerId, undertricks * price);
    }
  } else {
    // ორივე მოვიზტეა: თითოეული იღებს თავის წრეებს + კონსოლაციას
    const [w1, w2] = whisterIds;
    const t1 = Number(whisterTricks[w1] ?? 0);
    const t2 = Number(whisterTricks[w2] ?? totalDefenseTricks - t1);

    addWhist(w1, declarerId, (t1 + undertricks) * price);
    addWhist(w2, declarerId, (t2 + undertricks) * price);
  }

  return {
    bulletDelta,
    mountainDelta,
    whistDelta,
    summary: `${level}-იანი რემიზი (-${undertricks}) — +${undertricks * price} მთა`,
  };
}

/**
 * ითვლის მიზერის შედეგს
 */
export function calculateMisereDelta({ declarerId, tricksTaken }) {
  const bulletDelta = {};
  const mountainDelta = {};
  const whistDelta = {};

  if (tricksTaken === 0) {
    bulletDelta[declarerId] = 10;
    return {
      bulletDelta,
      mountainDelta,
      whistDelta,
      summary: `მიზერი შესრულდა — +10 პულია`,
    };
  }

  const penalty = tricksTaken * 10;
  mountainDelta[declarerId] = penalty;
  return {
    bulletDelta,
    mountainDelta,
    whistDelta,
    summary: `მიზერი წააგო (${tricksTaken} წრე) — +${penalty} მთა`,
  };
}

/**
 * ითვლის რასპასის შედეგს
 */
export function calculateRaspasDelta({
  tricksByPlayer,
  multiplier = 1,
  raspasZeroBullet = true,
}) {
  const bulletDelta = {};
  const mountainDelta = {};
  const whistDelta = {};

  for (const [idStr, tricks] of Object.entries(tricksByPlayer)) {
    const id = Number(idStr);
    const t = Number(tricks);
    if (t === 0 && raspasZeroBullet) {
      bulletDelta[id] = 1;
    } else if (t > 0) {
      mountainDelta[id] = t * multiplier;
    }
  }

  const multLabel = multiplier > 1 ? ` (×${multiplier})` : '';
  return {
    bulletDelta,
    mountainDelta,
    whistDelta,
    summary: `რასპასი${multLabel}`,
  };
}

/**
 * აგებს სრულ მიმდინარე მდგომარეობას ყველა დარიგების (rounds) მიხედვით.
 * მხარს უჭერს ამერიკანკას (პულიის დახურვის შემდეგ სხვისი დახმარება).
 */
export function computeGameState(game) {
  const n = game.players.length;
  const target = game.settings.targetBullet;
  const amerikanka = game.settings.amerikanka;

  const bullets = Array(n).fill(0);
  const mountains = Array(n).fill(0);
  // whists[i][j] = რამდენი ვიზტი უწერია i-ს j-ზე
  const whists = Array.from({ length: n }, () => Array(n).fill(0));

  // ისტორიის ჩანაწერები პულიის ფურცლისთვის (თითოეული ცვლილება)
  const bulletHistory = Array.from({ length: n }, () => []);
  const mountainHistory = Array.from({ length: n }, () => []);
  const whistHistory = Array.from({ length: n }, () =>
    Array.from({ length: n }, () => [])
  );

  for (const round of game.rounds) {
    const { bulletDelta = {}, mountainDelta = {}, whistDelta = {} } = round.delta;

    // 1. მთის ცვლილებები
    for (const [idStr, val] of Object.entries(mountainDelta)) {
      const id = Number(idStr);
      if (val !== 0) {
        mountains[id] = roundNum(mountains[id] + val);
        mountainHistory[id].push(mountains[id]);
      }
    }

    // 2. ვიზტების ცვლილებები
    for (const [fromStr, targets] of Object.entries(whistDelta)) {
      const fromId = Number(fromStr);
      for (const [onStr, val] of Object.entries(targets)) {
        const onId = Number(onStr);
        if (val !== 0) {
          whists[fromId][onId] = roundNum(whists[fromId][onId] + val);
          whistHistory[fromId][onId].push(whists[fromId][onId]);
        }
      }
    }

    // 3. პულიის ცვლილებები (+ ამერიკანკა)
    for (const [idStr, val] of Object.entries(bulletDelta)) {
      const id = Number(idStr);
      if (val === 0) continue;

      if (val < 0) {
        bullets[id] = Math.max(0, roundNum(bullets[id] + val));
        bulletHistory[id].push(bullets[id]);
        continue;
      }

      let remaining = val;

      // ჯერ საკუთარი პულია ივსება target-მდე
      if (bullets[id] < target) {
        const needed = target - bullets[id];
        const toSelf = Math.min(remaining, needed);
        bullets[id] = roundNum(bullets[id] + toSelf);
        bulletHistory[id].push(bullets[id]);
        remaining = roundNum(remaining - toSelf);
      }

      // თუ დარჩა ზედმეტი პულია:
      if (remaining > 0 && amerikanka) {
        // დავეხმაროთ მას, ვისაც ყველაზე მეტი პულია აქვს და ჯერ არ დაუხურავს
        while (remaining > 0) {
          const candidates = game.players
            .map((p) => p.id)
            .filter((pid) => pid !== id && bullets[pid] < target);

          if (candidates.length === 0) break;

          // ვარჩევთ ყველაზე ახლოს მყოფს target-თან
          candidates.sort((a, b) => bullets[b] - bullets[a]);
          const helperTarget = candidates[0];
          const needed = target - bullets[helperTarget];
          const transfer = Math.min(remaining, needed);

          bullets[helperTarget] = roundNum(bullets[helperTarget] + transfer);
          bulletHistory[helperTarget].push(bullets[helperTarget]);

          // დამხმარეს ეწერება 10×transfer ვიზტი დახმარებულზე
          const wAmount = roundNum(transfer * 10);
          whists[id][helperTarget] = roundNum(whists[id][helperTarget] + wAmount);
          whistHistory[id][helperTarget].push(whists[id][helperTarget]);

          remaining = roundNum(remaining - transfer);
        }
      }

      // თუ კიდევ დარჩა (ყველას დახურული აქვს ან ამერიკანკა გამორთულია) -> მთიდან ჩამოწერა ან პულიაში გაგრძელება
      if (remaining > 0) {
        if (mountains[id] >= remaining) {
          mountains[id] = roundNum(mountains[id] - remaining);
          mountainHistory[id].push(mountains[id]);
        } else {
          bullets[id] = roundNum(bullets[id] + remaining);
          bulletHistory[id].push(bullets[id]);
        }
      }
    }
  }

  const allClosed = bullets.every((b) => b >= target);
  const totalBullet = bullets.reduce((a, b) => a + b, 0);
  const totalTarget = target * n;

  return {
    bullets,
    mountains,
    whists,
    bulletHistory,
    mountainHistory,
    whistHistory,
    allClosed,
    progressPercent: Math.min(100, Math.round((totalBullet / totalTarget) * 100)),
  };
}

/**
 * საბოლოო გაანგარიშება (სოჭის კლასიკური პულიის დახურვა)
 * ნაბიჯები:
 * 1. პულიების გათანაბრება (დარჩენილი პულია -> მთაზე)
 * 2. მთის ამნისტია (მინიმალური მთის გამოკლება)
 * 3. მთის ვიზტებში გადაყვანა კლასიკური დამრგვალებით: round(მთა * 10 / N) თითოეულ მოწინააღმდეგეზე
 * 4. ურთიერთვიზტების გაქვითვა
 * 5. საბოლოო ბალანსი (ჯამი ყოველთვის = 0) და გადახდების სია
 */
export function calculateSettlement(game) {
  const state = computeGameState(game);
  const n = game.players.length;

  // 1. პულიების გათანაბრება
  const maxBullet = Math.max(...state.bullets);
  const bulletGapToMountain = state.bullets.map((b) => roundNum(maxBullet - b));
  const adjustedMountains = state.mountains.map((m, i) =>
    roundNum(m + bulletGapToMountain[i])
  );

  // 2. მთის ამნისტია
  const minMountain = Math.min(...adjustedMountains);
  const afterAmnestyMountains = adjustedMountains.map((m) =>
    roundNum(m - minMountain)
  );

  // 3. მთის ვიზტებში გადაყვანა (კლასიკური დამრგვალება)
  // თითოეული მოთამაშე j აძლევს round((M_j * 10) / N) ვიზტს ყველა სხვა მოთამაშეს
  const mountainWhistsPerOpponent = afterAmnestyMountains.map((m) =>
    Math.round((m * 10) / n)
  );

  // საერთო ვიზტების მატრიცა (სათამაშო ვიზტები + მთის ვიზტები)
  const totalWhists = state.whists.map((row) => [...row]);
  for (let j = 0; j < n; j++) {
    const w = mountainWhistsPerOpponent[j];
    if (w > 0) {
      for (let i = 0; i < n; i++) {
        if (i !== j) {
          totalWhists[i][j] = roundNum(totalWhists[i][j] + w);
        }
      }
    }
  }

  // 4. ურთიერთვიზტების გაქვითვა
  const netMatrix = Array.from({ length: n }, () => Array(n).fill(0));
  const balances = Array(n).fill(0);

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i !== j) {
        const diff = roundNum(totalWhists[i][j] - totalWhists[j][i]);
        netMatrix[i][j] = diff;
        balances[i] = roundNum(balances[i] + diff);
      }
    }
  }

  // 5. ვინ ვის უხდის (მინიმალური გადარიცხვები)
  const transfers = computeMinimalTransfers(balances, game.players, game.settings);

  return {
    initialBullets: state.bullets,
    initialMountains: state.mountains,
    maxBullet,
    bulletGapToMountain,
    adjustedMountains,
    minMountain,
    afterAmnestyMountains,
    mountainWhistsPerOpponent,
    totalWhists,
    netMatrix,
    balances,
    transfers,
  };
}

/**
 * ითვლის მინიმალურ გადარიცხვებს წაგებულებიდან მოგებულებზე
 */
function computeMinimalTransfers(balances, players, settings) {
  const debtors = [];
  const creditors = [];

  balances.forEach((bal, idx) => {
    if (bal < 0) debtors.push({ id: idx, name: players[idx].name, amount: -bal });
    else if (bal > 0) creditors.push({ id: idx, name: players[idx].name, amount: bal });
  });

  debtors.sort((a, b) => b.amount - a.amount);
  creditors.sort((a, b) => b.amount - a.amount);

  const transfers = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const pay = Math.min(debtors[i].amount, creditors[j].amount);
    if (pay > 0) {
      transfers.push({
        fromId: debtors[i].id,
        fromName: debtors[i].name,
        toId: creditors[j].id,
        toName: creditors[j].name,
        whists: roundNum(pay),
        money: settings.whistValue > 0 ? roundNum(pay * settings.whistValue) : null,
      });
    }
    debtors[i].amount = roundNum(debtors[i].amount - pay);
    creditors[j].amount = roundNum(creditors[j].amount - pay);
    if (debtors[i].amount === 0) i++;
    if (creditors[j].amount === 0) j++;
  }

  return transfers;
}

function roundNum(num) {
  return Math.round(num * 100) / 100;
}
