// StructScope laboratory (phase 6): research-backed experiments on top of a finished analysis.
// Function level: breaking point, worst-case input hunter, operation profile (repeated work,
// workload-based selector, structure synthesis), structure internals, "what if this line were faster".
// Finding level: crossover point and benchmark reliability. The time machine lives in its own card.

const LAB_TABS = [
  ['bp', 'Kırılma noktası', 'trend-prof (FSE\'07) · Algorithmic Profiling (PLDI\'12)'],
  ['hunt', 'Kötü girdi avcısı', 'PerfFuzz (ISSTA\'18) · Singularity (FSE\'18)'],
  ['ops', 'İşlem profili ve yapı önerisi', 'Toddler (ICSE\'13) · Brainy (PLDI\'11) · CollectionSwitch (CGO\'18) · Cozy (PLDI\'16)'],
  ['inside', 'Yapının içi', 'CPython set / list / deque modelleri'],
  ['coz', 'Ya bu satır hızlı olsaydı?', 'Coz (SOSP\'15)'],
];
const PAPERS = {
  'trend-prof (FSE\'07)': 'https://doi.org/10.1145/1287624.1287681',
  'Algorithmic Profiling (PLDI\'12)': 'https://sape.inf.usi.ch/publications/pldi12',
  'PerfFuzz (ISSTA\'18)': 'https://doi.org/10.1145/3213846.3213874',
  'Singularity (FSE\'18)': 'https://doi.org/10.1145/3236024.3236039',
  'Toddler (ICSE\'13)': 'https://doi.org/10.1109/ICSE.2013.6606602',
  'Brainy (PLDI\'11)': 'https://doi.org/10.1145/1993498.1993509',
  'CollectionSwitch (CGO\'18)': 'https://doi.org/10.1145/3168825',
  'Cozy (PLDI\'16)': 'https://doi.org/10.1145/2908080.2908122',
  'Coz (SOSP\'15)': 'https://doi.org/10.1145/2815400.2815409',
  'Stabilizer (ASPLOS\'13)': 'https://doi.org/10.1145/2451116.2451141',
};
const paperLinks = s => s.split(' · ').map(p => PAPERS[p] ? `<a href="${PAPERS[p]}" target="_blank" rel="noopener">${esc(p)}</a>` : esc(p)).join(' · ');
const fmtX = r => r == null || !Number.isFinite(r) ? '—' : (r >= 10 ? r.toFixed(0) : r >= 2 ? r.toFixed(1) : r.toFixed(2)).replace('.', ',') + '×';
const fmtP = p => p < 0.001 ? 'p < 0,001' : 'p = ' + p.toFixed(3).replace('.', ',');
const fmtBig = n => !Number.isFinite(n) ? '∞' : n >= 1e12 ? (n / 1e12).toFixed(1).replace('.', ',') + ' trilyon' : n >= 1e9 ? (n / 1e9).toFixed(1).replace('.', ',') + ' milyar' : n >= 1e6 ? (n / 1e6).toFixed(1).replace('.', ',') + ' milyon' : fmtN(roundNice(n));

// ---------------------------------------------------------------- shared helpers
const labLang = () => S?.A?.lang === 'javascript' ? 'javascript' : 'python';
function labBase(extra = {}) {
  const q = S.queries === 'custom' || S.queries === 'static' ? 'many' : S.queries;
  const sc = S.scenarios?.[0] && S.scenarios[0] !== 'custom' ? S.scenarios[0] : 'random';
  return {fname: S.A.P.fname, k: S.A.P.params.length, custom: S.custom, queries: q, scenario: sc, ...extra};
}
// The first alternative that passed the behaviour tests, if any.
function labVerifiedFinding() {
  return (S.A.findings || []).find(f => f.safe && Object.values(S.res[f.id]?.runs || {}).some(r => r.verify?.status === 'same')) || null;
}
async function labTask(key, fn, rerender) {
  if (busy) return;
  setBusy(true); $('bar').style.width = '0%';
  S.lab = S.lab || {}; const st = S.lab[key] = {running: true};
  try { rerender(); await Engine.ensure(setStatus); await fn(st); setStatus('Deney tamamlandı.'); }
  catch (e) { st.error = e.message || String(e); setStatus('Deney tamamlanamadı.'); }
  finally { st.running = false; setBusy(false); try { rerender(); } catch (e) { console.error(e); } }
}
const progress = (i, total) => { $('bar').style.width = Math.min(100, i / total * 100) + '%'; };

