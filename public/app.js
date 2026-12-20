/* Yuva Savaşı istemcisi.
   Not: Bu dosya sadece goruntuler. Para, hasar, soygun sonucu gibi tum kararlar sunucuda. */

const ICONS = {
  tahta_kilic: "🗡️", demir_kilic: "🗡️", celik_kilic: "⚔️", mizrak: "🔱", yay: "🏹",
  tabanca: "🔫", tufek: "🔫", agir_top: "🔫",
  ahsap_cit: "🪵", tahta_duvar: "🧱", metal_tel: "🔗", tas_duvar: "🪨", demir_kapi: "🚪",
  beton_duvar: "🧊", kule: "🗼", guclu_kapi: "🚪", tuzak: "🕳️",
  degirmen: "🌀", firin: "🔥", ahir: "🐄",
  maymuncuk: "🗝️", tel_makasi: "✂️", kocbasi: "🪓", kilit_seti: "🔐", gizlilik: "👻",
  ayakkabi_kutusu: "📦", yastik_alti: "🛏️", celik_kasa: "🗄️", gizli_bolme: "🧳",
  sifa_asasi: "🪄", can_iksiri: "🧪", tamir_kit: "🧰", kaynak_yardimi: "💰",
};
const CAT_ICON = { weapon: "⚔️", defense: "🛡️", building: "🏭", tool: "🔧", help: "💚" };
const CAT_NAME = { weapon: "Saldırı", defense: "Savunma", building: "Üretim", tool: "Soygun", help: "Yardım" };

let ws = null;
let S = null; // son sunucu durumu
let sendQueue = [];
const ui = {
  tab: "yuva",
  sub: null, // yuva sekmesi alt sayfasi (ornek: "tarla")
  yuvaPanel: null, // yuva koyunde acik panel (house, defense, building)
  modal: null,
  plantPlot: null,
  marketCat: "weapon",
  pendingBuy: null, // satin alma istegi yoldayken buton kilitlenir
  msgText: "", // yazilan mesaj
  chatOpen: false, // ortak sohbet kutusu acik mi
  chatText: "", // ortak sohbete yazilan
  raidTools: [],
  reveal: 0, // tur sonu olaylarindan kac tanesi gosterildi
  revealStart: 0,
  turnScene: false, // tur sonu sahnesi acik mi
  sceneDoneAt: 0,
  name: localStorage.getItem("ys_name") || "",
  code: localStorage.getItem("ys_code") || "",
  reconnect: 0,
  connected: false,
};

const el = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = (n) => Math.round(n).toLocaleString("tr-TR");
const icon = (id, cat) => ICONS[id] || CAT_ICON[cat] || "❔";

/* ---------------- baglanti ---------------- */
function connect() {
  const proto = location.protocol === "https:" ? "wss" : "ws";
  ws = new WebSocket(`${proto}://${location.host}/ws`);
  ws.onopen = () => {
    ui.connected = true;
    const token = localStorage.getItem("ys_token");
    const code = localStorage.getItem("ys_code");
    if (token && code) send({ type: "rejoin", code, token });
    else render();
  };
  ws.onmessage = (ev) => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    if (msg.type === "joined") {
      localStorage.setItem("ys_token", msg.token);
      localStorage.setItem("ys_code", msg.roomCode);
      ui.code = msg.roomCode;
      ui.modal = null;
    } else if (msg.type === "state") {
      const prevPhase = S?.phase;
      const prevTurn = S?.turn;
      S = msg.state;
      S._recv = Date.now();
      ui.reconnect = 0;
      ui.pendingBuy = null;
      localStorage.setItem("ys_code", S.code);
      if (S.phase === "lobby") ui.modal = null;
      if (S.phase === "resolve" && (prevPhase !== "resolve" || prevTurn !== S.turn)) {
        // tur sonu: tam ekran sahne acilir, olaylar sirayla yazilir, sonra kaldigi sayfaya doner
        ui.reveal = 0;
        ui.revealStart = Date.now();
        ui.turnScene = true;
        ui.sceneDoneAt = 0;
        ui.modal = null;
        ui.plantPlot = null;
        ui.yuvaPanel = null;
      } else if (S.phase !== "resolve") {
        ui.turnScene = false;
      }
      render();
    } else if (msg.type === "error") {
      ui.pendingBuy = null;
      toast(msg.message, true);
      if (/Oda artık yok|Oturum bulunamadı/.test(msg.message)) resetSession();
      if (/Oda bulunamadı/.test(msg.message)) resetSession();
    } else if (msg.type === "left") {
      resetSession(true);
      render();
    } else if (msg.type === "results" || msg.type === "ended") {
      // durum mesaji zaten geliyor
    }
  };
  ws.onclose = () => {
    ui.connected = false;
    render();
    setTimeout(connect, 1500);
  };
}

function send(obj) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
  else sendQueue.push(obj);
}

function resetSession(keepName) {
  localStorage.removeItem("ys_token");
  localStorage.removeItem("ys_code");
  S = null;
  ui.modal = null;
  ui.plantPlot = null;
  ui.sub = null;
  if (seedDrag && seedDrag.ghost) seedDrag.ghost.remove();
  seedDrag = null;
  ui.yuvaPanel = null;
  ui.msgText = "";
  if (!keepName) ui.code = "";
  render();
}

/* ---------------- kucuk yardimcilar ---------------- */
let toastTimer = null;
function toast(text, isErr) {
  const t = el("toast");
  t.textContent = text;
  t.className = "toast show" + (isErr ? " err" : "");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = "toast"; }, 2400);
}

function bar(value, max, cls) {
  const pct = Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100));
  return `<div class="bar ${cls}"><i style="width:${pct}%"></i></div>`;
}

/* ---------------- render ---------------- */
function render() {
  const app = el("app");
  if (!ui.connected) {
    app.className = "";
    app.innerHTML = `<div class="boot">Sunucuya bağlanıyor…</div>`;
    return;
  }
  if (!S) {
    app.className = "";
    app.innerHTML = screenAuth();
    return;
  }
  if (S.phase === "lobby") {
    app.className = "";
    app.innerHTML = screenLobby() + chatWidget(true);
    scrollChat();
    return;
  }
  // Tur sonu sahnesi: tam ekran olay akisi
  if (S.phase === "resolve" && ui.turnScene) {
    app.className = "";
    app.innerHTML = screenTurnScene() + chatWidget(true);
    scrollChat();
    return;
  }
  // Yuvam ana sayfasi ekrani tamamen kaplasin
  app.className = ui.tab === "yuva" && !ui.sub ? "yfill" : "";
  // Köy ekranında sohbet düğmesi haritanın sağ altındadır; diğer sekmelerde yüzen düğme görünür.
  app.innerHTML = screenGame() + chatWidget(!(ui.tab === "yuva" && !ui.sub));
  scrollChat();
  tick();
}

function scrollChat() {
  const cl = el("chatlist");
  if (cl) cl.scrollTop = cl.scrollHeight;
}

/* Köy sohbeti: herkesin gordugu ortak sohbet; acikken ekranin sag altinda durur. */
function chatWidget(showFab) {
  if (!S) return "";
  const msgs = S.chat || [];
  if (!ui.chatOpen) {
    return showFab ? `<button class="chatfab" data-act="chat-toggle">💬 Köy Sohbeti</button>` : "";
  }
  return `<div class="chatbox">
    <div class="chathead"><b>💬 Köy Sohbeti</b><button class="small ghost" data-act="chat-toggle">✕</button></div>
    <div class="chatlist" id="chatlist">
      ${msgs.length === 0 ? `<p class="tiny">Henüz mesaj yok. Köydeki herkesin göreceği bir mesaj yaz.</p>` : msgs.map((m) => `<div class="chatline"><b>${esc(m.name)}</b>${m.fromId === S.you.id ? " (sen)" : ""}: ${esc(m.text)}</div>`).join("")}
    </div>
    <div class="row" style="gap:4px">
      <input class="grow" maxlength="300" placeholder="Köy halkına yaz..." value="${esc(ui.chatText)}" data-model="chatText" />
      <button class="small primary" data-act="chat-send">Gönder</button>
    </div>
  </div>`;
}

/* Tur sonu sahnesi: "X. tur bitti" ve bu turun olaylari sirayla. */
function screenTurnScene() {
  const lines = (S.log || []).filter((l) => l.turn === S.turn);
  const reveal = Math.min(lines.length, ui.reveal || 0);
  const shown = lines.slice(0, reveal);
  const done = reveal >= lines.length;
  return `<div class="turnscene">
    <div class="turnsheet">
      <h2>🏁 ${S.turn}. tur bitti</h2>
      <div class="turnlog">
        ${lines.length === 0 ? `<p class="tiny center">Bu tur emir verilmedi.</p>` : shown.map((l) => `<div class="logline ${l.kind} appear">${esc(l.text)}</div>`).join("")}
      </div>
      ${!done ? `<p class="tiny center">Olaylar sırayla açılıyor…</p>` : ""}
    </div>
  </div>`;
}

function screenAuth() {
  return `
    <div class="hero">
      <div class="logo">🏯</div>
      <h1>YUVA SAVAŞI</h1>
      <p class="muted">4-8 arkadaş, aynı turda, tek odada.</p>
    </div>
    <div class="card">
      <label class="muted tiny">Oyuncu adı</label>
      <div class="spacer"></div>
      <input id="in-name" maxlength="16" placeholder="Adın" value="${esc(ui.name)}" data-model="name" />
      <div class="spacer"></div>
      <button class="primary full" data-act="create">Oda Kur</button>
    </div>
    <div class="card">
      <label class="muted tiny">Oda kodu ile katıl</label>
      <div class="spacer"></div>
      <input id="in-code" inputmode="numeric" maxlength="4" placeholder="4 haneli kod" value="${esc(ui.code)}" data-model="code" />
      <div class="spacer"></div>
      <button class="full" data-act="join">Odaya Katıl</button>
    </div>
    <p class="tiny center">Oyun çevrimiçi ve sunucu tabanlı. Altın, hasar ve soygun sonuçları sunucuda hesaplanır.</p>`;
}

