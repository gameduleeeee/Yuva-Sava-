// Oda, oyuncu ve tur cozumleme mantigi. Butun kritik hesaplar burada, sunucuda.

import {
  ATTACK_COOLDOWN_TURNS,
  BASE_INCOME,
  CROP_MAP,
  DEFENSE_REPAIR_TURNS,
  HP_UPGRADE_AMOUNT,
  HP_UPGRADE_COST,
  HP_UPGRADE_EVERY,
  HELP_COOLDOWN_TURNS,
  RAID_COOLDOWN_TURNS,
  CROPS,
  HouseDef,
  ITEM_MAP,
  ITEMS,
  MAX_BUILDINGS,
  MAX_DEFENSES,
  MAX_PLOTS,
  MAX_RAID_TOOLS,
  MIN_HP,
  PLOT_PRICE,
  PROTECTED_TURNS,
  REGEN_RATE,
  START_MONEY,
  house,
} from "./config";

export interface Plot {
  cropId: string;
  readyTurn: number;
}

export interface OwnedItem {
  itemId: string;
  durability: number;
}

/** Eldeki esya kullanilabilir mi? Dayanikliligi 0 olan soygun ekipmani eskimez. */
function toolUsable(i: OwnedItem) {
  const d = ITEM_MAP[i.itemId];
  if (!d || d.category !== "tool") return false;
  return d.durability === 0 || i.durability > 0;
}

/** Eldeki silah kullanilabilir mi? Dayanikliligi 0 olan silah eskimez. */
function weaponUsable(i: OwnedItem) {
  const d = ITEM_MAP[i.itemId];
  if (!d || d.category !== "weapon") return false;
  return d.durability === 0 || i.durability > 0;
}

export interface Defense {
  itemId: string;
  durability: number;
  maxDurability: number;
  brokenTurn?: number; // savunma hangi turda yikildi (tamir bekleme suresi icin)
}

export type AttackOrder = { kind: "attack"; targetId: string; weaponId: string };
export type RaidOrder = { kind: "raid"; targetId: string; toolIds: string[] };
export type HelpOrder = { kind: "help"; targetId: string; itemId: string };
export type Order = AttackOrder | RaidOrder | HelpOrder;

export interface Player {
  id: string;
  token: string;
  name: string;
  isBot: boolean;
  socketId: string | null;
  money: number;
  hp: number;
  hpBonus: number; // altinla yukseltmeyle eklenen kalici can
  lastHpUpTurn: number; // en son hangi turda can yukseltildi (0 = hic)
  lastHelpTurn: number; // en son hangi turda yardim edildi (0 = hic)
  lastRaidTurn: number; // en son hangi turda soygun yapildi (0 = hic)
  lastAttackTurn: number; // en son hangi turda saldiri yapildi (0 = hic)
  tier: number;
  plots: (Plot | null)[];
  inventory: OwnedItem[];
  defenses: Defense[];
  buildings: string[];
  joinTurn: number;
  orders: Order[];
  alive: boolean; // yuvasi yikildiysa false (oyun disi)
  ready: boolean; // tur sonu "Hazır" butonuna bastı mı
  stats: { attacks: number; raids: number; stolen: number; lost: number; helped: number; blocked: number };
}

export interface LogEntry {
  turn: number;
  text: string;
  kind: "iyi" | "kotu" | "bilgi";
  to?: string; // sadece bu oyuncuya gorunur
}

export interface PrivateMessage {
  turn: number;
  fromId: string;
  toId: string;
  text: string;
}

export interface ChatMessage {
  turn: number;
  fromId: string;
  name: string;
  text: string;
}

export type Phase = "lobby" | "prep" | "resolve" | "ended";

export class Room {
  code: string;
  hostId: string;
  players: Player[] = [];
  phase: Phase = "lobby";
  turn = 1;
  duration = 30;
  endsAt = 0;
  log: LogEntry[] = [];
  messages: PrivateMessage[] = [];
  chat: ChatMessage[] = [];
  scores: { name: string; score: number; house: string; alive: boolean; winner: boolean }[] | null = null;
  winner: string | null = null;
  private turnOrders: { playerId: string; order: Order }[] = [];

  constructor(code: string) {
    this.code = code;
  }

  find(id: string) {
    return this.players.find((p) => p.id === id);
  }

  findByToken(token: string) {
    return this.players.find((p) => p.token === token);
  }

  addPlayer(name: string, isBot = false): Player {
    const p: Player = {
      id: crypto.randomUUID(),
      token: crypto.randomUUID(),
      name,
      isBot,
      socketId: null,
      money: START_MONEY,
      hp: house(1).maxHp,
      hpBonus: 0,
      lastHpUpTurn: 0,
      lastHelpTurn: 0,
      lastRaidTurn: 0,
      lastAttackTurn: 0,
      tier: 1,
      plots: [], // tarlalar marketten alinir (en fazla MAX_PLOTS)
      inventory: [],
      defenses: [],
      buildings: [],
      joinTurn: this.phase === "lobby" ? 1 : this.turn,
      orders: [],
      alive: true,
      ready: false,
      stats: { attacks: 0, raids: 0, stolen: 0, lost: 0, helped: 0, blocked: 0 },
    };
    this.players.push(p);
    return p;
  }

