// Language registry. Each language provides a runtime (see engine.js), a core file that
// implements the JSON protocol, examples and UI texts. The selector appears automatically
// once more than one language is marked ready.
const LANGUAGES = {
  python: {
    id: 'python', label: 'Python', status: 'ready', runtime: 'pyodide',
    unit: 'fonksiyon', examples: () => EXAMPLES, problems: () => (typeof PROBLEMS !== 'undefined' ? PROBLEMS : {}),
    inputHint: 'Dış listedeki her değer bir parametre: iki parametre için <code>[[1,2,3],[2,4]]</code>. Bu veri doğrulamada ve animasyonda kullanılır.'
  },
  javascript: {
    id: 'javascript', label: 'JavaScript', status: 'ready', runtime: 'acornjs',
    unit: 'fonksiyon', examples: () => (typeof EXAMPLES_JS !== 'undefined' ? EXAMPLES_JS : {}),
    modeHint: 'Tek bir fonksiyon (1–3 parametre) yapıştırırsan alternatifiyle birlikte tarayıcıda çalıştırılır, davranışı karşılaştırılır ve süresi ölçülür. DOM, fetch, import veya dosyada doğrudan çalışan komutlar içeren kodlar ve TypeScript statik olarak incelenir.',
    inputHint: 'Dış listedeki her değer bir parametre, ör. <code>[[{"id":1}],[1,2]]</code>. Boş bırakırsan koddan tahmin edilen bir örnek yazılır. Otomatik ölçümde diziler ve sözlükler bu örneğin biçimiyle n elemana büyütülür; tek değerler aynen kalır.'
  },
  // Static-only languages: the code is read, never compiled or run, so there is no timing or memory.
  java: {
    id: 'java', label: 'Java', status: 'ready', runtime: 'javastatic', staticOnly: true,
    unit: 'metot', examples: () => (typeof EXAMPLES_JAVA !== 'undefined' ? EXAMPLES_JAVA : {}),
    placeholder: 'Java kodunu (bir sınıf veya dosyanın tamamı) buraya yapıştır…',
    runNote: 'Kod derlenmez ve çalıştırılmaz · statik analiz',
    modeHint: 'Java kodu tarayıcıda derlenip çalıştırılamadığı için yalnızca statik analiz yapılır: hız ve bellek ölçülmez, davranış testi yapılmaz. Bildirilen türler (ör. List<String> ad = new ArrayList<>()) okunduğu için türü belli olan bulgular kesin, türü dosyadan görülemeyenler olası diye işaretlenir.',
    inputHint: 'Java kodu çalıştırılmadığı için test girdisi kullanılmaz.'
  }
};
// Planned languages, shown only as roadmap information.
const PLANNED_LANGUAGES = ['C', 'C++', 'C#', 'Go', 'Rust', 'PHP', 'Ruby', 'Kotlin', 'Swift'];  // TypeScript is read statically by the JavaScript core
const readyLanguages = () => Object.values(LANGUAGES).filter(l => l.status === 'ready');
if (typeof module !== 'undefined') module.exports = {LANGUAGES, PLANNED_LANGUAGES, readyLanguages};
