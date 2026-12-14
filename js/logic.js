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
    caveats:['CPython bazı durumlarda += işlemini yerinde hızlandırır; fark küçük metinlerde görünmeyebilir.']},
  nestedpair: {title:'İç içe döngüde çift arama',altName:'sözlük / küme ile tek geçiş',cx:['O(n²)','O(n) ortalama'],algo:true,
    why:'Aynı dizi üzerinde iç içe iki döngü, her elemanı diğer bütün elemanlarla karşılaştırır: n eleman için yaklaşık n²/2 deneme. Aranan şey eşitlik veya hedef toplam ise, görülen değerleri bir sözlükte/kümede tutup diziyi tek kez gezmek yeterlidir.',
    caveats:['Bu bir algoritma önerisidir; kod otomatik değiştirilmez ve davranış testi yapılmaz.','Elemanlar hashlenebilir olmalı.','Bulunan çiftlerin sırası veya hangi çiftin önce bulunduğu değişebilir; sonucu kendin karşılaştır.']},
  sortinloop: {title:'Döngü içinde sıralama',altName:'döngü dışında bir kez sırala',cx:['O(k × n log n)','O(n log n) + O(k)'],algo:true,
    why:'Sıralama O(n log n) maliyetlidir. Döngünün her turunda aynı veri yeniden sıralanıyorsa, sıralamayı döngüden önce bir kez yapmak k turdaki tekrarı ortadan kaldırır. Veri döngüde değişiyorsa heapq veya bisect daha uygun olabilir.',
    caveats:['Bu bir algoritma önerisidir; kod otomatik değiştirilmez.','Veri döngü içinde değişiyorsa önceden sıralanmış kopya eskir.']},
  aggloop: {title:'Döngüde tekrar hesaplanan min/max/sum',altName:'döngüden önce bir kez hesapla',cx:['O(n) / tur → O(n²)','O(n) bir kez'],algo:true,
    why:'min, max ve sum bütün diziyi tarar. Dizi döngü içinde değişmiyorsa sonuç her turda aynıdır; değeri döngüden önce bir kez hesaplayıp değişkende tutmak gereksiz taramaları kaldırır.',
    caveats:['Bu bir algoritma önerisidir; kod otomatik değiştirilmez.','Dizi başka bir fonksiyon çağrısıyla dolaylı olarak değişiyorsa öneri geçersizdir.']},
  // JavaScript (static suggestions)
  js_includes: {title:'Döngüde dizi araması',altName:'Set',cx:['O(n) / arama','Ortalama O(1) / arama'],
    why:'Array.includes ve indexOf diziyi baştan sona tarar. Aynı dizide döngü içinde tekrar tekrar aranıyorsa, dizi bir kez Set\'e çevrilir ve her arama Set.has ile ortalama sabit zamanda yapılır.',
    caveats:['Değişken bir dizi değil de metinse (string.includes alt metin arar) öneri geçerli değildir.','Set nesneleri referansla karşılaştırır; içerikleri aynı iki farklı nesne eşit sayılmaz.','Dizi döngü içinde değişiyorsa Set de güncellenmelidir.']},
  js_indexof: {title:'Döngüde konum arama',altName:'Map (değer → konum)',cx:['O(n) / arama','Ortalama O(1) / arama'],
    why:'indexOf her çağrıda diziyi baştan tarar. Değer → ilk konum eşlemesi bir kez Map\'e yazılırsa her arama ortalama sabit zamandır.',
    caveats:['Bulunamayan değerlerde -1 döndürmek için `?? -1` kullanılmalı.','Dizi döngüde değişiyorsa Map güncellenmelidir.','NaN için indexOf -1 döndürür, Map ise NaN\'ı bulur; bu fark nadiren önemlidir.']},
  js_shift: {title:'Dizinin başından çıkarma',altName:'okuma konumu / kuyruk',cx:['O(n) / çıkarma','O(1) / çıkarma'],
    why:'Array.shift() kalan bütün elemanları bir öne kaydırır. Büyük kuyruklarda (ör. BFS) bir okuma konumu (indeks) tutmak veya halka tamponlu bir kuyruk kullanmak çıkarmayı sabit zamana indirir.',
    caveats:['JavaScript motorları küçük dizilerde shift\'i hızlandırabilir; fark büyük dizilerde belirginleşir.','Okuma konumu yönteminde okunan elemanlar bellekte kalır; çok uzun kuyruklarda ara ara dilimlemek gerekebilir.']},
  js_unshift: {title:'Dizinin başına ekleme',altName:'push + reverse',cx:['O(n) / ekleme','O(1) / ekleme'],
    why:'Array.unshift() her eklemede bütün elemanları bir arkaya kaydırır. Elemanları sona ekleyip işlem bitince bir kez ters çevirmek aynı sırayı doğrusal zamanda verir.',
    caveats:['Döngü sırasında dizinin sırası okunuyorsa ters çevirme sona bırakılamaz.']},
  js_lookup: {title:'Döngüde anahtarla arama',altName:'Map (anahtar → kayıt)',cx:['O(n × m)','O(n + m)'],
    why:'find/filter/some her çağrıda diziyi baştan tarar. İki listeyi anahtarla eşleştirirken (ör. siparişlere kullanıcı adı eklemek) kayıtlar bir kez anahtara göre Map\'e yazılırsa her eşleştirme ortalama sabit zamandır. Bu, gerçek projelerdeki en yaygın yavaşlık kaynaklarından biridir.',
    caveats:['Aynı anahtara sahip birden çok kayıt varsa find ilk kaydı döndürür; Map kurarken ilk kaydı korumak gerekir.','Anahtarlar nesneyse referansla karşılaştırılır.']},
  js_count: {title:'Döngüde filtreleyip sayma',altName:'Map ile sayım',cx:['O(n × k)','O(n + k)'],
    why:'filter(...).length her çağrıda bütün diziyi gezer ve geçici bir dizi oluşturur. Bütün sayımlar tek geçişte bir Map\'e yazılabilir.',
    caveats:['Veri değişirse sayımlar yeniden hesaplanmalıdır.']},
  js_spread: {title:'Döngüde kopyalayarak büyütme',altName:'push / yerinde güncelleme',cx:['O(n²) kopyalama','O(n)'],
    why:'`[...dizi, x]`, `{...nesne, k: v}` ve concat her seferinde bütün içeriği yeni bir diziye/nesneye kopyalar. Döngüde ya da reduce içinde kullanıldığında toplam kopyalama karesel büyür. Aynı sonuç push veya doğrudan atama ile doğrusal sürede elde edilir.',
    caveats:['Değişmezlik (immutability) bilinçli olarak isteniyorsa, ör. React state güncellemesi, kopyalama gerekli olabilir; o durumda döngünün dışında tek bir kopya yeterlidir.']},
  // Java (static suggestions)
  java_contains: {title:'Döngüde liste araması',altName:'HashSet',cx:['O(n) / arama','Ortalama O(1) / arama'],
    why:'List.contains ve indexOf (ArrayList, LinkedList ve diğer bütün List sınıflarında) elemanları baştan sona equals ile karşılaştırır. Aynı listede döngü içinde tekrar tekrar aranıyorsa, liste bir kez HashSet\'e kopyalanır ve her arama ortalama sabit zamanda yapılır. ArrayDeque ve PriorityQueue.contains da doğrusaldır.',
    caveats:['Elemanların hashCode ve equals metotları tutarlı olmalı (String, Integer, record ve enum için zaten öyledir).','Liste döngüde değişiyorsa HashSet de aynı anda güncellenmelidir.','Çok küçük listelerde (ör. 5–10 eleman) fark ölçülemeyecek kadar küçüktür.']},
  java_indexof: {title:'Döngüde konum arama',altName:'HashMap (değer → konum)',cx:['O(n) / arama','Ortalama O(1) / arama'],
    why:'List.indexOf her çağrıda listeyi baştan tarar. Değer → ilk konum eşlemesi bir kez HashMap\'e yazılırsa (putIfAbsent ilk konumu korur) her arama ortalama sabit zamandır.',
    caveats:['Bulunamayan değerlerde -1 için getOrDefault(x, -1) kullanılmalı.','Liste döngüde değişiyorsa konumlar da değişir; HashMap güncellenmelidir.']},
  java_remove0: {title:'ArrayList başından çıkarma',altName:'ArrayDeque',cx:['O(n) / çıkarma','O(1) / çıkarma'],
    why:'ArrayList.remove(0) kalan bütün elemanları bir sola kaydırır (System.arraycopy). Kuyruk gibi kullanılan listelerde (ör. BFS) ArrayDeque.pollFirst() kaydırma yapmadan sabit zamanda çıkarır.',
    caveats:['ArrayDeque null eleman kabul etmez.','Listede indeksle erişim (get(i)) de gerekiyorsa ArrayDeque bunu desteklemez; okuma konumu tutmak bir seçenektir.','Değişkenin türü List olarak bildirilmiş ve LinkedList ise remove(0) zaten O(1)\'dir; bu durumda bulgu olası olarak işaretlenir.']},
  java_add0: {title:'ArrayList başına ekleme',altName:'ArrayDeque.addFirst',cx:['O(n) / ekleme','O(1) / ekleme'],
    why:'ArrayList.add(0, x) her eklemede bütün elemanları bir sağa kaydırır. ArrayDeque.addFirst sabit zamandır; sıra ancak sonda gerekiyorsa sona ekleyip bir kez Collections.reverse çağırmak da doğrusaldır.',
    caveats:['ArrayDeque indeksle erişim sunmaz.','Döngü sırasında listenin sırası okunuyorsa ters çevirme sona bırakılamaz.']},
  java_linkedget: {title:'LinkedList üzerinde get(i)',altName:'iterator / ArrayList',cx:['O(n) / erişim → O(n²) döngü','O(1) / erişim'],
    why:'LinkedList bağlı listedir: get(i) i. elemana ulaşmak için baştan (veya sondan) düğüm düğüm yürür. for (int i…) get(i) döngüsü bu yüzden karesel sürer. Sırayla gezmek için for-each (iterator) her adımı sabit zamanda yapar; rastgele erişim gerekiyorsa ArrayList kullanılmalıdır.',
    caveats:['LinkedList baştan/sondan ekleme-çıkarma için seçildiyse ArrayDeque çoğu zaman yine daha hızlıdır.']},
  java_lookup: {title:'Döngüde anahtarla arama',altName:'HashMap (anahtar → kayıt)',cx:['O(n × m)','O(n + m)'],
    why:'stream().filter(...).findFirst(), anyMatch veya iç içe for döngüsüyle bir listede anahtar aramak her seferinde listeyi baştan tarar. İki listeyi anahtarla eşleştirirken (ör. siparişlere kullanıcı eklemek) kayıtlar bir kez HashMap\'e yazılırsa her eşleştirme ortalama sabit zamandır. Bu, gerçek projelerdeki en yaygın yavaşlık kaynaklarından biridir.',
    caveats:['Aynı anahtara sahip birden çok kayıt varsa findFirst ilk kaydı döndürür; putIfAbsent ilk kaydı korur.','Anahtar türünün equals/hashCode metotları tutarlı olmalı. int anahtarlar Integer olarak kutulanır.']},
  java_count: {title:'Döngüde tekrar tekrar sayma',altName:'HashMap ile sayım (merge)',cx:['O(n × k)','O(n + k)'],
    why:'Collections.frequency, stream().filter(...).count() veya iç döngüde sayaç artırmak her çağrıda bütün listeyi gezer. Bütün sayımlar tek geçişte map.merge(anahtar, 1, Integer::sum) ile bir HashMap\'e yazılabilir.',
    caveats:['Veri değişirse sayımlar yeniden hesaplanmalıdır.']},
  java_strconcat: {title:'Döngüde String birleştirme',altName:'StringBuilder',cx:['O(n²) kopyalama','O(n)'],
    why:'String değişmezdir: s += x her turda yeni bir String oluşturup eski metnin tamamını kopyalar. Döngüde toplam kopyalama karesel büyür. StringBuilder.append metni yerinde büyütür; sonda bir kez toString() çağrılır. (Derleyici += işlemini satır içinde optimize eder ama döngü boyunca biriktiremez.)',
    caveats:['Birkaç turluk kısa döngülerde fark önemsizdir.','Ayraçla birleştirme için String.join veya Collectors.joining da kullanılabilir.']},
  java_removeall: {title:'removeAll/retainAll ile liste',altName:'HashSet argüman',cx:['O(n × m)','O(n + m)'],
    why:'ArrayList.removeAll(b) ve retainAll(b), listedeki her eleman için b.contains(...) çağırır. b bir List ise her çağrı b\'yi baştan tarar ve toplam iş n × m olur. Argümanı new HashSet<>(b) olarak vermek her aramayı ortalama sabit zamana indirir.',
    caveats:['Elemanların equals/hashCode metotları tutarlı olmalı.','Çok küçük b listelerinde HashSet kurmanın maliyeti kazançtan büyük olabilir.']},
  java_addsort: {title:'Ekle ve yeniden sırala',altName:'binarySearch ile yerine ekle / PriorityQueue',cx:['O(n log n) / ekleme','O(log n) arama + O(n) kaydırma'],
    why:'Her eklemeden sonra listeyi baştan sıralamak (Collections.sort) her turda O(n log n) iş yapar. Liste zaten sıralı olduğu için Collections.binarySearch ile yeni elemanın yeri bulunup oraya eklenebilir. Yalnızca en küçük/en büyük eleman okunuyorsa PriorityQueue, tekrarsız sıralı küme gerekiyorsa TreeSet daha uygundur.',
    caveats:['binarySearch karşılaştırıcısı sort ile aynı olmalıdır.','Bu bir yapı önerisidir; kod otomatik değiştirilmez.']}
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
    case 'nestedpair': return `${where}${lines}: ${n} üzerinde iç içe iki döngü var; her eleman diğer elemanlarla tek tek karşılaştırılıyor (yaklaşık n² deneme).${f.variant==='sum' ? ' İki elemanın toplamı bir hedefle karşılaştırılıyor: görülen değerleri sözlükte tutup her eleman için `hedef - x` değerine bakmak tek geçişte aynı çiftleri bulur.' : f.variant==='equal' ? ' Elemanlar eşitlik için karşılaştırılıyor: görülen değerleri bir kümede tutmak tekrarları tek geçişte bulur.' : ' Ne arandığına göre sözlük/küme ile tek geçiş ya da sıralayıp iki işaretçi yöntemi çoğu zaman yeterlidir.'}`;
    case 'sortinloop': return `${where}${lines}: ${n} döngünün her turunda yeniden sıralanıyor. Veri turlar arasında değişmiyorsa sıralamayı döngüden önce bir kez yapmak yeterlidir.`;
    case 'aggloop': if (f.lang === 'java') return `${where}${lines}: ${n} için ${f.func || 'max/min'} değeri döngünün her turunda yeniden hesaplanıyor ve her seferinde ${n} baştan sona taranıyor. ${n} döngüde değişmediği için sonuç hep aynı; döngüden önce bir kez hesaplayıp bir değişkende tut.`;
      if (f.lang === 'javascript') return `${where}${lines}: ${f.func === 'reduce' ? n + '.reduce(...)' : '`Math.' + f.func + '(...' + f.name + ')`'} döngünün her turunda yeniden hesaplanıyor ve her seferinde ${n} baştan sona taranıyor. ${n} döngüde değişmediği için sonuç hep aynı; döngüden önce bir kez hesapla.`;
      return `${where}${lines}: ${f.func || 'min/max/sum'}(${f.name}) döngünün her turunda yeniden hesaplanıyor ve her seferinde ${n} baştan sona taranıyor. ${n} döngüde değişmediği için sonuç hep aynı; döngüden önce bir kez hesapla.`;
    case 'js_includes': return `${where}${lines}: ${n} içinde döngünün her turunda includes/indexOf ile arama yapılıyor. ${n} bir dizi ise her arama elemanları baştan sona tarar. Döngüden önce bir kez Set'e çevirmek her aramayı ortalama sabit zamana indirir.`;
    case 'js_indexof': return `${where}${lines}: ${n}.indexOf(...) döngünün her turunda diziyi baştan tarıyor. Değer → konum eşlemesi bir kez Map'e yazılırsa her arama ortalama sabit zamandır.`;
    case 'js_shift': return `${where}${lines}: ${n}.shift() dizinin başından eleman çıkarıyor ve kalan bütün elemanları kaydırıyor.${loop} Bir okuma konumu tutmak kaydırmayı ortadan kaldırır.`;
    case 'js_unshift': return `${where}${lines}: ${n}.unshift(...) her eklemede bütün elemanları bir arkaya kaydırıyor.${loop} Sona ekleyip sonda bir kez ters çevirmek doğrusal sürer.`;
    case 'js_lookup': return `${where}${lines}: döngünün her turunda ${n}.${f.method || 'find'}(...) ile aynı dizide anahtar aranıyor; her arama diziyi baştan tarar. Kayıtları bir kez anahtara göre Map'e yazmak her eşleştirmeyi ortalama sabit zamana indirir.`;
    case 'js_count': return `${where}${lines}: döngünün her turunda ${n}.filter(...).length ile sayım yapılıyor; her sayım bütün diziyi gezip geçici bir dizi oluşturur. Bütün sayımlar tek geçişte bir Map'e yazılabilir.`;
    case 'js_spread': return `${where}${lines}: ${n} ${f.variant === 'object' ? 'nesnesi' : 'dizisi'} döngünün her turunda baştan kopyalanarak büyütülüyor. Eleman sayısı arttıkça her kopya daha uzun sürer ve toplam iş karesel büyür. ${f.variant === 'object' ? 'Doğrudan atama' : 'push'} ile aynı sonuç doğrusal sürede elde edilir.`;
    case 'java_contains': return `${where}${lines}: ${n}${f.recvType ? ' (`' + f.recvType + '`)' : ''} içinde döngünün her turunda ${f.method === 'indexOf' ? 'indexOf(...) != -1' : 'contains(...)'} ile arama yapılıyor; her arama elemanları baştan sona equals ile karşılaştırır.${f.grows ? ' Liste döngüde büyüdüğü için arama giderek yavaşlar; listenin yanında bir HashSet tutmak (veya doğrudan HashSet kullanmak) her aramayı ortalama sabit zamana indirir.' : ' Döngüden önce bir kez HashSet\'e kopyalamak her aramayı ortalama sabit zamana indirir.'}`;
    case 'java_indexof': return `${where}${lines}: ${n}.${f.method || 'indexOf'}(...) döngünün her turunda listeyi baştan tarıyor. Değer → konum eşlemesi bir kez HashMap'e yazılırsa her arama ortalama sabit zamandır.`;
    case 'java_remove0': return `${where}${lines}: ${n}.remove(0) listenin başından eleman çıkarıyor ve kalan bütün elemanları bir sola kaydırıyor.${loop} ArrayDeque.pollFirst() kaydırma yapmaz.`;
    case 'java_add0': return `${where}${lines}: ${n}.add(0, ...) her eklemede bütün elemanları bir sağa kaydırıyor.${loop} ArrayDeque.addFirst sabit zamandır.`;
    case 'java_linkedget': return `${where}${lines}: ${n} bir LinkedList ve döngüde ${n}.get(i) ile indeksle okunuyor. Her get(i) i. elemana ulaşmak için düğüm düğüm yürüdüğünden döngünün tamamı karesel sürer. for-each ile gezmek her adımı sabit zamanda yapar.`;
    case 'java_lookup': return `${where}${lines}: döngünün her turunda ${n} içinde ${f.method === 'loop' ? 'iç içe bir for döngüsüyle' : 'stream().' + (f.method || 'filter') + '(...)' + (f.terminal ? '.' + f.terminal + '()' : '') + ' ile'} anahtar aranıyor; her arama listeyi baştan tarar. Kayıtları bir kez anahtara göre HashMap'e (yalnızca varlık soruluyorsa HashSet'e) yazmak her eşleştirmeyi ortalama sabit zamana indirir.`;
    case 'java_count': return `${where}${lines}: döngünün her turunda ${n} ${f.method === 'frequency' ? 'Collections.frequency(...) ile' : f.method === 'loop' ? 'iç içe bir döngüyle' : 'stream().filter(...).count() ile'} baştan sayılıyor. Bütün sayımlar tek geçişte bir HashMap'e (merge) yazılabilir.`;
    case 'java_strconcat': return `${where}${lines}: ${n} metni döngüde += ile büyütülüyor. String değişmez olduğu için her tur metnin tamamını yeni bir nesneye kopyalar; toplam iş karesel büyür. StringBuilder.append yerinde büyütür.`;
    case 'java_removeall': return `${where}${lines}: ${f.target ? '`' + f.target + '`.' : ''}${f.method || 'removeAll'}(${f.name}) her eleman için ${n}.contains(...) çağırıyor; ${n} bir liste olduğu için her çağrı onu baştan tarar. Argümanı new HashSet<>(${f.name}) olarak vermek toplam işi doğrusala indirir.`;
    case 'java_addsort': return `${where}${lines}: ${n} listesine eleman eklendikten sonra liste döngünün her turunda baştan sıralanıyor. Liste zaten sıralı olduğundan Collections.binarySearch ile yeni elemanın yeri bulunabilir; yalnızca en küçük/en büyük gerekiyorsa PriorityQueue daha uygundur.`;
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

