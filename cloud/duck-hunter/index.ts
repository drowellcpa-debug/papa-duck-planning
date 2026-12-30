// v32 (2026-12-29): SOLD-OUT reading, from Joey Davenport's "These Books Make Me $100K/Year on Amazon" (Papa Duck: "be sure to add this to
//   our duck hunter especially about the keepa graph going straight line in 4th qtr amazon is not showing sales on some items?").
//   (1) A stretch with NO used offers (Keepa USED = -1) is a sell-out, not a flat price: the 2-week chart points now show a gap there instead
//   of carrying the last price forward (that carry-forward was the "straight line"). (2) Sell-outs of 7+ days are listed; when one hits the
//   season window and the rank still dropped (sales at new prices), the season price may rise toward 85% of the 3rd-party NEW price
//   ("come in $10-15 cheaper than new"), still capped at Amazon's own new price. (3) Used sellers now vs the same week last year.
//   (4) When Keepa has no rank updates for 60+ days the Amazon row says "sales unknown (Keepa not updating)", not "no sales".
//   Second video ("I Spent $167 on 8 Vinted Books", his Operations Management flip: "Keepa stopped tracking it ... Amazon stopped giving a
//   sales rank ... but in January multiple sales north of $200"): a rank that went dark is not "no sales" - when Amazon's rank stopped
//   and the 3-year graph shows 4+ sales in the season, the season row still counts as proven. Also: "never below $X" price floor
//   (safe buy when the 3-year low is well over cost) and a warning when used sellers jumped vs the same time last year (his one loss).
// v32c: an ISBN that maps to several Amazon products now picks the real ISBN-10 one (most rank history), not a stray duplicate.
// v32b: "it has to look at the 3 year trend" - Amazon row from 3-year SOLD prices when there is no used copy today or the rank went dark.
// v31 (2026-12-28): LOOSE-LEAF is a PASS unless brand new / still sealed in plastic. Papa Duck: "i am not a fan of loose leafe unless brand
//   new in plastic" (a Vinted Heizer Operations Management 13e loose-leaf in a binder showed BUY at hardcover prices).
// v30 (2026-12-21): action cover_title - reads the title off a cover photo for the Book Station's label button.
// v29 (2026-12-21): a BUY on a book guessed from the cover becomes MAYBE (check the edition / ask Claude).
// v28 (2026-12-21): series tags in (...) ignored in title matching; Keepa's edition field used when the title has none.
// v27 (2026-12-21): a photo ISBN must match the cover title (stray barcode from another book). Also hunter_max_cost 0 = no limit.
// v26 (2026-12-20): edition check fixed - see edNums. Papa Duck PD-0494/0495: a 5th + 7th ed Lange set was bought as the 13th ed ($53 target, worth ~$10).
// v23 (2026-12-15): sweep_config / sweep_seen / sweep_log + sweep checks post Launch Pad finds (Rule DD).
// v22b (2026-12-15): BUY must also cost <= hunter_max_cost ($15) all-in.
// v25 (2026-12-17): custom college editions (ISBN 0-536 / 978-0-536, "Custom Edition", "Compiled by", "Taken from", or the cover reader sees one) are a hard PASS.
// v24 (2026-12-17): Papa Duck "lets change my profit to 25" -> hunter_min_profit 25; the reply now carries min_profit so the gauge shows the real goal (it said $20).
// v22 (2026-12-15): BUY needs the 🎯 Realistic profit >= hunter_min_profit ($30) - see the v22 block after the plan.
// v21 (2026-11-29, Papa Duck "it needs to exclude international versions"): the scanner now marks Global / International / ISE editions
//   (scout v36); Duck Hunter also checks the listing's own title, Amazon's title and the cover, so a Global Edition textbook on Vinted
//   is a 🔴 PASS. Only textbooks ("international books are fine just textbooks I buy").
// Papa Duck — Edge Function "duck-hunter" v1 (2026-11-17). The cloud half of the 🦆 Duck Hunter Chrome extension.
// Papa Duck: "can you look at what this app does with vinted and see if we can do that ourselves" (BookMine Hunter, $59.99/mo),
//   "I would also like to add sell on ebay as well, because as long as it sells somewhere I dont want to throw that away", "yes build it".
// The extension reads the Vinted listing he is looking at (title, ISBN, price, shipping) and posts it here.
//   POST {action:"check", isbn, title, author, price, ship, url}  -> one row per store + BUY / PASS
//   POST {action:"bought", isbn, title, author, cost, list, best, url} -> Scout Buys (pipeline.scout_buys + Airtable), store "Vinted"
//   POST {action:"ping"} -> passcode check
// Pricing is the Scout app's own code (eBay matching copies + sold counters, AbeBooks, Amazon/Keepa, TGATB flag): this function
//   calls the scout function, adds a Keepa price/rank chart and his own sales history, and works out profit per store.
// Auth: header x-station-pass = pipeline.config station_passcode or a sorter PIN (same as the Book Station / Drafts web pages).
// v2 (2026-11-17 10:52, "please compare it against the 3 year keepa graph to determine, I dont want maybee"): only 🟢 BUY or 🔴 PASS.
//   Keepa history is 3 years. Amazon counts at its SAFE price = the lower of today's used price and its 3-year middle (median), and
//   "sells" = sales-rank drops in the last year. A store only counts toward BUY when it is proven to sell. BUY = proven store, profit >= $6.
// v3 (2026-11-17 10:59, "only want profit greater than $20"): BUY needs profit of at least pipeline.config hunter_min_profit (20).
// v4 (2026-11-17 20:10): the 3-year Amazon line now INCLUDES shipping (Keepa USED_GOOD_SHIPPING, csv[21]; falls back to USED + $3.99),
//   so it compares fairly with today's used price (which includes shipping). Before, penny listings made the "3-year middle" $0.95.
// v5 (2026-11-17 20:13, "if it cant find the books, can it look at the picture?"): {photos:[up to 4 listing image URLs], use_photos}
//   -> when the listing has no ISBN, or use_photos is set (the extension asks after "can't find" / wrong book), the photos are read by the
//   Scout app's own photo reader (cover, back cover barcode, copyright page) and the book is priced from what they show.
// v6 (2026-11-17 20:35): a book read from photos still gets its Amazon row (Keepa current used price incl. shipping, sales/year).
// v7c (21:05): Amazon-search picks re-read each candidate's editors/authors; a different author never wins; full-title matches rank first.
// v7 (2026-11-17 20:46, "dig deeper I need this to be a more higher accuracy"): ACCURACY FIRST - every check reads the photos
//   (config hunter_vision_model, default claude-sonnet-4-6) and the seller's ISBN is only used when the cover confirms it. See the check block.
// v8 (2026-11-19 17:59, "base the profit on the average high price during the three years when it sells at the highest" / "analyze the
//   keepa graph, you are a professional keepa analyzer"): seasonOf() reads the 3-year Keepa graph like a pro: each year's best 4-week
//   price window (when it sells highest), the year-over-year trend (falling highs -> use the latest year, not the 3-year average),
//   rank drops (= sales) in that season, today's used competition, and Amazon itself in stock (caps the price). A second Amazon row
//   "Amazon · season high (Aug)" is priced at that season high and counts toward BUY only when the book proves it sells in season.
// v8c (2026-11-19 18:09, "textbooks have a pattern"): season month = the same months every year (best average high + sales), and
//   the used-seller count is read so it can say "list a month early" when sellers pile in at the peak. See seasonOf.
// v8d (2026-11-19 18:10, "when inventory is down that means my prices will go up with less sellers"): today's used-seller count vs its
//   usual 3-year level. Half or less = low supply: Duck Hunter says the price is likely to rise, and a held book turns READY at 85% of target.
// v8e (2026-11-19 18:14, from BookMine's Keepa tutorial, "yes if you think it is more accurate"): the season price is what the book
//   actually SOLD for (used price at each sales-rank drop in the season window, 75th percentile per year), not just the highest asking
//   price; and every check shows the most he can offer and still make his minimum profit (pipeline.config hunter_min_profit).
// v17 (2026-11-24): the cloud fetches the listing photos itself when the extension sends none (see the check block).
// v19 (2026-11-28, Papa Duck "yes I like that make it happen"): the morning hold watch also says List it now when the book's season
//   ARRIVES without reaching its target (see watchHolds). Everything else about Duck Hunter is unchanged ("lets leave duck hunter as it is").
// v20 (2026-11-28, "yes that is super" / "throw out the outliers only the median range"): every check adds 🛡️ Safe (sell today),
//   🎯 Realistic (median season) and 📊 Likely range (middle half of real seasons) profit to the line under BUY/PASS (and out.plan).
//   BUY/PASS is decided exactly as before.
// v8f (2026-11-19 18:17): the season row only appears when the book proves it sells in that season, and only a proven store can be
//   the headline "Best profit" (a PASS showed "Best profit $55.67" from a season price with 0 sales).
// v8b (2026-11-19 18:00, "track when i buy them and watch the real prices weekly to let me know when to list them. I will not list them
//   until the prices reaches the good time for profit"): every Duck Hunter "bought" goes into hunter.holds with its target (the season
//   high). POST {action:"watch"} (cron weekly + Launch Pad "Check now") reads today's Amazon used price for every book on hold; at 95% of
//   the target it turns READY ("List now") on the Launch Pad card 🦆 Holding for the season.
// SAFETY: reads only. Writes: hunter.checks (a log) and, on "bought", the Scout Buys row (same as the Scout app's Bought button).
import postgres from "npm:postgres@3.4.4";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type, x-station-pass" };
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const SCOUT = "https://gdwxwiwckxthwcsrgywh.supabase.co/functions/v1/scout";
const r2 = (n: number) => Math.round(n * 100) / 100;
const digits = (s: string) => String(s || "").replace(/[^0-9Xx]/g, "").toUpperCase();

