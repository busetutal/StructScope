"""StructScope performans zaman makinesi için örnek modül.

Bu dosyanın gerçek bir commit geçmişi var: her commit küçük bir değişiklik yapar.
Zaman makinesi, yavaşlığın hangi commit'te geldiğini ölçerek bulur.
"""


def eksik_urunler(siparisler, stok):
    """Siparişte olup stokta olmayan ürün kodlarını sırasıyla döndürür."""
    stoktakiler = set(stok)
    return [kod for kod in siparisler if kod not in stoktakiler]