// Generic SVG plot: series of {x, y, lo, hi} points, optional dashed curves and reference lines.
function labPlot(o) {
  const W = 640, H = o.height || 260, L = 64, R = 30, T = 12, B = 40;
  // Points that cannot be drawn (zero time on a log axis, infinite ratios) are left out.
  const okY = v => Number.isFinite(v) && (!o.ylog || v > 0), okX = v => Number.isFinite(v) && (!o.xlog || v > 0);
  o = {...o, series: o.series.map(s => ({...s, pts: s.pts.filter(p => okX(p.x) && okY(p.y))}))};
  const pts = o.series.flatMap(s => s.pts);
  if (!pts.length) return '';
  const xs = pts.map(p => p.x).concat(o.vlines?.map(v => v.x) || []), ys = pts.flatMap(p => [p.lo ?? p.y, p.hi ?? p.y]).concat(o.hlines?.map(h => h.y) || []).filter(v => v > 0 || !o.ylog);
  let xmin = Math.min(...xs), xmax = Math.max(...xs), ymin = Math.min(...ys), ymax = Math.max(...ys);
  if (o.ylog) { ymin /= 1.5; ymax *= 1.5; } else { ymin = Math.min(0, ymin); ymax *= 1.08; }
  if (xmin === xmax) { xmin -= 1; xmax += 1; }
  const lg = Math.log10, fx = x => L + (o.xlog ? (lg(x) - lg(xmin)) / ((lg(xmax) - lg(xmin)) || 1) : (x - xmin) / ((xmax - xmin) || 1)) * (W - L - R);
  const fy = y => T + (1 - (o.ylog ? (lg(Math.max(y, ymin)) - lg(ymin)) / ((lg(ymax) - lg(ymin)) || 1) : (y - ymin) / ((ymax - ymin) || 1))) * (H - T - B);
  let g = '';
  const yt = [];
  if (o.ylog) for (let e = Math.ceil(lg(ymin)); e <= Math.floor(lg(ymax)); e++) yt.push(10 ** e);
  if (yt.length < 2) { yt.length = 0; } if (!yt.length) for (let i = 0; i <= 4; i++) yt.push(o.ylog ? ymin * (ymax / ymin) ** (i / 4) : ymin + (ymax - ymin) * i / 4);
  const yfmt = o.yfmt || (v => fmtT(v));
  yt.forEach(v => { const y = fy(v); g += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y}" y2="${y}"/><text x="${L - 6}" y="${y + 4}" text-anchor="end">${esc(yfmt(v))}</text>`; });
  const xt = o.xticks || (o.xlog ? (() => { const t = []; for (let e = Math.floor(lg(xmin)); e <= Math.ceil(lg(xmax)); e++) if (10 ** e >= xmin && 10 ** e <= xmax) t.push({x: 10 ** e}); return t.length > 1 ? t : [{x: xmin}, {x: xmax}]; })() : [{x: xmin}, {x: xmax}]);
  xt.forEach(t => g += `<text x="${fx(t.x)}" y="${H - 22}" text-anchor="middle">${esc(t.label ?? fmtBig(t.x))}</text>`);
  g += `<text x="${(L + W - R) / 2}" y="${H - 4}" text-anchor="middle">${esc(o.xlabel || 'girdi boyutu (n)')}</text>`;
  (o.hlines || []).forEach(h => { const y = fy(h.y); g += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="${h.color || 'var(--mut)'}" stroke-dasharray="4 4"/><text x="${W - R - 4}" y="${y - 5}" text-anchor="end" fill="${h.color || 'var(--mut)'}">${esc(h.label)}</text>`; });
  (o.vlines || []).forEach(v => { const x = fx(v.x); g += `<line x1="${x}" x2="${x}" y1="${T}" y2="${H - B}" stroke="${v.color || 'var(--accent)'}" stroke-dasharray="3 3"/><text x="${x + 4}" y="${T + 12 + (v.dy || 0)}" fill="${v.color || 'var(--accent)'}">${esc(v.label)}</text>`; });
  o.series.forEach(s => {
    if (!s.pts.length) return;
    if (s.line !== false) g += `<path d="${s.pts.map((p, i) => (i ? 'L' : 'M') + fx(p.x).toFixed(1) + ' ' + fy(p.y).toFixed(1)).join(' ')}" fill="none" stroke="${s.color}" stroke-width="${s.dash ? 1.8 : 2.4}" ${s.dash ? 'stroke-dasharray="6 5"' : ''}/>`;
    if (s.dots !== false) s.pts.forEach(p => {
      if (p.lo != null) g += `<path d="M${fx(p.x)} ${fy(p.lo)}V${fy(p.hi)}" stroke="${s.color}" opacity=".45"/>`;
      g += `<circle cx="${fx(p.x).toFixed(1)}" cy="${fy(p.y).toFixed(1)}" r="${p.r || 3.5}" fill="${p.color || s.color}"><title>${esc(p.title || s.name + ' · ' + fmtBig(p.x) + ' · ' + yfmt(p.y))}</title></circle>`;
    });
  });
  const legend = o.series.filter(s => s.name && s.legend !== false).map(s => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('');
  return `<div class="legend">${legend}</div><svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.title || 'grafik')}">${g}</svg>`;
}

// ---------------------------------------------------------------- lab card
function labCardHTML() {
  if (S?.A?.mode !== 'run' || S.shared) return '';
  return `<section class="card lab" id="lab"><div class="section-head"><h2>Laboratuvar <span class="mut">· araştırma makalelerinden uyarlanan deneyler</span></h2><span class="tag">yeni</span></div>
    <p class="mut">Her deney isteğe bağlıdır ve kodunu değiştirmez; yalnızca ölçer ve önerir. Sekme başlığının altında dayandığı makaleler yazar.</p>
    <div class="tabs labtabs" role="tablist">${LAB_TABS.map(([id, label]) => `<button class="tab" role="tab" data-lab="${id}" aria-selected="${(S.labTab || 'bp') === id}">${esc(label)}</button>`).join('')}</div>
    <div id="labbody"></div></section>`;
}
function labRender() {
  const root = $('lab'); if (!root) return;
  S.lab = S.lab || {};
  const tab = S.labTab || 'bp';
  root.querySelectorAll('[data-lab]').forEach(b => { b.setAttribute('aria-selected', String(b.dataset.lab === tab)); b.onclick = () => { if (S.labTab === b.dataset.lab) return; S.labTab = b.dataset.lab; stopLabAnim(); labRender(); }; });
  const meta = LAB_TABS.find(t => t[0] === tab);
  const body = {bp: bpHTML, hunt: huntHTML, ops: opsHTML, inside: insideHTML, coz: cozHTML}[tab]();
  $('labbody').innerHTML = `<p class="mut paper">Dayanak: ${paperLinks(meta[2])}</p>${body}`;
  ({bp: bpBind, hunt: huntBind, ops: opsBind, inside: insideBind, coz: cozBind})[tab]($('labbody'));
}
const runState = st => st?.running ? '<p class="mut">Deney sürüyor…</p>' : st?.error ? `<div class="msg err">${esc(st.error)}</div>` : '';
const pyOnly = what => labLang() === 'python' ? '' : `<div class="msg">${esc(what)} şimdilik yalnızca Python kodu için çalışır; JavaScript'te bu bilgiyi toplayan bir izleyici henüz yok.</div>`;

// ---------------------------------------------------------------- 1) breaking point
const BP_LIMITS = [[0.1, '100 ms'], [1, '1 saniye'], [10, '10 saniye'], [60, '1 dakika']];
function bpHTML() {
  const st = S.lab.bp, alt = labVerifiedFinding();
  let h = `<p>Fonksiyon büyüyen girdilerle çalıştırılır, ölçümlere yedi karmaşıklık modeli (O(1)…O(n³)) oturtulur ve en basit iyi uyan model seçilir. Sonra bu eğriden <b>hangi veri boyutunda bir süre sınırını aşacağı</b> hesaplanır.</p>
  <div class="row2"><label>Süre sınırı <select id="bp-limit">${BP_LIMITS.map(([v, l]) => `<option value="${v}" ${(S.bpLimit || 1) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
  <button class="primary" id="bp-run">${st?.orig ? 'Yeniden ölç' : 'Kırılma noktasını bul'}</button><span class="mut">Boyut her adımda ikiye katlanır; bir çağrı ~0,4 sn'yi geçince veya 20 sn dolunca durur.${alt ? ' Doğrulanmış alternatif de ölçülür.' : ''}</span></div>`;
  h += runState(st);
  if (st?.orig?.length) {
    const lim = S.bpLimit || 1, fo = fitComplexity(st.orig.map(p => ({n: p.n, t: p.t}))), fa = st.alt?.length ? fitComplexity(st.alt.map(p => ({n: p.n, t: p.t}))) : null;
    st.fit = {fo, fa};
    if (!fo) h += '<div class="msg">Model kurmak için yeterli ölçüm yok (en az 3 boyut gerekir). Fonksiyon çok hızlı bitiyor veya ilk boyutta bile sınırı aşıyor olabilir.</div>';
    else {
      const n1 = breakingPoint(fo.model, lim), na = fa ? breakingPoint(fa.model, lim) : null;
      const far = n => Number.isFinite(n) && n > fo.nmax * 100;
      const limLabel = BP_LIMITS.find(x => x[0] === lim)?.[1] || lim + ' sn';
      h += `<div class="headline"><span class="big">${n1 === 0 ? 'Zaten aşıyor' : Number.isFinite(n1) ? '≈ ' + fmtBig(n1) : 'Aşmıyor'}</span><span>${n1 === 0 ? `en küçük girdide bile ${esc(limLabel)}'yi aşıyor` : Number.isFinite(n1) ? `kayıtta bu fonksiyon <b>${esc(limLabel)}</b> sınırını aşar` : `ölçülen eğriye göre ${esc(limLabel)} sınırına pratikte ulaşmıyor`}</span></div>`;
      h += `<p class="growth">Ölçülen büyüme: <b>${esc(fo.model.id)}</b> <span class="mut">(uyum ${fo.quality}, ortalama hata %${Math.round(fo.model.err * 100)}, log–log eğim ${fo.slope.toFixed(2).replace('.', ',')})</span>${fa ? ` · alternatif (${esc(META[alt.kind].altName)}): <b>${esc(fa.model.id)}</b>` : ''}</p>`;
      if (fa && Number.isFinite(n1) && n1 > 0) h += `<p class="msg ok-msg">${esc(META[alt.kind].altName)} ile aynı sınır ${Number.isFinite(na) ? '≈ <b>' + fmtBig(na) + '</b> kayda' : '<b>pratikte hiç</b>'} ${Number.isFinite(na) ? `çıkıyor (${fmtX(na / n1)} daha fazla veri)` : 'aşılmıyor'}.</p>`;
      if (far(n1)) h += '<p class="mut">Tahmin, ölçülen en büyük boyutun 100 katından fazla ileride; eğrinin o bölgede aynı kalacağı varsayılıyor, kaba bir tahmindir.</p>';
      h += '<div class="table-wrap"><table><thead><tr><th>Süre sınırı</th><th>Orijinal</th>' + (fa ? `<th>${esc(META[alt.kind].altName)}</th>` : '') + '</tr></thead><tbody>' +
        BP_LIMITS.map(([v, l]) => `<tr><td>${l}</td><td>${(n => n === 0 ? 'en küçük girdide' : fmtBig(n))(breakingPoint(fo.model, v))}</td>${fa ? `<td>${(n => n === 0 ? 'en küçük girdide' : fmtBig(n))(breakingPoint(fa.model, v))}</td>` : ''}</tr>`).join('') + '</tbody></table></div>';
      const top = Math.max(fo.nmax, Number.isFinite(n1) && n1 > 0 ? Math.min(n1 * 1.3, fo.nmax * 1e4) : fo.nmax * 4);
      const curve = (fit, nmin) => { const out = []; for (let i = 0; i <= 40; i++) { const n = nmin * (top / nmin) ** (i / 40); out.push({x: n, y: fit.model.predict(n)}); } return out; };
      const series = [{name: 'Orijinal · ölçüm', color: 'var(--orig)', line: false, pts: st.orig.map(p => ({x: p.n, y: p.t, lo: p.best, hi: p.maximum}))},
        {name: 'Orijinal · ' + fo.model.id + ' modeli', color: 'var(--orig)', dash: true, dots: false, pts: curve(fo, fo.nmin)}];
      if (fa) series.push({name: META[alt.kind].altName + ' · ölçüm', color: 'var(--alt)', line: false, pts: st.alt.map(p => ({x: p.n, y: p.t, lo: p.best, hi: p.maximum}))},
        {name: META[alt.kind].altName + ' · ' + fa.model.id, color: 'var(--alt)', dash: true, dots: false, pts: curve(fa, fa.nmin)});
      h += labPlot({series, xlog: true, ylog: true, hlines: [{y: lim, label: limLabel}], vlines: Number.isFinite(n1) && n1 > 0 && n1 <= top ? [{x: n1, label: '≈ ' + fmtBig(n1)}] : [], title: 'Kırılma noktası grafiği'});
      h += `<details><summary>Modellerin uyumu</summary><div class="table-wrap"><table><thead><tr><th>Model</th><th>Ortalama göreli hata</th></tr></thead><tbody>${fo.fits.map(f => `<tr><td>${esc(f.id)}${f.id === fo.model.id ? ' ✓' : ''}</td><td>%${(f.err * 100).toFixed(1).replace('.', ',')}</td></tr>`).join('')}</tbody></table></div><p class="mut">Her model için t(n) = a + b·g(n) göreli hataya göre ağırlıklı en küçük karelerle uydurulur. Daha basit bir model en iyinin hatasına çok yakınsa (×1,3 + %3) o seçilir. Süreler ${labLang() === 'python' ? 'Pyodide' : 'bu tarayıcının JavaScript motoru'} ve bu cihaz içindir.</p></details>`;
    }
  }
  return h;
}
function bpBind(root) {
  root.querySelector('#bp-limit').onchange = e => { S.bpLimit = +e.target.value; labRender(); };
  root.querySelector('#bp-run').onclick = () => labTask('bp', async st => {
    const alt = labVerifiedFinding(), maxN = labLang() === 'python' ? 262144 : 1048576, deadline = performance.now() + 20000;
    st.orig = []; if (alt) st.alt = [];
    const variants = [{key: 'orig', src: S.src}].concat(alt ? [{key: 'alt', src: alt.altSrc}] : []), stopped = new Set();
    for (let n = 64, i = 0; n <= maxN && stopped.size < variants.length && performance.now() < deadline; n *= 2, i++) {
      for (const v of variants) {
        if (stopped.has(v.key)) continue;
        setStatus(`Kırılma noktası · ${v.key === 'orig' ? 'orijinal' : 'alternatif'} · n=${fmtN(n)}…`);
        const r = await Engine.call({...labBase(), op: 'bench', src: v.src, n, repeats: 3, cap: 2}, 40000);
        if (r.err) { if (!st[v.key].length) throw new Error('Fonksiyon üretilen girdilerle çalışmadı: ' + r.err); stopped.add(v.key); continue; }
        st[v.key].push({n, t: r.t, best: r.best, maximum: r.maximum});
        if (r.t > 0.4 || r.over) stopped.add(v.key);
      }
      progress(i + 1, Math.log2(maxN / 64) + 1); labRender();
    }
  }, labRender);
}

// ---------------------------------------------------------------- 2) worst-case input hunter
function huntSupported() {
  if (labLang() === 'python') return true;
  return Array.isArray(S.custom) && S.custom.every(v => Array.isArray(v) && v.every(x => typeof x === 'number'));
}
const recipeText = r => {
  const k = r.bases.length;
  const parts = r.bases.map((b, p) => `${k > 1 ? (p + 1) + '. parametre ' : ''}${HUNT_BASES[b].label}`);
  r.ops.forEach(o => parts.push(`${k > 1 ? (o.p + 1) + '. parametre: ' : ''}${HUNT_OPS[o.op].label}${o.op === 'copyOf' ? ` (${o.q + 1}. parametre)` : ''}`));
  return parts.join(' → ');
};
function huntHTML() {
  const st = S.lab.hunt, alt = labVerifiedFinding();
  let h = `<p>Araç, fonksiyonunu en çok yavaşlatan girdiyi kendisi arar. Tek bir somut girdi yerine <b>boyuttan bağımsız bir tarif</b> (ör. "benzersiz, azalan sıralı, diğer listeyle ortak eleman yok") aranır; böylece bulunan kalıp her boyutta yeniden üretilip büyümesi ölçülebilir.</p>`;
  if (!huntSupported()) return h + '<div class="msg">JavaScript\'te bu deney yalnızca test girdisindeki tüm parametreler sayı dizisiyse çalışır.</div>';
  h += `<div class="row2"><button class="primary" id="hunt-run">${st?.best ? 'Yeniden ara' : 'En kötü girdiyi ara'}</button><span class="mut">≈ 35 aday tarif denenir, en yavaş kalıp 5 boyutta yeniden ölçülür (yaklaşık 5–40 sn).</span></div>`;
  h += runState(st);
  if (st?.tried?.length) {
    const sorted = [...st.tried].sort((a, b) => b.t - a.t), best = sorted[0], base = st.tried.find(x => x.key === st.randomKey);
    const ratio = base ? best.t / base.t : null;
    h += `<div class="headline"><span class="big">${fmtX(ratio)}</span><span>daha yavaş: bulunan en kötü kalıp, rastgele girdiye göre (n = ${fmtN(st.n)})</span></div>`;
    h += `<h3>En kötü senaryon</h3><ul class="pattern">${describeArrays(huntMaterialize(best.recipe, Math.min(st.n, 400), S.A.P.params.length, 1)).map(d => `<li><b>${esc(S.A.P.params[d.param] || (d.param + 1) + '. parametre')}</b>: ${esc(d.text)}</li>`).join('')}</ul><p class="mut">Tarif: ${esc(recipeText(best.recipe))}</p>`;
    if (st.scale) {
      const fr = fitComplexity(st.scale.random), fw = fitComplexity(st.scale.worst), fa = st.scale.alt ? fitComplexity(st.scale.alt) : null;
      h += `<p class="growth">Büyüme · rastgele girdi: <b>${fr ? esc(fr.model.id) : '—'}</b> · en kötü kalıp: <b>${fw ? esc(fw.model.id) : '—'}</b>${fa ? ` · ${esc(META[alt.kind].altName)} en kötü kalıpta: <b>${esc(fa.model.id)}</b>` : ''}</p>`;
      if (st.scale.alt) {
        const last = st.scale.worst.at(-1), la = st.scale.alt.find(p => p.n === last.n);
        if (la) h += `<p class="msg ok-msg">Önerilen ${esc(META[alt.kind].altName)} aynı en kötü girdide (n = ${fmtN(last.n)}) ${fmtX(last.t / la.t)} ${last.t >= la.t ? 'daha hızlı' : 'daha yavaş'}.</p>`;
      }
      const series = [{name: 'Rastgele girdi', color: 'var(--mut)', pts: st.scale.random.map(p => ({x: p.n, y: p.t}))}, {name: 'En kötü kalıp', color: 'var(--bad)', pts: st.scale.worst.map(p => ({x: p.n, y: p.t}))}];
      if (st.scale.alt) series.push({name: META[alt.kind].altName + ' · en kötü kalıp', color: 'var(--alt)', pts: st.scale.alt.map(p => ({x: p.n, y: p.t}))});
      h += labPlot({series, xlog: true, ylog: true, title: 'En kötü kalıbın büyümesi'});
    }
    h += `<div class="row2"><button class="ghost" id="hunt-use">Bu kalıbı test girdisi yap (12 eleman)</button><span class="mut" id="hunt-used"></span></div>`;
    h += `<details><summary>Denenen ${st.tried.length} tarifin en yavaş 6'sı</summary><div class="table-wrap"><table><thead><tr><th>Tarif</th><th>Süre</th><th>Rastgeleye göre</th></tr></thead><tbody>${sorted.slice(0, 6).map(x => `<tr><td>${esc(recipeText(x.recipe))}</td><td>${fmtT(x.t)}</td><td>${base ? fmtX(x.t / base.t) : '—'}</td></tr>`).join('')}</tbody></table></div>
      <p class="mut">PerfFuzz kod kapsamı sayaçlarını, Singularity ise girdi kalıplarını arar. Burada maliyet ölçüsü ölçülen süredir (3 ölçümün medyanı); arama, en yavaş tariflerden rastgele değişikliklerle (taban dağılımı değiştir, sırala, ters çevir, ortak elemanları kaldır, tekrar ekle…) ilerler. Bulunan kalıp kesin en kötü durum değildir; denenen tarifler arasındaki en kötüsüdür.</p></details>`;
  }
  return h;
}
function huntBind(root) {
  root.querySelector('#hunt-use')?.addEventListener('click', () => {
    const best = [...S.lab.hunt.tried].sort((a, b) => b.t - a.t)[0];
    $('input').value = JSON.stringify(huntMaterialize(best.recipe, 12, S.A.P.params.length, 1));
    root.querySelector('#hunt-used').textContent = 'Test girdisi alanına yazıldı. Kodun değişmedi.';
  });
  root.querySelector('#hunt-run')?.addEventListener('click', () => labTask('hunt', async st => {
    const k = S.A.P.params.length, rnd = labRng(Date.now() & 0xffff), alt = labVerifiedFinding();
    const measure = async (recipe, n, src = S.src) => {
      const r = await Engine.call({...labBase(), op: 'bench', src, n, repeats: 3, cap: 1, args: huntMaterialize(recipe, n, k, 1)}, 30000);
      if (r.err) throw new Error('Fonksiyon üretilen girdiyle hata verdi: ' + r.err);
      return r.t;
    };
    const randomRecipe = {bases: Array(k).fill('random'), ops: []};
    // Choose a size where a random input takes about a millisecond, so differences are measurable.
    let n = 32;
    for (; n < 4096; n *= 2) { setStatus(`Kötü girdi avcısı · uygun boyut aranıyor (n=${n})…`); if (await measure(randomRecipe, n) > 1e-3) break; }
    st.n = n; st.tried = []; st.randomKey = huntKey(randomRecipe);
    const seen = new Set(), queue = huntSeeds(k), total = queue.length + 24 + 15;
    let i = 0;
    const tryRecipe = async recipe => {
      const key = huntKey(recipe); if (seen.has(key)) return; seen.add(key);
      setStatus(`Kötü girdi avcısı · tarif ${st.tried.length + 1}: ${recipeText(recipe)}`);
      st.tried.push({recipe, key, t: await measure(recipe, n)}); progress(++i, total);
      if (st.tried.length % 4 === 0) labRender();
    };
    for (const r of queue) await tryRecipe(r);
    for (let g = 0, guard = 0; g < 24 && guard < 200; guard++) {
      const top = [...st.tried].sort((a, b) => b.t - a.t).slice(0, 4);
      const child = huntMutate(top[(rnd() * top.length) | 0].recipe, rnd, k);
      if (seen.has(huntKey(child))) continue;
      await tryRecipe(child); g++;
    }
    const best = [...st.tried].sort((a, b) => b.t - a.t)[0];
    st.best = best; labRender();
    // Singularity: regenerate the pattern at growing sizes and compare its growth with random input.
    st.scale = {random: [], worst: []}; if (alt) st.scale.alt = [];
    for (const m of [n / 4, n / 2, n, n * 2, n * 4].map(x => Math.max(8, Math.round(x)))) {
      setStatus(`Kötü girdi avcısı · kalıp büyütülüyor (n=${fmtN(m)})…`);
      const tw = await measure(best.recipe, m); st.scale.worst.push({n: m, t: tw});
      st.scale.random.push({n: m, t: await measure(randomRecipe, m)});
      if (alt) st.scale.alt.push({n: m, t: await measure(best.recipe, m, alt.altSrc)});
      progress(++i, total); labRender();
      if (tw > 1.5) break;
    }
  }, labRender));
}

// ---------------------------------------------------------------- 3) operation profile, selector, synthesis
const OP_LABELS = {in: 'üyelik (in)', append: 'sona ekleme', pop0: 'baştan çıkarma', insert0: 'başa ekleme', insert: 'araya ekleme', count: 'count', index: 'index', remove: 'remove', pop: 'sondan çıkarma', iter: 'baştan sona dolaşma', sum: 'sum()', min: 'min()', max: 'max()', sorted: 'sorted()', add: 'add', get: 'anahtarla okuma', set: 'anahtara yazma', build: 'kurulum', popleft: 'popleft', appendleft: 'appendleft', discard: 'discard', extend: 'extend', sort: 'sort', clear: 'clear', reverse: 'reverse'};
const REDUNDANT_FIX = {in: 'bir kez <code>set</code>\'e çevir', count: 'bir kez <code>Counter</code> ile say', index: 'bir kez <code>{değer: konum}</code> sözlüğü kur', remove: 'silmeler için <code>set</code>/<code>dict</code> kullan', iter: 'döngüden önce bir kez hesapla veya indeks kur', sum: 'toplamı döngüden önce bir kez hesapla', min: 'en küçüğü bir kez hesapla veya <code>heapq</code> kullan', max: 'en büyüğü bir kez hesapla', sorted: 'döngüden önce bir kez sırala'};
const structName = (o, lab) => o.structs[lab]?.name || (lab.includes('#') ? o.structs[lab]?.type || lab : lab);
function opsHTML() {
  const st = S.lab.ops;
  let h = `<p>Kodun, girdiyi izleyen sarmalayıcı koleksiyonlarla bir kez çalıştırılır ve her liste/set/sözlük üzerindeki <b>her işlem kaydedilir</b>. Bu kayıttan üç sonuç çıkar: değişmeyen veriyi tekrar tekrar tarayan satırlar, işlem profiline göre en hızlı yapı ve iş yüküne özel birleşik bir yapı önerisi.</p>`;
  if (labLang() !== 'python') return h + pyOnly('İşlem profili');
  h += `<div class="row2"><button class="primary" id="ops-run">${st?.log ? 'Yeniden kaydet' : 'İşlem profilini çıkar'}</button><span class="mut">n = 300 elemanlı üretilmiş girdiyle; işlem başına maliyetler bu cihazda ölçülür (~1 sn).</span></div>`;
  h += runState(st);
  const o = st?.log; if (!o) return h;
  if (o.error) h += `<div class="msg err">Kod çalışırken hata: ${esc(o.error)}</div>`;
  // (a) repeated work
  h += `<h3>1 · Tekrarlanan iş <span class="mut">(Toddler)</span></h3>`;
  if (!o.redundant.length && !o.memo.length) h += '<p class="mut">Değişmeyen bir yapının aynı satırdan tekrar tekrar tarandığı bir yer bulunmadı.</p>';
  h += o.redundant.map(r => `<div class="finding-row"><span class="badge ${r.unchanged ? 'bad' : 'warn'}">satır ${r.line}</span> <b>${esc(structName(o, r.struct))}</b> ${r.unchanged ? 'hiç değişmeden' : 'arada değişerek'} <b>${fmtN(r.scans)}</b> kez ${esc(OP_LABELS[r.op] || r.op)} ile tarandı · toplam ${fmtN(r.cost)} eleman okuması.
    <span class="mut">${r.unchanged ? 'Her tarama aynı sonucu aynı veriden yeniden hesaplıyor. Öneri: ' + (REDUNDANT_FIX[r.op] || 'sonucu bir kez hesapla') + '.' : 'Yapı her turda değiştiği için tek seferlik bir dönüşüm yetmez; aşağıdaki birleşik yapı önerisine bak.'}</span></div>`).join('');
  h += o.memo.map(m => `<div class="finding-row"><span class="badge bad">satır ${m.line}</span> <code>${esc(m.func)}()</code> ${fmtN(m.calls)} çağrının <b>${fmtN(m.repeated)}</b> tanesinde daha önce görülen argümanlarla çağrıldı (yalnızca ${fmtN(m.distinct)} farklı argüman). <span class="mut">Öneri: <code>@functools.lru_cache</code> veya bir sözlükle önbellek.</span></div>`).join('');
  // (b) profile table
  const labs = Object.keys(o.structs).filter(l => o.structs[l].totals.ops > 0);
  h += `<h3>2 · İşlem profili</h3><div class="table-wrap"><table><thead><tr><th>Yapı</th><th>İşlemler</th><th>Karşılaştırma</th><th>Kaydırma</th><th>Hash</th></tr></thead><tbody>${labs.map(l => { const s = o.structs[l]; return `<tr><td><b>${esc(structName(o, l))}</b> <span class="mut">${esc(s.type)}</span></td><td>${Object.entries(s.profile).map(([op, c]) => `${esc(OP_LABELS[op] || op)} × ${fmtN(c)}`).join(', ')}</td><td>${fmtN(s.totals.compare)}</td><td>${fmtN(s.totals.shift)}</td><td>${fmtN(s.totals.hash)}</td></tr>`; }).join('')}</tbody></table></div>`;
  // (c) selector
  const target = labs.filter(l => o.structs[l].type === 'list').sort((a, b) => { const c = s => s.totals.compare + s.totals.shift + s.totals.read; return c(o.structs[b]) - c(o.structs[a]); })[0];
  if (target && st.cal) {
    const s = o.structs[target], pred = predictStructures(s.profile, Math.max(8, s.initLen || 300), st.cal);
    const base = pred.rows.find(r => r.kind === 'list')?.total;
    h += `<h3>3 · Akıllı seçici <span class="mut">(Brainy, CollectionSwitch)</span></h3><p>En çok iş yapan yapı <b>${esc(structName(o, target))}</b>. İşlem sayıları × bu cihazda ölçülen işlem maliyetleri:</p>
      <div class="table-wrap"><table><thead><tr><th>Yapı</th><th>Tahmini süre</th><th>Liste ile kıyas</th><th>Not</th></tr></thead><tbody>${pred.rows.sort((a, b) => (a.total ?? 1e9) - (b.total ?? 1e9)).map(r => `<tr${pred.best && r.kind === pred.best.kind ? ' class="winner-row"' : ''}><td>${esc(r.kind)}${pred.best && r.kind === pred.best.kind ? ' ✓' : ''}</td><td>${r.total == null ? '—' : fmtT(r.total)}</td><td>${r.total == null || !base ? '—' : fmtX(base / r.total)}</td><td class="mut">${r.total == null ? 'desteklemiyor: ' + r.missing.map(m => esc(OP_LABELS[m] || m)).join(', ') : esc(r.note)}</td></tr>`).join('')}</tbody></table></div>
      <p class="mut">Brainy bu kararı makine öğrenmesiyle, CollectionSwitch işlem başına maliyet modelleriyle verir; burada ikincisine benzer bir model kullanılır. Tek bir hazır yapı tüm işlemleri desteklemiyorsa aşağıdaki birleşik yapıya bak.</p>`;
  }
  // (d) synthesis
  const sy = o.synth;
  h += `<h3>4 · Özel yapı sentezi <span class="mut">(Cozy, sınırlı sürüm)</span></h3>`;
  if (!sy) h += '<p class="mut">Kaydedilen işlemlerde birleşik bir yapının hızlandırabileceği bir liste kullanımı bulunmadı.</p>';
  else {
    h += `<p><b>${esc(structName(o, sy.struct))}</b> listesi için kaydedilen işlemlere göre bir araya getirilen bileşenler: ${sy.parts.map(p => `<span class="tag">${esc(p.name)} · ${esc(p.gain)}</span>`).join(' ')}</p>`;
    const gain = sy.baseline / sy.synth, wins = gain > 1.1;
    h += `<div class="headline ${wins ? 'good' : 'warn'}"><span class="big">${fmtX(wins ? gain : 1 / gain)}</span><span>${wins ? 'daha hızlı' : gain < 0.9 ? 'daha yavaş' : 'fark yok'}: kaydedilen ${fmtN(sy.ops)} işlem iki yapıda yeniden oynatıldı (liste ${fmtT(sy.baseline)}, OzelYapi ${fmtT(sy.synth)}). ${sy.same ? '<span class="badge ok">Tüm cevaplar aynı</span>' : '<span class="badge bad">Cevaplar farklı · öneriyi kullanma</span>'}${wins ? '' : '<br><span class="mut">Bu iş yükünde yapı küçük kaldığı için ek indeksleri güncel tutmanın maliyeti kazancı aşıyor; bu boyutta liste yeterli.</span>'}</span></div>`;
    h += `<details open><summary>Önerilen sınıf · koduna uygulanmadı</summary>${codeBlock(sy.code.trim())}<button class="ghost" id="ops-copy">Sınıfı kopyala</button> <span class="mut" id="ops-copied"></span></details>`;
    h += `<p class="mut">Cozy, sorgu tanımından veri yapısı sentezler ve doğruluğunu kanıtlar. Bu sınırlı sürüm yalnızca hazır bileşenleri (deque, set, Counter, konum sözlüğü, tutulan toplam, heapq, bisect) birleştirir ve kanıt yerine kaydedilen işlem dizisini iki yapıda oynatıp cevapları karşılaştırır.${sy.truncated ? ' İşlem kaydı sınıra ulaştığı için ilk kısmı oynatıldı.' : ''}</p>`;
  }
  return h;
}
function opsBind(root) {
  root.querySelector('#ops-copy')?.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(S.lab.ops.log.synth.code); root.querySelector('#ops-copied').textContent = 'Kopyalandı.'; } catch { root.querySelector('#ops-copied').textContent = 'Kopyalanamadı; kodu yukarıdan seçebilirsin.'; }
  });
  root.querySelector('#ops-run')?.addEventListener('click', () => labTask('ops', async st => {
    setStatus('İşlem profili · kod izleyici koleksiyonlarla çalıştırılıyor…');
    st.log = await Engine.call({...labBase(), op: 'oplog', src: S.src, n: 300, synth: true, limit: 50}, 40000); progress(1, 2);
    setStatus('İşlem profili · işlem başına maliyetler ölçülüyor…');
    S.labCal = S.labCal || await Engine.call({op: 'calibrate'}, 40000); st.cal = S.labCal; progress(2, 2);
  }, labRender));
}