function isbn10to13(s: string) {
  const d = digits(s); if (d.length !== 10) return d;
  const b = "978" + d.slice(0, 9); let t = 0;
  for (let i = 0; i < 12; i++) t += Number(b[i]) * (i % 2 ? 3 : 1);
  return b + ((10 - (t % 10)) % 10);
}
function isbn13to10(s: string) {
  const d = digits(s); if (d.length !== 13 || !d.startsWith("978")) return "";
  const b = d.slice(3, 12); let t = 0;
  for (let i = 0; i < 9; i++) t += Number(b[i]) * (10 - i);
  const c = (11 - (t % 11)) % 11; return b + (c === 10 ? "X" : String(c));
}
function validIsbn(s: string) {
  const d = digits(s);
  if (d.length === 13 && /^97[89]/.test(d)) { let t = 0; for (let i = 0; i < 12; i++) t += Number(d[i]) * (i % 2 ? 3 : 1); return (10 - (t % 10)) % 10 === Number(d[12]); }
  if (d.length === 10) { let t = 0; for (let i = 0; i < 10; i++) t += (d[i] === "X" ? 10 : Number(d[i])) * (10 - i); return t % 11 === 0; }
  return false;
}

// Keepa: product (with a year of used price + sales rank for the chart); search by title when the listing has no ISBN
async function keepa(key: string, q: { code?: string; term?: string }) {
  const u = q.code
    ? `https://api.keepa.com/product?key=${encodeURIComponent(key)}&domain=1&code=${q.code}&stats=365&history=1&days=1095`
    : `https://api.keepa.com/search?key=${encodeURIComponent(key)}&domain=1&type=product&term=${encodeURIComponent(q.term || "")}&page=0&stats=365&history=1&days=1095`;
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await fetch(u, { signal: ctl.signal }); const j = await r.json(); const ps: any[] = j.products || [];
    if (!q.code) return ps[0] || null;
    // v32c (RTI Model 9781412962957 matched B01K9SEER2, a stray listing with no sales rank in 3 years, while the real book is
    //   1412962951): an ISBN can map to several Amazon products - take the ISBN-10 one, else the one with the most rank history,
    //   and look the ISBN-10 up directly when Keepa didn't return it.
    const i10 = isbn13to10(q.code);
    const pts = (p: any) => (Array.isArray(p?.csv?.[3]) ? p.csv[3].length : 0);
    let best = ps.find((p) => i10 && p.asin === i10) || [...ps].sort((x, y) => pts(y) - pts(x))[0] || null;
    if (i10 && (!best || best.asin !== i10)) {
      const r2x = await fetch(`https://api.keepa.com/product?key=${encodeURIComponent(key)}&domain=1&asin=${i10}&stats=365&history=1&days=1095`, { signal: ctl.signal }).catch(() => null);
      const j2 = r2x ? await r2x.json().catch(() => ({})) : {}; const p2 = (j2.products || [])[0];
      if (p2 && (pts(p2) > pts(best) || !best)) best = p2;
    }
    return best;
  }
  catch (_) { return null; } finally { clearTimeout(t); }
}
const KMIN = 21564000;   // Keepa minutes -> unix minutes
function mid3(pts: (number | null)[]) {
  const v = pts.filter((x): x is number => x != null && x > 0).sort((a, b) => a - b);
  if (!v.length) return null;
  return { median: r2(v[Math.floor(v.length / 2)]), low: r2(v[0]), high: r2(v[v.length - 1]) };
}
function series(csv: any, cents: boolean) {
  if (!Array.isArray(csv) || csv.length < 2) return [];
  const cut = Date.now() / 60000 - 1095 * 1440, out: [number, number][] = [];
  let last: number | null = null;
  for (let i = 0; i + 1 < csv.length; i += 2) {
    const tm = csv[i] + KMIN, v = csv[i + 1];
    if (tm < cut) { last = v; continue; }
    out.push([tm, v > 0 ? (cents ? v / 100 : v) : null]);   // v32: -1 (none offered / sold out) is a gap, not the old price carried on
  }
  if (last != null) out.unshift([cut, last > 0 ? (cents ? last / 100 : last) : null]);
  // 78 points, one every 2 weeks (last value in each)
  const pts: (number | null)[] = [];
  for (let w = 0; w < 78; w++) {
    const end = cut + (w + 1) * 14 * 1440; let v: number | null = null;
    for (const [tm, x] of out) { if (tm <= end) v = x; else break; }
    pts.push(v);
  }
  return pts;
}

