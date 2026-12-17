/* Tarla testi (sunucu icinde, beklemesiz): baslangicta 0 tarla, marketten 25 altina alinir, en fazla 8. */

import { Room } from "../server/game.ts";

let fails = 0;
const check = (n: string, c: boolean, e = "") => {
  if (c) console.log("OK  ", n);
  else { fails++; console.log("FAIL", n, e); }
};

const r = new Room("7001");
const [a, b, c, d] = ["Ali", "Bora", "Cem", "Duru"].map((n) => r.addPlayer(n));
r.hostId = a.id;
r.start();
a.money = 1000;

check("baslangicta tarla yok", a.plots.length === 0, String(a.plots.length));
check("tur icinde tarla alinmaz", (r.buyPlot(a) ?? "").includes("tur sonu"), r.buyPlot(a) ?? "hata yok");
check("tur icinde para degismedi", a.money === 1000);

r.beginResolve(); // resolve: botlar da alisveris yapar
const before = a.money;
check("1. tarla alindi", r.buyPlot(a) === null && a.plots.length === 1 && a.money === before - 25, `${a.plots.length} ${a.money} ${before}`);
for (let i = 0; i < 7; i++) r.buyPlot(a);
check("8 tarla oldu", a.plots.length === 8, String(a.plots.length));
check("para 8x25 dustu", a.money === before - 200, `${a.money} ${before}`);
const err9 = r.buyPlot(a);
check("9. tarla reddedildi", (err9 ?? "").includes("En fazla 8") && a.plots.length === 8, err9 ?? "hata yok");
check("red sonrasi para degismedi", a.money === before - 200);

// bos tarlaya ekim + hasat
check("tarla 0'a ekim", r.plant(a, 0, "bugday") === null);
check("olmayan tarla 8'e ekim reddedilir", r.plant(a, 8, "bugday") !== null);

// kural: ekimden sonra 1 tur bekleme, en pahali ekin dahil
a.money = 1000;
const plantedTurn = r.turn;
check("safran ekimi", r.plant(a, 1, "safran") === null);
check("safran 1 tur sonra hazir", a.plots[1]?.readyTurn === plantedTurn + 1, String(a.plots[1]?.readyTurn));
check("ayni tur hasat reddedilir", (r.harvest(a, 1) ?? "").includes("henüz hazır değil"), r.harvest(a, 1) ?? "hata yok");
check("ayni tur bugday da hasat edilmez", (r.harvest(a, 0) ?? "").includes("henüz hazır değil"), r.harvest(a, 0) ?? "hata yok");
r.nextTurn(); // sonraki tur (prep)
check("sonraki tur prep'te hasat kapali", (r.harvest(a, 0) ?? "").includes("tur sonu"), r.harvest(a, 0) ?? "hata yok");
r.beginResolve(); // sonraki turun sonu
const moneyBefore = a.money;
check("sonraki turda safran hasat edilir", r.harvest(a, 1) === null && a.plots[1] === null, r.harvest(a, 1) ?? "");
check("safran satisi 320 altin", a.money === moneyBefore + 320, `${a.money} ${moneyBefore}`);
const moneyBefore2 = a.money;
check("sonraki turda bugday hasat edilir", r.harvest(a, 0) === null && a.plots[0] === null, r.harvest(a, 0) ?? "");
check("bugday satisi 20 altin", a.money === moneyBefore2 + 20, `${a.money} ${moneyBefore2}`);

// yukseltme tarla eklemez
b.money = 1000;
r.upgrade(b);
check("yukseltme tarla vermez", b.plots.length === 0, String(b.plots.length));
check("yukseltme seviye artirdi", b.tier === 2);

// tarla alacak para yoksa red
c.money = 10;
check("parasiz tarla reddedilir", (r.buyPlot(c) ?? "").includes("Yeterli altın") && c.plots.length === 0, r.buyPlot(c) ?? "");

console.log(fails === 0 ? "\nTUM TARLA TESTLERI GECTI" : `\n${fails} HATA`);
process.exit(fails === 0 ? 0 : 1);
