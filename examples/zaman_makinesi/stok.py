"""StructScope performans zaman makinesi için örnek modül.

Bu dosyanın gerçek bir commit geçmişi var: her commit küçük bir değişiklik yapar.
Zaman makinesi, yavaşlığın hangi commit'te geldiğini ölçerek bulur.
"""


def eksik_urunler(siparisler, stok):
    """Siparişte olup stokta olmayan ürün kodlarını sırasıyla döndürür; her kod bir kez.

    Örnek: eksik_urunler([3, 1, 3, 7], [1, 2]) -> [3, 7]
    """
    sonuc = []
    for kod in siparisler:
        # Kod sadeleştirildi: stok listesi doğrudan kullanılıyor.
        if kod not in stok and kod not in sonuc:
            sonuc.append(kod)
    return sonuc
