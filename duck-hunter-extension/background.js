// Duck Hunter - background: the only part that talks to the Papa Duck cloud (duck-hunter edge function).
const API = "https://gdwxwiwckxthwcsrgywh.supabase.co/functions/v1/duck-hunter";
const DRAFTS = "https://gdwxwiwckxthwcsrgywh.supabase.co/functions/v1/drafts-api";
chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  // v1.9 (2026-12-03) Papa Duck: running Vinted total + potential profit in the panel - read-only, same Launch Pad numbers
  if (msg && msg.type === "dhv") {
    (async () => {
      try {
        const { pdStationPass = "" } = await chrome.storage.local.get("pdStationPass");
        if (!pdStationPass) return reply({ ok: false });
        const r = await fetch(DRAFTS, { method: "POST", headers: { "content-type": "application/json", "x-station-pass": pdStationPass }, body: JSON.stringify({ q: "select pipeline.hold_board() as h" }) });
        const j = await r.json();
        const v = j && j.ok && j.rows && j.rows[0] && j.rows[0].h && j.rows[0].h.vinted;
        reply(v ? { ok: true, v } : { ok: false });
      } catch (_) { reply({ ok: false }); }
    })();
    return true;
  }
  if (!msg || msg.type !== "dh") return;
  (async () => {
    try {
      const { pdStationPass = "" } = await chrome.storage.local.get("pdStationPass");
      const r = await fetch(API, { method: "POST", headers: { "content-type": "application/json", "x-station-pass": msg.pass || pdStationPass }, body: JSON.stringify(msg.body) });
      let j = null; try { j = await r.json(); } catch (_) {}
      if (r.status === 403 || (j && j.error === "bad_passcode")) return reply({ ok: false, error: "bad_passcode" });
      if (msg.pass && j && j.ok) await chrome.storage.local.set({ pdStationPass: msg.pass });
      reply(j || { ok: false, error: "The cloud answered " + r.status });
    } catch (e) { reply({ ok: false, error: String(e && e.message || e) }); }
  })();
  return true;
});

// ======================================================================================================================
// v2.0 (2026-12-15) THE VINTED SWEEP - Rule DD. Papa Duck: "is there any way to review the website and find the best profit items
//   automatically?" ... "dig deeper need a more automtiac way" ... "lets not do auto buy, that is scarry" ... "click favorite".
// Every 30 minutes Chrome wakes this up; it runs a sweep only when one is due (cloud setting, 3 h) and inside his hours (7-22).
// A sweep: his saved searches (cloud list, newest first, price filter) in a minimized window, one page at a time, slowly ->
//   new listings only (the cloud remembers every item it has seen) -> up to N full Duck Hunter checks -> a 🟢 BUY gets ONLY its
//   ❤️ favorite heart tapped; the cloud posts the Launch Pad card and the phone notification. It NEVER buys, offers or messages.
// Click the 🦆 toolbar icon to run a sweep now.
// ======================================================================================================================
const SWEEP = "dhSweep";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const jitter = (a, b) => a + Math.floor(Math.random() * (b - a));
async function cloud(body) {
  const { pdStationPass = "" } = await chrome.storage.local.get("pdStationPass");
  if (!pdStationPass) return { ok: false, error: "no_pass" };
  try {
    const r = await fetch(API, { method: "POST", headers: { "content-type": "application/json", "x-station-pass": pdStationPass }, body: JSON.stringify(body) });
    return await r.json();
  } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
}
function arm() { chrome.alarms.create(SWEEP, { delayInMinutes: 2, periodInMinutes: 30 }); }
chrome.runtime.onInstalled.addListener(arm);
chrome.runtime.onStartup.addListener(arm);
chrome.alarms.onAlarm.addListener((a) => { if (a.name === SWEEP) sweep(false); });
if (chrome.action) chrome.action.onClicked.addListener(() => sweep(true));

function waitLoaded(tabId, ms = 45000) {
  return new Promise((done) => {
    let finished = false;
    const end = (ok) => { if (finished) return; finished = true; chrome.tabs.onUpdated.removeListener(fn); clearTimeout(t); done(ok); };
    const fn = (id, info) => { if (id === tabId && info.status === "complete") end(true); };
    const t = setTimeout(() => end(false), ms);
    chrome.tabs.onUpdated.addListener(fn);
    chrome.tabs.get(tabId, (tb) => { if (!chrome.runtime.lastError && tb && tb.status === "complete") end(true); });
  });
}
async function go(tabId, url) { await chrome.tabs.update(tabId, { url }); await sleep(800); await waitLoaded(tabId); await sleep(jitter(4000, 7000)); }
const ask = (tabId, msg) => new Promise((done) => chrome.tabs.sendMessage(tabId, msg, (r) => done(chrome.runtime.lastError ? null : r)));

