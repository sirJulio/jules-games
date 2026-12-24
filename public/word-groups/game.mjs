
import { melbourneDate, validatePuzzles, available, fresh, allWords, shuffle, guess, restore, resultRows, shareText } from './engine.mjs?v=2';

const $ = id => document.getElementById(id);
const el = (tag, value) => { const node = document.createElement(tag); if(value !== undefined) node.textContent=value; return node; };
const prefix = 'jdunne.word-groups.v1.';
let entries=[], puzzle, state=fresh(), order=[], chosen=new Set(), buttons=new Map();
let today=melbourneDate();
const dateFormat = new Intl.DateTimeFormat('en-AU',{dateStyle:'long',timeZone:'UTC'});
const label = date => dateFormat.format(new Date(date+'T00:00:00Z'));
function message(text) { $('status').textContent=text; }
function notice(text) { $('notice').hidden=!text; $('notice').textContent=text; }
function save() {
  try { localStorage.setItem(prefix+puzzle.date,JSON.stringify({order,guesses:state.history.map(g=>g.words)})); }
  catch { /* Storage can be disabled without blocking play. */ }
}
function selectDate(date, changeUrl=false) {
  puzzle=entries.find(p=>p.date===date) ?? entries[0];
  if(!puzzle) return;
  let saved;
  try { saved=JSON.parse(localStorage.getItem(prefix+puzzle.date)); } catch { /* Ignore damaged save. */ }
  const words=allWords(puzzle);
  order=Array.isArray(saved?.order) && saved.order.length===16 && new Set(saved.order).size===16 && saved.order.every(w=>words.includes(w)) ? saved.order : shuffle(words);
  state=restore(puzzle,saved?.guesses); chosen=new Set(); buttons=new Map();
  $('board').replaceChildren();
  $('archive').value=puzzle.date;
  $('edition').textContent=puzzle.date===today ? 'Today’s puzzle' : 'From the archive';
  $('date').textContent=label(puzzle.date);
  notice(entries[0].date!==today ? 'No new puzzle is queued for today. Pick any available puzzle below.' : '');
  if(changeUrl) {
    const url=new URL(location.href);
    if(puzzle.date===today) url.searchParams.delete('date'); else url.searchParams.set('date',puzzle.date);
    history.replaceState(null,'',url);
  }
  save(); draw(); message(resultMessage());
}
function resultMessage() {
  if(state.phase==='won') return 'Solved! You found all four groups.';
  if(state.phase==='lost') return 'No guesses left. Here are the four groups.';
  return '';
}
function wordControls() {
  for(const [word,node] of buttons) node.setAttribute('aria-pressed',String(chosen.has(word)));
  $('submit').disabled=chosen.size!==4;
  $('clear').disabled=!chosen.size;
}
const colourNames = ['Yellow','Green','Blue','Purple'];
function drawResults() {
  const playing=state.phase==='playing';
  const panel=$('results');
  if(!panel) { const legacy=$('finished'); if(legacy) legacy.hidden=playing; return; }
  panel.hidden=playing;
  $('results-summary').textContent=playing ? '' : state.phase==='won' ? 'Solved! You found all four groups.' : `Out of guesses. You found ${state.solved.length} of 4 groups.`;
  $('guess-grid').replaceChildren(...resultRows(state).map(({ids,outcome})=>{
    const row=el('li');
    row.className='guess-row';
    const tiles=el('span');
    tiles.className='guess-tiles';
    tiles.setAttribute('role','img');
    tiles.setAttribute('aria-label',ids.map(i=>colourNames[i]).join(', '));
    for(const id of ids) {
      const tile=el('span'); tile.className='guess-tile'; tile.dataset.group=id; tiles.append(tile);
    }
    const note=el('span',outcome); note.className='guess-outcome'; row.append(tiles,note);
    return row;
  }));
}
function draw() {
  const remaining=order.filter(w=>!state.solved.some(i=>puzzle.groups[i].words.includes(w)));
  const shown=state.phase==='lost' ? [...state.solved,...[0,1,2,3].filter(i=>!state.solved.includes(i))] : state.solved;
  $('solved').replaceChildren(...shown.map(i=>{
    const g=puzzle.groups[i], box=el('div');
    box.className='group'; box.dataset.group=i;
    box.append(el('strong',g.title),el('span',g.words.join(' · ')));
    if(!state.solved.includes(i)) { const note=el('span','Revealed'); note.className='unfound'; box.append(note); }
    return box;
  }));
  const playing=state.phase==='playing';
  $('board').hidden=!playing;
  $('attempts').hidden=!playing;
  $('actions').hidden=!playing;
  drawResults();
  $('attempts').textContent='Mistakes left: '+(4-state.mistakes)+' of 4';
  $('board').replaceChildren(...(playing ? remaining.map(word=>{
    let b=buttons.get(word);
    if(!b) {
      b=el('button', word); b.type='button'; b.className='word'; buttons.set(word,b);
      b.addEventListener('click',()=>{
        if(chosen.has(word)) chosen.delete(word);
        else if(chosen.size < 4) chosen.add(word);
        else { message('Four selected. Deselect a word first.'); return; }
        message(''); wordControls();
      });
    }
    return b;
  }) : []));
  wordControls();
}
$('archive').addEventListener('change',e=>selectDate(e.target.value,true));
$('shuffle').addEventListener('click',()=>{order=shuffle(order);save();draw();message('Words shuffled.');});
$('clear').addEventListener('click',()=>{chosen.clear();wordControls();message('Selection cleared.');$('board').querySelector('button')?.focus();});
$('submit').addEventListener('click',()=>{
  const {state:updated,result}=guess(puzzle,state,[...chosen]);
  if(result==='invalid') return;
  if(result==='repeat') { message('Already tried that group. No mistake counted.'); return; }
  state=updated;chosen.clear();save();draw();
  message(resultMessage() || ({correct:'That’s a group!',close:'One away.',wrong:'Not quite.'}[result]));
  if(state.phase!=='playing') JGBadges.finish('words',{won:state.phase==='won',mistakes:state.mistakes,date:puzzle.date,onDay:puzzle.date===melbourneDate()});
  (state.phase==='playing' ? $('board').querySelector('button') : ($('results-title') ?? $('share')))?.focus();
});
$('share').addEventListener('click',async()=>{
  const url=new URL(location.pathname,location.origin);
  url.searchParams.set('date',puzzle.date);
  const text=shareText(puzzle,state,url.href);
  try {
    if(navigator.share) { await navigator.share({text}); return; }
    if(navigator.clipboard) { await navigator.clipboard.writeText(text);message('Result copied.');return; }
  } catch(e) { if(e.name==='AbortError') return; }
  window.prompt('Copy your spoiler-free result:',text);
});
try {
  const r=await fetch('./puzzles.json',{cache:'no-cache'});
  if(!r.ok) throw Error('Puzzle data unavailable');
  entries=available(validatePuzzles(await r.json()),today);
  if(!entries.length) { $('edition').textContent='No puzzles available yet'; notice('Check back for the first daily puzzle.'); }
  else {
    $('archive').replaceChildren(...entries.map(p=>{const o=el('option',label(p.date));o.value=p.date;return o;}));
    $('archive').disabled=false;
    selectDate(new URL(location.href).searchParams.get('date'));
    // puzzles solved on this device before there were badges
    JGBadges.past('words',entries.map(p=>{
      let saved; try { saved=JSON.parse(localStorage.getItem(prefix+p.date)); } catch { /* Ignore damaged save. */ }
      const s=restore(p,saved?.guesses); return {won:s.phase==='won',mistakes:s.mistakes,date:p.date,onDay:false};
    }).filter(f=>f.won));
  }
} catch {
  $('edition').textContent='Puzzle could not load';
  notice('Try refreshing the page. Your saved progress has not been changed.');
}
