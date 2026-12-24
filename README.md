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

## Yayın (otomatik)

Canlı adres: **https://mr-ertugrulcelik.github.io/akici/**

`main` dalına yapılan her `git push`, GitHub Actions'taki `.github/workflows/deploy.yml` iş akışını çalıştırır. İş akışı sırasıyla şunları yapar:

1. Tüm kelime ve gramer dosyalarını doğrular.
2. `tools/build_data.py` ile veriyi derler ve service worker sürümünü damgalar.
3. Siteyi GitHub Pages'e yayınlar.

Bu işlem 1–2 dakika sürer. Telefona kurulmuş uygulama yeni sürümü arka planda kendiliğinden alır.

```bash
python3 tools/build_data.py      # yerelde derle ve test et
git add -A && git commit -m "…" && git push
```

İleride kendi alan adını bağlamak için:

1. GitHub'da Settings → Pages → Custom domain bölümüne alan adını yaz.
2. Alan adını aldığın firmanın DNS panelinde kayıt ekle:
   - www için GitHub kullanıcı adının `github.io` adresine (`mr-ertugrulcelik.github.io`) bir CNAME kaydı ekle.
   - Kök alan adı için GitHub'ın dört A kaydını ekle: `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`.

## İçeriği güncelleme

| Dosya | İçerik |
|---|---|
| `data/words/w1..w6.json` | Kelime kaynakları |
| `data/grammar/g1..g3.json` | Gramer üniteleri |
| `tools/validate_words.py`, `tools/validate_grammar.py` | Şema ve içerik kontrolleri |
| `tools/build_data.py` | Kaynakları `data/words.json` ve `data/grammar.json` olarak birleştirir |

```bash
python3 tools/validate_words.py data/words/w1.json tools/chunks/chunk1.json   # w1..w6
python3 tools/validate_grammar.py data/grammar/g1.json 1 36                   # g2: 37 73, g3: 74 115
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
