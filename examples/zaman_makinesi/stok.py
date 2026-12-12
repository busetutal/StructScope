"""StructScope performans zaman makinesi için örnek modül.

Bu dosyanın gerçek bir commit geçmişi var: her commit küçük bir değişiklik yapar.
Zaman makinesi, yavaşlığın hangi commit'te geldiğini ölçerek bulur.
"""


def eksik_urunler(siparisler, stok):
    """Siparişte olup stokta olmayan ürün kodlarını sırasıyla döndürür; her kod bir kez."""
    stoktakiler = set(stok)
    gorulen = set()
    sonuc = []
    for kod in siparisler:
        if kod not in stoktakiler and kod not in gorulen:
            gorulen.add(kod)
            sonuc.append(kod)
    return sonuc