// ---------------------------------------------------------------------------
// Phase 3: plain-language summary, cost model and share-link encoding
// ---------------------------------------------------------------------------

const trNum = (x, d = 0) => Number(x).toLocaleString('tr-TR', {minimumFractionDigits: d, maximumFractionDigits: d});
function fmtRatio(r) { return r >= 100 ? trNum(Math.round(r)) : r >= 10 ? trNum(r, 0) : trNum(r, 1); }
function fmtSec(t) {
  if (t == null) return '—';
  if (t < 1e-3) return trNum(t * 1e6, 1) + ' µs';
  if (t < 1) return trNum(t * 1e3, 2) + ' ms';
  return trNum(t, 2) + ' sn';
}

// Plain Turkish summary built only from measured results. No external AI is involved.
function plainSummary(S) {
  const out = [];
  const A = S.A;
  if (A.mode === 'static') {
    out.push('Kod çalıştırılamadığı için yalnızca okunarak incelendi; hız ölçülmedi.');
    if (!A.findings.length) out.push('Aranan yavaş veri yapısı kalıplarından hiçbiri bulunmadı.');
    for (const f of A.findings) {
      const M = META[f.kind];
      out.push(`Satır ${f.lineNos.join(', ')}${f.where && f.where !== '<modül>' ? ' (' + f.where + ')' : ''}: ${f.name} için ${M.altName} kullanmak düşünülebilir. ${f.inLoop ? 'İşlem döngü içinde olduğu için veri büyüdükçe etkisi artar.' : ''}`.trim());
    }
    return out;
  }
  if (!A.findings.length) return ['Desteklenen bir yavaş kalıp bulunmadı. Bu, kodun en hızlı hâlinde olduğu anlamına gelmez.'];
  for (const f of A.findings) {
    const M = META[f.kind], R = S.res?.[f.id];
    const head = `Satır ${f.lineNos.join(', ')} (${M.title.toLowerCase()}):`;
    if (!f.safe) { out.push(`${head} otomatik değişiklik yapılmadı. ${f.reason || ''}`.trim()); continue; }
    const runs = Object.entries(R?.runs || {});
    const diff = runs.find(([, r]) => r.verify?.status === 'diff');
    if (diff) { out.push(`${head} ${M.altName} sürümü farklı sonuç verdi, bu yüzden önerilmiyor. Fark "${diff[1].verify.case}" testinde görüldü.`); continue; }
    const ok = runs.filter(([, r]) => r.verify?.status === 'same' && r.pts?.length);
    if (!ok.length) { out.push(`${head} ${M.altName} sürümü ölçülemedi.`); continue; }
    const [sc, r] = ok[0];
    const sm = summarize(S.originals[sc] || {pts: []}, r);
    if (!sm) { out.push(`${head} karşılaştırılabilir ölçüm yok.`); continue; }
    let t = `${head} ${M.altName} kullanmak, ${S.queries === 'custom' ? 'senin girdinde' : trNum(sm.n) + ' elemanlık veride'} `;
    if (sm.ratio >= 1.15 && !sm.overlap) t += `kodu yaklaşık ${fmtRatio(sm.ratio)} kat hızlandırdı (${fmtSec(sm.tO)} → ${fmtSec(sm.tA)}).`;
    else if (sm.ratio <= 1 / 1.15 && !sm.overlap) t += `kodu yaklaşık ${fmtRatio(1 / sm.ratio)} kat yavaşlattı; bu boyutta değişiklik önerilmez.`;
    else t += 'belirgin bir hız farkı yaratmadı.';
    t += ` ${r.verify.tested} testte sonuçlar birebir aynı çıktı.`;
    if (sm.smallLoss && sm.cross) t += ` Küçük verilerde orijinal daha hızlı; fark ${trNum(sm.cross)} eleman civarında alternatif lehine dönüyor.`;
    const g = estimateGrowth(S.originals[sc]?.pts);
    if (g && g.reliable && g.slope >= 1.7) t += ' Orijinalin süresi veri büyüdükçe kabaca karesel artıyor; büyük verilerde fark daha da açılır.';
    if (r.mem && r.mem.orig != null && r.mem.alt != null && r.mem.alt > r.mem.orig * 1.5) t += ' Karşılığında biraz daha fazla bellek kullanıyor.';
    if (f.kind === 'slots' && r.mem && r.mem.alt < r.mem.orig) t += ` Bellek kullanımı yaklaşık %${Math.round((1 - r.mem.alt / r.mem.orig) * 100)} azaldı.`;
    out.push(t);
  }
  return out;
}