function screenLobby() {
  const isHost = S.you.id === S.hostId;
  const count = S.players.length;
  const ready = count >= 4 && count <= 8;
  return `
    <div class="topbar">
      <div class="turnrow"><b>Lobi</b><span class="chip gold">${count}/8 oyuncu</span>
        <button class="small ghost" data-act="leave" style="margin-left:auto">Çık</button></div>
    </div>
    <div class="card center">
      <div class="muted tiny">Oda kodu</div>
      <div class="codebox">${esc(S.code)}</div>
      <button class="small" data-act="copy">Kodu Kopyala</button>
    </div>
    <div class="card">
      <h3>Oyuncular</h3>
      ${S.players.map((p) => `
        <div class="row between" style="padding:6px 0">
          <span><span class="dot ${p.online ? "on" : ""}"></span> ${esc(p.name)}${p.isBot ? ' <span class="badge">bot</span>' : ""}${p.isHost ? ' <span class="badge gold">oda sahibi</span>' : ""}</span>
          <span class="tiny">${p.id === S.you.id ? "sen" : p.isBot ? "bilgisayar" : p.online ? "çevrimiçi" : "beklemede"}</span>
        </div>`).join("")}
      ${count < 4 ? `<p class="tiny">En az 4 oyuncu gerekli. Eksik: ${4 - count}</p>` : ""}
      ${isHost ? `<div class="row" style="margin-top:8px">
        <button class="small green grow" data-act="add-bot" ${count >= 8 ? "disabled" : ""}>➕ Bot Ekle</button>
        <button class="small ghost grow" data-act="remove-bot" ${S.players.some((p) => p.isBot) ? "" : "disabled"}>➖ Bot Çıkar</button>
      </div>
      <p class="tiny">Botlar tur başında kendi emirlerini verir. Arkadaşların gelmezse botlarla oynayabilirsin.</p>` : ""}
    </div>
    <div class="card">
      <h3>Ayarlar</h3>
      <div class="row between" style="padding:6px 0">
        <span class="tiny">Tur süresi</span>
        <span class="row wrap" style="gap:4px;justify-content:flex-end">
          ${[5, 10, 15, 30, 45, 60].map((v) => `<button class="small ${S.duration === v ? "primary" : ""}" data-act="duration" data-v="${v}" ${isHost ? "" : "disabled"}>${v} sn</button>`).join("")}
        </span>
      </div>
      <p class="tiny" style="padding:6px 0 0">Tur sınırı yok. Oyun, tek oyuncu kalana kadar sürer.</p>
    </div>
    ${isHost
      ? `<button class="primary full" data-act="start" ${ready ? "" : "disabled"}>Oyunu Başlat</button>`
      : `<p class="tiny center">Oda sahibinin başlatması bekleniyor…</p>`}
    <div class="spacer"></div>
    <p class="tiny center">Her turda herkes aynı anda emir verir. Emirler tur bitene kadar gizli kalır.</p>`;
}

function screenGame() {
  return `
    ${topBar()}
    ${S.phase !== "ended" && !S.you.alive ? `<div class="card" style="border-color:var(--red)"><b>💥 Oyun dışısın.</b> <span class="tiny">Yuvan yıkıldı. Oyun bitene kadar izleyebilirsin.</span></div>` : ""}
    <div id="content">${tabContent()}</div>
    ${modalHtml()}`;
}

function topBar() {
  const y = S.you;
  return `
    <div class="topbar">
      <div class="turnrow">
        <span class="turnbadge">Tur ${S.turn}</span>
        <span class="chip">🏷️ ${esc(S.code)}</span>
        <span class="timer" id="timer">--</span>
      </div>
      <div class="progress"><i id="tprog" style="width:0%"></i></div>
      <div class="statrow">
        <span class="chip gold">💰 ${money(y.money)}</span>
        <span class="chip green">❤️ ${Math.round(y.hp)}/${y.maxHp}</span>
        ${y.alive ? "" : `<span class="chip red">💀 oyun dışı</span>`}
      </div>
      ${pendingOrders()}
      ${readyButton()}
    </div>`;
}

/* Hazır butonu üst çubukta her zaman durur; sadece tur sonu olayları açıldıktan sonra basılabilir. */
function readyButton() {
  const info = S.readyInfo || { count: 0, total: 0 };
  if (S.phase === "prep") {
    return `<div class="readyrow">
      <button class="primary full" disabled>⏳ Hazır — tur bitince</button>
    </div>`;
  }
  if (S.phase !== "resolve") return "";
  const lines = (S.log || []).filter((l) => l.turn === S.turn).length;
  const done = (ui.reveal || 0) >= lines;
  if (!done) {
    return `<div class="readyrow">
      <button class="primary full" disabled>Hazır</button>
      <p class="tiny center">Olaylar sırayla açılıyor…</p>
    </div>`;
  }
  if (S.you.ready) {
    return `<div class="readyrow">
      <button class="primary full" disabled>✓ Hazır — diğer oyuncular bekleniyor (${info.count}/${info.total})</button>
    </div>`;
  }
  return `<div class="readyrow">
    <button class="primary full" data-act="ready">Hazır</button>
    <p class="tiny center">Herkes hazır deyince yeni tur başlar (${info.count}/${info.total} hazır).</p>
  </div>`;
}

function pendingOrders() {
  const y = S.you;
  if (!y.orders.length) return "";
  const name = (id) => esc(S.players.find((p) => p.id === id)?.name || "?");
  return `<div class="statrow">
    ${y.orders.map((o) => {
      if (o.kind === "attack") return `<span class="chip red">⚔️ ${name(o.targetId)} <b data-act="cancel" data-kind="attack" style="cursor:pointer">✕</b></span>`;
      if (o.kind === "raid") return `<span class="chip gold">🕵️ ${name(o.targetId)} <b data-act="cancel" data-kind="raid" style="cursor:pointer">✕</b></span>`;
      return `<span class="chip green">💚 ${name(o.targetId)} <b data-act="cancel" data-kind="help" style="cursor:pointer">✕</b></span>`;
    }).join("")}
  </div>`;
}

function tabBar() {
  const tabs = [["yuva", "🏯", "Yuvam"], ["oyuncular", "👥", "Oyuncular"], ["market", "🛒", "Market"], ["envanter", "🎒", "Çanta"], ["gunluk", "📜", "Günlük"]];
  return `<div class="tabbar">${tabs.map(([k, i, n]) =>
    `<button class="${ui.tab === k ? "on" : ""}" data-act="tab" data-tab="${k}"><b>${i}</b>${n}</button>`).join("")}</div>`;
}

function tabBack() {
  return `<div class="backrow"><button class="small ghost" data-act="back">‹ Köy</button></div>`;
}

function tabContent() {
  if (ui.tab === "yuva") {
    if (ui.sub === "tarla") return tabTarla();
    return tabYuva();
  }
  if (ui.tab === "oyuncular") return tabBack() + tabPlayers();
  if (ui.tab === "market") return tabBack() + tabMarket();
  if (ui.tab === "envanter") return tabBack() + tabInventory();
  return tabBack() + tabLog();
}

/* ---------------- YUVAM ---------------- */
function tabYuva() {
  const y = S.you;
  return `
    <div class="village">
      <div class="vscene">${villageMapSvg(y)}</div>
      <div class="vhead">
        <div class="row between">
          <b>${houseIcon(y.tier)} ${esc(y.tierName)}</b>
          <span class="tiny">${esc(y.name)}</span>
        </div>
        <div class="vmt">${bar(y.hp, y.maxHp, "hp")}</div>
        <div class="row between">
          <span class="tiny">❤️ ${Math.round(y.hp)} / ${y.maxHp}${y.hpBonus > 0 ? ` (+${y.hpBonus})` : ""}</span>
          <span class="tiny">💰 ${money(y.money)}</span>
        </div>
      </div>
      ${ui.yuvaPanel ? yuvaPanel(y) : ""}
    </div>`;
}

function savunmaRepairRow(d) {
  const cost = d.def.repairCost ?? 0;
  const when = d.brokenTurn ? d.brokenTurn + 3 : S.turn;
  const wait = Math.max(0, when - S.turn);
  const can = S.phase === "resolve" && wait === 0 && S.you.money >= cost;
  const note = S.phase !== "resolve" ? "Tamir tur sonu bekleme süresinde yapılır." : wait > 0 ? `Tamir için ${when}. turu bekle (${wait} tur).` : S.you.money < cost ? "Yeterli altın yok." : "Savunma tam dayanıklılıkla geri gelir.";
  return `<div class="spacer"></div>
    <button class="small primary full" data-act="repair" ${can ? "" : "disabled"}>🔧 ${esc(d.def.name)} tamir et (${money(cost)} 💰)</button>
    <p class="tiny">${note}</p>`;
}

