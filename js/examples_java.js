// Java examples. Java is read statically (nothing is compiled or run), so the input field is not used.
const EXAMPLES_JAVA = {
  'Siparişe kullanıcı ekle': {cat:'Gerçek proje',tag:'stream filter → HashMap',desc:'Her sipariş için kullanıcı listesi stream ile baştan aranıyor; servis katmanında çok yaygın.',src:`import java.util.*;

public class SiparisServisi {
    public List<SiparisDto> zenginlestir(List<Siparis> siparisler, List<Kullanici> kullanicilar) {
        List<SiparisDto> sonuc = new ArrayList<>();
        for (Siparis s : siparisler) {
            Kullanici k = kullanicilar.stream()
                .filter(u -> u.getId() == s.getKullaniciId())
                .findFirst().orElse(null);
            sonuc.add(new SiparisDto(s, k == null ? null : k.getAd()));
        }
        return sonuc;
    }
}`,input:[]},
  'Ortak elemanlar': {cat:'Koleksiyon',tag:'contains → HashSet',desc:'İki listenin kesişimi; her eleman diğer listede baştan aranıyor.',src:`import java.util.*;

public class Kesisim {
    public static List<Integer> ortakElemanlar(List<Integer> a, List<Integer> b) {
        List<Integer> sonuc = new ArrayList<>();
        for (int x : a) {
            if (b.contains(x)) sonuc.add(x);
        }
        return sonuc;
    }
}`,input:[]},
  'Genişlik öncelikli arama': {cat:'Algoritma',tag:'remove(0) → ArrayDeque',desc:'BFS kuyruğu ArrayList; remove(0) her çıkarmada bütün elemanları kaydırır.',src:`import java.util.*;

public class Graf {
    public static Map<Integer, Integer> mesafeler(Map<Integer, List<Integer>> komsular, int baslangic) {
        Map<Integer, Integer> mesafe = new HashMap<>();
        List<Integer> kuyruk = new ArrayList<>();
        mesafe.put(baslangic, 0);
        kuyruk.add(baslangic);
        while (!kuyruk.isEmpty()) {
            int dugum = kuyruk.remove(0);
            for (int k : komsular.getOrDefault(dugum, List.of())) {
                if (!mesafe.containsKey(k)) {
                    mesafe.put(k, mesafe.get(dugum) + 1);
                    kuyruk.add(k);
                }
            }
        }
        return mesafe;
    }
}`,input:[]},
  'CSV satırı üret': {cat:'Metin',tag:'String += → StringBuilder',desc:'Rapor metni döngüde += ile büyütülüyor; her tur metnin tamamını kopyalar.',src:`import java.util.*;

public class Rapor {
    public static String csv(List<String[]> satirlar) {
        String metin = "";
        for (String[] satir : satirlar) {
            metin += String.join(";", satir) + "\\n";
        }
        return metin;
    }
}`,input:[]},
  'Kelime sıklığı': {cat:'Sayım',tag:'frequency → HashMap.merge',desc:'Her kelime için bütün liste Collections.frequency ile yeniden sayılıyor.',src:`import java.util.*;

public class Siklik {
    public static Map<String, Integer> say(List<String> kelimeler) {
        Map<String, Integer> sonuc = new HashMap<>();
        for (String k : new HashSet<>(kelimeler)) {
            sonuc.put(k, Collections.frequency(kelimeler, k));
        }
        return sonuc;
    }
}`,input:[]},
  'Bağlı listede indeks': {cat:'Koleksiyon',tag:'LinkedList.get → for-each',desc:'LinkedList üzerinde get(i) her seferinde baştan yürür; döngü karesel sürer.',src:`import java.util.*;

public class Toplam {
    public static long topla(LinkedList<Integer> sayilar) {
        long toplam = 0;
        for (int i = 0; i < sayilar.size(); i++) {
            toplam += sayilar.get(i);
        }
        return toplam;
    }
}`,input:[]},
  'Hedef toplamlı çift': {cat:'Algoritma',tag:'iç içe döngü → HashMap',desc:'Her çift denenerek hedef toplam aranıyor (n² deneme).',src:`public class IkiToplam {
    public static int[] bul(int[] sayilar, int hedef) {
        for (int i = 0; i < sayilar.length; i++) {
            for (int j = i + 1; j < sayilar.length; j++) {
                if (sayilar[i] + sayilar[j] == hedef) return new int[]{i, j};
            }
        }
        return null;
    }
}`,input:[]}
};
