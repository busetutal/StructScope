// StructScope GitHub Action / CLI örneği: bilerek yavaş yazılmış JavaScript kalıpları.

function siparisleriZenginlestir(siparisler, kullanicilar) {
  return siparisler.map(siparis => {
    const kullanici = kullanicilar.find(k => k.id === siparis.kullaniciId);
    return { ...siparis, kullaniciAdi: kullanici ? kullanici.ad : null };
  });
}

function ortakEtiketler(a, b) {
  const sonuc = [];
  for (const etiket of a) {
    if (b.includes(etiket)) sonuc.push(etiket);
  }
  return sonuc;
}

function idyeGoreGrupla(kayitlar) {
  return kayitlar.reduce((acc, kayit) => ({ ...acc, [kayit.id]: kayit }), {});
}

module.exports = { siparisleriZenginlestir, ortakEtiketler, idyeGoreGrupla };
