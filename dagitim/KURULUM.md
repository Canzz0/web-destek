# Web Destek Kurulumu

Web Destek, destek ekibinizin işlerini bir panoda takip etmesini ve müşterileriniz sitenizdeyken onların ekranını canlı görüp onların yerine tıklayıp yazmasını sağlar. Müşteri sağ alttaki **Destek al** butonuna basar ve 6 haneli bir kod alır. Personeliniz bu kodu panoya girer (isterse bir iş kartının içinden), müşteri izin verince bağlantı kurulur.

Her şey sizin sunucunuzda çalışır. Müşteri verileriniz, kartlarınız ve kayıtlarınız hiçbir zaman yazılım sağlayıcınızın sunucularına gitmez.

Kurulum dört adımdır, beşincisi isteğe bağlıdır:

1. Sunucuyu Docker ile çalıştırın.
2. Kurulum sihirbazını tamamlayın.
3. Müşteri sitenize tek satır script ekleyin.
4. Personel programınıza panoyu ekleyin.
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

### Gizlilik

- Şifre alanları personele maskeli görünür. Personel şifre alanına yazamaz.
- Personelin hiç görmemesi gereken bir alana `rr-block` sınıfını ekleyin. Bu alan panelde boş bir kutu olarak görünür:
  ```html
  <div class="rr-block">Kart bilgileri…</div>
  ```
- Bir alana `data-destek-gizle` eklerseniz, personelin o alana yazdığı değer kayıtlara `[gizli]` olarak geçer.

## 4. Personel programınıza panoyu ekleyin

Personeliniz kendi programınıza kendi kullanıcı adı ve şifresiyle giriş yapar. Web Destek için ayrı bir şifre yoktur. Bunun yerine backend'iniz, giriş yapmış personel için destek sunucusundan 8 saat geçerli bir **token** alır ve panoyu bu token ile açar. Panoya kimin gireceğine sizin sisteminiz karar verir: token'ı olmayan hiçbir istek kabul edilmez.

### 4a. Token alın (sadece backend'de)

- `staff`: personelin değişmeyen kimliği (kullanıcı adı veya id). Kayıtlarda "kim bağlandı" olarak görünür.
- `name` (isteğe bağlı): panoda görünen adı. Personel ilk token'ında panodaki personel listesine eklenir ve kartlar ona atanabilir.
- `expiresIn` (isteğe bağlı): token'ın saniye cinsinden süresi, en fazla 8 saat. Örneğin yazılım sağlayıcınızın destek ekibine geçici erişim verirken `3600` yazın.

**curl** (deneme için):

```bash
curl -X POST https://destek.firmaniz.com/api/staff-token \
  -H "Content-Type: application/json" \
  -d "{\"secret\":\"$WEB_DESTEK_SECRET\",\"staff\":\"ayse.yilmaz\",\"name\":\"Ayşe Yılmaz\"}"
```

Cevap: `{"token":"…","expiresIn":28800}`

**Node.js**

```js
async function webDestekToken(staff) {
  const res = await fetch('https://destek.firmaniz.com/api/staff-token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ secret: process.env.WEB_DESTEK_SECRET, staff }),
  });
  if (!res.ok) throw new Error('Web Destek token alınamadı');
  return (await res.json()).token;
}
```

**PHP**

```php
function webDestekToken(string $staff): string {
    $ch = curl_init('https://destek.firmaniz.com/api/staff-token');
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
        CURLOPT_POSTFIELDS => json_encode(['secret' => getenv('WEB_DESTEK_SECRET'), 'staff' => $staff]),
    ]);
    $data = json_decode(curl_exec($ch), true);
    curl_close($ch);
    return $data['token'];
}
```

