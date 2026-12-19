# Web Destek Kurulumu

Web Destek, destek ekibinizin işlerini bir panoda takip etmesini ve müşterileriniz sitenizdeyken onların ekranını canlı görüp onların yerine tıklayıp yazmasını sağlar. Müşteri sağ alttaki **Destek al** butonuna basar ve 6 haneli bir kod alır. Personeliniz bu kodu panoya girer (isterse bir iş kartının içinden), müşteri izin verince bağlantı kurulur.

Her şey sizin sunucunuzda çalışır. Müşteri verileriniz, kartlarınız ve kayıtlarınız hiçbir zaman yazılım sağlayıcınızın sunucularına gitmez.

Kurulum dört adımdır, beşincisi isteğe bağlıdır:

1. Sunucuyu Docker ile çalıştırın.
2. Kurulum sihirbazını tamamlayın.
3. Müşteri sitenize tek satır script ekleyin.
4. Personel programınıza istediğiniz modülleri ekleyin (pano, kodla bağlan, oturumlar, personel).
5. Uygulama hatalarınızı panoya gönderin.

## Gereksinimler

- Docker ve Docker Compose yüklü bir sunucu (Linux, Intel veya ARM)
- Bu sunucu için bir alan adı (örn. `destek.firmaniz.com`) ve HTTPS
- Personel programınızda bir backend (Node.js, PHP, .NET, Java… hangisi olursa)

## 1. Sunucuyu çalıştırın

Size verilen `docker-compose.yml` dosyasını sunucuda boş bir klasöre koyun ve şunu çalıştırın:

```bash
docker compose up -d
```

Bu dosya üç servis başlatır:

- `web-destek`: `3000` portunda açılır. Ayarlar `data/` klasörüne yazılır.
- `postgres`: kartların, personelin ve oturum kayıtlarının tutulduğu veritabanı. Portu dışarı açılmaz, sadece web-destek erişir. Verisi `postgres/` klasöründedir.
- `yedek`: her gün veritabanının yedeğini `yedek/` klasörüne alır ve 7 günden eskileri siler.

Başlatmadan önce aynı klasöre bir `.env` dosyası koyup veritabanı şifresini belirleyin (zorunlu, yoksa compose başlamaz):

```
POSTGRES_PASSWORD=uzun-rastgele-bir-sifre
```

`data/`, `postgres/` ve `yedek/` klasörlerini silmeyin; `yedek/` klasörünü başka bir yere de kopyalamanız önerilir.

**Kendi veritabanınızı kullanmak isterseniz** (PostgreSQL, MySQL veya Microsoft SQL Server): `docker-compose.yml` içinden `postgres` ve `yedek` servislerini, `web-destek` altındaki `environment` ve `depends_on` bölümlerini silin. Sihirbaz veritabanı bilgilerini sorar. Veritabanını önceden boş olarak oluşturun; tablolar ilk açılışta kendiliğinden kurulur. Bu durumda yedeği kendi veritabanı yedeğinizle alırsınız.

Veritabanını ortam değişkenleriyle de verebilirsiniz: `DB_TYPE` (`postgres`, `mysql`, `mssql`), `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`.

### HTTPS

Sunucuyu HTTPS veren bir proxy'nin arkasına koyun. WebSocket bağlantısına ve `Host` başlığının aynen iletilmesine izin verilmelidir.

Caddy (HTTPS sertifikasını kendisi alır):

```
destek.firmaniz.com {
    reverse_proxy localhost:3000
}
```

nginx:

```nginx
server {
    listen 443 ssl;
    server_name destek.firmaniz.com;
    # ssl_certificate ve ssl_certificate_key satırlarınız

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
    }
}
```

## 2. Kurulum sihirbazı

Sunucunun loglarına bakın:

```bash
docker compose logs web-destek
```

Şuna benzer bir satır görürsünüz:

```
Kurulumu başlatmak için açın: http://localhost:3000/?kod=240028
```

Bu linki tarayıcıda açın. Sunucu başka bir makinedeyse `localhost:3000` yerine sunucunun adresini yazın, örneğin `https://destek.firmaniz.com/?kod=240028`. Kurulum kodu yalnızca loglarda görünür, böylece kurulumu sadece sunucuyu çalıştıran kişi yapabilir.