// ---------------------------------------------------------------- 4) structure internals
let labAnim = null;
function stopLabAnim() { if (labAnim) clearInterval(labAnim); labAnim = null; }
function mainStruct(o) {
  // The structure that does the most work, ignoring plain iteration over the input.
  const score = l => { const t = o.structs[l].totals; return t.compare + t.shift + t.hash; };
  return Object.keys(o.structs).filter(l => o.ops.some(e => e.s === l && e.op !== 'iter')).sort((a, b) => score(b) - score(a))[0] || null;
}
function structState(o, lab, upto) {
  const s = o.structs[lab], ops = o.ops.filter(e => e.s === lab), type = s.type;
  const st = {type, work: 0, last: null, events: []};
  if (type === 'list') st.cells = [...s.init];
  if (type === 'set' || type === 'dict' || type === 'Counter') st.model = new SetModel();
  if (type === 'deque') st.model = new DequeModel(s.initLen), st.cells = [...s.init];
  let shown = 0;
  for (const e of o.ops.slice(0, upto + 1)) {
    if (e.s !== lab) continue;
    shown++;
    st.work += opWork(e); st.last = {...e};
    if (type === 'list') {
      if (e.op === 'append') st.cells.push(e.x);
      else if (e.op === 'pop0' || e.op === 'pop' || e.op === 'remove') { if (e.i >= 0) st.cells.splice(e.i, 1); }
      else if (e.op === 'insert0' || e.op === 'insert') st.cells.splice(e.i, 0, e.x);
      if (e.resized) st.last.note = `kapasite doldu, yeni alan ayrıldı (${e.cap} yuva) ve elemanlar kopyalandı`;
    } else if (st.model instanceof SetModel) {
      if (e.op === 'build') { let rs = null; (e.vals || []).forEach((v, j) => { const r = st.model.insert(e.hs?.[j] ?? j, v); if (r.resized) rs = r.resized; }); st.last.note = `${e.n} eleman hashlenip yuvalara yerleşti${rs ? ` · tablo ${rs.to} yuvaya büyüdü` : ''}`; }
      else if (e.op === 'add' || e.op === 'set') { const r = st.model.insert(e.h ?? 0, e.x); st.last.slot = r.slot; st.last.probes = r.probes; if (r.resized) st.last.note = `doluluk 3/5'i geçti: tablo ${r.resized.from} → ${r.resized.to} yuvaya büyüdü (yeniden hashleme)`; }
      else if (e.op === 'discard' || e.op === 'remove') { const r = st.model.remove(e.h ?? 0, e.x); st.last.slot = r.slot; }
      else { const r = st.model.lookup(e.h ?? 0, e.x); st.last.slot = r.slot; st.last.probes = r.probes; }
    } else if (type === 'deque') {
      const r = e.op === 'popleft' ? st.model.popleft() : e.op === 'pop' ? st.model.pop() : e.op === 'appendleft' ? st.model.appendleft() : e.op === 'append' ? st.model.append() : {};
      if (e.op === 'popleft') st.cells.shift(); else if (e.op === 'pop') st.cells.pop(); else if (e.op === 'append') st.cells.push(e.x); else if (e.op === 'appendleft') st.cells.unshift(e.x);
      if (r.newBlock) st.last.note = 'yeni 64 yuvalık blok bağlandı'; if (r.freedBlock) st.last.note = 'boşalan blok bırakıldı';
    }
  }
  st.count = shown;
  return st;
}
function opSentence(e) {
  if (!e) return 'Henüz işlem yok.';
  const x = e.x != null ? `<code>${esc(e.x)}</code>` : '';
  switch (e.op) {
    case 'in': return e.t === 'list' || e.t === 'deque' ? `${x} aranıyor: ${fmtN(e.cmp || 0)} eleman tek tek karşılaştırıldı (${e.i >= 0 ? 'bulundu' : 'yok'}).` : `${x} aranıyor: hash → ${e.slot} numaralı yuva, ${e.probes || 1} yoklama (${e.i >= 0 ? 'bulundu' : 'yok'}).`;
    case 'pop0': return `Baştan ${x} çıkarıldı: kalan ${fmtN(e.shift || 0)} eleman birer sola kaydırıldı.`;
    case 'insert0': return `Başa ${x} eklendi: ${fmtN(e.shift || 0)} eleman sağa kaydırıldı.`;
    case 'popleft': return `Baştan ${x} çıkarıldı: yalnızca sol işaretçi ilerledi, kaydırma yok.`;
    case 'appendleft': return `Başa ${x} eklendi: sol işaretçi geri gitti, kaydırma yok.`;
    case 'append': return `Sona ${x} eklendi.`;
    case 'add': return `${x} eklendi: hash → ${e.slot} numaralı yuva.`;
    case 'count': return `${x} sayıldı: listenin ${fmtN(e.cmp || 0)} elemanı tarandı.`;
    case 'index': return `${x} konumu arandı: ${fmtN(e.cmp || 0)} karşılaştırma.`;
    case 'remove': return `${x} silindi: ${fmtN(e.cmp || 0)} karşılaştırma + ${fmtN(e.shift || 0)} kaydırma.`;
    case 'get': return `${x} anahtarı okundu: hash → ${e.slot} numaralı yuva.`;
    case 'build': return 'Yapı kuruldu.';
    case 'iter': return `Baştan sona dolaşıldı (${fmtN(e.n)} eleman).`;
    default: return esc(OP_LABELS[e.op] || e.op) + '.';
  }
}
function structView(st) {
  const e = st.last;
  if (st.type === 'list' || st.type === 'deque') {
    const max = 40, cells = st.cells.slice(0, max);
    const scanned = e && (e.op === 'in' || e.op === 'index' || e.op === 'count' || e.op === 'remove') ? Math.min(e.cmp || 0, max) : 0;
    let h = '<div class="cells live">' + cells.map((v, i) => `<span class="value-cell${i < scanned ? ' scanned' : ''}${e && (e.op === 'in' || e.op === 'index' || e.op === 'remove') && i === e.i ? ' hit' : ''}${e && (e.op === 'pop0' || e.op === 'insert0') && st.type === 'list' ? ' shifted' : ''}${e && (e.op === 'append') && i === cells.length - 1 && st.cells.length <= max ? ' new' : ''}">${esc(v)}</span>`).join('') + (st.cells.length > max ? `<span class="mut">… +${st.cells.length - max}</span>` : '') + '</div>';
    if (st.type === 'deque') {
      const m = st.model;
      h += `<div class="blocks">${Array.from({length: Math.min(m.blocks, 6)}, (_, b) => { const from = b === 0 ? m.left : 0, to = b === m.blocks - 1 ? m.right : 63; return `<div class="block" title="blok ${b + 1}: ${Math.max(0, to - from + 1)} dolu yuva"><i style="left:${from / 64 * 100}%;width:${Math.max(0, to - from + 1) / 64 * 100}%"></i></div>`; }).join('')}${m.blocks > 6 ? `<span class="mut">+${m.blocks - 6} blok</span>` : ''}</div><p class="mut">${m.blocks} blok × 64 yuva · sol işaretçi ${m.left}, sağ işaretçi ${m.right}</p>`;
    }
    return h;
  }
  const m = st.model, show = Math.min(m.size, 128);
  return `<div class="slots" style="--cols:${Math.min(16, show)}">${m.slots.slice(0, show).map((s, i) => `<span class="slot${s && !s.dummy ? ' full' : ''}${e && e.slot === i ? (e.i === -1 ? ' miss' : ' hit') : ''}" title="yuva ${i}${s && !s.dummy ? ': ' + esc(s.key) : ''}">${s && !s.dummy ? esc(String(s.key).slice(0, 4)) : ''}</span>`).join('')}</div><p class="mut">${m.size} yuvalı hash tablosu${m.size > show ? ` (ilk ${show} gösteriliyor)` : ''} · dolu ${m.slots.filter(s => s && !s.dummy).length}</p>`;
}
function insideHTML() {
  const st = S.lab.inside, f = labVerifiedFinding();
  let h = `<p>Kod, <b>özel test girdinle</b> çalıştırılır ve ana veri yapısına yapılan her işlem kaydedilir. Sonra bu işlemler yapının içinde oynatılır: listede elemanların tek tek tarandığını ve kaydığını, set'te hash'in doğrudan bir yuvaya gittiğini, deque'de yalnızca işaretçinin ilerlediğini görürsün.</p>`;
  if (labLang() !== 'python') return h + pyOnly('Yapının içini izleme');
  h += `<div class="row2"><button class="primary" id="in-run">${st?.orig ? 'Yeniden kaydet' : 'İşlemleri kaydet ve oynat'}</button><span class="mut">${f ? `Orijinal ile ${esc(META[f.kind].altName)} alternatifi yan yana oynatılır.` : 'Doğrulanmış bir alternatif yok; yalnızca orijinal oynatılır.'}</span></div>`;
  h += runState(st);
  if (!st?.orig) return h;
  const sides = [['orig', 'Orijinal', st.orig]].concat(st.alt ? [['alt', META[f.kind].altName, st.alt]] : []);
  const max = Math.max(...sides.map(([, , o]) => o.ops.length));
  h += `<div class="row2"><button class="ghost" data-a="play">Oynat</button><button class="ghost" data-a="prev">←</button><button class="ghost" data-a="next">→</button><label>Hız <select data-a="speed"><option value="700">Yavaş</option><option value="300" selected>Normal</option><option value="80">Hızlı</option></select></label><span class="mut" data-a="pos"></span></div><input type="range" min="0" max="${Math.max(0, max - 1)}" value="${S.insideStep || 0}" data-a="seek" aria-label="İşlem adımı">`;
  h += `<div class="cols inside">${sides.map(([key, label]) => `<div data-side="${key}"><p class="ctitle ${key === 'orig' ? 'o' : 'a'}">${esc(label)}</p><div data-view></div></div>`).join('')}</div>`;
  h += `<div class="workbars" data-a="bars"></div><p class="mut">Hash tablosu, CPython'un set algoritmasının sadeleştirilmiş modelidir (8 yuvayla başlar, doluluk 3/5'i geçince büyür; çakışmada burada doğrusal yoklama gösterilir, CPython ayrıca karıştırma kullanır). Liste kapasitesi ve işlem sayıları gerçek çalıştırmadan gelir. İlk ${sides[0][2].ops.length} işlem oynatılır; toplamlar tüm çalıştırmayı kapsar.</p>`;
  return h;
}
function insideBind(root) {
  root.querySelector('#in-run')?.addEventListener('click', () => labTask('inside', async st => {
    const f = labVerifiedFinding(), base = {...labBase(), queries: 'custom', op: 'oplog', limit: 300};
    setStatus('Yapının içi · orijinal kaydediliyor…');
    st.orig = await Engine.call({...base, src: S.src});
    if (f) { setStatus('Yapının içi · alternatif kaydediliyor…'); st.alt = await Engine.call({...base, src: f.altSrc}); }
    S.insideStep = 0;
  }, labRender));
  const st = S.lab.inside; if (!st?.orig || st.running) return;
  const sides = [['orig', st.orig]].concat(st.alt ? [['alt', st.alt]] : []);
  const mains = Object.fromEntries(sides.map(([k, o]) => [k, mainStruct(o)]));
  const max = Math.max(...sides.map(([, o]) => o.ops.length));
  const q = a => root.querySelector(`[data-a="${a}"]`);
  const totalWork = o => { const t = Object.values(o.structs).reduce((s, x) => ({c: s.c + x.totals.compare + x.totals.shift + x.totals.read, h: s.h + x.totals.hash}), {c: 0, h: 0}); return t.c + t.h; };
  const draw = () => {
    const i = S.insideStep || 0; q('seek').value = i; q('pos').textContent = `İşlem ${Math.min(i + 1, max)} / ${max}`;
    const works = {};
    for (const [key, o] of sides) {
      const panel = root.querySelector(`[data-side="${key}"] [data-view]`), lab = mains[key];
      if (!lab) { panel.innerHTML = '<p class="mut">Kaydedilen bir yapı işlemi yok.</p>'; works[key] = 0; continue; }
      const idx = Math.min(i, o.ops.length - 1), s = structState(o, lab, idx);
      let work = 0; for (const e of o.ops.slice(0, idx + 1)) work += opWork(e);
      works[key] = work;
      panel.innerHTML = `<p><b>${esc(structName(o, lab))}</b> <span class="mut">${esc(s.type)} · ${s.type === 'list' || s.type === 'deque' ? s.cells.length + ' eleman' : ''}</span></p>${structView(s)}<p class="opline">${s.last?.s === lab || s.last ? opSentence(s.last) : ''}${s.last?.note ? ` <span class="badge warn">${esc(s.last.note)}</span>` : ''}</p>`;
    }
    const top = Math.max(1, ...Object.values(works));
    q('bars').innerHTML = sides.map(([key, o]) => `<div class="workbar"><span>${key === 'orig' ? 'Orijinal' : esc(META[labVerifiedFinding().kind].altName)}</span><i class="${key === 'orig' ? 'o' : 'a'}" style="width:${works[key] / top * 100}%"></i><b>${fmtN(works[key])}</b> <span class="mut">iş birimi · tüm çalıştırma: ${fmtN(totalWork(o))}</span></div>`).join('') + '<p class="mut">İş birimi = eleman karşılaştırması + kaydırılan eleman + hash hesaplaması.</p>';
  };
  const pause = () => { stopLabAnim(); q('play').textContent = 'Oynat'; };
  q('play').onclick = () => { if (labAnim) { pause(); return; } if ((S.insideStep || 0) >= max - 1) S.insideStep = 0; q('play').textContent = 'Duraklat'; labAnim = setInterval(() => { if ((S.insideStep || 0) >= max - 1) { pause(); return; } S.insideStep++; draw(); }, +q('speed').value); };
  q('next').onclick = () => { pause(); S.insideStep = Math.min(max - 1, (S.insideStep || 0) + 1); draw(); };
  q('prev').onclick = () => { pause(); S.insideStep = Math.max(0, (S.insideStep || 0) - 1); draw(); };
  q('seek').oninput = () => { pause(); S.insideStep = +q('seek').value; draw(); };
  q('speed').onchange = () => { if (labAnim) { pause(); q('play').click(); } };
  draw();
}

