import datetime
import statistics
import time


class FinansUygulamasi:
    """Kullanıcıdan gelir ve gider alıp rapor üreten etkileşimli program (test örneği)."""

    def __init__(self):
        self.gelirler = []
        self.giderler = []
        self.kategoriler = ["Kira", "Market", "Ulaşım", "Diğer"]

    def guvenli_sayi_al(self, mesaj, min_deger=None):
        while True:
            try:
                sayi = float(input(mesaj).strip().replace(",", "."))
                if min_deger is not None and sayi < min_deger:
                    print(f"[HATA] Değer en az {min_deger} olmalıdır.")
                    continue
                return sayi
            except ValueError:
                print("[HATA] Geçersiz giriş!")

    def gider_verisi_al(self):
        for idx, kat in enumerate(self.kategoriler, 1):
            print(f"  {idx}. {kat}")
        adet = int(self.guvenli_sayi_al("Kaç gider? ", min_deger=1))
        for i in range(1, adet + 1):
            kat_no = int(self.guvenli_sayi_al("Kategori: ", min_deger=1))
            tutar = self.guvenli_sayi_al("Tutar: ", min_deger=0.01)
            self.giderler.append({"kategori": self.kategoriler[kat_no - 1], "tutar": tutar})

    def analiz(self):
        toplam = sum(g["tutar"] for g in self.giderler)
        kategori_toplamlari = {}
        for g in self.giderler:
            kategori_toplamlari[g["kategori"]] = kategori_toplamlari.get(g["kategori"], 0) + g["tutar"]
        tutarlar = [g["tutar"] for g in self.giderler]
        return dict(toplam=toplam, kategoriler=kategori_toplamlari,
                    medyan=statistics.median(tutarlar))

    def projeksiyon(self, aylik, ay_sayisi=12):
        tablo = []
        bakiye = 0.0
        for ay in range(1, ay_sayisi + 1):
            bakiye += aylik
            tablo.append({"ay": ay, "bakiye": round(bakiye, 2)})
        for p in tablo:
            if p["ay"] in [1, 3, 6, 9, 12]:
                print(p)
        return tablo

    def sistemi_baslat(self):
        self.gider_verisi_al()
        time.sleep(1)
        print(self.analiz(), datetime.datetime.now())


if __name__ == "__main__":
    uygulama = FinansUygulamasi()
    uygulama.sistemi_baslat()
