/* Lobide bot ekleme/cikarma ve bot oyunu testi. */

const SOCK = `ws://127.0.0.1:${process.argv[2] || "3000"}/ws`;
let fails = 0;
const check = (n, c, e = "") => { if (c) console.log("OK  ", n); else { fails++; console.log("FAIL", n, e); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const mk = (name) => {
  const c = { name, ws: new WebSocket(SOCK), state: null, errors: [], token: null };
  c.ready = new Promise((r) => (c.ws.onopen = r));
  c.send = (o) => c.ws.send(JSON.stringify(o));
  c.ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.type === "state") c.state = m.state;
    if (m.type === "joined") c.token = m.token;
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

const a = mk("Ali");
const b = mk("Bora");
await Promise.all([a.ready, b.ready]);

a.send({ type: "create", name: "Ali" });
await until(() => a.state, 4000, "oda");
const code = a.state.code;

// bot ekle
for (let i = 0; i < 3; i++) {
  a.send({ type: "addBot" });
  await sleep(250);
}
check("3 bot eklendi", a.state.players.filter((p) => p.isBot).length === 3, String(a.state.players.length));
check("bot isimleri dolu", a.state.players.filter((p) => p.isBot).every((p) => p.name.startsWith("Bot ")));
check("botlar cevrimici gorunur", a.state.players.filter((p) => p.isBot).every((p) => p.online));
const botIds = a.state.players.filter((p) => p.isBot).map((p) => p.id);
check("botlarin hedef id'si var", new Set(botIds).size === 3);

// yetki kontrolu
b.send({ type: "join", name: "Bora", code });
await sleep(400);
b.send({ type: "addBot" });
await sleep(300);
check("oda sahibi olmayan bot ekleyemez", b.errors.some((e) => e.includes("oda sahibi")));
check("yetkisiz bot eklenmedi", a.state.players.length === 5, String(a.state.players.length));

// cikarma
a.send({ type: "removeBot" });
await sleep(300);
check("bot cikarildi", a.state.players.filter((p) => p.isBot).length === 2);
a.send({ type: "addBot" });
await sleep(300);
check("bot yeniden eklendi", a.state.players.filter((p) => p.isBot).length === 3);

// oyun baslat (4 insan/bot toplami yeterli)
a.send({ type: "start" });
await sleep(600);
check("4 oyuncu ile basladi", a.state.phase === "prep", a.errors.join("|"));
check("tur 1", a.state.turn === 1);

// takas: tur 1 cozulunce oyun ilerler
await until(() => a.state.phase === "resolve" || a.state.turn === 2, 40000, "cozumleme");
await sleep(800);
const botsNow = a.state.players.filter((p) => p.isBot);
check("botlar oyunda kaliyor", botsNow.length === 3);
check("botlar ayni turu goruyor", botsNow.every((p) => typeof p.hp === "number" && p.hp >= 1));

// bot emirleri gizli kalmali: oyuncu listesinde orders alani yok
check("bot emirleri gizli", a.state.players.every((p) => p.orders === undefined));

// oyun akisi devam ediyor
check("tur ilerliyor", await until(() => a.state.turn >= 2, 40000, "tur 2"));

console.log(fails === 0 ? "\nTUM BOT TESTLERI GECTI" : `\n${fails} HATA`);
a.ws.close(); b.ws.close();
process.exit(fails === 0 ? 0 : 1);
