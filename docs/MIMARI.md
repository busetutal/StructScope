# StructScope mimarisi ve yeni dil ekleme

StructScope'un arayüzü dilden bağımsızdır. Her dil iki parça getirir: tarayıcıda çalışan bir **çalışma ortamı** (runtime) ve aynı JSON protokolünü uygulayan bir **çekirdek**. Python için bunlar Pyodide ve `python/core.py` dosyasıdır.

## Katmanlar

| Katman | Dosya | Görev |
|---|---|---|
| Dil kaydı | `js/languages.js` | Dilin adı, çalışma ortamı, örnekleri ve arayüz metinleri |
| Çalışma ortamı | `js/engine.js` → `RUNTIMES` | Web Worker içinde yorumlayıcıyı başlatır, çekirdeği yükler, iptal ve zaman aşımı |
| Çekirdek | ör. `python/core.py` | `dispatch(json) → json`: analiz, doğrulama, ölçüm, bellek, satır izi |
| Arayüz | `js/ui.js`, `js/chart.js`, `js/anim.js` | Dilden bağımsız; yalnızca protokol verisini gösterir |
| Açıklamalar | `js/logic.js` → `META`, `explain()` | Bulgu türü başına başlık, karmaşıklık ve "Neden?" metni |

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

Bir bulgu (`finding`) en az şu alanları taşır: `id`, `kind`, `name`, `lineNos`, `safe`, `inLoop`. Güvenli dönüşümlerde `altSrc`, öneri olanlarda `reason` ve isteğe bağlı `hint`, statik modda `static: true`, `where` ve `examples[]` bulunur.

## Yeni dil ekleme adımları

1. **Çekirdek:** dilin kendi ayrıştırıcısıyla (ör. JavaScript için Acorn — hazır örnek: `javascript/core.js`; Java için Tree-sitter) protokoldeki işlemleri uygulayan bir dosya yaz. İlk sürümde yalnızca `analyze` ve statik mod yeterlidir; `verify`/`bench` sonradan eklenebilir.
2. **Çalışma ortamı:** `js/engine.js` içindeki `RUNTIMES` nesnesine yeni bir kayıt ekle (`core` dosya yolu, `worker()` kaynağı, `initTimeout`).
3. **Dil kaydı:** `js/languages.js` içindeki `LANGUAGES` nesnesine dili ekle ve `status: 'ready'` yap. İkinci hazır dil eklendiğinde dil seçici arayüzde kendiliğinden görünür.
4. **Açıklamalar:** dile özgü yeni bulgu türleri varsa `js/logic.js` içindeki `META` ve `explain()` fonksiyonuna ekle (ör. JavaScript'te `Array.includes` → `Set.has`).
5. **Testler:** çekirdek için birim testleri ve `tests/fixtures/` altına gerçek hayattan bir örnek ekle.
