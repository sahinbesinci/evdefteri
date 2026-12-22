# Ev Defteri

Eşlerin günlük planlarını ve ev yaşamını tek yerde, gerektiği kadar paylaşarak yönetmesine yardımcı olan mobil ve web uygulaması.

## Ürün hedefi

Kişisel planlar ile ortak ev işlerini birbirine karıştırmadan yönetmek: Her kayıt kişisel veya ortak olabilir; ortak kayıtlar iki kullanıcı tarafından görülebilir ve güncellenebilir.

## Hedef kullanıcılar

- Birlikte yaşayan iki kişi (ilk kullanım senaryosu: eşler)
- İleride, ihtiyaç olursa diğer ev halkı üyeleri

## İlk sürüm kapsamı

1. **Takvim ve görevler:** Kişisel/ortak etkinlikler, yapılacaklar, sorumlu kişi ve hatırlatma.
2. **Ev işleri:** Tekrarlayan işler, atama ve tamamlanma durumu.
3. **Alışveriş listesi:** Ortak listeye ürün ekleme ve alınanları işaretleme.
4. **Yemek ve stok:** Haftalık yemek planı ve temel mutfak stok listesi.
5. **Bütçe ve faturalar:** Gider/fatura kaydı, ödeme tarihi ve durumu.
6. **Notlar:** Kişisel veya ortak notlar.

İlk sürümde özelliklerin hepsini aynı anda geliştirmek yerine, ortak görevler ve alışveriş listesiyle başlayıp kullanım geri bildirimine göre genişletmek önerilir.

## Ürün ilkeleri

- Kişisel içerik varsayılan olarak kişisel kalır; paylaşım açıkça seçilir.
- Paylaşılan içerikte kimin neyi görebildiği anlaşılır olmalıdır.
- Günlük kullanım hızlı ve sade olmalıdır.
- Özel bilgiler, özellikle bütçe ve kişisel notlar, gereksiz yere paylaşılmamalıdır.

## Nasıl başlayacağız?

1. **Kullanıcı akışlarını belirle:** Örneğin ortak alışveriş listesi oluşturma, ev işi atama ve hatırlatıcı ekleme.
2. **MVP'yi daralt:** İlk doğrulanacak temel kullanım olarak görevler/ev işleri ve alışveriş listesini seç.
3. **Ekran taslağı çıkar:** Ana sayfa, takvim/görevler, alışveriş listesi ve paylaşım ayarlarını kabaca çiz.
4. **Veri ve paylaşım kurallarını netleştir:** Kişisel/ortak ayrımı, davet, erişim ve hesap güvenliği.
5. **Teknoloji ve mimari:** React/Vite arayüzü, tek Node API ve Neon Postgres veritabanı.
6. **Dağıtım:** GitHub'a push ve Vercel'in otomatik Preview/Production dağıtımları.

## Henüz karara bağlanmamış konular

- İlk sürümde kullanıcılar e-posta, telefon veya davet bağlantısıyla mı eşleşecek?
- Bütçe ve faturalar ilk sürümde mi olacak, yoksa sonraki aşamaya mı kalacak?
- Hatırlatmalar yalnızca uygulama içi mi, web/mobil bildirimleri de olacak mı?
- Veriler çevrimdışıyken görüntülenip düzenlenebilecek mi?
- Paylaşılan ev alanına sonradan başka üyeler eklenebilecek mi?

## Proje notları

Ürün kararları, ekran taslakları ve geliştirme notları bu klasörde tutulacaktır. Önemli kararlar netleştikçe bu belge güncellenecektir.

## Çalıştırma

```sh
npm install
npx vercel link
npx vercel env pull .env.local --environment development
npm run dev
```

`npm run dev`, web arayüzünü ve API sunucusunu birlikte başlatır. Geliştirme API'si `.env.local` içindeki `DATABASE_URL` üzerinden Neon'a bağlanır. Üretim arayüzü derlemesi için `npm run build`, API testleri için `npm test` komutunu kullanın. Node.js 22.12 veya üzeri gereklidir.

## Mevcut MVP altyapısı

Arayüz duyarlı genel bakış, görev ve alışveriş listesi ekranlarını içerir. Görevler ve ürünler eklenebilir, tamamlandı/alındı olarak işaretlenebilir. Web arayüzü ve Vercel Function aynı `server/api.js` API handler'ını kullanır; veri Neon Postgres'te kalıcı saklanır ve tablolar ilk API isteğinde hazırlanır. `DATABASE_URL` değerini Vercel'in Neon entegrasyonu sağlar.

