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
  if(f.static) return `<p class="ctitle a">${M.algo?'Önerilen yaklaşım · otomatik uygulanmaz, ölçülmez':'Önerilen değişiklik · çalıştırılmadı'}</p>${staticExamples(f)}`;
  if(f.hint) return `<div class="msg">${esc(f.reason)}</div><p class="ctitle a">Öneri · otomatik uygulanmadı ve doğrulanmadı</p>${codeBlock(f.hint)}`;
  return `<div class="cols"><div><p class="ctitle o">Orijinal</p>${codeBlock(S.src)}</div><div><p class="ctitle a">Otomatik dönüşüm yapılmadı</p><div class="msg">${esc(f.reason)}</div></div></div>`;
}
function renderCards() {
  const A=S.A;
  let head='';
  if(A.mode==='static' && A.lang==='javascript') {
    head=`<section class="card static-banner"><h2>${A.dialect==='ts'?'TypeScript':'JavaScript'} · statik analiz</h2><p>${richText(A.modeReason)}</p><p class="mut">Kod çalıştırılmadı; ${A.P.functions} fonksiyon ve ${A.P.classes} sınıf okunarak yavaş kalıplar arandı.</p>${A.findings.length?'':'<div class="msg">Belirgin bir sorun bulunamadı. Aranan kalıplar: döngüde includes/indexOf, find/filter ile anahtar arama, filter(...).length ile sayım, shift/unshift, döngüde spread/concat ile kopyalama, iç içe döngüde çift arama, döngüde sıralama ve Math.max/min(...dizi). Bu, kodun en iyi hâlinde olduğu anlamına gelmez.</div>'}</section>`;
  } else if(A.mode==='static' && A.lang==='java') {
    const possible=A.findings.filter(f=>f.certain===false).length;
    head=`<section class="card static-banner"><h2>Java · statik analiz</h2><p>${richText(A.modeReason)}</p><p class="mut">Kod derlenmedi ve çalıştırılmadı; ${A.P.functions} metot ve ${A.P.classes} sınıf okunarak yavaş kalıplar arandı.${A.findings.length?` ${A.findings.length-possible} kesin, ${possible} olası bulgu.`:''}</p>${A.findings.length?'':'<div class="msg">Belirgin bir sorun bulunamadı. Aranan kalıplar: döngüde List.contains/indexOf, stream filter/anyMatch veya iç içe döngüyle anahtar arama, Collections.frequency ve filter().count() ile sayım, ArrayList remove(0)/add(0, x), LinkedList.get(i), döngüde String +=, liste argümanlı removeAll/retainAll, ekle-sırala, döngüde sıralama, Collections.max/min ve iç içe döngüde çift arama. Bu, kodun en iyi hâlinde olduğu anlamına gelmez.</div>'}</section>`;
  } else if(A.mode==='static') {
    head=`<section class="card static-banner"><h2>Statik analiz modu</h2><p>${richText(A.modeReason)}</p><p class="mut">Kod çalıştırılmadı; ${A.P.functions} fonksiyon/metot ve ${A.P.classes} sınıf okunarak yavaş veri yapısı kalıpları arandı. Hız ölçümü, davranış testi ve satır izi için tek bir fonksiyonu (1–3 parametreli, input() kullanmayan) ayrıca yapıştırabilirsin.</p>${A.findings.length?'':'<div class="msg">Belirgin bir veri yapısı sorunu bulunamadı. Aranan kalıplar: döngüde liste üyeliği, pop(0), count/index, ekle-sırala, min+remove, döngüde metin birleştirme, sayısal döngüler, iç içe döngüde çift arama, döngüde sıralama ve döngüde tekrar hesaplanan min/max/sum. Bu, kodun en iyi hâlinde olduğu anlamına gelmez.</div>'}</section>`;
  }
  $('out').innerHTML=head+labCardHTML()+A.findings.map(f=>{
    const M=META[f.kind];
    return `<section class="card" id="card-${f.id}"><div class="section-head"><h2>${esc(M.title)} <span class="mut">→ ${M.altName}</span></h2><span class="tag">satır ${f.lineNos.join(', ')}</span></div>
      <p class="mut">${esc(M.cx.join(' → '))}${M.algo?' · <span class="badge warn">algoritma önerisi</span>':f.static?' · <span class="badge warn">statik öneri</span>':''}${f.certain===false||f.confidence==='olasi'?' · <span class="badge warn" title="Türü koddan kesin olarak çıkarılamadı">olası</span>':f.lang==='java'&&!M.algo?' · <span class="badge ok" title="Alıcının türü kodda bildirilmiş">kesin</span>':''}</p>
      ${f.typeNote?`<p class="mut">${richText(f.typeNote)}</p>`:''}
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
  return `<p class="growth">Ölçümden büyüme tahmini: ${part('orijinal',g1)} · ${part('alternatif',g2)}</p><p class="mut">Tahmin, farklı n değerlerindeki medyan sürelerin log–log eğimidir; bütün fonksiyonu kapsar ve ölçülen aralık için geçerlidir. Teorik karmaşıklık kanıtı değildir.</p>`+scaleHTML(g1,g2);
}
const SIM_SIZES=[100000,1000000,10000000];
function scaleHTML(g1,g2) {
  if(!g1&&!g2) return '';
  const N=S.simN||1000000;
  const e1=extrapolate(g1,N), e2=extrapolate(g2,N);
  const cell=(name,e,g)=>`<div class="sim-cell"><span class="mut">${name}</span><b>${e?(fmtLong(e.t)||fmtT(e.t)):'—'}</b><span class="mut">${e?'':g?'uyum zayıf, tahmin edilmedi':'büyüme belirlenemedi'}</span></div>`;
  let h=`<div class="sim"><div class="sim-head"><b>Ölçek simülasyonu</b> <span class="badge warn">tahmin · ölçüm değil</span><label>n = <select class="simsel">${SIM_SIZES.map(n=>`<option value="${n}" ${n===N?'selected':''}>${fmtN(n)}</option>`).join('')}</select></label></div>`;
  h+=`<div class="sim-grid">${cell('Orijinal',e1,g1)}${cell('Alternatif',e2,g2)}${e1&&e2?`<div class="sim-cell"><span class="mut">Tahmini oran</span><b>${e1.t/e2.t>=100?fmtN(Math.round(e1.t/e2.t)):(e1.t/e2.t).toFixed(1)}×</b><span class="mut">orijinal / alternatif</span></div>`:''}</div>`;
  const far=(e1&&e1.far)||(e2&&e2.far);
  h+=`<p class="mut">Ölçülen eğri (en çok n = ${fmtN((g1||g2).nmax)}) ${fmtN(N)} değerine uzatıldı. ${far?'Bu, ölçülen aralığın 100 katından fazla; önbellek, bellek yetmezliği ve çöp toplayıcı gibi etkiler sonucu büyük ölçüde değiştirebilir. ':''}Bellek ve tarayıcı süre sınırı (25 sn) hesaba katılmadı.</p></div>`;
  return h;
}
function heatBlock(src,prof,title,cls) {
  if(!prof) return '';
  if(prof.error) return `<div><p class="ctitle ${cls}">${title}</p><div class="msg err">${esc(prof.error)}</div></div>`;
  const {byLine,top}=heatLines(prof);
  const rows=src.split('\n').map((l,i)=>{
    const st=byLine.get(i+1), share=st?st.share:0;
    const pct=st?(share*100<0.1&&share>0?'<0.1':(share*100).toFixed(share*100<10?1:0))+'%':'';
    return `<span class="ln heat" style="--h:${Math.min(1,share*1.15).toFixed(3)}"><b class="number">${i+1}</b><span class="hcode">${esc(l)||' '}</span><span class="hmeta">${st?`${pct} · ${fmtN(st.hits)}×`:''}</span></span>`;
  }).join('');
  return `<div><p class="ctitle ${cls}">${title}</p><pre class="code heatmap">${rows}</pre>${top?`<p class="mut">En sıcak satır: <b>${top.line}</b> · sürenin %${(top.share*100).toFixed(0)}'i · ${fmtN(top.hits)} kez çalıştı.${prof.partial?' İzleme süre bütçesinde kesildi; paylar kısmi çalışmaya aittir.':''}</p>`:''}</div>`;
}
function heatmapHTML(f) {
  const P=S.res[f.id].profile; if(!P) return '';
  return `<div class="experiment"><h3>Satır bazlı darboğaz ısı haritası <span class="mut">· n = ${fmtN(P.n)}</span></h3><p class="mut">Her satırın, fonksiyonun izlenen süresi içindeki payı ve kaç kez çalıştığı. Bir satırdaki çağrıların (ör. <code>x in liste</code>, <code>list.count</code>) maliyeti o satıra yazılır. Satır izleyici yavaşlattığı için mutlak süreler değil yalnızca paylar anlamlıdır.</p><div class="cols">${heatBlock(S.src,P.original,'Orijinal','o')}${heatBlock(f.altSrc,P.alternative,'Alternatif','a')}</div></div>`;
}
function mapAxes(f) {
  const k=S.A.P.params.length, maxn=+$('maxn').value;
  const cols=[100,1000,10000].filter(n=>n<=Math.max(1000,maxn));
  if(k>=2) return {rows:[1,10,100,1000].map(q=>({key:q,label:fmtN(q),nq:q})),cols,rowTitle:`1. parametre (${esc(S.A.P.params[0])}) boyutu`,colTitle:'diğer parametrelerin boyutu (n)',scenario:S.scenarios[0]==='custom'?'random':S.scenarios[0]};
  return {rows:Object.entries(SCENARIOS).map(([key,label])=>({key,label,scenario:key})),cols,rowTitle:'veri dağılımı',colTitle:'liste boyutu (n)'};
}
function mapHTML(f) {
  const M=S.res[f.id].map;
  if(!M) return S.queries==='custom'||S.shared?'':`<div class="experiment"><h3>Kazanan haritası</h3><p class="mut">${S.A.P.params.length>=2?'İlk parametrenin boyutu (çoğu zaman sorgu sayısı) ile diğer listelerin boyutunu birlikte değiştirerek':'Veri dağılımı ile liste boyutunu birlikte değiştirerek'} hangi sürümün nerede kazandığını gerçek ölçümlerle gösterir. Hücre başına 1 ısınma + 3 ölçüm yapılır, birkaç saniye sürer.</p><button class="ghost map-run" data-f="${f.id}">Kazanan haritasını çıkar →</button></div>`;
  const ax=M.axes;
  let h=`<div class="experiment"><h3>Kazanan haritası</h3><div class="table-wrap"><table class="winmap"><thead><tr><th>${ax.rowTitle} ↓ · ${ax.colTitle} →</th>${ax.cols.map(n=>`<th>${fmtN(n)}</th>`).join('')}</tr></thead><tbody>`;
  for(const r of ax.rows) {
    h+=`<tr><th>${esc(r.label)}</th>`;
    for(const n of ax.cols) {
      const c=M.cells[r.key+'|'+n];
      if(!c) {h+=`<td class="wm pending">…</td>`;continue;}
      const k=classifyCell(c.o,c.a);
      const title=k.kind==='none'?k.label:`orijinal ${fmtT(c.o.t)} · alternatif ${fmtT(c.a.t)}`;
      const strength=k.ratio?Math.min(1,Math.abs(Math.log10(k.ratio))/2):0;
      h+=`<td class="wm ${k.kind}" style="--s:${(0.25+0.75*strength).toFixed(2)}" title="${esc(title)}"><b>${k.kind==='none'?'—':k.label}</b><span>${{alt:META[f.kind].altName,orig:'orijinal',tie:'fark yok',none:esc(k.label)}[k.kind]}</span></td>`;
    }
    h+='</tr>';
  }
  h+=`</tbody></table></div><div class="legend"><span><i style="background:var(--alt)"></i>Alternatif hızlı</span><span><i style="background:var(--orig)"></i>Orijinal hızlı</span><span><i style="background:var(--line)"></i>Fark yok / aralıklar örtüşüyor</span></div><p class="mut">Değer: orijinal süre / alternatif süre (medyan). Renk koyulaştıkça fark büyür. Ölçülmeyen hücrelere sonuç yazılmaz.${M.done?'':' Ölçüm sürüyor…'}</p></div>`;
  return h;
}
function costHTML(f) {
  const entry=Object.entries(S.res[f.id].runs).find(([,r])=>r.verify?.status==='same'&&r.pts.length);
  if(!entry) return '';
  const [sc,r]=entry, O=S.originals[sc]; if(!O) return '';
  const common=r.pts.filter(p=>O.pts.some(o=>o.n===p.n)).map(p=>p.n);
  if(!common.length) return '';
  const c={...COST_DEFAULTS,...(S.cost||{})};
  const n=common.includes(c.n)?c.n:common.at(-1);
  const to=O.pts.find(p=>p.n===n).t, ta=r.pts.find(p=>p.n===n).t;
  const eo=costEstimate(to,c), ea=costEstimate(ta,c);
  const num=(v,d=1)=>v===0?'0':v<0.01?v.toExponential(1).replace('.',','):v.toLocaleString('tr-TR',{maximumFractionDigits:v<1?3:d});
  const money=v=>(v<0.01?num(v):v.toLocaleString('tr-TR',{minimumFractionDigits:2,maximumFractionDigits:2}))+' $';
  const inp=(k,label,val,unit)=>`<label>${label}<span><input class="cost-in" data-k="${k}" value="${val}" inputmode="decimal"> ${unit}</span></label>`;
  const row=(name,a,b,fmt)=>`<tr><td>${name}</td><td>${fmt(a)}</td><td>${fmt(b)}</td><td>${a>b?'−'+fmt(a-b):'+'+fmt(b-a)}</td></tr>`;
  return `<div class="experiment cost"><h3>Enerji ve bulut maliyeti tahmini <span class="badge warn">varsayımlara dayalı</span></h3>
  <p class="mut">Ölçülen medyan süre (n = ${fmtN(n)}) sabit bir çağrı sayısıyla çarpılır. Aşağıdaki varsayımları kendi ortamına göre değiştirebilirsin.</p>
  <div class="cost-inputs">${inp('calls','Günlük çağrı',fmtN(c.calls),'')}${inp('watts','Çekirdek gücü',String(c.watts).replace('.',','),'W')}${inp('pricePerHour','vCPU saat ücreti',String(c.pricePerHour).replace('.',','),'$')}${inp('co2PerKWh','Emisyon faktörü',String(c.co2PerKWh).replace('.',','),'kg CO₂/kWh')}
  <label>Veri boyutu<span><select class="cost-in" data-k="n">${common.map(x=>`<option value="${x}" ${x===n?'selected':''}>${fmtN(x)}</option>`).join('')}</select></span></label></div>
  <div class="table-wrap"><table><thead><tr><th>Aylık (30 gün)</th><th>Orijinal</th><th>${esc(META[f.kind].altName)}</th><th>Fark</th></tr></thead><tbody>
  ${row('CPU süresi (saat)',eo.cpuHoursMonth,ea.cpuHoursMonth,v=>num(v))}${row('Enerji (kWh)',eo.kWhMonth,ea.kWhMonth,v=>num(v,2))}${row('Bulut maliyeti',eo.usdMonth,ea.usdMonth,money)}${row('Karbon (kg CO₂)',eo.co2KgMonth,ea.co2KgMonth,v=>num(v,2))}
  </tbody></table></div>
  <p class="mut">Varsayılanlar: sunucu çekirdeği başına ~10 W, vCPU saati ~0,04 $ (büyük bulut sağlayıcılarında genel amaçlı sunucular için kaba ortalama), 0,44 kg CO₂/kWh (Türkiye elektrik şebekesi için yaklaşık değer). ${S.A.lang==='javascript'?'Süreler bu tarayıcının JavaScript motorundan gelir; Node.js veya başka bir tarayıcıda farklı olabilir.':'Süreler tarayıcıdaki Pyodide\'den gelir; yerel CPython genellikle daha hızlıdır.'} Bellek, ağ, boşta bekleme ve sunucu kapasitesi hesaba katılmaz. Bu bir büyüklük sırası tahminidir.</p></div>`;
}
async function runMap(f) {
  if(busy) return;
  const R=S.res[f.id], ax=mapAxes(f);
  R.map={axes:ax,cells:{},done:false};
  setBusy(true);$('bar').style.width='0%';
  const total=ax.rows.length*ax.cols.length; let i=0;
  try {
    for(const r of ax.rows) for(const n of ax.cols) {
      const base={fname:S.A.P.fname,k:S.A.P.params.length,custom:S.custom,queries:'many',scenario:r.scenario||ax.scenario,n,repeats:3,cap:.25};
      if(r.nq!=null) base.nq=r.nq;
      setStatus(`Kazanan haritası · ${r.label} × n=${fmtN(n)}…`);
      const order=i%2?['a','o']:['o','a'], cell={};
      for(const v of order) {
        const res=await Engine.call({...base,op:'bench',src:v==='o'?S.src:f.altSrc});
        cell[v]=res;
      }
      R.map.cells[r.key+'|'+n]=cell; i++;
      $('bar').style.width=(i/total*100)+'%'; renderResult(f);
    }
    R.map.done=true; setStatus('Kazanan haritası tamamlandı.');
  } catch(e) {
    setStatus('Kazanan haritası tamamlanamadı: '+(e.message||e));
  } finally {setBusy(false);renderResult(f);}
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
      if(S.A.lang==='javascript') h+=`<p class="mut">Bellek: tarayıcılar bir sayfanın JavaScript yığınını ölçmesine izin vermediği için bellek ölçülmedi.${['js_includes','js_indexof','js_lookup','js_count'].includes(f.kind)?' '+esc(META[f.kind].altName)+' veri boyutuyla orantılı (O(n)) ek bellek kullanır.':''}</p>`;
      if(run.mem) h+=`<p class="mut">Python izlenen ek bellek · n=${fmtN(run.mem.n)}: orijinal ${fmtB(run.mem.orig)}, alternatif ${fmtB(run.mem.alt)}. Tarayıcının toplam belleği değildir.</p>`;
    }
    h+='</div>';
  }
  if(R.profile) h+=heatmapHTML(f);
  if(Object.values(R.runs).some(r=>r.verify?.status==='same'&&r.pts.length)) h+=mapHTML(f)+costHTML(f);
  if(R.trace) h+=`<button class="ghost trace-open" data-f="${f.id}">Özel girdimi adım adım izle →</button>`;
  h+=labFindingHTML(f);
  root.innerHTML=h;
  labFindingBind(root,f);
  root.querySelectorAll('.simsel').forEach(sel=>sel.onchange=()=>{S.simN=+sel.value;S.A.findings.forEach(renderResult);});
  root.querySelectorAll('.map-run').forEach(b=>b.onclick=()=>runMap(f));
  root.querySelectorAll('.cost-in').forEach(inp=>inp.onchange=()=>{
    const raw=String(inp.value).trim();
    // Counts use Turkish thousands separators (1.000.000); rates use a decimal comma or dot (0,04 / 0.04).
    const v=['calls','n'].includes(inp.dataset.k)?parseInt(raw.replace(/\D/g,''),10):parseFloat(raw.replace(',','.'));
    if(Number.isFinite(v)&&v>=0){S.cost={...(S.cost||{}),[inp.dataset.k]:v};S.A.findings.forEach(renderResult);}
  });
  root.querySelectorAll('.logbox').forEach(c=>c.onchange=()=>{S.log=c.checked;S.A.findings.forEach(renderResult);});
  root.querySelectorAll('.trace-open').forEach(b=>b.onclick=()=>playAnim(f));
}

async function run() {
  if(busy) return;
  stopAnimation(); setBusy(true); $('out').innerHTML=''; $('bar').style.width='0%';
  if(window.currentRuntime) Engine.use(window.currentRuntime);
  if(location.hash.startsWith('#r=')) history.replaceState(null,'',location.pathname+location.search);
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
    // JavaScript: with no test input, a sample guessed from how the code uses its parameters is filled in.
    if(A.lang==='javascript'&&A.P.sampleInput&&/^\s*(\[\s*\])?\s*$/.test($('input').value)) {
      $('input').value=JSON.stringify(A.P.sampleInput);
      setStatus('Test girdisi boştu; koddan tahmin edilen örnek girdi yazıldı. Gerekirse düzenleyip yeniden çalıştırabilirsin.');
    }
    const custom=parseInput($('input').value,A.P.params.length);
    const queries=$('queries').value;
    if(!A.findings.length) {
      // No swap to suggest, but the laboratory (breaking point, worst input, operation profile…) still applies.
      S={src,A,custom,queries,scenarios:queries==='custom'?['custom']:[$('scenario').value==='all'?'random':$('scenario').value],sizes:[],res:{},originals:{},log:false,complete:true,date:new Date().toISOString(),environment:await Engine.call({op:'meta'})};
      $('out').innerHTML='<div class="card">Desteklenen bir veri yapısı dönüşümü bulunamadı. Bu sonuç kodun zaten en iyi olduğu anlamına gelmez; aşağıdaki laboratuvar deneylerini yine de çalıştırabilirsin.</div>'+labCardHTML();
      setStatus('Analiz tamamlandı.'); return;
    }
    const scenarios=queries==='custom'?['custom']:$('scenario').value==='all'?Object.keys(SCENARIOS):[$('scenario').value];
    const customN=Math.max(1,...custom.map(x=>Array.isArray(x)?x.length:1));
    const sizes=queries==='custom'?[customN]:[100,300,1000,3000,10000,30000].filter(n=>n<=+$('maxn').value);
    S={src,A,custom,queries,scenarios,sizes,res:{},originals:{},log:false,simN:1000000,complete:false,date:new Date().toISOString(),environment:await Engine.call({op:'meta'})};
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
        if(point&&A.lang!=='javascript') {
          const orig=await Engine.call({...base,op:'memory',src,n:point.n});
          const alt=await Engine.call({...base,op:'memory',src:f.altSrc,n:point.n});
          R.mem={n:point.n,orig:orig.peak,alt:alt.peak};renderResult(f);
        }
      }
    }
    // Line heatmap and step-by-step trace exist for Python only.
    const traced=A.lang==='javascript'?[]:safe;
    // Line heatmap: one traced run per accepted variant at a moderate size.
    for(const f of traced) {
      const entry=Object.entries(S.res[f.id].runs).find(([,r])=>r.verify?.status==='same');
      if(!entry) continue;
      const [scenario]=entry;
      const n=queries==='custom'?customN:Math.min(1000,Math.max(...sizes));
      const base={op:'profile',fname:A.P.fname,k:A.P.params.length,custom,scenario,queries,n};
      setStatus('Satır ısı haritası hazırlanıyor…');
      try {
        const original=await Engine.call({...base,src},20000);
        const alternative=await Engine.call({...base,src:f.altSrc},20000);
        S.res[f.id].profile={n,original,alternative};renderResult(f);
      } catch(e) { if(!Engine.ready) await Engine.ensure(setStatus); }
    }
    for(const f of traced) {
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
  } finally {setBusy(false); if(S?.A?.mode==='run') labRender();}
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
  return {app:'StructScope',version:'2.7.0',completed:S.complete,createdAt:S.date,
    environment:S.environment,method:{estimator:'median',repeats:5,warmups:1,inputCopyExcluded:true,preparationIncluded:true,timeoutSeconds:25,seedRule:'n * 7 + 1',verification:'return + arguments after call + stdout + exceptions',limits:'Evidence on tested inputs, not a proof; WebAssembly runtime.'},
    code:S.src,input:S.custom,queries:S.queries,scenarios:S.scenarios,sizes:S.sizes,analysis:S.A,originals:S.originals,results:S.res,laboratory:S.lab||null};
}
async function openShared(token) {
  const d=await decodeShare(token);
  if(d.app!=='StructScope'||!d.A) throw new Error('Paylaşım bağlantısı bozuk.');
  if(d.A.lang&&window.setLanguage) window.setLanguage(d.A.lang);
  S={...d,shared:true,complete:true,log:false,environment:d.environment||{}};
  $('code').value=d.src; if(d.custom) $('input').value=JSON.stringify(d.custom);
  renderCards();
  $('out').insertAdjacentHTML('afterbegin',`<section class="card shared-banner"><h2>Paylaşılan rapor</h2><p>${esc(new Date(d.date).toLocaleString('tr-TR'))} ${d.A.mode==='static'?' tarihinde statik olarak incelendi. Kod yukarıya yüklendi; yeniden incelemek için "Analiz et"e bas.':` tarihinde başka bir cihazda ölçüldü${d.environment?.python?' (Python '+esc(d.environment.python)+')':''}. Sonuçlar o cihaza aittir. Kod yukarıya yüklendi; kendi cihazında yeniden ölçmek için "Analiz et ve ölç"e bas.`}</p></section>`);
  S.A.findings.forEach(renderResult); renderReport();
  setStatus('Paylaşılan rapor gösteriliyor.');
}
function reportText() {
  const lines=['StructScope v2 — Deney raporu',S.date,`Durum: ${S.complete?'Tamamlandı':'Kısmi / durduruldu'}`,(S.A.lang==='java'?`Java (statik, ${S.environment.runtime||'StructScope Java ayrıştırıcısı'})`:S.A.lang==='javascript'?`JavaScript (${S.A.mode==='static'?'statik, ':''}${S.environment.runtime||'Acorn'}${S.A.mode==='run'&&S.environment.engine?', '+S.environment.engine:''})`:`Python: ${S.environment.python}`),`İş yükü: ${S.queries}`,`Girdi: ${JSON.stringify(S.custom)}`,''];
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
    const P=S.res[f.id].profile;
    if(P?.original?.lines?.length) { const t=heatLines(P.original).top; lines.push(`En sıcak satır (orijinal, n=${P.n}): ${t.line} · %${(t.share*100).toFixed(0)} · ${t.hits} kez`); }
    const M=S.res[f.id].map;
    if(M?.done) lines.push('Kazanan haritası: '+Object.entries(M.cells).map(([k,c])=>{const x=classifyCell(c.o,c.a);return `${k.replace('|',' × n=')}: ${x.kind==='alt'?'alternatif':x.kind==='orig'?'orijinal':x.kind==='tie'?'fark yok':'—'} (${x.label})`;}).join('; '));
    lines.push('');
  }
  lines.push('5 tekrar, medyan; hazırlık toplam süreye dahil. Sonuçlar bu ortamda ve test kapsamındadır. Eşdeğerlik kanıtı değildir.');
  return lines.join('\n');
}
function renderReport() {
  $('report')?.remove();
  const div=document.createElement('section');div.id='report';div.className='card';
  div.innerHTML=`<h2>Sade özet ve paylaşım</h2><div class="plain">${plainSummary(S).map(x=>'<p>'+esc(x)+'</p>').join('')}</div><p class="mut">Bu özet yalnızca ölçüm sonuçlarından kurallarla oluşturulur; kodun hiçbir yere gönderilmez.</p>
  <div class="row2"><button class="primary" id="share" ${S.complete?'':'disabled'}>Paylaşım bağlantısı oluştur</button><button class="ghost" id="aiprompt">Yapay zekâ için metni kopyala</button><span class="mut" id="shared"></span></div><div id="sharebox" hidden><input id="shareurl" readonly aria-label="Paylaşım bağlantısı"><p class="mut" id="sharenote"></p></div>
  <details><summary>Dışa aktar: metin, JSON, HTML, CSV</summary><p class="mut">Kod, girdi, test sonuçları, ham süreler ve çalışma ortamı JSON/HTML raporuna dahildir. Dosyayı paylaşırken kodun ve girdinin de paylaşılacağını unutma.</p><textarea class="rep" readonly aria-label="Rapor özeti"></textarea><div class="row2"><button class="ghost" id="copy">Özeti kopyala</button><button class="ghost" id="json">JSON indir</button><button class="ghost" id="html">HTML raporu indir</button><button class="ghost" id="csv">CSV indir</button><span class="mut" id="copied"></span></div></details>`;
  $('out').appendChild(div);div.querySelector('textarea').value=reportText();
  $('share').onclick=async()=>{
    try{
      const token=await encodeShare(shareable(S));
      const url=location.href.split('#')[0]+'#r='+token;
      $('sharebox').hidden=false;$('shareurl').value=url;$('shareurl').select();
      let note=`Bağlantı ${fmtN(url.length)} karakter. Kod, girdin ve sonuçlar bağlantının içinde; sunucuya hiçbir şey yüklenmez, bağlantıyı alan herkes kodunu görebilir. Satır izleri bağlantıya eklenmez.`;
      if(url.length>8000) note+=' Bağlantı uzun; bazı mesajlaşma uygulamaları kısaltabilir. Gerekirse HTML raporunu indirip dosya olarak paylaş.';
      $('sharenote').textContent=note;
      try{await navigator.clipboard.writeText(url);$('shared').textContent='Bağlantı kopyalandı.';}catch{$('shared').textContent='Bağlantıyı seçtim; Ctrl+C ile kopyala.';}
    }catch(e){$('shared').textContent='Bağlantı oluşturulamadı: '+(e.message||e);}
  };
  $('aiprompt').onclick=async()=>{try{await navigator.clipboard.writeText(aiPrompt(S));$('shared').textContent='Metin kopyalandı; istediğin yapay zekâ sohbetine yapıştırabilirsin.';}catch{$('shared').textContent='Kopyalanamadı.';}};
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