  /** Lobiye bot ekler. Sadece oda sahibi cagirir. */
  addBot(): string | null {
    if (this.phase !== "lobby") return "Bot sadece lobide eklenebilir.";
    if (this.players.length >= 8) return "Oda dolu (en fazla 8 oyuncu).";
    const used = new Set(this.players.map((p) => p.name));
    const name = BOT_NAMES.find((n) => !used.has(n)) ?? `Bot ${this.players.length + 1}`;
    this.addPlayer(name, true);
    return null;
  }

  /** Lobideki son botu cikarir. */
  removeBot(): string | null {
    if (this.phase !== "lobby") return "Bot sadece lobide cikarilabilir.";
    const bot = [...this.players].reverse().find((p) => p.isBot);
    if (!bot) return "Odada bot yok.";
    this.players = this.players.filter((p) => p.id !== bot.id);
    return null;
  }

  house(p: Player): HouseDef {
    return house(p.tier);
  }

  maxHp(p: Player) {
    return this.house(p).maxHp + p.hpBonus;
  }

  /** Can yukseltmesinin yapilabilecegi tur. Hic yapilmadiysa null. */
  nextHpUpTurn(p: Player): number | null {
    if (p.lastHpUpTurn <= 0) return null;
    return p.lastHpUpTurn + HP_UPGRADE_EVERY;
  }

  /** Yardim bekleme suresi. Hic yardim edilmediyse null. */
  nextHelpTurn(p: Player): number | null {
    if (p.lastHelpTurn <= 0) return null;
    return p.lastHelpTurn + HELP_COOLDOWN_TURNS + 1;
  }

  /** Soygunun yapilabilecegi tur. Hic soygun yapilmadiysa null. */
  nextRaidTurn(p: Player): number | null {
    if (p.lastRaidTurn <= 0) return null;
    return p.lastRaidTurn + RAID_COOLDOWN_TURNS;
  }

  /** Saldirinin yapilabilecegi tur. Hic saldiri yapilmadiysa null. */
  nextAttackTurn(p: Player): number | null {
    if (p.lastAttackTurn <= 0) return null;
    return p.lastAttackTurn + ATTACK_COOLDOWN_TURNS;
  }

  /** Savunma yapilari: kirik olmayan (dayanikliligi > 0) yapilarin en yuksek savunmasi gecerli. */
  defensePower(p: Player) {
    const walls = p.defenses.filter((d) => d.maxDurability > 0 && d.durability > 0);
    const structures = Math.max(0, ...walls.map((d) => ITEM_MAP[d.itemId]?.defense ?? 0));
    return Math.round(structures + this.house(p).defenseBonus);
  }

  /** Yukilan (dayanikliligi 0) savunma yapisinin tamir edilebilecegi tur. */
  nextRepairTurn(d: Defense): number | null {
    if (!d.brokenTurn) return null;
    return d.brokenTurn + DEFENSE_REPAIR_TURNS;
  }

  economy(p: Player) {
    // Uretim binalari birikmez: en fazla altin veren bina gecerli.
    const b = Math.max(0, ...p.buildings.map((id) => ITEM_MAP[id]?.income ?? 0));
    return b + this.house(p).income + BASE_INCOME;
  }

  score(p: Player) {
    const defValue = p.defenses.reduce((s, d) => s + (ITEM_MAP[d.itemId]?.price ?? 0) * 0.5, 0);
    return Math.round(p.money + p.hp + defValue + p.tier * 120 + p.buildings.length * 60);
  }

  isProtected(p: Player) {
    if (!p.alive) return false;
    return this.turn <= Math.max(PROTECTED_TURNS, p.joinTurn + PROTECTED_TURNS - 1);
  }

  alivePlayers() {
    return this.players.filter((p) => p.alive);
  }

  // ---------- OYUNCU ISLEMLERI (aninda, sunucu dogrulamali) ----------

