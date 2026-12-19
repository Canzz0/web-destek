# Web Destek — Site İçi Uzaktan Yardım (Co-browsing)

AnyDesk mantığının web hali, ancak **sadece kurulduğu sitenin içinde** çalışır. Müşteri sitede "Destek al" butonuna basar, 6 haneli bir kod alır. Destek personeli bu kodu panele girer, müşterinin o anki sayfasını canlı görür ve müşterinin yerine tıklama, yazma, kaydırma ve sayfa değiştirme işlemlerini yapar.

Bunun üstünde Trello benzeri bir **iş takip panosu** vardır (Yeni, Yapılıyor, Bekliyor, Çözüldü). Kartları personel açar ya da firmanın backend'i hataları `POST /api/cards` ile gönderir; aynı hata tek kartta toplanır. Personel karttan müşterinin ekranına bağlanır, oturum o karta kaydedilir. Veriler firmanın seçtiği veritabanında (PostgreSQL, MySQL, MSSQL) durur. Ürün gereksinimleri: `prd.md`.

## Yayınlama (bizim için)

1. Kod özel (private) GitHub reposunda durur: `canzz0/web-destek`.
2. `main`'e her gönderimde GitHub Actions imajı derleyip `ghcr.io/canzz0/web-destek:latest` olarak yayınlar.
3. İlk yayından sonra bir kez: GitHub'da paketin ayarlarından (Packages → web-destek → Package settings → Change visibility) **Public** yapılır. Kod özel kalır, sadece imaj herkese açık olur; firmalar giriş yapmadan çekebilir.
4. Firma güncellemek için: `docker compose pull && docker compose up -d`.

## Ürün modeli: kendi sunucunda kurulum

Web Destek bir paket olarak verilir. **Her firma kendi sunucusuna kurar ve işletir.** Bizim barındırdığımız ortak bir sunucu, firma hesabı veya panel şifresi yoktur.

Firma kurulumda üç şey yapar:

1. **Hazır imajı çalıştırır** (örn. `https://destek.firma.com`, önünde HTTPS veren bir proxy ile). Firmaya kaynak kod verilmez, sadece `dagitim/docker-compose.yml` dosyası verilir:
   ```
   docker compose up -d
   docker compose logs web-destek   # kurulum linki burada
   ```
   ya da tek komutla: `docker run -d -p 3000:3000 -v web-destek-data:/data --restart unless-stopped ghcr.io/canzz0/web-destek:latest`

   Loglardaki **kurulum linki** (`http://…:3000/?kod=123456`) açılınca **kurulum sihirbazı** gelir, kod dolu gelir: kurulum kodunu ve destek butonunun görüneceği site adreslerini sorar, gizli anahtarı üretip bir kez gösterir ve ayarları `data/config.json` dosyasına kaydeder. Sihirbazın sonunda aşağıdaki 2. ve 3. adımların kopyalanmaya hazır örnekleri çıkar (HTML, Next.js, Angular; token isteği için curl, Node.js, PHP, .NET). Aynı rehber daha sonra da sunucunun ana adresinden açılabilir (gizli anahtar hariç). Anahtar kaybolursa `data/config.json` silinip sunucu yeniden başlatılır.
2. **Müşteri sitesine** tek satır ekler:
   ```html
   <script src="https://destek.firma.com/client.js"></script>
   ```
3. **Kendi yönetim paneline** destek panelini gömer. Personel firmanın kendi sistemine giriş yapmıştır. Firmanın backend'i, `STAFF_SECRET` ile destek sunucusundan bu personel için bir token alır ve sayfaya koyar:
   ```
   POST https://destek.firma.com/api/staff-token
   { "secret": "<STAFF_SECRET>", "staff": "personel-id-veya-adi" }
   → { "token": "...", "expiresIn": 28800 }
   ```
   ```html
   <script src="https://destek.firma.com/destek.js"
     data-token="<token>"
     data-links='{"Faturalar":"/faturalar","Hesabım":"/hesap"}'
     data-height="720px"></script>
   ```
   Modüller birbirinden bağımsızdır ve ortak menü yoktur: `pano.js`, `destek.js` (kodla bağlan), `oturumlar.js`, `personel.js`. Firma sadece kullandığını, kendi menüsünde istediği yere koyar. Aynı modüller npm'de tek pakettir (`paket/`, `npm install web-destek`): `pano()`, `destek()`, `oturumlar()`, `personel()`, müşteri sitesi için `destekButonu()`.
   `data-links` (panelde hızlı sayfa geçiş butonları) ve `data-height` isteğe bağlıdır. `STAFF_SECRET` asla tarayıcıya gönderilmez.

