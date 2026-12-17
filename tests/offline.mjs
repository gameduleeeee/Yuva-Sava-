/* Tur sonunda baglantisi kopan oyuncu oyunu kilitlemez; kisa sure icinde donen oyuncu beklenir. */

const SOCK = `ws://127.0.0.1:${process.argv[2] || "3000"}/ws`;
let fails = 0;
const check = (n, c, e = "") => { if (c) console.log("OK  ", n); else { fails++; console.log("FAIL", n, e); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mk = (name) => {
  const c = { name, ws: new WebSocket(SOCK), state: null };
  c.ready = new Promise((r) => (c.ws.onopen = r));
  c.send = (o) => c.ws.send(JSON.stringify(o));
  c.ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.type === "state") c.state = m.state; };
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
check("tur sonu geldi", await until(() => a.state.phase === "resolve", 40000, "resolve"));

// D'nin baglantisi kopar
d.ws.close();
await sleep(1200);
check("kisa kopmada tur ilerlemedi", a.state.phase === "resolve" && a.state.turn === 1, `${a.state.phase} ${a.state.turn}`);

// 5 sn sonra donmeyen oyuncu hazir sayilir; digerleri hazir olunca tur ilerler
a.send({ type: "ready" }); b.send({ type: "ready" }); c.send({ type: "ready" });
check("donmeyen oyuncu bekletmedi", await until(() => a.state.phase === "prep" && a.state.turn === 2, 9000, "tur 2"), `${a.state.phase} ${a.state.turn}`);

console.log(fails === 0 ? "\nTUM CEVRIMDISI TESTLERI GECTI" : `\n${fails} HATA`);
[a, b, c].forEach((p) => p.ws.close());
process.exit(fails === 0 ? 0 : 1);