  buy(p: Player, itemId: string): string | null {
    if (!p.alive) return "Yuvan yıkıldı, oyun dışısın.";
    const item = ITEM_MAP[itemId];
    if (!item) return "Bilinmeyen ürün.";
    if (this.phase !== "resolve") return "Alışveriş tur sonu bekleme süresinde yapılır (Hazır'a basmadan önce).";
    if (p.money < item.price) return "Yeterli altın yok.";
    // Savunma yapisi tek olur: en yuksek savunma gecerli. Yeni savunma eski savunmayi degistirir;
    // mevcut savunmadan dusuk veya esit savunma alinamaz. Kasalar bu kuralin disinda.
    if (item.category === "defense" && item.defense) {
      const wallDefs = p.defenses.filter((d) => d.maxDurability > 0);
      const bestOwned = Math.max(0, ...wallDefs.map((d) => ITEM_MAP[d.itemId]?.defense ?? 0));
      if (item.defense <= bestOwned) return "Daha güçlü bir savunma yapın var.";
      p.defenses = p.defenses.filter((d) => d.maxDurability === 0);
    }
    // Altin koruyan urunlerden sadece 1 tane olur: en yuksek koruyan gecerli.
    // Dusuk veya esit korumali urun alinamaz; daha yuksegi alininca eskisi kalkar.
    if (item.category === "defense" && item.safe) {
      const bestSafe = Math.max(0, ...p.defenses.filter((d) => d.maxDurability === 0).map((d) => ITEM_MAP[d.itemId]?.safe ?? 0));
      if (item.safe <= bestSafe) return "Daha yüksek altın koruyan ürünün var.";
      p.defenses = p.defenses.filter((d) => d.maxDurability > 0);
    }
    if (item.category === "defense" && !item.defense && p.defenses.length >= MAX_DEFENSES) return `En fazla ${MAX_DEFENSES} savunma yapısı kurabilirsin.`;
    // Sadece tek uretim binasi olur. Yuksek gelirli bina alinca eski bina cantadan cikar;
    // mevcut binadan dusuk veya esit gelirli bina alinamaz.
    if (item.category === "building" && item.income) {
      const bestOwned = Math.max(0, ...p.buildings.map((id) => ITEM_MAP[id]?.income ?? 0));
      if (item.income <= bestOwned) return "Daha yüksek gelirli üretim binan var.";
      p.buildings = [];
    }
    // En guclu silah gecerli: dusuk/esit guclu silah alinamaz, daha guclu silah alinca eskisi cantadan cikar.
    if (item.category === "weapon" && item.power) {
      const bestOwned = Math.max(0, ...p.inventory.map((i) => (ITEM_MAP[i.itemId]?.category === "weapon" ? ITEM_MAP[i.itemId]?.power ?? 0 : 0)));
      if (item.power <= bestOwned) return "Daha güçlü bir silahın var.";
      p.inventory = p.inventory.filter((i) => ITEM_MAP[i.itemId]?.category !== "weapon");
    }
    // Soygunda en yuksek yuzde gecerli: dusuk veya esit yuzdeli esya alinamaz,
    // daha yuksek yuzdeli esya alinca eski soygun esyalari cantadan cikar.
    if (item.category === "tool" && item.stealPct) {
      const bestOwned = Math.max(
        0,
        ...p.inventory.map((i) => (ITEM_MAP[i.itemId]?.category === "tool" ? ITEM_MAP[i.itemId]?.stealPct ?? 0 : 0)),
      );
      if (item.stealPct <= bestOwned) return "Daha yüksek yüzdeli soygun ekipmanın var.";
      p.inventory = p.inventory.filter((i) => {
        const d = ITEM_MAP[i.itemId];
        return !(d?.category === "tool" && d.stealPct);
      });
    }
    p.money -= item.price;
    if (item.category === "defense") {
      p.defenses.push({ itemId, durability: item.durability, maxDurability: item.durability });
    } else if (item.category === "building") {
      p.buildings.push(itemId);
    } else {
      p.inventory.push({ itemId, durability: item.durability });
    }
    return null;
  }

  /** Yikilan savunmayi tamir eder: yikildigi turdan 2 tur sonra (3. turda) yapilir. */
  repairDefense(p: Player): string | null {
    if (!p.alive) return "Yuvan yıkıldı, oyun dışısın.";
    if (this.phase !== "resolve") return "Tamir tur sonu bekleme süresinde yapılır (Hazır'a basmadan önce).";
    const broken = p.defenses.find((d) => d.maxDurability > 0 && d.durability <= 0);
    if (!broken) return "Tamir edilecek yıkılmış savunma yok.";
    const def = ITEM_MAP[broken.itemId];
    const when = this.nextRepairTurn(broken);
    if (when !== null && this.turn < when) return `Savunma ${when}. turda tamir edilebilir.`;
    const cost = def.repairCost ?? 0;
    if (p.money < cost) return "Yeterli altın yok.";
    p.money -= cost;
    broken.durability = broken.maxDurability;
    delete broken.brokenTurn;
    return null;
  }

  /** Marketten tarla acar (en fazla MAX_PLOTS tarla). */
  buyPlot(p: Player): string | null {
    if (!p.alive) return "Yuvan yıkıldı, oyun dışısın.";
    if (this.phase !== "resolve") return "Tarla alımı tur sonu bekleme süresinde yapılır (Hazır'a basmadan önce).";
    if (p.plots.length >= MAX_PLOTS) return `En fazla ${MAX_PLOTS} tarlan olabilir.`;
    if (p.money < PLOT_PRICE) return "Yeterli altın yok.";
    p.money -= PLOT_PRICE;
    p.plots.push(null);
    return null;
  }

  plant(p: Player, plotIndex: number, cropId: string): string | null {
    const crop = CROP_MAP[cropId];
    if (!crop) return "Bilinmeyen ekin.";
    if (!p.alive) return "Yuvan yıkıldı, oyun dışısın.";
    if (this.phase !== "resolve") return "Ekim tur sonu bekleme süresinde yapılır (Hazır'a basmadan önce).";
    const plot = p.plots[plotIndex];
    if (plot === undefined) return "Geçersiz tarla.";
    if (plot !== null) return "Bu tarla dolu.";
    if (p.money < crop.cost) return "Yeterli altın yok.";
    p.money -= crop.cost;
    p.plots[plotIndex] = { cropId, readyTurn: this.turn + crop.grow };
    return null;
  }