**.NET (C#)**

```csharp
static async Task<string> WebDestekToken(HttpClient http, string staff)
{
    var res = await http.PostAsJsonAsync("https://destek.firmaniz.com/api/staff-token", new
    {
        secret = Environment.GetEnvironmentVariable("WEB_DESTEK_SECRET"),
        staff
    });
    res.EnsureSuccessStatusCode();
    var data = await res.Content.ReadFromJsonAsync<JsonElement>();
    return data.GetProperty("token").GetString()!;
}
```

### 4b. Panoyu gösterin

Panoyu sadece personelin görebildiği bir sayfaya koyun. Panoda iş kartları, oturum geçmişi ve personel listesi vardır. Personel karttaki **Müşteriye bağlan** ya da üstteki **Kodla bağlan** ile canlı destek ekranına geçer.

**Sunucuda üretilen sayfalar (PHP, .NET MVC…)**:

```html
<script src="https://destek.firmaniz.com/panel.js"
  data-view="pano"
  data-token="<?= webDestekToken($personel->kullaniciAdi) ?>"
  data-height="720px"
  data-links='{"Faturalar":"/faturalar","Hesabım":"/hesap"}'></script>
```

- `data-view`: `pano` yazarsanız pano açılır. Yazmazsanız sadece canlı destek ekranı açılır (eski kurulumlar böyle çalışmaya devam eder).
- `data-height`: Panelin yüksekliği. Varsayılan `720px`. Bütün sayfayı kaplaması için `100vh` yazın.
- `data-links`: Panelde hızlı sayfa geçiş butonları. Adresler müşterinin sitesine göredir. İsteğe bağlıdır.

**Next.js** (Server Component):

```tsx
export default async function DestekPage() {
  const res = await fetch('https://destek.firmaniz.com/api/staff-token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ secret: process.env.WEB_DESTEK_SECRET, staff: 'ayse.yilmaz' }),
    cache: 'no-store',
  });
  const { token } = await res.json();
  return <iframe src={`https://destek.firmaniz.com/pano.html#token=${token}`} style={{ width: '100%', height: 720, border: 0 }} />;
}
```

**Angular, React, Vue ve diğerleri**: Token'ı kendi backend'inizdeki bir uç noktadan (4a'daki fonksiyonu çağıran) alın ve şu iframe'i gösterin:

```html
<iframe src="https://destek.firmaniz.com/pano.html#token=TOKEN" style="width:100%;height:720px;border:0"></iframe>
```

Angular örneği:

```ts
import { Component } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';

@Component({
  selector: 'app-destek',
  standalone: true,
  template: `@if (url) { <iframe [src]="url" style="width:100%;height:720px;border:0"></iframe> }`,
})
export class DestekComponent {
  url?: SafeResourceUrl;

  constructor(http: HttpClient, sanitizer: DomSanitizer) {
    http.post<{ token: string }>('/api/destek-token', {}).subscribe(({ token }) => {
      this.url = sanitizer.bypassSecurityTrustResourceUrl(`https://destek.firmaniz.com/pano.html#token=${token}`);
    });
  }
}
```

iframe örneklerinde sadece canlı destek ekranı için `pano.html` yerine `panel.html` yazın.

Token 8 saat geçerlidir. Süresi dolunca panoda "Oturum süresi doldu, paneli yenileyin" yazar. Sayfayı yenilemek yeni bir token alır.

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
3. Personel bir kartın içinden **Müşteriye bağlan**'a ya da panodaki **Kodla bağlan**'a basar, kodu yazıp **Bağlan**'a basar. Karttan açılan oturum o karta kaydedilir.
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
| Token isteği `401` dönüyor | Gizli anahtar yanlış. `WEB_DESTEK_SECRET` değerini kontrol edin. |
| Bağlantı kuruluyor ama ekran gelmiyor | Proxy WebSocket'e izin vermiyor. 1. adımdaki HTTPS ayarına bakın (`Upgrade`, `Connection` ve `Host` başlıkları). |

## Sınırlar

- Sistem sadece script'in eklendiği sitenin sayfalarında çalışır. Müşteri başka bir siteye ya da sekmeye geçerse görüntü gelmez.
- Açık canlı destek bağlantıları sunucunun belleğinde tutulur. Sunucu yeniden başlarsa açık oturumlar kapanır ve personelin panoyu yenilemesi gerekir. Kartlar, ayarlar ve kayıtlar korunur.