// ---------------------------------------------------------------- 5) what if this line were faster (Coz)
function cozHTML() {
  const st = S.lab.coz;
  let h = `<p>Satır profili çıkarılır; bir satır seçip hızlandırma oranını kaydırınca <b>bütün fonksiyonun ne kadar hızlanacağı</b> hesaplanır. Böylece optimizasyon emeğini nereye harcayacağını önceden görürsün.</p>`;
  if (labLang() !== 'python') return h + pyOnly('Satır profili');
  h += `<div class="row2"><button class="primary" id="coz-run">${st?.prof ? 'Yeniden profille' : 'Satır profilini çıkar'}</button><span class="mut">n = ${fmtN(st?.n || 1000)} elemanlı üretilmiş girdiyle.</span></div>`;
  h += runState(st);
  const P = st?.prof; if (!P) return h;
  if (P.error) h += `<div class="msg err">${esc(P.error)}</div>`;
  const lines = P.lines.filter(l => l.share > 0).sort((a, b) => b.share - a.share);
  if (!lines.length) return h + '<p class="mut">Satır payı ölçülemedi.</p>';
  const sel = S.cozLine && lines.find(l => l.line === S.cozLine) ? S.cozLine : lines[0].line, line = lines.find(l => l.line === sel), factor = S.cozFactor || 2;
  const sp = amdahl(line.share, factor === 100 ? Infinity : factor), src = S.src.split('\n');
  h += `<div class="cozwrap"><div>${S.src.split('\n').map((l, i) => { const L = P.lines.find(x => x.line === i + 1); return `<button class="cozline${i + 1 === sel ? ' sel' : ''}" data-line="${i + 1}" ${L ? '' : 'disabled'}><b class="number">${i + 1}</b><span class="bar" style="width:${L ? Math.max(1, L.share * 100) : 0}%"></span><code>${esc(l) || ' '}</code><span class="share">${L ? '%' + Math.round(L.share * 100) : ''}</span></button>`; }).join('')}</div></div>`;
  h += `<div class="row2"><label>Satır ${sel} şu kadar hızlı olsaydı: <input type="range" id="coz-f" min="1" max="7" step="1" value="${[1, 1.25, 1.5, 2, 4, 10, 100].indexOf(factor) + 1 || 4}"> <b>${factor === 100 ? 'tamamen kaldırılsaydı' : fmtX(factor)}</b></label></div>`;
  h += `<div class="headline"><span class="big">${fmtX(sp)}</span><span>bütün fonksiyon hızlanırdı · satır ${sel}, sürenin %${Math.round(line.share * 100)}'ini kullanıyor (<code>${esc((src[sel - 1] || '').trim())}</code>)</span></div>`;
  h += `<h3>Hangi satıra yatırım yapmalı?</h3><div class="table-wrap"><table><thead><tr><th>Satır</th><th>Pay</th><th>2× hızlansa</th><th>Tamamen kaldırılsa</th></tr></thead><tbody>${lines.slice(0, 6).map(l => `<tr><td>${l.line} · <code>${esc((src[l.line - 1] || '').trim().slice(0, 50))}</code></td><td>%${Math.round(l.share * 100)}</td><td>${fmtX(amdahl(l.share, 2))}</td><td>${fmtX(amdahl(l.share, Infinity))}</td></tr>`).join('')}</tbody></table></div>`;
  h += `<p class="mut">Coz, çok iş parçacıklı programlarda diğer kodu yavaşlatarak bir satırı "sanal olarak" hızlandırır ve etkisini ölçer. Tek iş parçacıklı bir fonksiyonda bu deney Amdahl yasasına indirgenir: toplam hızlanma = 1 / ((1 − pay) + pay / oran). Paylar satır izleyiciyle ölçülür; izleyici kısa satırları göreli olarak ağırlaştırabilir.</p>`;
  return h;
}
function cozBind(root) {
  root.querySelector('#coz-run')?.addEventListener('click', () => labTask('coz', async st => {
    st.n = Math.min(1000, Math.max(...(S.sizes?.length ? S.sizes : [1000])));
    setStatus('Satır profili çıkarılıyor…');
    st.prof = await Engine.call({...labBase(), op: 'profile', src: S.src, n: st.n}, 30000);
  }, labRender));
  root.querySelectorAll('.cozline').forEach(b => b.onclick = () => { S.cozLine = +b.dataset.line; labRender(); });
  const r = root.querySelector('#coz-f'); if (r) r.oninput = () => { S.cozFactor = [1, 1.25, 1.5, 2, 4, 10, 100][+r.value - 1]; labRender(); };
}

