// Same 25-bit map, row-major tie breaks and timing as main.py.
'use strict';
const Islands = (() => {
  const all = (1 << 25) - 1;
  const opening = (1 << 2) | (1 << 7) | (1 << 17) | (1 << 22);
  const notes = [294, 330, 370, 440, 494, 587, 659, 740, 880, 988, 1175, 1319, 1480];
  const row = i => Math.floor(i / 5);
  const distance = (a, b) => Math.abs(a % 5 - b % 5) + Math.abs(row(a) - row(b));
  const links = Array.from({length: 25}, (_, i) => {
    let mask = 0;
    for (let j = 0; j < 25; j++) if (distance(i, j) === 1) mask |= 1 << j;
    return mask;
  });
  function nearest(land, drop) {
    let start, best = 10;
    for (let i = 0; i < 25; i++) {
      const d = distance(i, drop);
      if ((land & (1 << i)) && d < best) { best = d; start = i; }
    }
    return start;
  }
  function score(ink, drop) {
    let land = all ^ ink;
    const song = [];
    while (land) {
      const phrase = [];
      let front = 1 << nearest(land, drop);
      while (front) {
        land ^= front;
        let width = 0, spread = 0, crest;
        for (let i = 0; i < 25; i++) {
          if (front & (1 << i)) {
            if (width === 0) crest = i;
            width++;
            spread |= links[i];
          }
        }
        const following = spread & land;
        const degree = 2 * (4 - row(crest)) + crest % 5;
        const ticks = 2 + Math.min(3, width - 1) + (following ? 0 : 1);
        phrase.push([front, crest, notes[degree], 85 * ticks]);
        front = following;
      }
      song.push(phrase);
    }
    return song;
  }
  return { all, opening, score };
})();
if (typeof module !== 'undefined') module.exports = Islands;
