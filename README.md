# StructScope v2

**Doğru veri yapısı. Ölçülmüş bir karar.**

StructScope, bir Python fonksiyonundaki veri yapısı tercihlerini AST ile inceleyen, daha hızlı bir alternatif öneren ve bu öneriyi **önce davranış testleriyle doğrulayıp sonra gerçekten ölçen** bir tarayıcı uygulamasıdır. Python, Pyodide ile tarayıcının içinde çalışır; sunucu ya da kurulum gerekmez. **JavaScript** fonksiyonları da aynı şekilde tarayıcıda çalıştırılıp ölçülür; TypeScript ve çalıştırılamayan kodlar statik olarak incelenir. **Java** kodu derlenmeden okunur ve koleksiyon seçimleri için kesin/olası öneriler verilir.

> **Canlı demo:** [busetutal.github.io/StructScope](https://busetutal.github.io/StructScope/) · İlk açılışta Python motoru (Pyodide) indirildiği için birkaç saniye sürebilir.

![StructScope demo: örnek seçilir, analiz çalışır, grafik ve satır izi oynatılır](docs/img/demo.gif)

## Ne yapar?

| Kalıp | Öneri | Beklenen kazanç |
|---|---|---|
| `x in liste` (döngü içinde üyelik) | `set` | O(n) → ortalama O(1) / arama |
| `liste.pop(0)` (kuyruk başı) | `collections.deque` | O(n) → O(1) / çıkarma |
| Tekrarlanan `liste.count(x)` | `collections.Counter` | O(n × k) → O(n + k) |
| Döngüde `liste.index(x)` | değer → konum `dict` | O(n) → ortalama O(1) / arama |
| `liste.append(x)` + `liste.sort()` | `bisect.insort` | O(n log n) → O(n) / ekleme |
| `m = min(liste)` + `liste.remove(m)` | `heapq` | O(n) → O(log n) / çıkarma |
| Çok sayıda küçük nesne | `__slots__` | nesne başına daha az bellek |
| Sayısal döngü | `numpy` (yalnızca öneri) | vektörel işlem |
| Döngüde `metin += ...` | `"".join(...)` (statik öneri) | daha az kopyalama |
| Aynı dizide iç içe iki döngüyle çift/tekrar arama | sözlük veya küme ile tek geçiş (algoritma önerisi) | O(n²) → ortalama O(n) |
| Döngünün her turunda `sorted(liste)` / `liste.sort()` | döngüden önce bir kez sırala (algoritma önerisi) | O(k × n log n) → O(n log n) |
| Döngüde değişmeyen dizinin `min`/`max`/`sum`'ı | döngüden önce bir kez hesapla (algoritma önerisi) | O(n²) → O(n) |

**Editörde ve PR'da da çalışır:** aynı analiz [komut satırından](#komut-satırı), bir [GitHub Action](#github-action) olarak her PR'da satır içi uyarı biçiminde ve bir [VS Code eklentisi](#vs-code-eklentisi) olarak kaydetme anında çalışır. Hiçbiri kodu çalıştırmaz veya değiştirmez.

**İki çalışma modu var:**

- **Ölçüm modu:** Tek bir fonksiyon (1–3 parametre) yapıştırıldığında StructScope alternatifi üretir, test eder ve ölçer.
- **Statik mod:** Sınıflar, `input()` kullanan programlar, birden çok fonksiyon veya dosyada doğrudan çalışan komutlar içeren gerçek kodlar çalıştırılmaz. Bunun yerine bütün fonksiyon ve metotlarda yukarıdaki kalıplar aranır ve her biri için satır, gerekçe ve önerilen değişiklik gösterilir.

Söz dizimi hatalarında ham Python hatası yerine satır numaralı Türkçe bir mesaj gösterilir. Kod yarıda kesilmiş görünüyorsa bu da ayrıca belirtilir.

Her öneri için:

1. **Dönüşüm** metin değiştirmeyle değil, Python `ast` düğümleri üzerinden yapılır.
2. **Doğrulama:** dönüş değeri, parametrelerin çağrı sonrası durumu, stdout ve hata davranışı; kullanıcı girdisi, 6 uç durum ve 8 sabit tohumlu örnekte karşılaştırılır. Fark varsa karşı örnek gösterilir ve hız önerisi reddedilir.
3. **Ölçüm:** bir ısınma + beş tekrar, medyan ve min–maks aralığı, beş farklı veri dağılımı, ek bellek (tracemalloc).
4. **Açıklama:** koda özel "Neden?" metni (hangi değişken, hangi satır, neden yavaş), önce/sonra kod farkı (koda uygulanmaz) ve gerçek Python satır izi.
5. **Büyüme tahmini ve ölçek simülasyonu:** farklı boyutlardaki ölçümlerin log–log eğiminden ampirik Big-O tahmini (ör. "orijinal ≈ O(n²), eğim 1.94") ve bu eğrinin 100 bin, 1 milyon veya 10 milyon kayda uzatılması ("1 milyon kayıtta ne olur?"). Simülasyon açıkça "tahmin" olarak işaretlenir.
6. **Satır bazlı ısı haritası:** her satırın süre payı ve kaç kez çalıştığı, orijinal ve alternatif yan yana. Darboğaz satırı tek bakışta görünür.
7. **Kazanan haritası:** ilk parametrenin boyutu (çoğu zaman sorgu sayısı) × veri boyutu ızgarasında, ya da veri dağılımı × boyut ızgarasında, hangi sürümün nerede kazandığı gerçek ölçümlerle gösterilir. Örneğin tek sorguda `set` kurmak orijinalden yavaştır; 10 sorgudan itibaren `set` kazanır.
8. **Sade özet:** sonuçlar ölçümlerden kurallarla, teknik olmayan Türkçe cümlelere çevrilir ("set kullanmak 3.000 elemanlık veride kodu yaklaşık 344 kat hızlandırdı"). İsteyen, hazır metni kopyalayıp istediği yapay zekâ sohbetine yapıştırabilir; StructScope kodu hiçbir yere göndermez.
9. **Paylaşım bağlantısı:** kod, girdi ve sonuçlar sıkıştırılıp bağlantının `#` kısmına yerleştirilir. Bağlantıyı açan kişi aynı raporu (grafikler, ısı haritası, kazanan haritası dahil) kendi tarayıcısında görür; sunucuya hiçbir şey yüklenmez.
10. **Enerji ve bulut maliyeti tahmini:** ölçülen süre, günlük çağrı sayısı, çekirdek gücü, vCPU saat ücreti ve emisyon faktörüyle aylık CPU saati, kWh, dolar ve kg CO₂'ye çevrilir. Varsayımlar sayfada değiştirilebilir.
11. **Dışa aktarma:** JSON, CSV, bağımsız HTML rapor ve kopyalanabilir özet.
12. **Algoritma kalıbı önerileri:** veri yapısının ötesinde, yaklaşımın kendisi yavaşsa (iç içe döngüyle çift arama, döngüde sıralama, döngüde tekrar hesaplanan min/max/sum) gerçek değişken adlarıyla yazılmış tek geçişli bir taslak önerilir. Bunlar davranışı değiştirebileceği için otomatik uygulanmaz ve "algoritma önerisi" olarak işaretlenir.
13. **Geliştirici araçları:** komut satırı tarayıcısı, PR'da satır içi uyarı yazan GitHub Action ve VS Code eklentisi (aşağıda).
14. **Problem seti:** mülakat tarzı 8 problem (tekrar kontrolü, kayıp sayı, kesişim, çoğunluk elemanı, kayan pencere, akan medyan, halat birleştirme, hedef toplamlı çift). Her biri çalışan ama yavaş bir ilk çözümle gelir; StructScope darboğazı bulur, hızlı sürümün aynı sonucu verdiğini test eder ve farkı ölçer (ör. halat probleminde `heapq` ile n = 3.000'de ~80 kat).
15. **Öğrenme modu:** 10 soruluk, her cevaptan sonra nedenini açıklayan test. Yanlış cevaplanan sorular tekrar edilebilir; en iyi skor yalnızca tarayıcıda tutulur.
16. **JavaScript desteği:** dil seçicide JavaScript seçildiğinde kod Acorn ile ayrıştırılır. Tek fonksiyonluk kodda güvenli kalıplar için alternatif sürüm üretilir; ikisi de tarayıcıda çalıştırılır, 13 testte dönüş değeri, girdinin son hâli, hata ve `console` çıktısı karşılaştırılır, sonra JIT ısınmasından sonra süreleri ölçülür (grafik, büyüme tahmini, kazanan haritası, maliyet tahmini Python'daki gibi). Test girdisi boşsa parametrelerin nasıl kullanıldığına bakılarak örnek girdi (nesne dizisi, sözlük, sayı listesi) tahmin edilir. TypeScript ve DOM/fetch/import kullanan kod statik incelenir. `find`/`filter` ile döngüde anahtar arama (→ `Map`), `includes`/`indexOf` (→ `Set`), `filter(...).length` ile sayım, `shift`/`unshift`, döngüde ve `reduce` içinde spread/concat ile kopyalama, iç içe döngüde çift arama, döngüde sıralama ve `Math.max(...dizi)` yakalanır. Paylaşım bağlantısı dili de taşır.
18. **Java desteği (statik):** dil seçicide Java seçildiğinde kod derlenmeden, StructScope'un kendi Java okuyucusuyla (bağımlılıksız; sınıf, metot, döngü, lambda ve tür bildirimlerini tanır) incelenir. Yakalanan kalıplar: döngüde `List.contains`/`indexOf` (→ `HashSet`/`HashMap`), `stream().filter(...).findFirst()`, `anyMatch` veya iç içe döngüyle anahtar arama (→ `HashMap`), `Collections.frequency` ve `filter(...).count()` ile sayım (→ `HashMap.merge`), `ArrayList.remove(0)`/`add(0, x)` (→ `ArrayDeque`), `LinkedList.get(i)` (→ iterator/`ArrayList`), döngüde `String +=` (→ `StringBuilder`), liste argümanlı `removeAll`/`retainAll` (→ `HashSet`), ekle-sırala (→ `binarySearch`/`PriorityQueue`), döngüde sıralama ve `Collections.max/min`, iç içe döngüde çift arama. Java türleri bildirdiği için alıcının türü kodda görünen bulgular **kesin**, türü dosyadan görülemeyenler (ör. `Collection<T>` parametresi) **olası** diye işaretlenir. Java tarayıcıda derlenip çalıştırılamadığı için hız, bellek ve davranış ölçülmez; arayüz bunu açıkça yazar. Okuyucu 5 açık kaynak projenin (TheAlgorithms/Java, Apache Commons Lang, Gson, jsoup, Spring PetClinic) 2.867 Java dosyasında hatasız çalıştı (toplam ~3 sn).
17. **Topluluk donanım karşılaştırması:** herkesin tarayıcısında aynı altı sabit Python testi çalışır ve referans makineye göre bir puan hesaplanır. Sonuç, kişi isterse önceden doldurulmuş bir GitHub kaydıyla (issue) paylaşılır; sayfa bu herkese açık kayıtları GitHub API'den okuyup sıralama gösterir. Sunucu yoktur, puan sayfada süreleri kullanarak yeniden hesaplanır ve geçersiz kayıtlar elenir.

## Ekran görüntüleri

**Problem seti.** Mülakat tarzı problemler; her biri yavaş bir ilk çözümle gelir, StructScope hızlısını bulup doğrular.

![Problem seti: zorluk etiketli 8 problem kartı ve seçili problemin açıklaması](docs/img/problem-seti.png)

**Öğrenme modu.** Her cevaptan sonra doğru seçeneğin nedeni açıklanır.

![Öğrenme modu: darboğaz satırını soran soru, işaretlenmiş cevap ve açıklama](docs/img/ogrenme-modu.png)

**JavaScript.** API cevaplarını birleştirirken döngüde `find` kullanmak, gerçek projelerdeki en yaygın yavaşlıklardan biridir.

![JavaScript statik analizi: find ile döngüde arama ve Map ile tek geçişli öneri](docs/img/javascript.png)

**Java.** Servis katmanında her sipariş için kullanıcı listesini `stream().filter(...).findFirst()` ile aramak; tür bildirimi okunduğu için bulgu kesin.

![Java statik analizi: stream filter ile döngüde anahtar arama, kesin rozeti ve HashMap ile tek geçişli öneri](docs/img/java.png)

**Örnek galerisi.** Her kalıp için açıklamalı, tek tıkla yüklenen örnekler.

![Örnek galerisi: kategori, kalıp etiketi ve kısa açıklamalı kartlar](docs/img/galeri.png)

**Satır ısı haritası.** Orijinalde sürenin %87'si `if x in b:` satırında; alternatifte yük satırlara dağılıyor.

![Satır bazlı darboğaz ısı haritası: orijinal ve alternatif kod, her satırda süre payı ve çalışma sayısı](docs/img/isi-haritasi.png)

**Kazanan haritası.** Tek sorguda orijinal daha hızlı, 10 sorgudan itibaren `set` kazanıyor ve fark büyüdükçe büyüyor.

![Kazanan haritası: sorgu sayısı × veri boyutu ızgarası, hücrelerde süre oranı ve kazanan](docs/img/kazanan-haritasi.png)

**Sade özet.** Teknik olmayan biri için tek paragraflık açıklama ve paylaşım bağlantısı.

![Sade özet: üyelik aramasında set kullanmanın etkisini anlatan paragraf ve paylaşım düğmeleri](docs/img/sade-ozet.png)

**Enerji ve bulut maliyeti.** Varsayımlar düzenlenebilir; sonuç büyüklük sırası tahminidir.

![Enerji ve bulut maliyeti tahmini: günlük çağrı, çekirdek gücü, ücret ve emisyon girdileri ile aylık karşılaştırma tablosu](docs/img/maliyet.png)

**Ölçek simülasyonu.** Ölçülen eğri 1 milyon kayda uzatılır; sonuç ölçüm değil tahmindir.

![Ölçek simülasyonu: 1 milyon kayıt için orijinal ve alternatif tahmini süreler](docs/img/olcek-simulasyonu.png)

**Ölçüm sonucu.** Döngü içindeki liste üyeliği `set` ile değiştirildiğinde, 15 testte davranış eşleşti ve n = 3.000'de medyan süre yaklaşık 300 kat düştü (Pyodide, tek bir ölçüm; sonuç cihaza göre değişir).

![Üyelik arama sonucu: orijinal ve alternatif kod, doğrulama rozeti, süre grafiği ve ölçüm tablosu](docs/img/sonuc.png)

**Statik mod.** `input()` kullanan, sınıflardan oluşan bir program çalıştırılmadan incelenir.

![Statik analiz modu: neden çalıştırılmadığı, bulunan pop(0) kalıbı ve önerilen deque değişikliği](docs/img/statik-mod.png)

**Anlaşılır hata mesajı.**

![Satır 3: Metin kapatılmamış; kod yarıda kesilmiş olabilir uyarısı](docs/img/hata-mesaji.png)

**Davranış farkını yakalama.** `data.pop(0)` çağıranın listesini boşaltırken `deque(data)` bir kopya üzerinde çalışır. StructScope bu farkı karşı örnekle gösterir ve hız önerisi vermez.

![Davranış farkı bulundu: girdinin işlem sonrası durumu orijinalde boş, alternatifte değişmemiş](docs/img/davranis-farki.png)

**Gerçek satır izi.** Kullanıcının kendi girdisiyle iki fonksiyonun satırları ve değişkenleri yan yana oynatılır.

![Satır izi oynatıcısı: orijinal ve alternatif kod, vurgulanan satır ve değişken panelleri](docs/img/satir-izi.png)

<details><summary>Giriş ekranı</summary>

![Giriş ekranı: hazır örnekler, Python fonksiyonu, JSON test girdisi ve ölçüm ayarları](docs/img/giris.png)

</details>

## Geliştirici araçları

Tarayıcıdaki statik analiz üç yerde daha kullanılabilir: Python dosyaları için yalnızca Python 3.9+, JavaScript/TypeScript ve Java dosyaları için Node.js gerekir (JDK gerekmez). Üçü de yalnızca uyarır; kodu çalıştırmaz ve değiştirmez.

### Komut satırı

```bash
python python/structscope_cli.py src/ app.py                  # okunabilir çıktı
python python/structscope_cli.py --format json src/           # JSON
python python/structscope_cli.py --format github src/         # GitHub Actions uyarıları
python python/structscope_cli.py --fail-on-findings --exclude "tests/*" .
python python/structscope_cli.py --lang javascript web/        # yalnızca .js/.ts dosyaları
python python/structscope_cli.py --lang java src/main/java/    # yalnızca .java dosyaları
python python/structscope_cli.py --only-certain src/          # yalnızca türü kesin liste olan aramalar
```

`.js`, `.mjs`, `.cjs`, `.jsx`, `.ts`, `.tsx` ve `.java` dosyaları da taranır (`.min.js` ve `.d.ts` atlanır). Python dışındaki bütün diller tek bir Node.js sürecinde [`scanners/index.js`](scanners/index.js) ile taranır; `node` PATH'te değilse `--node` ile yolu verilir. Node bulunamazsa Python dosyaları yine taranır, diğerleri "taranamadı" notuyla raporlanır.

Her bulgunun `certain` alanı vardır. Bir değişkenin liste olduğu koddan kanıtlanabiliyorsa (`x = []`, `list(...)`, `sorted(...)`, `list[int]` annotasyonu, `self.x = []`) bulgu **kesin** sayılır. Türü çıkarılamayan parametrelerde bulgu **olası** olarak işaretlenir ve metin çıktısında bu belirtilir. Java'da tür bildirimi okunur: `List<T>`, `ArrayList<T>`, `ArrayDeque<T>` gibi alıcılar kesin; `Collection<T>` veya bildirimi dosyada olmayan alanlar olasıdır ve `note` alanı nedenini yazar.

Örnek çıktı ([examples/yavas_kod.py](examples/yavas_kod.py)):

```text
examples/yavas_kod.py:10: Döngüde liste üyeliği → set (O(n) → ortalama O(1) / arama). `premium` · ortak_kullanicilar · olası: türü koddan çıkarılamadı, liste ise geçerli
examples/yavas_kod.py:23: İç içe döngüde çift arama → sözlük / küme ile tek geçiş (O(n²) → ortalama O(n)). `fiyatlar` · iki_toplam · algoritma önerisi, otomatik uygulanmaz
    öneri: gorulen = {}
           for i, eleman in enumerate(fiyatlar):
               if butce - eleman in gorulen:
                   ...  # çift bulundu: gorulen[butce - eleman], i
               gorulen.setdefault(eleman, i)
```

### Vaka çalışması: 49 popüler Python projesi

Tarayıcı, gerçek dünyadaki isabetini görmek için 49 popüler açık kaynak Python projesinde çalıştırıldı (8.401 dosya; testler ve belgeler hariç). Projeler arasında black, mypy, sphinx, pytest, networkx, sympy, pandas, scikit-learn, transformers, pygments, jinja, isort, pypdf, pdfminer.six ve WeasyPrint var.

| | Önce | Sonra |
|---|---:|---:|
| Toplam bulgu | 4.739 | 3.715 |
| Döngüde üyelik | 3.796 | 2.826 |
| `count()` / `index()` | 297 | 243 |
| Kesin bulgu (tür koddan kanıtlı) | ayrım yoktu | 1.282 |

Elle incelemede eski bulguların büyük kısmı liste araması değildi:

- **Metin içinde arama.** `"\n" in line`, `":" in name`, `text.count("{")`. Bunlar alt dize aramasıdır, `set` bir şey kazandırmaz.
- **Sabit koleksiyonlar.** `OPENING_BRACKETS`, `self.LIST_TYPES` ya da fonksiyon içindeki küçük bir demet. Girdiyle büyümezler.
- **Annotasyonla küme ya da sözlük olduğu belli değişkenler.** `seen: set[str]`, `table: dict[str, int]`.

Bu üç durum artık raporlanmıyor. Elenen bulgulardan rastgele örnekler elle kontrol edildi ve gerçek liste aramalarının elenmediği testlerle güvenceye alındı ([tests/test_precision.py](tests/test_precision.py)).

Aynı taramada umut veren bulgular gerçek iş yükleriyle de ölçüldü. Olgun projelerdeki kalıpların çoğu ya seyrek çalışan kodda kaldı ya da toplam sürenin çok küçük bir kısmını oluşturdu. Örneğin networkx'te bir yardımcı fonksiyon 80 kat hızlanıyor ama Christofides algoritmasının toplam süresinin %0,01'inden azını tutuyor. Statik bir bulgu ancak sıcak yolda ve büyüyen bir girdide anlam taşır. StructScope'un tarayıcıdaki ölçüm modu bu yüzden vardır.

### GitHub Action

Bir PR açıldığında yalnızca **değişen** `.py`, `.js` ve `.ts` dosyalarını tarar, bulguları PR'ın "Files changed" sekmesinde ilgili satıra uyarı olarak yazar ve iş özetine bir tablo ekler.

```yaml
# .github/workflows/structscope.yml
on: pull_request
permissions:
  contents: read
  pull-requests: read
jobs:
  structscope:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: busetutal/StructScope@main
        with:
          exclude: |
            tests/*
          fail-on-findings: 'false'   # 'true' yapılırsa öneri bulununca PR kontrolü kırmızı olur
```

| Girdi | Varsayılan | Açıklama |
|---|---|---|
| `paths` | boş | Taranacak dosya/klasörler. Boşsa PR'da değişen dosyalar, diğer olaylarda bütün depo. |
| `exclude` | boş | Atlanacak kalıplar, satır başına bir tane. |
| `fail-on-findings` | `false` | Öneri bulunursa adımı başarısız yap. |
| `languages` | `all` | `all`, `python`, `javascript` (TypeScript dahil) veya `java`. |

Çıktı: `findings` (öneri sayısı). Bu depo, Action'ı her PR'da kendi örnek dosyası üzerinde dener (`.github/workflows/structscope.yml`).

### VS Code eklentisi

[`vscode-extension/`](vscode-extension/) klasöründe. Python, JavaScript, TypeScript ve Java dosyalarını açılınca ve kaydedilince tarar (JavaScript/TypeScript ve Java için Python gerekmez); bulgular editörde dalgalı çizgi, "Problems" panelinde uyarı olarak görünür ve üzerine gelince önerilen taslak gösterilir.

```bash
cd vscode-extension
npm run package                                  # structscope-0.3.0.vsix
code --install-extension structscope-0.3.0.vsix
```

Paketlenmiş `.vsix`, her PR'da GitHub Actions çıktısı (artifact) olarak da üretilir.

## Mimari

```mermaid
flowchart LR
    subgraph Tarayici["Tarayıcı · ana iş parçacığı"]
        UI["index.html + css/"]
        APP["js/app.js<br/>başlatma, dil seçimi"]
        LANG["js/languages.js<br/>dil kaydı"]
        UIJS["js/ui.js<br/>deney akışı, sonuçlar, dışa aktarma"]
        LOGIC["js/logic.js<br/>açıklamalar, özet, girdi doğrulama"]
        CHART["js/chart.js<br/>SVG grafik"]
        ANIM["js/anim.js<br/>satır izi oynatıcı"]
        ENG["js/engine.js<br/>Worker yaşam döngüsü,<br/>iptal, zaman aşımı"]
    end
    subgraph Worker["Web Worker"]
        PYO["Pyodide 0.26.4<br/>(CDN)"]
        CORE["python/core.py<br/>analyze · verify · bench<br/>memory · trace"]
    end
    UI --> APP --> UIJS
    APP --> LANG
    UIJS --> LOGIC
    UIJS --> CHART
    UIJS --> ANIM
    UIJS -- "Engine.call({op, ...})" --> ENG
    ENG -- "postMessage(JSON)" --> PYO
    PYO --> CORE
    CORE -- "dispatch() → JSON" --> ENG
```

Bir deneyin akışı:

```mermaid
sequenceDiagram
    participant K as Kullanıcı
    participant UI as ui.js
    participant E as engine.js
    participant P as core.py (Worker)
    K->>UI: Analiz et ve ölç
    UI->>E: ensure() — Pyodide + core.py yüklenir
    UI->>P: analyze(src)
    P-->>UI: bulgular + AST ile üretilmiş alternatif kod
    loop her bulgu ve senaryo
        UI->>P: verify(orijinal, alternatif, testler)
        P-->>UI: eşleşti / karşı örnek
        UI->>P: bench(n) — boyut başına, sıra dönüşümlü
        P-->>UI: medyan, min–maks, hazırlık/gövde
        UI->>P: memory(n)
    end
    UI->>P: trace(özel girdi)
    P-->>UI: satır olayları (en fazla 160)
    UI-->>K: grafik, tablo, satır izi, dışa aktarma
```

Kullanıcı kodu ana iş parçacığında hiç çalışmaz. Her Worker isteği 25 saniyede, motor yüklemesi 90 saniyede kesilir; böylece sonsuz döngü sayfayı kilitlemez.

## Laboratuvar: makalelerden uyarlanan deneyler (v2.7)

Analizden sonra açılan **Laboratuvar** kartı ve her öneri kartının altındaki iki deney, yazılım mühendisliği ve sistem araştırmalarındaki fikirleri tarayıcıya taşır. Hepsi isteğe bağlıdır, kodu değiştirmez ve yalnızca ölçüp önerir.

| Deney | Kullanıcının gördüğü | Dayandığı çalışma |
|---|---|---|
| **Kırılma noktası** | Boyut ikiye katlanarak ölçülür, yedi karmaşıklık modeli uydurulur: "Ölçülen O(n²) · ≈ 9.300 kayıtta 1 saniyeyi aşar · set ile bu sınır ≈ 4,8 milyona çıkıyor" | trend-prof ([FSE'07](https://doi.org/10.1145/1287624.1287681)), Algorithmic Profiling ([PLDI'12](https://sape.inf.usi.ch/publications/pldi12)) |
| **Kesişim noktası** | Alternatifin tam olarak hangi boyuttan itibaren öne geçtiği (ör. "n ≈ 6'dan itibaren set daha hızlı"), ikiye katlama + ikili arama ile | CollectionSwitch ([CGO'18](https://doi.org/10.1145/3168825)) |
| **Kötü girdi avcısı** | Fonksiyonu en çok yavaşlatan girdi kalıbını arar ve tarif eder ("artan sıralı, tekrar yok, ikinci listeyle hiç ortak eleman yok"); kalıp büyütülüp büyümesi rastgele girdiyle karşılaştırılır | PerfFuzz ([ISSTA'18](https://doi.org/10.1145/3213846.3213874)), Singularity ([FSE'18](https://doi.org/10.1145/3236024.3236039)) |
| **Bu ölçüm güvenilir mi?** | Sıra, girdi ve bellek yerleşimi rastgeleleştirilerek 12 tur; bootstrap güven aralığı, Mann–Whitney p değeri ve kodun kendisiyle A/A testi: "✓ Gerçek: set 130× hızlı (%95 GA 129×–137×)" veya "✗ Gürültü" | Stabilizer ([ASPLOS'13](https://doi.org/10.1145/2451116.2451141)) |
| **Tekrarlanan iş** | Kod izleyen koleksiyonlarla çalıştırılır; değişmeyen bir yapının aynı satırdan tekrar tekrar tarandığı yerler ve aynı argümanla tekrar çağrılan fonksiyonlar (→ `lru_cache`) | Toddler ([ICSE'13](https://doi.org/10.1109/ICSE.2013.6606602)) |
| **Akıllı seçici** | Kaydedilen işlem profili × bu cihazda ölçülen işlem başına maliyet → list / deque / set / Counter için tahmini süre | Brainy ([PLDI'11](https://doi.org/10.1145/1993498.1993509)), CollectionSwitch |
| **Özel yapı sentezi** | İş yüküne göre bileşenleri birleştiren bir sınıf önerir (ör. deque + Counter, tutulan toplam + heapq); kaydedilen işlem dizisi iki yapıda oynatılıp cevaplar ve süreler karşılaştırılır | Cozy ([PLDI'16](https://doi.org/10.1145/2908080.2908122)), sınırlı sürüm |
| **Yapının içi** | Özel girdiyle kaydedilen işlemler canlı oynatılır: listede taranan/kayan hücreler, set'in hash tablosu ve büyümesi, deque blokları; iş birimi sayaçları yan yana | CPython veri yapılarının sadeleştirilmiş modelleri |
| **Ya bu satır hızlı olsaydı?** | Bir satır seçilip hızlandırma oranı kaydırılınca bütün fonksiyonun hızlanması ve "hangi satıra yatırım yapmalı" tablosu | Coz ([SOSP'15](https://doi.org/10.1145/2815400.2815409)) |
| **Performans zaman makinesi** | Herkese açık bir GitHub reposundaki Python dosyasının commit geçmişini ölçer, yavaşlığın geldiği commit'i istatistiksel testle bulur ve o commit'te eklenen kalıbı gösterir | Stabilizer tarzı iki yönlü ölçüm + StructScope analizi |

Zaman makinesinin varsayılan değerleri bu repodaki [`examples/zaman_makinesi/stok.py`](examples/zaman_makinesi/stok.py) dosyasını ölçer; dosyanın gerçek commit geçmişinde bir commit fark ettirmeden `set` yerine liste araması getirir. İşlem profili, yapının içi ve satır kaydırıcısı şimdilik Python içindir; diğer deneyler JavaScript'te de çalışır.

## Yol haritası

- **Her dilde destek:** Python ve JavaScript (ölçüm + statik), TypeScript ve Java (statik) hazır. Sıradakiler: C, C++, C#, Go; ardından Rust, PHP, Ruby, Kotlin, Swift. Her dil aynı JSON protokolünü konuşan bir çekirdek ekler; statik dillerde bu, tek satırlık bir çalışma ortamı kaydı ve [`scanners/index.js`](scanners/index.js) içinde bir satırdır. Ayrıntılar: [docs/MIMARI.md](docs/MIMARI.md).
- Ayrıntılı teknik adımlar aşağıdaki **Sonraki ürün adımları** bölümünde.

## Teknoloji

- Saf HTML, CSS ve JavaScript; derleme adımı ve bağımlılık yok.
- Pyodide 0.26.4 (WebAssembly üzerinde CPython), jsDelivr CDN'den.
- Python tarafında yalnızca standart kütüphane: `ast`, `tracemalloc`, `sys.settrace`, `collections`.
- Testler: Python `unittest` ve bağımlılıksız Node.js betikleri.

## Başlatma

Windows'ta klasörü açıp **Baslat.cmd** dosyasını çalıştırın. Python 3.9+ gerekir. Açılan terminal açık kaldığı sürece yerel sunucu çalışır; durdurmak için Ctrl+C kullanın. İlk Python/Pyodide yüklemesi için internet gerekir.

Alternatif:

```powershell
python -m http.server 8000 --bind 127.0.0.1
```

Tarayıcıda http://127.0.0.1:8000 adresini açın. `index.html` dosyasına doğrudan çift tıklamayın; Python kaynak dosyası HTTP üzerinden yüklenir. Uygulamayı herhangi bir statik dosya sunucusunda da barındırabilirsiniz.

### GitHub Pages ile yayınlama

Depo GitHub'a yüklendikten sonra **Settings → Pages → Build and deployment → Source** alanında **GitHub Actions** seçin. `main` dalına her gönderimde `.github/workflows/pages.yml` uygulamayı yayınlar. Derleme adımı yoktur; dosyalar olduğu gibi sunulur.

## Özellik ayrıntıları

1. **Özel JSON test girdisi:** dış listedeki her değer bir fonksiyon parametresidir. Liste, sayı, metin, sözlük gibi JSON değerleri kullanılabilir. Özel girdi doğrulamada, animasyonda ve seçilirse ölçümde kullanılır.
2. **İş yükleri:** rastgele, çok tekrar eden, benzersiz, sıralı ve listelerin birbirinden ayrık olduğu senaryolar. Bütün senaryolar tek deneyde çalıştırılabilir. En az iki parametreli fonksiyonlarda ilk listeyi tek elemana düşürerek az sorgulu iş yükü oluşturulabilir. Otomatik senaryolarda parametreler tamsayı listesidir; diğer parametre türleri için yalnızca özel girdi modunu seçin.
3. **Ayrıntılı ölçüm:** bir ısınma, beş tekrar, medyan (2 ms'den kısa çağrılar tek ölçüm içinde birden çok kez, her biri taze girdi kopyasıyla çalıştırılıp ortalanır; böylece tarayıcı zamanlayıcısının ~0,1 ms adımı sonucu bozmaz), min–maks aralıkları, ham süreler, mevcut ortamda desteklenirse tracemalloc ek bellek ölçümü. Alternatifin hazırlığı ve gövdesi ayrıca ölçülür. Yerel büyüyen set için bu ayrıştırma uygulanmaz.
4. **Gerçek satır izleri:** kullanıcının özel girdisiyle orijinal ve alternatif fonksiyonların satır numaraları ve değişken durumları. Duraklatma, önceki/sonraki adım, hız ayarı ve zaman sürgüsü. En fazla 160 olay.
5. **Dışa aktarma:** JSON (kod, girdiler, ortam, ham süreler ve test sonuçları), CSV (ölçümler), bağımsız HTML (grafikler ve ayrıntılar) ve kopyalanabilir özet.

## Doğrulama düzeltmeleri

- Metin değiştirme yerine Python `ast` düğümleri dönüştürülür. Yorumlar ve metin sabitleri kod olarak değerlendirilmez.
- Dönüş değeri, iç içe veri türleri, parametrelerin çağrıdan sonraki durumu, stdout ve hata davranışı kontrol edilir.
- Sözlük değerleri de karşılaştırılır; sıralanmış anahtarlar üzerinden benzerlik kararı verilmez.
- Tür/sıra değişimi eşdeğer kabul edilmez. Fark bulunduğunda karşı örnek gösterilir ve hız önerisi verilmez.
- Bilinmeyen çağrılar, takma adlar ve değişiklikler için otomatik dönüşüm muhafazakârdır. Bir aday oluşturulması doğruluk garantisi değildir.
- Ana iş parçacığında Python çalıştırma yedeği kaldırıldı. Worker başlatılamazsa hata gösterilir; sonsuz döngü sayfayı kilitlemesin diye ana iş parçacığına düşülmez.

## Kuyruk örnekleri

`a.pop(0)` çağıranın listesini değiştirirken `a = deque(a)` bir kopya oluşturur. Dolayısıyla parametreyi yerinde tüketen bir fonksiyonun dönüşümü reddedilir. Hazır "Kuyruk · yerel kopya" örneği önce `a = list(a)` yapar; bunu `deque(a)` yapmak çağıranın girdisini korur. "Davranış farkını yakala" örneği karşılaştırmanın reddedilmesini göstermek içindir.

## Yöntem ve sınırlar

- Paylaşım bağlantısı kodu ve girdiyi içerir; bağlantıyı alan herkes görebilir. Satır izleri bağlantıya eklenmez. 8.000 karakteri aşan bağlantılar bazı uygulamalarda kesilebilir; o durumda HTML raporu paylaşılmalıdır. Bağlantıdaki sonuçlar ölçümün yapıldığı cihaza aittir.
- Maliyet tahmini yalnızca CPU süresini sayar ve Pyodide süresini kullanır; bellek, ağ, boşta bekleme ve sunucu kapasitesi hesaba katılmaz. Varsayılan değerler (10 W/çekirdek, 0,04 $/vCPU saati, 0,44 kg CO₂/kWh) kaba yaklaşımlardır ve sayfada değiştirilebilir.
- Sade özet bir dil modeli kullanmaz; yalnızca ölçülen sayılardan sabit kurallarla üretilir.
- Isı haritası `sys.settrace` ile tek bir izlenen çalıştırmadan (n ≤ 1.000) hesaplanır. İzleyici kodu yavaşlattığı için yalnızca satırların göreli payı anlamlıdır. Bir satırdaki çağrıların maliyeti o satıra yazılır. İzleme 3 saniye veya 400.000 olayda kesilir ve bu durum belirtilir.
- Kazanan haritasında hücre başına 1 ısınma + 3 ölçüm yapılır ve hücre başına süre sınırı 0,25 saniyedir. Aralıklar örtüşüyorsa veya oran 1,15'in altındaysa "fark yok" yazılır.
- Ölçek simülasyonu yalnızca güvenilir uyumlu (R² ≥ 0,9) eğrilerden yapılır ve ölçülen aralığın dışına çıkan bir tahmindir. Önbellek, bellek yetmezliği ve çöp toplayıcı etkileri modellenmez.
- Doğrulama: kullanıcı girdisi + 6 uç durum + 8 sabit tohumlu örnek. Testleri geçmek tüm girdiler için eşdeğerlik ispatı değildir. Yalnızca test edilmiş davranış hakkında kanıt sunar.
- Her zaman ölçümü yeni girdi kopyası kullanır; kopyalama, girdi üretimi ve kod yükleme zamanlamanın dışındadır. Veri yapısı kurma maliyeti toplam süreye dahildir. GC ölçümden önce çalıştırılır, ölçüm esnasında açık kalır.
- Orijinal ve alternatifler boyut bazında iç içe ölçülür, sıra dönüşümlü değiştirilir. Min–maks aralığı istatistiksel güven aralığı değildir; değişken/örtüşen ölçümler uyarıyla sunulur.
- Hazırlık/gövde bağımsız tanı ölçümleridir, toplam süreyi birebir açıklayan parçalar olarak yorumlanmamalıdır. Çok kısa işler saat çözünürlüğünden ve ortam gürültüsünden etkilenir.
- 0,5 saniyeyi aşan ısınmada o nokta tek örnekle gösterilir, varyantın daha büyük boyutları atlanır. Her Worker isteği 25 saniyede durdurulur. Motor yüklemesi için 90 saniye tanınır.
- Bellek yalnızca Python'un izleyebildiği ek tahsislerdir; WebAssembly heap veya tarayıcının toplam belleği değildir. Desteklenmiyorsa açıkça "ölçülemedi" yazılır.
- Animasyon gerçek satır izidir; paneller olay sırasına göre ilerler, anlamsal adımlar eşleştirilmez. Satır/olay sayısı işlem sayısı veya CPU maliyeti değildir.
- Ölçüm modunda ilk üst seviye fonksiyon çalıştırılır. Üst seviyede import, sınıf ve fonksiyon tanımları kullanılabilir. Asenkron fonksiyon, generator ve karmaşık dinamik davranışlar kapsam dışıdır.
- Statik mod kodu çalıştırmaz; öneriler kalıp eşleştirmeye dayanır ve test edilmemiştir. Bir değişkenin liste mi küme mi olduğu her zaman bilinemez; `set()`/`dict()` ile tanımlanan hedefler atlanır.
- numpy önerileri otomatik uygulanmaz ve ölçülmez: numpy türleri, taşma ve kayan nokta toplama sırası sonucu değiştirebilir.
- Büyüme tahmini yalnızca saat çözünürlüğünün belirgin üstündeki (≥ 0,5 ms) en az üç ölçüm noktasından ve en az 4 katlık n aralığından hesaplanır; aksi hâlde "belirlenemedi" yazılır.
- Worker iptal edilebilir bir çalıştırma ortamıdır, güvenlik sandbox'ı değildir. Uygulamanın kod analizi için backend'i yoktur; Pyodide CDN'den gelir, JavaScript ayrıştırıcısı depodan yüklenir. Kullanıcı kodu kendi başına ağ veya tarayıcı yetenekleri kullanabilir; güvenilmeyen kod çalıştırmayın.
- Raporlar kodu ve test girdilerini içerir. Kod otomatik olarak kaydedilmez veya paylaşılmaz.

## Kontroller

```powershell
python -m unittest discover -s tests -v
node tests/test_logic.js
node tests/test_engine.js
node tests/test_js_core.js
node tests/test_js_run.js
node tests/test_java_core.js
node tests/test_lab.js
cd vscode-extension && npm test
```

Python testleri analiz/doğrulama/ölçüm motorunu yerel CPython'da kontrol eder; Pyodide ortamındaki süreleri temsil etmez. JavaScript testleri girdi doğrulama, özetleme, Worker yaşam döngüsü ile JavaScript kalıp bulma, alternatif üretme, davranış karşılaştırma ve ölçümü kontrol eder.

## Dosyalar

- `python/core.py`: AST analizi, dönüşüm, doğrulama, senaryolar, ölçüm, satır izi.
- `js/engine.js`: Worker, Pyodide, iptal ve zaman aşımı.
- `js/ui.js`: deney akışı, sonuçlar ve dışa aktarma.
- `js/anim.js`: gerçek satır izinin etkileşimli oynatıcısı.
- `js/chart.js`: SVG grafikleri ve min–maks aralıkları.
- `js/logic.js`: açıklamalar, "Neden?" metinleri, büyüme tahmini, satır farkı ve saf yardımcılar.
- `js/languages.js`: dil kaydı; yeni bir dil buraya eklenir.
- `js/lab.js`, `js/lab_logic.js`: laboratuvar deneylerinin arayüzü ve saf hesapları (model uydurma, istatistik testleri, kötü girdi tarifleri, set/deque modelleri).
- `examples/zaman_makinesi/stok.py`: performans zaman makinesinin demo dosyası (commit geçmişiyle birlikte).
- `javascript/core.js`: JavaScript çekirdeği (Acorn ile analiz, alternatif üretme, davranış testi ve ölçüm; Python çekirdeğiyle aynı JSON protokolü).
- `javascript/scan.js`: komut satırı ve VS Code eklentisi için JavaScript/TypeScript tarayıcısı.
- `java/core.js`: Java çekirdeği (bağımlılıksız Java okuyucusu: belirteçler, sınıf/metot/döngü/lambda yapısı, tür bildirimleri; yalnızca statik analiz).
- `java/scan.js`: komut satırı ve VS Code eklentisi için Java tarayıcısı.
- `scanners/index.js`: Python dışındaki bütün diller için tek tarayıcı girişi (CLI, Action ve VS Code eklentisi bunu kullanır).
- `js/examples_java.js`: Java örnekleri.
- `javascript/vendor/parsers.js`: Acorn ve TypeScript eklentisinin tek dosyalık paketi (MIT, lisanslar `LICENSES.md`).
- `js/examples_js.js`, `js/problems.js`: JavaScript örnekleri ve problem seti.
- `js/quiz.js`: öğrenme modu soruları ve puanlama.
- `js/hardware.js`, `.github/ISSUE_TEMPLATE/donanim.yml`: topluluk donanım karşılaştırması.
- `docs/MIMARI.md`: dil bağımsız protokol ve yeni dil ekleme adımları.
- `python/structscope_cli.py`: komut satırı tarayıcısı (metin, JSON, GitHub uyarıları, Markdown özet).
- `action.yml`: GitHub Action tanımı.
- `vscode-extension/`: VS Code eklentisi (analizcileri paketlerken `python/`, `javascript/`, `java/` ve `scanners/` klasörlerinden kopyalar).
- `examples/yavas_kod.py`: araçların yakaladığı kalıpları gösteren örnek dosya.
- `tests/fixtures/`: gerçek hayattan etkileşimli program örneği (statik mod testi).
- `serve.py`, `Baslat.cmd`: yerel başlatma.
- `docs/img/`: README ekran görüntüleri ve demo GIF'i.
- `.github/workflows/pages.yml`: GitHub Pages yayını.
- `.github/workflows/structscope.yml`: Action'ın kendi kendine denenmesi ve VS Code eklentisinin test edilip paketlenmesi.

## Sonraki ürün adımları

1. **Karşı örneği küçültme:** davranış farkını oluşturan girdiyi mümkün olan daha küçük örneğe indir; kullanıcı hatayı birkaç elemanla anlayabilsin. Küçültme sonucu her adımda yeniden doğrulanmalı ve zaman bütçesiyle sınırlandırılmalı.
2. **İş yükü haritası:** ~~veri boyutu × sorgu sayısı ızgarası~~ v2.2'de "Kazanan haritası" olarak eklendi. Bellek bütçesi ve tekrar oranı ek boyutlar olabilir.
3. **Performans regresyon kapısı:** ~~PR'da statik uyarı~~ v2.4'te GitHub Action olarak eklendi. Sonraki adım: GitHub PR'larında aynı test sözleşmesiyle davranışı kontrol edip hız/bellek değişimini raporla. Gürültü için tekrar, ortam sabitleme ve karar eşikleri gerekir.
4. **Maliyet modeli ve karar gerekçesi:** ölçümden türetilen kurulum + sorgu maliyetlerini kullanarak geçiş bölgesini tahmin et; modeli yeni ölçüm noktalarında doğrula. Tahminler ölçümlerden ayrı gösterilmeli.
5. **Tekrarlanabilir deney dosyası:** JSON raporunu içeri alıp aynı kod, tohum, girdi ve ayarlarla yeniden çalıştır; ortam farklıysa bunu belirt. Dosyadan kod çalıştırma açık bir kullanıcı eylemi olmalı.

Bu adımlar v2'de uygulanmış özellikler değil, sonraki geliştirme önerileridir.
