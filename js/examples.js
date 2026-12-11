const EXAMPLES = {
  'Üyelik arama': {src:`def kesisim(a, b):
    sonuc = []
    for x in a:
        if x in b:
            sonuc.append(x)
    return sonuc`,input:[[7,3,9,2],[3,2,8]]},
  'Kuyruk · yerel kopya': {src:`def kuyruk(data):
    data = list(data)
    toplam = 0
    while data:
        toplam += data.pop(0)
    return toplam`,input:[[4,8,15,16,23]]},
  'Sayım': {src:`def en_cok_tekrar(data):
    en_cok = 0
    for x in data:
        en_cok = max(en_cok, data.count(x))
    return en_cok`,input:[[3,1,3,2,1,3]]},
  'Tekrarsız sayım': {src:`def tekrarsiz(data):
    gorulen = []
    for x in data:
        if x not in gorulen:
            gorulen.append(x)
    return len(gorulen)`,input:[[7,3,7,2,3]]},
  'Konum arama': {src:`def ilk_konumlar(data):
    sonuc = []
    for x in data:
        sonuc.append(data.index(x))
    return sonuc`,input:[[5,8,5,2,8]]},
  'Sıralı ekleme': {src:`def sirali_tut(data):
    sirali = []
    for x in data:
        sirali.append(x)
        sirali.sort()
    return sirali`,input:[[5,1,4,2,3]]},
  'En küçüğü çek': {src:`def en_kucukler(data):
    kalan = list(data)
    sonuc = []
    while kalan:
        en_kucuk = min(kalan)
        kalan.remove(en_kucuk)
        sonuc.append(en_kucuk)
    return sonuc`,input:[[5,1,4,2,3]]},
  'Nesne belleği': {src:`class Nokta:
    def __init__(self, x, y):
        self.x = x
        self.y = y

def noktalar(data):
    ps = [Nokta(v, v * 2) for v in data]
    return sum(p.x + p.y for p in ps)`,input:[[1,2,3]]},
  'Sayısal döngü (öneri)': {src:`def kareler_toplami(data):
    toplam = 0
    for x in data:
        toplam += x * x
    return toplam`,input:[[1,2,3]]},
  'Program (statik mod)': {src:`class Sepet:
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
  'Davranış farkını yakala': {src:`def kuyruk(data):
    while data:
        data.pop(0)
    return None`,input:[[1,2,3]]}
};
