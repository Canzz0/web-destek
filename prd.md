# PRD: Web Destek İş Takip Panosu

## Problem

Web Destek bugün yalnızca canlı uzaktan yardım yapıyor: müşteri kod alır, personel bağlanır, oturum biter. Oturumdan sonra geriye sadece sunucudaki bir `audit.log` dosyası kalıyor. Firmanın destek ekibi şu sorunları yaşıyor:

- Bir müşterinin sorunu tek oturumda çözülmezse işi takip edecek bir yer yok. Kim ilgileniyor, hangi aşamada, daha önce bu müşteriye bağlanıldı mı, bilinmiyor.
- Uygulamalarında çıkan hatalar (API hataları, ileride Glitchback'ten gelen hatalar ve müşteri talepleri) ayrı yerlerde duruyor ve iş listesine dönüşmüyor. Aynı hata yüzlerce kez gelirse yüzlerce ayrı kayıt oluyor.
- Denetim kaydı tek bir düz dosyada; "şu personel bu ay kaç oturum yaptı, şu müşteriye kim bağlandı" gibi sorular cevaplanamıyor. Dosya büyüdükçe okunamaz hale geliyor.
- Firmalar müşteri verisinin kendi sunucularından çıkmamasını istiyor. Merkezi bir SaaS ürünü bu yüzden seçenek değil.

## Çözüm

Web Destek, firmanın kendi Docker kurulumunda çalışan, Trello benzeri bir iş takip panosuna dönüşür:

- Pano, bugünkü destek paneli gibi firmanın kendi yönetim paneline `panel.js` ile gömülür ve aynı staff-token ile açılır. Ayrı giriş ekranı ve şifre yoktur; personeli firmanın kendi sistemi tanır.
- Panoda 4 sabit sütun vardır: **Yeni, Yapılıyor, Bekliyor, Çözüldü**. Kartlar sürüklenerek taşınır, personele atanır, yorumlanır.
- Kartları şirket içi personel elle açar ya da firmanın backend'i hataları bir API ucuna gönderir. Aynı hata tek kartta toplanır, tekrar sayısı artar. Çözülmüş bir hata tekrar gelirse kart yeniden açılır. Glitchback (hatalar ve müşteri talepleri) son aşamada bu uca bağlanır.
- Karttan müşteri ekranına bağlanılabilir: "Bağlan" düğmesi bugünkü 6 haneli kod kutusunu açar, açılan oturum karta bağlanır.
- Veriler firmanın seçtiği veritabanında (PostgreSQL, MySQL veya MSSQL; varsayılan compose içindeki Postgres) tutulur. Oturumların adım adım detayı firmanın seçtiği S3 uyumlu depoya ya da yerel diske JSON Lines dosyası olarak yazılır.
- Hiçbir veri bizim sunucularımızdan geçmez. Satıcı ekibi (biz) destek vermek için erişim isterse, firma kendi backend'inden bize süreli bir staff-token verir.

## Kullanıcı Hikayeleri

**Kurulum (firmanın sistem yöneticisi)**

1. Bir sistem yöneticisi olarak, `docker compose up -d` ile veritabanı dahil her şeyin ayağa kalkmasını istiyorum, böylece ayrıca veritabanı kurmak zorunda kalmam.
2. Bir sistem yöneticisi olarak, kurulum sihirbazında hazır Postgres yerine kendi PostgreSQL, MySQL ya da MSSQL sunucumu seçebilmek istiyorum, böylece şirketin mevcut veritabanı altyapısını kullanırım.
3. Bir sistem yöneticisi olarak, sihirbazın girdiğim veritabanı bağlantısını kaydetmeden önce denemesini istiyorum, böylece yanlış bilgiyle kurulum bitmez.
4. Bir sistem yöneticisi olarak, sihirbazda oturum detaylarının gideceği S3 uyumlu depoyu (AWS S3, Cloudflare R2, MinIO) girebilmek istiyorum, böylece kayıtlar kendi depolama alanımda durur.
5. Bir sistem yöneticisi olarak, depo bilgisi girmezsem detayların yerel diske yazılmasını istiyorum, böylece küçük kurulumlarda ek servis gerekmez.
6. Bir sistem yöneticisi olarak, imajı güncellediğimde tablo değişikliklerinin açılışta kendiliğinden uygulanmasını istiyorum, böylece elle SQL çalıştırmam.
7. Bir sistem yöneticisi olarak, varsayılan Postgres'in dışarıya port açmamasını ve verisinin kalıcı bir volume'da durmasını istiyorum, böylece veritabanı internetten erişilemez ve yeniden başlatmada kaybolmaz.
8. Bir sistem yöneticisi olarak, varsayılan Postgres'in düzenli `pg_dump` yedeğinin alınmasını istiyorum, böylece veri kaybında geri dönebilirim.
9. Bir sistem yöneticisi olarak, veritabanı ve depo ayarlarını ortam değişkenleriyle de verebilmek istiyorum, böylece sihirbazı atlayıp otomatik kurulum yapabilirim.
10. Bir sistem yöneticisi olarak, migration başarısız olursa sunucunun açılmamasını ve logda açık bir hata görmeyi istiyorum, böylece yarım kalmış bir şemayla çalışılmaz.

**Firmanın yazılımcısı (entegrasyon)**

11. Bir firma yazılımcısı olarak, panoyu bugünkü destek paneli gibi tek bir script etiketiyle yönetim panelime gömebilmek istiyorum, böylece ayrı bir uygulama yayınlamam gerekmez.
12. Bir firma yazılımcısı olarak, staff-token isteğine personelin görünen adını da ekleyebilmek istiyorum, böylece panoda id yerine isim görünür.
13. Bir firma yazılımcısı olarak, backend'imde yakaladığım API hatalarını tek bir uca STAFF_SECRET ile gönderebilmek istiyorum, böylece hatalar kendiliğinden karta dönüşür.
14. Bir firma yazılımcısı olarak, hataya kendi `fingerprint` değerimi verebilmek istiyorum, böylece hangi hataların aynı sayılacağına ben karar veririm.
15. Bir firma yazılımcısı olarak, fingerprint vermezsem sistemin kaynak, tür ve başlıktan kendisi üretmesini istiyorum, böylece basit entegrasyonda ekstra iş yapmam.
16. Bir firma yazılımcısı olarak, hata ucunun yanıtında kartın numarasını ve yeni mi yoksa var olan kart mı olduğunu görmek istiyorum, böylece kendi loglarımla eşleştirebilirim.
17. Bir firma yazılımcısı olarak, kurulum rehberinde hata ucu için curl, Node.js, PHP ve .NET örnekleri görmek istiyorum, böylece entegrasyonu hızlı yaparım.

**Destek personeli (pano)**

18. Bir destek personeli olarak, panoda bütün kartları dört sütunda görmek istiyorum, böylece işlerin durumunu tek bakışta anlarım.
19. Bir destek personeli olarak, yeni bir kartı başlık ve açıklamayla elle açabilmek istiyorum, böylece telefonla gelen bir sorunu kayda alırım.
20. Bir destek personeli olarak, kartı sürükleyerek başka bir sütuna taşıyabilmek istiyorum, böylece durumunu güncellerim.
21. Bir destek personeli olarak, kartı kendime ya da başka bir personele atayabilmek istiyorum, böylece işin sahibi belli olur.
22. Bir destek personeli olarak, atama listesinde panoya en az bir kez girmiş aktif personeli görmek istiyorum, böylece ayrı bir kullanıcı listesi tutmam gerekmez.
23. Bir destek personeli olarak, sadece bana atanan kartları süzebilmek istiyorum, böylece kendi işlerime odaklanırım.
24. Bir destek personeli olarak, kartta müşteri bilgisini (ad, müşteri no, telefon gibi serbest metin) girebilmek istiyorum, böylece kimin sorunu olduğu bilinir.
25. Bir destek personeli olarak, karta yorum yazabilmek ve yorumları yazan kişi ve zamanla görmek istiyorum, böylece ekip içinde not paylaşırız.
26. Bir destek personeli olarak, hata kartlarında tekrar sayısını, ilk ve son görülme zamanını ve son gelen hata detayını görmek istiyorum, böylece hatanın ne kadar yaygın olduğunu anlarım.
27. Bir destek personeli olarak, kartın kaynağını (elle, API, Glitchback) ve türünü (görev, hata, müşteri talebi) görmek istiyorum, böylece öncelik vermem kolaylaşır.
28. Bir destek personeli olarak, kartta "Bağlan" düğmesine basıp müşterinin söylediği 6 haneli kodu girerek müşterinin ekranına bağlanmak istiyorum, böylece pano ile canlı destek arasında geçiş yapmam gerekmez.
29. Bir destek personeli olarak, karttan açtığım oturumun o karta bağlanmasını istiyorum, böylece kartta bu müşteriyle yapılan bütün oturumları görürüm.
30. Bir destek personeli olarak, kartta her oturumun kim tarafından, ne zaman, ne kadar sürdüğünü görmek ve adım adım detayını açabilmek istiyorum, böylece daha önce ne yapıldığını bilirim.
31. Bir destek personeli olarak, başka bir personel kartı değiştirdiğinde panonun kısa sürede kendiliğinden güncellenmesini istiyorum, böylece eski bilgiyle çalışmam.
32. Bir destek personeli olarak, panoda karttan bağımsız olarak bugünkü gibi sadece kodla da bağlanabilmek istiyorum, böylece kart açmaya gerek olmayan hızlı yardımlarda zaman kaybetmem.

**Yönetici / denetim**

33. Bir destek yöneticisi olarak, işten ayrılan bir personeli pasif yapabilmek istiyorum, böylece atama listesinde görünmez ama geçmiş kayıtları kalır.
34. Bir destek yöneticisi olarak, bütün oturumları personel, müşteri ve tarih aralığına göre listeleyebilmek istiyorum, böylece denetim sorularını cevaplarım.
35. Bir destek yöneticisi olarak, bir oturumun adım adım detayını (sayfa, tıklama, yazma, sayfa geçişi) süreli bir bağlantıyla açabilmek istiyorum, böylece detay dosyaları herkese açık durmaz.
36. Bir destek yöneticisi olarak, gizli alanların (şifre, kart no, 10+ rakamlı değerler, `data-destek-gizle`) detayda bugünkü gibi `[gizli]` olarak durmasını istiyorum, böylece KVKK riskini azaltırım.
37. Bir destek yöneticisi olarak, sunucu oturum sırasında çökse bile o oturumun detayının kaybolmamasını istiyorum, böylece denetim izi eksik kalmaz.

**Satıcı ekibi (biz)**

38. Bir satıcı destek mühendisi olarak, firmanın bana kendi backend'inden süreli bir staff-token vermesiyle panoya girebilmek istiyorum, böylece firmanın verisi bizim sistemimize hiç gelmeden yardım ederim.
39. Bir satıcı destek mühendisi olarak, token süresi dolunca erişimimin kendiliğinden bitmesini istiyorum, böylece firmanın erişimi elle geri alması gerekmez.

## Uygulama Kararları

**Genel**

- Merkezi bir sunucu yoktur. Her şey firmanın kendi Docker kurulumunda, tek imajda çalışır. İmaj adı ve yayın akışı değişmez.
- Kod bugünkü gibi düz JavaScript (Node.js) kalır, esbuild ile paketlenir. TypeScript'e geçilmez; TypeORM entity'leri `EntitySchema` ile tanımlanır.
- Gerçek zamanlı pano güncellemesi ilk sürümde birkaç saniyede bir yoklama (polling) ile yapılır. WebSocket bugünkü canlı destek akışında kalır.

**Modüller**

1. **Veritabanı modülü:** TypeORM bağlantısını kurar, seçilen veritabanının migration klasörünü çalıştırır ve entity'leri dışa verir. Arayüzü: `connect(dbConfig)` ve `testConnection(dbConfig)`. Her veritabanı (postgres, mysql, mssql) için ayrı migration klasörü vardır. `synchronize` her zaman kapalıdır; migration'lar açılışta otomatik çalışır, başarısız olursa sunucu açılmaz. Productionda tablolar yalnızca yeni migration ile değişir.
2. **Personel modülü:** `upsertFromToken(staffId, name)` ve `setActive(staffId, active)`, `listActive()`. Staff-token verildiğinde personeli ekler ya da adını ve son görülme zamanını günceller. Şifre ya da rol tutmaz.
3. **Kart modülü (derin modül):** Panonun bütün iş kuralları burada toplanır. Arayüz: `create`, `update` (başlık, açıklama, müşteri bilgisi), `move(cardId, status, position)`, `assign(cardId, staffId)`, `addComment`, `list(filter)`, `get(cardId)` ve `ingest(payload)`. `ingest` kuralları:
   - Fingerprint verilmişse o kullanılır; yoksa kaynak + tür + başlıktan SHA-256 ile üretilir.
   - Aynı fingerprint'li kart varsa tekrar sayısı artar, son görülme zamanı ve son detay güncellenir; yoksa Yeni sütununda kart açılır.
   - Kart Çözüldü'deyse Yeni'ye geri alınır ve otomatik bir yorumla "tekrar oluştu" diye işaretlenir.
4. **Oturum kaydı modülü:** Bugünkü `audit.log` yerine geçer. Arayüz: `start(session)`, `step(sessionId, event)`, `end(sessionId, endedBy)`, `list(filter)`, `detailUrl(sessionId)`. Oturum sürerken adımlar yerel diskte oturuma özel bir JSON Lines dosyasına yazılır. Oturum bitince dosya depolama modülüne gönderilir, veritabanına oturum başına tek satır yazılır ve yerel dosya silinir. Sunucu açılışında yarım kalmış dosyalar bulunursa yüklenip oturum "yarım kaldı" olarak kapatılır. Adımların içeriği ve gizleme kuralları bugünkü `audit` mesajlarıyla aynıdır.
5. **Depolama modülü:** `put(key, file)` ve `signedUrl(key, expiresIn)`. İki uygulaması vardır: S3 uyumlu (AWS SDK v3, özel endpoint ile R2 ve MinIO da çalışır) ve yerel disk. Yerel diskte süreli bağlantı, sunucunun kendi imzaladığı ve süresi dolan bir indirme adresidir. Veritabanında URL değil anahtar (key) tutulur; bağlantı her açılışta yeniden üretilir, çünkü presigned URL'lerin süresi dolar.
6. **HTTP API:** Bugünkü `routes` nesnesine yeni uçlar eklenir (aşağıda).
7. **Pano arayüzü:** Yeni bir statik sayfa (pano) ve bugünkü `panel.js`'in bir seçenekle panoyu açması (`data-view="pano"`). Pano, canlı destek görünümünü kendi içinde açar; karttan "Bağlan" denince kod kutusu kart numarasıyla birlikte çalışır. Bugünkü sade, framework'süz yapı korunur.
8. **Kurulum sihirbazı:** Veritabanı adımı (varsayılan compose Postgres'i ortam değişkenleriyle verir ve sihirbaz bu adımı göstermez; kendi veritabanını kullanan firma compose'dan Postgres'i çıkarır ve sihirbaz sorar; bağlantı denenir) ve depolama adımı (endpoint, bucket, region, access key, secret key; boş bırakılırsa yerel disk) eklenir. Ayarlar bugünkü gibi `data/config.json` dosyasında durur, ortam değişkenleri dosyanın önüne geçer.
9. **Dağıtım:** `dagitim/docker-compose.yml`'a Postgres servisi (port dışarı açılmaz, volume'lu) ve günlük `pg_dump` alan basit bir yedek servisi eklenir. Yedekler `./yedek` klasörüne yazılır ve belli sayıda gün saklanır.

**Şema (üç veritabanında da aynı)**

- `staff`: id (firmanın verdiği personel id'si, metin, birincil anahtar), name, active, first_seen_at, last_seen_at.
- `cards`: id (otomatik artan sayı, panoda #42 gibi görünür), title, description, status (`yeni`, `yapiliyor`, `bekliyor`, `cozuldu`), position, kind (`gorev`, `hata`, `talep`), source (`elle`, `api`, `glitchback`), fingerprint (boş olabilir), occurrence_count, first_seen_at, last_seen_at, last_payload (son gelen hata detayı, JSON metni), customer_info (serbest metin), assignee_id, created_by, created_at, updated_at, resolved_at.
- `card_comments`: id, card_id, staff_id (otomatik yorumlarda boş), body, created_at.
- `support_sessions`: id, code, card_id (boş olabilir), staff_id, customer_info (karttan kopyalanır), started_at, ended_at, duration_sec, ended_by (`staff`, `customer`, `yarim`), detail_key.
- Fingerprint için tekil indeks gerekir. MSSQL tekil indekste birden fazla NULL'a izin vermediği için MSSQL migration'ında filtreli indeks (`WHERE fingerprint IS NOT NULL`) kullanılır.

**API sözleşmeleri**

Personel uçları token'ı istek gövdesinde ya da `Authorization: Bearer` başlığında alır, token URL'ye konmaz (bugünkü kural).

| Uç | Kim | Açıklama |
|---|---|---|
| `POST /api/staff-token` | Firmanın backend'i | Bugünkü gibi; isteğe bağlı `name` alanı eklenir. Personel tablosuna yazar. |
| `GET /api/board` | Personel | Bütün açık kartlar ve son 30 günde çözülenler, aktif personel listesi. |
| `POST /api/cards` | Personel ya da firmanın backend'i | Token ile çağrılırsa elle kart açar. `secret` ile çağrılırsa `ingest` çalışır: `{ secret, title, message?, kind?, source?, fingerprint?, details?, customer? }` → `{ id, created, occurrenceCount }`. |
| `GET /api/cards/:id` | Personel | Kart, yorumlar ve bağlı oturumlar. |
| `PATCH /api/cards/:id` | Personel | Başlık, açıklama, müşteri bilgisi, durum, sıra, atanan kişi. |
| `POST /api/cards/:id/comments` | Personel | Yorum ekler. |
| `POST /api/join` | Personel | Bugünkü gibi; isteğe bağlı `cardId` alır ve oturumu karta bağlar. |
| `GET /api/sessions` | Personel | Oturum listesi; personel, kart, tarih aralığı süzgeci. |
| `GET /api/sessions/:id/detail` | Personel | Detay dosyası için süreli bağlantı döner. |
| `PATCH /api/staff` | Personel | `{ id, active }`: personeli aktif/pasif yapar (personel id'leri metin olduğu için gövdede). |

**Yetkilendirme**

- Panoya ve bütün personel uçlarına yalnızca geçerli staff-token ile erişilir. Token'ı sadece STAFF_SECRET'ı bilen firma backend'i alabilir; kime token verileceğine firma karar verir.
- İlk sürümde personel arasında rol ayrımı yoktur. Token'ı olan herkes bütün panoyu görür ve düzenler.
- Satıcı ekibine erişim, firmanın kendi backend'inden kısa süreli bir staff-token vermesiyle olur. Bunun için ayrı bir mekanizma yazılmaz; ancak `staff-token` isteğine isteğe bağlı bir `expiresIn` alanı eklenir, böylece firma 8 saatten kısa süreli token verebilir.

## Test Kararları

- İyi bir test yalnızca modülün dışa dönük davranışını sınar: "aynı fingerprint ile iki kez ingest edilince tek kart ve sayaç 2 olur" gibi. Fonksiyonların içi, SQL metni ya da özel alanlar test edilmez.
- Test aracı Node.js'in kendi test koşucusudur (`node --test`); ek test kütüphanesi eklenmez.
- Test edilecek modüller:
  - **Kart modülü:** oluşturma, taşıma, atama, yorum, ingest gruplaması, otomatik fingerprint, çözülmüş kartın yeniden açılması.
  - **Oturum kaydı modülü:** başlat, adım, bitir akışı; veritabanında tek satır; detay dosyasının depoya gitmesi; açılışta yarım dosyanın kurtarılması.
  - **Depolama modülü:** yerel disk uygulaması ve S3 uygulamasının MinIO'ya karşı `put` ve süreli bağlantı.
  - **Migration'lar:** CI'da PostgreSQL, MySQL ve MSSQL servis konteynerleriyle her birinde boş veritabanına bütün migration'ların uygulanması ve kart modülü testlerinin üçünde de geçmesi.
  - **HTTP API:** token olmadan ve yanlış secret ile isteklerin reddedilmesi; ingest ucunun sözleşmesi.
- Projede şu an depoda test yok; PROJE.md'de elle çalıştırılan geçici bir Playwright testinden söz ediliyor. Pano için uçtan uca test bu PRD'nin kapsamında değildir.

## Kabul Kriterleri

1. Temiz bir makinede `dagitim/docker-compose.yml` ile `docker compose up -d` çalıştırılınca web-destek ve Postgres ayağa kalkar, Postgres'in portu host'ta açık değildir, sihirbaz veritabanını sormadan hazır Postgres'i kullanır.
2. Sihirbazda MySQL ya da MSSQL bağlantısı girilince bağlantı denenir; yanlış bilgide hata gösterilir, doğru bilgide migration'lar çalışır ve kurulum tamamlanır.
3. Sunucu her açılışta bekleyen migration'ları uygular; `synchronize` hiçbir yapılandırmada açık değildir. Migration hatasında sunucu açılmaz ve logda hata yazar.
4. CI'da PostgreSQL, MySQL ve MSSQL için migration ve kart modülü testleri geçer; imaj derlemesi bu testler geçmeden yayınlanmaz.
5. `panel.js` `data-view="pano"` ile gömülünce pano açılır; token olmadan pano ve bütün personel uçları 401 döner.
6. Personel kart açar, sürükleyerek sütun değiştirir, atar, yorum yazar; sayfa yenilenince değişiklikler durur ve başka bir personelin panosunda en geç 10 saniyede görünür.
7. Aynı fingerprint ile `POST /api/cards` iki kez çağrılınca tek kart olur ve tekrar sayısı 2'dir. Kart Çözüldü'ye taşındıktan sonra aynı hata tekrar gelince kart Yeni'ye döner ve otomatik yorum eklenir. Yanlış secret ile istek 401 döner.
8. Karttan "Bağlan" ile kod girilerek açılan oturum bitince `support_sessions` tablosunda o karta bağlı tek satır vardır ve kart detayında görünür.
9. Oturum detay dosyası S3 ayarı varsa o bucket'a (MinIO ile doğrulanır), yoksa yerel diske yazılır; panodan açılan süreli bağlantı detayı indirir, süre dolunca bağlantı çalışmaz.
10. Oturum sırasında sunucu yeniden başlatılırsa, açılışta o oturumun detayı depoya yüklenir ve satırı `yarim` olarak kapatılır.
11. Personel pasif yapılınca atama listesinde görünmez, eski kartlarında ve oturumlarında adı görünmeye devam eder.
12. Bugünkü canlı destek akışı (kod alma, izin, kontrol, şifre maskesi, sayfa geçişi, bitirme) karta bağlanmadan da eskisi gibi çalışır.
13. PROJE.md ve KURULUM.md yeni kurulum adımları, ortam değişkenleri, API uçları ve hata ucu örnekleriyle güncellenmiştir.

## Kapsam Dışı

- Merkezi SaaS, bizim barındırdığımız herhangi bir sunucu ya da firmalar arası veri.
- Kendi kullanıcı hesapları, şifre ve personel rolleri (yetkiyi firmanın sistemi verir).
- Düzenlenebilir sütunlar, etiketler, öncelik, son tarih, dosya eki.
- Bildirimler (e-posta, Slack vb.).
- İmzalı müşteri kimliğiyle kodsuz "müşteri çevrimiçiyse bağlan" özelliği; müşterinin IP'si ile eşleştirme.
- Müşterinin kendisinin widget'tan talep açması (müşteri talepleri Glitchback üzerinden gelecek).
- npm paketi olarak pano bileşeni.
- Yapay zekaya iş devri. Detay dosyalarının formatı buna uygun tutulur ama ajan bu PRD'de yok.
- Eski `audit.log` dosyasının veritabanına aktarılması (dosya yerinde kalır, yeni kayıt yazılmaz).
- Redis ve birden fazla sunucuyla çalışma.

## Notlar

**Aşamalar (önerilen sıra)**

1. Veritabanı modülü, üç migration klasörü, CI'da üç veritabanı, sihirbazın veritabanı adımı, compose'a Postgres ve yedek. Personel tablosu.
2. Oturum kaydı ve depolama modülleri, sihirbazın depolama adımı, `audit.log`'un yerini alması.
3. Kart modülü, pano arayüzü, karttan bağlanma.
4. Hata ucu (`POST /api/cards` secret ile) ve rehberdeki entegrasyon örnekleri.
5. Glitchback entegrasyonu: hatalar `hata`, müşteri talepleri `talep` türünde kart olarak gelir. Glitchback'in gönderdiği alanlar bu aşamada netleşecek ve uç sözleşmesine eşlenecek.

**Açık konular**

- Glitchback'in istek formatı henüz bilinmiyor; 5. aşamada netleşecek.
- Varsayılan yedek saklama süresi (öneri: 7 gün) ve oturum detaylarının saklama süresi KVKK politikasıyla birlikte belirlenmeli.

**Sürücü boyutu (ölçüldü, karar verildi)**

- Üç sürücü de tek imajda olur. Bugünkü Dockerfile gibi esbuild ile paketlenip küçültülünce eklenen boyutlar: `pg` ~85 KB, `mysql2` ~1,1 MB, `mssql` ~1,5 MB. Toplam ~2,6 MB, `node:22-alpine` tabanının yanında çok küçük bir pay. (Paketlenmemiş `node_modules` olarak `mssql` 66 MB tutardı; bu yüzden imaja `node_modules` kopyalanmaz.)
- TypeORM sürücüleri dinamik `require` ile yüklediği için esbuild onları kendiliğinden göremez. Sürücüler kodda açıkça `require` edilir ve TypeORM'a `driver` seçeneğiyle verilir; böylece paketin içine girerler.
- Her veritabanı için ayrı imaj etiketi yapılmaz: 1,5 MB için üç ayrı imaj derlemek, test etmek ve firmaya doğru etiketi seçtirmek gereksiz karmaşa olur.