  harvest(p: Player, plotIndex: number): string | null {
    if (!p.alive) return "Yuvan yıkıldı, oyun dışısın.";
    if (this.phase !== "resolve") return "Hasat tur sonu bekleme süresinde yapılır (Hazır'a basmadan önce).";
    const plot = p.plots[plotIndex];
    if (!plot) return "Bu tarlada ekin yok.";
    const crop = CROP_MAP[plot.cropId];
    if (!crop) return "Bilinmeyen ekin.";
    if (this.turn < plot.readyTurn) return `${crop.name} henüz hazır değil (${plot.readyTurn}. tur).`;
    p.money += crop.value;
    p.plots[plotIndex] = null;
    return null;
  }

  upgrade(p: Player): string | null {
    if (!p.alive) return "Yuvan yıkıldı, oyun dışısın.";
    if (this.phase !== "resolve") return "Yuva yükseltme tur sonu bekleme süresinde yapılır (Hazır'a basmadan önce).";
    const h = this.house(p);
    if (p.tier >= 6) return "Yuva en üst seviyede.";
    if (p.money < h.upCost) return `Yükseltme için ${h.upCost} altın gerekli.`;
    p.money -= h.upCost;
    p.tier += 1;
    p.hp = this.maxHp(p);
    return null;
  }

  /** Altinla yuva canini yukseltir (her 2 turda 1 kez). */
  hpUpgrade(p: Player): string | null {
    if (!p.alive) return "Yuvan yıkıldı, oyun dışısın.";
    if (this.phase !== "resolve") return "Can yükseltme tur sonu bekleme süresinde yapılır (Hazır'a basmadan önce).";
    const next = this.nextHpUpTurn(p);
    if (next !== null && this.turn < next) return `Can yükseltmesi her ${HP_UPGRADE_EVERY} turda bir yapılır. Sonraki: ${next}. tur.`;
    if (p.money < HP_UPGRADE_COST) return `Can yükseltme için ${HP_UPGRADE_COST} altın gerekli.`;
    p.money -= HP_UPGRADE_COST;
    p.hpBonus += HP_UPGRADE_AMOUNT;
    p.hp += HP_UPGRADE_AMOUNT;
    p.lastHpUpTurn = this.turn;
    return null;
  }

  setOrder(p: Player, order: Order): string | null {
    if (!p.alive) return "Yuvan yıkıldı, oyun dışısın.";
    if (this.phase !== "prep") return "Emirler sadece hazırlık turunda verilir.";
    if (p.orders.length > 0) return "Bu tur zaten bir emrin var. Yeni emir için önce onu iptal et.";
    if (order.kind === "attack") return this.setAttack(p, order);
    if (order.kind === "raid") return this.setRaid(p, order);
    return this.setHelp(p, order);
  }

  private targetOk(p: Player, targetId: string): string | null {
    const t = this.find(targetId);
    if (!t) return "Oyuncu bulunamadı.";
    if (t.id === p.id) return "Kendini hedef seçemezsin.";
    if (!t.alive) return `${t.name} zaten oyun dışı.`;
    if (this.isProtected(t)) return `${t.name} koruma altında (ilk ${PROTECTED_TURNS} tur).`;
    return null;
  }

  private setAttack(p: Player, o: AttackOrder): string | null {
    const err = this.targetOk(p, o.targetId);
    if (err) return err;
    const weapon = p.inventory.find((i) => i.itemId === o.weaponId && weaponUsable(i));
    if (!weapon) return "Bu silaha sahip değilsin.";
    const nextAttack = this.nextAttackTurn(p);
    if (nextAttack !== null && this.turn < nextAttack) return `Saldırı bekleme süresi dolmadı. Sonraki saldırı: ${nextAttack}. tur.`;
    p.orders.push(o);
    return null;
  }

  private setRaid(p: Player, o: RaidOrder): string | null {
    const err = this.targetOk(p, o.targetId);
    if (err) return err;
    const nextRaid = this.nextRaidTurn(p);
    if (nextRaid !== null && this.turn < nextRaid) return `Soygun bekleme süresi dolmadı. Sonraki soygun: ${nextRaid}. tur.`;
    const ids = [...new Set(o.toolIds)].slice(0, MAX_RAID_TOOLS);
    if (ids.length === 0) return "En az bir soygun ekipmanı seç.";
    for (const id of ids) {
      const owned = p.inventory.find((i) => i.itemId === id && toolUsable(i));
      if (!owned || ITEM_MAP[id].category !== "tool") return "Seçtiğin ekipmana sahip değilsin.";
    }
    const pct = Math.max(...ids.map((id) => ITEM_MAP[id].stealPct ?? 0));
    if (pct <= 0) return "Soygun için çalma yüzdesi olan bir eşya seç.";
    p.orders.push({ kind: "raid", targetId: o.targetId, toolIds: ids });
    return null;
  }

  private setHelp(p: Player, o: HelpOrder): string | null {
    const t = this.find(o.targetId);
    if (!t) return "Oyuncu bulunamadı.";
    if (t.id === p.id) return "Kendine yardım gönderemezsin.";
    if (!p.alive) return "Yuvan yıkıldı, oyun dışısın.";
    if (!t.alive) return `${t.name} oyun dışı; yardım gönderilemez.`;
    const nextHelp = this.nextHelpTurn(p);
    if (nextHelp !== null && this.turn < nextHelp) return `Yardım bekleme süresi dolmadı. Sonraki yardım: ${nextHelp}. tur.`;
    const item = p.inventory.find((i) => i.itemId === o.itemId && i.durability > 0);
    if (!item || ITEM_MAP[item.itemId].category !== "help") return "Bu yardım ekipmanına sahip değilsin.";
    p.orders.push(o);
    return null;
  }

