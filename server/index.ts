// HTTP + WebSocket sunucusu. Istemci sadece goruntuler; tum dogrulama burada.

import { CROPS, ITEMS, ITEM_MAP, MAX_DEFENSES, MAX_BUILDINGS, MAX_PLOTS, PLOT_PRICE, HP_UPGRADE_COST, HP_UPGRADE_AMOUNT, HP_UPGRADE_EVERY } from "./config";
import { join } from "node:path";
import { Room, allRooms, createRoom, getRoom, tickRooms, type Player } from "./game";

const PORT = Number(process.env.PORT ?? 3000);
const ROOT = join(import.meta.dir, "../public");

interface SocketData {
  roomCode?: string;
  playerId?: string;
}

function stateFor(room: Room, me: Player) {
  const h = room.house(me);
  return {
    code: room.code,
    phase: room.phase,
    turn: room.turn,
    endsAt: room.endsAt,
    winner: room.winner,
    duration: room.duration,
    hostId: room.hostId,
    serverNow: Date.now(),
    you: {
      id: me.id,
      name: me.name,
      money: me.money,
      hp: me.hp,
      maxHp: room.maxHp(me),
      hpBonus: me.hpBonus,
      hpUp: { cost: HP_UPGRADE_COST, amount: HP_UPGRADE_AMOUNT, every: HP_UPGRADE_EVERY, nextTurn: room.nextHpUpTurn(me) },
      help: { nextTurn: room.nextHelpTurn(me) },
      raid: { nextTurn: room.nextRaidTurn(me) },
      attack: { nextTurn: room.nextAttackTurn(me) },
      tier: me.tier,
      tierName: h.name,
      nextTier: me.tier < 6 ? { name: houseName(me.tier + 1), cost: h.upCost } : null,
      plots: me.plots,
      plotCount: me.plots.length,
      plotPrice: PLOT_PRICE,
      maxPlots: MAX_PLOTS,
      cropList: CROPS,
      inventory: me.inventory,
      defenses: me.defenses.map((d) => ({ ...d, def: ITEM_MAP[d.itemId] })),
      buildings: me.buildings.map((id) => ITEM_MAP[id]),
      orders: me.orders,
      economy: room.economy(me),
      defense: room.defensePower(me),
      protected: room.isProtected(me),
      score: room.score(me),
      stats: me.stats,
      alive: me.alive,
      ready: me.ready,
    },
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      isBot: p.isBot,
      tier: p.tier,
      tierName: room.house(p).name,
      // Diger oyuncularin can, savunma ve geliri gizli tutulur; istemciye gonderilmez.
      online: p.socketId !== null || p.isBot,
      alive: p.alive,
      protected: room.isProtected(p),
      isHost: p.id === room.hostId,
      ready: room.phase === "resolve" ? room.isReady(p) : false,
      score: room.phase === "ended" ? room.score(p) : undefined,
    })),
    readyInfo: room.readyInfo(),
    log: room.log.filter((l) => !l.to || l.to === me.id).slice(-40),
    messages: room.messages.filter((m) => m.fromId === me.id || m.toId === me.id).slice(-100),
    chat: room.chat.slice(-50),
    scores: room.scores,
    limits: { maxDefenses: MAX_DEFENSES, maxBuildings: MAX_BUILDINGS, maxPlots: MAX_PLOTS, plotPrice: PLOT_PRICE },
  };
}

function houseName(tier: number): string {
  const names = ["Küçük Kulübe", "Ahşap Ev", "Taş Ev", "Betonarme Ev", "Büyük Malikâne", "Kale"];
  return names[tier - 1] ?? "Kale";
}

function send(ws: any, obj: unknown) {
  try {
    ws.send(JSON.stringify(obj));
  } catch {}
}

function broadcast(room: Room) {
  for (const p of room.players) {
    if (p.socketId) sendById(p.socketId, { type: "state", state: stateFor(room, p) });
  }
}

const sockets = new Map<string, any>();
const socketData = new WeakMap<any, SocketData & { socketId?: string }>();

function sendById(id: string, obj: unknown) {
  const ws = sockets.get(id);
  if (ws) send(ws, obj);
}

