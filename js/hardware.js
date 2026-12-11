// Community hardware comparison. Everyone runs the same fixed Python tests in the browser
// (op: hwbench). Results are shared only if the person opens a pre-filled GitHub issue; the
// page then reads those public issues back through the GitHub API. There is no server.
const HW_REPO = 'busetutal/StructScope';
const HW_TITLE = '[Donanım]';
// Reference machine = 1000 points: the cloud machine StructScope was developed on
// (headless Chromium, Pyodide 0.26.4, December 2026). Times in ms per call.
const HW_REFERENCE = {list_member: 44.1, set_member: 0.16, list_queue: 72.4, deque_queue: 1.113, sort_ints: 15.1, dict_build: 11.1};
const HW_IDS = Object.keys(HW_REFERENCE);

function hwScore(tests, ref = HW_REFERENCE) {
  const ok = HW_IDS.every(id => Number.isFinite(tests[id]) && tests[id] > 0 && ref[id] > 0);
  if (!ok) return null;
  const logSum = HW_IDS.reduce((s, id) => s + Math.log(ref[id] / tests[id]), 0);
  return Math.round(1000 * Math.exp(logSum / HW_IDS.length));
}

// Coarse device description: no full user agent, nothing that identifies a person.
function hwDevice(nav = {}) {
  const ua = String(nav.userAgent || '');
  const browser = (/Edg\/(\d+)/.exec(ua) && 'Edge ' + RegExp.$1) || (/OPR\/(\d+)/.exec(ua) && 'Opera ' + RegExp.$1)
    || (/Firefox\/(\d+)/.exec(ua) && 'Firefox ' + RegExp.$1) || (/Chrome\/(\d+)/.exec(ua) && 'Chrome ' + RegExp.$1)
    || (/Version\/(\d+).*Safari/.exec(ua) && 'Safari ' + RegExp.$1) || 'Diğer';
  const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS'
    : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'Diğer';
  return {browser, os, cores: Number.isFinite(nav.hardwareConcurrency) ? nav.hardwareConcurrency : null,
    memoryGB: Number.isFinite(nav.deviceMemory) ? nav.deviceMemory : null};
}

function hwEntry(result, nav, date = new Date()) {
  const tests = Object.fromEntries(result.tests.map(t => [t.id, t.ms]));
  return {v: 1, score: hwScore(tests), tests, device: hwDevice(nav), python: result.python, app: result.version, date: date.toISOString().slice(0, 10)};
}

function hwIssueUrl(entry, note = '') {
  const d = entry.device;
  const title = `${HW_TITLE} ${entry.score} puan · ${d.os} · ${d.browser}${d.cores ? ' · ' + d.cores + ' çekirdek' : ''}`;
  const q = new URLSearchParams({template: 'donanim.yml', title, sonuc: JSON.stringify(entry, null, 2)});
  if (note) q.set('cihaz', note);
  return `https://github.com/${HW_REPO}/issues/new?${q}`;
}

