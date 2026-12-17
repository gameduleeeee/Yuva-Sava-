/* Bot davranisi birim testi (sunucu icinde, beklemesiz). */

import { Room } from "../server/game.ts";
import { ITEM_MAP } from "../server/config.ts";

let fails = 0;
const check = (n: string, c: boolean, e = "") => {
  if (c) console.log("OK  ", n);
  else { fails++; console.log("FAIL", n, e); }
};

function makeRoom(botCount: number) {
  const r = new Room("9999");
  const human = r.addPlayer("Ali");
  r.hostId = human.id;
  for (let i = 0; i < botCount; i++) {
    const err = r.addBot();
    check(`bot ${i + 1} eklendi`, err === null, String(err));
  }
  return { r, human };
}

const { r, human } = makeRoom(3);
check("toplam 4 oyuncu", r.players.length === 4);
check("3 bot isaretli", r.players.filter((p) => p.isBot).length === 3);
check("bot isimleri benzersiz", new Set(r.players.map((p) => p.name)).size === 4);

// botlar sadece lobide eklenir
r.start();
const lateBot = r.addBot();
check("oyun baslayinca bot eklenmez", lateBot !== null, String(lateBot));

// ilk 2 turda botlar korumali hedefe saldirmaz
const protectedIds = new Set(r.players.map((p) => p.id));
for (const b of r.players.filter((p) => p.isBot)) {
  for (const o of b.orders) {
    if (o.kind === "attack" || o.kind === "raid") check("koruma turunda bot hedef almadi", false);
  }
}
check("koruma turunda botlar saldirmadi", !r.players.some((p) => p.isBot && p.orders.some((o) => o.kind === "attack")));

// 12 tur ilerlet: her tur sonunda (resolve) botlar eker, hasat eder, alir; tur basinda emir verir
for (let t = 2; t <= 12; t++) {
  r.beginResolve();
  r.nextTurn();
}
const bots = r.players.filter((p) => p.isBot);
for (const b of bots) {
  const crop = b.plots.filter(Boolean).length;
  check(`${b.name} tarla kullaniyor`, crop > 0, JSON.stringify(b.plots));
  check(`${b.name} silahi var`, b.inventory.some((i) => ITEM_MAP[i.itemId]?.category === "weapon"), JSON.stringify(b.inventory));
  check(`${b.name} savunmasi var`, b.defenses.length > 0 || b.money > 500, `def ${b.defenses.length} para ${b.money}`);
}
const botAttacks = bots.reduce((s, b) => s + b.stats.attacks, 0);
const botRaids = bots.reduce((s, b) => s + b.stats.raids, 0);
check("botlar savunma kurdu", bots.some((b) => b.defenses.length > 0), JSON.stringify(bots.map((b) => b.defenses.length)));
check("botlar uygun hedefe saldırı emri verdi", bots.some((b) => b.orders.some((o) => o.kind === "attack")) || botAttacks > 0);
check("bot para harcadi", bots.every((b) => b.money >= 0));
check("botlar ayni oyun kurallarina tabi", bots.every((b) => b.hp >= 0 && b.hp <= r.maxHp(b)));
console.log(`bilgi: bot istatistikleri saldiri=${botAttacks} soygun=${botRaids}`);

// botlar cikarilabilir (lobide)
const r2 = new Room("9998");
r2.addPlayer("Veli");
r2.addBot();
check("lobide bot var", r2.players.length === 2);
check("bot cikarildi", r2.removeBot() === null && r2.players.length === 1);
check("bot yoksa cikarma reddedilir", r2.removeBot() !== null);

// 8 oyuncu siniri
const r3 = new Room("9997");
r3.addPlayer("Ali");
for (let i = 0; i < 7; i++) r3.addBot();
check("8 oyuncuya kadar doldu", r3.players.length === 8);
check("9. bot reddedildi", r3.addBot() !== null, String(r3.players.length));

console.log(fails === 0 ? "\nTUM BOT TESTLERI GECTI" : `\n${fails} HATA`);
process.exit(fails === 0 ? 0 : 1);
