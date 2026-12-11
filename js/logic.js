const META = {
  membership: {title:'Üyelik arama',altName:'set',cx:['O(n) / arama','Ortalama O(1) / arama'],
    why:'Liste üyeliği elemanları sırayla kontrol eder. set, hash tablosuyla ortalama sabit zamanda arar. set oluşturmak O(n) maliyetlidir; az sayıda sorguda kazanç sağlamayabilir.',
    caveats:['Elemanlar hashlenebilir olmalı.','set hazırlığı toplam süreye dahildir.','Gösterilen karmaşıklık tek bir arama içindir; bütün fonksiyonun karmaşıklığı değildir.']},
  pop0: {title:'Kuyruk başından çıkarma',altName:'deque',cx:['O(n) / çıkarma','O(1) / çıkarma'],
    why:'list.pop(0), kalan elemanları kaydırır. deque.popleft() baştan sabit zamanda çıkarır. Parametreyi deque kopyasına çevirmek, çağıranın listesindeki değişiklikleri korumayabilir; doğrulama bunu ayrıca kontrol eder.',
    caveats:['Girdiyi yerinde değiştirme davranışı farklıysa öneri reddedilir.','Liste kopyasının kuyruğa çevrilmesi zaman ve bellek gerektirir.']},
  count: {title:'Tekrarlanan sayım',altName:'Counter',cx:['O(n × k)','O(n + k) ortalama'],
    why:'Her list.count çağrısı listeyi yeniden tarar. Counter sayımları bir geçişte hazırlar. k, sayım sorgusu sayısıdır; tek sorguda Counter maliyeti daha yüksek olabilir.',
    caveats:['Elemanlar hashlenebilir olmalı.','Veri değişirse önceden hesaplanan sayımlar güncelliğini kaybeder.']},
  index: {title:'Tekrarlanan konum arama',altName:'dict',cx:['O(n) / arama','Ortalama O(1) / arama'],
    why:'list.index her çağrıda listeyi baştan tarar. Değer → ilk konum sözlüğü bir kez kurulur, sonra her arama ortalama sabit zamandır. Bulunamayan değerlerde özgün list.index çağrısı korunur, böylece aynı ValueError oluşur.',
    caveats:['Elemanlar hashlenebilir olmalı.','Liste fonksiyon içinde değişmemeli; değişirse sözlük eskir.','Sözlük ek bellek kullanır.']},
  insort: {title:'Ekle ve yeniden sırala',altName:'bisect.insort',cx:['O(n log n) / ekleme','O(n) / ekleme (O(log n) arama)'],
    why:'Her eklemeden sonra list.sort() bütün listeyi yeniden sıralar. bisect.insort doğru konumu ikili aramayla bulur ve elemanı oraya yerleştirir.',
    caveats:['Liste ekleme öncesinde zaten sıralı olmalı; değilse sonuç farklı olur ve doğrulama bunu yakalar.','Ekleme yine elemanları kaydırır; çok büyük veri için heapq veya sıralı yapılar düşünülebilir.']},
  heap: {title:'En küçüğü bul ve çıkar',altName:'heapq',cx:['O(n) / çıkarma','O(log n) / çıkarma'],
    why:'min(liste) bütün listeyi tarar, remove da elemanı bulup kalanları kaydırır. heapq listeyi bir kez yığına çevirir; sonra en küçüğü çıkarmak ve yeni eleman eklemek logaritmik zamandır.',
    caveats:['Yığın düzeni sıralı liste düzeni değildir; listenin sırası başka yerde kullanılıyorsa dönüşüm reddedilir.','Eşit değerlerden hangisinin önce çıkacağı farklı olabilir.']},
  slots: {title:'Çok sayıda küçük nesne',altName:'__slots__',cx:['Nesne başına __dict__','Sabit alanlar, __dict__ yok'],
    why:'Python nesneleri alanlarını varsayılan olarak her nesne için ayrı bir sözlükte (__dict__) tutar. __slots__ alanları sabitler; çok sayıda nesne oluşturulduğunda bellek belirgin biçimde azalır, alan erişimi de biraz hızlanabilir.',
    caveats:['Sonradan yeni alan eklenemez.','Kalıtımda her sınıfın kendi __slots__ tanımı gerekir.','Asıl kazanç bellektedir; süre farkı küçük olabilir.']},
  numpy: {title:'Sayısal döngü',altName:'numpy',cx:['Python döngüsü','Vektörel işlem'],
    why:'Sayı listeleri üzerinde eleman eleman yapılan aritmetik, numpy dizilerinde C seviyesinde tek seferde yapılabilir. Büyük dizilerde genellikle çok daha hızlıdır.',
    caveats:['numpy türleri (int64/float64) Python sayılarından farklıdır; büyük tamsayılar taşabilir.','Kayan nokta toplamları farklı sırayla yapıldığından son basamaklar değişebilir.','Küçük listelerde dönüşüm maliyeti kazancı aşabilir.']},
  strjoin: {title:'Döngüde metin birleştirme',altName:'str.join',cx:['O(n²) kopyalama riski','O(n)'],
    why:'Metinler değiştirilemez; döngüde s += ... her seferinde yeni bir metin oluşturabilir. Parçaları listede toplayıp sonda "".join ile birleştirmek toplam kopyalamayı doğrusal tutar.',
    caveats:['CPython bazı durumlarda += işlemini yerinde hızlandırır; fark küçük metinlerde görünmeyebilir.']}
};

