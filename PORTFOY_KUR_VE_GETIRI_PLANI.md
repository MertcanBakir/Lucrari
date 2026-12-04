# Portföyde işlem kuru, maliyet ve getiri planı

## Amaç

Yatırımlar ekranında ve Portföy Grafiği ekranında, portföy maliyetini ve kâr/zararı seçilen para birimine göre doğru göstermek. Her yeni alım ve satım, uygulamaya kaydedildiği andaki USD/TRY kuru ile ilişkilendirilir. Böylece TL ve USD sonuçları, varlık fiyatının yanı sıra kur değişimini de yansıtır.

Sonraki aşamada Portföy Değeri ve Kâr/Zarar grafiklerinin yanına, sermayeye göre yüzdelik kâr/zarar grafiği eklenecek. Önce para birimine göre doğru maliyet ve kâr/zarar altyapısı tamamlanmalıdır.

## Ürün kararları

- Yeni bir işlem uygulamaya kaydedildiğinde, `instrument_latest_prices` içindeki aktif `USDTRY` enstrümanının güncel kuru alınır. Kur ve fiyat zamanı işlemle birlikte saklanır.
- İşlem kaydedildikten sonra fiyat tablosundaki kur değişse de işlemin kayıtlı kuru değişmez.
- İşlem daha önce gerçekte yapılmış olsa bile uygulamaya eklendiği andaki kur kullanılır. Kullanıcı açıklamasına göre uygulamada geçmiş tarihli işlem oluşturma akışı istenmiyor; gerçek kodun bu varsayımla uyumu ayrıca doğrulanmalıdır.
- Kullanıcı eski ve hatalı işlemleri kendisi sileceğini belirtti. Eski işlemlere `market_benchmark_daily` kullanarak kur doldurma veya geçmiş veriyi tahmin etme kapsam dışıdır. Mevcut kayıtlar bu çalışma kapsamında kendiliğinden silinmez.
- Kur eksik, geçersiz veya güncel değilse yanlış değer üretilmemelidir. Yeni işlemde kullanıcıya açıklayıcı hata sunulması ve işleme kurun atomik bağlanması hedeflenir; güncellik eşiği ve hata davranışı mevcut veri sağlayıcı sözleşmesiyle doğrulanmalıdır.
- `portfolio_snapshots` içindeki snapshot gününün USD/TRY kuru korunur. Bu kur o günün portföy değerini dönüştürür; alış ve satış maliyetleri ise ilgili işlemlere kaydedilmiş kurlarla hesaplanır.

## İşlem tablosu ve kur

`portfolio_transactions` için önerilen alanlar:

| Alan | Açıklama |
| --- | --- |
| `usd_try_rate` | İşlem kaydı sırasında kullanılan 1 USD karşılığı TRY kuru. |
| `usd_try_rate_at` | Kullanılan kur fiyatının zamanı. |

Eski satırlarda bu alanlar boş kalabilir. Her yeni işlemde kur, güvenilir sunucu tarafında okunmalı ve işlemle aynı veritabanı transaction'ında kaydedilmelidir. Idempotent tekrar denemeleri mevcut işlemin kurunu değiştirmemeli; başarısız işlemler kısmi kayıt bırakmamalıdır.

## Hesaplama kuralları

- TRY cinsinden işlem tutarının USD karşılığı, işlem tutarı / işlem kuru ile bulunur.
- USD cinsinden işlem tutarının TRY karşılığı, işlem tutarı × işlem kuru ile bulunur.
- Her iki para biriminde ayrı hareketli ağırlıklı ortalama maliyet tutulur veya işlem geçmişinden türetilir. Farklı kurlarla yapılan birden fazla alış ayrı ayrı dönüştürülür.
- Kısmi satışta her iki para birimindeki kalan maliyet satılan miktarın toplam miktara oranı kadar azaltılır.
- Gerçekleşen kâr/zarar, satışın ilgili para birimindeki tutarı eksi satılan payın o para birimindeki maliyetidir. Satış tutarının dönüşümünde satış işlemine kaydedilen kur kullanılır.
- Açık pozisyonun güncel değeri, güncel varlık fiyatı ve gerektiğinde güncel kurla hesaplanır. Gerçekleşmemiş kâr/zarar = güncel değer − aynı para birimindeki kalan maliyet.
- Nakit, maliyet veya kâr/zarara dahil edilmez. Portföy değeri mevcut ürün kuralına göre nakit içerebilir.
- Eksik işlem kuru nedeniyle hesaplanamayan para birimi değerleri sıfır veya güncel kurla tahmin edilmez; uygun biçimde eksik gösterilir.