Çalışan bir örnek `ornek-firma/` klasöründedir (ayrı portta çalışan bir firma sitesi ve backend'i).

## Kapsam ve sınırlar

- Tarayıcılar güvenlik nedeniyle bir sitenin kullanıcının bilgisayarını (fare, klavye, diğer programlar) kontrol etmesine izin vermez. Bu yüzden sistem yalnızca **kurulduğu sitenin sayfaları** üzerinde çalışır.
- Müşteri başka sekmeye ya da başka siteye geçerse görüntü gelmez. Sekmeyi kapatırsa bağlantı biter.
- Görüntü video değildir. Sayfanın HTML yapısı (DOM) aktarılır ve panelde yeniden çizilir. Bu yöntem az veri harcar ve net görünür.

## Kullanıcı akışı

1. Müşteri sağ alttaki **Destek al** butonuna basar ve ekranda 6 haneli kod görür.
2. Müşteri kodu destek personeline söyler (telefon, WhatsApp vb.).
3. Personel, firmanın kendi yönetim panelinin içinde açılan destek panelinde kodu girip **Bağlan**'a basar.
4. Müşterinin ekranında **İzin ver / Reddet** sorusu çıkar.
5. Müşteri izin verince personel sayfayı canlı görür ve kontrol eder. Müşteride kırmızı bir nokta personelin imlecini gösterir.
6. İki taraf da istediği an **Bağlantıyı kes** ile oturumu bitirebilir.

## Mimari

```
Müşteri tarayıcısı (firmanın sitesi + client.js)
        │  rrweb kayıt olayları  ──►
        │  ◄── komutlar (click, input, scroll, cursor, navigate)
        ▼
   Node.js sunucu (server.js)  — kod üretir, eşleştirir, mesajları taşır
        ▲
        │  ◄── rrweb olayları
        │  komutlar ──►
Destek paneli (firmanın yönetim paneli içinde panel.js → panel.html + rrweb Replayer)
```

- **Kayıt ve oynatma:** [rrweb](https://github.com/rrweb-io/rrweb) `1.1.3` (sürüm sabit), npm paketinden destek sunucusunun kendisinden servis ediliyor (`/rrweb.min.js`, `/rrweb.min.css`). Müşteri tarafında `rrweb.record`, panelde `rrweb.Replayer` (`liveMode: true`) kullanılıyor.
- **Haberleşme:** İki taraf da `/ws` adresine tek bir **WebSocket** (`ws` paketi) açar. İlk mesaj kimlik doğrulamadır, sonraki her mesaj sırasıyla karşı tarafa iletilir. Bağlantı koparsa iki taraf da 2 saniyede bir yeniden bağlanır.
- **Eleman eşleme:** rrweb her DOM düğümüne bir id verir. Kayıttaki ve oynatmadaki id'ler aynıdır. Panelde tıklanan elemanın id'si `replayer.getMirror().getId(node)` ile bulunur. Müşteri tarafında bu id'den gerçek eleman `rrweb.record.mirror.getNode(id)` ile alınır.

## Dosyalar

| Dosya | Görev |
|---|---|
| `server.js` | HTTP + WebSocket sunucu. Ayarlar, kurulum, API uçları, oturum/kod yönetimi, personel token'ları, mesaj aktarma, origin kontrolü, statik dosya ve rrweb servisi. |
| `db.js` | TypeORM bağlantısı ve tablolar (`EntitySchema`). Açılışta seçilen veritabanının migration'larını çalıştırır; `synchronize` kapalı. |
| `migrations/` | Her veritabanı (`postgres`, `mysql`, `mssql`) için ayrı, elle yazılmış migration'lar. Yeni migration `db.js`'teki listeye de eklenir. |
| `board.js` | Pano kuralları: personel, kartlar, yorumlar, hataların gruplanması (`ingest`). |
| `sessions.js` | Oturum kaydı: süren oturumun adımları `data/oturumlar` altında JSON Lines dosyasına yazılır, bitince depoya gider ve veritabanına tek satır yazılır. |
| `storage.js` | Detay dosyalarının deposu: S3 uyumlu (AWS, R2, MinIO) ya da yerel disk; okuma süreli bağlantıyla. |
| `public/pano.html` | Pano modülü: kartlar ve kart detayı. Sekme veya menü yok. |
| `public/oturumlar.html`, `public/personel.html` | Oturumlar ve personel modülleri, panodan bağımsız. |
| `public/ui.js`, `public/ui.css` | Bütün modüllerin ortak dili (TR/EN, `t()`), teması (DESIGN.md renkleri, açık/koyu, ana renk), küçük yardımcıları (`api`, `el`, oturum tablosu) ve iframe yüksekliği bildirimi. Ayarlar URL hash'inden gelir. |
| `test/` | `npm test` (Node'un kendi test aracı). Gerçek veritabanına karşı çalışır: `TEST_DB=postgres|mysql|mssql`, bağlantı `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`. `S3_ENDPOINT` ve `S3_BUCKET` verilirse S3 testi de çalışır. |
| `public/client.js` | Firmanın sitesine eklenen script. Widget, kod alma, izin, rrweb kaydı, komutları uygulama, sayfa değişiminde oturumu sürdürme. |
| `public/panel.js` | Firmanın yönetim paneline eklenen script. Sunucu bunu `pano.js`, `destek.js`, `oturumlar.js`, `personel.js` adlarıyla da verir; hangi modülün açılacağı dosya adından anlaşılır. Modülü iframe olarak gömer; token'ı ve `data-lang`, `data-theme`, `data-accent` ayarlarını URL hash'iyle geçirir (sunucuya gitmez). `data-height` yoksa iframe'i sayfanın yüksekliğine göre ayarlar. |
| `public/panel.html` | Kodla bağlan modülü. Kod girişi, canlı görüntü, uzaktan kontrol, hızlı sayfa geçişleri. Yan menü yok, üstte ince araç çubuğu. |
| `paket/` | npm paketi `web-destek`: her modül için ayrı fonksiyon, iframe'i firmanın verdiği elemana koyar. |
| `public/kurulum.html` | İlk kurulum sihirbazı ve entegrasyon rehberi (sunucunun ana adresi). |
| `Dockerfile` | İki aşamalı derleme: kod esbuild ile tek dosyaya paketlenip küçültülür, imajda sadece `server.js` (veritabanı sürücüleri dahil), `public/` ve rrweb dosyaları kalır. |
| `docker-compose.yml` | Bizim için: kaynaktan derleyip çalıştırır (`build: .`), yanında Postgres (geliştirme için port açık). |
| `dagitim/docker-compose.yml` | Firmaya verilen tek dosya: hazır imaj, Postgres (port dışarı kapalı) ve günlük `pg_dump` yedeği. |
| `.github/workflows/docker.yml` | Her değişiklikte testleri üç veritabanında çalıştırır; `main`'de testler geçerse imajı (amd64 + arm64) derleyip ghcr.io'ya yayınlar. |
| `ornek-firma/` | Örnek firma: `demo.html` (KuzeyNet müşteri sitesi), `personel.html` (gömülü panel), `server.js` (token alan backend; destek sunucusunu da başlatır). |
| `package.json` | Bağımlılıklar: `ws`, `rrweb@1.1.3`, `typeorm`, `pg`, `mysql2`, `mssql`, `@aws-sdk/client-s3`. `npm start` → destek sunucusu, `npm run demo` → destek sunucusu + örnek firma, `npm test` → testler. |

Ortam değişkenleri (isteğe bağlı, sihirbaz yerine): `PORT` (varsayılan `3000`), `STAFF_SECRET` (verilirse sihirbaz atlanır), `ALLOWED_ORIGINS` (virgülle ayrılmış; boşsa her site kullanabilir, sadece geliştirme için), `DATA_DIR` (ayar klasörü, Docker'da `/data`), `DB_TYPE`, `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` (verilirse sihirbaz veritabanını sormaz), `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` (verilirse sihirbaz depoyu sormaz). Kurulum, `STAFF_SECRET` ve veritabanı birlikte bilindiğinde tamamlanmış sayılır.

Sürücü boyutu: üç veritabanı sürücüsü de esbuild paketinin içindedir (küçültülmüş hâlde `pg` ~85 KB, `mysql2` ~1,1 MB, `mssql` ~1,5 MB). TypeORM sürücüleri dinamik `require` ile yüklediği için `db.js` onları açıkça `require` edip `driver` seçeneğiyle verir.

**Yerelde deneme:** `npm install`, `docker compose up -d postgres` ve `npm run demo`. Müşteri sitesi `http://localhost:4000/demo.html`, personel sayfası `http://localhost:4000/personel` (firmanın kendi menüsü, her bağlantı bir modül) (token otomatik alınır). `http://localhost:3000` destek sunucusunun kendisidir, ana sayfası entegrasyon rehberidir. Panel token olmadan doğrudan açılmaz.

## API

| Uç nokta | Kim | Açıklama |
|---|---|---|
| `POST /api/session` | Müşteri | Yeni kod ve gizli `key` döner: `{ code, key }` |
| `GET /api/setup`, `POST /api/setup` | Kurulum sihirbazı | Durum; ilk kurulum (`code`, `allowedOrigins`, `db`, `storage`). |
| `POST /api/staff-token` | Firmanın backend'i | Eski yöntem: `{ secret, staff, name?, expiresIn? }` → `{ token, expiresIn }`. Token en fazla 8 saat geçerli, bellekte tutulur. Personeli `staff` tablosuna ekler/günceller. Tarayıcıdan çağrılmamalı. Önerilen yöntem: firmanın backend'i token'ı kendisi JWT olarak (HS256, anahtar `STAFF_SECRET`) imzalar: `{ staff, name?, exp }`, `exp` en fazla 8 saat sonrası. Sunucu imzayı doğrular, personeli ilk kullanımda kaydeder; yeniden başlatmadan etkilenmez. |
| `POST /api/join` | Personel | `{ code, token, cardId? }`. Kod tek kullanımlıktır. Oturum bu token'a bağlanır, başka personel aynı oturuma giremez. `cardId` verilirse oturum o karta kaydedilir. |
| `GET /api/board` | Personel | Açık kartlar, son 30 günde çözülenler, personel listesi ve `me`. |
| `POST /api/cards` | Personel / firmanın backend'i | Token ile: `{ title, description?, customerInfo?, kind? }` kart açar. `secret` ile: `{ title, message?, kind?, source?, fingerprint?, details?, customer? }` → `{ id, created, occurrenceCount }`; aynı fingerprint tek kartta sayılır, çözülmüş kart yeniden açılır. |
| `GET /api/cards/:id` | Personel | Kart, yorumlar ve bağlı oturumlar. |
| `PATCH /api/cards/:id` | Personel | `title`, `description`, `customerInfo`, `assigneeId`, `status`, `position`. |
| `POST /api/cards/:id/comments` | Personel | `{ body }`. |
| `PATCH /api/staff` | Personel | `{ id, active }`: personeli aktif/pasif yapar. |
| `GET /api/sessions` | Personel | Oturum listesi; `staffId`, `cardId`, `from`, `to` süzgeçleri. |
| `GET /api/sessions/:id/detail` | Personel | Detay dosyası için 15 dakikalık bağlantı: `{ url }`. |
| `GET /api/detail-file` | Bağlantıyı alan | Yerel diskteki detay dosyası (imzalı, süreli). |
| `WS /ws` | İki taraf | İlk mesaj `{ type: 'auth', code, key }` (müşteri) veya `{ type: 'auth', code, token }` (personel). Personel ancak join'den sonra bağlanabilir. Sonraki mesajlar karşı tarafa iletilir. `{ type: 'end' }` oturumu iki taraf için de bitirir. |

Personel uçları token'ı `Authorization: Bearer <token>` başlığında ya da gövdede `token` olarak alır; URL'de almaz. Kullanılmayan kodlar 5 dakika sonra silinir.

## Veritabanı

Tablolar: `staff` (id, name, active, first/last_seen_at), `cards` (başlık, açıklama, durum, sıra, tür `gorev|hata|talep`, kaynak `elle|api|glitchback`, fingerprint, tekrar sayısı, ilk/son görülme, son detay, müşteri bilgisi, atanan, açan, zamanlar), `card_comments`, `support_sessions` (oturum başına tek satır: kod, kart, personel, müşteri bilgisi, başlangıç/bitiş, süre, bitiren `staff|customer|yarim`, detay dosyasının anahtarı). Detay bağlantısı saklanmaz, her açılışta yeniden üretilir.

Tablo değişikliği her zaman yeni bir migration ile yapılır, üç veritabanı için ayrı ayrı yazılır ve `db.js`'teki listeye eklenir. MSSQL'de metin alanları `nvarchar`, fingerprint tekil indeksi filtrelidir (birden fazla NULL için).

## Mesaj tipleri

**Müşteri → Personel**
- `{ type: 'rrweb', event }` — rrweb kayıt olayı

**Personel → Müşteri**
- `{ type: 'click', id }` — elemana tıkla
- `{ type: 'input', id, value }` — alana değer yaz (şifre alanları hariç)
- `{ type: 'scroll', dx, dy }` — sayfayı kaydır
- `{ type: 'cursor', x, y }` — personel imlecini göster
- `{ type: 'navigate', url }` — sayfaya git (sadece aynı origin)

**Sunucu → Taraflar**
- `admin-joined` — personel kodu girdi (müşteride izin sorusu çıkar)
- `admin-online` — iki taraf da bağlı (ilk bağlantı veya yeniden bağlanma; müşteri tam ekran görüntüsü gönderir)
- `ended` — oturum bitti ya da kimlik doğrulanamadı

Aynı rol için yeni bir bağlantı gelirse (sayfa değişimi, yeni sekme) eskisi `4000` koduyla kapatılır ve o taraf yeniden bağlanmaya çalışmaz.

## Denetim kaydı

Eskiden her şey `data/audit.log` dosyasına yazılıyordu; artık yazılmıyor. Her oturum `support_sessions` tablosunda tek satırdır. Adım adım detay, oturum sürerken `data/oturumlar/<kod>-<zaman>.jsonl` dosyasına yazılır; oturum bitince S3 uyumlu depoya (ya da `data/detaylar`) `oturumlar/<tarih>/…` anahtarıyla yüklenir ve yerel dosya silinir. Sunucu oturum sırasında kapanırsa açılışta kalan dosyalar yüklenir ve oturum `yarim` olarak kapanır.

```
{"time":"2026-12-16T20:43:36.754Z","event":"session-joined","code":"108757","staff":"ayse.yilmaz","cardId":42,"customerInfo":"Ali, 4821"}
{"time":"…","event":"consent","url":"…","title":"…"}
{"time":"2026-12-16T20:43:52.003Z","event":"session-ended","endedBy":"staff"}
```

- `session-joined`: ilk satır; oturumun kime ait olduğunu taşır (çökmeden sonra da kaydedilebilsin diye).
- `session-ended`: son satır. `endedBy`: `staff`, `customer` veya `yarim`. Bağlantısız biten (süresi dolan) kodlar yazılmaz.
- `consent`: müşteri izin verdi.
- `page`: müşterinin ekranında açılan her sayfa (`url`, `title`).
- `click`: personelin tıkladığı eleman. `target`: `tag`, `id`, `name`, `type`, `label`, `text`, `href`.
- `input`: personelin bir alana yazdığı son değer (yazmayı bıraktıktan 0,8 sn sonra ya da bir sonraki işlemden önce tek satır).
- `navigate`: personelin panelin adres çubuğu veya hızlı butonlarla açtırdığı sayfa (`value`).

Örnek işlem satırı:

```
{"time":"…","event":"input","url":"https://firma.com/giris","title":"Giriş","target":{"tag":"input","name":"musteri","type":"text","label":"Müşteri numarası"},"value":"482910"}
```

Bu satırlar ileride destek işini bir yapay zeka ajanına öğretmek/devretmek için kullanılabilecek şekilde tutulur: her adımda sayfa, hedef elemanın tarifi ve değer var.

**Gizlilik:** Şifre alanlarına personel zaten yazamaz. Kart numarası gibi alanlar (`autocomplete="cc-…"`), 10 ve üzeri rakamlı değerler (kart, TC kimlik no, telefon) ve `data-destek-gizle` işaretli alanlar `"[gizli]"` olarak yazılır. Müşterinin kendi yazdıkları kaydedilmez. Bu işlem satırlarını müşterinin tarayıcısı (`client.js`) gönderir.

Okumak için: **Oturumlar** modülünde ya da kartta **Detay**.

## Güvenlik kuralları

- Kod tek kullanımlık, kullanılmazsa 5 dakikada geçersiz olur.
- Müşteri tarafı her istekte gizli `key` gönderir. Kodu bilen başkası müşteri gibi davranamaz.
- Panelde şifre yok. Personeli firmanın kendi sistemi tanır, panel firmanın backend'inin aldığı token ile açılır. Token sunucuya URL'de değil, istek gövdesinde ve WebSocket'in ilk mesajında gider.
- `ALLOWED_ORIGINS` verilirse başka sitelerden gelen HTTP ve WebSocket istekleri reddedilir.
- Kontrol başlamadan önce müşteriden açık izin alınır. Müşteri istediği an bağlantıyı keser.
- **Şifre alanları:** Personele maskeli (`****`) gider. Personel şifre alanına yazamaz. Bu iki tarafta da engellenmiştir.
- `navigate` komutu sadece sitenin kendi origin'ine izin verir.
- Destek widget'ı ve imleç noktası `rr-block` sınıfıyla kayıttan gizlenir, personel bunlara tıklayamaz.

## Hız

Ölçüm (yerel, Chrome): müşterinin yazdığı panelde ~22 ms'de, panelden yapılan sayfa geçişi ~150 ms'de görünür (önce 530 ms / 915 ms).
- Panel oynatıcısında tampon yok (`startLive(event.timestamp)`). Eskiden 500 ms bilerek bekletiliyordu.
- WebSocket `permessage-deflate` sıkıştırması: 60 KB'lık sayfa görüntüsü ~9 KB gider.
- rrweb: `slimDOMOptions: 'all'` (script/yorum gitmez), kaydırma 150 ms örneklenir. `sampling.input: 'last'` kullanılmamalı: yazılanı panelde alan değişene kadar göstermiyor.

## Demoda çözülen hatalar (tekrar yaşanmaması için)

1. **Yazılan sayıların kaybolması (12345 → 125)**
   - *Neden 1:* Personel yazarken müşteriden gelen eski değer, panelde yazılan alanın üstüne yazılıyordu.
   - *Çözüm:* Personelin o an yazdığı alanın (`editingId`) rrweb Input olayları (type 3, source 5) panelde yok sayılır. Alandan çıkınca normale döner.
   - *Neden 2:* Her mesaj ayrı bir fetch ile gidiyordu ve gecikmede sırasız varıyordu.
   - *Çözüm:* İki tarafta da mesajlar kuyruğa alınır ve aynı anda tek istek gider.

2. **Şifre girince login'e geri atma**
   - *Neden:* Bozuk giden kullanıcı adı, ayrıca panelin maskeli şifre değerini (`****`) geri gönderme riski.
   - *Çözüm:* Yukarıdaki sıralama düzeltmesi ve şifre alanlarının personel tarafından yazılamaz yapılması.

3. **Sayfa değişince personelin tıklamasının müşteriye gitmemesi, panelin login ekranına düşmesi**
   - *Neden:* rrweb tam görüntüyü yeniden kurarken (`document.open()`) iframe'deki dinleyicileri siliyor. Kod ise aynı document nesnesine zaten bağlandığını sanıp dinleyicileri tekrar eklemiyordu. Tıklama, scriptsiz kopya sayfada linki açıyor ve varsayılan login görünümü çıkıyordu.
   - *Çözüm:* Her `fullsnapshot-rebuilded` olayında dinleyiciler yeniden eklenir. Handler'lar sabit referans olduğu için çift eklenmez.

4. **Butonlara basınca hiçbir şey olmaması (giriş sonrası)**
   - *Neden:* Sayfa değişiminden sonra `client.js` rrweb'i iki kez yüklüyordu. Kayıt birinci kopyada başlıyor, komutlar ise ikinci kopyanın boş eleman haritasında aranıyordu.
   - *Çözüm:* rrweb yükleme promise'i önbelleğe alındı, kütüphane tek sefer yüklenir.

> Not: WebSocket geçişinden sonra sunucu akışı (kod, join, yetki, sıralı 200 mesaj, sayfa değişiminde devam, bitirme, origin engeli) ve Chrome'da uçtan uca akış (kod alma, izin, personelin yazması, şifre maskesi, giriş, sayfa geçişi, bitirme) test edildi.

## Bilinen eksikler (demo kapsamı dışı)

- Canlı oturumlar bellekte tutuluyor, sunucu yeniden başlarsa düşer (kaydı `yarim` olarak kalır).
- `/api/staff-token` ile alınan personel token'ları bellekte tutuluyor, sunucu yeniden başlarsa panelin yenilenmesi gerekir. JWT token'lar bundan etkilenmez.
- `panel.html` her siteye iframe olarak gömülebilir (`frame-ancestors` kısıtı yok). Token olmadan çalışmadığı için risk düşük.
- Sadece sayfanın ana kaydırması aktarılıyor. Sayfa içindeki ayrı kaydırılan alanlar aktarılmıyor.
- Bağlantı bilgisi müşteri tarafında `sessionStorage`'da tutuluyor. Girişte tarayıcı hafızasını temizleyen siteler veya farklı alt alan adına yönlendirme olursa oturum kopar.
- Personel ve müşteri aynı alana aynı anda yazarsa çakışma olabilir.
- Mesajlarda sıra numarası yok. Sıra, tek WebSocket bağlantısına dayanıyor.
- İmajdaki kod küçültülmüş tek dosyadır, okunması zordur ama gizli değildir (JavaScript derlenmez). Asıl koruma lisans sözleşmesidir.
- GitHub reposu ve ghcr.io paketi henüz oluşturulmadı (bkz. Yayınlama).
- Ses ve yazılı sohbet yok.

## Proje aşaması için yol haritası

**1. Altyapı**
- [x] SSE + fetch yerine **WebSocket** (`ws`). Sıralama ve gecikme doğal olarak iyileşir.
- [ ] Oturumları **Redis**'te tut (birden fazla sunucu ve yeniden başlatmaya dayanıklılık).
- [x] rrweb'i CDN yerine kendi sunucudan servis et, sürümü sabitle. (2.x'e geçiş hâlâ değerlendirilebilir.)
- [x] CORS'u `*` yerine sadece kendi alan adlarına aç (`ALLOWED_ORIGINS`).
- [ ] HTTPS zorunlu (sunucunun önündeki proxy'de, örn. nginx / Caddy; `wss://` otomatik kullanılır).

**2. Kimlik ve yetki**
- [x] Personel hesapları: firmanın kendi sistemine bırakıldı, panel firmanın backend'inden alınan token ile açılıyor.
- [x] Şifreyi URL'den çıkar, kısa ömürlü token kullan.
- [x] Denetim izi: kim, ne zaman, hangi oturuma bağlandı, ne zaman bitti (veritabanı + detay dosyaları).
- [x] Denetim izine müşterinin iznini ve personelin işlemlerini (tıklama, yazma, sayfa geçişi) ekle.

**3. Ürün özellikleri**
- [x] İş takip panosu: kartlar, atama, yorum, hata kartlarının gruplanması, karttan bağlanma.
- [ ] Glitchback entegrasyonu (hatalar ve müşteri talepleri kart olarak gelir).
- [ ] Yazılı sohbet, isteğe bağlı sesli görüşme (WebRTC).
- [ ] Personel için "sadece izle" ve "kontrol et" modları. Müşteri kontrolü ayrıca onaylasın.
- [ ] İç kaydırma alanları, `contenteditable`, sürükle-bırak desteği.
- [ ] Hassas alanlar için `data-destek-gizle` gibi bir işaretle ek maskeleme (kart, TC no vb.).
- [x] Bağlantı kopunca otomatik yeniden bağlanma ve durum göstergesi.

**4. Kalite**
- [ ] Playwright ile uçtan uca testler (elle çalıştırılan geçici bir test var, depoya eklenmedi): giriş, sayfa değişimi, form doldurma, gecikme simülasyonu.
- [ ] Mesajlara sıra numarası ekle, eksik ve sırasız mesajları algıla.
- [ ] Hata ve performans izleme.

**5. KVKK ve hukuki**
- [ ] Aydınlatma metni ve açık rıza ekranı (izin sorusunun metni).
- [ ] Kayıt saklanacaksa süre ve saklama politikası.
