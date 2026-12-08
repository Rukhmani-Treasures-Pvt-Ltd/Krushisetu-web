// Seeded random numbers, so sample data is the same on every machine.

export function createRandom(seed) {
  let a = seed >>> 0
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const int = (min, max) => min + Math.floor(next() * (max - min + 1))
  return {
    next,
    int,
    pick: (list) => list[Math.floor(next() * list.length)],
    chance: (p) => next() < p,
    // Picks by weight: weighted([['a', 3], ['b', 1]]) returns 'a' three times as often.
    weighted(pairs) {
      const total = pairs.reduce((sum, [, w]) => sum + w, 0)
      let roll = next() * total
      for (const [value, w] of pairs) {
        roll -= w
        if (roll <= 0) return value
      }
      return pairs.at(-1)[0]
    },
    sample(list, count) {
      const copy = [...list]
      const out = []
      while (out.length < count && copy.length) out.push(copy.splice(Math.floor(next() * copy.length), 1)[0])
      return out
    },
    digits: (count) => Array.from({ length: count }, () => int(0, 9)).join(''),
  }
}

// Stable number from a string (for per-record random streams).
export function hash(text) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}
