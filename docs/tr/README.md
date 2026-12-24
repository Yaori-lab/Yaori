# Yaori (geçici ad), AkaneChat (eski ad)

[日本語](../ja/README.md) / [English](../en/README.md)

Belleği kesintisiz süren ve unutmayan Karakterler oluşturun ve onlarla etkileşim kurun.
Her karakter kendi başına düşünür ve davranır.

## Gerekenler

- Windows veya Linux
- SSD'de boş alan:
  - Yaori'nin kendisi: yaklaşık 30 MB.
  - Yaori'nin çalıştığı Node.js: Bu bilgisayarda yoksa (ya da eskiyse) `start-all`, onu bu klasöre (`servers/local/node`) indirip onunla çalışmayı önerir (önce lisansı gösterip sorar): Windows'ta yaklaşık 120 MB, Linux'ta 240 MB (açılırken yaklaşık 160 MB / 300 MB).
  - Sohbetler, anılar ve resimler için yer; kullandıkça büyür.
  - Yerel bir LLM ya da başka bir yerel model: güvenli olması için ağırlıklarının yaklaşık üç katı (kurulurken indirilen dosya ve ondan yapılan dosya aynı anda diskte durur).
- Bir API anahtarı veya yerel bir LLM ortamı (10 GB veya daha fazla VRAM)

## Başlarken

1. ZIP'i açtığınız klasördeki start-all ile başlatın.
   - Windows: `start-all.cmd` dosyasına çift tıklayın
   - Linux: `./start-all.sh` (veya `sh start-all.sh`)
   - Linux'ta tarayıcıda <http://127.0.0.1:8010/> adresini açın
   - Hiçbir şey kurulmaz. Klasörü istediğiniz yere taşıyın

2. Yönergeleri izleyerek bir API anahtarı girin veya yerel bir LLM ayarlayın.
   ※ SillyTavern veya RisuAI'dan da taşınabilirsiniz.

3. Birkaç saniye sonra konsiyerj ve kâhya gelir ve nasıl kullanılacağını anlatır.

4. Evde bir LAN kurduysanız, ayarlardan telefon veya tabletten erişime izin verebilirsiniz.

## Lisans

Yaori (geçici ad) Lisansı 0.8 (taslak). Yalnızca ticari olmayan kullanım için, kopyasol hükümleri içeren, kaynağı açık bir lisans. Ticari kullanım için ayrı bir sözleşme gerekir. [LICENSE](../../LICENSE) dosyasına bakın. Bu lisans değerlendirilmekte olan bir taslaktır ve daha sonra kesin sürümüyle değiştirilecektir.
