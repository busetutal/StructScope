const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
const fmtT = t => t == null ? '—' : t < 1e-3 ? (t*1e6).toFixed(1)+' µs' : t < 1 ? (t*1e3).toFixed(2)+' ms' : t.toFixed(2)+' s';
const fmtB = b => b == null ? 'Bu ortamda ölçülemedi' : b < 1024 ? b+' B' : b < 1048576 ? (b/1024).toFixed(1)+' KB' : (b/1048576).toFixed(2)+' MB';
const fmtN = n => n.toLocaleString('tr-TR');
let S = null, busy = false;
function setStatus(s) { $('status').textContent=s; }
function setBusy(value) {
  busy=value;
  document.querySelectorAll('#code,#input,#scenario,#queries,#maxn,#run,#lang,.chip').forEach(el=>el.disabled=value);
  $('cancel').hidden=!value; $('barwrap').hidden=!value;
  if(!value&&$('queries').value==='custom') {$('scenario').disabled=true;$('maxn').disabled=true;}
}
function codeBlock(src) {
  return '<pre class="code">'+src.split('\n').map((l,i)=>`<span class="ln" data-line="${i+1}"><b class="number">${i+1}</b>${esc(l)||' '}</span>`).join('')+'</pre>';
}
// Escapes text and turns `backticks` into <code>.
const richText = s => esc(s).replace(/`([^`]+)`/g,'<code>$1</code>');
function diffBlock(a,b) {
  return '<pre class="code diff">'+lineDiff(a,b).map(d=>`<span class="ln ${d.type}"><b class="number">${d.type==='add'?'+':d.type==='del'?'−':' '}</b>${esc(d.text)||' '}</span>`).join('')+'</pre>';
}
function staticExamples(f) {
  return (f.examples||[]).map(x=>`<div class="suggest"><p class="mut">Satır ${x.line}${f.where&&f.where!=='<modül>'?' · '+esc(f.where):''}</p><pre class="code diff"><span class="ln del"><b class="number">−</b>${esc(x.before)}</span>${x.after.split('\n').map(l=>`<span class="ln add"><b class="number">+</b>${esc(l)||' '}</span>`).join('')}</pre></div>`).join('');
}
function cardBody(f) {
  const M=META[f.kind];
  if(f.safe) return `<div class="cols"><div><p class="ctitle o">Orijinal</p>${codeBlock(S.src)}</div><div><p class="ctitle a">Alternatif aday</p>${codeBlock(f.altSrc)}</div></div>
    <details class="diffbox"><summary>Önce / sonra farkı · koduna uygulanmadı</summary><p class="mut">Fark, biçimi normalize edilmiş kod üzerinden gösterilir (yorumlar ve boşluklar karşılaştırılmaz). Değişikliği kendin uygulamak istersen alternatifi kopyalayabilirsin.</p>${diffBlock(S.A.normSrc,f.altSrc)}<button class="ghost copy-alt" data-f="${f.id}">Alternatif kodu kopyala</button> <span class="mut copied"></span></details>`;
  if(f.static) return `<p class="ctitle a">Önerilen değişiklik · çalıştırılmadı</p>${staticExamples(f)}`;
  if(f.hint) return `<div class="msg">${esc(f.reason)}</div><p class="ctitle a">Öneri · otomatik uygulanmadı ve doğrulanmadı</p>${codeBlock(f.hint)}`;
  return `<div class="cols"><div><p class="ctitle o">Orijinal</p>${codeBlock(S.src)}</div><div><p class="ctitle a">Otomatik dönüşüm yapılmadı</p><div class="msg">${esc(f.reason)}</div></div></div>`;
}
function renderCards() {
  const A=S.A;
  let head='';
  if(A.mode==='static') {
    head=`<section class="card static-banner"><h2>Statik analiz modu</h2><p>${richText(A.modeReason)}</p><p class="mut">Kod çalıştırılmadı; ${A.P.functions} fonksiyon/metot ve ${A.P.classes} sınıf okunarak yavaş veri yapısı kalıpları arandı. Hız ölçümü, davranış testi ve satır izi için tek bir fonksiyonu (1–3 parametreli, input() kullanmayan) ayrıca yapıştırabilirsin.</p>${A.findings.length?'':'<div class="msg">Belirgin bir veri yapısı sorunu bulunamadı. Aranan kalıplar: döngüde liste üyeliği, pop(0), count/index, ekle-sırala, min+remove, döngüde metin birleştirme ve sayısal döngüler. Bu, kodun en iyi hâlinde olduğu anlamına gelmez.</div>'}</section>`;
  }
  $('out').innerHTML=head+A.findings.map(f=>{
    const M=META[f.kind];
    return `<section class="card" id="card-${f.id}"><div class="section-head"><h2>${esc(M.title)} <span class="mut">→ ${M.altName}</span></h2><span class="tag">satır ${f.lineNos.join(', ')}</span></div>
      <p class="mut">${esc(M.cx.join(' → '))}${f.static?' · <span class="badge warn">statik öneri</span>':''}</p>
      <div class="why"><b>Neden?</b> ${richText(explain(f))}</div>
      ${cardBody(f)}
      <details><summary>Genel bilgi, varsayımlar ve kontrol listesi</summary><p>${esc(M.why)}</p><ul>${M.caveats.map(c=>'<li>'+esc(c)+'</li>').join('')}</ul></details><div id="res-${f.id}"></div><div id="anim-${f.id}"></div></section>`;
  }).join('');
  $('out').querySelectorAll('.copy-alt').forEach(b=>b.onclick=async()=>{
    const f=A.findings.find(x=>x.id===b.dataset.f);
    try{await navigator.clipboard.writeText(f.altSrc);b.nextElementSibling.textContent='Kopyalandı.';}catch{b.nextElementSibling.textContent='Kopyalanamadı; kodu yukarıdan seçebilirsin.';}
  });
}
function growthHTML(O,run) {
  if(S.queries==='custom') return '';
  const g1=estimateGrowth(O.pts), g2=estimateGrowth(run.pts);
  const part=(name,g)=>g?`${name} ≈ <b>${esc(g.label)}</b> <span class="mut">(eğim ${g.slope.toFixed(2)}${g.reliable?'':', uyum zayıf'})</span>`:`${name}: <span class="mut">belirlenemedi (süreler saat çözünürlüğüne yakın veya yeterli boyut yok)</span>`;
  return `<p class="growth">Ölçümden büyüme tahmini: ${part('orijinal',g1)} · ${part('alternatif',g2)}</p><p class="mut">Tahmin, farklı n değerlerindeki medyan sürelerin log–log eğimidir; bütün fonksiyonu kapsar ve ölçülen aralık için geçerlidir. Teorik karmaşıklık kanıtı değildir.</p>`;
}
function verificationHTML(v) {
  if (!v) return '';
  if(v.status==='same') return `<p><span class="badge ok">${v.tested} testte davranış eşleşti · ${v.valid} hatasız çağrı</span></p><p class="mut">${esc(v.note)} Hız ölçümü bu test kapsamı için sunulur.</p>`;
  if(v.status==='inconclusive') return `<p class="badge warn">Tüm testler hata verdi; eşdeğerlik değerlendirilemedi.</p>`;
  const fields={value:'Dönüş değeri',args:'Girdinin işlem sonrası durumu',stdout:'Yazdırılan çıktı',error:'Hata davranışı'};
  return `<div class="msg err"><b>Davranış farkı bulundu · hız önerisi reddedildi</b><p>${esc(v.case)} · ${fields[v.field]||esc(v.field)}</p><div class="counterexample"><p>Girdi: <code>${esc(v.input)}</code></p><p>Orijinal: <code>${esc(v.original)}</code></p><p>Alternatif: <code>${esc(v.alternative)}</code></p></div></div>`;
}
function renderResult(f) {
  const root=$('res-'+f.id); if(!root||!f.safe) return;
  const R=S.res[f.id]; let h='';
  for(const [scenario,run] of Object.entries(R.runs)) {
    const O=S.originals[scenario];
    h+=`<div class="experiment"><h3>${SCENARIOS[scenario]||'Özel girdi'}</h3>${verificationHTML(run.verify)}`;
    if(run.error) h+=`<div class="msg err">${esc(run.error)}</div>`;
    if(O?.error) h+=`<div class="msg err">Orijinal ölçülemedi: ${esc(O.error)}</div>`;
    if(run.pts.length&&O?.pts.length) {
      const sm=summarize(O,run);
      if(sm) {
        const stable=!sm.noisy&&!sm.overlap;
        h+=`<p class="sum">${S.queries==='custom'?'Özel girdide':'n = '+fmtN(sm.n)+' için'} <b>${sm.ratio.toFixed(2)}×</b> süre oranı <span class="mut">(orijinal / alternatif)</span></p>`;
        h+=`<p class="mut">${sm.ratio>1?'Alternatifin medyanı daha düşük.':'Orijinalin medyanı daha düşük.'} ${stable?'':'Ölçümler değişken veya aralıklar örtüşüyor; kesin bir kazanan çıkarma.'}</p>`;
        if(sm.smallLoss&&sm.cross) h+=`<p class="msg">Küçük girdide orijinal avantajlı. Denenen boyutlarda alternatifin ilk belirgin avantajı n = ${fmtN(sm.cross)} noktasında görüldü; bu kesin geçiş eşiği değildir.</p>`;
      }
      h+=`<div class="legend"><span><i style="background:var(--orig)"></i>Orijinal</span><span><i style="background:var(--alt)"></i>Alternatif</span><label><input type="checkbox" class="logbox" ${S.log?'checked':''}> log eksen</label></div>`;
      h+=chartSVG([{name:'Orijinal',color:'var(--orig)',pts:O.pts},{name:'Alternatif',color:'var(--alt)',pts:run.pts}],{log:S.log});
      h+=growthHTML(O,run);
      h+='<p class="mut">Çizgi: medyan · dikey aralık: en düşük–en yüksek. Süre oranı yalnızca ortak boyutlardan hesaplanır.</p>';
      h+='<div class="table-wrap"><table><thead><tr><th>n / varyant</th><th>Medyan</th><th>Min–maks</th><th>Hazırlık</th><th>Gövde</th><th>Tekrar</th></tr></thead><tbody>';
      for(const n of [...new Set([...O.pts,...run.pts].map(p=>p.n))]) {
        for(const [name,pts] of [['Orijinal',O.pts],[META[f.kind].altName,run.pts]]) {
          const p=pts.find(x=>x.n===n); if(!p) continue;
          h+=`<tr><td>${fmtN(n)} / ${name}${p.over?' · sınır':''}</td><td>${fmtT(p.t)}</td><td>${fmtT(p.best)}–${fmtT(p.maximum)}</td><td>${fmtT(p.prepare)}</td><td>${fmtT(p.body)}</td><td>${p.samples.length}</td></tr>`;
        }
      }
      h+='</tbody></table></div>';
      if(run.mem) h+=`<p class="mut">Python izlenen ek bellek · n=${fmtN(run.mem.n)}: orijinal ${fmtB(run.mem.orig)}, alternatif ${fmtB(run.mem.alt)}. Tarayıcının toplam belleği değildir.</p>`;
    }
    h+='</div>';
  }
  if(R.trace) h+=`<button class="ghost trace-open" data-f="${f.id}">Özel girdimi adım adım izle →</button>`;
  root.innerHTML=h;
  root.querySelectorAll('.logbox').forEach(c=>c.onchange=()=>{S.log=c.checked;S.A.findings.forEach(renderResult);});
  root.querySelectorAll('.trace-open').forEach(b=>b.onclick=()=>playAnim(f));
}

async function run() {
  if(busy) return;
  stopAnimation(); setBusy(true); $('out').innerHTML=''; $('bar').style.width='0%';
  S=null;
  try {
    await Engine.ensure(setStatus);
    const src=$('code').value;
    const A=await Engine.call({op:'analyze',src});
    if(A.mode==='static') {
      S={src,A,custom:null,queries:'static',scenarios:[],sizes:[],res:{},originals:{},log:false,complete:true,date:new Date().toISOString(),environment:await Engine.call({op:'meta'})};
      A.findings.forEach(f=>S.res[f.id]={runs:{}}); renderCards(); renderReport();
      setStatus(A.findings.length?`Statik analiz tamamlandı: ${A.findings.length} öneri.`:'Statik analiz tamamlandı.');
      return;
    }
    const custom=parseInput($('input').value,A.P.params.length);
    if(!A.findings.length) { $('out').innerHTML='<div class="card">Desteklenen bir kullanım bulunamadı. Bu sonuç kodun zaten en iyi olduğu anlamına gelmez.</div>'; setStatus('Analiz tamamlandı.'); return; }
    const queries=$('queries').value;
    const scenarios=queries==='custom'?['custom']:$('scenario').value==='all'?Object.keys(SCENARIOS):[$('scenario').value];
    const customN=Math.max(1,...custom.map(x=>Array.isArray(x)?x.length:1));
    const sizes=queries==='custom'?[customN]:[100,300,1000,3000,10000,30000].filter(n=>n<=+$('maxn').value);
    S={src,A,custom,queries,scenarios,sizes,res:{},originals:{},log:false,complete:false,date:new Date().toISOString(),environment:await Engine.call({op:'meta'})};
    S.environment.browser=navigator.userAgent; S.environment.hardwareConcurrency=navigator.hardwareConcurrency||null;
    A.findings.forEach(f=>S.res[f.id]={runs:{}}); renderCards();
    const safe=A.findings.filter(f=>f.safe);
    let done=0; const total=Math.max(1,scenarios.length*safe.length*sizes.length);
    for(const scenario of scenarios) {
      const base={fname:A.P.fname,k:A.P.params.length,custom,scenario,queries};
      const accepted=[];
      for(const f of safe) {
        setStatus(`${SCENARIOS[scenario]||'Özel girdi'} · davranış testleri…`);
        const v=await Engine.call({...base,op:'verify',src,alt:f.altSrc});
        S.res[f.id].runs[scenario]={verify:v,pts:[]};renderResult(f);
        if(v.status==='same') accepted.push(f);
      }
      if(!accepted.length) continue;
      const O=S.originals[scenario]={pts:[]};
      const variants=[{id:'orig',src},...accepted.map(f=>({id:f.id,src:f.altSrc,finding:f}))];
      const stopped=new Set();
      // Interleave variants and rotate their order to reduce fixed ordering bias.
      for(let ni=0;ni<sizes.length;ni++) {
        const n=sizes[ni], offset=ni%variants.length;
        const order=variants.slice(offset).concat(variants.slice(0,offset));
        for(const v of order) {
          if(stopped.has(v.id)) continue;
          setStatus(`${SCENARIOS[scenario]||'Özel girdi'} · n=${fmtN(n)} · ${v.id==='orig'?'orijinal':META[v.finding.kind].altName}…`);
          const r=await Engine.call({...base,op:'bench',n,src:v.src,finding:v.finding});
          const dest=v.id==='orig'?O:S.res[v.id].runs[scenario];
          if(r.err) {dest.error=r.err;stopped.add(v.id);} else {dest.pts.push({...r,n});if(r.over)stopped.add(v.id);}
          accepted.forEach(renderResult);
        }
        done+=safe.length; $('bar').style.width=Math.min(100,done/total*100)+'%';
      }
      for(const f of accepted) {
        const R=S.res[f.id].runs[scenario];
        const common=R.pts.filter(p=>p.t<.1&&O.pts.some(o=>o.n===p.n&&o.t<.1));
        const point=common.at(-1);
        if(point) {
          const orig=await Engine.call({...base,op:'memory',src,n:point.n});
          const alt=await Engine.call({...base,op:'memory',src:f.altSrc,n:point.n});
          R.mem={n:point.n,orig:orig.peak,alt:alt.peak};renderResult(f);
        }
      }
    }
    for(const f of safe) {
      setStatus('Özel girdinin satır izleri hazırlanıyor…');
      const base={op:'trace',fname:A.P.fname,k:A.P.params.length,custom};
      const original=await Engine.call({...base,src});
      const alternative=await Engine.call({...base,src:f.altSrc});
      S.res[f.id].trace={original,alternative};renderResult(f);
    }
    S.complete=true; renderReport();setStatus('Tamamlandı. Sonuçları senaryoların ve testlerin kapsamıyla birlikte değerlendir.');
  } catch(e) {
    $('out').insertAdjacentHTML('afterbegin',errorHTML(e));
    if(e.line) selectLine($('code'),e.line);
    setStatus('İşlem tamamlanamadı.');
    if(S) renderReport();
  } finally {setBusy(false);}
}

function errorHTML(e) {
  let h=`<div class="msg err"><b>${esc(e.message||e)}</b>`;
  if(e.line&&e.text!=null) h+=`<pre class="code errline"><span class="ln"><b class="number">${e.line}</b>${esc(e.text)||' '}</span></pre>`;
  if(e.hint) h+=`<p>${esc(e.hint)}</p>`;
  return h+'</div>';
}
function selectLine(ta,line) {
  const lines=ta.value.split('\n'); let start=0;
  for(let i=0;i<line-1&&i<lines.length;i++) start+=lines[i].length+1;
  try{ta.focus();ta.setSelectionRange(start,start+(lines[line-1]||'').length);}catch{}
}
function reportData() {
  return {app:'StructScope',version:'2.1.0',completed:S.complete,createdAt:S.date,
    environment:S.environment,method:{estimator:'median',repeats:5,warmups:1,inputCopyExcluded:true,preparationIncluded:true,timeoutSeconds:25,seedRule:'n * 7 + 1',verification:'return + arguments after call + stdout + exceptions',limits:'Evidence on tested inputs, not a proof; WebAssembly runtime.'},
    code:S.src,input:S.custom,queries:S.queries,scenarios:S.scenarios,sizes:S.sizes,analysis:S.A,originals:S.originals,results:S.res};
}
function reportText() {
  const lines=['StructScope v2 — Deney raporu',S.date,`Durum: ${S.complete?'Tamamlandı':'Kısmi / durduruldu'}`,`Python: ${S.environment.python}`,`İş yükü: ${S.queries}`,`Girdi: ${JSON.stringify(S.custom)}`,''];
  if(S.A.mode==='static') lines.push('Statik analiz modu: '+S.A.modeReason,'');
  for(const f of S.A.findings) {
    lines.push(`${META[f.kind].title} → ${META[f.kind].altName} (satır ${f.lineNos.join(', ')})`);
    lines.push('Neden: '+explain(f).replace(/`/g,''));
    if(!f.safe) {lines.push('Ölçülmedi: '+f.reason,'');continue;}
    for(const [key,r] of Object.entries(S.res[f.id].runs)) {
      lines.push(`${SCENARIOS[key]||'Özel'}: doğrulama=${r.verify.status}; test=${r.verify.tested}`);
      if(r.verify.status==='diff') lines.push(`Karşı örnek: ${r.verify.input}; ${r.verify.field}; orijinal=${r.verify.original}; alternatif=${r.verify.alternative}`);
      const sm=summarize(S.originals[key]||{pts:[]},r);
      if(sm) lines.push(`n=${sm.n}; medyan ${fmtT(sm.tO)} → ${fmtT(sm.tA)}; oran=${sm.ratio.toFixed(2)}x${sm.noisy||sm.overlap?'; değişken / örtüşen ölçümler':''}`);
      if(r.error)lines.push(r.error);
    }
    lines.push('');
  }
  lines.push('5 tekrar, medyan; hazırlık toplam süreye dahil. Sonuçlar bu ortamda ve test kapsamındadır. Eşdeğerlik kanıtı değildir.');
  return lines.join('\n');
}
function renderReport() {
  $('report')?.remove();
  const div=document.createElement('section');div.id='report';div.className='card';
  div.innerHTML=`<h2>Deneyi dışa aktar</h2><p class="mut">Kod, girdi, test sonuçları, ham süreler ve çalışma ortamı JSON/HTML raporuna dahildir. Dosyayı paylaşırken kodun ve girdinin de paylaşılacağını unutma.</p><textarea class="rep" readonly aria-label="Rapor özeti"></textarea><div class="row2"><button class="ghost" id="copy">Özeti kopyala</button><button class="ghost" id="json">JSON indir</button><button class="ghost" id="html">HTML raporu indir</button><button class="ghost" id="csv">CSV indir</button><span class="mut" id="copied"></span></div>`;
  $('out').appendChild(div);div.querySelector('textarea').value=reportText();
  $('copy').onclick=async()=>{try{await navigator.clipboard.writeText(reportText());$('copied').textContent='Kopyalandı.';}catch{div.querySelector('textarea').select();$('copied').textContent='Metni seçtim; Ctrl+C ile kopyala.';}};
  $('json').onclick=()=>downloadFile('structscope-deney.json',JSON.stringify(reportData(),null,2),'application/json');
  $('csv').onclick=()=>{
    const rows=[['scenario','variant','n','median_seconds','min_seconds','max_seconds','prepare_seconds','body_seconds','samples']];
    for(const [sc,o] of Object.entries(S.originals)) {
      for(const [id,pts] of [['orig',o.pts],...S.A.findings.filter(f=>f.safe).map(f=>[f.id,S.res[f.id].runs[sc]?.pts||[]])])
        for(const p of pts)rows.push([sc,id,p.n,p.t,p.best,p.maximum,p.prepare??'',p.body??'',JSON.stringify(p.samples)]);
    }
    downloadFile('structscope-olcum.csv','\ufeff'+rows.map(r=>r.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(',')).join('\r\n'),'text/csv;charset=utf-8');
  };
  $('html').onclick=()=>{
    const sections=S.A.findings.map(f=>`<section><h2>${esc(META[f.kind].title)}</h2><pre>${esc(f.altSrc||f.reason)}</pre>${Object.entries(S.res[f.id].runs).map(([sc,r])=>{
      const o=S.originals[sc];
      return `<h3>${SCENARIOS[sc]||'Özel girdi'}</h3>${verificationHTML(r.verify)}${o&&r.pts.length?chartSVG([{name:'Orijinal',color:'#c2410c',pts:o.pts},{name:'Alternatif',color:'#0f766e',pts:r.pts}],{log:false}):''}`;
    }).join('')}</section>`).join('');
    const html=`<!doctype html><html lang="tr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>StructScope deney raporu</title><style>body{font:15px/1.6 system-ui;max-width:960px;margin:40px auto;padding:20px;color:#172033}section{border-top:1px solid #ccd4df;margin-top:28px}pre,code{white-space:pre-wrap;overflow-wrap:anywhere;background:#f4f6f8;padding:12px}.chart{width:100%;max-height:350px}.chart text{font-size:11px;fill:#526071}.grid{stroke:#e2e8f0}</style><h1>StructScope · Deney raporu</h1><pre>${esc(reportText())}</pre><h2>Orijinal kod</h2><pre>${esc(S.src)}</pre>${sections}<details><summary>Ham deney verileri ve ortam</summary><pre>${esc(JSON.stringify(reportData(),null,2))}</pre></details></html>`;
    downloadFile('structscope-rapor.html',html,'text/html;charset=utf-8');
  };
}
