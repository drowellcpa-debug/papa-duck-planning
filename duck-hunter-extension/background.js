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
