/**
 * localStorage-ში თამაშების შენახვა და ჩატვირთვა
 */

const STORAGE_KEY_ACTIVE = 'preferans_bb_active_game_v1';
const STORAGE_KEY_HISTORY = 'preferans_bb_history_v1';

export function loadActiveGame() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_ACTIVE);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function saveActiveGame(game) {
  try {
    if (!game) {
      localStorage.removeItem(STORAGE_KEY_ACTIVE);
    } else {
      localStorage.setItem(STORAGE_KEY_ACTIVE, JSON.stringify(game));
    }
  } catch (err) {
    console.error('შენახვის შეცდომა:', err);
  }
}

export function loadGameHistory() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_HISTORY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveGameToHistory(game) {
  try {
    const list = loadGameHistory().filter((g) => g.id !== game.id);
    list.unshift(game);
    // ვინახავთ ბოლო 50 თამაშს
    localStorage.setItem(STORAGE_KEY_HISTORY, JSON.stringify(list.slice(0, 50)));
  } catch (err) {
    console.error('ისტორიის შენახვის შეცდომა:', err);
  }
}

export function deleteGameFromHistory(gameId) {
  try {
    const list = loadGameHistory().filter((g) => g.id !== gameId);
    localStorage.setItem(STORAGE_KEY_HISTORY, JSON.stringify(list));
  } catch (err) {
    console.error('წაშლის შეცდომა:', err);
  }
}