Örnek: 1.000 TL'lik alışta kur 20 ise maliyet 50 USD'dir. Varlık 1.200 TL'ye ulaştığında kur 30 ise değeri 40 USD, açık pozisyonun dolar bazında kâr/zararı −10 USD olur. Aynı gün satış yapılırsa satışın kaydedilen kuruna göre gerçekleşmiş sonuç hesaplanır.

## Uygulama kapsamı

1. Supabase işlem kaydı ve portföy okuma fonksiyonlarını iki para birimindeki kalan maliyet ile gerçekleşmiş kâr/zararı sağlayacak şekilde güncelle.
2. Portföy özeti, varlık kartı ve varlık detayında seçilen TRY/USD için maliyet, kâr/zarar ve ilgili mevcut yüzdeleri tutarlı göster. Günlük değişim ve portföy değeri semantiğini koru.
3. Snapshot oluşturma ve grafik sorgularını, yeni işlem kuru temelli TL/USD kâr/zararını destekleyecek şekilde güncelle. Piyasa filtresi, satılmış pozisyonlar ve tarihsel veri eksikliği dikkate alınmalı. Eski snapshot'larda hesaplanamayan noktalar tahmin edilmemeli.
4. Oturum izolasyonu, RLS, RPC yetkileri, idempotency, ters kayıt, nakit, çevrimdışı önbellek ve hata durumlarını koru. Migration ve istemci sürümleri arasındaki geçişi güvenli tasarla.
5. README'yi tamamlanan davranış ve sınırlamalarla senkronize et.

## Sonraki aşama: yüzde grafiği

Yatırımlar > Portföy Grafiği ekranına mevcut grafikler gibi ayrı bir yüzde görünümü eklenmesi isteniyor. TRY/USD, piyasa ve 1 hafta/1 ay/3 ay/6 ay/1 yıl/tümü filtreleri desteklenmeli. Dönem seçimi, günlük yüzde geçmişinin gösterilen aralığını belirler; kendiliğinden dönem başı getirisi anlamına gelmez.

**Henüz kararlaştırılmadı:** Yüzdenin yalnızca açık pozisyonların gerçekleşmemiş kâr/zararı / kalan maliyeti mi, yoksa satışlar dahil toplam kâr/zarar ve ayrıca tanımlanacak bir sermaye tabanı mı olacağı. Bu ürün kararı verilmeden formül kesinleştirilmemeli. Sıfır veya eksik payda için yüzde üretilmemelidir.

## Test ve kabul ölçütleri

- TRY ve USD cinsinden alışlar, farklı işlem kurları, birden çok alış, kısmi/tam satış ve ters kayıtlar iki para biriminde doğrulanır.
- Kur kaydı değişmeyen işlem, tekrarlanan istek, eksik/geçersiz/eski kur ve kullanıcının başka portföyüne erişememesi test edilir.
- Ekran özeti, varlık kartı/detayı ve grafik aynı örneklerde tutarlı sonuç gösterir; eksik veri, sıfır değer, boş portföy ve filtre değişimleri kapsanır.
- Eski kur bilgisi olmayan işlemler ve snapshot'lar için eksik sonuçlar yanlışlıkla sıfır veya tahmini değer olarak gösterilmez.
- `npm run typecheck`, `npm run lint`, ilgili Jest testleri ve Supabase migration/SQL testleri çalıştırılır. Yerel testler doğrulanmadan canlıya uygulama yapılmaz.

## Mevcut çalışma durumu — 4 Aralık 2026

Geliştirme **tamamlanmadı**. Portföy ekranı ve grafik yeni hesaplama yöntemine bağlı değildir. Canlı Supabase'e bu çalışma kapsamında migration uygulanmadı.

- `supabase/migrations/20261204130720_transaction_exchange_rate.sql`: İşlem kurunu yakalamaya yönelik taslak migration.
- `supabase/migrations/20261204131438_portfolio_currency_cost_basis.sql`: İki para biriminde işlem geçmişini hesaplamaya yönelik taslak fonksiyon; uygulama ve grafik entegrasyonu yok.
- `supabase/tests/transaction_exchange_rate_test.sql`: Test taslağı. İlk sürümünün kur yakalama kısmı yerel veritabanında geçti; sonradan eklenen maliyet/kâr testi henüz çalıştırılmadı.
- Bu taslaklar gözden geçirilip bütünleşik olarak test edilmeden uygulanmamalıdır. İlk migration kullanıcının yerel test veritabanına uygulanmış olabilir; yeniden çalışma sırasında yerel migration geçmişini kontrol et.
- Önceki TypeScript/lint/Jest sonuçları mevcut kodun temel kontrolleridir; eksik özelliğin doğrulanması anlamına gelmez.
