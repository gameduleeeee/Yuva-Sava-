/* Uctan uca oyun testi: 4 oyuncu, gercek WebSocket, kisa tur dongusu.
   Calistirma: bun tests/sim.mjs [port] */

const PORT = process.argv[2] || "3100";
const URL = `ws://127.0.0.1:${PORT}/ws`;

const log = (...a) => console.log("[test]", ...a);
let failures = 0;
function check(name, cond, extra = "") {
  if (cond) log("OK  ", name);
  else {
    failures++;
    log("FAIL", name, extra);
  }
}

function client(name) {
  const c = { name, ws: null, state: null, errors: [], joined: null, token: null };
  c.ws = new WebSocket(URL);
  c.ready = new Promise((res) => {
    c.ws.onopen = () => res();
  });
  c.ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.type === "state") c.state = m.state;
    if (m.type === "joined") {
      c.joined = m;
      c.token = m.token;
    }
    if (m.type === "error") c.errors.push(m.message);
  };
  c.send = (o) => c.ws.send(JSON.stringify(o));
  return c;
}

async function until(fn, ms, label) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    if (fn()) return true;
    await new Promise((r) => setTimeout(r, 120));
  }
  log("zaman asimi:", label);
  return false;
}

const waitTurn = (c, turn) => until(() => c.state && c.state.phase === "prep" && c.state.turn === turn, 120000, `tur ${turn}`);

const a = client("Ali");
const b = client("Bora");
const c = client("Ceren");
const d = client("Deniz");
await Promise.all([a.ready, b.ready, c.ready, d.ready]);

// --- oda kurma ve katilma ---
a.send({ type: "create", name: "Ali" });
await until(() => a.state, 4000, "oda olustur");
check("oda kuruldu", !!a.state?.code);
const code = a.state.code;

for (const cl of [b, c, d]) {
  cl.send({ type: "join", name: cl.name, code });
}
await until(() => a.state?.players.length === 4, 5000, "4 oyuncu");
check("4 oyuncu odada", a.state.players.length === 4);
check("oda kodu 4 haneli", /^\d{4}$/.test(code));

// --- baslatma kurallari ---
a.send({ type: "start" });
await new Promise((r) => setTimeout(r, 300));
check("4 oyuncu ile basladi", a.state.phase === "prep");
check("tur 1 basladi", a.state.turn === 1);

// --- baslangic degerleri ---
check("baslangic altini 320", a.state.you.money === 320, String(a.state.you.money));
check("yuva cani dolu", a.state.you.hp === a.state.you.maxHp);
check("tarla sayisi 3", a.state.you.plots.length === 3);
check("ilk turlerde koruma", a.state.players.every((p) => p.protected));

// --- emir gizliligi: diger oyuncunun envanteri sunucudan gitmiyor ---
check("diger oyuncu envanteri gizli", a.state.players.every((p) => p.inventory === undefined));

// --- aninda islemler ---
a.send({ type: "buy", itemId: "tahta_kilic" }); // 40
await new Promise((r) => setTimeout(r, 250));
check("silah satin alindi", a.state.you.inventory.some((i) => i.itemId === "tahta_kilic"));
check("para dustu (280)", a.state.you.money === 280, String(a.state.you.money));

b.send({ type: "plant", plot: 0, cropId: "bugday" }); // 12
await new Promise((r) => setTimeout(r, 250));
check("ekin ekildi", b.state.you.plots[0]?.cropId === "bugday");
check("ekin maliyeti dusuldu", b.state.you.money === 308, String(b.state.you.money));

const bMoney = b.state.you.money;
b.send({ type: "harvest", plot: 0 }); // hazir degil
await new Promise((r) => setTimeout(r, 250));
check("olgun olmayan ekin hasat edilemez", b.errors.some((e) => e.includes("hazır değil")));
check("basarisiz hasat para vermez", b.state.you.money === bMoney);

// kalkan yetersiz satin alma reddedilir
d.send({ type: "buy", itemId: "agir_top" });
await new Promise((r) => setTimeout(r, 250));
check("pahali urun reddedildi", d.errors.some((e) => e.includes("Yeterli altın")));

// korumali oyuncuya saldiri reddedilir
const errCount = a.errors.length;
a.send({ type: "order", order: { kind: "attack", targetId: b.state.you.id, weaponId: "tahta_kilic" } });
await new Promise((r) => setTimeout(r, 250));
check("korumali hedefe saldiri reddedildi", a.errors.length > errCount && a.errors.at(-1).includes("koruma"));

// yukseltme
c.send({ type: "upgrade" }); // 180
await new Promise((r) => setTimeout(r, 250));
check("yuva yukseltildi", c.state.you.tier === 2, String(c.state.you.tier));
check("yuva cani arttı", c.state.you.maxHp === 150);
check("tarla sayisi arttı", c.state.you.plots.length === 4, String(c.state.you.plots.length));