// Prompt the person can paste into any AI assistant. StructScope itself sends nothing.
function aiPrompt(S) {
  const lines = ['Aşağıdaki Python kodu StructScope ile analiz edildi. Sonuçları programlamaya yeni başlayan birine 4-5 cümleyle, sade Türkçeyle açıkla ve hangi değişikliği yapması gerektiğini söyle. Sayıları değiştirme.', '', 'Kod:', '```python', S.src, '```', '', 'Ölçüm özeti:', ...plainSummary(S).map(x => '- ' + x)];
  return lines.join('\n');
}

// Energy and cloud cost of running one call `calls` times per day, from a measured duration.
// Assumptions are explicit inputs; the result is an order-of-magnitude estimate.
const COST_DEFAULTS = {calls: 1000000, watts: 10, pricePerHour: 0.04, co2PerKWh: 0.44};
function costEstimate(t, o = {}) {
  const c = {...COST_DEFAULTS, ...o};
  const cpuSecDay = t * c.calls;
  const kWhMonth = cpuSecDay * 30 * c.watts / 3.6e6;
  return {cpuHoursMonth: cpuSecDay * 30 / 3600, kWhMonth, usdMonth: cpuSecDay * 30 / 3600 * c.pricePerHour, co2KgMonth: kWhMonth * c.co2PerKWh};
}