// ---------------------------------------------------------------- finding level: crossover + reliability
function labFindingHTML(f) {
  if (S.shared || !f.safe || !Object.values(S.res[f.id].runs).some(r => r.verify?.status === 'same' && r.pts.length)) return '';
  const L = S.res[f.id].lab || {}, alt = META[f.kind].altName;
  let h = `<div class="experiment labx"><h3>Kesişim noktası <span class="mut">· CollectionSwitch (CGO'18)</span></h3><p class="mut">Küçük veride orijinal daha hızlı olabilir. ${esc(alt)}'in tam olarak hangi boyuttan sonra öne geçtiği, boyut ikiye katlanarak ve sonra ikili aramayla bulunur.</p>`;
  h += `<button class="ghost lab-cross" data-f="${f.id}">${L.cross ? 'Yeniden bul' : 'Kesişim noktasını bul'}</button>`;
  const c = L.cross;
  if (c?.running) h += '<p class="mut">Deney sürüyor…</p>';
  if (c?.error) h += `<div class="msg err">${esc(c.error)}</div>`;
  if (c?.pts?.length && !c.running && c.bracket) {
    const br = c.bracket;
    h += br.always === 'alt' ? `<div class="headline"><span class="big">her boyutta</span><span>${esc(alt)} en küçük girdide (n = ${fmtN(c.pts[0].n)}) bile daha hızlı; küçük veride de kaybettirmiyor.</span></div>`
      : br.always === 'orig' ? `<div class="headline"><span class="big">n ≤ ${fmtN(br.lo)}</span><span>denenen tüm boyutlarda orijinal daha hızlı veya eşit. Bu iş yükünde ${esc(alt)}'e geçmek kazandırmıyor.</span></div>`
      : `<div class="headline"><span class="big">n ≈ ${fmtN(c.point)}</span><span>bu boyuttan itibaren <b>${esc(alt)}</b> öne geçiyor. Daha küçük girdilerde orijinal daha hızlı (kesişim ${fmtN(br.lo)} ile ${fmtN(br.hi)} arasında daraltıldı).</span></div>`;
    h += labPlot({series: [{name: 'orijinal / alternatif süre oranı', color: 'var(--accent)', pts: c.pts.map(p => ({x: p.n, y: p.ratio, color: p.ratio > 1 ? 'var(--alt)' : 'var(--orig)'}))}], xlog: true, ylog: true, yfmt: v => fmtX(v), hlines: [{y: 1, label: 'eşit'}], vlines: c.point ? [{x: c.point, label: 'n ≈ ' + fmtN(c.point)}] : [], title: 'Kesişim noktası', height: 220});
    h += '<p class="mut">1\'in üstü: alternatif daha hızlı. Her noktada iki varyant sırayla 5\'er kez ölçülür. Kesişim yakınında fark küçük olduğundan ölçüm gürültüsü birkaç elemanlık kaymaya yol açabilir.</p>';
  }
  h += `</div><div class="experiment labx"><h3>Bu ölçüm güvenilir mi? <span class="mut">· Stabilizer (ASPLOS'13)</span></h3><p class="mut">Ölçüm sırası, girdi verisi ve bellek yerleşimi her turda rastgele değiştirilerek 12 tur yapılır. Sonuç güven aralığıyla verilir; ayrıca orijinal <b>kendisiyle</b> karşılaştırılarak ölçüm gürültüsünün tabanı gösterilir (A/A testi).</p>`;
  h += `<button class="ghost lab-rel" data-f="${f.id}">${L.rel ? 'Yeniden test et' : 'Güvenilirlik testini çalıştır'}</button>`;
  const r = L.rel;
  if (r?.running) h += '<p class="mut">Test sürüyor…</p>';
  if (r?.error) h += `<div class="msg err">${esc(r.error)}</div>`;
  if (r?.orig?.length && !r.running) {
    const v = compareSamples(r.orig, r.alt), aa = compareSamples(r.orig, r.orig2);
    const faster = v.ratio > 1, name = faster ? esc(alt) : 'Orijinal', times = faster ? v.ratio : 1 / v.ratio;
    h += v.verdict === 'real' ? `<div class="headline good"><span class="big">✓ Gerçek</span><span>${name} <b>${fmtX(times)}</b> daha hızlı · %95 güven aralığı ${faster ? fmtX(v.lo) + ' – ' + fmtX(v.hi) : fmtX(1 / v.hi) + ' – ' + fmtX(1 / v.lo)} · ${fmtP(v.p)} (n = ${fmtN(r.n)}, ${r.orig.length} tur)</span></div>`
      : v.verdict === 'tiny' ? `<div class="headline warn"><span class="big">~ Küçük</span><span>Fark istatistiksel olarak var ama yalnızca %${Math.round(Math.abs(v.ratio - 1) * 100)}; pratikte önemsiz olabilir (${fmtP(v.p)}).</span></div>`
      : `<div class="headline bad"><span class="big">✗ Gürültü</span><span>Fark (${fmtX(v.ratio)}) ölçüm gürültüsünden ayırt edilemiyor (${fmtP(v.p)}, güven aralığı ${fmtX(v.lo)} – ${fmtX(v.hi)} 1'i içeriyor). Bu boyutta hız kanıtı yok.</span></div>`;
    h += `<p class="mut">A/A testi: orijinal kendisiyle ${fmtX(aa.ratio)} (aralık ${fmtX(aa.lo)} – ${fmtX(aa.hi)}) → aynı kodun ölçümleri bile ±%${Math.round(Math.max(Math.abs(aa.hi - 1), Math.abs(1 - aa.lo)) * 100)} oynuyor. ${aa.verdict === 'noise' ? 'Beklendiği gibi anlamlı fark çıkmadı.' : 'Aynı kod "farklı" çıktı: bu cihazda ölçümler kararsız, sonuçlara temkinli bak.'}</p>`;
    const strip = (xs, label, color, y) => xs.map(t => ({x: t, y: y + (Math.random() - 0.5) * 0.25, r: 3, title: label + ' · ' + fmtT(t)}));
    h += labPlot({series: [{name: 'Orijinal', color: 'var(--orig)', line: false, pts: strip(r.orig, 'Orijinal', 0, 3)}, {name: 'Orijinal (tekrar, A/A)', color: 'var(--mut)', line: false, pts: strip(r.orig2, 'Orijinal tekrar', 0, 2)}, {name: alt, color: 'var(--alt)', line: false, pts: strip(r.alt, alt, 0, 1)}],
      xlog: true, xlabel: 'tek çağrının süresi', xticks: (() => { const all = r.orig.concat(r.alt, r.orig2), lo = Math.min(...all), hi = Math.max(...all); return [lo, Math.sqrt(lo * hi), hi].map(x => ({x, label: fmtT(x)})); })(), yfmt: () => '', height: 170, title: 'Tur başına ölçümler'});
  }
  return h + '</div>';
}
function labFindingBind(root, f) {
  const rr = () => renderResult(f);
  root.querySelectorAll('.lab-cross').forEach(b => b.onclick = () => findingTask(f, 'cross', async st => {
    const base = labBase(), maxN = 4096; st.pts = [];
    const ratioAt = async (n, rounds) => {
      const o = [], a = [];
      for (let i = 0; i < rounds; i++) for (const v of i % 2 ? ['a', 'o'] : ['o', 'a']) {
        const r = await Engine.call({...base, op: 'bench', src: v === 'o' ? S.src : f.altSrc, n, repeats: 5, cap: 0.5, target: 0.01});
        if (r.err) throw new Error(r.err);
        (v === 'o' ? o : a).push(r.t);
      }
      const mo = labMedian(o), ma = labMedian(a);
      if (!(mo > 0 && ma > 0)) throw new Error('Süreler bu tarayıcının zamanlayıcı çözünürlüğünün altında kaldı; kesişim ölçülemedi.');
      return mo / ma;
    };
    let i = 0, wins = 0, sawLoss = false;
    for (let n = 1; n <= maxN; n *= 2) {
      setStatus(`Kesişim noktası · n=${fmtN(n)}…`);
      const ratio = await ratioAt(n, 2); st.pts.push({n, ratio}); progress(++i, 19); rr();
      if (ratio <= 1) { sawLoss = true; wins = 0; } else wins++;
      if (wins >= 3 && (sawLoss || n >= 8)) break;
    }
    st.bracket = crossoverBracket(st.pts);
    if (!st.bracket.always) {
      let lo = st.bracket.lo, hi = st.bracket.hi;
      while (hi - lo > 1 && hi - lo > lo * 0.04) {
        const mid = Math.round(Math.sqrt(lo * hi)); if (mid === lo || mid === hi) break;
        setStatus(`Kesişim noktası · ikili arama n=${fmtN(mid)}…`);
        const ratio = await ratioAt(mid, 3); st.pts.push({n: mid, ratio}); progress(++i, 19);
        if (ratio > 1) hi = mid; else lo = mid;
      }
      st.pts.sort((a, b) => a.n - b.n); st.point = hi;
    }
  }, rr));
  root.querySelectorAll('.lab-rel').forEach(b => b.onclick = () => findingTask(f, 'rel', async st => {
    const R = S.res[f.id], O = Object.entries(S.originals);
    // Largest size both variants measured comfortably; custom input otherwise.
    let n = null;
    for (const [sc, o] of O) { const run = R.runs[sc]; if (!run) continue; for (const p of run.pts) if (p.t < 0.1 && o.pts.some(x => x.n === p.n && x.t < 0.1)) n = Math.max(n || 0, p.n); }
    const base = S.queries === 'custom' ? {...labBase(), queries: 'custom'} : labBase();
    st.n = n || 1000; st.orig = []; st.alt = []; st.orig2 = [];
    const rounds = 12, rnd = labRng(Date.now() & 0xffff);
    for (let i = 0; i < rounds; i++) {
      setStatus(`Güvenilirlik testi · tur ${i + 1}/${rounds}…`);
      const seed = 1000 + i * 7919, order = [['orig', S.src], ['alt', f.altSrc], ['orig2', S.src]];
      for (let j = order.length - 1; j > 0; j--) { const k = (rnd() * (j + 1)) | 0; [order[j], order[k]] = [order[k], order[j]]; }
      for (const [key, src] of order) {
        const r = await Engine.call({...base, op: 'bench', src, n: st.n, repeats: 1, cap: 1, seed, shake: (rnd() * 1e9) | 0});
        if (r.err) throw new Error(r.err);
        st[key].push(r.t);
      }
      progress(i + 1, rounds);
    }
  }, rr));
}
async function findingTask(f, key, fn, rerender) {
  if (busy) return;
  const R = S.res[f.id]; R.lab = R.lab || {}; const st = R.lab[key] = {running: true};
  setBusy(true); $('bar').style.width = '0%';
  try { rerender(); await Engine.ensure(setStatus); await fn(st); setStatus('Deney tamamlandı.'); }
  catch (e) { st.error = e.message || String(e); setStatus('Deney tamamlanamadı.'); }
  finally { st.running = false; setBusy(false); try { rerender(); } catch (e) { console.error(e); } }
}

