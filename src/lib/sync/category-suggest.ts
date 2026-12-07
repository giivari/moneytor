import type { SyncDraftKind } from "./types";

const NOISE_TOKENS = new Set([
  "qr",
  "qris",
  "by",
  "pt",
  "cv",
  "tbk",
  "vm",
  "brick",
  "transaksi",
  "pembayaran",
  "transfer",
  "indonesia",
  "id",
  "shopee",
  "tokopedia",
  "livin",
  "mandiri",
  "wondr",
  "bni",
  "bca",
  "bri",
  "bsi",
  "topup",
  "top",
  "up",
  "va",
]);

const MEANINGFUL_SHORT_TOKENS = new Set([
  "kf",
  "xxi",
  "cgv",
  "krl",
  "mrt",
  "lrt",
  "pln",
  "bbm",
  "lpg",
  "gym",
  "atk",
  "tol",
  "gas",
  "air",
  "mie",
  "kopi",
  "teh",
  "rm",
  "rs",
  "mcd",
  "kfc",
  "k24",
]);

/** Maps each built-in child category key to its built-in parent category key for fallback when a child is archived. */
const PARENT_KEY_PREFIXES: readonly [prefix: string, parentKey: string][] = [
  ["food_", "food"],
  ["transport_", "transport"],
  ["shopping_", "shopping"],
  ["housing_", "housing"],
  ["comm_", "communication"],
  ["personal_", "personal"],
  ["family_", "family"],
  ["health_", "health"],
  ["education_", "education"],
  ["entertainment_", "entertainment"],
  ["insurance_", "insurance"],
  ["dues_", "dues_taxes"],
  ["fees_", "finance_fees"],
  ["social_", "social"],
  ["salary_", "salary"],
  ["business_", "business_income"],
  ["investment_", "investment_income"],
  ["gift_", "gifts_received"],
  ["grants_", "grants"],
];

type KeywordRule = readonly [systemKey: string, pattern: RegExp];

const EXPENSE_KEYWORD_RULES: readonly KeywordRule[] = [
  ["entertainment_events", /\b(m-?tix|3mtix|xxi|cinema|cgv|cinepolis|tix\s?id|loket|bioskop|konser)\b/i],
  [
    "entertainment_subscription",
    /\b(netflix|spotify|youtube|disney|vidio|icloud|apple\.com|google\s+one|chatgpt|openai|claude|canva|notion|viu|wetv)\b/i,
  ],
  ["entertainment_games", /\b(steam|playstation|nintendo|valorant|mobile\s+legends|codashop|unipin|roblox|genshin)\b/i],
  [
    "entertainment_travel",
    /\b(traveloka|tiket\.com|agoda|airbnb|booking\.com|hotel|reddoorz|oyo|garuda|lion\s+air|citilink|airasia)\b/i,
  ],
  [
    "health_doctor",
    /\b(apotek|apotik|kimia\s+farma|kf|k-?24|guardian|century|halodoc|alodokter|klinik|rs|rsud|rumah\s+sakit|dokter|farma|obat|tablet|kapsul|sirup|generik|cetirizine|paracetamol|panadol|bodrex|antangin|tolak\s+angin|betadine)\b/i,
  ],
  ["health_supplements", /\b(vitamin|suplemen|blackmores|enervon|imboost|redoxon|neurobion)\b/i],
  ["health_fitness", /\b(gym|fitness|pilates|yoga|badminton|futsal|padel|kolam\s+renang|fithub)\b/i],
  ["food_delivery", /\b(gofood|grabfood|shopeefood)\b/i],
  [
    "food_snacks",
    /\b(kopi|coffee|cafe|kafe|starbucks|fore|kenangan|janji\s+jiwa|tuku|point\s+coffee|tomoro|jco|dunkin|chatime|mixue|boba|bakery|roti|donat|cake|pastry|cireng|tahu\s+bulat|cilok|batagor|siomay|es\s+teh|teh\s+poci|es\s+krim|gelato|martabak|pisang|jajan|snack|camilan|kue|biskuit|familymart)\b/i,
  ],
  [
    "food_dining",
    /\b(kantin|warung|warteg|resto|restoran|restaurant|rumah\s+makan|rm|padang|sederhana|nasi|mie|bakmi|bakso|soto|sate|ayam|geprek|bebek|pecel|seblak|ramen|sushi|yoshinoya|hokben|mcd|mcdonald|kfc|burger\s+king|pizza|dominos|solaria|richeese|gacoan|marugame|pepper\s+lunch|shaburi|kintan|kebab|bistro|dapur|kedai|warkop|angkringan|pujasera|food\s?court)\b/i,
  ],
  [
    "food_groceries",
    /\b(superindo|hypermart|lottemart|ranch\s+market|farmers\s+market|grand\s+lucky|tip\s+top|transmart|sayurbox|segari|pasar|indomaret|alfamart|alfamidi|lawson|circle\s+k|supermarket|minimarket)\b/i,
  ],
  ["transport_fuel", /\b(pertamina|spbu|shell|bp\s+akr|pertalite|pertamax|bensin|bbm)\b/i],
  ["transport_ride", /\b(gojek|goride|gocar|grab|grabbike|grabcar|blue\s?bird|maxim|indrive|uber)\b/i],
  ["transport_public", /\b(krl|commuter|mrt|lrt|transjakarta|whoosh|damri|busway|angkot|kereta)\b/i],
  ["transport_toll", /\b(tol|e-?toll|parkir|parking|flazz|brizzi|e-?money|tapcash)\b/i],
  ["transport_service", /\b(bengkel|ahass|planet\s+ban|cuci\s+motor|cuci\s+mobil|car\s+wash|servis)\b/i],
  ["comm_mobile", /\b(pulsa|paket\s+data|kuota|telkomsel|by\.u|indosat|im3|xl\s+axiata|axis|smartfren)\b/i],
  ["comm_home_internet", /\b(indihome|biznet|first\s+media|myrepublic|iconnet|oxygen|wifi)\b/i],
  ["housing_electricity", /\b(pln|token\s+listrik|listrik)\b/i],
  ["housing_water", /\b(pdam|palyja|aetra|pam\s+jaya)\b/i],
  ["housing_gas", /\b(pgn|elpiji|lpg|bright\s+gas)\b/i],
  ["personal_laundry", /\b(laundry|binatu|dry\s+clean)\b/i],
  ["personal_grooming", /\b(barber|barbershop|salon|pangkas|potong\s+rambut|cukur)\b/i],
  [
    "personal_hygiene",
    /\b(skincare|sunscreen|facial\s+wash|shampoo|sabun|odol|pasta\s+gigi|deodoran|watson|sociolla|body\s+shop)\b/i,
  ],
  [
    "shopping_electronics",
    /\b(charger|kabel|usb|earphone|headset|mouse|keyboard|powerbank|casing|tempered\s+glass|ssd|flashdisk|erafone|ibox|digimap|elektronik)\b/i,
  ],
  ["shopping_clothes", /\b(uniqlo|h&m|zara|cotton\s+on|kemeja|kaos|celana|jaket|hoodie|baju|dress|sweater)\b/i],
  [
    "shopping_accessories",
    /\b(sepatu|sandal|tas|ransel|dompet|jam\s+tangan|kacamata|nike|adidas|converse|vans|skechers)\b/i,
  ],
  ["shopping_household", /\b(ikea|ace\s+hardware|azko|mr\s+diy|miniso|informa|detergen|pewangi|tisu|sapu)\b/i],
  ["education_courses", /\b(gramedia|periplus|udemy|coursera|buku|kursus|webinar|ruangguru)\b/i],
  ["education_supplies", /\b(fotokopi|fotocopy|print|atk|alat\s+tulis|pulpen|kertas)\b/i],
  ["dues_bpjs", /\bbpjs\b/i],
  [
    "social_charity",
    /\b(kitabisa|baznas|dompet\s+dhuafa|rumah\s+zakat|sedekah|infaq|infak|zakat|donasi|masjid|gereja)\b/i,
  ],
];