Üst çubuktaki **◐ Görünüm** düğmesiyle Açık/Koyu/Sistem modu ve 12 renk seçeneğinden biri seçilir. Tercih yalnızca o tarayıcıda (`localStorage`) saklanır; veritabanına yazılmaz. Renkler `src/styles.css` içindeki tek bir `--accent` değerinden türetilir. Yeni renk eklerken `src/theme.ts`, `src/styles.css` ve `index.html` içindeki listeyi birlikte güncelleyin; `npm test` bu üçünün uyumunu denetler.

## GitHub ve Vercel

1. Projeyi GitHub'da **private** bir depoya gönderin.
2. Vercel'de **New Project → Import Git Repository** ile bu depoyu bağlayın.
3. Vercel Marketplace'ten Neon Postgres'i projeye bağlayın; `DATABASE_URL` değerini Production, Preview ve Development ortamlarına ekleyin.
4. `main` dalına her push Production, pull request'ler Preview dağıtımı oluşturur.
5. Yerel geliştirme için `npx vercel link` ve `npx vercel env pull .env.local --environment development` komutlarını kullanın.

## Google ile giriş

Uygulama ve API yalnızca izin listesindeki Google hesaplarına açıktır. Tarayıcı, Google'ın resmi "Google ile giriş yap" düğmesinden imzalı bir kimlik bileti (ID token) alır. Sunucu bileti Google'ın açık anahtarlarıyla doğrular; imza, `aud` (client ID), `iss`, süre ve doğrulanmış e-posta kontrollerinden sonra e-postayı `ALLOWED_EMAILS` listesinde arar. Başarılı girişte 30 gün geçerli, HMAC ile imzalı, `HttpOnly` + `SameSite=Lax` (HTTPS'te `Secure`) bir oturum çerezi yazılır. Görev ve alışveriş uç noktaları oturum ister. Ayarlar eksikse bu uç noktalar 503 döner (kapalı kalır). Bir e-posta listeden çıkarılırsa mevcut oturumu da geçersiz olur.

Gerekli sunucu değişkenleri (Vercel → Settings → Environment Variables; `VITE_` öneki kullanmayın):

- `GOOGLE_CLIENT_ID`: Google Cloud Console'daki Web OAuth istemcisinin client ID'si (gizli değildir). Client secret **kullanılmaz**; hiçbir yere eklemeyin.
- `ALLOWED_EMAILS`: Virgülle ayrılmış izinli Gmail adresleri, örn. `ben@gmail.com,esim@gmail.com`.
- `SESSION_SECRET`: En az 32 karakterlik rastgele gizli değer (örn. `openssl rand -hex 32`). Değiştirmek tüm oturumları kapatır.

Google Cloud Console'da OAuth istemcisinin **Authorized JavaScript origins** listesine uygulama adreslerini (örn. `https://evdefteri-besinci.vercel.app`, `https://evdefteri.vercel.app`) ve yerel geliştirme için `http://localhost:5173` ekleyin. Redirect URI gerekmez. OAuth onay ekranı "Testing" modundaysa giriş yapacak hesapları **Test users** listesine ekleyin. Yerelde aynı değişkenleri `.env.local` dosyasına koyup uygulamayı `http://localhost:5173` adresinden açın.

Şu an tek bir ortak ev alanı vardır; izinli tüm hesaplar aynı verileri görür.

## Ev halkı ve görev atama

Ev halkı `ALLOWED_EMAILS` listesidir; giriş yapan kişinin adı ve Google fotoğrafı `household_members` tablosuna kaydedilir ve avatarlarda kullanılır. Görev eklerken sorumlu kişi seçilir (varsayılan: kendiniz). Kendinize eklediğiniz görev doğrudan aktiftir; başkasına atanan görev **onay bekler** ve yalnızca atanan kişi kabul veya reddedebilir. Yalnızca kabul edilmiş görevler tamamlanabilir. Reddedilen görevi ekleyen kişi "Kendime al" ile üstlenebilir; yeniden atama onay durumunu baştan hesaplar. Veritabanında `tasks.owner` sorumlu kişiyi, `created_by` ekleyeni, `approval` (`pending`/`accepted`/`declined`) onay durumunu tutar.

Görevlerin isteğe bağlı son tarihi (`due_date`) ve notu (`notes`) vardır; eklenme ve tamamlanma zamanı (`created_at`, `completed_at`) gösterilir. Görev başlığına tıklayınca açılan pencereden başlık, not, tarih ve sorumlu değiştirilebilir veya görev (onaylı adımla) silinebilir; bunu yalnızca ekleyen veya sorumlu yapabilir. Görevler sayfası durum (Yapılacak / Onay-Red / Tamamlanan / Tümü), kişi ve metin araması ile filtrelenir; açık görevler Gecikmiş, Bugün, Yarın, Bu hafta, Daha sonra ve Tarihsiz olarak gruplanır. Eski sürümden kalan `due` metin sütunu yalnızca geçiş için tutulur.

## Bildirimler ve telefona yükleme

Uygulama bir PWA'dır (`public/manifest.webmanifest`, `public/sw.js`): telefonda ana ekrana eklenebilir. Bildirimler standart **Web Push** ile gönderilir; ek servis gerekmez. Şifreleme (RFC 8291, aes128gcm) ve VAPID imzası (RFC 8292) `server/push.js` içinde Node'un yerleşik kripto modülüyle yapılır ve RFC test vektörüyle test edilir.

Bildirim gönderilen olaylar: size görev atanması, atadığınız görevin kabul/reddedilmesi ve eklediğiniz görevin başkası tarafından tamamlanması. Kendi işlemleriniz için bildirim gelmez. Bildirim hatası görevi etkilemez; geçersizleşen abonelikler (404/410) otomatik silinir. Abonelikler `push_subscriptions` tablosunda tutulur ve yalnızca bilinen push servislerinin (Google, Mozilla, Apple, Microsoft) HTTPS adresleri kabul edilir.

Kurulum: `npm run vapid` ile anahtar çifti üretin; `VAPID_PUBLIC_KEY` ve `VAPID_PRIVATE_KEY` (Secret) değerlerini Vercel'e ekleyip yeniden dağıtın. İsteğe bağlı `VAPID_SUBJECT` verilmezse `ALLOWED_EMAILS` içindeki ilk adres kullanılır. Anahtar çiftini değiştirmek mevcut abonelikleri geçersiz kılar; cihazlarda bildirimleri yeniden açmak gerekir.

Kullanım: üst çubuktaki **♡** düğmesinden "Bu cihazda bildirimleri aç" ve "Test bildirimi gönder". iPhone/iPad'de (iOS 16.4+) bildirimler yalnızca Safari'de **Paylaş → Ana Ekrana Ekle** ile eklenen uygulamada çalışır. Uygulama açıkken gelen bildirim veya uygulamaya geri dönülmesi verileri yeniler.

Bazı ağlarda veya kurum politikalarında tarayıcı kendi push servisine (ör. Edge → Microsoft, Chrome → Google) bağlanamaz; abonelik `AbortError` ile başarısız olur ve sunucu kaydında "kayıtlı cihaz yok" görünür. Bu durumda panel **uygulama içi bildirim** moduna geçer: uygulama açık bir sekmedeyken 30 saniyede bir ve sekmeye dönüldüğünde veriyi yeniler, size yönelik değişiklikleri (`src/activity.ts`) ekranda ve izin varsa masaüstü bildirimi olarak gösterir. Bu mod tarayıcının push servisini kullanmaz ve sekme kapalıyken çalışmaz. Sunucu her gönderim için `Bildirim: kub*** → 201` biçiminde kısaltılmış bir kayıt yazar.

## Canlı güncelleme

Sayfa açıkken uygulama 5 saniyede bir (sekme arka plandayken 30 saniyede bir, sekmeye dönünce hemen) `GET /api/version` ile verinin parmak izini (görevler, alışveriş ve ev halkı satırlarının md5 özeti) sorar; parmak izi değiştiğinde veriyi sessizce yeniden yükler. Vercel Functions ve kurumsal proxy'ler uzun süreli bağlantılara (WebSocket/SSE) uygun olmadığından kısa yoklama tercih edildi. Bir yanıt proxy tarafından bozulursa (ör. JSON yerine HTML) uygulama listeyi yeniler ve silme işleminin gerçekten tamamlanıp tamamlanmadığını kontrol eder.