// ---------------------------------------------------------------- performance time machine
const TM = {state: null};
function tmInit() {
  const root = $('tm'); if (!root) return;
  $('tmrun').onclick = tmRun;
  $('tmrepo').onchange = () => { const p = parseRepoInput($('tmrepo').value); if (p?.path) { $('tmrepo').value = p.owner + '/' + p.repo; if (p.branch) $('tmbranch').value = p.branch; $('tmpath').value = p.path; } };
}
async function ghJSON(url) {
  const r = await fetch(url, {headers: {Accept: 'application/vnd.github+json'}});
  if (r.status === 403 || r.status === 429) throw new Error('GitHub istek sınırına ulaşıldı (saatte 60 istek). Biraz sonra yeniden dene.');
  if (r.status === 404) throw new Error('Repo, dal veya dosya bulunamadı. Repo herkese açık olmalı.');
  if (!r.ok) throw new Error('GitHub isteği başarısız: ' + r.status);
  return r.json();
}
async function tmRun() {
  if (busy) return;
  const repo = parseRepoInput($('tmrepo').value), branch = $('tmbranch').value.trim() || 'main', path = $('tmpath').value.trim().replace(/^\/+/, ''), fname = $('tmfunc').value.trim(), n = +$('tmn').value, limit = +$('tmcount').value;
  const out = $('tmout');
  if (!repo || !path || !/^[A-Za-z_]\w*$/.test(fname)) { out.innerHTML = '<div class="msg err">Repo (kullanıcı/repo), dosya yolu ve fonksiyon adı gerekli.</div>'; return; }
  if (!/\.py$/.test(path)) { out.innerHTML = '<div class="msg err">Zaman makinesi şimdilik yalnızca Python dosyalarını (.py) ölçer.</div>'; return; }
  setBusy(true); $('tmrun').disabled = true; $('bar').style.width = '0%';
  const T = TM.state = {repo, branch, path, fname, n, versions: []};
  try {
    setStatus('Zaman makinesi · commit geçmişi okunuyor…');
    const commits = await ghJSON(`https://api.github.com/repos/${repo.owner}/${repo.repo}/commits?path=${encodeURIComponent(path)}&sha=${encodeURIComponent(branch)}&per_page=${limit}`);
    if (!commits.length) throw new Error('Bu dosyayı değiştiren commit bulunamadı. Dal adını ve dosya yolunu kontrol et.');
    T.versions = commits.reverse().map(c => ({sha: c.sha, short: c.sha.slice(0, 7), msg: (c.commit.message || '').split('\n')[0], date: c.commit.author?.date || c.commit.committer?.date, url: c.html_url, samples: []}));
    if (window.currentRuntime !== 'pyodide') Engine.use('pyodide');
    await Engine.ensure(setStatus);
    let i = 0; const total = T.versions.length * 3;
    for (const v of T.versions) {
      setStatus(`Zaman makinesi · ${v.short} indiriliyor…`);
      const r = await fetch(`https://raw.githubusercontent.com/${repo.owner}/${repo.repo}/${v.sha}/${path}`);
      if (!r.ok) { v.error = 'Dosya indirilemedi.'; continue; }
      v.file = await r.text();
      const ex = await Engine.call({op: 'extract', src: v.file, fname});
      if (!ex.found) v.error = ex.reason; else { v.src = ex.src; v.k = ex.params.length; }
      progress(++i, total); tmRender();
    }
    // Two passes in opposite order (Stabilizer-style) so drift over time does not favour one end.
    const ok = T.versions.filter(v => v.src);
    for (const pass of [ok, [...ok].reverse()]) for (const v of pass) {
      if (v.slow) { progress(++i, total); continue; }
      setStatus(`Zaman makinesi · ${v.short} ölçülüyor (n=${fmtN(n)})…`);
      const r = await Engine.call({op: 'bench', src: v.src, fname, k: v.k, n, scenario: 'random', queries: 'many', custom: '[]', repeats: 3, cap: 1.5}, 40000);
      if (r.err) v.error = r.err; else { v.samples.push(...r.samples.map(t => t)); if (r.over) v.slow = true; }
      progress(++i, total); tmRender();
    }
    // Behaviour check between consecutive versions with the same parameter count.
    let prev = null;
    for (const v of ok) {
      if (prev && prev.k === v.k && !v.error && !prev.error) {
        try {
          const vr = await Engine.call({op: 'verify', src: prev.src, alt: v.src, fname, k: v.k, custom: JSON.stringify(Array(v.k).fill([3, 1, 4, 1, 5, 9, 2, 6])), scenario: 'random', queries: 'many'});
          v.behaviour = vr.status;
        } catch (e) { v.behaviour = 'inconclusive'; }
      }
      prev = v;
    }
    T.tl = timeline(T.versions.map(v => v.error ? {...v, samples: []} : v));
    // What pattern did the culprit introduce? Compare StructScope findings before and after.
    if (T.tl.culprit) {
      const idx = T.versions.findIndex(v => v.sha === T.tl.culprit.sha), before = T.versions.slice(0, idx).reverse().find(v => v.src);
      try {
        const [a, b] = await Promise.all([before ? Engine.call({op: 'analyze', src: before.src}) : {findings: []}, Engine.call({op: 'analyze', src: T.tl.culprit.src})]);
        const key = f => f.kind + ':' + f.name;
        T.introduced = b.findings.filter(f => !a.findings.some(x => key(x) === key(f)));
      } catch (e) { T.introduced = []; }
    }
    setStatus('Zaman makinesi tamamlandı.');
  } catch (e) { T.error = e.message || String(e); setStatus('Zaman makinesi tamamlanamadı.'); }
  finally { setBusy(false); $('tmrun').disabled = false; tmRender(); }
}
function tmRender() {
  const T = TM.state, out = $('tmout'); if (!T) return;
  let h = T.error ? `<div class="msg err">${esc(T.error)}</div>` : '';
  const vs = T.tl ? T.tl.versions : T.versions;
  const meas = vs.filter(v => v.samples?.length);
  if (T.tl) {
    const c = T.tl.culprit;
    h += c ? `<div class="headline bad"><span class="big">${esc(c.short)}</span><span>Yavaşlık bu commit'te geldi: <b>“${esc(c.msg)}”</b> · önceki sürüme göre <b>${fmtX(c.change.ratio)}</b> yavaş (güven aralığı ${fmtX(c.change.lo)} – ${fmtX(c.change.hi)}, ${fmtP(c.change.p)}). <a href="${esc(c.url)}" target="_blank" rel="noopener">Commit'i GitHub'da aç</a></span></div>`
      : '<div class="headline good"><span class="big">Temiz</span><span>Ölçülen sürümler arasında anlamlı bir yavaşlama yok (%20\'den büyük ve istatistiksel olarak anlamlı değişiklik aranır).</span></div>';
    if (c && T.introduced?.length) h += `<p class="msg">Bu commit'te StructScope'un tanıdığı yeni kalıp: ${T.introduced.map(f => `<b>${esc(META[f.kind]?.title || f.kind)}</b> (<code>${esc(f.name)}</code>, satır ${f.lineNos.join(', ')}) → ${esc(META[f.kind]?.altName || '')}`).join('; ')}. Kodun değiştirilmedi.</p>`;
    if (T.tl.fix) h += `<p class="msg ok-msg">Hızlanma: <b>${esc(T.tl.fix.short)}</b> “${esc(T.tl.fix.msg)}” önceki sürüme göre ${fmtX(1 / T.tl.fix.change.ratio)} hızlı.</p>`;
  }
  if (meas.length) {
    const idx = new Map(vs.map((v, i) => [v.sha, i]));
    h += labPlot({series: [{name: `${T.fname}() · n = ${fmtN(T.n)}`, color: 'var(--accent)', pts: meas.map(v => ({x: idx.get(v.sha) + 1, y: labMedian(v.samples), lo: Math.min(...v.samples), hi: Math.max(...v.samples), color: T.tl?.culprit?.sha === v.sha ? 'var(--bad)' : T.tl?.fix?.sha === v.sha ? 'var(--ok)' : undefined, r: T.tl?.culprit?.sha === v.sha ? 6 : 4, title: `${v.short} · ${v.msg} · ${fmtT(labMedian(v.samples))}`}))}],
      ylog: true, xlabel: 'commit (eskiden yeniye)', xticks: vs.map((v, i) => ({x: i + 1, label: v.short})), title: 'Commit geçmişinde süre'});
  }
  h += `<div class="table-wrap"><table><thead><tr><th>Commit</th><th>Tarih</th><th>Mesaj</th><th>Medyan</th><th>Önceki sürüme göre</th><th>Davranış</th></tr></thead><tbody>${vs.map(v => `<tr${T.tl?.culprit?.sha === v.sha ? ' class="bad-row"' : ''}><td><a href="${esc(v.url)}" target="_blank" rel="noopener"><code>${esc(v.short)}</code></a></td><td>${v.date ? esc(new Date(v.date).toLocaleDateString('tr-TR')) : ''}</td><td>${esc(v.msg)}</td><td>${v.error ? `<span class="mut">${esc(v.error)}</span>` : v.samples?.length ? fmtT(labMedian(v.samples)) + (v.slow ? ' · sınır' : '') : '…'}</td><td>${v.change ? `${fmtX(v.change.ratio)} ${v.change.ratio > 1 ? 'yavaş' : 'hızlı'}${v.change.significant ? '' : ' <span class="mut">(anlamsız)</span>'}` : ''}</td><td>${v.behaviour === 'diff' ? '<span class="badge warn">değişti</span>' : v.behaviour === 'same' ? '<span class="mut">aynı</span>' : ''}</td></tr>`).join('')}</tbody></table></div>`;
  out.innerHTML = h;
}

if (typeof window !== 'undefined') window.addEventListener('DOMContentLoaded', tmInit);