// read the search results page: every listing link with its id, title text and the price shown on the card
function readSearchPage() {
  const seen = new Set(), out = [];
  for (const a of document.querySelectorAll('a[href*="/items/"]')) {
    const m = (a.href || "").match(/\/items\/(\d+)/); if (!m || seen.has(m[1])) continue; seen.add(m[1]);
    let card = a; for (let i = 0; i < 4 && card.parentElement && !/\$\s?\d/.test(card.innerText || ""); i++) card = card.parentElement;
    const txt = (a.getAttribute("title") || "") + " " + (card.innerText || "");
    const pm = txt.match(/\$\s?(\d+(?:\.\d{2})?)/);
    out.push({ id: m[1], url: a.href.split("?")[0], title: (a.getAttribute("title") || a.innerText || "").trim().slice(0, 200), price: pm ? Number(pm[1]) : null });
    if (out.length >= 40) break;
  }
  return out;
}

async function sweep(force) {
  const st = await chrome.storage.local.get(["dhSweepBusy", "dhSweepLast"]);
  if (st.dhSweepBusy && Date.now() - st.dhSweepBusy < 40 * 60e3) return;          // one at a time
  const cfg = await cloud({ action: "sweep_config" });
  if (!cfg || !cfg.ok) return;
  if (!force) {
    if (!cfg.on) return;
    const [h0, h1] = String(cfg.hours || "7-22").split("-").map(Number), hr = new Date().getHours();
    if (hr < h0 || hr >= h1) return;
    if (st.dhSweepLast && Date.now() - st.dhSweepLast < (cfg.every_min || 180) * 60e3) return;
  }
  await chrome.storage.local.set({ dhSweepBusy: Date.now() });
  // Chrome stops an idle add-on worker after ~30 s; a small call every 20 s keeps it awake for the whole sweep
  const keep = setInterval(() => { try { chrome.runtime.getPlatformInfo(() => {}); } catch (_) {} }, 20000);
  const log = { action: "sweep_log", searches: 0, listed: 0, new_: 0, checked: 0, buys: 0, note: force ? "manual" : "auto", favs: [] };
  let win = null;
  try {
    win = await chrome.windows.create({ url: "about:blank", state: "minimized", focused: false });
    const tabId = win.tabs[0].id;
    let picks = [];
    for (const q of cfg.searches || []) {
      const url = "https://www.vinted.com/catalog?search_text=" + encodeURIComponent(q) + "&order=newest_first&price_to=" + (cfg.price_to || 9) + "&currency=USD";
      await go(tabId, url);
      const [res] = await chrome.scripting.executeScript({ target: { tabId }, func: readSearchPage }).catch(() => [null]);
      const items = (res && res.result) || [];
      log.searches++; log.listed += items.length;
      if (items.length) {
        const r = await cloud({ action: "sweep_seen", items });
        const fresh = ((r && r.fresh) || []).filter((x) => x.price == null || x.price <= (cfg.price_to || 9));
        log.new_ += fresh.length; picks.push(...fresh);
      }
      await sleep(jitter(6000, 12000));
    }
    picks = picks.slice(0, cfg.per_run || 6);
    for (const x of picks) {
      await go(tabId, x.url + "?dh_sweep=1");
      const got = await ask(tabId, { type: "dh_read" });
      const L = got && got.ok && got.L;
      if (L && L.isBook !== false) {
        const r = await cloud({ action: "check", sweep: true, item_id: x.id, isbn: L.isbn, title: L.title, author: L.author, desc: L.desc || "",
          price: L.price || x.price || 0, ship: L.ship || 0, url: x.url, photos: L.photos || [] });
        log.checked++;
        if (r && r.ok && r.verdict === "BUY") {
          log.buys++;
          const f = await ask(tabId, { type: "dh_fav" });
          log.favs.push({ id: x.id, fav: !!(f && f.fav) });
        }
      }
      await sleep(jitter(12000, 25000));
    }
  } catch (e) {
    log.note += " · error: " + String(e && e.message || e).slice(0, 200);
  } finally {
    clearInterval(keep);
    if (win) try { await chrome.windows.remove(win.id); } catch (_) {}
    await chrome.storage.local.set({ dhSweepBusy: 0, dhSweepLast: Date.now() });
    await cloud(log);
  }
}
