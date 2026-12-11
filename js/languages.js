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
    id: 'javascript', label: 'JavaScript', status: 'ready', runtime: 'acornjs', staticOnly: true,
    unit: 'fonksiyon', examples: () => (typeof EXAMPLES_JS !== 'undefined' ? EXAMPLES_JS : {}),
    modeHint: 'JavaScript kodu çalıştırılmaz: fonksiyonlar, sınıflar ve modüller statik olarak incelenir. Hız ölçümü ve davranış testi JavaScript için sonraki adımda gelecek.',
    inputHint: ''
  }
};
// Planned languages, shown only as roadmap information.
const PLANNED_LANGUAGES = ['TypeScript', 'Java', 'C#', 'C++', 'Go'];
const readyLanguages = () => Object.values(LANGUAGES).filter(l => l.status === 'ready');
if (typeof module !== 'undefined') module.exports = {LANGUAGES, PLANNED_LANGUAGES, readyLanguages};