Sihirbaz şunları sorar:

- **Destek butonunun görüneceği site adresleri.** Her satıra bir adres yazın, örneğin:
  ```
  https://www.firmaniz.com
  https://uygulama.firmaniz.com
  ```
- **Veritabanı** (sadece kendi veritabanınızı kullanıyorsanız). Sihirbaz bağlantıyı dener; bilgiler yanlışsa hatayı gösterir.
- **Oturum detayları için depolama** (isteğe bağlı). Personelin her oturumda yaptığı adımlar bir dosya olarak saklanır. S3 uyumlu bir depo (AWS S3, Cloudflare R2, MinIO) girerseniz oraya, boş bırakırsanız `data/detaylar` klasörüne yazılır. Ortam değişkenleriyle de verilebilir: `S3_ENDPOINT` (AWS için boş), `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`.

**Kurulumu tamamla**'ya basınca size bir **gizli anahtar** verilir.

> Gizli anahtar sadece bu ekranda bir kez gösterilir. Hemen kopyalayın ve personel programınızın backend'inde `WEB_DESTEK_SECRET` ortam değişkeni olarak saklayın. Tarayıcıya, ön yüz koduna veya Git'e koymayın.

Sihirbazın altında, aşağıdaki 3., 4. ve 5. adımların sunucu adresiniz doldurulmuş hâli de çıkar. Bu rehbere daha sonra da sunucunun ana adresinden (`https://destek.firmaniz.com`) ulaşabilirsiniz. Gizli anahtar orada tekrar gösterilmez.

## 3. Müşteri sitenize ekleyin

Aşağıdaki örneklerde `https://destek.firmaniz.com` yerine kendi destek sunucunuzun adresini yazın.

**HTML (PHP, .NET, WordPress ve diğerleri)**: `</body>` etiketinden hemen önce:

```html
<script src="https://destek.firmaniz.com/client.js"></script>
```

**Next.js**: `app/layout.tsx`

```tsx
import Script from 'next/script';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr">
      <body>
        {children}
        <Script src="https://destek.firmaniz.com/client.js" strategy="afterInteractive" />
      </body>
    </html>
  );
}
```

**Angular**: `src/index.html`, `</body>` etiketinden hemen önce. `angular.json` içindeki `scripts` listesine eklemeyin, çünkü script kendi adresinden sunucuyu bulur.

```html
<script src="https://destek.firmaniz.com/client.js"></script>
```

Sayfa yenilenmeden çalışan sitelerde (Next.js, Angular, React, Vue) sayfa geçişleri de otomatik izlenir.

Buton iki şekilde eklenebilir:

- **Sabit (varsayılan)**: sağ altta küçük bir **Destek al** düğmesi olarak durur, yukarıdaki satır yeterli.
- **Sayfada istediğiniz yerde**: script etiketine `data-inline` ekleyin; düğme etiketin bulunduğu yerde, sayfanın akışında çıkar (menüde, yardım sayfasında, bir formun yanında…). Kod ve izin penceresi yine köşede açılır.

```html
<p>Takıldınız mı? <script src="https://destek.firmaniz.com/client.js" data-inline></script></p>
```

npm ile: `destekButonu({ server: 'https://destek.firmaniz.com' })` sabit düğme, `destekButonu({ server: 'https://destek.firmaniz.com', container: document.getElementById('destek') })` verdiğiniz elemanın içinde düğme. Bir sayfada tek bir Destek al düğmesi olur.

Basınca kod ve izin penceresi açılır. Sitenizin CSS'ine dokunmaz, sitenizin CSS'i de onu bozmaz. İsteğe bağlı ayarlar: `data-lang` (`tr`/`en`), `data-theme` (`light`, `dark`, `auto`), `data-accent` (markanızın rengi, örn. `#2563eb`; yazı rengi otomatik seçilir), `data-position` (`right` varsayılan, `left`), `data-z-index` (sitenizde üstte kalması gereken başka bir katman varsa), `data-label` (düğme yazısı, örn. `data-label="Canlı yardım"`; `data-label=""` yazarsanız sadece ikon görünür). npm'de aynısı `label` seçeneğidir.

### Gizlilik

