/* Aşama kuralı: tur içinde (prep) sadece saldırı/soygun/yardım emri; alışveriş, ekim, hasat, yükseltme tur sonu (resolve) bekleme süresinde. */

const SOCK = `ws://127.0.0.1:${process.argv[2] || "3000"}/ws`;
let fails = 0;
const check = (n, c, e = "") => { if (c) console.log("OK  ", n); else { fails++; console.log("FAIL", n, e); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mk = (name) => {
  const c = { name, ws: new WebSocket(SOCK), state: null, errors: [] };
  c.ready = new Promise((r) => (c.ws.onopen = r));
  c.send = (o) => c.ws.send(JSON.stringify(o));
  c.ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.type === "state") c.state = m.state;
    if (m.type === "error") c.errors.push(m.message);
  };
  return c;
};
const until = async (fn, ms, label) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(150); }
  console.log("zaman asimi:", label);
  return false;
};

const [a, b, c, d] = [mk("Ali"), mk("Bora"), mk("Cem"), mk("Duru")];
await Promise.all([a, b, c, d].map((p) => p.ready));
a.send({ type: "create", name: "Ali" });
await until(() => a.state, 4000, "oda");
const code = a.state.code;
b.send({ type: "join", name: "Bora", code });
c.send({ type: "join", name: "Cem", code });
d.send({ type: "join", name: "Duru", code });
await until(() => a.state.players.length === 4, 4000, "4 oyuncu");
a.send({ type: "start" });
await until(() => a.state.phase === "prep", 3000, "basla");

// --- TUR İÇİ (prep): alışveriş / ekim / yükseltme reddedilir ---
a.send({ type: "buy", itemId: "ahsap_cit" });
a.send({ type: "buyPlot" });
a.send({ type: "plant", plot: 0, cropId: "bugday" });
a.send({ type: "upgrade" });
await sleep(400);
check("tur içinde alışveriş reddedildi", a.errors.some((e) => e.includes("Alışveriş")), a.errors.join("|"));
check("tur içinde tarla alımı reddedildi", a.errors.some((e) => e.includes("Tarla alımı")), a.errors.join("|"));
check("tur içinde ekim reddedildi", a.errors.some((e) => e.includes("Ekim")), a.errors.join("|"));
check("tur içinde yükseltme reddedildi", a.errors.some((e) => e.includes("yükseltme")), a.errors.join("|"));
check("para değişmedi (50)", a.state.you.money === 50, String(a.state.you.money));
check("başlangıçta tarla yok", a.state.you.plots.length === 0, String(a.state.you.plots.length));
check("yuva seviyesi aynı", a.state.you.tier === 1);
// tur içinde emir kabul edilir (koruma mesajı gelir, aşama hatası değil)
a.send({ type: "order", order: { kind: "attack", targetId: b.state.you.id, weaponId: "tahta_kilic" } });
await sleep(300);
check("tur içinde emir aşaması geçer", a.errors.at(-1).includes("koruma"), a.errors.at(-1));

// --- TUR SONU (resolve): alışveriş / ekim yapılır, emir reddedilir ---
check("tur sonuna gelindi", await until(() => a.state.phase === "resolve", 40000, "resolve"));
// tur sonunda gelir +25 eklendi: 50 -> 75
a.send({ type: "buyPlot" }); // 75 -> 50 (1 tarla)
await sleep(300);
check("tur sonunda tarla alındı", a.state.you.plots.length === 1 && a.state.you.money === 50, `tarla ${a.state.you.plots.length} para ${a.state.you.money}`);
a.send({ type: "buy", itemId: "ahsap_cit" }); // 50 -> 0
await sleep(300);
check("tur sonunda alışveriş yapıldı", a.state.you.defenses.length === 1 && a.state.you.money === 0, `def ${a.state.you.defenses.length} para ${a.state.you.money}`);
b.send({ type: "buyPlot" }); // 75 -> 50
await sleep(300);
b.send({ type: "plant", plot: 0, cropId: "bugday" }); // 50 -> 38
await sleep(300);
check("tur sonunda ekim yapıldı", b.state.you.plots[0]?.cropId === "bugday" && b.state.you.money === 38, `${JSON.stringify(b.state.you.plots[0])} para ${b.state.you.money}`);
c.send({ type: "upgrade" });
await sleep(300);
check("tur sonunda yükseltme aşaması geçer (para yetmiyor)", c.errors.at(-1).includes("180 altın"), c.errors.at(-1));
const orderErr = a.errors.length;
a.send({ type: "order", order: { kind: "attack", targetId: b.state.you.id, weaponId: "tahta_kilic" } });
await sleep(300);
check("tur sonunda emir reddedildi", a.errors.length > orderErr && a.errors.at(-1).includes("hazırlık turunda"), a.errors.at(-1));

// --- hazır deyince yeni tur: yine sadece emir aşaması ---
b.send({ type: "ready" }); c.send({ type: "ready" }); d.send({ type: "ready" }); a.send({ type: "ready" });
check("yeni tur basladi", await until(() => a.state.phase === "prep" && a.state.turn === 2, 4000, "tur 2"), `${a.state.phase} ${a.state.turn}`);
const errBefore = b.errors.length;
b.send({ type: "harvest", plot: 0 });
await sleep(300);
check("yeni turda hasat reddedildi", b.errors.length > errBefore && b.errors.at(-1).includes("Hasat"), b.errors.at(-1));

console.log(fails === 0 ? "\nTUM ASAMA TESTLERI GECTI" : `\n${fails} HATA`);
[a, b, c, d].forEach((p) => p.ws.close());
process.exit(fails === 0 ? 0 : 1);
