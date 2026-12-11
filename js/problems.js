// Interview-style problem set: each problem has a short statement and a working but slow
// first solution. StructScope finds the bottleneck, verifies the faster version and measures it.
const PROBLEMS = {
  'Tekrar var mı?': {level:'Kolay',tag:'list → set',statement:'Bir sayı listesinde aynı değer en az iki kez geçiyorsa True, hepsi farklıysa False döndür.',
    src:`def tekrar_var_mi(sayilar):
    gorulen = []
    for x in sayilar:
        if x in gorulen:
            return True
        gorulen.append(x)
    return False`,input:[[4,7,1,9,7]]},
  'Kayıp sayı': {level:'Kolay',tag:'list → set',statement:'0, 1, 2, … sayılarından oluşan bir listede eksik olan en küçük sayıyı bul.',
    src:`def kayip_sayi(sayilar):
    for i in range(len(sayilar) + 1):
        if i not in sayilar:
            return i
    return None`,input:[[3,0,1,4]]},
  'İki listenin kesişimi': {level:'Kolay',tag:'list → set',statement:'İki listede de bulunan değerleri, her birini bir kez ve ilk listedeki sırasıyla döndür.',
    src:`def kesisim(a, b):
    sonuc = []
    for x in a:
        if x in b and x not in sonuc:
            sonuc.append(x)
    return sonuc`,input:[[4,9,5,4],[9,4,9,8,4]]},
  'Çoğunluk elemanı': {level:'Kolay',tag:'count → Counter',statement:'Listenin yarısından fazlasında geçen değeri döndür; yoksa None döndür.',
    src:`def cogunluk(sayilar):
    for x in sayilar:
        if sayilar.count(x) > len(sayilar) // 2:
            return x
    return None`,input:[[2,2,1,1,1,2,2]]},
  'Kayan pencere toplamı': {level:'Orta',tag:'list → deque',statement:'Her adımda son 100 sayının toplamını hesapla ve bütün adımların toplamlarını listele.',
    src:`def pencere_toplamlari(sayilar):
    pencere = []
    toplam = 0
    sonuc = []
    for x in sayilar:
        pencere.append(x)
        toplam += x
        if len(pencere) > 100:
            toplam -= pencere.pop(0)
        sonuc.append(toplam)
    return sonuc`,input:[[5,1,8,3]]},
  'Akan verinin medyanı': {level:'Orta',tag:'sort → bisect',statement:'Sayılar tek tek geliyor. Her yeni sayıdan sonra o ana kadar gelenlerin medyanını (ortadaki elemanı) kaydet.',
    src:`def akan_medyan(sayilar):
    sirali = []
    medyanlar = []
    for x in sayilar:
        sirali.append(x)
        sirali.sort()
        medyanlar.append(sirali[len(sirali) // 2])
    return medyanlar`,input:[[5,15,1,3]]},
  'Halatları birleştir': {level:'Orta',tag:'min → heapq',statement:'İki halatı birleştirmenin maliyeti uzunluklarının toplamıdır. Bütün halatları tek halat yapmanın en düşük toplam maliyetini bul.',
    src:`def halat_maliyeti(halatlar):
    halatlar = list(halatlar)
    maliyet = 0
    while len(halatlar) > 1:
        a = min(halatlar)
        halatlar.remove(a)
        b = min(halatlar)
        halatlar.remove(b)
        maliyet += a + b
        halatlar.append(a + b)
    return maliyet`,input:[[4,3,2,6]]},
  'Toplamı 100 olan çift': {level:'Orta',tag:'O(n²) → O(n)',statement:'Toplamı 100 olan iki farklı konumdaki sayının konumlarını döndür; yoksa None döndür.',
    src:`def iki_toplam(sayilar):
    for i in range(len(sayilar)):
        for j in range(i + 1, len(sayilar)):
            if sayilar[i] + sayilar[j] == 100:
                return [i, j]
    return None`,input:[[30,45,70,55]]}
};
if (typeof module !== 'undefined') module.exports = {PROBLEMS};