- Şifre alanları personele maskeli görünür. Personel şifre alanına yazamaz.
- Personelin hiç görmemesi gereken bir alana `rr-block` sınıfını ekleyin. Bu alan panelde boş bir kutu olarak görünür:
  ```html
  <div class="rr-block">Kart bilgileri…</div>
  ```
- Bir alana `data-destek-gizle` eklerseniz, personelin o alana yazdığı değer kayıtlara `[gizli]` olarak geçer.

## 4. Personel programınıza modülleri ekleyin

Personeliniz kendi programınıza kendi kullanıcı adı ve şifresiyle giriş yapar. Web Destek için ayrı bir şifre yoktur. Bunun yerine backend'iniz, giriş yapmış personel için gizli anahtarla imzalı bir **token** üretir ve panoyu bu token ile açar. Panoya kimin gireceğine sizin sisteminiz karar verir: geçerli token'ı olmayan hiçbir istek kabul edilmez.

> Entegrasyonu yazmadan önce panoyu görmek isterseniz sihirbazın sonundaki **Panoyu şimdi dene** düğmesini kullanın. Bir saat geçerli bir deneme oturumu açar.

### 4a. Token üretin (backend'inizde)

Token bir JWT'dir (HS256), gizli anahtarınızla imzalanır. Destek sunucusuna istek atmanız gerekmez; her dilin hazır JWT kütüphanesi işinizi görür. İçinde şunlar olur:

- `staff`: personelin değişmeyen kimliği (kullanıcı adı veya id). Kayıtlarda "kim bağlandı" olarak görünür.
- `name` (isteğe bağlı): panoda görünen adı. Personel token'ıyla ilk girdiğinde panodaki personel listesine eklenir ve kartlar ona atanabilir.
- `exp`: bitiş zamanı, en fazla 8 saat sonrası. Yazılım sağlayıcınızın destek ekibine geçici erişim verirken daha kısa bir süre verin.

Bu kod **sadece backend'de** çalışmalı; gizli anahtar tarayıcıya gitmemeli.

**Node.js** (`npm i jsonwebtoken`)

```js
const jwt = require('jsonwebtoken');

function webDestekToken(personel) {
  return jwt.sign(
    { staff: personel.kullaniciAdi, name: personel.adSoyad },
    process.env.WEB_DESTEK_SECRET,
    { expiresIn: '8h' },
  );
}
```

**PHP** (`composer require firebase/php-jwt`)

```php
use Firebase\JWT\JWT;

function webDestekToken($personel): string {
    return JWT::encode([
        'staff' => $personel->kullaniciAdi,
        'name' => $personel->adSoyad,
        'exp' => time() + 8 * 3600,
    ], getenv('WEB_DESTEK_SECRET'), 'HS256');
}
```