function yuvaPanel(y) {
  const close = `<button class="small ghost" data-act="yclose">✕</button>`;
  if (ui.yuvaPanel === "house") {
    const canUp = S.phase === "resolve" && y.money >= (y.nextTier?.cost ?? Infinity);
    return `<div class="vpanel">
      <div class="row between"><b>${houseIcon(y.tier)} ${esc(y.tierName)}</b>${close}</div>
      <p class="tiny">❤️ ${Math.round(y.hp)} / ${y.maxHp}${y.hpBonus > 0 ? ` (+${y.hpBonus})` : ""} · 🛡️ güç ${y.defense} · gelir ${money(y.economy)} altın/tur</p>
      <div class="spacer"></div>
      ${hpUpButton(y)}
      <div class="spacer"></div>
      ${y.nextTier
        ? `<button class="small primary full" data-act="upgrade" ${canUp ? "" : "disabled"}>⬆ ${esc(y.nextTier.name)} (${money(y.nextTier.cost)} 💰)</button>
           <p class="tiny">${S.phase !== "resolve" ? "Yükseltme tur sonunda yapılır." : y.money < y.nextTier.cost ? "Yeterli altın yok." : "Yuva büyür; savunma ve gelir artar."}</p>`
        : `<span class="badge gold">En üst seviye</span>`}
      <div class="spacer"></div>
      <div class="row" style="gap:4px">
        <button class="small grow" data-act="ypanel" data-panel="defense">🛡️ Savunma</button>
        <button class="small grow" data-act="ypanel" data-panel="building">🏭 Üretim</button>
      </div>
    </div>`;
  }
  if (ui.yuvaPanel === "defense") {
    return `<div class="vpanel">
      <div class="row between"><b>🛡️ Savunma</b>${close}</div>
      <p class="tiny">güç ${y.defense}</p>
      ${y.defenses.length === 0 ? `<p class="tiny">Savunma yapın yok. Marketten çit veya duvar kur.</p>` : `<div class="chips">
        ${y.defenses.map((d) => `<span class="chip sm">${icon(d.itemId)} ${esc(d.def.name)}${d.maxDurability > 0 ? (d.durability > 0 ? ` · ${d.durability}/${d.maxDurability}` : " · yıkıldı") : ""}</span>`).join("")}
      </div>`}
      ${y.defenses.filter((d) => d.maxDurability > 0 && d.durability <= 0).map((d) => savunmaRepairRow(d)).join("")}
      <div class="spacer"></div>
      <button class="small full" data-act="goMarket" data-cat="defense">🛡️ Market → Savunma</button>
    </div>`;
  }
  return `<div class="vpanel">
    <div class="row between"><b>🏭 Üretim binaları</b>${close}</div>
    <p class="tiny">gelir ${money(y.economy)} altın/tur</p>
    ${y.buildings.length === 0 ? `<p class="tiny">Boş. Her tur gelir için bina kur.</p>` : `<div class="chips">
      ${y.buildings.map((b) => `<span class="chip sm">${icon(b.id, "building")} ${esc(b.name)} +${b.income}/tur</span>`).join("")}
    </div>`}
    <div class="spacer"></div>
    <button class="small full" data-act="goMarket" data-cat="building">🏭 Market → Üretim</button>
  </div>`;
}

/* ---------------- Yuva koyu (izometrik gorunum) ---------------- */
function svgWin(x, y, w, h) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5" fill="#8fd3ff" stroke="#fff" stroke-width="1.3"/>`;
}

function svgTower(x, y, w, h, roofH, body, roof) {
  const d = w * 0.3, dy = d * 0.55;
  return `
    <polygon points="${x + w},${y - h} ${x + w + d},${y - h - dy} ${x + w + d},${y - dy} ${x + w},${y}" fill="#8d887c"/>
    <rect x="${x}" y="${y - h}" width="${w}" height="${h}" fill="${body}"/>
    ${svgWin(x + w * 0.28, y - h * 0.72, w * 0.44, Math.max(5, h * 0.24))}
    <polygon points="${x - 4},${y - h} ${x + w / 2},${y - h - roofH} ${x + w + 4},${y - h}" fill="${roof}"/>
    <line x1="${x + w / 2}" y1="${y - h - roofH}" x2="${x + w / 2}" y2="${y - h - roofH - 9}" stroke="#5b4a35" stroke-width="1.6"/>
    <polygon points="${x + w / 2},${y - h - roofH - 9} ${x + w / 2 + 10},${y - h - roofH - 6.5} ${x + w / 2},${y - h - roofH - 4}" fill="#4a90e2"/>
  `;
}

function svgBox(x, y, w, h, roofH, p) {
  const d = w * 0.34, dyy = d * 0.55;
  const s = [];
  // Zemin golgesi
  s.push(`<ellipse cx="${x + w / 2 + d * 0.45}" cy="${y + 3}" rx="${w * 0.66}" ry="${Math.max(5, w * 0.11)}" fill="#1f4d16" opacity=".32"/>`);
  s.push(`<polygon points="${x + w},${y - h} ${x + w + d},${y - h - dyy} ${x + w + d},${y - dyy} ${x + w},${y}" fill="${p.side}" stroke="rgba(0,0,0,.2)" stroke-width="1"/>`);
  s.push(`<rect x="${x}" y="${y - h}" width="${w}" height="${h}" fill="${p.body}" stroke="rgba(0,0,0,.18)" stroke-width="1"/>
    <rect x="${x + w}" y="${y - h}" width="${Math.max(3, w * 0.09)}" height="${h}" fill="#000" opacity=".08"/>`);
  // Tas temel
  s.push(`<rect x="${x - 1}" y="${y - 5}" width="${w + 2}" height="5" fill="#fff" opacity=".14"/><rect x="${x - 1}" y="${y - 1}" width="${w + 2}" height="2" fill="#000" opacity=".18"/>`);
  const dh = Math.max(12, Math.min(h * 0.62, 22)), dw = dh * 0.55;
  s.push(`<rect x="${x + w * 0.5 - dw / 2 - 1.5}" y="${y - dh - 1}" width="${dw + 3}" height="${dh + 1}" rx="2.5" fill="#fff" opacity=".3"/>`);
  s.push(`<rect x="${x + w * 0.5 - dw / 2}" y="${y - dh}" width="${dw}" height="${dh}" rx="2" fill="${p.door || "#5b3a22"}"/>`);
  s.push(`<circle cx="${x + w * 0.5 + dw * 0.28}" cy="${y - dh * 0.48}" r="1.3" fill="#ffd97a"/>`);
  const n = p.win || 0;
  const wy = y - h + Math.max(4, h * 0.16);
  const wh = Math.max(7, Math.min(h * 0.26, 11)), ww = wh * 1.15;
  if (n >= 1) s.push(svgWin(x + w * 0.15, wy, ww, wh));
  if (n >= 2) s.push(svgWin(x + w * 0.76 - ww, wy, ww, wh));
  if (n >= 3) s.push(svgWin(x + w * 0.5 - ww / 2, wy, ww, wh));
  s.push(`<polygon points="${x + w + 5},${y - h} ${x + w + d + 3},${y - h - dyy} ${x + w / 2 + d},${y - h - roofH - dyy} ${x + w / 2},${y - h - roofH}" fill="${p.roof2}" stroke="rgba(0,0,0,.22)" stroke-width="1"/>`);
  s.push(`<rect x="${x - 5}" y="${y - h}" width="${w + 10}" height="3" fill="#000" opacity=".22"/>`);
  s.push(`<polygon points="${x - 5},${y - h} ${x + w + 5},${y - h} ${x + w / 2},${y - h - roofH}" fill="${p.roof}" stroke="rgba(0,0,0,.24)" stroke-width="1.2"/>`);
  // Cati isigi
  s.push(`<polygon points="${x + 1},${y - h - 1} ${x + w / 2},${y - h - roofH + 2} ${x + w * 0.3},${y - h - roofH * 0.45}" fill="#fff" opacity=".22"/>`);
  if (p.chim) {
    const cx2 = x + w * 0.7, cy2 = y - h - roofH * 0.62;
    s.push(`<rect x="${cx2}" y="${cy2 - 14}" width="8" height="16" fill="#9c5b3c" stroke="rgba(0,0,0,.2)" stroke-width=".8"/>`);
    s.push(`<rect x="${cx2 - 1}" y="${cy2 - 16}" width="10" height="3" fill="#7a4630"/>`);
    s.push(`<ellipse cx="${cx2 + 11}" cy="${cy2 - 20}" rx="6" ry="4" fill="#fff" opacity=".7"/>`);
  }
  return s.join("");
}

function houseDef(tier) {
  return {
    1: { w: 56, h: 30, roof: 26, body: "#b98a55", side: "#96703f", roofC: "#d9c26b", roof2: "#b8a152", win: 1, door: "#6b4526" },
    2: { w: 68, h: 40, roof: 30, body: "#a9794c", side: "#875f38", roofC: "#c4553a", roof2: "#9c3f2b", win: 2, chim: 1, door: "#5b3a22" },
    3: { w: 82, h: 48, roof: 32, body: "#cfc9bd", side: "#a8a295", roofC: "#c8562f", roof2: "#9e3d20", win: 2, chim: 1, door: "#5b3a22" },
    4: { w: 94, h: 56, roof: 34, body: "#d9d3c7", side: "#b3ad9f", roofC: "#b23b32", roof2: "#8a2a24", win: 3, chim: 1, door: "#4a3320" },
    5: { w: 100, h: 60, roof: 36, body: "#e2dac9", side: "#bcb4a0", roofC: "#a83232", roof2: "#7e2424", win: 3, chim: 1, door: "#4a3320", tw: 1 },
    6: { w: 104, h: 64, roof: 24, body: "#c9c4b8", side: "#9f9a8e", roofC: "#4a78c2", roof2: "#355b99", win: 3, door: "#4a3320", tw: 2 },
  }[Math.min(6, Math.max(1, tier))];
}

