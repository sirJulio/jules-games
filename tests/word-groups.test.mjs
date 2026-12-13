import {test} from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { available, melbourneDate, validatePuzzles, allWords, shuffle, fresh, guess, restore, shareText } from '../public/word-groups/engine.mjs';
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
