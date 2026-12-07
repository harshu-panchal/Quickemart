/**
 * Shuffles an array using the Fisher-Yates (Knuth) algorithm without mutating the original array.
 *
 * @template T
 * @param {T[]} array - The array to shuffle.
 * @returns {T[]} A new array containing the elements in randomized order.
 */
export function shuffleArray(array) {
  if (!Array.isArray(array) || array.length <= 1) {
    return array ? [...array] : [];
  }

  const shuffled = [...array];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = temp;
  }
  return shuffled;
}

// One random seed per page load: order is still random on every app open /
// refresh, but stays the same for the same items within the session.
const SESSION_SHUFFLE_SEED = Math.floor(Math.random() * 0x7fffffff);

function hashWithSeed(value, seed) {
  // FNV-1a style 32-bit hash
  let hash = (0x811c9dc5 ^ seed) >>> 0;
  const str = String(value ?? "");
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

/**
 * Session-stable shuffle: random per page load, but the same items always come
 * out in the same relative order. When a cached list is replaced by a fresh
 * one (same products, updated prices/stock) the grid does not jump around.
 *
 * @template T
 * @param {T[]} array
 * @param {(item: T, index: number) => string} getKey stable identity per item
 * @returns {T[]}
 */
export function stableSessionShuffle(array, getKey) {
  if (!Array.isArray(array) || array.length <= 1) {
    return array ? [...array] : [];
  }
  return array
    .map((item, index) => ({
      item,
      index,
      rank: hashWithSeed(getKey ? getKey(item, index) : index, SESSION_SHUFFLE_SEED),
    }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((entry) => entry.item);
}

export default shuffleArray;
