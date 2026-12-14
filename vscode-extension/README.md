# StructScope · VS Code eklentisi

Python, JavaScript, TypeScript ve Java dosyalarında yavaş veri yapısı ve algoritma kalıplarını editörde sarı dalgalı çizgiyle işaretler.
Kod **çalıştırılmaz ve değiştirilmez**; öneri, uyarının üzerine gelince görünür.

Yakalanan kalıplar: döngüde liste üyeliği (`set`), `pop(0)` (`deque`), tekrarlanan `count`/`index`,
ekle-sırala (`bisect`), `min` + `remove` (`heapq`), döngüde metin birleştirme, sayısal döngüler (`numpy`),
iç içe döngüde çift arama, döngüde sıralama, döngüde tekrar hesaplanan `min`/`max`/`sum`.

JavaScript/TypeScript'te: döngüde `includes`/`indexOf` (`Set`/`Map`), `find`/`filter` ile anahtar arama (`Map`), `filter(...).length` ile sayım,
`shift`/`unshift`, döngüde veya `reduce` içinde spread/`concat` ile kopyalama, iç içe döngüde çift arama, döngüde sıralama, `Math.max(...dizi)`.

Java'da: döngüde `List.contains`/`indexOf` (`HashSet`/`HashMap`), stream veya iç içe döngüyle anahtar arama (`HashMap`), `Collections.frequency` ile sayım,
`ArrayList.remove(0)`/`add(0, x)` (`ArrayDeque`), `LinkedList.get(i)`, döngüde `String +=` (`StringBuilder`), liste argümanlı `removeAll`, ekle-sırala.
Türü kodda bildirilen bulgular kesin, türü dosyadan görülemeyenler "olası" diye işaretlenir. Java için JDK veya Python gerekmez.

## Kullanım

- Python, JavaScript, TypeScript ve Java dosyaları açılınca ve kaydedilince otomatik taranır.
- Komut paleti: **StructScope: Bu dosyayı tara**, **StructScope: Uyarıları temizle**, **StructScope: Ölçüm sayfasını aç**.
- Hız ve bellek ölçümü, davranış testi ve grafikler için fonksiyonu [StructScope](https://busetutal.github.io/StructScope/) sayfasına yapıştır.

## Ayarlar

| Ayar | Varsayılan | Açıklama |
|---|---|---|
| `structscope.pythonPath` | boş | Python 3 yolu. Boşsa `python3`, `python`, `py` denenir. |
| `structscope.scanOnSave` | `true` | Kaydedince tara. |
| `structscope.scanOnOpen` | `true` | Açınca tara. |
| `structscope.javascript` | `true` | JavaScript/TypeScript dosyalarını da tara. |
| `structscope.java` | `true` | Java dosyalarını da tara. |
| `structscope.severity` | `warning` | `warning`, `information` veya `hint`. |

## Gereksinim

Python dosyaları için bilgisayarda Python 3.9 veya üstü. JavaScript/TypeScript taraması eklentinin içinde çalışır, ek kurulum gerekmez.

## Geliştirme

```bash
cd vscode-extension
npm test              # analizciyi kopyalar ve tanılama testlerini çalıştırır
npm run package       # structscope-0.3.0.vsix üretir
code --install-extension structscope-0.3.0.vsix
```
