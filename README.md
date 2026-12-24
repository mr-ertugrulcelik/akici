# Akıcı — İngilizce kelime ve gramer

Türkçe konuşanlar için İngilizce öğrenme uygulaması (PWA). Derleme adımı yoktur:
statik dosyalardan oluşur, kurulduktan sonra çevrimdışı da çalışır.

- **Kelime:** Oxford 3000 listesindeki 2.991 kelime (A1–B2). Her kelimenin Türkçe
  karşılığı, IPA telaffuzu, örnek cümlesi ve cümle çevirisi, görseli (Twemoji)
  ve sesli okunuşu (cihazdaki Web Speech sesleri) vardır. Tekrarlar aralıklı
  tekrar (Leitner) sistemiyle planlanır.
- **Gramer:** *Essential Grammar in Use* kitabının 115 ünitesinin sırasını ve
  konularını izler. Anlatımlar Türkçedir, Türklerin özellikle zorlandığı noktaları
  ayrıca ele alır ve kitaptakilerden farklı, özgün örnekler ve alıştırmalar içerir.
- **Motivasyon:** günlük XP hedefi, seri (streak) ve seri dondurma hakkı,
  rozetler, günün kelimesi, günlük hatırlatıcı (bildirim veya takvim dosyası .ics).

## Yerelde çalıştırma

```bash
cd akici
python3 -m http.server 8765
# tarayıcıda: http://localhost:8765/
```

Service worker ve sesler yalnızca `localhost` veya HTTPS üzerinde çalışır.

## Yayına alma

Klasörün tamamını herhangi bir statik barındırma servisine yükleyin. Hepsi HTTPS
ve gzip/brotli sıkıştırmayı kendiliğinden sağlar:

- **Netlify:** klasörü app.netlify.com/drop sayfasına sürükleyin.
- **Vercel:** `npx vercel deploy --prod` (framework: "Other", build komutu yok).
- **GitHub Pages:** depoya gönderin, Settings → Pages → kök klasör.
- **Cloudflare Pages:** build komutu boş, çıktı klasörü `/`.

Tüm yollar göreli olduğu için uygulama bir alt klasörden de sunulabilir.

**Her yayında:** `sw.js` içindeki `VERSION` değerini artırın (veya
`python3 tools/build_data.py` çalıştırın). Böylece kullanıcıların önbelleği
yenilenir ve uygulama içinde "Yeni sürüm hazır" bildirimi çıkar.

## İçeriği güncelleme

| Dosya | İçerik |
|---|---|
| `data/words/w1..w6.json` | Kelime kaynakları |
| `data/grammar/g1..g3.json` | Gramer üniteleri |
| `tools/validate_words.py`, `tools/validate_grammar.py` | Şema ve içerik kontrolleri |
| `tools/build_data.py` | Kaynakları `data/words.json` ve `data/grammar.json` olarak birleştirir |

```bash
python3 tools/validate_words.py data/words/w1.json   # her dosya için
python3 tools/validate_grammar.py data/grammar/g1.json
python3 tools/build_data.py
```

## Test

`tools/qa/smoke.py` ve `tools/qa/perf.py` dosyaları Playwright ile sistemdeki
Chrome'u kullanır (`pip install playwright`). Sunucu 8765 portunda açıkken çalıştırın.

## Veri ve gizlilik

Tüm ilerleme verisi yalnızca cihazda, tarayıcının `localStorage` alanında tutulur
(anahtar: `akici:v1`). Hesap ya da sunucu yoktur. Profil → Verilerim bölümünden
veriler dışa aktarılabilir, içe aktarılabilir veya silinebilir.
Görseller jsDelivr CDN üzerinden gelen Twemoji (CC-BY 4.0) dosyalarıdır.

## Telif notu

Kelime listesi Oxford 3000'deki başlık kelimelerden ve seviye bilgisinden
oluşur. Gramer bölümü yalnızca kitabın konu sırasını izler. Anlatımlar, örnek
cümleler ve alıştırmalar uygulamaya özgüdür.