  cancelOrder(p: Player, kind: Order["kind"]) {
    p.orders = p.orders.filter((o) => o.kind !== kind);
  }

  // ---------- TUR COZUMLEME ----------

  start() {
    this.phase = "prep";
    this.turn = 1;
    this.endsAt = Date.now() + this.duration * 1000;
    this.scores = null;
    this.winner = null;
    for (const p of this.players) {
      p.alive = true;
      p.ready = false;
      p.hpBonus = 0;
      p.lastHpUpTurn = 0;
      p.lastHelpTurn = 0;
      p.lastRaidTurn = 0;
      p.lastAttackTurn = 0;
      p.hp = this.maxHp(p);
    }
    this.log = [{ turn: 1, text: "Oyun başladı. Saldır, soygun veya yardım emri ver. Alışveriş ve tarla işleri tur sonunda.", kind: "bilgi" }];
    this.botActOrders();
  }

  // ---------- BOT DAVRANISI ----------

  /** Botlar tur basinda sadece saldiri/soygun/yardim emri verir. */
  private botActOrders() {
    for (const p of this.players) {
      if (!p.isBot) continue;
      try {
        this.botOrders(p);
      } catch (err) {
        // bot hatasi oyunu durdurmaz, ama gorunur olsun
        console.error(`Bot hatasi (${p.name}):`, err);
      }
    }
  }

  /** Botlar tur sonu bekleme suresinde ekin, hasat ve alisveris yapar. */
  private botActEconomy() {
    for (const p of this.players) {
      if (!p.isBot) continue;
      try {
        this.botEconomy(p);
      } catch (err) {
        console.error(`Bot hatasi (${p.name}):`, err);
      }
    }
  }

  private randomOf<T>(list: T[]): T {
    return list[Math.floor(Math.random() * list.length)];
  }

  /** Bot ekin, hasat ve alisveris islerini tur sonu bekleme suresinde yapar. */
  private botEconomy(p: Player) {
    if (!p.alive) return;
    // 1) olgun ekinleri hasat et
    p.plots.forEach((plot, i) => {
      if (plot && this.turn >= plot.readyTurn) this.harvest(p, i);
    });

    // 2) marketten tarla ac (ilk 2 tarlayi erken alir)
    while (p.plots.length < 2 && p.money >= 60 && this.buyPlot(p) === null) {}

    // 3) bos tarlalara ekin ek
    for (let i = 0; i < p.plots.length; i++) {
      if (p.plots[i]) continue;
      const crops = CROPS.filter((c) => c.cost <= p.money - 30);
      if (crops.length === 0) break;
      const crop = this.randomOf(crops.sort((a, b) => b.value - a.value).slice(0, 3));
      if (this.plant(p, i, crop.id)) break;
    }

    // 3) savunma kur veya yikilan savunmayi tamir et
    const brokenWall = p.defenses.find((d) => d.maxDurability > 0 && d.durability <= 0);
    if (brokenWall && this.turn >= (this.nextRepairTurn(brokenWall) ?? 0) && Math.random() < 0.85) {
      this.repairDefense(p);
    } else if (p.money > 90 && Math.random() < 0.85) {
      const bestWall = Math.max(0, ...p.defenses.filter((d) => d.maxDurability > 0).map((d) => ITEM_MAP[d.itemId]?.defense ?? 0));
      const bestSafe = Math.max(0, ...p.defenses.filter((d) => d.maxDurability === 0).map((d) => ITEM_MAP[d.itemId]?.safe ?? 0));
      const opts = ITEMS.filter((i) => (i.category === "defense" ? (i.defense ? i.defense > bestWall : (i.safe ?? 0) > bestSafe) : false) && i.price <= p.money);
      if (opts.length) this.buy(p, this.randomOf(opts).id);
    }

    // 4) uretim binasi (tek bina, sadece yuksek gelirliye yukseltir)
    const bestBuilding = Math.max(0, ...p.buildings.map((id) => ITEM_MAP[id]?.income ?? 0));
    if (p.money > 300 && Math.random() < 0.5) {
      const opts = ITEMS.filter((i) => i.category === "building" && i.price <= p.money && (i.income ?? 0) > bestBuilding);
      if (opts.length) this.buy(p, opts.sort((a, b) => (b.income ?? 0) - (a.income ?? 0))[0].id);
    }

    // 5) silah ve soygun ekipmani (en guclu silah; daha guclu alinabiliyorsa yukselt)
    const ownPower = Math.max(0, ...p.inventory.filter((i) => ITEM_MAP[i.itemId]?.category === "weapon").map((i) => ITEM_MAP[i.itemId]?.power ?? 0));
    const weaponOpts = ITEMS.filter((i) => i.category === "weapon" && i.price <= p.money && (i.power ?? 0) > ownPower).sort((a, b) => b.power! - a.power!);
    if (weaponOpts.length) this.buy(p, weaponOpts[0].id);
    const tools = p.inventory.filter((i) => toolUsable(i));
    if (tools.length < 2 && p.money > 120 && Math.random() < 0.5) {
      const opts = ITEMS.filter((i) => i.category === "tool" && i.price <= p.money - 100).sort((a, b) => (b.stealPct ?? 0) - (a.stealPct ?? 0));
      if (opts.length) this.buy(p, this.randomOf(opts.slice(0, 3)).id);
    }

  }

