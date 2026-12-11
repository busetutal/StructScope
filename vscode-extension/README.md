# StructScope · VS Code eklentisi

Python dosyalarında yavaş veri yapısı ve algoritma kalıplarını editörde sarı dalgalı çizgiyle işaretler.
Kod **çalıştırılmaz ve değiştirilmez**; öneri, uyarının üzerine gelince görünür.

Yakalanan kalıplar: döngüde liste üyeliği (`set`), `pop(0)` (`deque`), tekrarlanan `count`/`index`,
ekle-sırala (`bisect`), `min` + `remove` (`heapq`), döngüde metin birleştirme, sayısal döngüler (`numpy`),
iç içe döngüde çift arama, döngüde sıralama, döngüde tekrar hesaplanan `min`/`max`/`sum`.

## Kullanım

- Python dosyası açılınca ve kaydedilince otomatik taranır.
- Komut paleti: **StructScope: Bu dosyayı tara**, **StructScope: Uyarıları temizle**, **StructScope: Ölçüm sayfasını aç**.
- Hız ve bellek ölçümü, davranış testi ve grafikler için fonksiyonu [StructScope](https://busetutal.github.io/StructScope/) sayfasına yapıştır.

## Ayarlar

| Ayar | Varsayılan | Açıklama |
|---|---|---|
| `structscope.pythonPath` | boş | Python 3 yolu. Boşsa `python3`, `python`, `py` denenir. |
| `structscope.scanOnSave` | `true` | Kaydedince tara. |
| `structscope.scanOnOpen` | `true` | Açınca tara. |
| `structscope.severity` | `warning` | `warning`, `information` veya `hint`. |

## Gereksinim

Bilgisayarda Python 3.9 veya üstü. Ek paket gerekmez.

## Geliştirme

```bash
cd vscode-extension
npm test              # analizciyi kopyalar ve tanılama testlerini çalıştırır
npm run package       # structscope-0.1.0.vsix üretir
code --install-extension structscope-0.1.0.vsix
```
