import {test} from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { available, melbourneDate, validatePuzzles, allWords, shuffle, fresh, guess, restore, resultRows, shareText } from '../public/word-groups/engine.mjs';
const raw=JSON.parse(readFileSync(new URL('../public/word-groups/puzzles.json',import.meta.url),'utf8'));
const bank=validatePuzzles(raw), p=bank[0];
test('starter week and Melbourne rollover (including standard time)',()=>{
  assert.equal(bank.length>=7,true);
  assert.equal(melbourneDate(new Date('2026-12-13T12:59:59Z')),'2026-12-13');
  assert.equal(melbourneDate(new Date('2026-12-13T13:00:00Z')),'2026-12-14');
  assert.equal(melbourneDate(new Date('2027-07-01T14:00:00Z')),'2027-07-02');
  assert.equal(available(bank,'2026-12-13').length,0);
  assert.equal(available(bank,'2026-12-14')[0].date,'2026-12-14');
  assert.equal(available(bank,'2090-12-31')[0].date,bank.at(-1).date);
});
test('bad puzzle records are rejected',()=>{
  let x=structuredClone(raw); x[0].groups[0].words[0]=x[0].groups[1].words[0].toLowerCase(); assert.throws(()=>validatePuzzles(x));
  x=structuredClone(raw); x[0].date='2026-02-30'; assert.throws(()=>validatePuzzles(x));
  x=structuredClone(raw); x[1].date=x[0].date; assert.throws(()=>validatePuzzles(x));
});
test('shuffle keeps every word and every published puzzle is mechanically solvable',()=>{
  for(const puzzle of bank) {
    const words=allWords(puzzle); assert.deepEqual(shuffle(words,()=>0).sort(),words.slice().sort());
    let s=fresh(); for(const g of puzzle.groups) s=guess(puzzle,s,g.words).state;
    assert.equal(s.phase,'won'); assert.equal(s.mistakes,0);
    assert.deepEqual(restore(puzzle,s.history.map(g=>g.words)),s);
    assert.equal(guess(puzzle,s,puzzle.groups[0].words).result,'invalid');
  }
});
test('one away, repeated guesses, invalid guesses, four mistakes and spoiler-free copy',()=>{
  const a=p.groups[0].words,b=p.groups[1].words;
  const miss=[...a.slice(0,3),b[0]];
  let g=guess(p,fresh(),miss); assert.equal(g.result,'close'); assert.equal(g.state.mistakes,1);
  assert.equal(guess(p,g.state,miss.slice().reverse()).result,'repeat');
  assert.equal(guess(p,g.state,[a[0],a[0],a[0],a[0]]).result,'invalid');
  let s=g.state;
  for(const word of b.slice(1)) s=guess(p,s,[...a.slice(0,3),word]).state;
  assert.equal(s.phase,'lost'); assert.equal(s.mistakes,4);
  const share=shareText(p,s,'https://games.jdunne.au/word-groups/');
  assert.match(share,/0\/4 groups/); assert.ok(!share.includes(a[0])); assert.ok(!share.includes(p.groups[0].title));
});

test('results show only after finish and retain actual turns, colour order and outcomes',()=>{
  const [a,b,c,d]=p.groups.map(g=>g.words);
  const turns=[[b[0],a[0],a[1],a[2]],[a[0],b[0],c[0],d[0]],a,b,c,d];
  let s=fresh();
  for(const [i,words] of turns.entries()) {
    assert.deepEqual(resultRows(s),[]);
    s=guess(p,s,words).state;
    if(i===0) assert.equal(guess(p,s,words.slice().reverse()).state,s);
  }
  assert.equal(s.phase,'won');
  const rows=resultRows(s);
  assert.deepEqual(rows.slice(0,2),[
    {ids:[1,0,0,0],outcome:'One away'},
    {ids:[0,1,2,3],outcome:'Not quite'}
  ]);
  assert.deepEqual(rows.slice(2).map(r=>r.outcome),Array(4).fill('Correct'));
  assert.deepEqual(resultRows(restore(p,turns)),rows);
  assert.match(shareText(p,s,'https://games.jdunne.au/word-groups/'),/🟩🟨🟨🟨\n🟨🟩🟦🟪/);
  const loss=restore(p,[...b.map(w=>[w,...a.slice(0,3)])]);
  assert.equal(loss.phase,'lost');
  assert.equal(resultRows(loss).length,4);
  assert.ok(resultRows(loss).every(r=>r.outcome==='One away'));
});
