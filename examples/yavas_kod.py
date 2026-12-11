"""StructScope GitHub Action ve VS Code eklentisi için örnek dosya.

Bu dosyadaki fonksiyonlar bilerek yavaş yazılmıştır; tarayıcının neleri yakaladığını gösterir.
"""


def ortak_kullanicilar(aktif, premium):
    ortak = []
    for kullanici in aktif:
        if kullanici in premium:
            ortak.append(kullanici)
    return ortak


def siparisleri_isle(siparisler):
    toplam = 0
    while siparisler:
        toplam += siparisler.pop(0)
    return toplam


def iki_toplam(fiyatlar, butce):
    for i in range(len(fiyatlar)):
        for j in range(i + 1, len(fiyatlar)):
            if fiyatlar[i] + fiyatlar[j] == butce:
                return i, j
    return None


def normallestir(puanlar):
    return [p / max(puanlar) for p in puanlar]


def medyanlar(olcumler, sorgular):
    sonuc = []
    for q in sorgular:
        sirali = sorted(olcumler)
        sonuc.append(sirali[q % len(sirali)])
    return sonuc
