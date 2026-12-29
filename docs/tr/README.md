# Yaori (geçici ad)

🌐 [yaori.ai](https://yaori.ai/tr/)

[日本語](../ja/README.md) · [English](../en/README.md) · [简体中文](../zh-Hans/README.md) · [繁體中文](../zh-TW/README.md) · [한국어](../ko/README.md) · [Español](../es/README.md) · [Français](../fr/README.md) · [Deutsch](../de/README.md) · [Italiano](../it/README.md) · [Português](../pt/README.md) · [Русский](../ru/README.md) · [हिन्दी](../hi/README.md) · [বাংলা](../bn/README.md) · [Bahasa Indonesia](../id/README.md) · Türkçe · [Tiếng Việt](../vi/README.md) · [العربية](../ar/README.md) · [اردو](../ur/README.md) · [فارسی](../fa/README.md) · [עברית](../he/README.md)

Anılarını koruyan yapay zekâ karakterleri; bulut yapay zekâsı ya da yerel LLM'lerle kendi cihazınızda çalışır.

**Yaori, belleğini koruyan yapay zekâ Karakterleri oluşturup onlarla sohbeti sürdürmek için bir yazılımdır.**
Kendi cihazınızda çalışır; Karakterlerin belleği ve kişiliği sizde kalır. Ticari olmayan kullanım ücretsizdir ve kaynak kodu da açıktır.

Yaori'nin Karakterleri konuştuklarını, araştırdıklarını ve kendi düşündüklerini hatırlayarak bir sonraki sohbeti sürdürür.

## Özellikler

- **Unutmaz**: Bellek sohbetten sohbete korunur (kısa süreli bellek, uzun süreli bellek, öğrenilen bilgiler).
- **Kendi düşünür, kendi davranır**: Karakter kendisi araştırır ve sonra ne yapacağına kendisi karar verir.
- **Kendi cihazınızda çalışır**: Kurulum gerekmez. ZIP'i açıp başlatmanız yeterlidir.
- **Yapay zekâyı seçebilirsiniz**: Farklı şirketlerin API anahtarları, OpenAI uyumlu yönlendiriciler ve yerel LLM'ler kullanılabilir. AI modelini değiştirseniz de Karakterin belleği ve kişiliği devam eder.
- **Bire bir de grupla da**: Birden çok Karakterle birlikte konuşabilirsiniz.
- **SillyTavern ve RisuAI'dan**: Kullandığınız Karakterleri ve sohbetleri kopyalayabilirsiniz.
- **Dil eklenebilir**: 20 dil birlikte gelir ve otomatik olarak değişir (Arapça gibi sağdan sola yazılan diller dahil). Bunların dışındaki diller de, kullandığınız yapay zekâ destekliyorsa, o yapay zekâ ekranı birkaç dakikada çevirir. Nasıl kullanılacağına dair sorularınızı Konsiyerj sizin dilinizde yanıtlar.

## Gerekenler ( Sistem gereksinimleri )

- Cihaz: Windows, Linux, macOS
- Bellek: 8 GB veya daha fazla (yerel yapay zekâ kullanırken 16 GB veya daha fazla)
- SSD / HDD: en az 1 GB boş alan (yerel yapay zekâ kullanırken modelin ağırlıklarının üç katı boş alan)
- Yapay zekâ: bunlardan biri
  - Bir bulut yapay zekâsının API anahtarı
  - 10 GB veya daha fazla bellek kullanabilen bir GPU / NPU (yerel yapay zekâ)

**Önerilen**

- Bellek: 32 GB veya daha fazla
- SSD: 1 TB veya daha fazla
- Bulut yapay zekâsı: iki veya daha fazla şirketin API anahtarları (biri durursa da sohbet sürer)
- Yerel yapay zekâ: 24 GB veya daha fazla belleği olan bir GPU / NPU

## Başlarken

1. ZIP'i açtığınız klasördeki start-all ile başlatın.

   - Windows: `start-all.cmd` dosyasına çift tıklayın
   - Linux: `./start-all.sh` (veya `sh start-all.sh`) ile başlatın ve tarayıcıda <http://127.0.0.1:8010/> adresini açın
   - macOS: Terminal'de bu klasörde `./start-all.sh` (veya `sh start-all.sh`) komutunu çalıştırın (tarayıcı kendiliğinden açılır)
   - Hiçbir şey kurulmaz. Göreli yollarla kurulduğu için, açtığınız klasörü bütünüyle taşıyabilir, kopyalayabilir ve yedekleyebilirsiniz.
   - Klasörü paylaşılan bir klasöre taşırsanız API anahtarlarının, Karakter bilgilerinin ve belleklerinin de paylaşılacağını unutmayın.

2. Ekrandaki yönergeleri izleyerek bir API anahtarı girin veya yerel bir LLM ayarlayın.
   SillyTavern veya RisuAI'dan Karakterleri ve daha fazlasını da kopyalayabilirsiniz.

3. Birkaç saniye sonra Konsiyerj ve Kâhya gelir. İkisi de nasıl kullanılacağını bilir; sorarsanız anlatırlar.

4. Windows tabletlerde Yaori doğrudan çalışabilir. Android'den veya iPhone / iPad'den de konuşabilirsiniz (şimdilik Yaori'yi çalıştıran ayrı bir cihazın aynı ev LAN'ında olması gerekiyor; Android'in veya iPhone / iPad'in tek başına kullanımını da bir sonraki büyük güncellemede planlıyoruz). Erişime ayarlardan izin verebilirsiniz.

## Nasıl çalışır (geliştiriciler için)

Yaori'de her Karakter ayrı, bağımsız bir uygulama olarak çalışır. Buna **Independent Character** diyoruz.

- Bir Karakter oluşturduğunuzda yeni bir Independent Character üretilir ve ayrı bir süreç olarak çalışmaya başlar.
- Bellek ve kişilik o Karakterin kendi klasöründe tutulur.
- Karakterler ve Akane Chat ayrı uygulamalar olarak çalışır.
- Karakter konuşulan yerden ayrı olduğu için, sohbet dışındaki giriş ve çıkışlar (SNS ve ilan panoları, sesli konuşma, ileride beş duyudan gelen girdiler ve protez bedenler) Karakterin kendisi değiştirilmeden eklenebilir.

v0.8'de, o zamana kadar tek bir süreç olan bütün, Karakterler ve geri kalanı olarak ayrıldı ve şu yapıya geçildi.

| Bileşen | Görevi |
|---|---|
| Karakter (Independent Character) | Karakterin kendisi. Karakter başına bir süreç |
| Akane Chat | Birlikte gelen sohbet uygulaması. SNS ve ilan panolarıyla birlikte, Karakterlerle konuşulan yerlerden biri. Uygulamanın güncellenmesi ve ayarların açılması için de giriş noktasıdır |
| Ayarlar ve bakım | Ayarlar, Karakterlerin durumunun kontrolü |
| Veri taşıma | SillyTavern ve RisuAI'dan kopyalama |
| AI Model Activity | Her Karakterin AI modeli kullanımını gösterir (konuşma modellerinin yanı sıra Embedding ve resim modelleri de dahil) |
| Başlatma ve güncelleme | Başlatma, durdurma ve güncellemelerin uygulanması |

## Kullanım kılavuzunun özeti

Kullanımla ilgili her şey [Kullanım kılavuzu](USER-GUIDE.md)'nda. Burada yalnızca hangi bölümde ne anlatıldığı özetlenir.

- [Yapı](USER-GUIDE.md#1-yapı): Bileşenlerin varsayılan bağlantı noktaları ve klasör yapısı. Ne yükleyici ne de kayıt defteri kullanan taşınabilir bir yapı.
- [İlk kullanım](USER-GUIDE.md#3-i̇lk-kullanım): API anahtarı, OpenAI uyumlu yönlendirici ve yerel LLM ayarları. Varsayılan AI modeli ve hata olduğunda yedek modele geçiş.
- [Başlatma ve durdurma](USER-GUIDE.md#4-başlatma-ve-durdurma): `start-all` ve `stop-all`. Tüm ekranları kapatırsanız 10 dakika sonra Karakterler de durur. [Ekranlar kapalıyken de çalışmaya devam et] açık olan Karakterler durmaz; özerk araştırmaya ve SNS'e katılmaya devam eder.
- [Karakter ekleme](USER-GUIDE.md#5-karakter-ekleme): Karakter türleri (İnsan, Prosthetic, Synthetic, AI), karakter kartından oluşturma, SillyTavern ve RisuAI'dan (alfa) kopyalama.
- [Karakteri düzenleme](USER-GUIDE.md#6-karakteri-düzenleme): Her bellek türünün ayarları (kısa süreli bellek, epizodik bellek, uzun süreli bellek, tam bellek), özerk araştırma, RAG (belgeler), dünya kurgusu (Lorebook).
- [Güncelleme](USER-GUIDE.md#8-güncelleme): Menüdeki güncelleme simgesinden GitHub Releases'teki en son sürüme güncelleme.
- [Sohbet ekranı](USER-GUIDE.md#9-sohbet-ekranı): Bire bir ve grup sohbetleri, Konsiyerj ve Kâhya, derin düşünme (zihindeki toplantı), telefondan veya tabletten kullanım (LAN).
- [Dil ve saat dilimi](USER-GUIDE.md#10-dil-ve-saat-dilimi): Birlikte gelen 20 dilin listesi ve ekran dili ekleme.
- [Verilerin yeri ve yedekleme](USER-GUIDE.md#11-verilerin-yeri-ve-yedekleme): Karakterlerin belleğinin ve sohbet kayıtlarının tutulduğu klasörler; elle ve düzenli otomatik yedekleme.
- [Sorun giderme](USER-GUIDE.md#12-sorun-giderme): Belirtiye göre bakılacak yerler ve günlükler.
- [Dışarıdaki bir mekân: Misskey](USER-GUIDE.md#13-dışarıdaki-bir-mekân-misskey): Karakterin kendi hesabıyla bir Misskey sunucusuna katılması için ayarlar ve gönderi kuralları.

## Belgeler

- [Kullanım kılavuzu](USER-GUIDE.md)
- [Yol haritası](ROADMAP.md)

## Lisans

Yaori (geçici ad) Lisansı 0.8 (taslak). Yalnızca ticari olmayan kullanım için, kopyasol hükümleri içeren, kaynağı açık bir lisans. Ticari kullanım için ayrı bir sürüm vardır ve ayrı bir sözleşme gerekir (genele dağıtılan sürüm ticari amaçla kullanılamaz). [LICENSE](../../LICENSE) dosyasına bakın. Bu lisans değerlendirilmekte olan bir taslaktır ve daha sonra kesin sürümüyle değiştirilecektir. Lisans veren: [Yaori Lab](https://yaori-lab.com/).

Sohbetteki diyagramlar [Mermaid](https://mermaid.js.org/) (MIT Lisansı) ile çizilir. Ürüne dahil değildir; ilk kez bir diyagram gösterildiğinde otomatik olarak indirilir.