**.NET (C#)** (`System.IdentityModel.Tokens.Jwt` paketi)

```csharp
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.IdentityModel.Tokens;

static string WebDestekToken(string kullaniciAdi, string adSoyad)
{
    var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(Environment.GetEnvironmentVariable("WEB_DESTEK_SECRET")!));
    var token = new JwtSecurityToken(
        claims: new[] { new Claim("staff", kullaniciAdi), new Claim("name", adSoyad) },
        expires: DateTime.UtcNow.AddHours(8),
        signingCredentials: new SigningCredentials(key, SecurityAlgorithms.HmacSha256));
    return new JwtSecurityTokenHandler().WriteToken(token);
}
```

**JWT kütüphanesi kullanamıyorsanız** eski yöntem de çalışır: backend'iniz token'ı destek sunucusundan ister. Bu token'lar sunucu yeniden başlayınca geçersiz olur ve personelin sayfayı yenilemesi gerekir. `expiresIn` (saniye) ile daha kısa süreli token alınabilir.

```bash
curl -X POST https://destek.firmaniz.com/api/staff-token \
  -H "Content-Type: application/json" \
  -d "{\"secret\":\"$WEB_DESTEK_SECRET\",\"staff\":\"ayse.yilmaz\",\"name\":\"Ayşe Yılmaz\"}"
```

Cevap: `{"token":"…","expiresIn":28800}`

### 4b. İstediğiniz modülleri ekleyin

Web Destek dört ayrı modülden oluşur. Hepsi birbirinden bağımsızdır: sadece kullandıklarınızı, kendi menünüzde istediğiniz sayfaya koyarsınız. Web Destek kendi menüsünü çizmez.

| Modül | Script | npm | İçinde |
|---|---|---|---|
| Pano | `pano.js` | `pano()` | İş kartları (Yeni, Yapılıyor, Bekliyor, Çözüldü), kart detayı, karttan **Müşteriye bağlan** |
| Kodla bağlan | `destek.js` | `destek()` | Müşterinin 6 haneli koduyla canlı destek ekranı |
| Oturumlar | `oturumlar.js` | `oturumlar()` | Geçmiş destek oturumları ve detayları |
| Personel | `personel.js` | `personel()` | Personel listesi, aktif/pasif |

Modülleri sadece personelin görebildiği sayfalara koyun. Hepsi aynı token ile açılır.

**Script ile (PHP, .NET MVC, düz HTML…)**: Her modül tek satırdır. Örneğin sadece pano:

```html
<script src="https://destek.firmaniz.com/pano.js"
  data-token="<?= webDestekToken($personel) ?>"
  data-lang="tr"
  data-theme="light"></script>
```

Sadece canlı destek isteyen bir firma yalnızca `destek.js` koyar:

```html
<script src="https://destek.firmaniz.com/destek.js"
  data-token="<?= webDestekToken($personel) ?>"
  data-links='{"Faturalar":"/faturalar","Hesabım":"/hesap"}'></script>
```

**npm ile (Next.js, Angular, React, Vue)**: Tek paket kurulur, her modül ayrı bir fonksiyondur:

```
npm install web-destek
```

```js
import { pano, destek, oturumlar, personel } from 'web-destek';

const { token } = await (await fetch('/api/destek-token', { method: 'POST' })).json();
const modul = pano(document.getElementById('pano'), {
  server: 'https://destek.firmaniz.com',
  token,
  lang: 'tr',
  theme: 'light',
});
// Sayfadan çıkarken: modul.destroy();
```

Token'ı backend'inizde, sadece giriş yapmış personele açık bir uç noktadan verin:

```js
// Backend (örnek Express)
app.post('/api/destek-token', personelGirisiGerekli, (req, res) => {
  res.json({ token: webDestekToken(req.personel) });
});
```

Angular örneği:

```ts
import { Component, ElementRef, OnDestroy, viewChild } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { pano, Modul } from 'web-destek';

@Component({
  selector: 'app-pano',
  standalone: true,
  template: `<div #kutu></div>`,
})
export class PanoComponent implements OnDestroy {
  kutu = viewChild.required<ElementRef<HTMLElement>>('kutu');
  modul?: Modul;

  constructor(http: HttpClient) {
    http.post<{ token: string }>('/api/destek-token', {}).subscribe(({ token }) => {
      this.modul = pano(this.kutu().nativeElement, { server: 'https://destek.firmaniz.com', token, theme: 'light' });
    });
  }

  ngOnDestroy() {
    this.modul?.destroy();
  }
}
```

Ayarların hepsi isteğe bağlıdır (script'te `data-…`, npm'de aynı adla seçenek):

| Ayar | Açıklama |
|---|---|
| `lang` | `tr` (varsayılan) veya `en`. |
| `theme` | `dark` (varsayılan), `light` veya `auto` (personelin sistem ayarını izler). |
| `accent` | Ana renk, örneğin `#2563eb`. Düğme yazısının rengi otomatik seçilir. |
| `height` | Verilmezse kutu modülün yüksekliğine göre kendiliğinden ayarlanır. Bütün sayfayı kaplaması için `100vh` yazın. |
| `links` | Kodla bağlan: hızlı sayfa geçiş butonları. Adresler müşterinin sitesine göredir. |
| `support` | Pano: canlı destek kullanmıyorsanız script'te `data-support="off"`, npm'de `support: false`. **Kodla bağlan** ve **Müşteriye bağlan** gizlenir. |

`lang`, `theme` ve `accent` ayarları 3. adımdaki `client.js` etiketinde de çalışır ve müşterinin gördüğü **Destek al** kutusunu değiştirir. `client.js`'te `data-lang` verilmezse sayfanın kendi dili (`<html lang>`) kullanılır. npm ile müşteri sitesine eklemek için: `import { destekButonu } from 'web-destek'; destekButonu({ server: 'https://destek.firmaniz.com' });`