/* Cizilmis oyun resimleri (public/sprites). w = genislik, cx = alt orta x, by = alt y */
const SPR = { house: [329, 313], board: [185, 216], field: [284, 228], market: [238, 248], oak: [179, 272], pine: [135, 249], fence: [162, 158], wall: [229, 169], crate: [94, 106], barrel: [84, 107], cart: [156, 138], bush: [117, 115], flowers: [96, 108], lamp: [88, 167], sign: [102, 178], rocks: [160, 173] };
const SPR_V = 1; // sprite degisince artir: onbellek yenilenir
const sprUrl = (name) => `/sprites/${name}.png?v=${SPR_V}`;
function spr(name, w, cx, by) {
  const [sw, sh] = SPR[name];
  const h = (w * sh) / sw;
  return `<image href="${sprUrl(name)}" x="${(cx - w / 2).toFixed(1)}" y="${(by - h).toFixed(1)}" width="${w}" height="${h.toFixed(1)}" preserveAspectRatio="none" decoding="sync"/>`;
}
/* Resimleri onceden yukle: ekran yeniden cizilince bekleme olmasin. */
function preloadSprites() {
  for (const n of [...Object.keys(SPR), "grass_tile", "stone_tile"]) {
    const im = new Image();
    im.src = sprUrl(n);
  }
}

function svgHouse(tier) {
  return spr("house", 116 + tier * 8, 260, 534);
}

function svgBuilding(cx, by, id) {
  if (id === "degirmen") return spr("cart", 58, cx, by + 14);
  if (id === "firin") return spr("barrel", 36, cx, by + 12);
  return spr("crate", 38, cx, by + 12);
}

function svgFields(y) {
  const cx = 224, by = 650, w = 132;
  const h = (w * SPR.field[1]) / SPR.field[0];
  const ready = y.plots.filter((p) => p && S.turn >= p.readyTurn).length;
  let s = spr("field", w, cx, by);
  if (ready) {
    s += `<circle cx="${cx + w / 2 - 16}" cy="${by - h + 20}" r="12" fill="#ffcf3f" stroke="#a8761c" stroke-width="2"/><text x="${cx + w / 2 - 16}" y="${by - h + 25}" font-size="14" font-weight="800" fill="#4a2f08" text-anchor="middle">${ready}</text>`;
  }
  return `<g data-act="openTarla"><g filter="url(#vdrop)">${s}</g>${svgLabel(cx, by + 23, "🌱 Tarla")}</g>`;
}

function svgWalls(y) {
  const defs = y.defenses || [];
  const n = defs.length;
  if (!n) return "";
  const solid = defs.filter((d) => !(d.maxDurability > 0 && d.durability <= 0));
  if (!solid.length) return "";
  const ids = solid.map((d) => d.itemId);
  const stone = ids.some((id) => ["tas_duvar", "demir_duvar", "beton_duvar", "guclendirilmis_duvar", "kule"].includes(id));
  const kind = stone ? "wall" : "fence";
  const w = stone ? 44 : 40;
  let s = "";
  for (let i = 0; i < solid.length; i++) {
    const side = i % 2 === 0 ? -1 : 1, row = Math.floor(i / 2);
    const x = 224 + side * (78 + row * w * 0.94);
    s += spr(kind, w, x, 664);
  }
  return `<g data-act="ypanel" data-panel="defense">${s}</g>`;
}

function svgTree(cx, cy, s, kind = "oak") {
  return `<g filter="url(#vdrop)">${spr(kind, 88 * s, cx, cy + 10 * s)}</g>`;
}

/* Harita uzerindeki yazi etiketi (isimler ve bina adlari) */
function svgLabel(cx, cy, text, bg = "rgba(24,18,34,.84)") {
  let tw = 0;
  for (const ch of text) tw += ch.codePointAt(0) > 0x2100 ? 14.5 : 7.6;
  const w = Math.max(44, tw + 18), h = 22;
  return `<rect x="${cx - w / 2}" y="${cy - h / 2 + 2}" width="${w}" height="${h}" rx="11" fill="rgba(0,0,0,.32)"/>
    <rect x="${cx - w / 2}" y="${cy - h / 2}" width="${w}" height="${h}" rx="11" fill="${bg}" stroke="rgba(255,255,255,.24)" stroke-width="1.2"/>
    <text x="${cx}" y="${cy + 4.5}" font-size="13" font-weight="700" fill="#fff" text-anchor="middle" font-family="system-ui, sans-serif">${esc(text)}</text>`;
}

/* Baska bir oyuncunun evi: sadece seviye disi gorunur (can, savunma, gelir gizli) */
function svgNeighbor(p, cx, by, above) {
  const tier = Math.min(6, Math.max(1, p.tier || 1));
  const w = 56 + tier * 3;
  const h = (w * SPR.house[1]) / SPR.house[0];
  let icon = "";
  if (!p.alive) icon = "💀 ";
  if (p.isHost) icon += "👑 ";
  else if (p.isBot) icon += "🤖 ";
  const label = (icon ? icon : "") + p.name;
  const ly = above ? by - h - 4 : by + 27;
  return `<g data-act="player" data-id="${p.id}">
    <g filter="url(#vdrop)"${p.alive ? "" : ` opacity=".5"`}>${spr("house", w, cx, by + 8)}</g>
    ${svgLabel(cx, ly, label, p.alive ? "rgba(24,18,34,.84)" : "rgba(70,60,80,.82)")}
  </g>`;
}

/* Köy sohbeti düğmesi: haritanın sağ alt köşesinde. */
function svgChat() {
  const cx = 405, cy = 652;
  return `<g data-act="chat-toggle" style="cursor:pointer">${svgLabel(cx, cy, "💬 Köy Sohbeti", "rgba(48,32,72,.94)")}</g>`;
}

/* Market, Canta ve Gunluk binalari */
function svgService(cx, by, kind) {
  if (kind === "market") return `<g filter="url(#vdrop)">${spr("market", 80, cx, by)}</g>${svgLabel(cx, by + 24, "🛒 Market")}`;
  if (kind === "bag") return `<g filter="url(#vdrop)">${spr("crate", 46, cx, by)}</g>${svgLabel(cx, by + 24, "🎒 Çanta")}`;
  return `<g filter="url(#vdrop)">${spr("board", 60, cx, by)}</g>${svgLabel(cx, by + 24, "📜 Günlük")}`;
}

function villageMapSvg(y) {
  const others = S.players.filter((p) => p.id !== y.id);
  // Saat kadrani: merkez (260,330), yaricap 190. 6 yonu (180 derece) kendi yuvamiz.
  const cx = 260, cy = 330, R = 190;
  const clock = [0, 45, 90, 135, 225, 270, 315];
  const slots = clock.map((deg) => {
    const a = (deg * Math.PI) / 180;
    return [Math.round(cx + R * Math.sin(a)), Math.round(cy - R * Math.cos(a))];
  });
  const bs = y.buildings.slice(0, 3);
  const bpos = [[372, 590], [425, 630], [372, 640]];
  const path = `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="#1f4d16" stroke-width="36" opacity=".24"/>
    <path d="M262,8 C240,60 272,100 260,140" stroke="#1f4d16" stroke-width="46" opacity=".24" fill="none" stroke-linecap="round"/>
    <path d="M262,8 C240,60 272,100 260,140" stroke="#8a6a42" stroke-width="38" fill="none" stroke-linecap="round"/>
    <path d="M262,8 C240,60 272,100 260,140" stroke="url(#vstone)" stroke-width="32" fill="none" stroke-linecap="round"/>
    <circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="#8a6a42" stroke-width="30"/>
    <circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="url(#vstone)" stroke-width="24"/>`;
  const trees = [[50, 112, 0.66, "pine"], [470, 112, 0.66, "oak"], [46, 566, 0.6, "oak"], [476, 452, 0.56, "pine"], [40, 674, 0.5, "pine"], [478, 232, 0.5, "oak"]];
  const decor = [[330, 84, 24, "flowers"], [462, 676, 34, "rocks"], [482, 558, 24, "lamp"]];
  return `<svg viewBox="0 0 520 700" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet">
    <defs>
      <pattern id="vgrassTile" width="280" height="240" patternUnits="userSpaceOnUse" patternTransform="scale(0.46)"><image href="${sprUrl("grass_tile")}" width="280" height="240"/></pattern>
      <pattern id="vstone" width="156" height="156" patternUnits="userSpaceOnUse" patternTransform="scale(0.26)"><image href="${sprUrl("stone_tile")}" width="156" height="156"/></pattern>
      <filter id="vdrop" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="3" stdDeviation="2.5" flood-color="#17330f" flood-opacity=".38"/></filter>
    </defs>
    <rect width="520" height="700" fill="url(#vgrassTile)"/>
    ${path}
    ${trees.map(([x, ty, s, k]) => svgTree(x, ty, s, k)).join("")}
    ${decor.map(([x, y2, w, k]) => `<g filter="url(#vdrop)">${spr(k, w, x, y2)}</g>`).join("")}
    ${others.slice(0, 7).map((p, i) => svgNeighbor(p, slots[i][0], slots[i][1], i === 0)).join("")}
    <g data-act="tab" data-tab="market">${svgService(260, 232, "market")}</g>
    <g data-act="tab" data-tab="gunluk">${svgService(260, 356, "log")}</g>
    <g data-act="tab" data-tab="envanter">${svgService(74, 632, "bag")}</g>
    ${svgWalls(y)}
    ${svgFields(y)}
    ${bs.map((b, i) => `<g data-act="ypanel" data-panel="building" filter="url(#vdrop)">${svgBuilding(bpos[i][0], bpos[i][1], b.id)}</g>`).join("")}
    ${svgChat()}
    <g data-act="ypanel" data-panel="house" filter="url(#vdrop)">${svgHouse(y.tier)}</g>
    <rect x="10" y="10" width="500" height="680" rx="30" fill="none" stroke="#8a5f34" stroke-width="16"/>
    <rect x="10" y="10" width="500" height="680" rx="30" fill="none" stroke="#c08a52" stroke-width="8" stroke-dasharray="10 8"/>
    <rect x="14" y="14" width="492" height="672" rx="27" fill="none" stroke="#000" stroke-width="5" opacity=".12"/>
  </svg>`;
}

