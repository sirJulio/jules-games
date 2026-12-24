
const tz = new Intl.DateTimeFormat('en-GB', {timeZone:'Australia/Melbourne', year:'numeric', month:'2-digit', day:'2-digit'});
export function melbourneDate(now = new Date()) {
  const parts = Object.fromEntries(tz.formatToParts(now).map(({type,value}) => [type,value]));
  return parts.year + '-' + parts.month + '-' + parts.day;
}
export function validatePuzzles(raw) {
  if (!Array.isArray(raw) || !raw.length) throw Error('Expected at least one puzzle');
  const dates = new Set();
  return raw.map(p => {
    if (!p || !/^\d{4}-\d{2}-\d{2}$/.test(p.date) || dates.has(p.date)) throw Error('Invalid or duplicate puzzle date');
    const time = Date.parse(p.date + 'T00:00:00Z');
    if (!Number.isFinite(time) || new Date(time).toISOString().slice(0,10) !== p.date) throw Error('Invalid calendar date: ' + p.date);
    dates.add(p.date);
    if (!Array.isArray(p.groups) || p.groups.length !== 4) throw Error('Expected four groups on ' + p.date);
    const words = new Set(), titles = new Set();
    for (const g of p.groups) {
      if (!g || typeof g.title !== 'string' || !g.title.trim() || !Array.isArray(g.words) || g.words.length !== 4) throw Error('Invalid group on ' + p.date);
      const title = g.title.trim().toLowerCase();
      if (titles.has(title)) throw Error('Duplicate group title on ' + p.date);
      titles.add(title);
      for (const w of g.words) {
        if (typeof w !== 'string' || !w.trim() || w.trim() !== w || w.length > 20 || words.has(w.toUpperCase())) throw Error('Invalid or duplicate word on ' + p.date);
        words.add(w.toUpperCase());
      }
    }
    return p;
  }).sort((a,b) => a.date.localeCompare(b.date));
}
export const available = (puzzles, today) => puzzles.filter(p => p.date <= today).slice().reverse();
export const fresh = () => ({solved:[],history:[],mistakes:0,phase:'playing'});
export const allWords = puzzle => puzzle.groups.flatMap(g => g.words);
export function shuffle(words, rng = Math.random) {
  const result = words.slice();
  for (let i=result.length-1;i>0;i--) {
    const j=Math.floor(rng()*(i+1));
    [result[i],result[j]]=[result[j],result[i]];
  }
  return result;
}
export function guess(puzzle, state, words) {
  if (state.phase !== 'playing' || !Array.isArray(words) || words.length !== 4 || new Set(words).size !== 4) return {state, result:'invalid'};
  const ids = words.map(w => puzzle.groups.findIndex(g => g.words.includes(w)));
  if (ids.some(i => i < 0 || state.solved.includes(i))) return {state, result:'invalid'};
  const key = JSON.stringify(words.slice().sort());
  if (state.history.some(g => g.key === key)) return {state, result:'repeat'};
  const best = Math.max(...ids.map(i => ids.filter(j=>j===i).length));
  const correct = best === 4;
  const solved = correct ? [...state.solved, ids[0]] : state.solved;
  const mistakes = state.mistakes + (correct ? 0 : 1);
  const phase = solved.length === 4 ? 'won' : mistakes >= 4 ? 'lost' : 'playing';
  return {state:{solved,mistakes,phase,history:[...state.history,{key,words:words.slice(),ids}]},result:correct?'correct':best===3?'close':'wrong'};
}
export function restore(puzzle, guesses) {
  let state = fresh();
  if (Array.isArray(guesses)) for (const words of guesses.slice(0,8)) state = guess(puzzle,state,words).state;
  return state;
}
export function resultRows(state) {
  if (state.phase === 'playing') return [];
  return state.history.map(({ids}) => {
    const best = Math.max(...ids.map(i => ids.filter(j => i === j).length));
    return {ids, outcome:best === 4 ? 'Correct' : best === 3 ? 'One away' : 'Not quite'};
  });
}
export function shareText(puzzle,state,link) {
  const tiles = ['🟨','🟩','🟦','🟪'];
  const result = state.phase === 'won' ? 'Solved' : state.solved.length + '/4 groups';
  return ['Word Groups · '+puzzle.date+' · '+result,...resultRows(state).map(g => g.ids.map(i=>tiles[i]).join('')),link].join('\n');
}