Eski `panel.js` etiketi çalışmaya devam eder (`data-view="pano"` pano, yoksa kodla bağlan).

Token süresi dolunca panoda "Oturum süresi doldu, paneli yenileyin" yazar. Sayfayı yenilemek yeni bir token üretir.

## 5. Hataları panoya gönderin (isteğe bağlı)

Backend'iniz yakaladığı hataları bu uca gönderirse panoda **Yeni** sütununda bir kart açılır. Aynı hata tek kartta toplanır ve tekrar sayısı artar. Çözüldü'ye taşınmış bir hata tekrar gelirse kart yeniden açılır.

```bash
curl -X POST https://destek.firmaniz.com/api/cards \
  -H "Content-Type: application/json" \
  -d "{\"secret\":\"$WEB_DESTEK_SECRET\",\"title\":\"Fatura servisi 500 döndü\",\"message\":\"Timeout after 30s\",\"details\":{\"path\":\"/api/fatura\"}}"
```

Cevap: `{"id":42,"created":true,"occurrenceCount":1}`

| Alan | Açıklama |
|---|---|
| `secret` | Gizli anahtar (zorunlu). Bu istek de sadece backend'den yapılmalı. |
| `title` | Kartın başlığı (zorunlu, en fazla 300 karakter). |
| `message` | Kartın açıklaması, örneğin hata mesajı veya stack trace. |
| `kind` | `hata` (varsayılan) veya `talep`. |
| `fingerprint` | Hangi hataların aynı sayılacağı (en fazla 64 karakter). Vermezseniz tür ve başlıktan üretilir. |
| `details` | Serbest JSON nesnesi. Kartta "son gelen detay" olarak görünür. |
| `customer` | Müşteri bilgisi (serbest metin). |

Node.js, PHP ve .NET için hazır hata yakalayıcı örnekleri sunucunuzun ana adresindeki rehberdedir.

## Kullanım

**Pano:** Kartlar dört sütundadır: Yeni, Yapılıyor, Bekliyor, Çözüldü. Kartları sürükleyerek taşıyın, açıp personele atayın, müşteri bilgisini ve yorumları yazın. Pano birkaç saniyede bir kendini yeniler. **Personel** sekmesinden işten ayrılan birini pasif yapabilirsiniz; atama listesinden çıkar, geçmiş kayıtlarda adı kalır.

**Canlı destek:**

1. Müşteri sitenizde sağ alttaki **Destek al** butonuna basar ve 6 haneli bir kod görür.
2. Kodu destek personelinize söyler (telefon, WhatsApp vb.).
3. Personel bir kartın içinden **Müşteriye bağlan**'a ya da panodaki veya ayrı eklenmiş **Kodla bağlan** ekranını açar, kodu yazıp **Bağlan**'a basar. Karttan açılan oturum o karta kaydedilir.
4. Müşterinin ekranında **İzin ver / Reddet** sorusu çıkar.
5. Müşteri izin verince personel sayfayı canlı görür, tıklar, yazar ve sayfa değiştirir. Müşteri, personelin imlecini kırmızı bir nokta olarak görür.
6. İki taraf da istediği an **Bağlantıyı kes** ile oturumu bitirir.

Kod tek kullanımlıktır. Kullanılmazsa 5 dakikada geçersiz olur.

## Kayıtlar

Her oturum veritabanına tek satır olarak yazılır: kim bağlandı, hangi müşteri ve kart, başlangıç, bitiş, süre ve kimin bitirdiği. Panodaki **Oturumlar** sekmesinden personele ve tarihe göre listeleyebilirsiniz.

Oturumun adım adım detayı (müşterinin izin verdiği an, açılan sayfalar, personelin tıklamaları, yazdıkları ve sayfa geçişleri) oturum bitince bir dosya olarak seçtiğiniz depoya ya da `data/detaylar` klasörüne yazılır. Paneldeki **Detay** düğmesi bu dosyayı 15 dakika geçerli bir bağlantıyla açar. Sunucu bir oturum sırasında kapanırsa, açılışta o oturum "Yarım kaldı" olarak kaydedilir. Kart, TC kimlik ve telefon gibi 10 ve üzeri rakamlı değerler `[gizli]` olarak yazılır. Şifreler ve müşterinin kendi yazdıkları kaydedilmez.