function hpUpButton(y) {
  const u = y.hpUp;
  const wait = u.nextTurn !== null && S.turn < u.nextTurn;
  const can = S.phase === "resolve" && y.money >= u.cost && !wait;
  const note = wait ? `Sonraki: ${u.nextTurn}. tur` : S.phase !== "resolve" ? "Tur sonunda" : `Her ${u.every} turda 1 kez`;
  return `<div class="hpup">
      <button class="small primary" data-act="hpUpgrade" ${can ? "" : "disabled"}>❤️ +${u.amount} can (${money(u.cost)} 💰)</button>
      <span class="tiny">${note}</span>
    </div>`;
}

function houseIcon(tier) {
  return ["🏚️", "🏠", "🏡", "🏘️", "🏰", "🏯"][Math.min(5, Math.max(0, tier - 1))];
}

function plotCell(y, i) {
  const p = y.plots[i];
  const eco = S.phase === "resolve" && y.alive;
  if (!p) {
    return `<div class="plot" ${eco ? `data-act="plot" data-plot="${i}"` : `style="opacity:.5"`}>➕<small>ek</small></div>`;
  }
  const crop = y.cropList.find((c) => c.id === p.cropId);
  const ready = S.turn >= p.readyTurn;
  return `<div class="plot full ${ready ? "ready" : ""}" ${eco ? `data-act="harvest" data-plot="${i}"` : `style="opacity:.75"`}>
    <span>${crop ? crop.icon : "🌱"}</span>
    <small>${ready ? "HASAT" : `${p.readyTurn}. tur`}</small>
  </div>`;
}

/* Tarla sayfasi: Yuva sekmesindeki Tarla karti acar. Ekim ve hasat burada. */
function tabTarla() {
  const y = S.you;
  const eco = S.phase === "resolve" && y.alive;
  return `
    <div class="row between" style="margin:0 2px 6px">
      <button class="small ghost" data-act="back">‹ Köy</button>
      <span class="tiny">nakit ${money(y.money)}</span>
    </div>
    <div class="card">
      <div class="row between"><h3>Tarla</h3><span class="tiny">${y.plots.length}/${y.maxPlots} tarla</span></div>
      <p class="tiny">${eco ? "Bir tarlaya dokun: boşsa ekin seç, ekilmişse hasat et. Ya da tohumu tutup tarlaların üzerine sürükle; hazır ekinlerin üzerinden sürükleyerek de hasat et." : S.phase === "resolve" ? "Yuvan yıkıldı; tarla işlemi yapamazsın." : "Ekin ekme ve hasat tur sonu bekleme süresinde yapılır (Hazır'a basmadan önce)."}</p>
      <div class="plots" style="margin-top:6px">${y.plots.map((_, i) => plotCell(y, i)).join("")}</div>
      <div class="spacer"></div>
      ${plotMarketRow()}
      <div class="spacer"></div>
      <div class="row between"><b>🌱 Tohumlar</b><span class="tiny">sürükle veya tarlaya dokun</span></div>
      <div class="seeds">
        ${y.cropList.map((c) => `<div class="seed" data-seed="${c.id}">
          <span class="sicon">${c.icon}</span><b>${esc(c.name)}</b><span class="tiny">${money(c.cost)} 💰 → ${money(c.value)}</span>
        </div>`).join("")}
      </div>
      <p class="tiny">Tohumu tutup boş tarlaların üzerinde gezdir: geçtiğin her tarlaya ekilir (her tarla için tohum ücreti ödenir). Hasat için hazır (HASAT yazan) ekinlerin üzerinden parmağını sürükle. Tek tek işlem için tarlaya dokun.</p>
    </div>
    <p class="tiny center">Ekin ekildikten sonraki tur hasat edilebilir. Hasat edince ürünün satış değeri kadar altın kazanırsın.</p>`;
}

/* ---------------- OYUNCULAR ---------------- */
/* Sadece isim listesi; isme tiklayinca oyuncu sayfasi (islemler) acilir. */
function tabPlayers() {
  const others = S.players.filter((p) => p.id !== S.you.id);
  const y = S.you;
  return `
    <div class="card">
      <h3>Oyuncular</h3>
      ${others.map((p) => `<button class="plist ${p.alive ? "" : "dead"}" data-act="player" data-id="${p.id}">
        <span><span class="dot ${p.online ? "on" : ""}"></span> ${houseIcon(p.tier)} ${esc(p.name)}
          ${p.isBot ? '<span class="badge">bot</span>' : ""}${p.isHost ? '<span class="badge gold">sahip</span>' : ""}${p.alive ? "" : '<span class="badge">💀 oyun dışı</span>'}</span>
        <span class="tiny">›</span>
      </button>`).join("")}
    </div>
    ${(() => {
      const cur = y.orders[0];
      if (!cur) return "";
      const tn = S.players.find((p) => p.id === cur.targetId)?.name || "?";
      return `<p class="tiny center">Bu tur <b>${esc(tn)}</b> için bir emrin var. Yeni emir için önce üst çubuktan iptal et.</p>`;
    })()}
    <p class="tiny center">Bir oyuncuya dokun; saldırı, soygun veya yardım emrini oradan ver.</p>`;
}

/* ---------------- MARKET ---------------- */
let MARKET = null;
async function loadMarket() {
  if (MARKET) return MARKET;
  const res = await fetch("/api/market", { cache: "no-store" });
  MARKET = await res.json();
  return MARKET;
}

