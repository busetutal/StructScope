// StructScope GitHub Action / CLI örneği: bilerek yavaş yazılmış Java kalıpları.
import java.util.*;

public class YavasKod {
    private final List<String> yasakliKodlar = new ArrayList<>();

    // Her sipariş için kullanıcı listesi baştan aranıyor ve yasaklı kod listesi taranıyor.
    public List<Siparis> zenginlestir(List<Siparis> siparisler, List<Kullanici> kullanicilar) {
        List<Siparis> sonuc = new ArrayList<>();
        for (Siparis s : siparisler) {
            Kullanici k = kullanicilar.stream().filter(u -> u.getId() == s.getKullaniciId()).findFirst().orElse(null);
            if (k != null && !yasakliKodlar.contains(s.getKod())) sonuc.add(s);
        }
        return sonuc;
    }

    // BFS kuyruğu ArrayList: remove(0) her seferinde bütün elemanları kaydırır.
    public int ulasilabilir(Map<Integer, List<Integer>> komsular, int baslangic) {
        List<Integer> kuyruk = new ArrayList<>();
        Set<Integer> gorulen = new HashSet<>();
        kuyruk.add(baslangic);
        gorulen.add(baslangic);
        while (!kuyruk.isEmpty()) {
            int dugum = kuyruk.remove(0);
            for (int k : komsular.getOrDefault(dugum, List.of())) {
                if (gorulen.add(k)) kuyruk.add(k);
            }
        }
        return gorulen.size();
    }

    // Döngüde String += her turda metnin tamamını kopyalar.
    public String rapor(List<String> satirlar) {
        String metin = "";
        for (String satir : satirlar) {
            metin += satir + "\n";
        }
        return metin;
    }

    record Siparis(int id, int kullaniciId, String kod) {
        int getKullaniciId() { return kullaniciId; }
        String getKod() { return kod; }
    }

    record Kullanici(int id, String ad) {
        int getId() { return id; }
    }
}