const INCOME_KEYWORD_RULES: readonly KeywordRule[] = [
  ["other_cashback", /\b(cashback|reward|rebate|bonus\s+poin)\b/i],
  ["investment_dividend", /\b(dividen|dividend)\b/i],
  ["investment_interest", /\b(bunga|interest|kupon|bagi\s+hasil)\b/i],
  ["salary_main", /\b(gaji|payroll|salary)\b/i],
];

/** Normalizes merchant names by removing boilerplate prefixes and separator punctuation. */
export function normalizeMerchantSignature(merchantName: string): string {
  return merchantName
    .replace(/^Shopee\s*·\s*/i, "")
    .toLowerCase()
    .replace(/[*\/\[\],._-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Extracts meaningful tokens from a merchant name for history lookup, skipping codes and numbers. */
export function extractMerchantSearchTokens(merchantName: string): string[] {
  const words = normalizeMerchantSignature(merchantName).split(" ").filter(Boolean);
  const tokens: string[] = [];
  const seen = new Set<string>();
  for (const word of words) {
    if (/^\d+$/.test(word) || NOISE_TOKENS.has(word)) continue;
    const isShortAllowed = MEANINGFUL_SHORT_TOKENS.has(word);
    if (!isShortAllowed && word.length < 4) continue;
    if (seen.has(word)) continue;
    seen.add(word);
    tokens.push(word);
    if (tokens.length >= 4) break;
  }
  return tokens;
}

/** Resolves the parent built-in category system_key for a built-in child system_key. */
export function parentCategorySystemKey(systemKey: string): string | null {
  for (const [prefix, parentKey] of PARENT_KEY_PREFIXES) {
    if (systemKey.startsWith(prefix)) return parentKey;
  }
  if (systemKey === "other_cashback" || systemKey === "other_prize") return "other_income";
  if (systemKey === "other_unexpected" || systemKey === "other_loss") return "other_expense";
  return null;
}

/** Suggests a canonical built-in category system_key from general Indonesian merchant keywords. */
export function suggestCategoryKeyFromMerchant(
  kind: SyncDraftKind,
  merchantName: string,
  extraText?: string | null,
): string | null {
  if (kind === "transfer") return null;
  const rules = kind === "income" ? INCOME_KEYWORD_RULES : EXPENSE_KEYWORD_RULES;
  const primaryText = normalizeMerchantSignature(merchantName);
  for (const [systemKey, pattern] of rules) {
    if (pattern.test(primaryText)) return systemKey;
  }
  if (extraText && extraText.trim()) {
    const secondaryText = normalizeMerchantSignature(extraText);
    for (const [systemKey, pattern] of rules) {
      if (pattern.test(secondaryText)) return systemKey;
    }
  }
  return null;
}
