/* Arayuz denemesi icin 4 bot: oda kurar, 5. oyuncuyu (tarayici) bekler ve oyunu baslatir. */

const PORT = process.argv[2] || "3000";
const SOCK = `ws://127.0.0.1:${PORT}/ws`;
const NAMES = ["Bot Ayşe", "Bot Kaan", "Bot Elif", "Bot Mert"];

const bots = NAMES.map((name) => {
  const b = { name, ws: new WebSocket(SOCK), state: null, token: null };
  b.ready = new Promise((res) => (b.ws.onopen = res));
  b.send = (o) => b.ws.send(JSON.stringify(o));
  b.ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.type === "joined") b.token = m.token;
    if (m.type === "state") {
      b.state = m.state;
      handleTurn(b);
    }
  };
  return b;
});

const seen = new Set();
function handleTurn(b) {
  const s = b.state;
  if (!s || s.phase !== "prep") return;
  const key = `${b.name}:${s.turn}`;
  if (seen.has(key)) return;
  seen.add(key);
  const y = s.you;
  const plants = y.plots.map((p, i) => (p ? -1 : i)).filter((i) => i >= 0);
  if (plants.length && y.money >= 30) b.send({ type: "plant", plot: plants[0], cropId: "bugday" });
  y.plots.forEach((p, i) => { if (p && s.turn >= p.readyTurn) b.send({ type: "harvest", plot: i }); });
  if (y.money > 300) b.send({ type: "buy", itemId: "ahsap_cit" });
  if (s.turn >= 3 && y.money > 120 && !y.orders.length) {
    const target = s.players.find((p) => p.id !== y.id && !p.protected);
    const weapon = y.inventory.find((i) => i.durability > 0);
    if (target && weapon) b.send({ type: "order", order: { kind: "attack", targetId: target.id, weaponId: weapon.itemId } });
  }
}

await Promise.all(bots.map((b) => b.ready));
bots[0].send({ type: "create", name: NAMES[0] });
await new Promise((r) => setTimeout(r, 500));
const code = bots[0].state.code;
for (const b of bots.slice(1)) b.send({ type: "join", name: b.name, code });
console.log("ODA KODU:", code);
console.log(`Tarayicida http://127.0.0.1:${PORT}/ ac ve bu kodla katil. 5 oyuncu olunca oyun baslar.`);

const timer = setInterval(() => {
  const host = bots[0];
  if (host.state && host.state.phase === "lobby" && host.state.players.length >= 5) {
    host.send({ type: "start" });
    clearInterval(timer);
    console.log("Oyun baslatildi.");
  }
}, 1000);

setInterval(() => {
  const host = bots[0];
  console.log(`durum: ${host.state?.phase} tur ${host.state?.turn} oyuncu ${host.state?.players.length}`);
}, 15000);

process.on("SIGINT", () => process.exit(0));