// Finding-specific "why" text: names the variable, the lines and why it matters here.
function explain(f) {
  const where = f.where && f.where !== '<modül>' ? `\`${f.where}\` içinde ` : '';
  const lines = `satır ${f.lineNos.join(', ')}`;
  const loop = f.inLoop ? ' Bu işlem bir döngünün içinde, yani girdi büyüdükçe tekrar tekrar çalışıyor.' : '';
  const n = '`' + f.name + '`';
  switch (f.kind) {
    case 'membership': return `${where}${lines}: ${n} üzerinde \`in\` ile arama yapılıyor. ${n} bir liste ise her arama elemanları baştan sona tarar.${loop} set'e bir kez çevirmek her aramayı ortalama sabit zamana indirir.`;
    case 'pop0': return `${where}${lines}: ${n}.pop(0) listenin başından eleman çıkarıyor ve kalan bütün elemanları bir sola kaydırıyor.${loop} deque.popleft() kaydırma yapmaz.`;
    case 'count': return `${where}${lines}: ${n}.count(...) her çağrıda listenin tamamını sayıyor.${loop} Counter ile bütün sayımlar tek geçişte hazırlanır.`;
    case 'index': return `${where}${lines}: ${n}.index(...) her çağrıda listeyi baştan tarıyor.${loop} Değer → konum sözlüğü bir kez kurulursa her arama ortalama sabit zamandır.`;
    case 'insort': return `${where}${lines}: ${n} listesine eleman eklendikten hemen sonra liste baştan sıralanıyor.${loop} bisect.insort elemanı doğru yere tek adımda yerleştirir.`;
    case 'heap': return `${where}${lines}: ${n} içindeki en küçük eleman min() ile bulunup remove() ile çıkarılıyor; ikisi de listeyi tarıyor.${loop} heapq ile her çıkarma logaritmik zamandır.`;
    case 'slots': return `${lines}: \`${f.className || f.name}\` sınıfından nesneler oluşturuluyor${f.attrs?.length ? ' (alanlar: ' + f.attrs.join(', ') + ')' : ''}. Her nesne alanlarını ayrı bir sözlükte tutuyor.${loop} __slots__ nesne başına belleği azaltır.`;
    case 'numpy': return `${where}${lines}: ${n} üzerindeki sayısal işlem eleman eleman Python döngüsüyle yapılıyor. numpy ile aynı hesap tek vektörel işlemle yapılabilir.`;
    case 'strjoin': return `${where}${lines}: ${n} metni döngüde += ile büyütülüyor. Parçaları listede toplayıp sonda birleştirmek daha az kopyalama yapar.`;
    default: return META[f.kind]?.why || '';
  }
}

// Empirical growth: least-squares slope of log(time) over log(n).
// Only points well above timer resolution are used; returns null when evidence is weak.
function estimateGrowth(pts, minTime = 5e-4) {
  // A point counts when one timed sample (t × inner repetitions) is well above the timer step.
  const use = (pts || []).filter(p => !p.over && p.n > 0 && p.t > 0 && p.t * (p.inner || 1) >= minTime);
  if (use.length < 3) return null;
  const nmin = Math.min(...use.map(p => p.n)), nmax = Math.max(...use.map(p => p.n));
  if (nmax / nmin < 4) return null;
  const xs = use.map(p => Math.log(p.n)), ys = use.map(p => Math.log(p.t));
  const mx = xs.reduce((a,b) => a+b, 0) / xs.length, my = ys.reduce((a,b) => a+b, 0) / ys.length;
  let sxy = 0, sxx = 0, syy = 0;
  xs.forEach((x, i) => { sxy += (x-mx)*(ys[i]-my); sxx += (x-mx)**2; syy += (ys[i]-my)**2; });
  const slope = sxy / sxx, r2 = syy ? (sxy*sxy)/(sxx*syy) : 1;
  const label = slope < 0.3 ? 'O(1)' : slope < 0.8 ? 'alt-doğrusal (ör. O(log n) / O(√n))' : slope < 1.3 ? 'O(n) veya O(n log n)' : slope < 1.7 ? 'O(n) ile O(n²) arası' : slope < 2.4 ? 'O(n²)' : 'O(n³) veya daha kötü';
  return {slope, r2, label, points: use.length, reliable: r2 >= 0.9, intercept: my - slope*mx, nmax};
}

