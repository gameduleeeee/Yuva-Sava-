/* Eleme testi (sunucu icinde, beklemesiz): tur siniri yok, can bitince oyun disi, son kalan kazanir. */

import { Room } from "../server/game.ts";

let fails = 0;
const check = (n: string, c: boolean, e = "") => {
  if (c) console.log("OK  ", n);
  else { fails++; console.log("FAIL", n, e); }
};

const r = new Room("4321");
const [a, b, c, d] = ["Ali", "Bora", "Cem", "Duru"].map((n) => r.addPlayer(n));
r.hostId = a.id;
r.start();
r.turn = 3; // koruma bitti

// Ali'ye tufek ver
a.inventory.push({ itemId: "tufek", durability: 3 });

// 1) Bora'yi yik
b.hp = 5;
check("saldiri emri kabul", r.setOrder(a, { kind: "attack", targetId: b.id, weaponId: "tufek" }) === null);
r.beginResolve();
check("Bora oyun disi", b.alive === false && b.hp === 0, `alive ${b.alive} hp ${b.hp}`);
check("oyun devam ediyor (3 canli)", r.phase === "resolve" && r.alivePlayers().length === 3);

// 2) Cem'i yik
r.nextTurn(); // tur 4
check("olu oyuncuya saldiri reddedilir", (r.setOrder(a, { kind: "attack", targetId: b.id, weaponId: "tufek" }) ?? "").includes("oyun dışı"));
check("olu oyuncu satin alamiyor", r.buy(b, "tahta_kilic") !== null && b.money >= 0);
check("olu oyuncu emir veremiyor", r.setOrder(b, { kind: "help", targetId: c.id, itemId: "sifa_asasi" }) !== null);
c.hp = 5;
check("saldiri emri kabul 2", r.setOrder(a, { kind: "attack", targetId: c.id, weaponId: "tufek" }) === null);
r.beginResolve();
check("Cem oyun disi", c.alive === false, `alive ${c.alive} hp ${c.hp}`);
check("oyun devam ediyor (2 canli)", r.phase === "resolve" && r.alivePlayers().length === 2);

// 3) Duru'yu yik -> oyun biter
r.nextTurn(); // tur 5
d.hp = 5;
check("saldiri emri kabul 3", r.setOrder(a, { kind: "attack", targetId: d.id, weaponId: "tufek" }) === null);
r.beginResolve();
check("Duru oyun disi", d.alive === false);
check("tek canli kalinca oyun bitti", r.phase === "ended", r.phase);
check("kazanan Ali", r.winner === "Ali", String(r.winner));
check("skor tablosunda kazanan isaretli", r.scores?.[0]?.name === "Ali" && r.scores[0].winner === true, JSON.stringify(r.scores));
check("elenenler olu isaretli", r.scores?.filter((s) => !s.alive).length === 3, JSON.stringify(r.scores));

// Tur siniri yok: cok ileri turlarda da devam eder
const r2 = new Room("8765");
const p1 = r2.addPlayer("Ali");
const p2 = r2.addPlayer("Bora");
r2.addPlayer("Cem");
r2.addPlayer("Duru");
r2.hostId = p1.id;
r2.start();
r2.turn = 500;
r2.beginResolve();
const cont = r2.nextTurn();
check("500. turdan sonra oyun bitmedi", cont === true && r2.phase === "prep" && r2.turn === 501 && r2.alivePlayers().length === 4, `${r2.phase} ${r2.turn}`);
check("100. turda da devam", (() => { r2.turn = 100; return r2.nextTurn() && r2.turn === 101; })());

// Ayni turda iki kisi de yikilirsa (yansima hasari) en yuksek puanli kazanir
const r3 = new Room("1112");
const [x, y] = ["Ali", "Bora"].map((n) => r3.addPlayer(n));
r3.addPlayer("Cem"); r3.addPlayer("Duru");
r3.hostId = x.id;
r3.start();
r3.turn = 3;
x.inventory.push({ itemId: "tufek", durability: 3 });
// herkes ayni turda duserse puan sirasi devreye girer
for (const p of r3.players) p.hp = 0;
r3.checkGameOver();
check("canli kimse yoksa oyun yine biter", r3.phase === "ended", r3.phase);
check("bu durumda kazanan var", typeof r3.winner === "string" && r3.winner!.length > 0, String(r3.winner));

console.log(fails === 0 ? "\nTUM ELEME TESTLERI GECTI" : `\n${fails} HATA`);
process.exit(fails === 0 ? 0 : 1);
