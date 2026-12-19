// Oyun verileri ve denge sabitleri. Tum fiyat/guc degerleri burada tutulur.

export type Category = "weapon" | "defense" | "building" | "tool" | "help";

export interface ItemDef {
  id: string;
  name: string;
  category: Category;
  price: number;
  durability: number;
  // silah
  power?: number;
  // savunma
  defense?: number; // saldiri hasarini bu deger kadar azaltir
  repairCost?: number; // yikilan savunmayi tamir etme ucreti (altin)
  // uretim binasi
  income?: number;
  // soygun ekipmani
  stealPct?: number; // hedefin altininin yuzde kaci calinir
  hideRaid?: boolean; // soygunda kimin soydugu gunlukte gizlenir
  // kasa: soyunda bu kadar altin korunur
  safe?: number;
  // yardim
  heal?: number;
  repairPct?: number; // savunmanin max dayanikliliginin bu orani kadar onarilir
  give?: number;
  desc: string;
}

export interface CropDef {
  id: string;
  name: string;
  cost: number;
  grow: number; // kac tur
  value: number;
  icon: string;
}

export interface HouseDef {
  tier: number;
  name: string;
  maxHp: number;
  defenseBonus: number;
  income: number;
  upCost: number;
  icon: string;
}

export const START_MONEY = 50;
export const MAX_DEFENSES = 5;
export const MAX_BUILDINGS = 3;
export const MAX_PLOTS = 8; // en fazla tarla sayisi
export const PLOT_PRICE = 25; // marketten tarla fiyati (altin)
export const MIN_HP = 0; // yuva cani 0'a duser ve oyuncu oyun disi kalir
export const REGEN_RATE = 0.07; // her tur maks. canin %7'si kadar yenilenir
export const BASE_INCOME = 25; // her tur basinda eklenen temel altin
export const HP_UPGRADE_COST = 200; // altinla yuva cani yukseltme fiyati
export const HP_UPGRADE_AMOUNT = 10; // her yukseltmede eklenen can
export const HP_UPGRADE_EVERY = 2; // kac turda bir yapilabilir
export const PROTECTED_TURNS = 2; // ilk turlerde saldiri/soygun korumasi
export const MAX_RAID_TOOLS = 3;
export const HELP_COOLDOWN_TURNS = 3; // yardimdan sonra kac tur kimseye yardim edilemez
export const RAID_COOLDOWN_TURNS = 3; // her kac turda bir soygun yapilir
export const ATTACK_COOLDOWN_TURNS = 2; // her kac turda bir saldiri yapilir (T -> T+2)
export const DEFENSE_REPAIR_TURNS = 3; // savunma yikildiktan kac tur sonra tamir edilir (T -> T+3)

export const CROPS: CropDef[] = [
  { id: "bugday", name: "Buğday", cost: 12, grow: 1, value: 20, icon: "🌾" },
  { id: "misir", name: "Mısır", cost: 28, grow: 1, value: 52, icon: "🌽" },
  { id: "patates", name: "Patates", cost: 48, grow: 1, value: 86, icon: "🥔" },
  { id: "havuc", name: "Havuç", cost: 74, grow: 1, value: 145, icon: "🥕" },
  { id: "safran", name: "Safran (Özel)", cost: 150, grow: 1, value: 320, icon: "🌸" },
];

export const HOUSES: HouseDef[] = [
  { tier: 1, name: "Küçük Kulübe", maxHp: 100, defenseBonus: 0, income: 0, upCost: 180, icon: "🏚️" },
  { tier: 2, name: "Ahşap Ev", maxHp: 150, defenseBonus: 3, income: 4, upCost: 420, icon: "🏠" },
  { tier: 3, name: "Taş Ev", maxHp: 210, defenseBonus: 7, income: 8, upCost: 820, icon: "🏡" },
  { tier: 4, name: "Betonarme Ev", maxHp: 285, defenseBonus: 11, income: 12, upCost: 1500, icon: "🏘️" },
  { tier: 5, name: "Büyük Malikâne", maxHp: 370, defenseBonus: 16, income: 17, upCost: 2400, icon: "🏰" },
  { tier: 6, name: "Kale", maxHp: 470, defenseBonus: 22, income: 23, upCost: 0, icon: "🏯" },
];