// Share links: the report travels inside the URL fragment (#r=...), which browsers never send to a server.
function toB64url(bytes) {
  let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64url(s) {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out;
}
async function pipeBytes(bytes, stream) {
  const res = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}
async function encodeShare(obj) {
  const raw = new TextEncoder().encode(JSON.stringify(obj));
  return 'r1.' + toB64url(await pipeBytes(raw, new CompressionStream('deflate-raw')));
}
async function decodeShare(token) {
  if (!token.startsWith('r1.')) throw new Error('Bu paylaşım bağlantısının biçimi tanınmadı.');
  try {
    const bytes = await pipeBytes(fromB64url(token.slice(3)), new DecompressionStream('deflate-raw'));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new Error('Bağlantı eksik veya bozuk. Tamamını kopyaladığından emin ol.');
  }
}
// Keeps what the report view needs; drops line traces (large) and raw samples beyond 5.
function shareable(S) {
  const res = {};
  for (const [id, r] of Object.entries(S.res)) { const {trace, lab, ...rest} = r; res[id] = rest; }
  return {v: 1, app: 'StructScope', src: S.src, A: S.A, custom: S.custom, queries: S.queries, scenarios: S.scenarios, sizes: S.sizes,
    res, originals: S.originals, date: S.date, environment: {python: S.environment?.python, version: S.environment?.version, language: S.environment?.language, runtime: S.environment?.runtime}, simN: S.simN, cost: S.cost};
}

if(typeof module!=='undefined') module.exports={summarize,parseInput,explain,estimateGrowth,lineDiff,META,extrapolate,classifyCell,heatLines,fmtLong,plainSummary,aiPrompt,costEstimate,COST_DEFAULTS,encodeShare,decodeShare,shareable};
