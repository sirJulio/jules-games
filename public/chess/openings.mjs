// Names for the usual ways a game starts, and the first few moves the stronger bots know by heart.
const LINES = `
King's Pawn: e4
Queen's Pawn: d4
English Opening: c4
Réti Opening: Nf3
Open Game: e4 e5
Italian Game: e4 e5 Nf3 Nc6 Bc4
Giuoco Piano: e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3
Two Knights Defence: e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7
Ruy Lopez: e4 e5 Nf3 Nc6 Bb5
Ruy Lopez, Morphy Defence: e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7
Ruy Lopez, Berlin Defence: e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4
Scotch Game: e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6
Four Knights Game: e4 e5 Nf3 Nc6 Nc3 Nf6
Petrov Defence: e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4
Philidor Defence: e4 e5 Nf3 d6 d4
King's Gambit: e4 e5 f4
Vienna Game: e4 e5 Nc3
Scandinavian Defence: e4 d5 exd5 Qxd5 Nc3 Qa5
French Defence: e4 e6 d4 d5
French Defence, Advance: e4 e6 d4 d5 e5 c5 c3 Nc6
French Defence, Exchange: e4 e6 d4 d5 exd5 exd5
Caro-Kann Defence: e4 c6 d4 d5
Caro-Kann, Advance: e4 c6 d4 d5 e5 Bf5
Caro-Kann, Classical: e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5
Sicilian Defence: e4 c5
Sicilian, Open: e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3
Sicilian, Najdorf: e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6
Sicilian, Dragon: e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6
Sicilian, Alapin: e4 c5 c3 Nf6 e5 Nd5
Pirc Defence: e4 d6 d4 Nf6 Nc3 g6
Alekhine Defence: e4 Nf6 e5 Nd5
Queen's Gambit: d4 d5 c4
Queen's Gambit Declined: d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7
Queen's Gambit Accepted: d4 d5 c4 dxc4 Nf3 Nf6
Slav Defence: d4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4
London System: d4 d5 Bf4 Nf6 e3 e6 Nf3
Indian Defence: d4 Nf6
King's Indian Defence: d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O
Grünfeld Defence: d4 Nf6 c4 g6 Nc3 d5
Nimzo-Indian Defence: d4 Nf6 c4 e6 Nc3 Bb4
Queen's Indian Defence: d4 Nf6 c4 e6 Nf3 b6
Catalan Opening: d4 Nf6 c4 e6 g3 d5 Bg2 Be7
Dutch Defence: d4 f5 g3 Nf6 Bg2
English, Symmetrical: c4 c5 Nc3 Nc6 g3 g6
English, Reversed Sicilian: c4 e5 Nc3 Nf6
King's Indian Attack: Nf3 d5 g3 Nf6 Bg2 e6 O-O
Bird's Opening: f4
Larsen's Opening: b3
Polish Opening: b4
Grob Attack: g4`.trim().split("\n").map((l) => { const [name, moves] = l.split(": "); return [name, moves.split(" ")]; });
const plain = (sans) => sans.map((s) => s.replace(/[+#]/, ""));
const starts = (long, short) => short.every((m, i) => long[i] === m);
// The longest named line these moves begin with, or ""
export function openingName(sans) { const s = plain(sans.slice(0, 12)); let best = ["", []]; for (const l of LINES) if (l[1].length > best[1].length && starts(s, l[1])) best = l; return best[0]; }
// Moves the book would play next. The four odd first moves at the end have names but aren't worth copying.
export function bookMoves(sans) { const s = plain(sans); return LINES.slice(0, -4).filter(([, l]) => l.length > s.length && starts(l, s)).map(([, l]) => l[s.length]); }
// How many of these moves, from the start, are straight out of the book
export function bookLength(sans) { let n = 0; while (n < sans.length && bookMoves(sans.slice(0, n)).includes(plain([sans[n]])[0])) n++; return n; }
export { LINES };
