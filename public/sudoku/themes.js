// Board designs for Sudoku. Each design has its own shape (lines, tiles, bubbles…) and default colours.
// Players can change any of the colours in Settings; number colours are never chosen by hand:
// they are always black or white, whichever stands out more against the square behind them.
(function () {
  'use strict';

  // Colour slots a player can change, with the names shown in Settings.
  const SLOTS = [
    ['cell', 'Squares'],
    ['thin', 'Square lines'],
    ['thick', 'Box lines and frame'],
    ['peer', 'Row, column and box highlight'],
    ['same', 'Matching numbers'],
    ['sel', 'Selected square'],
    ['bad', 'Mistakes'],
    ['flash', 'Celebrations'],
  ];

  const THEMES = {
    classic: {
      name: 'Classic', design: 'lines',
      light: { cell: '#fffdf7', thin: '#c3cbc5', thick: '#1d2420', peer: '#e7ede8', same: '#cfe3d7', sel: '#a9d3bd', bad: '#f4c7c2', flash: '#f5cf5a' },
      dark:  { cell: '#1a201d', thin: '#36413b', thick: '#c9d3cc', peer: '#232b27', same: '#2b4338', sel: '#3d6553', bad: '#5a2522', flash: '#c9952a' },
      party: ['#f5cf5a', '#e8505b', '#4fb0e8', '#6fcf97', '#b57bee', '#ff9f43', '#ff6fb5'],
    },
    ocean: {
      name: 'Ocean', design: 'tiles',
      light: { cell: '#f2f8fc', thin: '#a9c7e0', thick: '#1f4e79', peer: '#dcebf6', same: '#b7d9f0', sel: '#7fbfe8', bad: '#f6c9c4', flash: '#3fd0c9' },
      party: ['#3fd0c9', '#4fb0e8', '#1f4e79', '#ffffff', '#f5cf5a', '#7fbfe8'],
    },
    midnight: {
      name: 'Midnight', design: 'glow',
      light: { cell: '#141b2d', thin: '#2b3654', thick: '#8fa3d9', peer: '#1c2540', same: '#2d2f63', sel: '#4b3f8f', bad: '#5c1f2e', flash: '#b57bee' },
      party: ['#b57bee', '#7f8cff', '#ff6fb5', '#f5cf5a', '#ffffff', '#3fd0c9'],
    },
    newsprint: {
      name: 'Newsprint', design: 'print',
      light: { cell: '#ffffff', thin: '#b5b5b5', thick: '#000000', peer: '#eeeeee', same: '#d6d6d6', sel: '#bdbdbd', bad: '#f2c4c4', flash: '#ffd400' },
      party: ['#000000', '#555555', '#aaaaaa', '#ffd400', '#ffffff'],
    },
    candy: {
      name: 'Candy', design: 'bubbles',
      light: { cell: '#fff4f7', thin: '#f2c6d6', thick: '#7a2e5c', peer: '#ffe3ec', same: '#ffc9dc', sel: '#ff9fc0', bad: '#ffb3a7', flash: '#ff6fb5' },
      party: ['#ff6fb5', '#b57bee', '#6fe3c1', '#ffd36e', '#7fc8ff', '#ff9f43'],
    },
  };

  // WCAG relative luminance and contrast ratio.
  function lum(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [n >> 16 & 255, n >> 8 & 255, n & 255]
      .map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; })
      .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  }
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  // Black or white: whichever contrasts more with the background.
  const ink = bg => (ratio(bg, '#000000') >= ratio(bg, '#ffffff') ? '#000000' : '#ffffff');
  // A mix of two colours (used for a selected square that also holds a mistake).
  function mix(a, b, t) {
    const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
    const ch = s => Math.round((pa >> s & 255) * (1 - t) + (pb >> s & 255) * t);
    return '#' + [16, 8, 0].map(s => ch(s).toString(16).padStart(2, '0')).join('');
  }

  // The colours to use: the design's defaults (light or dark where the design has both), then the player's changes.
  function palette(key, overrides, dark) {
    const t = THEMES[key] || THEMES.classic;
    const base = dark && t.dark ? t.dark : t.light;
    const p = Object.assign({}, base);
    for (const [k] of SLOTS) if (overrides && /^#[0-9a-f]{6}$/i.test(overrides[k] || '')) p[k] = overrides[k].toLowerCase();
    return p;
  }

  // Put a palette on an element as CSS variables, with a matching ink for every background a number can sit on.
  function apply(el, key, overrides, dark) {
    const t = THEMES[key] || THEMES.classic;
    const p = palette(key, overrides, dark);
    p.selBad = mix(p.bad, p.sel, 0.4);
    for (const [k, v] of Object.entries(p)) el.style.setProperty('--b-' + k, v);
    for (const k of ['cell', 'peer', 'same', 'sel', 'bad', 'selBad']) el.style.setProperty('--ink-' + k, ink(p[k]));
    el.dataset.design = t.design;
    return { palette: p, party: [p.flash, ...t.party.filter(c => c !== p.flash)] };
  }

  window.SudokuThemes = { THEMES, SLOTS, palette, apply, ink, ratio };
})();
