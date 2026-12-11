const EXAMPLES = {
  'Üyelik arama': {cat:'Ölçüm',tag:'list → set',desc:'İki listenin kesişimi; her eleman diğer listede baştan aranıyor.',src:`def kesisim(a, b):
    sonuc = []
    for x in a:
        if x in b:
            sonuc.append(x)
    return sonuc`,input:[[7,3,9,2],[3,2,8]]},
  'Kuyruk · yerel kopya': {cat:'Ölçüm',tag:'list → deque',desc:'Kuyruğu baştan tüketen döngü; her pop(0) listeyi kaydırıyor.',src:`def kuyruk(data):
    data = list(data)
    toplam = 0
    while data:
        toplam += data.pop(0)
    return toplam`,input:[[4,8,15,16,23]]},
  'Sayım': {cat:'Ölçüm',tag:'count → Counter',desc:'En çok tekrar eden değer; her eleman için liste yeniden sayılıyor.',src:`def en_cok_tekrar(data):
    en_cok = 0
    for x in data:
        en_cok = max(en_cok, data.count(x))
    return en_cok`,input:[[3,1,3,2,1,3]]},
  'Tekrarsız sayım': {cat:'Ölçüm',tag:'list → set',desc:'Görülen değerler listede tutuluyor; her kontrol listeyi tarıyor.',src:`def tekrarsiz(data):
    gorulen = []
    for x in data:
        if x not in gorulen:
            gorulen.append(x)
    return len(gorulen)`,input:[[7,3,7,2,3]]},
  'Konum arama': {cat:'Ölçüm',tag:'index → dict',desc:'Her değerin ilk konumu; index her çağrıda listeyi baştan tarıyor.',src:`def ilk_konumlar(data):
    sonuc = []
    for x in data:
        sonuc.append(data.index(x))
    return sonuc`,input:[[5,8,5,2,8]]},
  'Sıralı ekleme': {cat:'Ölçüm',tag:'sort → bisect',desc:'Her eklemeden sonra bütün liste yeniden sıralanıyor.',src:`def sirali_tut(data):
    sirali = []
    for x in data:
        sirali.append(x)
        sirali.sort()
    return sirali`,input:[[5,1,4,2,3]]},
  'En küçüğü çek': {cat:'Ölçüm',tag:'min → heapq',desc:'min + remove ile sıralama; her adımda iki tam tarama.',src:`def en_kucukler(data):
    kalan = list(data)
    sonuc = []
    while kalan:
        en_kucuk = min(kalan)
        kalan.remove(en_kucuk)
        sonuc.append(en_kucuk)
    return sonuc`,input:[[5,1,4,2,3]]},
  'Nesne belleği': {cat:'Ölçüm',tag:'__slots__',desc:'Çok sayıda küçük nesne; her biri ayrı bir __dict__ taşıyor.',src:`class Nokta:
    def __init__(self, x, y):
        self.x = x
        self.y = y

def noktalar(data):
    ps = [Nokta(v, v * 2) for v in data]
    return sum(p.x + p.y for p in ps)`,input:[[1,2,3]]},
  'Sayısal döngü (öneri)': {cat:'Öneri',tag:'numpy',desc:'Kareler toplamı; numpy ile vektörel yazım önerilir, otomatik uygulanmaz.',src:`def kareler_toplami(data):
    toplam = 0
    for x in data:
        toplam += x * x
    return toplam`,input:[[1,2,3]]},
  'Eşit çiftler (algoritma)': {cat:'Öneri',tag:'O(n²) → O(n)',desc:'Her eleman diğer bütün elemanlarla karşılaştırılıyor; tek geçişli yöntem önerilir.',src:`def esit_ciftler(data):
    adet = 0
    for i in range(len(data)):
        for j in range(i + 1, len(data)):
            if data[i] == data[j]:
                adet += 1
    return adet`,input:[[3,1,3,2,1,3]]},
  'Program (statik mod)': {cat:'Statik',tag:'input() + sınıf',desc:'Etkileşimli bir program; çalıştırılmadan incelenir.',src:`class Sepet:
    def __init__(self):
        self.urunler = []
        self.gorulen = []

    def ekle(self):
        ad = input("Ürün: ")
        if ad not in self.gorulen:
            self.gorulen.append(ad)
        self.urunler.append(ad)

    def kuyruk_isle(self):
        rapor = ""
        while self.urunler:
            urun = self.urunler.pop(0)
            rapor += urun + "\\n"
        return rapor


if __name__ == "__main__":
    s = Sepet()
    s.ekle()
    print(s.kuyruk_isle())`,input:[[]]},
  'Davranış farkını yakala': {cat:'Doğrulama',tag:'karşı örnek',desc:'Dönüşüm çağıranın listesini değiştirdiği için reddedilir.',src:`def kuyruk(data):
    while data:
        data.pop(0)
    return None`,input:[[1,2,3]]}
};