// ---------- v8 season analysis (the 3-year Keepa graph, read the way a professional Keepa seller reads it) ----------
const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
function rankDropsByMonth(csv: any) {
  // a sale shows on Keepa as the sales rank dropping (getting better). Count drops of 5%+ per calendar month, last 3 years.
  const by = new Array(12).fill(0); let total = 0;
  if (!Array.isArray(csv) || csv.length < 4) return { by, total };
  const cut = Date.now() / 60000 - 1095 * 1440; let prev: number | null = null;
  for (let i = 0; i + 1 < csv.length; i += 2) {
    const tm = csv[i] + KMIN, v = csv[i + 1];
    if (!(v > 0)) continue;
    if (prev != null && tm >= cut && v <= prev * 0.95) { by[new Date(tm * 60000).getUTCMonth()]++; total++; }
    prev = v;
  }
  return { by, total };
}
// v32: days since Amazon/Keepa last gave a sales rank (null = rank is current). Rank going dark = Keepa writes -1 then nothing.
function rankStaleDays(csv: any) {
  if (!Array.isArray(csv) || csv.length < 2) return null;
  const nowM = Date.now() / 60000; let lastPos: number | null = null, endsDark = false;
  for (let i = 0; i + 1 < csv.length; i += 2) { if (csv[i + 1] > 0) { lastPos = csv[i] + KMIN; endsDark = false; } else endsDark = true; }
  if (lastPos == null) return null;
  const d = Math.round((nowM - lastPos) / 1440);
  return endsDark || d >= 60 ? d : null;
}
// v8c (2026-11-19 18:09, "textbooks have a pattern"): the season is picked the way textbooks actually sell - the SAME months every year
//   (Aug-Sep fall rush, Jan spring rush). Every month is scored by its average high across the 3 years AND the sales in it; the best
//   month wins, then each year's high is taken from that same window (month before to month after). Also reads the used-seller count
//   line (Keepa COUNT_USED): if sellers pile in at the peak, it says to list a few weeks BEFORE the season.
// v8e (2026-11-19 18:14, BookMine's Keepa method, "yes if you think it is more accurate"): every sales-rank drop is a sale, and the
//   used price at that moment is about what it SOLD for. soldPoints() pairs each drop with the used price (incl. shipping) at that time.
function soldPoints(rankCsv: any, priceCsv: any, cents: boolean, addShip = 0) {
  const out: { t: number; m: number; v: number }[] = [];
  if (!Array.isArray(rankCsv) || !Array.isArray(priceCsv) || priceCsv.length < 2) return out;
  const cut = Date.now() / 60000 - 1095 * 1440;
  const pr: [number, number][] = [];
  for (let i = 0; i + 1 < priceCsv.length; i += 2) pr.push([priceCsv[i] + KMIN, priceCsv[i + 1]]);
  let prev: number | null = null, j = 0, cur = -1;
  for (let i = 0; i + 1 < rankCsv.length; i += 2) {
    const tm = rankCsv[i] + KMIN, v = rankCsv[i + 1];
    if (!(v > 0)) continue;
    while (j < pr.length && pr[j][0] <= tm) { cur = pr[j][1]; j++; }
    if (prev != null && tm >= cut && v <= prev * 0.95 && cur > 0) out.push({ t: tm, m: new Date(tm * 60000).getUTCMonth(), v: r2((cents ? cur / 100 : cur) + addShip) });
    prev = v;
  }
  return out;
}
// v32: stretches of 7+ days with NO used offer on Amazon (Keepa USED csv[2] = -1) in the last 3 years. For each: its months, the rank
//   drops inside it (sales happening anyway, at new prices) and the 3rd-party NEW price (csv[1]) and Amazon's own price (csv[0]) then.
function soldOutGaps(p: any) {
  const used = p?.csv?.[2];
  if (!Array.isArray(used) || used.length < 4) return [];
  const cut = Date.now() / 60000 - 1095 * 1440, nowM = Date.now() / 60000;
  const pick = (csv: any, a: number, b: number) => { const v: number[] = []; let lastV = -1;
    if (Array.isArray(csv)) for (let i = 0; i + 1 < csv.length; i += 2) { const tm = csv[i] + KMIN; if (tm <= a) { lastV = csv[i + 1]; continue; } if (tm > b) break; if (csv[i + 1] > 0) v.push(csv[i + 1]); }
    if (lastV > 0) v.push(lastV); v.sort((x, y) => x - y); return v.length ? v[Math.floor(v.length / 2)] / 100 : null; };
  const drops = (a: number, b: number) => { let n = 0, prev: number | null = null; const r = p?.csv?.[3];
    if (Array.isArray(r)) for (let i = 0; i + 1 < r.length; i += 2) { const tm = r[i] + KMIN, v = r[i + 1]; if (!(v > 0)) continue; if (prev != null && tm > a && tm <= b && v <= prev * 0.95) n++; prev = v; }
    return n; };
  const out: { from: number; to: number; days: number; months: string[]; sales: number; new3p: number | null; amazon: number | null }[] = [];
  let start: number | null = null;
  const close = (end: number) => {
    if (start == null) return; const a = Math.max(start, cut), b = Math.min(end, nowM);
    if (b - a >= 7 * 1440) { const ms: string[] = []; for (let t = a; t <= b; t += 10 * 1440) { const m = MONTHS[new Date(t * 60000).getUTCMonth()]; if (!ms.includes(m)) ms.push(m); }
      out.push({ from: a, to: b, days: Math.round((b - a) / 1440), months: ms, sales: drops(a, b), new3p: pick(p.csv?.[1], a, b), amazon: pick(p.csv?.[0], a, b) }); }
    start = null; };
  for (let i = 0; i + 1 < used.length; i += 2) { const tm = used[i] + KMIN, v = used[i + 1];
    if (v === -1) { if (start == null) start = tm; } else if (start != null) close(tm); }
  if (start != null) close(nowM);
  return out.filter((g) => g.to > cut);
}
function bucketsByMonth(cutMin: number, n: number) { return Array.from({ length: n }, (_, w) => new Date((cutMin + (w + 1) * 14 * 1440) * 60000).getUTCMonth()); }
function seasonOf(p: any, price: (number | null)[]) {
  if (!p || price.length < 52) return null;
  const cutMin = Date.now() / 60000 - 1095 * 1440;
  const mon = bucketsByMonth(cutMin, price.length);
  const d = rankDropsByMonth(p.csv?.[3]);
  const win = (m: number) => [(m + 11) % 12, m, (m + 1) % 12];
  // 4-week windows (2 neighbouring 2-week points, so one-day spikes don't count), each tagged with its year and month
  const w4: { y: number; m: number; v: number }[] = [];
  for (let i = 0; i + 1 < price.length; i++) {
    const a = price[i], b = price[i + 1];
    if (a != null && b != null) w4.push({ y: Math.floor((i + 1) / 26), m: mon[i + 1], v: (a + b) / 2 });
  }
  const yearsWithData = [0, 1, 2].filter((y) => price.slice(y * 26, y * 26 + 26).filter((x) => x != null).length >= 10);
  if (yearsWithData.length < 2) return null;
  const highIn = (y: number, ms: number[]) => { let h = 0; for (const x of w4) if (x.y === y && ms.includes(x.m) && x.v > h) h = x.v; return h || null; };
  // score each month: average of the yearly highs in its window, nudged by how many sales happen in that window
  let bestM = -1, bestScore = -1;
  for (let m = 0; m < 12; m++) {
    const hs = yearsWithData.map((y) => highIn(y, win(m))).filter((x): x is number => x != null);
    if (hs.length < 2) continue;
    const avg = hs.reduce((t, x) => t + x, 0) / hs.length, sales = win(m).reduce((t, k) => t + d.by[k], 0);
    const score = avg * (1 + Math.min(sales, 60) / 300);          // a sales-heavy month wins a near tie on price
    if (score > bestScore) { bestScore = score; bestM = m; }
  }
  if (bestM < 0) return null;
  // each year's season price: what it actually SOLD for in that window (75th percentile of the sale prices, so one lucky sale
  // can't set it), falling back to the 4-week high when that year has fewer than 3 sales on record
  const usedCsv = Array.isArray(p.csv?.[21]) && p.csv[21].length > 2 ? p.csv[21] : p.csv?.[2];
  const sold = soldPoints(p.csv?.[3], usedCsv, true, usedCsv === p.csv?.[21] ? 0 : 3.99);
  const yearOf = (t: number) => Math.floor((t - cutMin) / (14 * 1440) / 26);
  let soldBased = 0;
  const years = yearsWithData.map((y) => {
    const v = sold.filter((x) => yearOf(x.t) === y && win(bestM).includes(x.m)).map((x) => x.v).sort((a1, b1) => a1 - b1);
    if (v.length >= 3) { soldBased++; return { y, high: v[Math.min(v.length - 1, Math.floor(v.length * 0.75))] }; }
    return { y, high: highIn(y, win(bestM)) };
  }).filter((x): x is { y: number; high: number } => x.high != null).map((x) => ({ high: r2(x.high), month: bestM }));
  if (years.length < 2) return null;
  const last = years[years.length - 1], earlier = years.slice(0, -1);
  const earlyAvg = earlier.reduce((t, y) => t + y.high, 0) / earlier.length;
  // falling = every year's high lower than the year before (new edition, more sellers), or the latest year well under the earlier ones
  const stepsDown = years.every((y, i) => i === 0 || y.high < years[i - 1].high) && last.high < years[0].high * 0.95;
  const falling = stepsDown || last.high < earlyAvg * 0.85;
  let high = falling ? last.high : r2(years.reduce((t, y) => t + y.high, 0) / years.length);
  const inSeason = win(bestM).reduce((t, m) => t + d.by[m], 0);
  // used sellers: average count in the season window vs the rest of the year (Keepa COUNT_USED, csv[12])
  const offS = series(p.csv?.[12], false);
  let inS = 0, nIn = 0, outS = 0, nOut = 0;
  offS.forEach((v, i) => { if (v == null) return; if (win(bestM).includes(mon[i])) { inS += v; nIn++; } else { outS += v; nOut++; } });
  const sellersIn = nIn ? Math.round(inS / nIn) : null, sellersOut = nOut ? Math.round(outS / nOut) : null;
  // v8d (18:10, "when inventory is down that means my prices will go up with less sellers"): sellers now vs their usual 3-year level
  const offV = offS.filter((x): x is number => x != null).sort((x, y) => x - y);
  const sellersUsual = offV.length ? offV[Math.floor(offV.length / 2)] : null;
  const sellersNow = p?.stats?.current?.[12] > 0 ? p.stats.current[12] : null;
  const sellersLastYear = offS.length >= 52 && offS[offS.length - 27] != null ? offS[offS.length - 27] : null;   // v32: same 2 weeks a year ago
  const lowStock = sellersNow != null && sellersUsual != null && sellersUsual >= 4 && sellersNow <= sellersUsual * 0.5;
  const flood = sellersIn != null && sellersOut != null && sellersOut > 0 && sellersIn >= sellersOut * 1.4 && sellersIn - sellersOut >= 3;
  // v32: sell-outs. When used copies ran out in the season window and the book still sold (rank drops at new prices), last year's
  //   buyers paid NEW prices - a used copy priced ~15% under the 3rd-party new price would have sold. Raise the season price toward that.
  const gaps = soldOutGaps(p), gIn = gaps.filter((g) => g.months.some((m) => win(bestM).map((k) => MONTHS[k]).includes(m)));
  const gSold = gIn.filter((g) => g.sales >= 1);
  const newRef = gSold.map((g) => g.new3p ?? g.amazon).filter((x): x is number => x != null && x > 0).sort((a1, b1) => a1 - b1);
  const soldOutEst = newRef.length ? r2(newRef[Math.floor(newRef.length / 2)] * 0.85) : null;
  let soldOutLift = false;
  if (soldOutEst && soldOutEst > high) { high = r2(soldOutEst); soldOutLift = true; }
  const sold_out = gaps.length ? { stretches: gaps.length, days: gaps.reduce((t, g) => t + g.days, 0), in_season: gIn.length, with_sales: gSold.length,
    months: [...new Set(gaps.flatMap((g) => g.months))], last: gaps[gaps.length - 1] ? { months: gaps[gaps.length - 1].months, days: gaps[gaps.length - 1].days,
      ended: new Date(gaps[gaps.length - 1].to * 60000).toISOString().slice(0, 10) } : null, est: soldOutEst, lifted: soldOutLift } : null;
  // Amazon itself selling new caps what a used copy can bring
  const amazonNew = p?.stats?.current?.[0] > 0 ? p.stats.current[0] / 100 : null;
  let capped = false;
  if (amazonNew && amazonNew < high) { high = r2(amazonNew); capped = true; }
  const offers = p?.stats?.current?.[12] > 0 ? p.stats.current[12] : null;
  const now = new Date().getUTCMonth(), months = (bestM - now + 12) % 12;
  const listFrom = MONTHS[(bestM + (flood ? 11 : 0)) % 12];       // flood -> list a month early, before the other sellers show up
  return { high, month: MONTHS[bestM], months_away: months, years: years.map((y) => ({ high: y.high, month: MONTHS[y.month] })),
    falling, in_season_sales: inSeason, sales_3y: d.total, amazon_new: amazonNew, capped, used_offers: offers,
    sold_based: soldBased, sold_in_season: sold.filter((x) => win(bestM).includes(x.m)).length,
    sellers_in_season: sellersIn, sellers_off_season: sellersOut, flood, list_from: listFrom, sellers_now: sellersNow, sellers_usual: sellersUsual, low_stock: lowStock,
    sellers_last_year: sellersLastYear, sold_out, rank_dark_days: rankStaleDays(p.csv?.[3]) };
}

