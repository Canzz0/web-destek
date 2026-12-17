# Web Destek Kurulumu

Web Destek, müşterileriniz sitenizdeyken destek ekibinizin onların ekranını canlı görmesini ve onların yerine tıklayıp yazmasını sağlar. Müşteri sağ alttaki **Destek al** butonuna basar ve 6 haneli bir kod alır. Personeliniz bu kodu panele girer, müşteri izin verince bağlantı kurulur.

Kurulum dört adımdır:

1. Sunucuyu Docker ile çalıştırın.
2. Kurulum sihirbazını tamamlayın.
3. Müşteri sitenize tek satır script ekleyin.
4. Personel programınıza paneli ekleyin.

## Gereksinimler

- Docker ve Docker Compose yüklü bir sunucu (Linux, Intel veya ARM)
- Bu sunucu için bir alan adı (örn. `destek.firmaniz.com`) ve HTTPS
- Personel programınızda bir backend (Node.js, PHP, .NET, Java… hangisi olursa)

## 1. Sunucuyu çalıştırın

Size verilen `docker-compose.yml` dosyasını sunucuda boş bir klasöre koyun ve şunu çalıştırın:

```bash
docker compose up -d
```

Sunucu `3000` portunda açılır. Ayarlar ve kayıtlar aynı klasördeki `data/` klasörüne yazılır. Bu klasörü silmeyin ve yedekleyin.

Docker Compose kullanmıyorsanız tek komutla da çalıştırabilirsiniz:

```bash
docker run -d --name web-destek -p 3000:3000 -v web-destek-data:/data --restart unless-stopped ghcr.io/canzz0/web-destek:latest
```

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

Sihirbaz bir tek şey sorar: **Destek butonunun görüneceği site adresleri.** Her satıra bir adres yazın, örneğin:

```
https://www.firmaniz.com
https://uygulama.firmaniz.com
```

**Kurulumu tamamla**'ya basınca size bir **gizli anahtar** verilir.

> Gizli anahtar sadece bu ekranda bir kez gösterilir. Hemen kopyalayın ve personel programınızın backend'inde `WEB_DESTEK_SECRET` ortam değişkeni olarak saklayın. Tarayıcıya, ön yüz koduna veya Git'e koymayın.

Sihirbazın altında, aşağıdaki 3. ve 4. adımların sunucu adresiniz doldurulmuş hâli de çıkar. Bu rehbere daha sonra da sunucunun ana adresinden (`https://destek.firmaniz.com`) ulaşabilirsiniz. Gizli anahtar orada tekrar gösterilmez.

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

## 4. Personel programınıza paneli ekleyin

Personeliniz kendi programınıza kendi kullanıcı adı ve şifresiyle giriş yapar. Web Destek için ayrı bir şifre yoktur. Bunun yerine backend'iniz, giriş yapmış personel için destek sunucusundan 8 saat geçerli bir **token** alır ve paneli bu token ile açar.

### 4a. Token alın (sadece backend'de)

`staff` alanına personelin adını veya kullanıcı adını yazın. Bu değer kayıtlarda "kim bağlandı" olarak görünür.

**curl** (deneme için):

```bash
curl -X POST https://destek.firmaniz.com/api/staff-token \
  -H "Content-Type: application/json" \
  -d "{\"secret\":\"$WEB_DESTEK_SECRET\",\"staff\":\"ayse.yilmaz\"}"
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

### 4b. Paneli gösterin

Paneli sadece personelin görebildiği bir sayfaya koyun.

**Sunucuda üretilen sayfalar (PHP, .NET MVC…)**:

```html
<script src="https://destek.firmaniz.com/panel.js"
  data-token="<?= webDestekToken($personel->kullaniciAdi) ?>"
  data-height="720px"
  data-links='{"Faturalar":"/faturalar","Hesabım":"/hesap"}'></script>