  /** Bot, tur basinda kendi emirlerini verir. Ayni kurallar gecerli. */
  private botOrders(p: Player) {
    if (!p.alive) return;
    const others = this.players.filter((t) => t.id !== p.id && t.alive);

    // Bir turda tek emir: ya yardim ya saldiri ya soygun (tek hedefe).
    const targets = others.filter((t) => !this.isProtected(t));
    if (targets.length === 0) return;

    // 6) yarali arkadasa yardim
    const healItem = p.inventory.find((i) => ITEM_MAP[i.itemId]?.heal && i.durability > 0);
    const attackReady = (() => {
      const next = this.nextAttackTurn(p);
      return next === null || this.turn >= next;
    })();
    if (healItem && Math.random() < 0.3) {
      const hurt = others.filter((t) => t.hp < this.maxHp(t) * 0.7 && !this.isProtected(t));
      if (hurt.length) {
        const t = this.randomOf(hurt);
        if (this.setOrder(p, { kind: "help", targetId: t.id, itemId: healItem.itemId }) === null) return;
      }
    }

    // 7) saldiri veya 8) soygun
    const weapon = p.inventory.find((i) => weaponUsable(i));
    const owned = p.inventory.filter((i) => toolUsable(i));
    const roll = Math.random();
    if (weapon && attackReady && roll < 0.55) {
      const t = this.randomOf(targets);
      this.setOrder(p, { kind: "attack", targetId: t.id, weaponId: weapon.itemId });
    } else if (owned.length > 0 && roll < 0.8) {
      const t = this.randomOf(targets);
      const picked = owned.slice(0, MAX_RAID_TOOLS).map((i) => i.itemId);
      this.setOrder(p, { kind: "raid", targetId: t.id, toolIds: picked });
    }
  }

  beginResolve() {
    this.phase = "resolve";
    this.turnOrders = [];
    for (const p of this.players) for (const o of p.orders) this.turnOrders.push({ playerId: p.id, order: o });
    this.resolve();
    for (const p of this.players) {
      p.orders = [];
      p.ready = false;
    }
    this.endsAt = 0; // yeni tur otomatik baslamaz; herkes hazir deyince baslar
    if (!this.checkGameOver()) this.botActEconomy(); // botlar alisverisi bekleme suresinde yapar
  }

  /** Cani sifira inen oyunculari eler; tek kisi kaldiysa oyunu bitirir. */
  checkGameOver(): boolean {
    if (this.phase === "lobby" || this.phase === "ended") return false;
    for (const p of this.players) {
      if (p.alive && p.hp <= 0) {
        p.hp = 0;
        p.alive = false;
        p.orders = [];
      }
    }
    if (this.alivePlayers().length <= 1) {
      this.end();
      return true;
    }
    return false;
  }

  /** Oyuncu tur sonu "Hazır" butonuna basar. */
  markReady(p: Player): string | null {
    if (this.phase !== "resolve") return "Şu an hazır olunacak bir tur sonu yok.";
    p.ready = true;
    return null;
  }

  /** Bot, baglantisi kopmus oyuncu veya hazir diyen oyuncular hazir sayilir. */
  isReady(p: Player): boolean {
    return p.isBot || p.socketId === null || p.ready;
  }

  allReady(): boolean {
    return this.phase === "resolve" && this.players.every((p) => this.isReady(p));
  }

  readyInfo(): { count: number; total: number } {
    const total = this.players.length;
    const count = this.players.filter((p) => this.isReady(p)).length;
    return { count, total };
  }