function tabMarket() {
  const cats = [["weapon", "⚔️ Saldırı"], ["defense", "🛡️ Savunma"], ["building", "🏭 Üretim"], ["tool", "🔧 Soygun"], ["help", "💚 Yardım"]];
  const items = (MARKET?.items || []).filter((i) => i.category === ui.marketCat);
  return `
    <div class="cats">
      ${cats.map(([k, n]) => `<button class="${ui.marketCat === k ? "on" : ""}" data-act="mcat" data-cat="${k}">${n}</button>`).join("")}
    </div>
    ${S.phase !== "resolve" ? `<p class="tiny center">Alışveriş tur sonu bekleme süresinde yapılır (Hazır'a basmadan önce).</p>` : ""}
    ${!MARKET ? `<p class="tiny center">Market yükleniyor…</p>` : `<div class="mgrid">${items.map((it) => marketRow(it)).join("")}</div>`}`;
}

function plotMarketRow() {
  const y = S.you;
  const count = y.plots.length;
  const max = y.maxPlots;
  const price = y.plotPrice;
  const full = count >= max;
  const can = S.phase === "resolve" && y.alive && !full && y.money >= price;
  return `<div class="item">
    <div class="icon">🌱</div>
    <div class="grow">
      <h4>Tarla al</h4>
      <div class="tiny">Tarlan: ${count}/${max}</div>
      <div class="tiny">Her tarla ${price} altın, en fazla ${max} tarla olur.</div>
    </div>
    <div class="col">
      <span class="price">${money(price)} 💰</span>
      <button class="small ${can ? "primary" : ""}" data-act="buyPlot" ${can ? "" : "disabled"}>${full ? "Dolu" : "Al"}</button>
    </div>
  </div>`;
}

function marketRow(it) {
  const y = S.you;
  const stats = [];
  if (it.power) stats.push(`güç ${it.power}`);
  if (it.pierce) stats.push(`aşma %${Math.round(it.pierce * 100)}`);
  if (it.defense) stats.push(`koruma ${it.defense}`);
  if (it.durability) stats.push(`dayanıklılık ${it.durability}`);
  if (it.income) stats.push(`+${it.income}/tur`);
  if (it.repairCost) stats.push(`tamir ${it.repairCost} altın`);
  if (it.stealPct) stats.push(`%${it.stealPct} çalar`);
  if (it.safe) stats.push(`${it.safe} altın korur`);
  if (it.hideRaid) stats.push(`soygunu gizler`);
  if (it.heal) stats.push(`+${it.heal} can`);
  if (it.repairPct) stats.push(`dayanıklılığın %${Math.round(it.repairPct * 100)}'ini doldurur`);
  if (it.give) stats.push(`${it.give} altın`);
  const full = (it.category === "defense" && it.defense
      ? y.defenses.some((d) => (d.maxDurability > 0 ? d.def?.defense ?? 0 : 0) >= it.defense)
      : it.category === "defense" && y.defenses.length >= S.limits.maxDefenses) ||
    (it.category === "building" && y.buildings.some((b) => b.income >= it.income)) ||
    (it.category === "weapon" && y.inventory.some((i) => usableWeapon(i) && (MARKET.items.find((d) => d.id === i.itemId)?.power ?? 0) >= it.power)) ||
    (it.category === "tool" && !!it.stealPct && y.inventory.some((i) => {
      const d = MARKET.items.find((x) => x.id === i.itemId);
      return d?.category === "tool" && (d.stealPct ?? 0) >= it.stealPct;
    })) ||
    (it.category === "defense" && !!it.safe && y.defenses.some((d) => d.maxDurability === 0 && (d.def?.safe ?? 0) >= it.safe));
  return `<div class="mitem">
    <div class="mhead"><span class="micon">${icon(it.id, it.category)}</span><b>${esc(it.name)}</b></div>
    <div class="mstats">${stats.join(" · ")}</div>
    <div class="mdesc" title="${esc(it.desc)}">${esc(it.desc)}</div>
    <div class="mfoot">
      <span class="price">${money(it.price)} 💰</span>
      <button class="small ${y.money >= it.price && !full && !ui.pendingBuy && S.phase === "resolve" ? "primary" : ""}" data-act="buy" data-item="${it.id}" ${S.phase !== "resolve" || y.money < it.price || full || ui.pendingBuy ? "disabled" : ""}>Al</button>
    </div>
  </div>`;
}

/* ---------------- ENVANTER ---------------- */
function tabInventory() {
  const y = S.you;
  if (!y.inventory.length) {
    return `<div class="card center"><h3>Çanta boş</h3><p class="tiny">Marketten silah, soygun veya yardım ekipmanı al.</p></div>`;
  }
  const groups = {};
  for (const it of y.inventory) {
    groups[it.itemId] = groups[it.itemId] || [];
    groups[it.itemId].push(it);
  }
  return Object.entries(groups).map(([id, list]) => {
    const def = MARKET?.items.find((i) => i.id === id);
    const total = list.reduce((s, i) => s + i.durability, 0);
    const unlimited = def && def.durability === 0;
    return `<div class="item">
      <div class="icon">${icon(id, def?.category)}</div>
      <div class="grow">
        <h4>${esc(def?.name || id)} <span class="tag">x${list.length}</span></h4>
        <div class="tiny">${unlimited ? "dayanıklılığı yok" : `kalan kullanım: ${total}`}</div>
      </div>
    </div>`;
  }).join("") + `<p class="tiny center">Ekipmanlar kullanıldıkça dayanıklılık kaybeder.</p>`;
}

/* ---------------- GUNLUK ---------------- */
function tabLog() {
  if (S.phase === "resolve") return tabTurnEnd();
  const log = [...(S.log || [])].reverse();
  return `<div class="card">
    <h3>Tur ${S.turn} günlüğü</h3>
    ${log.length === 0 ? `<p class="tiny">Henüz kayıt yok.</p>` : log.map((l) => `<div class="logline ${l.kind}"><span class="tiny">T${l.turn}</span><span>${esc(l.text)}</span></div>`).join("")}
  </div>
      ${S.scores ? `<div class="card"><h3>${S.winner ? `🏆 Kazanan: ${esc(S.winner)}` : "Skor tablosu"}</h3><ul class="scores">${S.scores.map((s) => `<li><span>${s.winner ? "🏆 " : s.alive ? "" : "💀 "}${esc(s.name)}</span><b>${money(s.score)}</b></li>`).join("")}</ul></div>` : ""}`;
}

/* Tur sonu: bu turun olaylari tek tek gorunur, sonra Hazir butonu gelir. */
function tabTurnEnd() {
  const lines = (S.log || []).filter((l) => l.turn === S.turn);
  const reveal = Math.min(lines.length, ui.reveal || 0);
  const shown = lines.slice(0, reveal);
  const done = reveal >= lines.length;
  return `<div class="card">
    <h3>🏁 ${S.turn}. tur bitti</h3>
    ${lines.length === 0 ? `<p class="tiny">Bu tur emir verilmedi.</p>` : shown.map((l) => `<div class="logline ${l.kind} appear">${esc(l.text)}</div>`).join("")}
    ${!done ? `<p class="tiny">Olaylar sırayla açılıyor…</p>` : ""}
  </div>`;
}

/* ---------------- modallar ---------------- */
function modalHtml() {
  if (S.phase === "ended" && S.scores) {
    return `<div class="backdrop"><div class="sheet">
      <h2 class="center">🏆 Oyun bitti</h2>
      ${S.winner ? `<p class="center"><b>Kazanan: ${esc(S.winner)}</b></p>` : ""}
      <ul class="scores">${S.scores.map((s) => `<li><span>${s.winner ? "🏆 " : s.alive ? "" : "💀 "}${esc(s.name)} <span class="tiny">${esc(s.house)}</span></span><b>${money(s.score)}</b></li>`).join("")}</ul>
      <div class="spacer"></div>
      <button class="primary full" data-act="leave">Lobiye / Yeni oda</button>
    </div></div>`;
  }
  if (ui.plantPlot !== null) {
    const y = S.you;
    return sheet(`Tarla ${ui.plantPlot + 1}: ekin seç`, y.cropList.map((c) => `
      <div class="pick" data-act="crop" data-crop="${c.id}">
        <span style="font-size:22px">${c.icon}</span>
        <div class="grow"><h4>${esc(c.name)}</h4><div class="tiny">maliyet ${money(c.cost)} · ${c.grow} tur sonra hasat · satış ${money(c.value)}</div></div>
        <span class="price">${money(c.cost)}</span>
      </div>`).join(""), "close-modal");
  }
  if (!ui.modal) return "";
  const target = S.players.find((p) => p.id === ui.modal.targetId);
  if (!target) return "";
  if (ui.modal.kind === "player") return modalPlayer(target);
  if (ui.modal.kind === "attack") return modalAttack(target);
  if (ui.modal.kind === "raid") return modalRaid(target);
  if (ui.modal.kind === "message") return modalMessage(target);
  return modalHelp(target);
}

/* Oyuncu sayfasi: bilgiler ve yapilacak islemler. */
function modalPlayer(t) {
  const y = S.you;
  const locked = S.phase !== "prep" || !y.alive || y.orders.length > 0;
  return sheet(`${t.name}`, `
    <div class="row between">
      <span>${t.isBot ? '<span class="badge">bot</span>' : ""}${t.isHost ? ' <span class="badge gold">sahip</span>' : ""}${t.alive ? "" : ' <span class="badge">💀 oyun dışı</span>'}</span>
      <span class="tiny">${t.online ? "çevrimiçi" : "bağlı değil"}</span>
    </div>
    <div class="spacer"></div>
    ${t.alive ? "" : `<p class="tiny">Bu oyuncunun yuvası yıkıldı; hedef alınamaz.</p>`}
    ${!t.alive ? "" : `<div class="col">
      <button class="red full" data-act="open" data-kind="attack" data-id="${t.id}" ${locked ? "disabled" : ""}>⚔️ Saldır</button>
      <button class="full" data-act="open" data-kind="raid" data-id="${t.id}" ${locked ? "disabled" : ""}>🕵️ Soygun</button>
      <button class="green full" data-act="open" data-kind="help" data-id="${t.id}" ${locked ? "disabled" : ""}>💚 Yardım</button>
    </div>`}
    <div class="spacer"></div>
    <button class="full" data-act="open" data-kind="message" data-id="${t.id}">💬 Mesaj</button>
    <p class="tiny">Mesaj her zaman açık: hem tur sırasında hem alışverişte yazabilirsin.</p>
    ${t.alive && S.phase !== "prep" ? `<p class="tiny" style="margin-top:6px">Saldırı, soygun ve yardım emirleri yeni tur başlayınca verilir.</p>` : ""}
    ${t.alive && S.phase === "prep" && y.orders.length > 0 ? `<p class="tiny" style="margin-top:6px">Bu tur zaten bir emrin var; yeni emir için önce onu iptal et.</p>` : ""}`);
}

/* Ozel mesaj sayfasi: her zaman acik, sadece iki oyuncu gorur. */
function modalMessage(t) {
  const y = S.you;
  const nameOf = (id) => S.players.find((p) => p.id === id)?.name || "?";
  const msgs = (S.messages || []).filter((m) => (m.fromId === y.id && m.toId === t.id) || (m.fromId === t.id && m.toId === y.id));
  return sheet(`💬 ${t.name} ile mesaj`, `
    <p class="tiny">Özel mesajı sadece sen ve ${esc(t.name)} görür.</p>
    <div class="spacer"></div>
    <div style="max-height:220px;overflow-y:auto">
      ${msgs.length === 0 ? `<p class="tiny">Henüz mesaj yok.</p>` : msgs.map((m) => `<div class="logline ${m.fromId === y.id ? "iyi" : "bilgi"}"><span class="tiny">T${m.turn}</span><span>${m.fromId === y.id ? "Sen" : esc(nameOf(m.fromId))}: ${esc(m.text)}</span></div>`).join("")}
    </div>
    <div class="spacer"></div>
    <div class="row" style="gap:4px">
      <input class="grow" maxlength="300" placeholder="Mesaj yaz..." value="${esc(ui.msgText)}" data-model="msgText" />
      <button class="small primary" data-act="sendmsg">Gönder</button>
    </div>`);
}

function sheet(title, body, closeAct) {
  return `<div class="backdrop" data-act="${closeAct || "close-modal"}"><div class="sheet" data-act="noop">
    <div class="row between"><h3>${esc(title)}</h3><button class="small ghost" data-act="close-modal">Kapat</button></div>
    ${body}
  </div></div>`;
}

function usableWeapon(i) {
  const d = MARKET?.items.find((x) => x.id === i.itemId);
  return d?.category === "weapon" && (d.durability === 0 || i.durability > 0);
}

function modalAttack(t) {
  const y = S.you;
  const weapons = y.inventory.filter((i) => usableWeapon(i));
  const already = y.orders.length > 0;
  const nextAttack = y.attack?.nextTurn;
  const cooldown = nextAttack && S.turn < nextAttack;
  const blocked = already || !!cooldown;
  return sheet(`${t.name} yuvasına saldırı`, `
    ${already ? `<p class="tiny" style="color:var(--red)">Bu tur zaten bir emrin var; yeni emir için önce onu iptal et.</p>` : ""}
    ${cooldown ? `<p class="tiny" style="color:var(--red)">Saldırı bekleme süresi dolmadı. Sonraki saldırı: ${nextAttack}. tur.</p>` : ""}
    ${weapons.length === 0 ? `<p class="tiny">Silahtan yok. Marketten silah al.</p>` : weapons.map((i) => {
      const def = MARKET.items.find((d) => d.id === i.itemId);
      return `<div class="pick" ${blocked ? "" : `data-act="pick-weapon" data-id="${i.itemId}"`} style="${blocked ? "opacity:.55" : ""}">
        <span style="font-size:20px">${icon(i.itemId, "weapon")}</span>
        <div class="grow"><h4>${esc(def.name)}</h4><div class="tiny">güç ${def.power}</div></div>
        <span class="badge">seç</span>
      </div>`;
    }).join("")}`);
}

function usableTool(i) {
  const d = MARKET?.items.find((x) => x.id === i.itemId);
  return d?.category === "tool" && (d.durability === 0 || i.durability > 0);
}

function defaultRaidPick() {
  const def = (id) => MARKET?.items.find((d) => d.id === id);
  const tools = S.you.inventory.filter((i) => usableTool(i));
  const best = tools.filter((i) => def(i.itemId).stealPct).sort((a, b) => def(b.itemId).stealPct - def(a.itemId).stealPct)[0];
  const pick = [];
  if (best) pick.push(best.itemId);
  for (const i of tools) if (def(i.itemId).hideRaid && !pick.includes(i.itemId)) pick.push(i.itemId);
  return pick.slice(0, 3);
}

function modalRaid(t) {
  const y = S.you;
  const tools = y.inventory.filter((i) => usableTool(i));
  const already = y.orders.length > 0;
  const nextRaid = y.raid?.nextTurn;
  const cooldown = nextRaid && S.turn < nextRaid;
  const blocked = already || !!cooldown;
  const chosen = ui.raidTools;
  return sheet(`${t.name} yuvasına soygun`, `
    ${already ? `<p class="tiny" style="color:var(--red)">Bu tur zaten bir emrin var; yeni emir için önce onu iptal et.</p>` : ""}
    ${cooldown ? `<p class="tiny" style="color:var(--red)">Soygun bekleme süresi dolmadı. Sonraki soygun: ${nextRaid}. tur.</p>` : ""}
    <p class="tiny">Soygun 3 turda bir yapılır. En fazla 3 ekipman seç; yalnızca en yüksek yüzdeli eşya çalar. Hedefin kasalarındaki altın korunur.</p>
    ${tools.length === 0 ? `<p class="tiny">Soygun ekipmanın yok. Market → Soygun.</p>` : tools.map((i) => {
      const def = MARKET.items.find((d) => d.id === i.itemId);
      const on = chosen.includes(i.itemId);
      const info = [def.stealPct ? `%${def.stealPct} çalar` : "", def.hideRaid ? "soygunu gizler" : ""].filter(Boolean).join(" · ");
      return `<div class="pick ${on ? "on" : ""}" ${blocked ? "" : `data-act="pick-tool" data-id="${i.itemId}"`} ${blocked ? 'style="opacity:.55"' : ""}>
        <span style="font-size:20px">${icon(i.itemId, "tool")}</span>
        <div class="grow"><h4>${esc(def.name)}</h4><div class="tiny">${info}${def.durability === 0 ? "" : ` · kalan ${i.durability}`}</div></div>
        <span class="badge ${on ? "gold" : ""}">${on ? "seçili" : "+"}</span>
      </div>`;
    }).join("")}
    <div class="spacer"></div>
    <button class="primary full" data-act="send-raid" ${chosen.length === 0 || blocked ? "disabled" : ""}>Soygun Emri Ver</button>`);
}

function modalHelp(t) {
  const y = S.you;
  const helps = y.inventory.filter((i) => i.durability > 0 && MARKET?.items.find((d) => d.id === i.itemId && d.category === "help"));
  const already = y.orders.length > 0;
  const nextHelp = y.help?.nextTurn;
  const cooldown = nextHelp && S.turn < nextHelp;
  const blocked = already || !!cooldown;
  return sheet(`${t.name} oyuncusuna yardım`, `
    ${already ? `<p class="tiny" style="color:var(--red)">Bu tur zaten bir emrin var; yeni emir için önce onu iptal et.</p>` : ""}
    ${cooldown ? `<p class="tiny" style="color:var(--red)">Yardım bekleme süresi dolmadı. Sonraki yardım: ${nextHelp}. tur.</p>` : ""}
    ${helps.length === 0 ? `<p class="tiny">Yardım ekipmanın yok. Market → Yardım.</p>` : helps.map((i) => {
      const def = MARKET.items.find((d) => d.id === i.itemId);
      return `<div class="pick" ${blocked ? "" : `data-act="send-help" data-item="${i.itemId}"`} style="${blocked ? "opacity:.55" : ""}">
        <span style="font-size:20px">${icon(i.itemId, "help")}</span>
        <div class="grow"><h4>${esc(def.name)}</h4><div class="tiny">${esc(def.desc)} · kalan ${i.durability}</div></div>
        <span class="badge green">gönder</span>
      </div>`;
    }).join("")}`);
}

/* ---------------- tohum surukle-birak ---------------- */
/* Tohumu basili tutup bos tarlalarin uzerinde gezdirince gectigi tarlalara eker. */
let seedDrag = null;
function endSeedDrag(e) {
  if (!seedDrag) return;
  if (e && e.pointerId !== undefined && e.pointerId !== seedDrag.pointerId) return;
  if (seedDrag.ghost) seedDrag.ghost.remove();
  try { document.documentElement.releasePointerCapture(seedDrag.pointerId); } catch {}
  seedDrag = null;
}

document.addEventListener("pointerdown", (e) => {
  const seed = e.target.closest && e.target.closest("[data-seed]");
  if (!seed) return;
  if (!S || S.phase !== "resolve" || !S.you.alive) return;
  const crop = S.you.cropList.find((c) => c.id === seed.dataset.seed);
  if (!crop) return;
  e.preventDefault();
  try { document.documentElement.setPointerCapture(e.pointerId); } catch {}
  seedDrag = { cropId: crop.id, crop, pointerId: e.pointerId, sx: e.clientX, sy: e.clientY, started: false, ghost: null, planted: new Set(), warned: false };
});

document.addEventListener("pointermove", (e) => {
  if (!seedDrag || e.pointerId !== seedDrag.pointerId) return;
  if (!seedDrag.started) {
    if (Math.hypot(e.clientX - seedDrag.sx, e.clientY - seedDrag.sy) < 8) return;
    seedDrag.started = true;
    const g = document.createElement("div");
    g.className = "dragghost";
    g.innerHTML = `<span>${seedDrag.crop.icon}</span><span>${esc(seedDrag.crop.name)}</span>`;
    document.body.appendChild(g);
    seedDrag.ghost = g;
  }
  seedDrag.ghost.style.left = e.clientX + "px";
  seedDrag.ghost.style.top = e.clientY + "px";
  const under = document.elementFromPoint(e.clientX, e.clientY);
  const cell = under && under.closest ? under.closest('.plot[data-act="plot"]') : null;
  if (!cell || !S || S.phase !== "resolve") return;
  const idx = Number(cell.dataset.plot);
  if (seedDrag.planted.has(idx)) return;
  const y = S.you;
  if (!y.alive || !Number.isInteger(idx) || y.plots[idx] !== null) return;
  if (y.money < seedDrag.crop.cost) {
    if (!seedDrag.warned) { seedDrag.warned = true; toast("Yeterli altın yok.", true); }
    return;
  }
  seedDrag.planted.add(idx);
  send({ type: "plant", plot: idx, cropId: seedDrag.cropId });
});

document.addEventListener("pointerup", endSeedDrag);
document.addEventListener("pointercancel", endSeedDrag);

/* ---------------- hasat surukle-birak ---------------- */
/* Hazir ekini basili tutup diger hazir ekinlerin uzerinde gezdirince hepsini hasat eder. */
let harvestDrag = null;
let suppressHarvestClick = false;
function endHarvestDrag(e) {
  if (!harvestDrag) return;
  if (e && e.pointerId !== undefined && e.pointerId !== harvestDrag.pointerId) return;
  if (harvestDrag.ghost) harvestDrag.ghost.remove();
  try { document.documentElement.releasePointerCapture(harvestDrag.pointerId); } catch {}
  if (harvestDrag.started) suppressHarvestClick = true;
  harvestDrag = null;
}

document.addEventListener("pointerdown", (e) => {
  const cell = e.target.closest && e.target.closest('.plot[data-act="harvest"]');
  if (!cell) return;
  if (!S || S.phase !== "resolve" || !S.you.alive) return;
  const idx = Number(cell.dataset.plot);
  const p = S.you.plots[idx];
  if (!p || S.turn < p.readyTurn) return;
  e.preventDefault();
  suppressHarvestClick = false;
  try { document.documentElement.setPointerCapture(e.pointerId); } catch {}
  harvestDrag = { pointerId: e.pointerId, sx: e.clientX, sy: e.clientY, started: false, ghost: null, done: new Set() };
});

document.addEventListener("pointermove", (e) => {
  if (!harvestDrag || e.pointerId !== harvestDrag.pointerId) return;
  if (!harvestDrag.started) {
    if (Math.hypot(e.clientX - harvestDrag.sx, e.clientY - harvestDrag.sy) < 8) return;
    harvestDrag.started = true;
    const g = document.createElement("div");
    g.className = "dragghost";
    g.innerHTML = `<span>🧺</span><span>Hasat</span>`;
    document.body.appendChild(g);
    harvestDrag.ghost = g;
  }
  harvestDrag.ghost.style.left = e.clientX + "px";
  harvestDrag.ghost.style.top = e.clientY + "px";
  const under = document.elementFromPoint(e.clientX, e.clientY);
  const cell = under && under.closest ? under.closest('.plot[data-act="harvest"]') : null;
  if (!cell || !S || S.phase !== "resolve" || !S.you.alive) return;
  const idx = Number(cell.dataset.plot);
  if (harvestDrag.done.has(idx)) return;
  const p = S.you.plots[idx];
  if (!p || S.turn < p.readyTurn) return;
  harvestDrag.done.add(idx);
  send({ type: "harvest", plot: idx });
});

document.addEventListener("pointerup", endHarvestDrag);
document.addEventListener("pointercancel", endHarvestDrag);

/* ---------------- tiklama ---------------- */
document.addEventListener("input", (e) => {
  const t = e.target;
  if (t.dataset && t.dataset.model) ui[t.dataset.model] = t.value;
});

document.addEventListener("keydown", (e) => {
  const t = e.target;
  if (e.key === "Enter" && t && t.dataset && t.dataset.model === "chatText") {
    e.preventDefault();
    const btn = document.querySelector('[data-act="chat-send"]');
    if (btn) btn.click();
  }
});

document.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-act]");
  if (!btn) return;
  const act = btn.dataset.act;
  if (act === "noop") return;
  const y = S?.you;

  switch (act) {
    case "create": {
      const name = (ui.name || "").trim();
      if (name.length < 2) return toast("En az 2 harfli bir ad yaz.", true);
      localStorage.setItem("ys_name", name);
      send({ type: "create", name });
      break;
    }
    case "join": {
      const name = (ui.name || "").trim();
      if (name.length < 2) return toast("En az 2 harfli bir ad yaz.", true);
      const code = (ui.code || "").trim();
      if (!/^\d{4}$/.test(code)) return toast("4 haneli oda kodunu yaz.", true);
      localStorage.setItem("ys_name", name);
      send({ type: "join", name, code });
      break;
    }
    case "copy":
      navigator.clipboard?.writeText(S.code).then(() => toast("Kod kopyalandı: " + S.code)).catch(() => toast("Kod: " + S.code));
      break;
    case "leave":
      send({ type: "leave" });
      break;
    case "start":
      send({ type: "start" });
      break;
    case "add-bot":
      send({ type: "addBot" });
      break;
    case "remove-bot":
      send({ type: "removeBot" });
      break;
    case "duration":
      send({ type: "settings", duration: Number(btn.dataset.v) });
      break;
    case "tab":
      ui.tab = btn.dataset.tab;
      ui.sub = null;
      ui.modal = null;
      ui.yuvaPanel = null;
      ui.plantPlot = null;
      if (ui.tab === "market" || ui.tab === "envanter" || ui.tab === "oyuncular") ensureMarket();
      render();
      break;
    case "openTarla":
      ui.tab = "yuva";
      ui.sub = "tarla";
      ui.modal = null;
      ui.yuvaPanel = null;
      render();
      break;
    case "ypanel":
      ui.sub = null;
      ui.yuvaPanel = ui.yuvaPanel === btn.dataset.panel ? null : btn.dataset.panel;
      render();
      break;
    case "yclose":
      ui.yuvaPanel = null;
      render();
      break;
    case "goMarket":
      ui.yuvaPanel = null;
      ui.sub = null;
      ui.tab = "market";
      ui.marketCat = btn.dataset.cat;
      ensureMarket();
      render();
      break;
    case "back":
      ui.sub = null;
      ui.tab = "yuva";
      ui.yuvaPanel = null;
      render();
      break;
    case "goMarketPlot":
      ui.sub = null;
      ui.tab = "market";
      ui.marketCat = "weapon";
      ensureMarket();
      render();
      break;
    case "mcat":
      ui.marketCat = btn.dataset.cat;
      render();
      break;
    case "player":
      ui.modal = { kind: "player", targetId: btn.dataset.id };
      ensureMarket();
      render();
      break;
    case "buy": {
      if (ui.pendingBuy) return;
      ui.pendingBuy = btn.dataset.item;
      send({ type: "buy", itemId: btn.dataset.item });
      render();
      break;
    }
    case "repair":
      send({ type: "repair" });
      break;
    case "buyPlot":
      send({ type: "buyPlot" });
      break;
    case "upgrade":
      ui.yuvaPanel = null;
      send({ type: "upgrade" });
      break;
    case "hpUpgrade":
      send({ type: "hpUpgrade" });
      break;
    case "plot":
      ui.plantPlot = Number(btn.dataset.plot);
      render();
      break;
    case "crop":
      send({ type: "plant", plot: ui.plantPlot, cropId: btn.dataset.crop });
      ui.plantPlot = null;
      render();
      break;
    case "harvest":
      if (suppressHarvestClick) { suppressHarvestClick = false; break; }
      send({ type: "harvest", plot: Number(btn.dataset.plot) });
      break;
    case "open": {
      if (btn.dataset.kind === "message") {
        ui.modal = { kind: "message", targetId: btn.dataset.id };
        ui.msgText = "";
        render();
        break;
      }
      if (S.phase !== "prep") return;
      if (S.you.orders.length > 0) {
        return toast("Bu tur zaten bir emrin var. Yeni emir için önce onu iptal et.", true);
      }
      ui.modal = { kind: btn.dataset.kind, targetId: btn.dataset.id };
      ui.raidTools = btn.dataset.kind === "raid" ? defaultRaidPick() : [];
      ensureMarket();
      render();
      break;
    }
    case "chat-toggle":
      ui.chatOpen = !ui.chatOpen;
      render();
      break;
    case "chat-send": {
      const text = (ui.chatText || "").trim();
      if (!text) return toast("Bir mesaj yaz.", true);
      send({ type: "chat", text });
      ui.chatText = "";
      render();
      break;
    }
    case "sendmsg": {
      const text = (ui.msgText || "").trim();
      const toId = ui.modal?.kind === "message" ? ui.modal.targetId : null;
      if (!toId) return toast("Mesaj için bir oyuncu seç.", true);
      if (!text) return toast("Bir mesaj yaz.", true);
      send({ type: "message", toId, text });
      ui.msgText = "";
      render();
      break;
    }
    case "close-modal":
      ui.modal = null;
      ui.plantPlot = null;
      render();
      break;
    case "pick-weapon":
      send({ type: "order", order: { kind: "attack", targetId: ui.modal.targetId, weaponId: btn.dataset.id } });
      ui.modal = null;
      render();
      break;
    case "pick-tool": {
      const id = btn.dataset.id;
      const i = ui.raidTools.indexOf(id);
      if (i >= 0) ui.raidTools.splice(i, 1);
      else if (ui.raidTools.length < 3) ui.raidTools.push(id);
      else toast("En fazla 3 ekipman seçebilirsin.", true);
      render();
      break;
    }
    case "send-raid":
      send({ type: "order", order: { kind: "raid", targetId: ui.modal.targetId, toolIds: ui.raidTools } });
      ui.modal = null;
      ui.raidTools = [];
      render();
      break;
    case "send-help":
      send({ type: "order", order: { kind: "help", targetId: ui.modal.targetId, itemId: btn.dataset.item } });
      ui.modal = null;
      render();
      break;
    case "cancel":
      send({ type: "cancelOrder", kind: btn.dataset.kind });
      break;
    case "ready":
      send({ type: "ready" });
      break;
  }
});