export const ITEMS: ItemDef[] = [
  // --- SALDIRI EKIPMANLARI ---
  // Silahlarin dayanikliligi yok; eskimez. En guclu silah gecerli, yenisi alinca eskisi iptal olur.
  // Saldiri 2 turda bir yapilir.
  { id: "tahta_kilic", name: "Tahta Kılıç", category: "weapon", price: 75, durability: 0, power: 3, desc: "Ucuz ve hafif. Yeni oyuncu silahı." },
  { id: "demir_kilic", name: "Demir Kılıç", category: "weapon", price: 140, durability: 0, power: 5, desc: "Dengeli ve güçlü." },
  { id: "celik_kilic", name: "Çelik Kılıç", category: "weapon", price: 210, durability: 0, power: 8, desc: "Güçlü, orta maliyet." },
  { id: "mizrak", name: "Mızrak", category: "weapon", price: 290, durability: 0, power: 12, desc: "Uzun menzilli saldırı." },
  { id: "yay", name: "Yay ve Ok", category: "weapon", price: 400, durability: 0, power: 17, desc: "Uzaktan saldırı." },
  { id: "tabanca", name: "Tabanca", category: "weapon", price: 520, durability: 0, power: 22, desc: "Yüksek hasar." },
  { id: "tufek", name: "Tüfek", category: "weapon", price: 700, durability: 0, power: 28, desc: "Ağır vurucu güç." },
  { id: "agir_top", name: "Minigun", category: "weapon", price: 1000, durability: 0, power: 35, desc: "En yüksek hasar, en pahalı." },

  // --- SAVUNMA SISTEMLERI ---
  // Savunma yapilari tek olur (en yuksek savunma gecerli). Dayaniklilik duvarin canidir;
  // saldiri hasari once dayanikliligi azaltir, bitince savunma yikilir.
  { id: "ahsap_cit", name: "Ahşap Çit", category: "defense", price: 75, durability: 10, defense: 2, repairCost: 25, desc: "Saldırı hasarını 2 azaltır." },
  { id: "tahta_duvar", name: "Tahta Duvar", category: "defense", price: 140, durability: 15, defense: 4, repairCost: 45, desc: "Saldırı hasarını 4 azaltır." },
  { id: "metal_tel", name: "Metal Tel", category: "defense", price: 210, durability: 20, defense: 7, repairCost: 70, desc: "Saldırı hasarını 7 azaltır." },
  { id: "tas_duvar", name: "Taş Duvar", category: "defense", price: 290, durability: 30, defense: 11, repairCost: 95, desc: "Saldırı hasarını 11 azaltır." },
  { id: "beton_duvar", name: "Beton Duvar", category: "defense", price: 400, durability: 35, defense: 16, repairCost: 130, desc: "Saldırı hasarını 16 azaltır." },
  { id: "demir_duvar", name: "Demir Duvar", category: "defense", price: 520, durability: 45, defense: 21, repairCost: 170, desc: "Saldırı hasarını 21 azaltır." },
  { id: "guclendirilmis_duvar", name: "Güçlendirilmiş Duvar", category: "defense", price: 700, durability: 60, defense: 27, repairCost: 230, desc: "Saldırı hasarını 27 azaltır." },
  { id: "kule", name: "Savunma Kulesi", category: "defense", price: 1000, durability: 75, defense: 32, repairCost: 330, desc: "Saldırı hasarını 32 azaltır." },
  { id: "tuzak", name: "Tuzak", category: "defense", price: 190, durability: 40, defense: 16, repairCost: 60, desc: "Saldırı hasarını 16 azaltır." },

  // --- KASALAR (altin koruma) ---
  // Kasalarin dayanikliligi yok; saldirida hasar almaz ve kirilmaz.
  { id: "ayakkabi_kutusu", name: "Ayakkabı Kutusu", category: "defense", price: 300, durability: 0, safe: 100, desc: "Soygunda 100 altınını korur." },
  { id: "yastik_alti", name: "Yastık Altı", category: "defense", price: 500, durability: 0, safe: 200, desc: "Soygunda 200 altınını korur." },
  { id: "celik_kasa", name: "Çelik Kasa", category: "defense", price: 800, durability: 0, safe: 400, desc: "Soygunda 400 altınını korur." },
  { id: "gizli_bolme", name: "Gizli Bölme", category: "defense", price: 1200, durability: 0, safe: 650, desc: "Soygunda 650 altınını korur." },

  // --- URETIM BINALARI ---
  { id: "degirmen", name: "Değirmen", category: "building", price: 400, durability: 0, income: 50, desc: "Her tur +50 altın." },
  { id: "firin", name: "Fırın", category: "building", price: 600, durability: 0, income: 80, desc: "Her tur +80 altın." },
  { id: "ahir", name: "Ahır", category: "building", price: 900, durability: 0, income: 120, desc: "Her tur +120 altın." },

  // --- SOYGUN EKIPMANLARI ---
  // Dayanikliligi 0 olan soygun ekipmani eskimez; sinirsiz kullanilir.
  { id: "maymuncuk", name: "Maymuncuk", category: "tool", price: 100, durability: 0, stealPct: 5, desc: "Hedefin altınının %5'ini çalar." },
  { id: "tel_makasi", name: "Tel Kesme Makası", category: "tool", price: 190, durability: 0, stealPct: 10, desc: "Hedefin altınının %10'unu çalar." },
  { id: "kocbasi", name: "Kapı Koçbaşı", category: "tool", price: 370, durability: 0, stealPct: 20, desc: "Hedefin altınının %20'sini çalar." },
  { id: "kilit_seti", name: "Kilit Açma Seti", category: "tool", price: 750, durability: 0, stealPct: 40, desc: "Hedefin altınının %40'ını çalar." },
  { id: "gizlilik", name: "Gizlilik Pelerini", category: "tool", price: 100, durability: 1, hideRaid: true, desc: "Soygunu gizler; kimin soyduğu günlükte görünmez." },


  // --- YARDIM EKIPMANLARI ---
  { id: "kaynak_yardimi", name: "Kaynak Yardımı", category: "help", price: 100, durability: 1, give: 130, desc: "Arkadaşına 130 altın gönderir." },
  { id: "can_iksiri", name: "Can İksiri", category: "help", price: 200, durability: 1, heal: 10, desc: "Arkadaşının yuva canını +10 yapar." },
  { id: "tamir_kit", name: "Tamir Kiti", category: "help", price: 250, durability: 1, repairPct: 0.5, desc: "Arkadaşının hasarlı savunmasının dayanıklılığının yarısını doldurur." },
  { id: "sifa_asasi", name: "Şifa Asası", category: "help", price: 450, durability: 1, heal: 17, desc: "Arkadaşının yuva canını +17 yapar." },
];

export const ITEM_MAP: Record<string, ItemDef> = Object.fromEntries(ITEMS.map((i) => [i.id, i]));
export const CROP_MAP: Record<string, CropDef> = Object.fromEntries(CROPS.map((c) => [c.id, c]));

export function house(tier: number): HouseDef {
  return HOUSES[Math.min(Math.max(tier, 1), HOUSES.length) - 1];
}