  private resolve() {
    const pick = (kind: Order["kind"]) => this.turnOrders.filter((t) => t.order.kind === kind);

    // 1) YARDIM: iyilestirme, tamir, kaynak
    for (const { playerId, order } of pick("help")) {
      const p = this.find(playerId);
      if (!p || !p.alive) continue;
      const o = order as HelpOrder;
      const t = this.find(o.targetId);
      if (!t || !t.alive) continue;
      const slot = p.inventory.find((i) => i.itemId === o.itemId && i.durability > 0);
      if (!slot) continue;
      const item = ITEM_MAP[o.itemId];
      let used = false;
      if (item.heal) {
        const before = t.hp;
        t.hp = Math.min(this.maxHp(t), t.hp + item.heal);
        const healed = t.hp - before;
        if (healed > 0) {
          used = true;
          this.log.push({ turn: this.turn, text: `${p.name}, ${t.name} oyuncusuna yardım etti.`, kind: "iyi" });
          // Sadece yardim alan oyuncu gorur: kac can geldigi.
          this.log.push({ turn: this.turn, text: `Bir arkadaşın sana ${healed} can verdi.`, kind: "iyi", to: t.id });
        }
      } else if (item.repairPct) {
        const damaged = t.defenses
          .filter((d) => d.maxDurability > 0 && d.durability < d.maxDurability)
          .sort((a, b) => a.durability - b.durability)[0];
        if (damaged) {
          const amount = Math.ceil(damaged.maxDurability * item.repairPct);
          damaged.durability = Math.min(damaged.maxDurability, damaged.durability + amount);
          if (damaged.durability > 0) delete damaged.brokenTurn;
          used = true;
          this.log.push({ turn: this.turn, text: `${p.name}, ${t.name} oyuncusuna yardım etti.`, kind: "iyi" });
        }
      } else if (item.give) {
        t.money += item.give;
        used = true;
        this.log.push({ turn: this.turn, text: `${p.name}, ${t.name} oyuncusuna yardım etti.`, kind: "iyi" });
      }
      if (!used) continue;
      p.stats.helped++;
      p.lastHelpTurn = this.turn;
      slot.durability -= 1;
      if (slot.durability <= 0) p.inventory = p.inventory.filter((i) => i !== slot);
    }

    // 2) EKONOMI: uretim geliri
    // Bu tur saldiriya ugrayan oyuncunun cani yenilenmez; saldiri cani asla artirmaz.
    const attackedIds = new Set(pick("attack").map((x) => (x.order as AttackOrder).targetId));
    for (const p of this.players) {
      if (!p.alive) continue;
      p.money += this.economy(p);
      if (attackedIds.has(p.id)) continue;
      p.hp = Math.min(this.maxHp(p), p.hp + Math.round(this.maxHp(p) * REGEN_RATE));
    }

    // 3) SALDIRI
    // Ayni turda bir hedefe yapilan tum saldirilar toplanir.
    // Toplam saldiri gucu savunma yapisinin dayanikliligini azaltir.
    // Savunma degerini asan kisim yuva canini azaltir.
    const hits = new Map<string, { target: Player; total: number; attackers: Player[] }>();
    for (const { playerId, order } of pick("attack")) {
      const p = this.find(playerId);
      if (!p || !p.alive) continue;
      const o = order as AttackOrder;
      const t = this.find(o.targetId);
      if (!t || !t.alive) continue;
      const slot = p.inventory.find((i) => i.itemId === o.weaponId && weaponUsable(i));
      if (!slot) continue;
      const w = ITEM_MAP[o.weaponId];
      const power = Math.round(w.power ?? 0);
      const agg = hits.get(t.id) ?? { target: t, total: 0, attackers: [] as Player[] };
      agg.total += power;
      agg.attackers.push(p);
      hits.set(t.id, agg);
      p.stats.attacks++;
      p.lastAttackTurn = this.turn;
      // Silahin dayanikliligi yok; eskimez.
      this.log.push({
        turn: this.turn,
        text: `${p.name}, ${t.name} yuvasına saldırdı.`,
        kind: "kotu",
      });
    }
    for (const { target: t, total, attackers } of hits.values()) {
      // Savunma degeri toplam saldiriyi savunma degeri kadar azaltir; hasar 0'in altina inmez.
      const rawDef = this.defensePower(t);
      const hpDamage = Math.max(0, total - rawDef);

      // Savunma yapisi toplam saldiri gucu kadar dayaniklilik kaybeder.
      // Dayaniklilik bitince savunma yikilir; listede kirik olarak kalir ve tamir edilebilir.
      // Kasalarin dayanikliligi yok; hasar almaz.
      const structures = t.defenses
        .filter((d) => d.maxDurability > 0 && d.durability > 0)
        .sort((a, b) => (ITEM_MAP[b.itemId]?.defense ?? 0) - (ITEM_MAP[a.itemId]?.defense ?? 0));
      if (structures.length > 0) {
        const s = structures[0];
        s.durability = Math.max(0, s.durability - total);
        if (s.durability <= 0) s.brokenTurn = this.turn;
      }

      t.hp = Math.max(MIN_HP, t.hp - hpDamage);
      if (hpDamage === 0) t.stats.blocked += attackers.length;
      // Sadece saldiri alan oyuncu gorur: aldigi hasar (kaynagi yazilmaz).
      if (hpDamage > 0) this.log.push({ turn: this.turn, text: `Yuvan ${hpDamage} hasar aldı.`, kind: "kotu", to: t.id });
    }

    // 4) SOYGUN
    for (const { playerId, order } of pick("raid")) {
      const p = this.find(playerId);
      if (!p || !p.alive) continue;
      const o = order as RaidOrder;
      const t = this.find(o.targetId);
      if (!t || !t.alive) continue;
      const owned = o.toolIds
        .map((id) => ({ id, slot: p.inventory.find((i) => i.itemId === id && toolUsable(i)) }))
        .filter((x) => x.slot);
      if (owned.length === 0) continue;
      const defs = owned.map((x) => ITEM_MAP[x.id]);
      // Sans yok: en yuksek yuzdeli esya gecerli; diger ekipmanlar (gizlilik pelerini) ek ozellik icin harcanir.
      const pct = Math.max(...defs.map((d) => d.stealPct ?? 0));
      const hidden = defs.some((d) => d.hideRaid);
      // Kasalardaki altin korunur: soyulabilir para = altin - korunan kisim.
      const safeMoney = Math.max(0, ...t.defenses.map((d) => ITEM_MAP[d.itemId]?.safe ?? 0));
      const stealable = Math.max(0, t.money - safeMoney);
      const amount = Math.min(Math.floor((stealable * pct) / 100), stealable);

      for (const x of owned) {
        // Dayanikliligi olmayan soygun ekipmani (durability 0) harcanmaz.
        if (x.slot!.durability <= 0) continue;
        x.slot!.durability -= 1;
        if (x.slot!.durability <= 0) p.inventory = p.inventory.filter((i) => i !== x.slot);
      }
      p.stats.raids++;
      p.lastRaidTurn = this.turn;

      if (amount > 0) {
        t.money -= amount;
        p.money += amount;
        p.stats.stolen += amount;
        t.stats.lost += amount;
        const dmg = Math.round(6 + pct * 0.2);
        t.hp = Math.max(MIN_HP, t.hp - dmg);
        // Sadece soyulan oyuncu gorur: aldigi hasar (kaynagi yazilmaz).
        this.log.push({ turn: this.turn, text: `Yuvan ${dmg} hasar aldı.`, kind: "kotu", to: t.id });
      }
      this.log.push({
        turn: this.turn,
        // Gizlilik pelerini kullanildiysa soyanin adi yazilmaz.
        text: hidden ? `${t.name} yuvası soyuldu.` : `${p.name}, ${t.name} yuvasını soydu.`,
        kind: "kotu",
      });
      // Sadece soyan oyuncu gorur: kac altin caldigi.
      this.log.push({ turn: this.turn, text: `Soygunda ${t.name} yuvasından ${amount} altın çaldın.`, kind: "iyi", to: p.id });
    }
  }

