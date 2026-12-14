# StructScope mimarisi ve yeni dil ekleme

StructScope'un arayüzü dilden bağımsızdır. Her dil iki parça getirir: tarayıcıda çalışan bir **çalışma ortamı** (runtime) ve aynı JSON protokolünü uygulayan bir **çekirdek**. Python için bunlar Pyodide ve `python/core.py` dosyasıdır. Kodu tarayıcıda çalıştırılamayan diller (Java ve sıradakiler) **statik dil** olarak eklenir: çekirdekleri düz JavaScript'tir, yalnızca `analyze` ve `meta` işlemlerini uygular ve aynı dosya hem tarayıcıda hem Node.js'te (CLI, GitHub Action, VS Code) çalışır.

## Katmanlar

| Katman | Dosya | Görev |
|---|---|---|
| Dil kaydı | `js/languages.js` | Dilin adı, çalışma ortamı, örnekleri ve arayüz metinleri |
| Çalışma ortamı | `js/engine.js` → `RUNTIMES` | Web Worker içinde yorumlayıcıyı başlatır, çekirdeği yükler, iptal ve zaman aşımı |
| Çekirdek | ör. `python/core.py` | `dispatch(json) → json`: analiz, doğrulama, ölçüm, bellek, satır izi |
| Arayüz | `js/ui.js`, `js/chart.js`, `js/anim.js` | Dilden bağımsız; yalnızca protokol verisini gösterir |
| Açıklamalar | `js/logic.js` → `META`, `explain()` | Bulgu türü başına başlık, karmaşıklık ve "Neden?" metni |
| Tarayıcı dışı giriş | `scanners/index.js` | Python dışındaki diller için CLI, Action ve VS Code eklentisinin tek girişi (uzantı → dil tarayıcısı) |

## Protokol

Her istek `{op, ...}` biçiminde bir JSON nesnesidir; çekirdek bir JSON nesnesi döndürür. Kullanıcıya gösterilecek hatalar istisna olarak değil, şu biçimde döner:

```json
{"__error__": {"message": "Satır 3: Metin kapatılmamış.", "line": 3, "text": "x = al(\"Gelir", "hint": "Kod yarıda kesilmiş olabilir."}}
```

| `op` | Girdi | Çıktı |
|---|---|---|
| `analyze` | `src` | `mode` (`run` / `static`), `modeReason`, `normSrc`, `P` (fonksiyon adı, parametreler), `findings[]` |
| `meta` | – | sürüm, yorumlayıcı sürümü, zamanlayıcı bilgisi |
| `verify` | `src`, `alt`, `fname`, `k`, `custom`, `scenario`, `queries` | `status` (`same` / `diff` / `inconclusive`), karşı örnek |
| `bench` | `src`, `fname`, `n`, `k`, `scenario`, `queries`, `custom`, `finding` | medyan, min, maks, ham örnekler, isteğe bağlı hazırlık/gövde |
| `memory` | `bench` ile aynı | `peak` bayt veya `null` |
| `trace` | `src`, `fname`, `k`, `custom` | satır olayları (en fazla 160) |
| `oplog` | `bench` ile aynı + `limit`, `synth` | koleksiyon işlemleri, yapı başına toplamlar ve işlem profili, tekrarlanan taramalar, tekrar çağrılar, isteğe bağlı yapı sentezi (yalnızca Python) |
| `calibrate` | – | list/deque/set/Counter için işlem başına süre (16, 256, 4096 eleman) |
| `extract` | `src` (bütün dosya), `fname` | fonksiyon + çağırdığı yardımcılar + standart kitaplık importları (zaman makinesi) |

`bench`, `memory`, `profile` ve `oplog` ayrıca şunları kabul eder: `args` (hazır parametre listeleri, kötü girdi avcısı), `seed` (girdi tohumu), `shake` (ölçümden önce rastgele boyutlu bellek ayırarak yerleşimi değiştirir) ve `target` (tek ölçüm örneğinin hedef süresi, çok küçük girdiler için).

Bir bulgu (`finding`) en az şu alanları taşır: `id`, `kind`, `name`, `lineNos`, `safe`, `inLoop`. Güvenli dönüşümlerde `altSrc`, öneri olanlarda `reason` ve isteğe bağlı `hint`, statik modda `static: true`, `where` ve `examples[]` bulunur. Türü koddan kesin çıkarılamayan bulgular `certain: false` (Python'da `confidence: "olasi"`) ve isteğe bağlı `typeNote` (nedeni) taşır; arayüz bunlara "olası" rozeti koyar.

## Statik bir dil ekleme (Java örneği)

1. **Çekirdek:** `java/core.js` gibi, `dispatch(json)` dışa veren ve global bir nesne tanımlayan (`var StructScopeJava = …`) bir dosya. `analyze` cevabı `mode: 'static'`, `lang`, `P` (`functions`, `classes`) ve `findings[]` döndürür; çalıştırma işlemleri (`verify`, `bench`) Türkçe bir açıklamayla reddedilir.
2. **Çalışma ortamı:** `js/engine.js` → `RUNTIMES` içine tek satır: `javastatic: staticRuntime('java/core.js', 'StructScopeJava')`.
3. **Dil kaydı:** `js/languages.js` → `staticOnly: true`, `placeholder`, `runNote`, `modeHint` ve örnek dosyası (`js/examples_java.js`, `index.html`'e bir `<script>`).
4. **Açıklamalar:** yeni bulgu türleri için `js/logic.js` → `META` ve `explain()`; `js/ui.js` içinde dilin statik analiz başlığı.
5. **Tarayıcı dışı:** `java/scan.js` (`scanSource(src, path)` → `{findings, error}`, kısa başlıklar) ve `scanners/index.js` → `LANGUAGES` içinde bir satır; `python/structscope_cli.py` → `NODE_LANGUAGES` içinde uzantılar; `action.yml` uzantı listesi; VS Code eklentisinde `NODE_LANGUAGES`, `activationEvents` ve `scripts/copy-python.js`.
6. **Testler:** `tests/test_java_core.js` (kalıplar, kesin/olası, yanlış alarm korumaları, hatalar, protokol), `tests/test_cli.py` içinde CLI testi, `examples/` altında bir örnek dosya (Action'ın beklediği bulgu sayısı `.github/workflows/structscope.yml` içinde).

## Çalıştırılabilen bir dil ekleme adımları

1. **Çekirdek:** dilin kendi ayrıştırıcısıyla (ör. JavaScript için Acorn — hazır örnek: `javascript/core.js`) protokoldeki işlemleri uygulayan bir dosya yaz. İlk sürümde yalnızca `analyze` ve statik mod yeterlidir; `verify`/`bench` sonradan eklenebilir.
2. **Çalışma ortamı:** `js/engine.js` içindeki `RUNTIMES` nesnesine yeni bir kayıt ekle (`core` dosya yolu, `worker()` kaynağı, `initTimeout`).
3. **Dil kaydı:** `js/languages.js` içindeki `LANGUAGES` nesnesine dili ekle ve `status: 'ready'` yap. İkinci hazır dil eklendiğinde dil seçici arayüzde kendiliğinden görünür.
4. **Açıklamalar:** dile özgü yeni bulgu türleri varsa `js/logic.js` içindeki `META` ve `explain()` fonksiyonuna ekle (ör. JavaScript'te `Array.includes` → `Set.has`).
5. **Testler:** çekirdek için birim testleri ve `tests/fixtures/` altına gerçek hayattan bir örnek ekle.
