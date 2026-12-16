// 🦆 Duck Hunter - Papa Duck's book checker on Vinted (2026-11-17).
// Papa Duck: "see if we can do that ourselves" (like BookMine Hunter) + "add sell on ebay as well ... as long as it sells somewhere".
// Reads the listing he is looking at (title, ISBN, price, shipping), asks the Papa Duck cloud, shows one clear call.
// It never buys anything. 🛒 Bought it only logs the buy in Scout Buys.
// v2.0 (2026-12-15, Papa Duck "dig deeper need a more automtiac way" / "click favorite" / "lets not do auto buy, that is scarry"):
//   the add-on sweeps his saved Vinted searches by itself (background.js). On a sweep tab (?dh_sweep=1) this script shows no panel,
//   reads the listing when asked, and taps ONLY the ❤️ favorite heart for a 🟢 BUY. Never Buy now, never Make an offer, never Message.
(() => {
  if (window.__duckHunter) return; window.__duckHunter = true;
  const SWEEP_TAB = /[?&]dh_sweep=1\b/.test(location.search);
  function favorite() {
    const bad = /buy|offer|message|checkout|pay|bundle|follow/;
    const cands = [...document.querySelectorAll('button,[role="button"]')].filter((b) => {
      const t = ((b.getAttribute("aria-label") || "") + " " + (b.getAttribute("data-testid") || "") + " " + (b.title || "")).toLowerCase();
      return /favou?rite|heart/.test(t) && !bad.test(t);
    });
    const btn = cands[0];
    if (!btn) return { fav: false, why: "no heart button found" };
    const lab = (btn.getAttribute("aria-label") || "").toLowerCase();
    if (btn.getAttribute("aria-pressed") === "true" || /remove|unfavou?rite|added/.test(lab)) return { fav: true, already: true };
    btn.click();
    return { fav: true };
  }
  chrome.runtime.onMessage.addListener((m, _s, reply) => {
    if (!m) return;   // only the add-on itself can send these (chrome.tabs.sendMessage)
    if (m.type === "dh_read") { try { reply({ ok: true, L: readListing() }); } catch (e) { reply({ ok: false, error: String(e) }); } return; }
    if (m.type === "dh_fav") { try { reply(favorite()); } catch (e) { reply({ fav: false, why: String(e) }); } return; }
  });
  const GREEN = "#1E5B43";
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const money = (n) => (n == null || isNaN(n) ? "—" : (n < 0 ? "-$" : "$") + Math.abs(Number(n)).toFixed(2));
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const held0 = (P, mon) => `<div style="font-size:11.5px">${mon && P.realistic.months ? "if you hold to " + esc(mon) : "if you sell now"}</div>`;   // v1.8
  const ask = (body, pass) => new Promise((done) => chrome.runtime.sendMessage({ type: "dh", body, pass }, (r) => done(r || { ok: false, error: "No answer" })));
  // v1.9: running Vinted total + potential profit (same numbers as the Launch Pad)
  let vTot = null, vBusy = false;
  const vLoad = (then) => { if (vBusy) return; vBusy = true; chrome.runtime.sendMessage({ type: "dhv" }, (r) => { vBusy = false; if (r && r.ok) { vTot = r.v; if (then) then(); } }); };
  const vLine = () => vTot ? `<div class="mine" style="background:#eef6f1">💰 <b>Vinted spent:</b> ${money(vTot.total)} on ${Number(vTot.n) || 0} books · 📈 <b style="color:#1d7a3e">${money(vTot.profit)}</b> potential profit<br><span style="opacity:.75">this month ${money(vTot.month_total)} → ${money(vTot.month_profit)} profit</span></div>` : "";

  // ---------- read the listing ----------
  const isbnOk = (d) => {
    d = String(d).replace(/[^0-9Xx]/g, "").toUpperCase();
    if (d.length === 13 && /^97[89]/.test(d)) { let t = 0; for (let i = 0; i < 12; i++) t += +d[i] * (i % 2 ? 3 : 1); return (10 - (t % 10)) % 10 === +d[12] ? d : ""; }
    if (d.length === 10) { let t = 0; for (let i = 0; i < 10; i++) t += (d[i] === "X" ? 10 : +d[i]) * (10 - i); return t % 11 === 0 ? d : ""; }
    return "";
  };
  function findIsbn(text) {
    const re = /(97[89](?:[\s-]?\d){10})|\b(\d(?:[\s-]?\d){8}[\s-]?[\dXx])\b/g; let m;
    while ((m = re.exec(text))) { const ok = isbnOk(m[1] || m[2]); if (ok) return ok; }
    return "";
  }
  const num = (s) => { const m = String(s || "").replace(/,/g, "").match(/(\d+(?:\.\d{1,2})?)/); return m ? Number(m[1]) : null; };
  function readListing() {
    let name = "", desc = "", price = null;
    for (const s of $$('script[type="application/ld+json"]')) {
      try { for (const j of [JSON.parse(s.textContent)].flat()) if (j && /Product/i.test(j["@type"])) {
        name = name || j.name || ""; desc = desc || j.description || "";
        const of = [j.offers].flat()[0]; if (of && of.price != null) price = price ?? Number(of.price);
      } } catch (_) {}
    }
    const meta = (p) => (document.querySelector(`meta[property="${p}"],meta[name="${p}"]`) || {}).content || "";
    name = name || meta("og:title") || (document.querySelector("h1") || {}).textContent || "";
    desc = desc || meta("og:description") || "";
    // v1.3 (2026-11-17 "it has been saying this a lot"): only THIS listing's part of the page - Vinted shows other sellers' books
    // below it ("Member's items", similar items), and their ISBNs were being picked up.
    const body = (document.body.innerText || "").split(/\n\s*(?:Member['’]s items|Similar items|You (?:may|might) also like|Related items|More from this member|People also viewed)\b/i)[0];
    const priceEl = document.querySelector('[data-testid*="item-price"]');
    if (price == null && priceEl) price = num(priceEl.textContent);
    // what he pays: the "incl. Buyer Protection" total when Vinted shows it
    const prot = body.match(/\$\s?(\d+(?:\.\d{2})?)\s*(?:\n|\s)*incl\./i);
    const total = prot ? Number(prot[1]) : null;
    const shipM = body.match(/Shipping(?:\s*from)?\s*\$\s?(\d+(?:\.\d{2})?)/i);
    const crumbs = $$('[itemtype*="BreadcrumbList"] a, nav[aria-label*="readcrumb"] a, [data-testid*="breadcrumb"] a').map((a) => a.textContent.trim()).join(" / ");
    const details = $$('[data-testid*="item-details"], [data-testid*="item-attributes"], [itemprop="description"]').map((e) => e.innerText).join("\n");
    // the listing's own ISBN row first ("ISBN  978..."), then its title / description
    const lab = body.match(/\bISBN(?:-1[03])?\b[^\S\n]*:?\s*\n?\s*([0-9Xx][0-9Xx\- ]{8,20})/i);
    const isbn = (lab && isbnOk(lab[1])) || findIsbn([name, desc, details].join("\n"));
    // v1.5: the wrong-book guard compares ONLY against this listing's own words (title, description, details) - not Vinted's menus
    const tIdx = name ? body.indexOf(name.replace(/\s*\|\s*Vinted.*$/i, "").trim().slice(0, 25)) : -1;
    const ownText = [name, desc, details, tIdx >= 0 ? body.slice(tIdx, tIdx + 3000) : ""].join(" ");
    name = name.replace(/\s*\|\s*Vinted.*$/i, "").trim();
    let title = name, author = "";
    const by = name.match(/^(.*?)\s+by\s+(.+)$/i) || name.match(/^(.*?)\s+[-–—]\s+(.+)$/);
    if (by) { title = by[1].trim(); author = by[2].trim(); }
    const isBook = !!isbn || /\bbooks?\b/i.test(crumbs) || /\b(hardcover|paperback|novel|isbn|textbook|edition)\b/i.test(name + " " + desc);
    // v1.4: this listing's photos (Vinted image servers), the ones above "Member's items" - read by the cloud when the ISBN fails
    const stopEl = [...document.querySelectorAll("h1,h2,h3,h4,span,div")].find((e) => e.children.length === 0 && /^\s*(Member['’]s items|Similar items)\s*$/i.test(e.textContent || ""));
    const photos = [...new Set([...document.querySelectorAll("img")]
      .filter((im) => /vinted\.(net|com)\//i.test(im.currentSrc || im.src || "") && !/avatar|logo|icon/i.test(im.src || "")
        && (!stopEl || (im.compareDocumentPosition(stopEl) & Node.DOCUMENT_POSITION_FOLLOWING)) && (im.naturalWidth || im.width || 0) >= 150)
      .map((im) => im.currentSrc || im.src))].slice(0, 4);
    return { title, author, isbn, ownText, photos, desc: [desc, details].join(" ").slice(0, 1500), price: total ?? price, ship: shipM ? Number(shipM[1]) : null, isBook, url: location.href.split("?")[0] };
  }

  // ---------- the panel ----------
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;top:76px;right:16px;z-index:2147483646";
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `<style>
    *{box-sizing:border-box;font-family:'Atkinson Hyperlegible',Arial,sans-serif}
    .dh{width:380px;max-height:calc(100vh - 96px);overflow:auto;background:#fff;border:2px solid ${GREEN};border-radius:16px;box-shadow:0 10px 40px rgba(0,0,0,.28);color:#222}
    .hd{position:sticky;top:0;background:${GREEN};color:#fff;padding:9px 12px;display:flex;justify-content:space-between;align-items:center;font-weight:700;font-size:16px;z-index:1}
    .hd button{background:transparent;border:0;color:#fff;font-size:18px;cursor:pointer;padding:0 4px}
    .tab{background:${GREEN};color:#fff;border:0;border-radius:24px;padding:10px 14px;font-weight:700;font-size:15px;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.3)}
    .pad{padding:10px 12px}
    .verdict{margin:10px 12px 4px;border-radius:12px;padding:10px 12px;display:flex;justify-content:space-between;align-items:center}
    .BUY{background:#dff3e4;color:#14532d}.MAYBE{background:#fff3c4;color:#713f12}.PASS{background:#fde2e1;color:#7f1d1d}
    .verdict b.v{font-size:28px}.verdict .pr{text-align:right;font-size:12px}.verdict .pr b{font-size:26px;display:block}
    .flag{background:#7f1d1d;color:#fff;padding:10px 12px;font-weight:700}
    .book{display:flex;gap:10px;padding:6px 12px;align-items:center}
    .book img{width:44px;height:62px;object-fit:cover;border-radius:3px;background:#ddd;flex:none}
    .t{font-weight:700;font-size:14.5px;line-height:1.2}.m{font-size:12px;color:#555}.ok{color:#15803d;font-weight:700}
    .where{margin:4px 12px 6px;border:1px solid #e5e5e5;border-radius:10px;overflow:hidden;font-size:13.5px}
    .wh,.wr{display:grid;grid-template-columns:1.05fr .85fr 1.3fr .8fr;padding:6px 9px;align-items:center;gap:4px}
    .wh{background:#f5f6f4;font-size:11px;color:#555}.wr{border-top:1px solid #eee}.wr b,.wh span:last-child{text-align:right}
    .wr.best{background:#dff3e4;font-weight:700}.neg{color:#b91c1c}
    .grid{display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;padding:4px 12px}
    .tile{background:#f5f6f4;border-radius:10px;padding:7px 4px;text-align:center}.tile .n{font-size:17px;font-weight:700}.tile .l{font-size:11px;color:#555}
    .tile.edit{cursor:pointer;outline:1px dashed #9bb3a3}
    .chart{margin:6px 12px;border:1px solid #e5e5e5;border-radius:10px;padding:6px 8px}.chart .l{font-size:11.5px;color:#555;display:flex;justify-content:space-between}
    .mine{margin:6px 12px;background:#fff8dc;border-radius:10px;padding:7px 9px;font-size:12.5px}
    .btns{display:grid;grid-template-columns:1.3fr 1fr;gap:8px;padding:8px 12px 10px}
    button.b{border-radius:10px;padding:10px;font-weight:700;font-size:14.5px;cursor:pointer;border:1px solid #c9d6cc;background:#eef2ef;color:${GREEN}}
    button.b1{background:${GREEN};color:#fff;border:0}
    .small{font-size:11px;color:#777;padding:0 12px 10px}
    .form{display:grid;gap:8px;padding:10px 12px}.form label{font-size:12.5px;display:grid;gap:3px}
    .form input{font-size:15px;padding:7px 8px;border:2px solid #ccc;border-radius:8px}
    .spin{padding:22px 12px;text-align:center;font-size:14px;color:#444}
    .err{padding:12px;color:#7f1d1d;font-size:13.5px}
    .gauge{margin:10px 12px 0;border:1px solid #e3e7e4;border-radius:12px;padding:10px 12px 8px}
    .gh{display:flex;justify-content:space-between;align-items:baseline;font-size:14px}
    .gb{position:relative;height:64px;margin-top:6px}
    .gb .track{position:absolute;left:0;right:0;top:26px;height:12px;border-radius:6px;background:#edf0ee}
    .gb .band{position:absolute;top:26px;height:12px;border-radius:6px;background:#a7d8b5}
    .gb .goal{position:absolute;top:14px;height:36px;border-left:2px dashed #b45309}
    .gb .gl{position:absolute;top:0;font-size:11px;color:#92400e;transform:translateX(-50%);white-space:nowrap}
    .gb .dot{position:absolute;border-radius:50%;box-sizing:border-box;transform:translateX(-50%)}
    .gb .safe{top:21px;width:22px;height:22px;background:#fff;border:3px solid #475569}
    .gb .real{top:18px;width:28px;height:28px;background:${GREEN};border:3px solid #fff;box-shadow:0 0 0 2px ${GREEN}}
    .gb .ax{position:absolute;top:48px;font-size:11px;color:#4b544e}
    .key{display:flex;gap:14px;flex-wrap:wrap;font-size:11.5px;color:#39413c}.key span{display:flex;align-items:center;gap:5px}
    .key i{display:inline-block;box-sizing:border-box}.k1{width:11px;height:11px;border-radius:50%;border:2.5px solid #475569}
    .k2{width:11px;height:11px;border-radius:50%;background:${GREEN}}.k3{width:18px;height:8px;border-radius:4px;background:#a7d8b5}
    .tiles{margin:10px 12px 0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
    .t3{background:#f3f5f4;border-radius:10px;padding:9px 8px;display:flex;flex-direction:column;gap:2px}
    .t3.hot{background:#dff3e4;outline:2px solid ${GREEN};color:#14532d}
    .t3 .tl{font-size:11.5px;font-weight:700}.t3 b{font-size:20px}.t3 b.sm{font-size:15px;line-height:1.5}
    .t3 .ts{font-size:11px;color:#4b544e}.t3 .tk{font-size:11px;font-weight:700}
    .plain{margin:10px 12px 4px;font-size:12.5px;line-height:1.4;color:#39413c}
    a{color:${GREEN}}
  </style><div id="box"></div>`;
  const box = root.getElementById("box");
  let state = { listing: null, res: null, open: true, edit: false, boughtMsg: "" };

  chrome.storage.local.get("dhClosed", (v) => { state.open = !v.dhClosed; });

  function tab() { box.innerHTML = `<button class="tab" id="open">🦆 Duck Hunter</button>`; root.getElementById("open").onclick = () => { state.open = true; chrome.storage.local.set({ dhClosed: false }); paint(); if (!state.res && state.listing) run(); }; }
  const frame = (inner) => `<div class="dh"><div class="hd">🦆 Duck Hunter <span><button id="re" title="Check again">↻</button><button id="x" title="Hide">–</button></span></div>${inner}</div>`;
  function wire() {
    const x = root.getElementById("x"); if (x) x.onclick = () => { state.open = false; chrome.storage.local.set({ dhClosed: true }); paint(); };
    const re = root.getElementById("re"); if (re) re.onclick = () => { state.listing = readListing(); run(true); };
  }

  function chartSvg(c) {
    if (!c || !c.price || !c.price.some((v) => v)) return "";
    const line = (arr, inv) => { const v = arr.filter((x) => x != null); if (!v.length) return ""; const lo = Math.min(...v), hi = Math.max(...v), sp = hi - lo || 1;
      return arr.map((x, i) => x == null ? null : `${(i / (arr.length - 1) * 340).toFixed(1)},${(6 + (inv ? (x - lo) / sp : 1 - (x - lo) / sp) * 56).toFixed(1)}`).filter(Boolean).join(" "); };
    const p = c.price.filter((v) => v), lo = Math.min(...p), hi = Math.max(...p);
    return `<div class="chart"><div class="l"><span>Amazon used price · ${c.years || 1} year${(c.years || 1) > 1 ? "s" : ""} · ${money(lo)}–${money(hi)}${c.m3 ? " · middle " + money(c.m3.median) : ""}</span><span><b style="color:${GREEN}">—</b> price <b style="color:#d97706">···</b> rank</span></div>
      <svg viewBox="0 0 340 68" width="100%" height="68"><polyline fill="none" stroke="#d97706" stroke-width="1.5" stroke-dasharray="3 3" points="${line(c.rank || [], true)}"/><polyline fill="none" stroke="${GREEN}" stroke-width="2.5" points="${line(c.price, false)}"/></svg>
      <div class="m" style="font-size:10.5px">Rank line: higher on the chart = selling better.</div></div>`;
  }

  function paint() {
    if (!state.open) return tab();
    const L = state.listing; let r = state.res;
    if (!L) { box.innerHTML = ""; return; }
    if (state.needPass) {
      box.innerHTML = frame(`<form class="form" id="pf"><b>Type your Book Station passcode or PIN</b><span class="m">${esc(state.needPass === 2 ? "That passcode didn't work. Try again." : "Asked once on this computer.")}</span><input id="pp" type="password" autocomplete="current-password"><button class="b b1">Start hunting</button></form>`);
      wire(); const f = root.getElementById("pf"); root.getElementById("pp").focus();
      f.onsubmit = async (e) => { e.preventDefault(); const v = root.getElementById("pp").value.trim(); if (!v) return;
        const k = await ask({ action: "ping" }, v); if (k && k.ok) { state.needPass = 0; run(true); } else { state.needPass = 2; paint(); } };
      return;
    }
    if (state.edit || (!r && !state.loading && !state.err)) {
      box.innerHTML = frame(`<form class="form" id="ef"><b>${L.isBook ? "Check this book" : "Is this a book? Check it"}</b>
        <label>ISBN (best) <input id="fi" value="${esc(L.isbn)}" inputmode="numeric" placeholder="978…"></label>
        <label>Title <input id="ft" value="${esc(L.title)}"></label><label>Author <input id="fa" value="${esc(L.author)}"></label>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><label>Price you pay <input id="fp" value="${L.price ?? ""}" inputmode="decimal"></label>
        <label>Shipping <input id="fs" value="${L.ship ?? ""}" inputmode="decimal" placeholder="e.g. 3.99"></label></div>
        <button class="b b1">🦆 Check it</button></form>`);
      wire();
      root.getElementById("ef").onsubmit = (e) => { e.preventDefault();
        Object.assign(L, { isbn: root.getElementById("fi").value.trim(), title: root.getElementById("ft").value.trim(), author: root.getElementById("fa").value.trim(),
          price: num(root.getElementById("fp").value), ship: num(root.getElementById("fs").value) ?? 0 });
        state.edit = false; run(true); };
      return;
    }
    if (state.loading) { box.innerHTML = frame(`<div class="spin">${state.photoTry ? "📷 Reading the cover, barcode and copyright page…" : "🦆 Checking eBay, Amazon and AbeBooks…"}<br><span class="m">about 20–40 seconds the first time</span></div>`); wire(); return; }
    if (state.err) { box.innerHTML = frame(`<div class="err">Couldn't check it: ${esc(state.err)}</div><div class="btns"><button class="b b1" id="again">Try again</button><button class="b" id="fix">✏️ Fix details</button></div>`); wire();
      root.getElementById("again").onclick = () => run(true); root.getElementById("fix").onclick = () => { state.edit = true; state.err = ""; paint(); }; return; }

    // v1.3: does the book the ISBN points to look like THIS listing? (wrong-ISBN guard)
    const { mismatch, notFound } = r.from_photos || (r.id && r.id.photos_read) ? { mismatch: false, notFound: !(r.stores || []).length } : judge(L, r);
    const v = mismatch ? "PASS" : r.verdict, ic = { BUY: "🟢", MAYBE: "🟡", PASS: "🔴" }[v] || "⚪";
    if (mismatch) r = Object.assign({}, r, { why: "⚠️ The ISBN found points to a different book - tap Fix it" });
    else if (notFound) r = Object.assign({}, r, { why: "Couldn't find this book - check the ISBN (tap Fix it)" });
    const id = r.ident || {}, amz = r.amazon || {}, hist = r.history || { sold: [], on_hand: [] };
    const tg = (r.hard || []).find((h) => /Good and the Beautiful|self-printed/i.test(h));
    const rows = (r.stores || []).map((s) => `<div class="wr${s.best ? " best" : ""}"><span>${s.best ? "⭐ " : ""}${esc(s.store)}</span><span>${money(s.sells)}</span><span>${esc(s.selling)}</span><b class="${s.profit < 0 ? "neg" : ""}">${money(s.profit)}</b></div>${s.note ? `<div class="m" style="padding:0 9px 6px;color:#b45309">⚠️ ${esc(s.note)}</div>` : ""}`).join("");
    const histTxt = hist.sold.length ? `sold ${hist.sold.length} before (${hist.sold.slice(0, 3).map((x) => esc(x.ch) + " " + money(x.price)).join(", ")})` : "never sold one";
    const onHand = hist.on_hand.length ? ` · ${hist.on_hand.length} on hand (${hist.on_hand.slice(0, 3).map((x) => esc(x.pd)).join(", ")})` : " · none on hand";
    // v1.8 (2026-11-28, Papa Duck "can you design this a little more clearer" / "build now"): when the cloud sends a plan
    //   (Safe / Realistic / Likely range, from the 169-textbook back-test), the headline is the REALISTIC profit, with a profit gauge,
    //   three tiles and one plain sentence. BUY/PASS is the cloud's call, unchanged. No plan (older answer) -> the old layout.
    const P = !mismatch && !notFound && r.plan && r.plan.realistic ? r.plan : null;
    const why = P ? String(r.why || "").split(" · 🛡️")[0] : r.why;
    const seaRow = (r.stores || []).find((s) => s.season), mon = seaRow && seaRow.season ? seaRow.season.month : "";
    let planHtml = "";
    if (P) {
      const goal = Number(r.min_profit) || 20, lo = P.range ? P.range.lo.profit : null, hi = P.range ? P.range.hi.profit : null;
      const vals = [P.safe.profit, P.realistic.profit, goal, lo, hi].filter((x) => x != null);
      const min = Math.min(0, ...vals), max = Math.ceil(Math.max(...vals) * 1.12 / 5) * 5 || 5;
      const pct = (x) => (((Math.max(min, Math.min(max, x)) - min) / (max - min)) * 100).toFixed(1) + "%";
      const held = mon && P.realistic.months;
      planHtml = `
      <div class="gauge"><div class="gh"><b>Profit gauge</b><span class="m">${held ? `hold ~${P.realistic.months} months · season ${esc(mon)}` : "sell now"}</span></div>
        <div class="gb"><div class="track"></div>
          ${P.range ? `<div class="band" style="left:${pct(lo)};width:${(((hi - lo) / (max - min)) * 100).toFixed(1)}%"></div>` : ""}
          <div class="goal" style="left:${pct(goal)}"></div><div class="gl" style="left:${pct(goal)}">your $${goal} goal</div>
          <div class="dot safe" style="left:${pct(P.safe.profit)}"></div><div class="dot real" style="left:${pct(P.realistic.profit)}"></div>
          <div class="ax" style="left:0">${money(min)}</div><div class="ax" style="right:0">${money(max)}</div></div>
        <div class="key"><span><i class="k1"></i>Sell today</span><span><i class="k2"></i>Realistic</span>${P.range ? `<span><i class="k3"></i>Likely range</span>` : ""}</div></div>
      <div class="tiles">
        <div class="t3"><span class="tl">Sell today</span><b class="${P.safe.profit < 0 ? "neg" : ""}">${money(P.safe.profit)}</b><span class="ts">${esc(P.safe.store)} ${money(P.safe.sells)}</span><span class="tk ${P.safe.profit > 0 ? "ok" : "neg"}">${P.safe.profit > 0 ? "Sure thing" : "Loses money"}</span></div>
        <div class="t3 hot"><span class="tl">Realistic${held ? ` (${esc(mon)})` : ""}</span><b class="${P.realistic.profit < 0 ? "neg" : ""}">${money(P.realistic.profit)}</b><span class="ts">sells ~${money(P.realistic.sells)}</span><span class="tk">Most likely</span></div>
        <div class="t3"><span class="tl">Likely range</span>${P.range ? `<b class="sm">${money(lo)} – ${money(hi)}</b><span class="ts">middle half of real seasons</span>` : `<b class="sm">—</b><span class="ts">no season pattern</span>`}</div>
      </div>
      <p class="plain">${held
        ? `Plan to list it in ${esc(mon)} at about ${money(P.realistic.sells)}. Duck Hunter tells you when; if ${esc(mon)} is slow, you still ${P.safe.profit > 0 ? `clear about ${money(P.safe.profit)}` : `lose about ${money(-P.safe.profit)}`}.`
        : `Sells now for about ${money(P.safe.sells)}: ${P.safe.profit > 0 ? `about ${money(P.safe.profit)} profit if you list it right away` : "it costs more than it sells for"}.`}</p>`;
    }
    const sub = P ? (P.safe.profit > 0 ? "Low risk: makes money even if you sell today" : "Risky: loses money if you sell today") : "";
    box.innerHTML = frame(`
      ${tg ? `<div class="flag">${esc(tg)} — don't buy</div>` : ""}
      <div class="verdict ${v}"><div><b class="v">${ic} ${v}</b><div style="font-size:12.5px">${esc(sub || why)}</div>${P && sub ? `<div class="m" style="margin-top:2px">${esc(why)}</div>` : ""}</div>
        ${P ? `<div class="pr">Realistic profit<b>${money(P.realistic.profit)}</b>${held0(P, mon)}</div>` : `<div class="pr">${r.best ? "Best profit" : "Profit"}<b>${r.best ? money(r.best.profit) : "—"}</b></div>`}</div>
      ${planHtml}
      <div class="book">${amz.image ? `<img src="${esc(amz.image)}" alt="">` : ""}<div><div class="t">${esc(id.title || L.title)}</div>
        <div class="m">${esc([id.author, id.format, id.isbn ? "ISBN " + id.isbn : ""].filter(Boolean).join(" · "))}</div>
        ${r.id && r.id.method ? idBadge(r.id) : r.from_photos ? `<div class="m ok">📷 Read from the listing photos${id.isbn ? " · ISBN " + esc(id.isbn) : ""}</div>` : id.isbn ? `<div class="m ok">✓ Matched by ISBN${L.isbn ? "" : " (found from the title, double-check)"}</div>` : `<div class="m" style="color:#b45309">No ISBN — matched by title, double-check the edition</div>`}</div></div>
      ${rows ? `<div class="where"><div class="wh"><span>Where it sells</span><span>Sells for</span><span>Selling?</span><span>Profit</span></div>${rows}</div>` : `<div class="pad m">No copies found for sale on eBay, Amazon or AbeBooks.</div>`}
      <div class="grid">
        <div class="tile edit" id="cost" title="Change price or shipping"><div class="n">${money(r.cost)}</div><div class="l">Your cost ✏️<br>(price + ship)</div></div>
        <div class="tile"><div class="n">${amz.rank ? "#" + Number(amz.rank).toLocaleString() : "—"}</div><div class="l">Amazon<br>sales rank</div></div>
        <div class="tile"><div class="n">${r.bargain && r.bargain.buy ? money(r.bargain.buy) : amz.offers ?? "—"}</div><div class="l">${r.bargain && r.bargain.buy ? "Bargain Duck<br>buy price" : "Amazon<br>used offers"}</div></div>
      </div>
      ${chartSvg(r.chart)}
      <div class="mine">📒 <b>Your history:</b> ${histTxt}${onHand}.</div>
      ${vLine()}
      ${state.boughtMsg ? `<div class="pad ok">${esc(state.boughtMsg)}</div>` : ""}
      <div class="btns">${mismatch || notFound ? `<button class="b b1" id="fix2">✏️ Fix the book</button>` : `<button class="b b1" id="bought">🛒 Bought it</button>`}<button class="b" id="amz">🔎 Check on Amazon</button></div>
      <div class="small">Only BUY or PASS. Profit = what it sells for minus your cost. Amazon uses the lower of today's price and its 3-year middle. Etsy is left out: it has no sold-price data for books. 🛒 saves the buy (cost, source Vinted, best store) to Scout Buys. <a href="#" id="fix">Wrong book? Fix it</a>${r.best && r.best.store === "eBay" && id.isbn ? ` · <a href="https://www.ebay.com/sch/i.html?_nkw=${esc(id.isbn)}&LH_Sold=1&LH_Complete=1" target="_blank">eBay sold</a>` : ""}</div>`);
    wire();
    root.getElementById("cost").onclick = root.getElementById("fix").onclick = (e) => { e.preventDefault(); state.edit = true; paint(); };
    root.getElementById("amz").onclick = () => window.open(amz.asin ? `https://www.amazon.com/dp/${amz.asin}` : `https://www.amazon.com/s?k=${encodeURIComponent(id.isbn || L.title)}&i=stripbooks`, "_blank");
    const fx2 = root.getElementById("fix2"); if (fx2) fx2.onclick = () => { state.edit = true; paint(); };
    const bb = root.getElementById("bought");
    if (bb) bb.onclick = async () => {
      if (bb.dataset.arm !== "1") { bb.dataset.arm = "1"; bb.textContent = `Tap again: bought for ${money(r.cost)}`; setTimeout(() => { if (bb.isConnected && bb.dataset.arm === "1") { bb.dataset.arm = ""; bb.textContent = "🛒 Bought it"; } }, 6000); return; }
      bb.disabled = true; bb.textContent = "Saving…";
      const k = await ask({ action: "bought", isbn: id.isbn || L.isbn, title: id.title || L.title, author: id.author || L.author, format: id.format, cost: r.cost,
        list: r.best ? r.best.sells : null, best: r.best ? r.best.store : "", url: L.url });
      if (k.ok) { markBought(L.url); vLoad(paint); }
      state.boughtMsg = k.ok ? `✓ Saved to Scout Buys (Vinted, ${money(r.cost)}${r.best ? ", sell on " + r.best.store : ""}).` : "Didn't save: " + (k.error || "try again");
      paint();
    };
  }

  // the listing photos as small JPEGs (max 1400px) - read in this tab, so Vinted never blocks it
  // v1.9.1 (2026-12-04 "chrome is having problems" + Aw, Snap on a Vinted page): every photo's memory is let go right after it is read
  //   (bitmap closed, canvas emptied) and the photos are made a little smaller, so checking book after book can't pile memory up.
  let photoCache = { key: "", out: [] };
  async function photoData(urls) {
    const key = urls.slice(0, 4).join("|");
    if (photoCache.key === key) return photoCache.out;            // the second read of the same listing reuses the first
    const out = [];
    for (const u of urls.slice(0, 4)) {
      let bmp = null, c = null;
      try {
        const blob = await (await fetch(u)).blob();
        bmp = await createImageBitmap(blob);
        const k = Math.min(1, 1200 / Math.max(bmp.width, bmp.height));
        c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
        c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
        out.push({ data: c.toDataURL("image/jpeg", 0.8).split(",")[1], mt: "image/jpeg" });
      } catch (_) {
      } finally {
        try { if (bmp) bmp.close(); } catch (_) {}
        if (c) { c.width = 0; c.height = 0; }
      }
    }
    photoCache = { key, out };
    return out;
  }
  // v1.7: how the book was identified - so he knows how much to trust it
  function idBadge(d) {
    const W = (t) => `<div class="m" style="color:#b45309;font-weight:700">${t}</div>`, G = (t) => `<div class="m ok">${t}</div>`;
    const note = d.note ? `<div class="m" style="color:#b45309">${esc(d.note)}</div>` : "";
    switch (d.method) {
      case "photo-isbn": return G("✅ ISBN read from the photos");
      case "photo-isbn-over-seller": return G("✅ ISBN read from the photos (the seller's ISBN was wrong)");
      case "seller-isbn-confirmed": return G("✅ Seller's ISBN matches the cover");
      case "cover-title": return W("⚠️ Found by the cover title - check the edition") + note;
      case "seller-isbn-unchecked": return W("⚠️ Seller's ISBN - no photos to confirm it");
      default: return W("⚠️ Matched by title only - check it") + note;
    }
  }
  function judge(L, r) {
    const STOP = new Set(["with","from","edition","book","books","the","and","for","your","guide","volume","text","textbook","student","series"]);
    const tw = String((r.ident || {}).title || "").toLowerCase().match(/[a-z]{4,}/g) || [];
    const own = String(L.ownText || "").toLowerCase();
    const keyWords = tw.filter((w) => !STOP.has(w));
    // v1.6: the listing's TITLE decides first (a description can share a common word like "philosophy");
    //   only a generic title ("brand new textbook") falls back to the whole listing text
    const GEN = new Set(["brand","new","used","like","good","great","condition","textbook","book","books","hardcover","paperback","edition","lot","set","vintage","college","school","homeschool","with","tags","free","shipping","bundle"]);
    const lw = (String(L.title || "") + " " + String(L.author || "")).toLowerCase().match(/[a-z]{4,}/g) || [];
    const lKey = lw.filter((w) => !STOP.has(w) && !GEN.has(w));
    const stem = (w) => w.replace(/(ies|es|s)$/, "");
    const overlap = (a, b) => a.some((x) => b.some((y) => stem(x) === stem(y) || (x.length > 5 && y.length > 5 && (x.includes(y) || y.includes(x)))));
    const mismatch = keyWords.length >= 1 && (lKey.length >= 1 ? !overlap(keyWords, lKey) : !keyWords.some((w) => own.includes(w)));
    return { mismatch, notFound: !(r.stores || []).length };
  }
  async function run(force) {
    const L = state.listing; if (!L) return;
    if (!force && !L.isBook) { state.res = null; paint(); return; }   // not a book: just the form
    if (!L.isbn && !L.title) { state.edit = true; paint(); return; }
    state.loading = true; state.err = ""; state.res = null; state.boughtMsg = ""; paint();
    const body = { action: "check", isbn: L.isbn, title: L.title, author: L.author, desc: L.desc || "", price: L.price || 0, ship: L.ship || 0, url: L.url, photos: L.photos || [] };
    // v1.7 (2026-11-17 "I need this to be a more higher accuracy"): the photos go with EVERY check - the cloud reads the cover,
    //   barcode and copyright page and only trusts the seller's ISBN when the cover confirms it
    if ((L.photos || []).length) { state.photoTry = true; paint(); body.images = await photoData(L.photos); }
    let k = await ask(body);
    state.photoTry = false;
    // no photos could be read: the old guard + nothing else to try
    if (k.ok && (L.photos || []).length && !k.from_photos && !(body.images || []).length) {
      const j = judge(L, k);
      if (j.mismatch || j.notFound) {
        state.photoTry = true; paint();
        const images = await photoData(L.photos);
        const k2 = await ask(Object.assign({}, body, { use_photos: true, images }));
        state.photoTry = false;
        if (k2.ok) k = k2;
      }
    }
    state.loading = false;
    if (k.error === "bad_passcode") { state.needPass = 1; return paint(); }
    if (!k.ok) { state.err = k.error || "unknown problem"; return paint(); }
    state.res = k; remember(L, k); paint();
    if (!vTot) vLoad(paint);
  }

  // ---------- recent checks (2026-11-17 Papa Duck: "vinted app went away so I could not tell it I purchased it?") ----------
  // Every check is remembered on this computer for 3 days. Off a listing page (checkout, messages, search) a 🦆 button stays
  // in the corner with those books, each with its own 🛒 Bought it.
  const recentGet = () => new Promise((d) => chrome.storage.local.get("dhRecent", (v) => d((v.dhRecent || []).filter((x) => Date.now() - x.at < 3 * 864e5))));
  async function remember(L, k) {
    const id = k.ident || {};
    const a = (await recentGet()).filter((x) => x.url !== L.url);
    a.unshift({ at: Date.now(), url: L.url, isbn: id.isbn || L.isbn, title: id.title || L.title, author: id.author || L.author, format: id.format || "",
      cost: k.cost, best: k.best ? k.best.store : "", list: k.best ? k.best.sells : null, profit: k.best ? k.best.profit : null, verdict: k.verdict, bought: false });
    chrome.storage.local.set({ dhRecent: a.slice(0, 20) });
  }
  async function markBought(url) { const a = await recentGet(); a.forEach((x) => { if (x.url === url) x.bought = true; }); chrome.storage.local.set({ dhRecent: a }); }
  async function boughtCall(x) {
    return ask({ action: "bought", isbn: x.isbn, title: x.title, author: x.author, format: x.format, cost: x.cost, list: x.list, best: x.best, url: x.url });
  }
  let recentOpen = false, recentMsg = "";
  async function showRecent() {
    const a = await recentGet();
    if (/\/items\/\d+/.test(location.href)) return;
    if (!a.length) { box.innerHTML = ""; if (host.isConnected) host.remove(); return; }
    if (!host.isConnected) document.documentElement.appendChild(host);
    if (!recentOpen) { box.innerHTML = `<button class="tab" id="ro">🦆 Recent checks (${a.length})</button>`; root.getElementById("ro").onclick = () => { recentOpen = true; showRecent(); }; return; }
    const ic = { BUY: "🟢", MAYBE: "🟡", PASS: "🔴" };
    box.innerHTML = `<div class="dh"><div class="hd">🦆 Recent checks <span><button id="rx" title="Hide">–</button></span></div>
      ${recentMsg ? `<div class="pad ok">${esc(recentMsg)}</div>` : ""}
      ${a.map((x, i) => `<div style="border-top:1px solid #eee;padding:8px 12px;display:grid;grid-template-columns:1fr auto;gap:8px;align-items:center">
        <div><div class="t" style="font-size:13.5px">${ic[x.verdict] || "⚪"} ${esc(x.title)}</div>
          <div class="m">Cost ${money(x.cost)}${x.best ? ` · best ${esc(x.best)} ${money(x.list)} · profit ${money(x.profit)}` : ""} · <a href="${esc(x.url)}">open</a></div></div>
        ${x.bought ? `<span class="ok" style="font-size:13px">✓ Bought</span>` : `<button class="b b1" data-rb="${i}" style="padding:8px 10px;font-size:13px">🛒 Bought it</button>`}</div>`).join("")}
      <div class="small" style="padding-top:8px">Bought one? Tap 🛒 twice. Change the cost first by opening the listing if shipping was different.</div></div>`;
    root.getElementById("rx").onclick = () => { recentOpen = false; recentMsg = ""; showRecent(); };
    root.querySelectorAll("[data-rb]").forEach((b) => b.onclick = async () => {
      const x = a[Number(b.dataset.rb)];
      if (b.dataset.arm !== "1") { b.dataset.arm = "1"; b.textContent = `Tap again: ${money(x.cost)}`; return; }
      b.disabled = true; b.textContent = "Saving…";
      const k = await boughtCall(x);
      if (k.ok) { await markBought(x.url); recentMsg = `✓ Saved to Scout Buys: ${x.title} (${money(x.cost)}).`; } else recentMsg = "Didn't save: " + (k.error || "try again");
      showRecent();
    });
  }

  // ---------- follow Vinted page changes (it is a one-page app) ----------
  let lastUrl = "";
  function onPage() {
    const u = location.href.split("?")[0];
    if (u === lastUrl) return; lastUrl = u;
    if (SWEEP_TAB) return;   // v2.0: the sweep tab is read by background.js - no panel, no automatic check
    if (!/\/items\/\d+/.test(u)) { state.listing = null; state.res = null; recentOpen = false; recentMsg = ""; showRecent(); return; }
    if (!host.isConnected) document.documentElement.appendChild(host);
    state = { ...state, listing: null, res: null, edit: false, err: "", boughtMsg: "", loading: false };
    box.innerHTML = state.open ? frame(`<div class="spin">🦆 Reading the listing…</div>`) : "";
    setTimeout(() => { state.listing = readListing(); if (state.open) run(false); else paint(); }, 1800);
  }
  // after the extension is reloaded, this old copy on an open page stops quietly (no "Extension context invalidated" errors)
  const alive = () => { try { return !!(chrome.runtime && chrome.runtime.id); } catch (_) { return false; } };
  const tick = setInterval(() => { if (!alive()) { clearInterval(tick); if (host.isConnected) host.remove(); return; } onPage(); }, 1000); onPage();
})();
