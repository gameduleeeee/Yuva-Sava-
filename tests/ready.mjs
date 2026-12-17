/* Tur sonu akisi: sure bitince otomatik yeni tur YOK, herkes Hazir deyince yeni tur. */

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

// prep sirasinda Hazir reddedilir
a.send({ type: "ready" });
await sleep(300);
check("hazirlik turunda hazir reddedildi", a.errors.some((e) => e.includes("hazır")), a.errors.join("|"));

// sure biter: tur cozulur, phase resolve olur
check("sure bitince tur cozuldu", await until(() => a.state.phase === "resolve", 40000, "resolve"), a.state?.phase);
check("tur 1 cozuldu", a.state.turn === 1);
check("hazir bilgisi var", a.state.readyInfo && a.state.readyInfo.total === 4, JSON.stringify(a.state.readyInfo));
check("hazir olmayan oyuncu isaretli degil", a.state.you.ready === false);

// otomatik yeni tur YOK
await sleep(5000);
check("yeni tur otomatik baslamadi", a.state.phase === "resolve" && a.state.turn === 1, `${a.state.phase} ${a.state.turn}`);

// hazir sayilari
b.send({ type: "ready" });
await sleep(400);
check("B hazir olunca sayi 1", a.state.readyInfo.count === 1, JSON.stringify(a.state.readyInfo));
check("B hazir gorunuyor", b.state.you.ready === true);
check("A hazir gorunmuyor", a.state.you.ready === false);

a.send({ type: "ready" });
c.send({ type: "ready" });
await sleep(400);
check("3 hazir olunca tur hala bitmedi", a.state.phase === "resolve" && a.state.turn === 1, `${a.state.phase} ${a.state.turn}`);
check("sayi 3", a.state.readyInfo.count === 3, JSON.stringify(a.state.readyInfo));

// son kisi hazir -> yeni tur
d.send({ type: "ready" });
check("herkes hazir olunca tur 2 basladi", await until(() => a.state.phase === "prep" && a.state.turn === 2, 4000, "tur 2"), `${a.state.phase} ${a.state.turn}`);
check("yeni turda hazir sifirlandi", a.state.you.ready === false && a.state.readyInfo.count === 0);
check("yeni turda sure isliyor", a.state.endsAt > Date.now());
check("diger oyuncular da tur 2 goruyor", b.state.turn === 2 && c.state.turn === 2 && d.state.turn === 2);

console.log(fails === 0 ? "\nTUM HAZIR TESTLERI GECTI" : `\n${fails} HATA`);
[a, b, c, d].forEach((p) => p.ws.close());
process.exit(fails === 0 ? 0 : 1);