// ---------- v8b holds: watch the real price weekly, say when to list ----------
async function watchHolds(sql: any, key: string, buyId: number | null) {
  const hs = buyId ? await sql`select * from hunter.holds where buy_id = ${buyId}` : await sql`select * from hunter.holds where status = 'holding' order by id`;
  if (!hs.length) return { ok: true, checked: 0 };
  const codes = [...new Set(hs.map((h: any) => digits(h.isbn)).filter(Boolean))] as string[];
  const prods: any[] = [];
  for (let i = 0; i < codes.length; i += 20) prods.push(...await keepaMany(key, codes.slice(i, i + 20)));
  const byCode = new Map<string, any>();
  for (const p of prods) for (const c of [...(p.eanList || []), isbnOf(p)].filter(Boolean)) byCode.set(isbn10to13(String(c)), p);
  let ready = 0;
  for (const h of hs) {
    const p = byCode.get(isbn10to13(digits(h.isbn)));
    const day = new Date().toISOString().slice(0, 10);
    if (!p) {
      await sql`update hunter.holds set checked_at = now(), status = 'ready', ready_at = coalesce(ready_at, now()),
        season = coalesce(season, '{}'::jsonb) || ${sql.json({ note: "Amazon has no price history for it - list it now (eBay)" })} where id = ${h.id}`;
      ready++; continue;
    }
    let ps = series(p.csv?.[21], true);
    if (!ps.some((x) => x != null)) ps = series(p.csv?.[2], true).map((x) => (x == null ? null : r2(x + 3.99)));
    const now = p?.stats?.current?.[21] > 0 ? r2(p.stats.current[21] / 100) : p?.stats?.current?.[2] > 0 ? r2(p.stats.current[2] / 100 + 3.99) : null;
    const sea = seasonOf(p, ps);
    const target = h.target != null ? Number(h.target) : sea?.high ?? null;     // the target set when he bought it stays
    let note = "";
    if (target == null) note = "No season pattern on Amazon - list it now";
    else if (now == null) note = `No used copies on Amazon right now - waiting for about $${target.toFixed(2)}${h.season_month || sea?.month ? " around " + (h.season_month || sea?.month) : ""}`;
    else if (now >= target * 0.95) note = `Price is up to $${now.toFixed(2)} - target was $${target.toFixed(2)}. List it now`;
    else note = `Now $${now.toFixed(2)} - waiting for about $${target.toFixed(2)}${h.season_month || sea?.month ? " around " + (h.season_month || sea?.month) : ""}`
      + (sea?.flood ? ` - sellers pile in at the peak, list in ${sea.list_from}` : "");
    // few sellers right now (half the usual or less) -> prices are climbing; ready at 85% of target instead of 95%
    const lowReady = !!sea?.low_stock && target != null && now != null && now >= target * 0.85 && now < target * 0.95;
    if (lowReady) note = `Only ${sea.sellers_now} sellers on Amazon now (usually ${sea.sellers_usual}) and the price is $${now.toFixed(2)} - list it now while supply is low`;
    else if (sea?.low_stock && target != null && now != null && now < target * 0.85) note += ` - only ${sea.sellers_now} sellers now (usually ${sea.sellers_usual}), price should climb`;
    // v19 (2026-11-28, Papa Duck "yes I like that make it happen"): the season has ARRIVED (its month, or the earlier "list in" month when
    //   sellers pile in at the peak) but the target was never reached -> still say List it now, so the book sells in its best window at the
    //   best price there is, instead of sitting through the season and waiting another year. (Back-test: season prices miss by ~30%.)
    const curMon = MONTHS[new Date().getUTCMonth()], seaMon = h.season_month || sea?.month || "";
    const seasonHere = !!seaMon && (curMon === seaMon || (!!sea?.flood && curMon === sea.list_from));
    const seasonReady = seasonHere && target != null && !(now != null && now >= target * 0.95) && !lowReady;
    if (seasonReady) note = `It's ${seaMon} - the season is here. Best Amazon price now ${now != null ? "$" + now.toFixed(2) : "unknown (no used copies)"}`
      + ` (target was $${target!.toFixed(2)}). List it now while it sells - List it now checks eBay too and uses the higher price`;
    const isReady = target == null || (now != null && now >= target * 0.95) || lowReady || seasonReady;
    if (isReady) ready++;
    const hist = [...(Array.isArray(h.history) ? h.history : []).filter((x: any) => x.d !== day), { d: day, now }].slice(-60);
    const keep = h.season?.keep ? { keep: h.season.keep } : {};     // v19: a hand-set hold ("keep") stays hand-set
    await sql`update hunter.holds set asin = coalesce(asin, ${p.asin || null}), now_price = ${now}, checked_at = now(), target = ${target},
        season_month = coalesce(season_month, ${sea?.month || null}), season = ${sql.json({ ...(sea || {}), ...keep, note })}, history = ${sql.json(hist)},
        status = case when ${isReady} and status = 'holding' then 'ready' else status end,
        ready_at = case when ${isReady} and ready_at is null then now() else ready_at end where id = ${h.id}`;
  }
  return { ok: true, checked: hs.length, ready };
}

