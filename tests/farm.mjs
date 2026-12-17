/* Ekin ekme ve hasat dogrulama testi: tek oyuncu, izole oda. */

const PORT = process.argv[2] || "3000";
const SOCK = `ws://127.0.0.1:${PORT}/ws`;
let fails = 0;
const check = (n, c, e = "") => { if (c) console.log("OK  ", n); else { fails++; console.log("FAIL", n, e); } };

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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const players = [mk("Ekin"), mk("Bora"), mk("Cem"), mk("Duru")];
await Promise.all(players.map((p) => p.ready));
players[0].send({ type: "create", name: "Ekin" });
await sleep(500);
const code = players[0].state.code;
players.slice(1).forEach((p) => p.send({ type: "join", name: p.name, code }));
await sleep(600);
players[0].send({ type: "start" });
await sleep(600);
const me = players[0];

me.send({ type: "plant", plot: 1, cropId: "safran" });
await sleep(300);
check("safran eklendi (tek tarla)", me.state.you.plots.filter((p) => p && p.cropId === "safran").length === 1);
check("sadece tarla 1 dolu", me.state.you.plots.filter(Boolean).length === 1 && me.state.you.plots[1].cropId === "safran");
check("maliyet 150 dusuldu", me.state.you.money === 320 - 150, String(me.state.you.money));
check("hazir turu 5", me.state.you.plots[1].readyTurn === 5, String(me.state.you.plots[1].readyTurn));

me.send({ type: "plant", plot: 1, cropId: "bugday" });
await sleep(250);
check("dolu tarla reddedildi", me.errors.some((e) => e.includes("dolu")));
check("ikinci ekim para dusurmedi", me.state.you.money === 170, String(me.state.you.money));

me.send({ type: "harvest", plot: 1 });
await sleep(250);
check("hazir olmayan safran hasat edilmedi", me.state.you.plots[1]?.cropId === "safran");

// tarla siniri
me.send({ type: "plant", plot: 9, cropId: "bugday" });
await sleep(250);
check("gecersiz tarla reddedildi", me.errors.some((e) => e.includes("Geçersiz tarla")));

console.log(fails === 0 ? "\nTUM EKIN TESTLERI GECTI" : `\n${fails} HATA`);
players.forEach((p) => p.ws.close());
process.exit(fails === 0 ? 0 : 1);
