// Learning mode: short questions about data structure choices. Each answer is explained,
// and runnable snippets can be loaded into the analyzer to see real measurements.
const QUIZ = [
  {topic:'Üyelik', q:'Bu fonksiyonda girdi büyüdükçe en çok zaman hangi satırda harcanır?',
    code:`def ortak(a, b):
    sonuc = []
    for x in a:
        if x in b:
            sonuc.append(x)
    return sonuc`,
    options:['for x in a:', 'if x in b:', 'sonuc.append(x)', 'return sonuc'], answer:1,
    why:'`x in b` bir listede elemanları baştan sona tarar. Döngünün içinde olduğu için toplam iş len(a) × len(b) olur. `b` bir kez set\'e çevrilirse her arama ortalama sabit zamana iner.', measure:true},
  {topic:'Kuyruk', q:'Bir listenin başından sürekli eleman çıkarıyorsun. Hangi yapı daha uygun?',
    code:`while is_listesi:
    is_ = is_listesi.pop(0)`,
    options:['list', 'set', 'collections.deque', 'dict'], answer:2,
    why:'`list.pop(0)` kalan bütün elemanları bir sola kaydırır (O(n)). `deque.popleft()` iki uçtan da sabit zamanda çıkarır.'},
  {topic:'Sayım', q:'Bu kodun karmaşıklığı nedir? (n = len(a))',
    code:`def en_cok(a):
    return max(a, key=lambda x: a.count(x))`,
    options:['O(n)', 'O(n log n)', 'O(n²)', 'O(1)'], answer:2,
    why:'`max` her eleman için `a.count(x)` çağırır ve her çağrı listenin tamamını sayar: n × n. `Counter(a).most_common(1)` aynı işi tek geçişte yapar.'},
  {topic:'Karar', q:'Bir listede yalnızca BİR kez arama yapacaksın. Önce set\'e çevirmek hızlandırır mı?',
    options:['Evet, set her zaman daha hızlıdır', 'Hayır, set\'i kurmak da bütün listeyi gezmek demektir', 'Sadece sayılar için hızlandırır', 'Sadece sıralı listelerde hızlandırır'], answer:1,
    why:'set kurmak O(n) iş ve ek bellek ister. Tek aramada bu maliyet geri kazanılmaz; kazanç arama sayısı arttıkça başlar. StructScope\'un kazanan haritası bu geçiş noktasını gerçek ölçümle gösterir.'},
  {topic:'Sıralı ekleme', q:'Sıralı bir listeye tek tek eleman ekleyip sıralı tutmak istiyorsun. En iyi seçenek hangisi?',
    code:`for x in yeni:
    sirali.append(x)
    sirali.sort()`,
    options:['Her eklemeden sonra sort() (mevcut hâli)', 'bisect.insort(sirali, x)', 'set kullanmak', 'Listeyi ters çevirmek'], answer:1,
    why:'`sort()` her seferinde bütün listeyi yeniden sıralar. `bisect.insort` doğru konumu ikili aramayla bulur; set ise sırayı ve tekrarları korumaz.'},
  {topic:'Yığın', q:'Sürekli en küçük elemanı çıkarıp yeni elemanlar eklediğin bir yapı lazım. Hangisi?',
    options:['list + min() + remove()', 'heapq', 'dict', 'tuple'], answer:1,
    why:'`min()` ve `remove()` ikisi de listeyi tarar (O(n)). heapq ile en küçüğü çıkarmak ve eklemek O(log n)\'dir.'},
  {topic:'Algoritma', q:'İki eleman toplamı hedefe eşit mi diye bakan bu kodu nasıl hızlandırırsın?',
    code:`for i in range(len(a)):
    for j in range(i + 1, len(a)):
        if a[i] + a[j] == hedef:
            return True`,
    options:['İç döngüyü while ile yazmak', 'Görülen değerleri bir set\'te tutup her eleman için hedef - x\'e bakmak', 'Listeyi kopyalamak', 'range yerine enumerate kullanmak'], answer:1,
    why:'İç içe döngü yaklaşık n²/2 çift dener. Her eleman için `hedef - x` daha önce görüldü mü diye set\'e bakmak işi tek geçişe (O(n)) indirir. Döngü yazım biçimini değiştirmek karmaşıklığı değiştirmez.'},
  {topic:'Bellek', q:'Milyonlarca küçük nesne oluşturuyorsun. Belleği en çok ne azaltır?',
    code:`class Nokta:
    def __init__(self, x, y):
        self.x = x
        self.y = y`,
    options:['Sınıfa __slots__ = ("x", "y") eklemek', 'Alanları büyük harfle yazmak', 'Nesneleri set içinde tutmak', 'Metot eklemek'], answer:0,
    why:'Varsayılan olarak her nesne alanlarını ayrı bir sözlükte (`__dict__`) tutar. `__slots__` bu sözlüğü kaldırır; nesne sayısı arttıkça bellek kazancı belirginleşir.'},
  {topic:'Metin', q:'Döngüde metin birleştirirken hangisi büyük veride daha güvenlidir?',
    code:`rapor = ""
for satir in satirlar:
    rapor += satir + "\\n"`,
    options:['Mevcut hâli (+=)', 'Parçaları listede toplayıp sonda "".join(...)', 'Her adımda str() çağırmak', 'Metni tersten kurmak'], answer:1,
    why:'Metinler değiştirilemez; `+=` her seferinde yeni metin üretebilir ve toplam kopyalama karesel büyüyebilir. `"".join(parcalar)` toplam boyutu bir kez hesaplayıp tek seferde birleştirir.'},
  {topic:'Döngüde hesap', q:'Bu kodda gereksiz tekrarlanan iş hangisi?',
    code:`def normallestir(puanlar):
    return [p / max(puanlar) for p in puanlar]`,
    options:['Bölme işlemi', 'max(puanlar) her eleman için yeniden hesaplanıyor', 'Liste üreteci kullanılması', 'return ifadesi'], answer:1,
    why:'`puanlar` değişmediği hâlde `max(puanlar)` her eleman için bütün listeyi tarar (O(n²)). Değeri bir kez hesaplayıp değişkende tutmak işi O(n)\'e indirir.'}
];

