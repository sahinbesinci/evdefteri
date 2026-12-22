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

Uygulama ve API yalnızca izin listesindeki Google hesaplarına açıktır. Tarayıcı, Google'ın resmi "Google ile giriş yap" düğmesinden imzalı bir kimlik bileti (ID token) alır. Sunucu bileti Google'ın açık anahtarlarıyla doğrular; imza, `aud` (client ID), `iss`, süre ve doğrulanmış e-posta kontrollerinden sonra e-postayı `ALLOWED_EMAILS` listesinde arar. Başarılı girişte 30 gün geçerli, HMAC ile imzalı, `HttpOnly` + `SameSite=Lax` (HTTPS'te `Secure`) bir oturum çerezi yazılır. Görev, alışveriş ve SQL editörü uç noktaları oturum ister. Ayarlar eksikse bu uç noktalar 503 döner (kapalı kalır). Bir e-posta listeden çıkarılırsa mevcut oturumu da geçersiz olur.

Gerekli sunucu değişkenleri (Vercel → Settings → Environment Variables; `VITE_` öneki kullanmayın):

- `GOOGLE_CLIENT_ID`: Google Cloud Console'daki Web OAuth istemcisinin client ID'si (gizli değildir). Client secret **kullanılmaz**; hiçbir yere eklemeyin.
- `ALLOWED_EMAILS`: Virgülle ayrılmış izinli Gmail adresleri, örn. `ben@gmail.com,esim@gmail.com`.
- `SESSION_SECRET`: En az 32 karakterlik rastgele gizli değer (örn. `openssl rand -hex 32`). Değiştirmek tüm oturumları kapatır.

Google Cloud Console'da OAuth istemcisinin **Authorized JavaScript origins** listesine uygulama adreslerini (örn. `https://evdefteri-besinci.vercel.app`, `https://evdefteri.vercel.app`) ve yerel geliştirme için `http://localhost:5173` ekleyin. Redirect URI gerekmez. OAuth onay ekranı "Testing" modundaysa giriş yapacak hesapları **Test users** listesine ekleyin. Yerelde aynı değişkenleri `.env.local` dosyasına koyup uygulamayı `http://localhost:5173` adresinden açın.

Şu an tek bir ortak ev alanı vardır; izinli tüm hesaplar aynı verileri görür.

## Ev halkı ve görev atama

Ev halkı `ALLOWED_EMAILS` listesidir; giriş yapan kişinin adı ve Google fotoğrafı `household_members` tablosuna kaydedilir ve avatarlarda kullanılır. Görev eklerken sorumlu kişi seçilir (varsayılan: kendiniz). Kendinize eklediğiniz görev doğrudan aktiftir; başkasına atanan görev **onay bekler** ve yalnızca atanan kişi kabul veya reddedebilir. Yalnızca kabul edilmiş görevler tamamlanabilir. Reddedilen görevi ekleyen kişi "Kendime al" ile üstlenebilir; yeniden atama onay durumunu baştan hesaplar. Veritabanında `tasks.owner` sorumlu kişiyi, `created_by` ekleyeni, `approval` (`pending`/`accepted`/`declined`) onay durumunu tutar.

## SQL editörü (yönetici)

Menüden **SQL Editörü** veya `/#sql` adresini açın. Önce Vercel Project Settings → Environment Variables bölümünde **yalnızca sunucu tarafı** `SQL_ADMIN_TOKEN` tanımlayıp yeniden dağıtın. En az 32, en fazla 256 karakterlik rastgele bir anahtar kullanın; `VITE_` öneki kullanmayın. Anahtarı Git'e veya sohbete koymayın. Tanımlı değilse editör API'si kapalıdır.

Yerelde aynı değişkeni Git dışında tutulan `.env.local` dosyasına ekleyin. Editör anahtarı yalnızca sayfa belleğinde tutulur; sayfadan ayrılınca temizlenir. Sorgular ve sonuçlar tarayıcı depolamasına kaydedilmez. İşiniz bittiğinde **Anahtarı ve sonuçları temizle** düğmesini kullanın. Anahtarı yenilemek için sunucu değişkenini değiştirip yeniden dağıtın.

Yalnızca tek bir `SELECT` veya `WITH` sorgusu desteklenir. Sorgu içindeki noktalı virgüller (metin sabitleri dahil) kabul edilmez; sonda bir noktalı virgül kullanılabilir. Sunucu sorguyu PostgreSQL'in **read-only transaction** modunda, 5 saniyelik sorgu ve 1 saniyelik kilit bekleme sınırıyla çalıştırır. Sonuç en fazla 200 satır ve 512 KB olabilir; uzun hücreler ekranda 1000 karakterde kısaltılır. INSERT/UPDATE/DELETE/DDL işlemleri desteklenmez.

Editör, Google ile giriş yapılmış bir oturuma ek olarak bu anahtarı ister. Bu araç ağ filtrelerini aşmaz. Henüz canlı veritabanında sorgu doğrulaması yapılmadı; yerel testlerde Neon HTTP yanıtları simüle edilir.