// Turns a GitHub issue into a validated entry, or null. The score is recomputed from the times.
function hwParseIssue(issue) {
  if (!issue || issue.pull_request || !String(issue.title || '').startsWith(HW_TITLE)) return null;
  if ((issue.labels || []).some(l => /gecersiz|geçersiz|invalid|spam/i.test(l.name || l))) return null;
  const m = /```(?:json)?\s*([\s\S]*?)```/.exec(issue.body || '');
  if (!m) return null;
  let e; try { e = JSON.parse(m[1]); } catch { return null; }
  if (!e || e.v !== 1 || !e.tests || !e.device) return null;
  for (const id of HW_IDS) { const t = e.tests[id]; if (!(Number.isFinite(t) && t > 0.001 && t < 1e5)) return null; }
  const score = hwScore(e.tests);
  if (!score || score > 1e5) return null;
  const s = v => String(v == null ? '' : v).slice(0, 40);
  return {score, tests: e.tests, device: {browser: s(e.device.browser), os: s(e.device.os), cores: Number.isFinite(e.device.cores) ? e.device.cores : null,
    memoryGB: Number.isFinite(e.device.memoryGB) ? e.device.memoryGB : null}, date: s(e.date), note: s((/### Cihaz\s+([^\n#][^\n]*)/.exec(issue.body || '') || [])[1]).replace(/^_No response_$/, ''),
    url: issue.html_url, user: issue.user && issue.user.login};
}

// Share of community entries that the given score beats (0–100), or null without data.
function hwPercentile(score, entries) {
  if (!entries.length) return null;
  return Math.round(entries.filter(e => e.score < score).length / entries.length * 100);
}

if (typeof module !== 'undefined') module.exports = {HW_REFERENCE, HW_IDS, hwScore, hwDevice, hwEntry, hwIssueUrl, hwParseIssue, hwPercentile};

// UI (browser only)
if (typeof document !== 'undefined') (function () {
  const box = document.getElementById('hw'); if (!box) return;
  const $id = id => document.getElementById(id);
  let mine = null, community = null;
  const fmt = v => v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2);
  const dev = d => [d.os, d.browser, d.cores ? d.cores + ' çekirdek' : '', d.memoryGB ? '≥' + d.memoryGB + ' GB' : ''].filter(Boolean).join(' · ');

  async function loadCommunity() {
    const out = $id('hwcommunity');
    out.innerHTML = '<p class="mut">Topluluk sonuçları GitHub\'dan okunuyor…</p>';
    try {
      let issues = null;
      try { const c = JSON.parse(sessionStorage.getItem('structscope.hw')); if (c && Date.now() - c.t < 600000) issues = c.issues; } catch {}
      if (!issues) {
        const r = await fetch(`https://api.github.com/repos/${HW_REPO}/issues?state=all&per_page=100`, {headers: {Accept: 'application/vnd.github+json'}});
        if (!r.ok) throw new Error(r.status === 403 ? 'GitHub API istek sınırı doldu; birkaç dakika sonra tekrar dene.' : 'GitHub cevap vermedi (' + r.status + ').');
        issues = (await r.json()).map(i => ({title: i.title, body: i.body, labels: (i.labels || []).map(l => l.name), html_url: i.html_url, user: i.user && {login: i.user.login}, pull_request: i.pull_request}));
        try { sessionStorage.setItem('structscope.hw', JSON.stringify({t: Date.now(), issues})); } catch {}
      }
      community = issues.map(hwParseIssue).filter(Boolean);
    } catch (e) {
      community = [];
      out.innerHTML = `<div class="msg">Topluluk sonuçları okunamadı: ${esc(e.message || e)}</div>`;
      return;
    }
    render();
  }

  function render() {
    const out = $id('hwcommunity');
    if (community === null) return;
    const rows = [...community.map(e => ({...e, me: false})), ...(mine ? [{...mine, me: true}] : []), {score: 1000, device: {os: 'Referans', browser: 'bulut sunucusu, Chromium'}, ref: true}];
    rows.sort((a, b) => b.score - a.score);
    const max = Math.max(...rows.map(r => r.score));
    const pct = mine ? hwPercentile(mine.score, community) : null;
    out.innerHTML = `<p class="ctitle">Topluluk sıralaması · ${community.length} sonuç</p>
      ${community.length ? '' : '<p class="mut">Henüz paylaşılmış sonuç yok. İlk sonucu sen ekleyebilirsin.</p>'}
      ${pct !== null ? `<p>Cihazın paylaşılan sonuçların <b>%${pct}</b>'inden daha hızlı.</p>` : ''}
      <div class="hw-bars">${rows.map(r => `<div class="hw-row${r.me ? ' me' : ''}${r.ref ? ' ref' : ''}"><span class="hw-name">${r.me ? '<b>Senin cihazın</b> · ' : ''}${esc(dev(r.device))}${r.note ? ' · ' + esc(r.note) : ''}${r.url ? ` <a href="${esc(r.url)}" target="_blank" rel="noopener">kaynak</a>` : ''}</span><span class="hw-bar"><i style="width:${(r.score / max * 100).toFixed(1)}%"></i></span><b class="hw-score">${r.score}</b></div>`).join('')}</div>
      <p class="mut">Puan, altı testin referans makineye göre hız oranlarının geometrik ortalaması × 1000'dir; yüksek puan daha hızlı demektir. Sonuçlar tarayıcıya, açık sekmelere ve güç ayarlarına göre değişebilir.</p>`;
  }

  async function runBench() {
    const btn = $id('hwrun'), st = $id('hwstatus');
    btn.disabled = true; st.textContent = 'Python motoru hazırlanıyor…';
    try {
      Engine.use('pyodide');
      await Engine.ensure(m => st.textContent = m);
      st.textContent = 'Standart testler çalışıyor (yaklaşık 5–20 saniye)…';
      const r = await Engine.call({op: 'hwbench'}, 60000);
      mine = hwEntry(r, navigator);
      $id('hwout').innerHTML = `<p class="hw-big"><b>${mine.score}</b> puan <span class="mut">· ${esc(dev(mine.device))}</span></p>
        <div class="table-wrap"><table><thead><tr><th>Test</th><th>Senin cihazın</th><th>Referans</th><th>Oran</th></tr></thead><tbody>
        ${r.tests.map(t => `<tr><td>${esc(t.label)}</td><td>${fmt(t.ms)} ms</td><td>${fmt(HW_REFERENCE[t.id])} ms</td><td>${(HW_REFERENCE[t.id] / t.ms).toFixed(2)}×</td></tr>`).join('')}
        </tbody></table></div>
        <p class="mut">Aynı cihazda bile list ve set/deque arasındaki fark yüzlerce kat olabilir; donanım farkı genellikle birkaç kat ile sınırlıdır. Doğru veri yapısı, daha hızlı bilgisayardan daha çok kazandırır.</p>
        <label class="hw-note">Cihaz adı (isteğe bağlı, ör. "2020 dizüstü") <input id="hwnote" maxlength="40"></label>
        <p><a class="button primary" id="hwshare" target="_blank" rel="noopener" href="${esc(hwIssueUrl(mine))}">Sonucumu topluluğa ekle (GitHub)</a></p>
        <p class="mut">Bağlantı GitHub'da önceden doldurulmuş bir kayıt (issue) açar; göndermeden önce içeriği görürsün. Gönderilen sonuç herkese açıktır ve yalnızca kaba cihaz bilgisi (işletim sistemi, tarayıcı sürümü, çekirdek sayısı) içerir. GitHub hesabı gerekir.</p>`;
      $id('hwnote').oninput = e => { $id('hwshare').href = hwIssueUrl(mine, e.target.value.trim()); };
      st.textContent = 'Tamamlandı.';
      render();
    } catch (e) {
      st.textContent = 'Test tamamlanamadı: ' + (e.message || e);
    } finally {
      btn.disabled = false;
      if (window.currentRuntime) Engine.use(window.currentRuntime);
    }
  }
  $id('hwrun').onclick = runBench;
  box.addEventListener('toggle', () => { if (box.open && community === null) loadCommunity(); });
})();
