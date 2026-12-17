# Web Destek — Site İçi Uzaktan Yardım (Co-browsing)

AnyDesk mantığının web hali, ancak **sadece kurulduğu sitenin içinde** çalışır. Müşteri sitede "Destek al" butonuna basar, 6 haneli bir kod alır. Destek personeli bu kodu panele girer, müşterinin o anki sayfasını canlı görür ve müşterinin yerine tıklama, yazma, kaydırma ve sayfa değiştirme işlemlerini yapar.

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
   <script src="https://destek.firma.com/panel.js"
     data-token="<token>"
     data-links='{"Faturalar":"/faturalar","Hesabım":"/hesap"}'
     data-height="720px"></script>
   ```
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
| `server.js` | HTTP + WebSocket sunucu. Oturum/kod yönetimi, personel token'ları, mesaj aktarma, origin kontrolü, statik dosya ve rrweb servisi. |
| `public/client.js` | Firmanın sitesine eklenen script. Widget, kod alma, izin, rrweb kaydı, komutları uygulama, sayfa değişiminde oturumu sürdürme. |
| `public/panel.js` | Firmanın yönetim paneline eklenen script. Destek panelini iframe olarak gömer, token'ı URL hash'iyle geçirir (sunucuya gitmez). |
| `public/panel.html` | Destek paneli. Kod girişi, canlı görüntü, uzaktan kontrol, hızlı sayfa geçişleri. |
| `public/kurulum.html` | İlk kurulum sihirbazı ve entegrasyon rehberi (sunucunun ana adresi). |
| `Dockerfile` | İki aşamalı derleme: kod esbuild ile tek dosyaya paketlenip küçültülür, imajda sadece `server.js`, `public/` ve rrweb dosyaları kalır. |
| `docker-compose.yml` | Bizim için: kaynaktan derleyip çalıştırır (`build: .`). |
| `dagitim/docker-compose.yml` | Firmaya verilen tek dosya: hazır imajı çeker (`image: ghcr.io/canzz0/web-destek:latest`). |
| `.github/workflows/docker.yml` | `main`'e her gönderimde imajı (amd64 + arm64) derleyip ghcr.io'ya yayınlar. |
| `ornek-firma/` | Örnek firma: `demo.html` (KuzeyNet müşteri sitesi), `personel.html` (gömülü panel), `server.js` (token alan backend; destek sunucusunu da başlatır). |
| `package.json` | Bağımlılıklar: `ws`, `rrweb@1.1.3`. `npm start` → destek sunucusu, `npm run demo` → destek sunucusu + örnek firma. |

Ortam değişkenleri (isteğe bağlı, sihirbaz yerine): `PORT` (varsayılan `3000`), `STAFF_SECRET` (verilirse sihirbaz atlanır), `ALLOWED_ORIGINS` (virgülle ayrılmış; boşsa her site kullanabilir, sadece geliştirme için), `DATA_DIR` (ayar klasörü, Docker'da `/data`).

**Yerelde deneme (tek komut):** `npm install` ve `npm run demo`. Müşteri sitesi `http://localhost:4000/demo.html`, personel paneli `http://localhost:4000/personel` (token otomatik alınır). `http://localhost:3000` destek sunucusunun kendisidir, ana sayfası entegrasyon rehberidir. Panel token olmadan doğrudan açılmaz.

## API

| Uç nokta | Kim | Açıklama |
|---|---|---|
| `POST /api/session` | Müşteri | Yeni kod ve gizli `key` döner: `{ code, key }` |
| `POST /api/staff-token` | Firmanın backend'i | `{ secret, staff }` → `{ token, expiresIn }`. Token 8 saat geçerli. Tarayıcıdan çağrılmamalı. |
| `POST /api/join` | Personel | `{ code, token }`. Kod tek kullanımlıktır. Oturum bu token'a bağlanır, başka personel aynı oturuma giremez. |
| `WS /ws` | İki taraf | İlk mesaj `{ type: 'auth', code, key }` (müşteri) veya `{ type: 'auth', code, token }` (personel). Personel ancak join'den sonra bağlanabilir. Sonraki mesajlar karşı tarafa iletilir. `{ type: 'end' }` oturumu iki taraf için de bitirir. |

Kullanılmayan kodlar 5 dakika sonra silinir.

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

## Denetim kaydı (audit.log)

Her olay `data/audit.log` dosyasına bir JSON satırı olarak eklenir (Docker'da `./data` kalıcıdır):

```
{"time":"2026-12-16T20:43:36.222Z","event":"staff-token","staff":"ayse.yilmaz"}
{"time":"2026-12-16T20:43:36.754Z","event":"session-joined","code":"108757","staff":"ayse.yilmaz"}
{"time":"2026-12-16T20:43:52.003Z","event":"session-ended","code":"108757","staff":"ayse.yilmaz","endedBy":"staff","durationSec":15}
```

- `staff-token`: firmanın backend'i bir personel için token aldı. `staff` alanı token isteğinde gönderilen değerdir.
- `session-joined`: personel bir müşterinin koduyla bağlandı.
- `session-ended`: oturum bitti. `endedBy`: `staff` veya `customer`. Bağlantısız biten (süresi dolan) kodlar yazılmaz.
- `consent`: müşteri izin verdi.
- `page`: müşterinin ekranında açılan her sayfa (`url`, `title`).
- `click`: personelin tıkladığı eleman. `target`: `tag`, `id`, `name`, `type`, `label`, `text`, `href`.
- `input`: personelin bir alana yazdığı son değer (yazmayı bıraktıktan 0,8 sn sonra ya da bir sonraki işlemden önce tek satır).
- `navigate`: personelin panelin adres çubuğu veya hızlı butonlarla açtırdığı sayfa (`value`).

Örnek işlem satırı:

```
{"time":"…","event":"input","code":"810961","staff":"ayse.yilmaz","url":"https://firma.com/giris","title":"Giriş","target":{"tag":"input","name":"musteri","type":"text","label":"Müşteri numarası"},"value":"482910"}
```

Bu satırlar ileride destek işini bir yapay zeka ajanına öğretmek/devretmek için kullanılabilecek şekilde tutulur: her adımda sayfa, hedef elemanın tarifi ve değer var.

**Gizlilik:** Şifre alanlarına personel zaten yazamaz. Kart numarası gibi alanlar (`autocomplete="cc-…"`), 10 ve üzeri rakamlı değerler (kart, TC kimlik no, telefon) ve `data-destek-gizle` işaretli alanlar `"[gizli]"` olarak yazılır. Müşterinin kendi yazdıkları kaydedilmez. Bu işlem satırlarını müşterinin tarayıcısı (`client.js`) gönderir.

Okumak için: `docker compose exec web-destek cat /data/audit.log` ya da sunucudaki `data/audit.log` dosyası.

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

- Oturumlar bellekte tutuluyor, sunucu yeniden başlarsa düşer.
- Personel token'ları da bellekte tutuluyor, sunucu yeniden başlarsa panelin yenilenmesi gerekir.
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
- [x] Denetim izi: kim, ne zaman, hangi oturuma bağlandı, ne zaman bitti (`data/audit.log`).
- [x] Denetim izine müşterinin iznini ve personelin işlemlerini (tıklama, yazma, sayfa geçişi) ekle.

**3. Ürün özellikleri**
- [ ] Bekleyen destek talepleri listesi (kod söylemeden "Destek bekleyenler" kuyruğu).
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