// Durations for the scale simulation, which can reach minutes or hours.
function fmtLong(t) {
  if (t < 120) return null;
  if (t < 7200) return (t / 60).toFixed(1) + ' dk';
  if (t < 172800) return (t / 3600).toFixed(1) + ' saat';
  return (t / 86400).toFixed(1) + ' gün';
}

// Scale simulation: extends the fitted power law t = e^c · n^b to a larger n.
// Only for reliable fits; the further from the measured range, the less trustworthy.
function extrapolate(g, n) {
  if (!g || !g.reliable) return null;
  const t = Math.exp(g.intercept + g.slope * Math.log(n));
  return {t, factor: n / g.nmax, far: n / g.nmax > 100};
}

// Winner-map cell: ratio = original / alternative median time.
function classifyCell(o, a) {
  if (!o || !a) return {kind: 'none', label: 'ölçülmedi'};
  if (o.err || a.err) return {kind: 'none', label: 'hata'};
  if (o.over && a.over) return {kind: 'none', label: 'süre sınırı'};
  if (o.over) return {kind: 'alt', ratio: o.t / a.t, label: '> ' + (o.t / a.t).toFixed(1) + '×', bound: true};
  if (a.over) return {kind: 'orig', ratio: o.t / a.t, label: '< ' + (o.t / a.t).toFixed(2) + '×', bound: true};
  const ratio = o.t / a.t;
  const overlap = o.best <= a.maximum && a.best <= o.maximum;
  const kind = overlap || (ratio < 1.15 && ratio > 1 / 1.15) ? 'tie' : ratio > 1 ? 'alt' : 'orig';
  return {kind, ratio, overlap, label: ratio >= 10 ? Math.round(ratio) + '×' : ratio.toFixed(2) + '×'};
}

// Map of line → heat (0..1) from a profile; also the hottest line.
function heatLines(profile) {
  const out = new Map(); let top = null;
  for (const l of (profile?.lines || [])) {
    out.set(l.line, l);
    if (!top || l.share > top.share) top = l;
  }
  return {byLine: out, top};
}

// Line-level diff (LCS). Returns [{type:'same'|'del'|'add', text}].
function lineDiff(a, b) {
  const A = a.split('\n'), B = b.split('\n'), n = A.length, m = B.length;
  const L = Array.from({length:n+1}, () => new Array(m+1).fill(0));
  for (let i = n-1; i >= 0; i--) for (let j = m-1; j >= 0; j--)
    L[i][j] = A[i] === B[j] ? L[i+1][j+1] + 1 : Math.max(L[i+1][j], L[i][j+1]);
  const out = []; let i = 0, j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) { out.push({type:'same', text:A[i]}); i++; j++; }
    else if (L[i+1][j] >= L[i][j+1]) out.push({type:'del', text:A[i++]});
    else out.push({type:'add', text:B[j++]});
  }
  while (i < n) out.push({type:'del', text:A[i++]});
  while (j < m) out.push({type:'add', text:B[j++]});
  return out;
}
const SCENARIOS = {random:'Rastgele',repeated:'Çok tekrar',unique:'Benzersiz',sorted:'Sıralı',absent:'Ayrık listeler'};
function summarize(orig,alt) {
  const mo = new Map(orig.pts.map(p => [p.n,p]));
  const common = alt.pts.filter(p => mo.has(p.n));
  if (!common.length) return null;
  const last = common.at(-1), first = common[0], o = mo.get(last.n);
  return {n:last.n,tO:o.t,tA:last.t,ratio:o.t/last.t,
    noisy: o.spread > .5 || last.spread > .5,
    overlap: o.best <= last.maximum && last.best <= o.maximum,
    cross:common.find(p => mo.get(p.n).t/p.t>1.2)?.n,
    smallLoss:mo.get(first.n).t/first.t<.85,firstN:first.n};
}
function parseInput(text,k) {
  if (text.length > 30000) throw new Error('Test girdisi en fazla 30.000 karakter olabilir.');
  let a;
  try { a=JSON.parse(text); } catch { throw new Error('Test girdisi geçerli JSON olmalı. Örnek: [[1,2,3],[2,4]]'); }
  if(!Array.isArray(a) || a.length!==k) throw new Error(`Dış listede ${k} parametre değeri bulunmalı.`);
  return a;
}
function downloadFile(name,text,type='text/plain;charset=utf-8') {
  const url=URL.createObjectURL(new Blob([text],{type}));
  const a=document.createElement('a'); a.href=url; a.download=name; a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
if(typeof module!=='undefined') module.exports={summarize,parseInput,explain,estimateGrowth,lineDiff,META,extrapolate,classifyCell,heatLines,fmtLong};