async function ensureMarket() {
  if (MARKET) return;
  await loadMarket();
  render();
}

/* ---------------- sayac ---------------- */
function tick() {
  if (!S || S.phase === "lobby" || S.phase === "ended") return;
  const elT = el("timer");
  const elP = el("tprog");
  if (S.phase === "resolve") {
    if (ui.turnScene) {
      const lines = (S.log || []).filter((l) => l.turn === S.turn).length;
      const want = Math.min(lines, 1 + Math.floor((Date.now() - ui.revealStart) / 900));
      if (want !== ui.reveal) {
        ui.reveal = want;
        render();
      }
      // Olaylar bittikten sonra 1. turda 5 saniye, diger turlarda 2 saniye beklenir; sonra kaldigi sayfaya doner.
      if (ui.reveal >= lines) {
        const wait = S.turn === 1 ? 5000 : 2000;
        if (!ui.sceneDoneAt) ui.sceneDoneAt = Date.now();
        else if (Date.now() - ui.sceneDoneAt >= wait) {
          ui.turnScene = false;
          render();
        }
      }
      return;
    }
    if (!elT) return;
    elT.textContent = "✓";
    elT.className = "timer";
    if (elP) elP.style.width = "0%";
    const lines = (S.log || []).filter((l) => l.turn === S.turn).length;
    const want = Math.min(lines, 1 + Math.floor((Date.now() - ui.revealStart) / 900));
    if (want !== ui.reveal) {
      ui.reveal = want;
      render();
    }
    return;
  }
  if (!elT) return;
  if (!S.endsAt) return;
  const offset = S.serverNow - (S._recv || Date.now());
  const remain = Math.max(0, S.endsAt - (Date.now() + offset));
  if (remain <= 0) {
    // Sunucudan tur sonu gelmediyse baglanti sessizce kopmus olabilir: durumu yeniden iste.
    if (!ui.reconnect) ui.reconnect = Date.now();
    if (Date.now() - ui.reconnect > 2500) {
      ui.reconnect = Date.now();
      if (ws && ws.readyState === 1) {
        const token = localStorage.getItem("ys_token"), code = localStorage.getItem("ys_code");
        if (token && code) send({ type: "rejoin", code, token });
      } else if (!ws || ws.readyState > 1) connect();
    }
  } else ui.reconnect = 0;
  const secs = Math.ceil(remain / 1000);
  elT.textContent = secs + " sn";
  elT.className = "timer" + (secs <= 10 ? " low" : "");
  if (elP) {
    const total = S.duration * 1000;
    elP.style.width = Math.max(0, Math.min(100, (remain / total) * 100)) + "%";
  }
}
setInterval(tick, 300);

/* baslat */
preloadSprites();
connect();