## Güncelleme

```bash
docker compose pull
docker compose up -d
```

Yeni sürüm veritabanı tablolarında değişiklik gerektiriyorsa bunlar açılışta kendiliğinden uygulanır. Uygulanamazsa sunucu açılmaz ve sebebi `docker compose logs web-destek` çıktısında yazar. Güncellemeden önce `yedek/` klasöründe güncel bir yedek olduğundan emin olun.

### Yedekten geri dönme

```bash
gunzip -c yedek/webdestek-2026-12-17.sql.gz | docker compose exec -T postgres psql -U webdestek -d webdestek
```

Bunu boş bir veritabanına uygulayın (örneğin `postgres/` klasörünü başka bir yere taşıyıp `docker compose up -d` ile yeniden oluşturduktan sonra).

## Ayarları değiştirme

- **Yeni site adresi eklemek:** `data/config.json` dosyasındaki `allowedOrigins` listesine ekleyin ve `docker compose restart` çalıştırın.
- **Gizli anahtarı yenilemek veya kaybettiyseniz:** `data/config.json` dosyasını silin ve `docker compose restart` çalıştırın. Loglarda yeni bir kurulum linki çıkar. Kendi veritabanınızı kullanıyorsanız sihirbaz veritabanı bilgilerini tekrar sorar; kartlarınız ve kayıtlarınız veritabanında kaldığı için kaybolmaz. Yeni anahtarı backend'inize girmeyi unutmayın.
- **Portu değiştirmek:** `docker-compose.yml` içinde `"3000:3000"` satırını örneğin `"8080:3000"` yapın.

## Sorun giderme

| Belirti | Neden ve çözüm |
|---|---|
| Sitede **Destek al** butonu çıkmıyor | Script satırı eklenmemiş ya da sunucu adresi yanlış. Tarayıcının geliştirici konsolunda `client.js` hatalarına bakın. |
| Butona basınca kod gelmiyor, konsolda `Web Destek: origin not allowed` | Sitenin adresi kurulumda girilmemiş. Yukarıdaki "Yeni site adresi eklemek" adımını uygulayın. Adres `https://` dahil tam olarak eşleşmeli (`www` olan ve olmayan ayrı sayılır). |
| Sunucu açılmıyor, logda "Veritabanı açılamadı" | Veritabanı bilgileri yanlış ya da veritabanı ulaşılamıyor. Kendi veritabanınızı kullanıyorsanız `data/config.json` içindeki `db` bölümünü düzeltin ve `docker compose restart` çalıştırın. |
| Panoda "Detay" açılmıyor | S3 deposunun adresi personelin tarayıcısından erişilebilir olmalı. Bağlantı 15 dakika geçerlidir; süre dolduysa düğmeye yeniden basın. |
| Panelde "Bu panel doğrudan açılmaz" yazıyor | Panel token olmadan açılmış. Paneli 4. adımdaki gibi personel programınızın içinden açın. |
| Panelde "Oturum süresi doldu, paneli yenileyin" | Token'ın 8 saati doldu. Sayfayı yenileyin. |
| Panelde "Kod geçersiz veya kullanılmış" | Kodun 5 dakikası dolmuş ya da kod daha önce kullanılmış. Müşteri yeniden **Destek al**'a bassın. |
| Token isteği `401` dönüyor ya da pano "Oturum süresi doldu" diyor | Gizli anahtar yanlış, token HS256 ile imzalanmamış, `staff` ya da `exp` eksik veya `exp` 8 saatten uzun. `WEB_DESTEK_SECRET` değerini ve sunucu saatini kontrol edin. |
| Bağlantı kuruluyor ama ekran gelmiyor | Proxy WebSocket'e izin vermiyor. 1. adımdaki HTTPS ayarına bakın (`Upgrade`, `Connection` ve `Host` başlıkları). |

## Sınırlar

- Sistem sadece script'in eklendiği sitenin sayfalarında çalışır. Müşteri başka bir siteye ya da sekmeye geçerse görüntü gelmez.
- Açık canlı destek bağlantıları sunucunun belleğinde tutulur. Sunucu yeniden başlarsa açık oturumlar kapanır ve personelin panoyu yenilemesi gerekir. Kartlar, ayarlar ve kayıtlar korunur.