// Pure helpers (tested in tests/test_logic.js).
function quizGrade(answers, quiz = QUIZ) {
  const wrong = quiz.map((q, i) => i).filter(i => answers[i] !== undefined && answers[i] !== quiz[i].answer);
  const correct = quiz.filter((q, i) => answers[i] === q.answer).length;
  const answered = quiz.filter((q, i) => answers[i] !== undefined).length;
  return {correct, answered, total: quiz.length, wrong, done: answered === quiz.length};
}
function quizLevel(correct, total) {
  const r = total ? correct / total : 0;
  return r === 1 ? 'Kusursuz: veri yapısı seçimlerinde gözün keskin.' : r >= 0.8 ? 'Çok iyi: birkaç ayrıntı dışında hepsini yakaladın.'
    : r >= 0.5 ? 'İyi bir başlangıç: yanlışlarını tekrar edip açıklamalara göz at.' : 'Isınma turu: açıklamaları oku, örnekleri ölçüp farkı kendin gör.';
}

if (typeof module !== 'undefined') module.exports = {QUIZ, quizGrade, quizLevel};

// UI (browser only)
if (typeof document !== 'undefined') (function () {
  const root = document.getElementById('quizbody'); if (!root) return;
  const store = {get(k){try{return JSON.parse(localStorage.getItem(k));}catch{return null;}}, set(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch{}}};
  let order = QUIZ.map((q, i) => i), pos = 0, answers = {};
  const code = s => `<pre class="code">${esc(s)}</pre>`;
  const rich = s => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');
  function render() {
    if (pos >= order.length) return finish();
    const i = order[pos], q = QUIZ[i], a = answers[i];
    root.innerHTML = `<div class="quiz-top"><span class="gc-cat">${esc(q.topic)}</span><span class="mut">Soru ${pos + 1} / ${order.length}</span></div>
      <div class="quiz-bar"><i style="width:${pos / order.length * 100}%"></i></div>
      <p class="quiz-q">${rich(q.q)}</p>${q.code ? code(q.code) : ''}
      <div class="quiz-opts">${q.options.map((o, k) => `<button class="quiz-opt${a === undefined ? '' : k === q.answer ? ' ok' : k === a ? ' bad' : ''}" data-k="${k}" ${a === undefined ? '' : 'disabled'}>${rich(o)}</button>`).join('')}</div>
      ${a === undefined ? '' : `<div class="quiz-why ${a === q.answer ? 'ok' : 'bad'}"><b>${a === q.answer ? 'Doğru.' : 'Yanlış.'}</b> ${rich(q.why)}</div>
      <div class="row2">${q.measure ? '<button class="ghost" id="quizmeasure">Bu kodu ölç</button>' : ''}<button class="primary" id="quiznext">${pos + 1 < order.length ? 'Sonraki soru →' : 'Sonucu gör'}</button></div>`}`;
    root.querySelectorAll('.quiz-opt').forEach(b => b.onclick = () => { answers[i] = +b.dataset.k; render(); });
    const next = document.getElementById('quiznext'); if (next) { next.onclick = () => { pos++; render(); }; next.focus(); }
    const m = document.getElementById('quizmeasure');
    if (m) m.onclick = () => { document.getElementById('code').value = q.code; document.getElementById('input').value = '[[1,2,3,4],[2,4,6]]';
      document.getElementById('code').scrollIntoView({behavior: 'smooth', block: 'center'}); };
  }
  function finish() {
    const g = quizGrade(answers), best = Math.max(g.correct, store.get('structscope.quizBest') || 0);
    store.set('structscope.quizBest', best);
    const wrong = g.wrong;
    root.innerHTML = `<p class="quiz-score"><b>${g.correct} / ${g.total}</b> doğru</p><p>${esc(quizLevel(g.correct, g.total))}</p><p class="mut">Bu tarayıcıdaki en iyi skorun: ${best} / ${g.total}</p>
      ${wrong.length ? `<p class="ctitle">Tekrar edilecek konular</p><ul>${wrong.map(i => `<li>${esc(QUIZ[i].topic)}: ${rich(QUIZ[i].q)}</li>`).join('')}</ul>` : ''}
      <div class="row2">${wrong.length ? '<button class="primary" id="quizretry">Yanlışları tekrar et</button>' : ''}<button class="ghost" id="quizreset">Baştan başla</button></div>`;
    const retry = document.getElementById('quizretry');
    if (retry) retry.onclick = () => { order = wrong; wrong.forEach(i => delete answers[i]); pos = 0; render(); };
    document.getElementById('quizreset').onclick = () => { order = QUIZ.map((q, i) => i); answers = {}; pos = 0; render(); };
  }
  render();
})();
