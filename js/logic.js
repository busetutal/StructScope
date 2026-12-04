const META = {
  membership: {title:'Üyelik arama',altName:'set',cx:['O(n) / arama','Ortalama O(1) / arama'],
    why:'Liste üyeliği elemanları sırayla kontrol eder. set, hash tablosuyla ortalama sabit zamanda arar. set oluşturmak O(n) maliyetlidir; az sayıda sorguda kazanç sağlamayabilir.',
    caveats:['Elemanlar hashlenebilir olmalı.','set hazırlığı toplam süreye dahildir.','Gösterilen karmaşıklık tek bir arama içindir; bütün fonksiyonun karmaşıklığı değildir.']},
  pop0: {title:'Kuyruk başından çıkarma',altName:'deque',cx:['O(n) / çıkarma','O(1) / çıkarma'],
    why:'list.pop(0), kalan elemanları kaydırır. deque.popleft() baştan sabit zamanda çıkarır. Parametreyi deque kopyasına çevirmek, çağıranın listesindeki değişiklikleri korumayabilir; doğrulama bunu ayrıca kontrol eder.',
    caveats:['Girdiyi yerinde değiştirme davranışı farklıysa öneri reddedilir.','Liste kopyasının kuyruğa çevrilmesi zaman ve bellek gerektirir.']},
  count: {title:'Tekrarlanan sayım',altName:'Counter',cx:['O(n × k)','O(n + k) ortalama'],
    why:'Her list.count çağrısı listeyi yeniden tarar. Counter sayımları bir geçişte hazırlar. k, sayım sorgusu sayısıdır; tek sorguda Counter maliyeti daha yüksek olabilir.',
    caveats:['Elemanlar hashlenebilir olmalı.','Veri değişirse önceden hesaplanan sayımlar güncelliğini kaybeder.']}
};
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
if(typeof module!=='undefined') module.exports={summarize,parseInput};