  /** Ozel mesaj: sadece gonderen ve alan gorur. */
  sendMessage(p: Player, toId: string, raw: unknown): string | null {
    const t = this.find(toId);
    if (!t) return "Oyuncu bulunamadı.";
    if (t.id === p.id) return "Kendine mesaj gönderemezsin.";
    const text = String(raw ?? "").trim().slice(0, 300);
    if (!text) return "Mesaj boş olamaz.";
    this.messages.push({ turn: this.turn, fromId: p.id, toId: t.id, text });
    if (this.messages.length > 300) this.messages = this.messages.slice(-300);
    return null;
  }

  /** Ortak sohbet: odadaki herkes gorur. */
  sendChat(p: Player, raw: unknown): string | null {
    const text = String(raw ?? "").trim().slice(0, 300);
    if (!text) return "Mesaj boş olamaz.";
    this.chat.push({ turn: this.turn, fromId: p.id, name: p.name, text });
    if (this.chat.length > 100) this.chat = this.chat.slice(-100);
    return null;
  }

  nextTurn(): boolean {
    // Tur siniri yok: oyun sadece son bir oyuncu kalinca biter.
    this.turn += 1;
    this.phase = "prep";
    this.endsAt = Date.now() + this.duration * 1000;
    this.log = this.log.filter((l) => l.turn >= this.turn - 3);
    for (const p of this.players) p.ready = false;
    this.botActOrders();
    return true;
  }

  end() {
    this.phase = "ended";
    this.endsAt = 0;
    const alive = this.alivePlayers();
    // Sona kalan oyuncu kazanir. (Ayni turda iki kisi de yikildiysa en yuksek puanli kazanir.)
    const winner = alive.length === 1 ? alive[0] : [...this.players].sort((a, b) => this.score(b) - this.score(a))[0];
    this.winner = winner ? winner.name : null;
    this.scores = this.players
      .map((p) => ({
        name: p.name,
        score: this.score(p),
        house: this.house(p).name,
        alive: p.alive,
        winner: !!winner && p.id === winner.id,
      }))
      .sort((a, b) => Number(b.winner) - Number(a.winner) || Number(b.alive) - Number(a.alive) || b.score - a.score);
  }
}

const BOT_NAMES = [
  "Bot Ayşe",
  "Bot Kaan",
  "Bot Elif",
  "Bot Mert",
  "Bot Zeynep",
  "Bot Can",
  "Bot Duru",
  "Bot Efe",
];

// Havuz: oda kodlari
const rooms = new Map<string, Room>();

export function createRoom(): Room {
  let code = "";
  do {
    code = String(Math.floor(1000 + Math.random() * 9000));
  } while (rooms.has(code));
  const room = new Room(code);
  rooms.set(code, room);
  return room;
}

export function getRoom(code: string | undefined | null): Room | undefined {
  if (!code) return undefined;
  return rooms.get(String(code).trim());
}

export function allRooms() {
  return rooms;
}

export function removeRoom(code: string) {
  rooms.delete(code);
}

export function tickRooms(now: number, onResolve: (room: Room) => void, onNewTurn: (room: Room) => void, onEnd: (room: Room) => void) {
  for (const room of rooms.values()) {
    if (room.phase === "prep" && room.endsAt > 0 && now >= room.endsAt) {
      room.beginResolve();
      onResolve(room);
    }
    // resolve fazindan cikis sadece herkes "Hazır" deyince olur (room.advanceIfReady).
  }
}

export function cropsInfo() {
  return CROPS;
}