// ---------- v7 identification helpers ----------
const STOPW = new Set(["the","and","for","with","from","into","your","this","that","edition","book","books","volume","vol","text","textbook","student","series","guide","an","a","of","to","in","on","by","ed","new"]);
const wordsOf = (t: string) => (String(t || "").toLowerCase().replace(/['’]/g, "").match(/[a-z0-9]{3,}/g) || []).filter((w) => !STOPW.has(w) && !/^\d+(st|nd|rd|th|e)$/.test(w)).map((w) => w.replace(/(ies|es|s)$/, ""));
// v28 (2026-12-21, Larson Calculus 11e): Amazon's "(MindTap Course List)" series tag diluted the match, so the seller's correct ISBN was
//   thrown out and the 12th edition ($230) was priced. Titles are also compared with the (...) parts removed.
const noParen = (t: string) => String(t || "").replace(/\([^)]*\)/g, " ");
function titleMatch(a: string, b: string): boolean {
  if (titleMatch0(a, b)) return true;
  const A = [...new Set(wordsOf(noParen(a)))], B = [...new Set(wordsOf(noParen(b)))];   // strict: most words of BOTH titles must agree
  if (!A.length || !B.length) return false;
  return A.filter((w) => B.includes(w)).length / Math.max(A.length, B.length) >= 0.6;
}
// Keepa's own "edition" field counts when the Amazon title prints no edition (the 12th ed Calculus title has none).
function kTitle(p: any): string { const t = String(p?.title || ""), e = String(p?.edition || "").trim(); return e && !edNums(t).length ? `${t} (${/edition|\bed\b/i.test(e) ? e : e + " edition"})` : t; }
function titleMatch0(a: string, b: string) {
  const A = [...new Set(wordsOf(a))], B = [...new Set(wordsOf(b))];
  if (!A.length || !B.length) return false;
  const hit = A.filter((w) => B.includes(w)).length;
  return hit >= 2 || hit / Math.min(A.length, B.length) >= 0.6;
}
// v26 (2026-12-20): ordinals up to twentieth ("Thirteenth Edition" was read as no edition, so a 13th ed matched a 5th/7th ed set), every
//   edition number on a cover counts (a 2-book set shows two), "13e" / "13 ed" forms, and a known mismatch is a hard NO, never a pick.
const ORD: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12,
  thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17, eighteenth: 18, nineteenth: 19, twentieth: 20 };
function edNums(t: string): number[] {
  const s = String(t || "").toLowerCase(), out: number[] = [];
  for (const m of s.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?\s*(?:ed\b|ed\.|edition|e\b)/g)) out.push(Number(m[1]));
  for (const m of s.matchAll(/edition\s*(\d{1,2})\b/g)) out.push(Number(m[1]));
  for (const m of s.matchAll(/\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth)\s+(?:ed\b|ed\.|edition)/g)) out.push(ORD[m[1]]);
  return [...new Set(out.filter((n) => n > 0 && n < 60))];
}
function edNum(t: string): number | null { const a = edNums(t); return a.length ? a[0] : null; }
function editionOk(coverEd: string, amzTitle: string) { const a = edNums(coverEd), b = edNums(amzTitle); return !a.length || !b.length || b.some((n) => a.includes(n)); }
async function keepaSearch(key: string, term: string): Promise<any[]> {
  try {
    const r = await fetch(`https://api.keepa.com/search?key=${encodeURIComponent(key)}&domain=1&type=product&term=${encodeURIComponent(term)}&page=0&stats=365&history=1&days=1095`, { signal: AbortSignal.timeout(20000) });
    return ((await r.json()).products || []).slice(0, 10);
  } catch (_) { return []; }
}
// v7c (2026-11-17 21:05): author check is 3-way: true = same author/editor, false = a DIFFERENT person, null = Amazon doesn't say.
//   Keepa search often leaves author blank (Shafer-Landau's "Ethical Theory" 2nd ed. had none), so candidates are re-read with the
//   product call, which lists contributors (editors too).
function authorHit(p: any, author: string): boolean | null {
  const aw = wordsOf(author).filter((w) => w.length >= 4);
  if (!aw.length) return null;
  const names = [p.author || "", ...((p.contributors || []) as any[]).map((c: any) => (Array.isArray(c) ? c[0] : String(c || "")))].join(" ");
  if (aw.some((w) => wordsOf(names + " " + (p.title || "")).includes(w))) return true;
  return wordsOf(names).length ? false : null;
}
const isbnOf = (p: any) => (p?.eanList || []).map(String).find((x: string) => validIsbn(x)) || (validIsbn(p?.asin) ? String(p.asin) : "");
const peopleOf = (p: any) => wordsOf([p.author || "", ...((p.contributors || []) as any[]).map((c: any) => (Array.isArray(c) ? c[0] : ""))].join(" ")).sort().slice(0, 3).join(" ");
async function keepaMany(key: string, codes: string[]): Promise<any[]> {
  if (!codes.length) return [];
  try {
    const r = await fetch(`https://api.keepa.com/product?key=${encodeURIComponent(key)}&domain=1&code=${codes.join(",")}&stats=365&history=1&days=1095`, { signal: AbortSignal.timeout(20000) });
    return (await r.json()).products || [];
  } catch (_) { return []; }
}
// title-matching books with an ISBN from a Keepa search, re-read in full (contributors + 3-year history)
async function candidates(key: string, prods: any[], cover: any) {
  const c = prods.filter((p) => p?.title && isbnOf(p) && titleMatch(cover.title, p.title)).slice(0, 6);
  const full = await keepaMany(key, c.map((p) => isbnOf(p)));
  return full.length ? full : c;
}
function bestProduct(prods: any[], cover: any) {
  let c = prods.filter((p) => p?.title && isbnOf(p) && titleMatch(cover.title, p.title) && (!cover.edition || editionOk(cover.edition, kTitle(p))));   // v26: wrong edition never wins
  if (cover.author) c = c.filter((p) => authorHit(p, cover.author) !== false);      // a book by someone else can never win
  else if (new Set(c.map(peopleOf).filter(Boolean)).size > 1) return null;           // same title, different authors, no author to tell them apart
  const cw = [...new Set(wordsOf(cover.title))];
  let best: any = null, bestScore = -1;
  for (const p of c) {
    const pw = wordsOf(p.title);
    let s = cw.filter((w) => pw.includes(w)).length;
    if (cw.length && cw.every((w) => pw.includes(w))) s += 4;                         // every word of the cover title is in it
    if (cover.author && authorHit(p, cover.author) === true) s += 2;
    if (cover.edition) { if (edNums(cover.edition).length && edNums(kTitle(p)).length && editionOk(cover.edition, kTitle(p))) s += 3; }
    if (cover.format && p.binding && String(p.binding).toLowerCase().includes(String(cover.format).toLowerCase().slice(0, 4))) s += 1;
    if (s > bestScore) { bestScore = s; best = p; }
  }
  return bestScore >= 1 ? best : null;
}
async function readCover(model: string, shots: { data: string; mt: string }[], seller: any) {
  const prompt = `These ${shots.length} photo(s) are from ONE used-book listing on Vinted (cover, back, spine, barcode or copyright page).
Identify the book from what the PHOTOS show. The seller typed this (it can be WRONG - use it only as a hint, never copy it as a fact):
title: ${seller.title}\nauthor: ${seller.author}\nISBN typed: ${seller.isbn}\ndescription: ${seller.desc}

Rules:
- isbn_seen: the ISBN exactly as printed in a photo (barcode text "ISBN 978-..." or copyright page). Copy every digit carefully. If any digit is blurry, cut off or covered, leave it "" and set isbn_clear false. Never use the seller's typed ISBN here.
- author: the author/editor shown in the photos. If the photos don't show one, use the author/editor named in the seller's description ONLY if it fits this book, and set author_from_seller true.
- edition: e.g. "5th edition" only if the photos show it.
- is_book: false if this is not a book.
- tgatb: true only if it is The Good and the Beautiful / Jenny Phillips material.
- custom: true only if a photo shows "Custom Edition", "Custom Publishing", "Compiled by", "Taken from", a college/university course name printed as part of the cover, or an ISBN beginning 0-536 / 978-0-536 (Pearson Custom).
- loose_leaf: true if a photo shows "Loose-Leaf Edition" / "Loose Leaf Version" / "Binder Ready", or the pages are hole-punched / in a ring binder instead of bound.
- sealed: true only if the book is visibly still shrink-wrapped / sealed in the publisher's plastic.
- international: true only if a photo shows "International Edition", "Global Edition", "International Student Edition"/"ISE", an Indian/Asian/Eastern Economy edition, or "Not for sale in the USA" / "Authorized for sale only in".
Answer ONLY JSON: {"is_book":true,"title":"","author":"","author_from_seller":false,"edition":"","year":"","format":"Paperback | Hardcover | Spiral | Other","isbn_seen":"","isbn_clear":true,"tgatb":false,"international":false,"custom":false,"loose_leaf":false,"sealed":false,"confidence":"high | medium | low"}`;
  for (let a = 1; a <= 2; a++) {
    const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", signal: AbortSignal.timeout(45000),
      headers: { "x-api-key": Deno.env.get("ANTHROPIC_API_KEY")!, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model, max_tokens: 600, messages: [{ role: "user", content: [
        ...shots.map((x) => ({ type: "image", source: { type: "base64", media_type: x.mt, data: x.data } })), { type: "text", text: prompt }] }] }) });
    const j = await r.json().catch(() => ({}));
    if (r.ok) {
      const raw = (j.content || []).filter((x: any) => x.type === "text").map((x: any) => x.text).join("").replace(/```json|```/g, "");
      try { return JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)); } catch (_) { continue; }
    }
    if (r.status === 429 || r.status >= 500) { await new Promise((z) => setTimeout(z, 2500 * a)); continue; }
    break;
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
  const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { max: 1, prepare: false });
  try {
    const pass = String(req.headers.get("x-station-pass") || "");
    const [cfg] = await sql`select value from pipeline.config where key = 'station_passcode'`;
    const [pc] = await sql`select value from pipeline.config where key = 'sorter_pins'`;
    let pins: Record<string, string> = {}; try { pins = JSON.parse(String(pc?.value || "{}")); } catch (_) { pins = {}; }
    if (!cfg || !pass || (pass !== cfg.value && !pins[pass])) return json({ ok: false, error: "bad_passcode" }, 403);
    const b = await req.json().catch(() => ({}));
    const action = String(b.action || "check");
    if (action === "ping") return json({ ok: true });
    // v30 (2026-12-21, Papa Duck "it should be able to fill in the book title from the cover picture, I dont want to type anything"):
    //   the Book Station's "No sticker? Next number" button sends the cover photo here and gets the title back. Read only - nothing saved.
    if (action === "cover_title") {
      const shots = (Array.isArray(b.images) ? b.images : []).filter((x: any) => x && typeof x.data === "string" && x.data.length > 3000 && x.data.length < 6_000_000).slice(0, 3)
        .map((x: any) => ({ data: x.data, mt: /^image\/(jpeg|png|webp)$/.test(String(x.mt)) ? String(x.mt) : "image/jpeg" }));
      if (!shots.length) return json({ ok: false, error: "no photo" });
      const [vm] = await sql`select value from pipeline.config where key = 'hunter_vision_model'`;
      const c = await readCover(String(vm?.value || "claude-sonnet-4-6"), shots, { title: "", author: "", desc: "", isbn: "" }).catch(() => null);
      if (!c || !c.title) return json({ ok: false, error: "couldn't read a title" });
      const t = [String(c.title).trim(), c.edition ? String(c.edition).trim() : ""].filter(Boolean).join(" - ");
      return json({ ok: true, title: t.slice(0, 200), author: String(c.author || ""), isbn: String(c.isbn_seen || ""), is_book: c.is_book !== false });
    }
    // ---------- v23 (2026-12-15, Papa Duck "dig deeper need a more automtiac way"): the add-on's own Vinted sweep (Rule DD) ----------
    //   sweep_config -> on/off, timing and his saved searches; sweep_seen {items:[{id,url,title,price}]} -> only the ones never seen;
    //   sweep_log {searches, listed, new_, checked, buys, note, favs:[{id,fav}]} -> one run row. The checks themselves are normal
    //   "check" calls with sweep:true and item_id, recorded below. The add-on never buys anything.
    if (action === "sweep_config") {
      const cf = await sql`select key, value from pipeline.config where key like 'hunter_sweep_%' or key in ('hunter_min_profit','hunter_max_cost')`;
      const c: Record<string, string> = {}; for (const r of cf) c[r.key] = String(r.value);
      const qs = await sql`select q from hunter.sweep_searches where on_ order by id`;
      return json({ ok: true, on: c.hunter_sweep_on === "true", every_min: Number(c.hunter_sweep_every_min) || 180, per_run: Number(c.hunter_sweep_per_run) || 6,
        price_to: Number(c.hunter_sweep_price_to) || 9, hours: c.hunter_sweep_hours || "7-22", min_profit: Number(c.hunter_min_profit) || 30,
        max_cost: Number(c.hunter_max_cost) || 15, searches: qs.map((r: any) => r.q) });
    }
    if (action === "sweep_seen") {
      const items = (Array.isArray(b.items) ? b.items : []).slice(0, 400).map((x: any) => ({ id: String(x.id || "").replace(/\D/g, ""), url: String(x.url || "").split("?")[0].slice(0, 400),
        title: String(x.title || "").slice(0, 250), price: Number(x.price) || null })).filter((x: any) => x.id);
      const fresh: any[] = [];
      for (const x of items) {
        const r = await sql`insert into hunter.sweep_seen (item_id, url, title, price) values (${x.id}, ${x.url}, ${x.title}, ${x.price}) on conflict (item_id) do nothing returning item_id`;
        if (r.length) fresh.push(x);
      }
      return json({ ok: true, fresh });
    }
    if (action === "sweep_log") {
      for (const f of (Array.isArray(b.favs) ? b.favs : [])) await sql`update hunter.sweep_finds set fav = ${!!f.fav} where item_id = ${String(f.id || "")}`;
      await sql`insert into hunter.sweep_runs (searches, listed, new_, checked, buys, note) values (${Number(b.searches) || 0}, ${Number(b.listed) || 0}, ${Number(b.new_) || 0},
        ${Number(b.checked) || 0}, ${Number(b.buys) || 0}, ${String(b.note || "").slice(0, 500)})`;
      return json({ ok: true });
    }
    const [sp] = await sql`select value from backup.config where key = 'scout_pin'`;
    const scout = (body: any) => fetch(SCOUT, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pin: sp?.value, ...body }) })
      .then((r) => r.json());

    const key0 = String((await sql`select value from backup.config where key = 'keepa_key'`)[0]?.value || "");
    if (action === "bought") {
      const ident = { isbn: digits(b.isbn), title: String(b.title || "").slice(0, 250), author: String(b.author || ""), format: String(b.format || "") };
      const r = await scout({ action: "bought", ident, cost: b.cost, list: b.list, store: "Vinted",
        notes: [`Duck Hunter${b.best ? " · best store: " + b.best : ""}`, b.url ? String(b.url).split("?")[0] : ""].filter(Boolean).join(" · ") });
      if (r.ok && r.id) {
        const [c] = ident.isbn ? await sql`select result from hunter.checks where isbn = ${ident.isbn} and at > now() - interval '2 days' order by at desc limit 1` : [];
        const sea = c?.result?.chart?.season || null;
        await sql`insert into hunter.holds (buy_id, isbn, asin, title, cost, target, season_month, best_store, season)
          values (${r.id}, ${ident.isbn || null}, ${c?.result?.amazon?.asin || null}, ${ident.title}, ${Number(b.cost) || 0}, ${sea?.high ?? null},
                  ${sea?.month ?? null}, ${b.best || null}, ${sea ? sql.json(sea) : null}) on conflict (buy_id) do nothing`;
        if (key0) await watchHolds(sql, key0, r.id);
      }
      return json({ ok: !!r.ok, id: r.id, airtable: r.airtable, error: r.error });
    }
    if (action === "watch") return json(await watchHolds(sql, key0, null));

    // ---------- check ----------
    const price = Number(b.price) || 0, ship = Number(b.ship) || 0, cost = r2(price + ship);
    const title = String(b.title || "").trim(), author = String(b.author || "").trim();
    let isbn = validIsbn(b.isbn) ? isbn10to13(String(b.isbn)) : "";
    const [kk] = await sql`select value from backup.config where key = 'keepa_key'`;
    const key = String(kk?.value || "");

    // ---------- v7 (2026-11-17 20:46, "dig deeper I need this to be a more higher accuracy"): ACCURACY FIRST ----------
    // The seller's typed ISBN is never trusted on its own. Every check reads the listing photos (cover, back, barcode, copyright page)
    // with a strong vision model, then picks the ISBN in this order:
    //   1) an ISBN read clearly from the photos (barcode / copyright page)        -> "photo-isbn"
    //   2) the seller's ISBN, only if its book matches the cover (title + edition) -> "seller-isbn-confirmed"
    //   3) Amazon search by the cover's title + author (+ edition)                 -> "cover-title" (flagged: check the edition)
    //   4) nothing found                                                           -> "title-only" (flagged)
    // No photos at all -> the seller's ISBN, marked "seller-isbn-unchecked".
    const sent = (Array.isArray(b.images) ? b.images : []).filter((x: any) => x && typeof x.data === "string" && x.data.length > 3000 && x.data.length < 6_000_000).slice(0, 4)
      .map((x: any) => ({ data: x.data, mt: /^image\/(jpeg|png|webp)$/.test(String(x.mt)) ? String(x.mt) : "image/jpeg" }));
    // v17 (2026-11-24, Papa Duck "it should have been able to see the picture?" / "I thought we had fixed this?"): since 11/17 the
    //   extension's in-tab photo copy comes back empty (0 photos read on every check), so the cloud now fetches the listing photo
    //   links itself (b.photos, Vinted's image servers only) whenever no photo data arrived.
    let photoSrc = sent.length ? "extension" : "";
    if (!sent.length && Array.isArray(b.photos)) {
      const urls = (b.photos as any[]).map(String).filter((u) => /^https:\/\/[a-z0-9.-]*vinted\.(net|com)\//i.test(u)).slice(0, 4);
      const got = await Promise.all(urls.map(async (u) => {
        try {
          const r = await fetch(u, { signal: AbortSignal.timeout(15000), headers: { "User-Agent": "Mozilla/5.0", Accept: "image/avif,image/webp,image/jpeg,*/*" } });
          if (!r.ok) return null;
          const ct = (r.headers.get("content-type") || "image/jpeg").split(";")[0].trim();
          if (!/^image\/(jpeg|png|webp)$/.test(ct)) return null;
          const bytes = new Uint8Array(await r.arrayBuffer());
          if (bytes.length < 3000 || bytes.length > 4_500_000) return null;
          let bin = ""; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
          return { data: btoa(bin), mt: ct };
        } catch (_) { return null; }
      }));
      for (const g of got) if (g) sent.push(g);
      if (sent.length) photoSrc = "cloud";
    }
    const listIsbn = isbn;
    let method = "", idNote = "", cover: any = null, kpFound: any = null;
    if (sent.length) {
      const [vm] = await sql`select value from pipeline.config where key = 'hunter_vision_model'`;
      cover = await readCover(String(vm?.value || "claude-sonnet-4-6"), sent, { title, author, desc: String(b.desc || "").slice(0, 1500), isbn: String(b.isbn || "") }).catch(() => null);
    }
    if (cover && cover.is_book === false) {
      return json({ ok: false, error: "The photos don't look like a book - use Fix it if it is one" });
    }
    if (cover?.title) {
      let photoIsbn = validIsbn(cover.isbn_seen) && cover.isbn_clear !== false ? isbn10to13(cover.isbn_seen) : "";
      // v27 (2026-12-21, Papa Duck PD Lilley "Pharmacology and the Nursing Process"): a barcode from ANOTHER book in the photo
      //   (Rutherford's Vascular Surgery, $130) overrode the seller's correct ISBN -> fake $150 BUY. A photo ISBN is used only when its
      //   Amazon title matches the cover; otherwise it is dropped and the seller's ISBN is checked the normal way.
      let photoNote = "";
      if (photoIsbn && key) {
        const kpP = await keepa(key, { code: photoIsbn });
        if (kpP?.title && !titleMatch(cover.title, kpP.title)) {
          photoNote = `A barcode in the photos (${photoIsbn}) is "${String(kpP.title).slice(0, 60)}" - not this book, ignored`;
          photoIsbn = "";
        } else if (kpP?.title && editionOk(cover.edition || "", kTitle(kpP))) kpFound = kpP;
      }
      if (photoIsbn) {
        isbn = photoIsbn; method = listIsbn && listIsbn !== photoIsbn ? "photo-isbn-over-seller" : "photo-isbn";
      } else if (listIsbn && key) {
        const kpL = await keepa(key, { code: listIsbn });
        const ok = kpL?.title && titleMatch(cover.title, kpL.title) && editionOk(cover.edition, kTitle(kpL));
        if (ok) { method = "seller-isbn-confirmed"; kpFound = kpL; }
        else { isbn = ""; idNote = kpL?.title ? `The seller's ISBN is "${String(kpL.title).slice(0, 70)}" - not this book` : "The seller's ISBN isn't on Amazon"; }
      }
      if (!isbn && key) {
        const prods = await keepaSearch(key, [cover.title, cover.author, cover.edition].filter(Boolean).join(" ").slice(0, 120));
        const pick = bestProduct(await candidates(key, prods, cover), cover);
        if (pick) { isbn = isbn10to13(isbnOf(pick)); kpFound = pick; method = "cover-title"; }
      }
      if (!isbn) method = "title-only";
      if (photoNote) idNote = photoNote + (idNote ? " · " + idNote : "");
    } else {
      method = listIsbn ? "seller-isbn-unchecked" : "title-only";
    }
    const idTitle = cover?.title || title, idAuthor = cover?.author || author;

    // same book checked in the last 6 hours: reuse the store numbers, redo the profit with this cost
    let base: any = null;
    if (isbn) {
      const [c] = await sql`select result from hunter.checks where isbn = ${isbn} and at > now() - interval '6 hours' and result ? 'stores' order by at desc limit 1`;
      if (c && c.result?.v === 9) base = c.result;   // v32c: 9 = sold-out / 3-year reading / ISBN-10 product
    }
    if (!base) {
      const [sc, kp2] = await Promise.all([
        isbn ? scout({ action: "evaluate", isbn, cost, store: "Vinted" })
             : scout({ action: "evaluate", ident: { title: idTitle, author: idAuthor, isbn: "", edition: cover?.edition || "", search: [idTitle, idAuthor].join(" "), confidence: "medium" }, cost, store: "Vinted" }),
        kpFound ? Promise.resolve(kpFound) : isbn && key ? keepa(key, { code: isbn }) : Promise.resolve(null),
      ]);
      if (sc.error) return json({ ok: false, error: "Scout: " + sc.error });
      if (sc.verdict === "RETAKE") return json({ ok: false, error: "Couldn't identify the book - type the ISBN with Fix it" });
      const id = sc.ident || {}, g = sc.grid || {}, amz = g.amazon || {}, eb = g.ebay || {}, abe = g.abe || {};
      const stores: any[] = [];
      if (eb.n > 0 && sc.list) stores.push({ store: "eBay", sells: sc.list, selling: eb.sold > 0 ? `${eb.sold} sold` : `${eb.n} listed, none sold yet`, proven: eb.sold > 0 });
      const p0 = kp2 || null;
      let priceSeries = p0 ? series(p0.csv?.[21], true) : [];
      if (!priceSeries.some((x) => x != null) && p0) priceSeries = series(p0.csv?.[2], true).map((x) => (x == null ? null : r2(x + 3.99)));
      const m3 = mid3(priceSeries);
      const drops365 = typeof p0?.stats?.salesRankDrops365 === "number" && p0.stats.salesRankDrops365 >= 0 ? p0.stats.salesRankDrops365 : null;
      const kNow = p0?.stats?.current?.[21] > 0 ? p0.stats.current[21] / 100 : p0?.stats?.current?.[2] > 0 ? p0.stats.current[2] / 100 + 3.99 : 0;
      const amzNow = amz.used_bb || amz.used_low || r2(kNow) || 0;
      const amzSafe = amzNow && m3 ? Math.min(amzNow, m3.median) : amzNow;
      const darkDays = p0 ? rankStaleDays(p0.csv?.[3]) : null;   // v32
      if (amzSafe) stores.push({ store: "Amazon", sells: r2(amzSafe), now: amzNow, median3: m3?.median ?? null,
        selling: (drops365 != null ? `${drops365} sales / year` : amz.sales90 != null ? `${amz.sales90} / 90 days` : "no sales data")
          + (darkDays != null ? ` · Amazon stopped showing a sales rank ${darkDays} days ago - recent sales unknown, not zero` : ""),
        proven: drops365 != null ? drops365 >= 4 : (amz.sales90 || 0) >= 3 });
      // v8: the season-high row (only when the graph proves it sells in that season)
      const sea = seasonOf(p0, priceSeries);
      // v8f (18:17, his screenshot: "season high $108.87, 0 sales around Mar" shown as Best profit $55.67): the season row only shows
      //   when the book really sells in that season - a season price nobody paid is not a price
      // v32: when Amazon's rank went dark, the last 12 months undercount - trust 4+ season sales across the 3 years instead
      const sellsIn = !!sea && sea.in_season_sales >= 2 && (drops365 == null || drops365 >= 4 || (darkDays != null && sea.in_season_sales >= 4));
      if (sea && sellsIn && sea.high > (amzSafe || 0) + 0.5) {
        stores.push({ store: `Amazon · season ${sea.sold_based ? "sold price" : "high"} (${sea.month})`, sells: sea.high, season: sea,
          selling: `${sea.in_season_sales} sales around ${sea.month} in 3 yrs` + (sea.months_away ? ` · hold ~${sea.months_away} mo` : " · in season now")
            + (sea.falling ? " · highs falling, using latest year" : "") + (sea.capped ? " · capped at Amazon's own price" : "")
            + (sea.flood ? ` · sellers pile in at the peak (${sea.sellers_off_season}→${sea.sellers_in_season}) - list in ${sea.list_from}` : "")
            + (sea.low_stock ? ` · only ${sea.sellers_now} sellers now (usually ${sea.sellers_usual}) - price likely to rise` : "")
            + (sea.sold_out && sea.sold_out.with_sales ? ` · 🔥 SOLD OUT on Amazon in season ${sea.sold_out.with_sales}x (no used copies, still selling at new prices)`
                + (sea.sold_out.lifted ? ` - season price set near new ($${sea.sold_out.est?.toFixed(2)})` : "") : "")
            + (sea.sellers_now != null && sea.sellers_last_year != null && sea.sellers_now >= sea.sellers_last_year * 1.5 && sea.sellers_now - sea.sellers_last_year >= 4
                ? ` · ⚠️ ${sea.sellers_now} used sellers now vs ${sea.sellers_last_year} this time last year - price may not climb` : "")
            + (darkDays != null ? ` · rank went dark ${darkDays} days ago - using older seasons` : ""),
          proven: sellsIn });
      }
      if (abe.n > 0) stores.push({ store: "AbeBooks", sells: abe.avg, selling: `${abe.n} ${abe.n === 1 ? "copy" : "copies"} listed`, proven: false });
      // v32b (Papa Duck 12/29 "it has to look at the 3 year trend", RTI Model: no used copy on Amazon today + rank gone dark = "No proof it
      //   sells" although the 3-year graph shows sales): when Amazon has no used price today or its rank went dark, add an Amazon row from
      //   what it actually SOLD for across the 3 years (used price at each rank drop). Counts as proof only with 4+ sales, the latest within
      //   18 months, and a price that is believable (capped at the new price; not more than 2.5x eBay/AbeBooks - sold-out listings are
      //   often parked at silly prices like $260-$2,000).
      if (p0 && (!amzSafe || darkDays != null)) {
        const uc = Array.isArray(p0.csv?.[21]) && p0.csv[21].length > 2 ? p0.csv[21] : p0.csv?.[2];
        const sp = soldPoints(p0.csv?.[3], uc, true, uc === p0.csv?.[21] ? 0 : 3.99);
        if (sp.length) {
          const vs = sp.map((x) => x.v).sort((a1, b1) => a1 - b1), med = vs[Math.floor(vs.length / 2)];
          const newNow = [p0.stats?.current?.[1], p0.stats?.current?.[0]].filter((x: any) => x > 0).map((x: number) => x / 100);
          const capNew = newNow.length ? Math.min(...newNow) : null;
          const others = stores.filter((x: any) => x.store === "eBay" || x.store === "AbeBooks").map((x: any) => x.sells).filter((x: number) => x > 0);
          const ref = others.length ? Math.max(...others) : null;
          const sells = r2(capNew ? Math.min(med, capNew) : med);
          const lastSale = Math.max(...sp.map((x) => x.t)), monthsAgo = Math.round((Date.now() / 60000 - lastSale) / 1440 / 30);
          const silly = ref != null && sells > ref * 2.5;
          const proven3 = sp.length >= 4 && monthsAgo <= 18 && !silly;
          stores.push({ store: "Amazon · 3-yr sold", sells: silly && ref ? r2(ref) : sells,
            selling: `${sp.length} sales in 3 yrs · last ~${monthsAgo} mo ago` + (!amzSafe ? " · no used copy on Amazon now (sold out)" : "")
              + (darkDays != null ? ` · rank dark ${darkDays} days` : "") + (silly ? ` · Amazon prices look parked ($${sells.toFixed(2)}) - using $${ref!.toFixed(2)}` : "")
              + (sp.length < 4 ? " · too few sales to prove" : monthsAgo > 18 ? " · no sale in 18+ months" : ""),
            proven: proven3 });
        }
      }
      const p = kp2 || null;
      base = {
        ident: { title: id.title || idTitle, author: id.author || idAuthor, isbn: isbn || digits(id.isbn), format: id.format || cover?.format || "", publisher: id.publisher || "",
                 edition: cover?.edition || id.edition || "", tgatb: !!id.tgatb },
        stores, scout_verdict: sc.verdict, scout_reason: sc.reason, hard: sc.hard || [], flags: (sc.flags || []).slice(0, 6), family: sc.family || "",
        amazon: { asin: p?.asin || sc.amazon?.asin || "", rank: amz.rank || null, sales90: amz.sales90 ?? null, offers: p?.stats?.current?.[12] > 0 ? p.stats.current[12] : null,
                  title: p?.title || "", image: p?.images?.[0]?.l ? "https://m.media-amazon.com/images/I/" + p.images[0].l : p?.imagesCSV ? "https://m.media-amazon.com/images/I/" + String(p.imagesCSV).split(",")[0] : "" },
        chart: p ? { price: priceSeries, rank: series(p.csv?.[3], false), years: 3, m3, season: sea } : null, v: 9,
      };
      const asin = base.amazon.asin || isbn13to10(isbn);
      const [h] = await sql`select hunter.history(${isbn || null}, ${asin || null}) as h`;
      base.history = h.h;
      const [bd] = await sql`select buy_target, sell_target from bd.check where asin = ${asin || ""}`.catch(() => [] as any[]);
      base.bargain = bd ? { buy: Number(bd.buy_target) || null, sell: Number(bd.sell_target) || null } : null;
      if (/good and the beautiful|jenny phillips/i.test([p?.manufacturer, p?.publisher, p?.title, base.ident.title, base.ident.publisher].join(" "))) base.ident.tgatb = true;
    }
    if (cover?.tgatb) base.ident.tgatb = true;
    base.id = { method, note: idNote, cover_title: cover?.title || "", cover_edition: cover?.edition || "", seller_isbn: listIsbn || "", photos_read: sent.length, photo_src: photoSrc, photo_links: Array.isArray(b.photos) ? b.photos.length : 0 };
    base.from_photos = sent.length > 0;

    // ---------- profit per store and the call (profit = what it sells for minus his cost) ----------
    const stores = (base.stores || []).map((s: any) => ({ ...s, profit: r2(s.sells - cost) })).sort((a: any, b2: any) => b2.profit - a.profit);
    const proven = stores.filter((s: any) => s.proven);
    const best = proven[0] || null;   // v8f: only a store that PROVES it sells can be "best" - unproven rows are shown, never headlined
    if (best) best.best = true;
    const hard = [...(base.hard || [])];
    if (base.ident.tgatb && !hard.some((h: string) => /Good and the Beautiful/.test(h))) hard.unshift("🚨 The Good and the Beautiful — never list");
    // v21: international / Global TEXTBOOKS are never bought ("international books are fine just textbooks I buy"). Global / ISE / Indian /
    //   Eastern Economy are textbook-only names; any other "International Edition" / "Not for sale in the USA" counts only on a textbook.
    //   (The seller's description is not read here - "NOT the international edition" would trip it.)
    const intlTxt = [title, base.ident.title, base.ident.edition, base.amazon?.title].join(" ");
    const isText = /pearson|mcgraw|cengage|wiley|elsevier|wolters|lippincott|jones (&|and) bartlett|sage publ|macmillan learning|bedford|norton|oxford university|cambridge university|prentice|addison|thomson|brooks.?cole|south-western|delmar|mosby|saunders|f\.? ?a\.? davis|goodheart|openstax|textbook|student edition|\b\d{1,2}(st|nd|rd|th)\s+ed/i.test([intlTxt, base.ident.publisher].join(" "));
    const intlStrong = /\b(global|indian|asian|south asian|eastern economy|low[- ]price)\s+edition\b|\binternational\s+student\s+ed/i.test(intlTxt) || /\bISE\b/.test(String(title) + " " + String(base.ident.title || ""));
    const intlWord = cover?.international === true || /\binternational\s+edition\b|not for sale in the (usa|u\.s\.a?\.?|united states|us)\b|(authori[sz]ed|licensed) for sale only in/i.test(intlTxt);
    if (!hard.some((h: string) => /International/i.test(h)) && (intlStrong || (isText && intlWord))) hard.unshift("International / Global textbook — not for US resale");
    // v25 (2026-12-17) Papa Duck: "make sure the duck hunter excludes these" (PD-0487: a Vinted "Essentials of Sociology" listed with the
    //   regular ISBN arrived as a Pearson CUSTOM college edition, ISBN 0-536-...). Custom editions are always a PASS.
    const isbnAll = [b.isbn, base.ident.isbn, cover?.isbn_seen].map((x: unknown) => String(x || "").replace(/[^0-9Xx]/g, "")).join(" ");
    const customTxt = [title, base.ident.title, base.ident.edition].join(" "), descTxt = String(b.desc || "").slice(0, 1500);
    const customHit = cover?.custom === true || /(^|\s)(0536|9780536)/.test(isbnAll) ||
      /\bcustom\s+(edition|ed\.|publishing|printing)\b|\bcompiled\s+by\b|\btaken\s+from\b/i.test(customTxt) ||
      /\bcustom\s+(edition|publishing|printing)\b/i.test(descTxt);
    if (customHit && !hard.some((h: string) => /Custom/i.test(h))) hard.unshift("Custom college edition — always a pass (sells for much less than the regular edition)");
    // v31 (2026-12-28) Papa Duck: "i am not a fan of loose leafe unless brand new in plastic". Loose-leaf (from the cover read, the titles,
    //   the matched Amazon title or the seller's text) is a PASS unless it is still sealed in plastic (cover read, or the seller says so).
    const looseTxt = [title, base.ident.title, base.ident.edition, base.ident.format, base.amazon?.title].join(" ");
    const looseHit = cover?.loose_leaf === true || /\bloose[- ]?leaf\b|\bbinder[- ]ready\b|\b(3|three)[- ]hole[- ]punch/i.test(looseTxt) ||
      /\bloose[- ]?leaf\b|\bbinder[- ]ready\b/i.test(descTxt);
    const sealedHit = cover?.sealed === true ||
      /\b(sealed|shrink[- ]?wrap(ped)?|still in (the )?(plastic|shrink|wrap)|in (the )?original (plastic|shrink[- ]?wrap)|new in (plastic|shrink))\b/i.test(String(title) + " " + descTxt) &&
      !/\b(unsealed|not sealed|opened|no longer sealed|removed from (the )?(plastic|shrink))\b/i.test(String(title) + " " + descTxt);
    if (looseHit && !sealedHit && !hard.some((h: string) => /Loose-leaf/i.test(h))) hard.unshift("Loose-leaf — pass unless brand new, sealed in plastic");
    const [mp] = await sql`select value from pipeline.config where key = 'hunter_min_profit'`;
    const minP = Number(mp?.value) || 25;
    let verdict = "PASS", why = "";
    const bp = best ? best.profit : 0;
    if (hard.length) { verdict = "PASS"; why = hard[0]; }
    else if (!best) { verdict = "PASS"; why = stores.length ? "No proof it sells on eBay or Amazon" : "Not found for sale anywhere"; }
    else if (bp >= minP && best.season) { verdict = "BUY"; why = `Amazon season ${best.season.sold_based ? "sold price" : "high"}: $${best.sells.toFixed(2)} around ${best.season.month}` + (best.season.months_away ? ` - hold ~${best.season.months_away} months` : " - in season now"); }
    else if (bp >= minP) { verdict = "BUY"; why = `Sells on ${best.store}` + (best.store === "Amazon" && best.median3 ? " · 3-year price holds" : ""); }
    else { verdict = "PASS"; why = bp > 0 ? `Profit under $${minP}` : "Costs more than it sells for"; }
    // v8e: the most he can pay for the book itself (shipping on top) and still make his minimum profit on the best proven store
    const maxOffer = best && best.proven && !hard.length ? r2(best.sells - minP - ship) : null;
    if (maxOffer != null) {
      if (maxOffer <= 0) why += " · can't reach $" + minP + " profit at any price";
      else if (verdict === "PASS") why += ` · offer at most $${maxOffer.toFixed(2)} to make $${minP}`;
      else if (maxOffer < price) why += ` · offer at most $${maxOffer.toFixed(2)}`;
      else why += ` · would still work up to $${maxOffer.toFixed(2)}`;
    }
    const amzRow = stores.find((s: any) => s.store === "Amazon");
    if (amzRow && amzRow.now && amzRow.median3 && amzRow.now > amzRow.median3 * 1.3) amzRow.note = `today $${amzRow.now.toFixed(2)} is high: 3-year middle is $${amzRow.median3.toFixed(2)}`;
    // v32 (video: "the lowest price has never been below $50 ... a safer flip"): the 3-year LOW is the floor - when it is well over his cost
    //   the money is protected even if the book is slow
    const low3 = base.chart?.m3?.low;
    if (amzRow && low3 && cost > 0 && low3 >= cost * 2 && low3 - cost >= 10) amzRow.note = (amzRow.note ? amzRow.note + " · " : "") + `🛡️ never below $${low3.toFixed(2)} on Amazon in 3 years - safe floor`;
    // v20 (2026-11-28, Papa Duck "is there a way the duck hunter could give me a more realistic profit?" / "yes that is super"):
    //   three profits under the BUY/PASS line. BUY/PASS itself is NOT changed.
    //   🛡️ Safe = sell today (best proven eBay/Amazon price now; AbeBooks asking prices don't count)
    //   🎯 Realistic = today's price x the lift real seasons gave in the 169-textbook back-test (claude/papa-duck-hunter-backtest-2026-11-28.md):
    //      season 0-3 months away x1.03, 4-6 months x1.23, 7+ months x1.37 - never above the season price
    const seaRow = stores.find((s: any) => s.season);
    const nowRows = stores.filter((s: any) => !s.season && s.store !== "AbeBooks" && s.sells > 0);
    const nowPick = (nowRows.filter((s: any) => s.proven).length ? nowRows.filter((s: any) => s.proven) : nowRows).sort((a: any, b2: any) => b2.sells - a.sells)[0];
    let plan: any = null, planText = "";
    if (nowPick && !hard.length) {
      const sea = seaRow?.season || base.chart?.season || null, months = sea && typeof sea.months_away === "number" ? sea.months_away : null;
      const lift = seaRow && months != null ? (months <= 3 ? 1.03 : months <= 6 ? 1.23 : 1.37) : 1;
      const safe = r2(nowPick.sells), bestSells = seaRow ? Math.max(seaRow.sells, safe) : safe;
      const real = r2(Math.min(safe * lift, bestSells));
      plan = { safe: { sells: safe, profit: r2(safe - cost), store: nowPick.store }, realistic: { sells: real, profit: r2(real - cost), lift, months },
               best: { sells: r2(bestSells), profit: r2(bestSells - cost) } };
      const m = (x: number) => (x < 0 ? "-$" : "$") + Math.abs(x).toFixed(2);
      // v20b ("can you give me the probability gauge where you estimate it will go"): the odds come straight from the back-test - for each
      //   lead time, the 21 cut points (0%,5%..100%) of (real season sold price / price before the season) over ~157 textbooks.
      const CUTS: Record<string, number[]> = {
        near: [0.42, 0.69, 0.8, 0.85, 0.9, 0.95, 0.97, 1.0, 1.0, 1.01, 1.03, 1.07, 1.12, 1.19, 1.27, 1.38, 1.46, 1.6, 1.73, 1.82, 3.29],   // 0-3 months
        mid: [0.38, 0.65, 0.77, 0.86, 0.96, 1.0, 1.04, 1.07, 1.15, 1.2, 1.23, 1.27, 1.34, 1.44, 1.48, 1.61, 1.69, 1.76, 1.89, 2.13, 3.3],  // 4-6 months
        far: [0.34, 0.52, 0.67, 0.82, 0.92, 0.98, 1.01, 1.09, 1.17, 1.24, 1.37, 1.43, 1.48, 1.54, 1.61, 1.68, 1.73, 1.83, 1.93, 2.14, 3.31] }; // 7+ months
      const cuts = months == null ? null : CUTS[months <= 3 ? "near" : months <= 6 ? "mid" : "far"];
      // v20c (Papa Duck "throw out the outliers only the median range"): the likely range is the MIDDLE HALF of the back-test books
      //   (25th to 75th percentile = cut points 5 and 15); the top and bottom quarters are left out, and there is no separate best-case line.
      if (cuts && seaRow) {
        const lo = r2(safe * cuts[5]), hi = r2(Math.min(safe * cuts[15], Math.max(bestSells, real)));
        plan.range = { lo: { sells: lo, profit: r2(lo - cost) }, hi: { sells: hi, profit: r2(hi - cost) } };
      }
      planText = ` · 🛡️ Safe (sell today) ${m(plan.safe.profit)} · 🎯 Realistic${seaRow && months ? " (in season)" : ""} ${m(plan.realistic.profit)}`
        + (plan.range ? ` · 📊 Likely range ${m(plan.range.lo.profit)} – ${m(plan.range.hi.profit)} (middle half of real seasons)` : "");
      why += planText;
    }
    // v22 (2026-12-15, Papa Duck "I only want items that give me $30 profit or greater" / "make it on the realistic season profit so we would
    //   projected like we are doing"): a BUY now also needs the 🎯 REALISTIC profit (today's price x the back-test season lift) to reach
    //   pipeline.config hunter_min_profit (30). The most-he-can-offer number is worked from the realistic price too.
    const realMax = plan && !hard.length ? r2(plan.realistic.sells - minP - ship) : null;
    if (verdict === "BUY" && plan && plan.realistic.profit < minP) {
      verdict = "PASS";
      why = `🎯 Realistic profit $${plan.realistic.profit.toFixed(2)} is under $${minP}`
        + (realMax != null && realMax > 0 ? ` · offer at most $${realMax.toFixed(2)} to make $${minP}` : ` · can't reach $${minP} realistic profit at any price`) + planText;
    } else if (verdict === "BUY" && realMax != null) {
      why = why.replace(/ · (would still work up to \$[\d.]+|offer at most \$[\d.]+(?! to make))/, realMax < price ? ` · offer at most $${realMax.toFixed(2)}` : ` · would still work up to $${realMax.toFixed(2)}`);
    }
    // v22b (2026-12-15, Papa Duck "I dont want to pay any more than $15 for a book" -> "$15 all-in, with shipping and fees" / "yes, I agree"):
    //   a BUY must cost no more than pipeline.config hunter_max_cost all-in. The extension's price already includes Vinted's buyer
    //   protection; when the listing shows no shipping, vinted_ship_est is added.
    const [mc] = await sql`select value from pipeline.config where key = 'hunter_max_cost'`;
    const maxCost = Number(mc?.value) || 0;
    if (maxCost > 0 && verdict === "BUY") {
      const [se] = await sql`select value from pipeline.config where key = 'vinted_ship_est'`;
      const allIn = r2(cost + (ship > 0 ? 0 : Number(se?.value) || 5));
      if (allIn > maxCost) { verdict = "PASS"; why = `Costs about $${allIn.toFixed(2)} with shipping - over your $${maxCost} limit` + (ship > 0 ? "" : " (shipping estimated)") + " · " + why; }
    }
    // v29 (2026-12-21, Papa Duck "yes or asks claude"): when the book was GUESSED from the cover (the seller's ISBN didn't match, or no ISBN),
    //   a BUY becomes MAYBE - check the edition, or send it to Claude. A guess can never show as a big green BUY again (Calculus 12th ed, $214).
    if (verdict === "BUY" && (method === "cover-title" || method === "title-only")) {
      verdict = "MAYBE"; why = "Guessed from the cover - check the edition matches, or ask Claude before buying · " + why;
    }
    const out = { ok: true, ...base, verdict, why, cost, min_profit: minP, max_offer: realMax ?? maxOffer,   // v24: min_profit feeds the gauge's "your $X goal"
      best: best ? { store: best.store, profit: best.profit, sells: best.sells } : null, stores, hard, plan };
    await sql`insert into hunter.checks (url, isbn, title, cost, verdict, best_store, best_profit, result)
      values (${String(b.url || "").split("?")[0] || null}, ${base.ident.isbn || null}, ${base.ident.title || title || null}, ${cost}, ${verdict}, ${best?.store || null}, ${best?.profit ?? null}, ${sql.json(base)})`;
    if (b.sweep && b.item_id) {
      const iid = String(b.item_id).replace(/\D/g, ""), real = plan?.realistic?.profit ?? null, u = String(b.url || "").split("?")[0];
      await sql`update hunter.sweep_seen set checked_at = now(), verdict = ${verdict}, realistic = ${real}, why = ${why.slice(0, 500)} where item_id = ${iid}`;
      if (verdict === "BUY") {
        const t = String(base.ident?.title || title || "Vinted book").slice(0, 70);
        await sql`insert into hunter.sweep_finds (item_id, url, title, cost, realistic, best, why) values (${iid}, ${u}, ${t}, ${cost}, ${real}, ${best?.profit ?? null}, ${why.slice(0, 800)})
          on conflict (item_id) do nothing`;
        await sql`select pipeline.alert_add('Vinted', ${"🟢 Vinted find: " + t + " — $" + cost.toFixed(2) + ", realistic profit $" + (real ?? best?.profit ?? 0).toFixed(2)},
          ${"Duck Hunter found this on its own. " + why.slice(0, 600) + " Tap the link to look and buy it yourself - it is saved in your Vinted favorites."}, null, ${u}, 'issue', ${"vsweep:" + iid})`.catch(() => null);
      }
    }
    return json(out);
  } catch (e) {
    return json({ ok: false, error: String((e as Error)?.message || e).slice(0, 300) }, 500);
  } finally { await sql.end({ timeout: 2 }); }
});