```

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
  return <iframe src={`https://destek.firmaniz.com/panel.html#token=${token}`} style={{ width: '100%', height: 720, border: 0 }} />;
}
```

**Angular, React, Vue ve diğerleri**: Token'ı kendi backend'inizdeki bir uç noktadan (4a'daki fonksiyonu çağıran) alın ve şu iframe'i gösterin:

```html
<iframe src="https://destek.firmaniz.com/panel.html#token=TOKEN" style="width:100%;height:720px;border:0"></iframe>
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
      this.url = sanitizer.bypassSecurityTrustResourceUrl(`https://destek.firmaniz.com/panel.html#token=${token}`);
    });
  }
}
```

Token 8 saat geçerlidir. Süresi dolunca panelde "Oturum süresi doldu, paneli yenileyin" yazar. Sayfayı yenilemek yeni bir token alır.

## Kullanım

1. Müşteri sitenizde sağ alttaki **Destek al** butonuna basar ve 6 haneli bir kod görür.
2. Kodu destek personelinize söyler (telefon, WhatsApp vb.).
3. Personel kodu panele yazıp **Bağlan**'a basar.
4. Müşterinin ekranında **İzin ver / Reddet** sorusu çıkar.
5. Müşteri izin verince personel sayfayı canlı görür, tıklar, yazar ve sayfa değiştirir. Müşteri, personelin imlecini kırmızı bir nokta olarak görür.
6. İki taraf da istediği an **Bağlantıyı kes** ile oturumu bitirir.

Kod tek kullanımlıktır. Kullanılmazsa 5 dakikada geçersiz olur.

## Kayıtlar

Her bağlantı ve personelin yaptığı her işlem `data/audit.log` dosyasına satır satır yazılır:

```bash
docker compose exec web-destek cat /data/audit.log
```

Kaydedilenler: personelin token alması, oturuma bağlanma ve bitirme (kim, hangi kod, ne kadar sürdü), müşterinin izin verdiği an, açılan sayfalar, personelin tıklamaları, yazdıkları ve sayfa geçişleri. Kart, TC kimlik ve telefon gibi 10 ve üzeri rakamlı değerler `[gizli]` olarak yazılır. Şifreler ve müşterinin kendi yazdıkları kaydedilmez.

## Güncelleme

```bash
docker compose pull
docker compose up -d
```

Ayarlarınız ve kayıtlarınız `data/` klasöründe kalır.

## Ayarları değiştirme

- **Yeni site adresi eklemek:** `data/config.json` dosyasındaki `allowedOrigins` listesine ekleyin ve `docker compose restart` çalıştırın.
- **Gizli anahtarı yenilemek veya kaybettiyseniz:** `data/config.json` dosyasını silin ve `docker compose restart` çalıştırın. Loglarda yeni bir kurulum linki çıkar. Yeni anahtarı backend'inize girmeyi unutmayın.
- **Portu değiştirmek:** `docker-compose.yml` içinde `"3000:3000"` satırını örneğin `"8080:3000"` yapın.

## Sorun giderme

| Belirti | Neden ve çözüm |
|---|---|
| Sitede **Destek al** butonu çıkmıyor | Script satırı eklenmemiş ya da sunucu adresi yanlış. Tarayıcının geliştirici konsolunda `client.js` hatalarına bakın. |
| Butona basınca kod gelmiyor, konsolda `Web Destek: origin not allowed` | Sitenin adresi kurulumda girilmemiş. Yukarıdaki "Yeni site adresi eklemek" adımını uygulayın. Adres `https://` dahil tam olarak eşleşmeli (`www` olan ve olmayan ayrı sayılır). |
| Panelde "Bu panel doğrudan açılmaz" yazıyor | Panel token olmadan açılmış. Paneli 4. adımdaki gibi personel programınızın içinden açın. |
| Panelde "Oturum süresi doldu, paneli yenileyin" | Token'ın 8 saati doldu. Sayfayı yenileyin. |
| Panelde "Kod geçersiz veya kullanılmış" | Kodun 5 dakikası dolmuş ya da kod daha önce kullanılmış. Müşteri yeniden **Destek al**'a bassın. |
| Token isteği `401` dönüyor | Gizli anahtar yanlış. `WEB_DESTEK_SECRET` değerini kontrol edin. |
| Bağlantı kuruluyor ama ekran gelmiyor | Proxy WebSocket'e izin vermiyor. 1. adımdaki HTTPS ayarına bakın (`Upgrade`, `Connection` ve `Host` başlıkları). |

## Sınırlar

- Sistem sadece script'in eklendiği sitenin sayfalarında çalışır. Müşteri başka bir siteye ya da sekmeye geçerse görüntü gelmez.
- Oturumlar sunucunun belleğinde tutulur. Sunucu yeniden başlarsa açık oturumlar kapanır ve personelin paneli yenilemesi gerekir. Ayarlar ve kayıtlar korunur.