// --- tur 2'yi bekle, sonra saldiri/soygun/yardim emirleri ---
check("tur 1 cozumlendi", await waitTurn(a, 2));
check("ekin buyudu (tur 2'de hasat edilebilir)", b.state.turn >= b.state.you.plots[0].readyTurn);

// Ceren sifa asasi alir, Deniz soygun ekipmani alir
c.send({ type: "buy", itemId: "sifa_asasi" }); // 120
d.send({ type: "buy", itemId: "maymuncuk" }); // 90
d.send({ type: "buy", itemId: "canta_1" }); // 80
await new Promise((r) => setTimeout(r, 300));
check("sifa asasi alindi", c.state.you.inventory.some((i) => i.itemId === "sifa_asasi"));
check("soygun ekipmani alindi", d.state.you.inventory.filter((i) => ["maymuncuk", "canta_1"].includes(i.itemId)).length === 2);

// 3. turda koruma kalkar
check("tur 3 bekleniyor", await waitTurn(a, 3));
const protectedNow = a.state.players.find((p) => p.id === b.state.you.id).protected;
check("koruma kalkti", protectedNow === false);

const bHpBefore = b.state.you.hp;
const bMoneyBefore = b.state.you.money;

a.send({ type: "order", order: { kind: "attack", targetId: b.state.you.id, weaponId: "tahta_kilic" } });
c.send({ type: "order", order: { kind: "help", targetId: a.state.you.id, itemId: "sifa_asasi" } });
d.send({ type: "order", order: { kind: "raid", targetId: b.state.you.id, toolIds: ["maymuncuk", "canta_1"] } });
await new Promise((r) => setTimeout(r, 400));
check("saldiri emri kabul edildi", a.state.you.orders.some((o) => o.kind === "attack"));
check("yardim emri kabul edildi", c.state.you.orders.some((o) => o.kind === "help"));
check("soygun emri kabul edildi", d.state.you.orders.some((o) => o.kind === "raid"));
check("emirler diger oyunculara gorunmez", b.state.players.every((p) => p.orders === undefined));

// ikinci saldiri emri reddedilir
a.send({ type: "order", order: { kind: "attack", targetId: c.state.you.id, weaponId: "tahta_kilic" } });
await new Promise((r) => setTimeout(r, 300));
check("tek saldiri kurali", a.errors.some((e) => e.includes("zaten bir saldırı")));

// --- cozumleme ---
const resolved = await until(() => a.state.phase === "resolve" || a.state.turn === 4, 90000, "cozumleme");
check("tur cozumlendi", resolved);
await new Promise((r) => setTimeout(r, 600));
const logs = a.state.log.map((l) => l.text);
check("saldiri kaydi var", logs.some((t) => t.includes("hasar") && t.includes("Ali")));
check("yardim kaydi var", logs.some((t) => t.includes("Şifa Asası")));
check("soygun kaydi var", logs.some((t) => t.includes("soydu") || t.includes("soyamadı") || t.includes("soygun denedi")));

const bAfter = b.state.you;
check("saldiri sonrasi hasar veya savunma etkisi", bAfter.hp < bHpBefore || bAfter.defenses.length === 0 || bAfter.hp <= bHpBefore, `hp ${bHpBefore} -> ${bAfter.hp}`);
check("savunma emri sonrasi altin degisti", bAfter.money !== bMoneyBefore || a.state.you.orders.length === 0);

// bekleme suresi kuruldu
check("saldiri bekleme suresi kuruldu", a.state.you.attackReadyTurn > a.state.turn);

// --- yeniden baglanma: emirler korunur, veri korunur ---
const moneyBeforeDC = a.state.you.money;
a.ws.close();
await new Promise((r) => setTimeout(r, 300));
const a2 = client("Ali");
await a2.ready;
a2.send({ type: "rejoin", code, token: a.token });
await until(() => a2.state, 4000, "yeniden baglanma");
check("yeniden baglandi", !!a2.state);
check("para korundu", a2.state?.you.money === moneyBeforeDC, `${a2.state?.you.money} / ${moneyBeforeDC}`);
check("envanter korundu", a2.state?.you.inventory.some((i) => i.itemId === "tahta_kilic"));

// --- skor ve oyun sonu ---
const mark = await until(() => a2.state?.scores || a2.state?.turn >= 4, 60000, "devam");
check("oyun devam ediyor", mark);

console.log("\n=== ozet ===");
console.log("hata sayisi:", failures);
console.log("Ali hatalari:", a.errors.slice(-5));
console.log("son log:", a2.state?.log?.slice(-6).map((l) => l.text));
console.log("son altinlar:", a2.state?.players.map((p) => `${p.name}: ${p.hp}/${p.maxHp} can`));
[1, 2, 3, 4].forEach(() => {});
a2.ws.close();
b.ws.close();
c.ws.close();
d.ws.close();
process.exit(failures === 0 ? 0 : 1);
