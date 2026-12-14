// JavaScript examples. Each one is a single function, so it is run, verified and timed in the browser.
const EXAMPLES_JS = {
  'Siparişe kullanıcı ekle': {cat:'Gerçek proje',tag:'find → Map',desc:'Her sipariş için kullanıcı listesi baştan aranıyor; API cevaplarını birleştirirken çok yaygın.',src:`function siparisleriZenginlestir(siparisler, kullanicilar) {
  return siparisler.map(siparis => {
    const kullanici = kullanicilar.find(k => k.id === siparis.kullaniciId);
    return { ...siparis, kullaniciAdi: kullanici ? kullanici.ad : null };
  });
}`,input:[[{"id":1,"kullaniciId":2,"tutar":120},{"id":2,"kullaniciId":3,"tutar":80},{"id":3,"kullaniciId":2,"tutar":45}],[{"id":2,"ad":"Ayşe"},{"id":3,"ad":"Mehmet"}]]},
  'Ortak elemanlar': {cat:'Dizi',tag:'includes → Set',desc:'İki listenin kesişimi; her eleman diğer dizide baştan aranıyor.',src:`function ortakElemanlar(a, b) {
  const sonuc = [];
  for (const x of a) {
    if (b.includes(x)) sonuc.push(x);
  }
  return sonuc;
}`,input:[[1,2,3,4,5],[4,5,6]]},
  'Kategori sayımı': {cat:'Gerçek proje',tag:'filter.length → Map',desc:'Her kategori için bütün ürünler yeniden filtreleniyor.',src:`function kategoriSayilari(kategoriler, urunler) {
  return kategoriler.map(kategori => ({
    kategori,
    adet: urunler.filter(u => u.kategori === kategori).length
  }));
}`,input:[["kitap","oyuncak"],[{"ad":"Roman","kategori":"kitap"},{"ad":"Top","kategori":"oyuncak"},{"ad":"Atlas","kategori":"kitap"}]]},
  'Genişlik öncelikli arama': {cat:'Algoritma',tag:'shift → okuma konumu',desc:'BFS kuyruğundan shift() ile çıkarma; büyük graflarda her çıkarma diziyi kaydırır.',src:`function enKisaYol(komsular, baslangic) {
  const mesafe = { [baslangic]: 0 };
  const kuyruk = [baslangic];
  while (kuyruk.length > 0) {
    const dugum = kuyruk.shift();
    for (const k of komsular[dugum] || []) {
      if (!(k in mesafe)) {
        mesafe[k] = mesafe[dugum] + 1;
        kuyruk.push(k);
      }
    }
  }
  return mesafe;
}`,input:[{"0":[1,2],"1":[3],"2":[3,4],"3":[5],"4":[5],"5":[]},0]},
  'reduce ile nesne kurma': {cat:'Gerçek proje',tag:'spread → yerinde',desc:'Her adımda bütün nesne yeniden kopyalanıyor; büyük listelerde karesel yavaşlar.',src:`function idyeGoreGrupla(kayitlar) {
  return kayitlar.reduce((acc, kayit) => ({ ...acc, [kayit.id]: kayit }), {});
}`,input:[[{"id":1,"ad":"a"},{"id":2,"ad":"b"},{"id":3,"ad":"c"}]]},
  'Toplamı hedef olan çift': {cat:'Algoritma',tag:'O(n²) → O(n)',desc:'İç içe döngüyle bütün çiftler deneniyor.',src:`function ikiToplam(sayilar, hedef) {
  for (let i = 0; i < sayilar.length; i++) {
    for (let j = i + 1; j < sayilar.length; j++) {
      if (sayilar[i] + sayilar[j] === hedef) return [i, j];
    }
  }
  return null;
}`,input:[[2,7,11,15],9]},
  'Puanları normalleştir': {cat:'Dizi',tag:'Math.max → bir kez',desc:'En büyük değer her eleman için yeniden hesaplanıyor.',src:`function normallestir(puanlar) {
  return puanlar.map(p => p / Math.max(...puanlar));
}`,input:[[40,85,62,100]]}
};
if (typeof module !== 'undefined') module.exports = {EXAMPLES_JS};