const server = Bun.serve<SocketData>({
  port: PORT,
  // Yerel test icin 127.0.0.1. Arkadaslarla internet uzerinden oynamak veya
  // Render gibi bir platformda calismak icin 0.0.0.0 kullan.
  hostname: process.env.HOST ?? (process.env.PORT ? "0.0.0.0" : "127.0.0.1"),
  fetch(req, srv) {
    const url = new URL(req.url);
    if (url.pathname === "/ws") {
      if (srv.upgrade(req, { data: {} })) return undefined;
      return new Response("WebSocket gerekli", { status: 400 });
    }
    if (url.pathname === "/api/market") {
      return Response.json({ items: ITEMS, crops: CROPS }, { headers: { "Cache-Control": "no-store" } });
    }
    if (url.pathname === "/api/rooms") {
      return Response.json(
        [...allRooms().values()].map((r) => ({
          code: r.code,
          phase: r.phase,
          turn: r.turn,
          endsAt: r.endsAt,
          players: r.players.map((p) => ({ name: p.name, online: p.socketId !== null })),
        })),
      );
    }
    // statik dosyalar
    let path = url.pathname === "/" ? "/index.html" : url.pathname;
    if (path.includes("..")) return new Response("Yasak", { status: 403 });
    const file = Bun.file(join(ROOT, path.replace(/^\//, "")));
    // Oyun resimleri onbellekte kalsin; yoksa her ekran ciziminde yeniden indirilip cozulur.
    if (path.startsWith("/sprites/")) {
      return new Response(file, { headers: { "Cache-Control": "public, max-age=31536000, immutable" } });
    }
    // Guncellemeler hemen gorunsun diye tarayici onbellegi kullanilmaz.
    return new Response(file, { headers: { "Cache-Control": "no-store" } });
  },
  websocket: {
    open(ws) {
      const id = crypto.randomUUID();
      sockets.set(id, ws);
      socketData.set(ws, { socketId: id });
    },
    message(ws, raw) {
      const socketId = socketData.get(ws)?.socketId as string;
      let msg: any;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return send(ws, { type: "error", message: "Geçersiz mesaj." });
      }
      handle(ws, socketId, msg);
    },
    close(ws) {
      const d = socketData.get(ws) ?? {};
      if (d.socketId) sockets.delete(d.socketId);
      const room = getRoom(d.roomCode);
      const p = room && d.playerId ? room.find(d.playerId) : undefined;
      if (room && p) {
        // Eski baglanti yeni baglantidan sonra kapanabilir; yeni soketi silme.
        if (p.socketId !== d.socketId) return;
        p.socketId = null;
        p.orders = p.orders; // emirler korunur
        broadcast(room);
        // Sayfa yenileyen oyuncu kacmasin: 5 sn icinde donmezse hazir sayilir.
        setTimeout(() => {
          if (p.socketId !== null) return;
          if (advanceIfReady(room)) broadcast(room);
        }, 5000);
      }
    },
  },
});

function handle(ws: any, socketId: string, msg: any) {
  const t = msg.type;

  if (t === "create") {
    const name = cleanName(msg.name);
    if (!name) return send(ws, { type: "error", message: "Bir oyuncu adı yaz." });
    const room = createRoom();
    const p = room.addPlayer(name);
    room.hostId = p.id;
    p.socketId = socketId;
    joinRoom(ws, room, p);
    return;
  }

  if (t === "join") {
    const name = cleanName(msg.name);
    const room = getRoom(msg.code);
    if (!name) return send(ws, { type: "error", message: "Bir oyuncu adı yaz." });
    if (!room) return send(ws, { type: "error", message: "Oda bulunamadı. Kodu kontrol et." });
    if (room.phase !== "lobby") return send(ws, { type: "error", message: "Bu odada oyun başladı." });
    if (room.players.length >= 8) return send(ws, { type: "error", message: "Oda dolu (en fazla 8 oyuncu)." });
    const p = room.addPlayer(name);
    p.socketId = socketId;
    joinRoom(ws, room, p);
    broadcast(room);
    return;
  }

  if (t === "rejoin") {
    const room = getRoom(msg.code);
    if (!room) return send(ws, { type: "error", message: "Oda artık yok." });
    const p = room.findByToken(String(msg.token));
    if (!p) return send(ws, { type: "error", message: "Oturum bulunamadı. Yeni oda kur veya katıl." });
    p.socketId = socketId;
    joinRoom(ws, room, p);
    broadcast(room);
    return;
  }

  const d = socketData.get(ws) ?? {};
  const room = getRoom(d.roomCode);
  const me = room && d.playerId ? room.find(d.playerId) : undefined;
  if (!room || !me) return send(ws, { type: "error", message: "Önce bir odaya katıl." });

  const fail = (m: string | null) => {
    if (m) send(ws, { type: "error", message: m });
    return m === null;
  };

  switch (t) {
    case "start": {
      if (me.id !== room.hostId) return send(ws, { type: "error", message: "Sadece oda sahibi başlatabilir." });
      if (room.phase !== "lobby") return;
      if (room.players.length < 4) return send(ws, { type: "error", message: "Oyun için en az 4 oyuncu gerekli." });
      if (room.players.length > 8) return send(ws, { type: "error", message: "En fazla 8 oyuncu." });
      room.start();
      broadcast(room);
      return;
    }
    case "addBot": {
      if (me.id !== room.hostId) return send(ws, { type: "error", message: "Sadece oda sahibi bot ekleyebilir." });
      const err = room.addBot();
      if (err) return send(ws, { type: "error", message: err });
      broadcast(room);
      return;
    }
    case "removeBot": {
      if (me.id !== room.hostId) return send(ws, { type: "error", message: "Sadece oda sahibi bot çıkarabilir." });
      const err = room.removeBot();
      if (err) return send(ws, { type: "error", message: err });
      broadcast(room);
      return;
    }
    case "settings": {
      if (me.id !== room.hostId || room.phase !== "lobby") return;
      if ([5, 10, 15, 30, 45, 60].includes(msg.duration)) room.duration = msg.duration;
      broadcast(room);
      return;
    }
    case "buy":
      if (fail(room.buy(me, String(msg.itemId)))) broadcast(room);
      return;
    case "repair":
      if (fail(room.repairDefense(me))) broadcast(room);
      return;
    case "buyPlot":
      if (fail(room.buyPlot(me))) broadcast(room);
      return;
    case "plant":
      if (fail(room.plant(me, Number(msg.plot), String(msg.cropId)))) broadcast(room);
      return;
    case "harvest":
      if (fail(room.harvest(me, Number(msg.plot)))) broadcast(room);
      return;
    case "upgrade":
      if (fail(room.upgrade(me))) broadcast(room);
      return;
    case "hpUpgrade":
      if (fail(room.hpUpgrade(me))) broadcast(room);
      return;
    case "order":
      if (fail(room.setOrder(me, msg.order))) broadcast(room);
      return;
    case "cancelOrder":
      room.cancelOrder(me, msg.kind);
      broadcast(room);
      return;
    case "message":
      if (fail(room.sendMessage(me, String(msg.toId), msg.text))) broadcast(room);
      return;
    case "chat":
      if (fail(room.sendChat(me, msg.text))) broadcast(room);
      return;
    case "ready": {
      if (!fail(room.markReady(me))) return;
      advanceIfReady(room);
      broadcast(room);
      return;
    }
    case "leave": {
      room.players = room.players.filter((p) => p.id !== me.id);
      if (room.hostId === me.id) {
        const nextHost = room.players.find((p) => !p.isBot) ?? room.players[0];
        if (nextHost) room.hostId = nextHost.id;
      }
      if (room.players.length === 0) allRooms().delete(room.code);
      else {
        room.checkGameOver(); // oyundan cikan kalinca oyun bitebilir
        advanceIfReady(room);
      }
      send(ws, { type: "left" });
      broadcast(room);
      return;
    }
    default:
      send(ws, { type: "error", message: "Bilinmeyen işlem." });
  }
}

/** Herkes hazirsa yeni tura gecirir (veya oyunu bitirir). */
function advanceIfReady(room: Room): boolean {
  if (!room.allReady()) return false;
  const cont = room.nextTurn();
  if (!cont) {
    for (const p of room.players) if (p.socketId) sendById(p.socketId, { type: "ended", scores: room.scores });
  }
  return true;
}

function joinRoom(ws: any, room: Room, p: Player) {
  const d = socketData.get(ws) ?? {};
  d.roomCode = room.code;
  socketData.set(ws, d);
  d.playerId = p.id;
  send(ws, { type: "joined", roomCode: room.code, token: p.token, playerId: p.id });
  send(ws, { type: "state", state: stateFor(room, p) });
}

function cleanName(raw: unknown): string {
  const name = String(raw ?? "").trim().slice(0, 16);
  return name.length >= 2 ? name : "";
}

// Tur dongusu
setInterval(() => {
  tickRooms(
    Date.now(),
    (room) => {
      // cozumleme bitti: ozel sonuc penceresi icin log gonder
      for (const p of room.players) {
        if (!p.socketId) continue;
        sendById(p.socketId, { type: "results", turn: room.turn });
      }
      broadcast(room);
    },
    (room) => broadcast(room),
    (room) => {
      for (const p of room.players) if (p.socketId) sendById(p.socketId, { type: "ended", scores: room.scores });
      broadcast(room);
    },
  );
}, 400);

console.log(`Yuva Savaşı sunucusu: http://${server.hostname}:${server.port}`);
