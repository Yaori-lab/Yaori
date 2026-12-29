# Yaori (tên tạm)

🌐 [yaori.ai](https://yaori.ai/vi/)

[日本語](../ja/README.md) · [English](../en/README.md) · [简体中文](../zh-Hans/README.md) · [繁體中文](../zh-TW/README.md) · [한국어](../ko/README.md) · [Español](../es/README.md) · [Français](../fr/README.md) · [Deutsch](../de/README.md) · [Italiano](../it/README.md) · [Português](../pt/README.md) · [Русский](../ru/README.md) · [हिन्दी](../hi/README.md) · [বাংলা](../bn/README.md) · [Bahasa Indonesia](../id/README.md) · [Türkçe](../tr/README.md) · Tiếng Việt · [العربية](../ar/README.md) · [اردو](../ur/README.md) · [فارسی](../fa/README.md) · [עברית](../he/README.md)

Nhân vật AI giữ được ký ức, chạy trên thiết bị của bạn với AI đám mây hoặc LLM cục bộ.

**Yaori là phần mềm để tạo những nhân vật AI luôn giữ ký ức, và tiếp tục trò chuyện với họ.**
Phần mềm chạy trên thiết bị của chính bạn, ký ức và nhân cách của nhân vật được giữ trong tay bạn. Sử dụng phi thương mại là miễn phí, và mã nguồn cũng được công khai.

Nhân vật của Yaori vẫn nhớ những gì đã nói, đã tìm hiểu và đã tự suy nghĩ, rồi tiếp tục cuộc trò chuyện tiếp theo.

## Đặc điểm

- **Không quên**: Giữ ký ức xuyên qua các cuộc trò chuyện (ký ức ngắn hạn, ký ức dài hạn, kiến thức đã học).
- **Tự suy nghĩ và tự hành động**: Nhân vật tự tìm hiểu và tự quyết định việc tiếp theo sẽ làm.
- **Chạy trên thiết bị của chính bạn**: Không cần cài đặt. Chỉ cần giải nén ZIP và khởi động.
- **Chọn được AI**: Có thể dùng khóa API của nhiều công ty, bộ định tuyến tương thích OpenAI và LLM cục bộ. Dù đổi mô hình AI, ký ức và nhân cách của nhân vật vẫn tiếp nối.
- **Một đối một hay theo nhóm đều được**: Có thể trò chuyện cùng lúc với nhiều nhân vật.
- **Từ SillyTavern, RisuAI**: Có thể sao chép các nhân vật và cuộc trò chuyện bạn đang dùng.
- **Thêm được ngôn ngữ**: Đi kèm 20 ngôn ngữ và tự động chuyển đổi (bao gồm các ngôn ngữ viết từ phải sang trái như tiếng Ả Rập). Với các ngôn ngữ khác, nếu AI bạn đang dùng hỗ trợ, AI đó sẽ dịch màn hình trong vài phút. Về cách dùng, Lễ tân sẽ trả lời bằng ngôn ngữ của bạn.

## Những gì bạn cần ( Yêu cầu hệ thống )

- Thiết bị: Windows, Linux, macOS
- Bộ nhớ: 8 GB trở lên (16 GB trở lên khi dùng AI cục bộ)
- SSD / HDD: trống ít nhất 1 GB (khi dùng AI cục bộ, trống gấp ba lần trọng số của mô hình)
- AI: một trong hai
  - Khóa API của một AI đám mây
  - GPU / NPU dùng được từ 10 GB bộ nhớ trở lên (AI cục bộ)

**Khuyến nghị**

- Bộ nhớ: 32 GB trở lên
- SSD: 1 TB trở lên
- AI đám mây: khóa API của từ hai công ty trở lên (cuộc trò chuyện vẫn tiếp tục dù một bên ngừng)
- AI cục bộ: GPU / NPU 24 GB trở lên

## Bắt đầu

1. Khởi động bằng start-all trong thư mục đã giải nén ZIP.

   - Windows: nhấp đúp vào `start-all.cmd`
   - Linux: khởi động bằng `./start-all.sh` (hoặc `sh start-all.sh`) và mở <http://127.0.0.1:8010/> bằng trình duyệt
   - macOS: trong Terminal, chạy `./start-all.sh` (hoặc `sh start-all.sh`) trong thư mục này (trình duyệt tự mở)
   - Không cài đặt. Vì được xây dựng bằng đường dẫn tương đối, bạn có thể di chuyển, sao chép, sao lưu nguyên cả thư mục đã giải nén.
   - Xin lưu ý: nếu chuyển vào thư mục dùng chung, khóa API cùng thông tin, ký ức của nhân vật v.v. cũng sẽ bị dùng chung.

2. Làm theo hướng dẫn trên màn hình để nhập khóa API, hoặc thiết lập LLM cục bộ.
   Bạn cũng có thể sao chép nhân vật và các dữ liệu khác từ SillyTavern hoặc RisuAI.

3. Vài giây sau, Lễ tân và Quản gia sẽ xuất hiện. Cả hai đều biết cách dùng, nên hãy hỏi, họ sẽ chỉ cho bạn.

4. Máy tính bảng Windows có thể chạy Yaori trực tiếp. Bạn cũng có thể trò chuyện từ Android hoặc iPhone / iPad (hiện tại cần thêm một thiết bị riêng chạy Yaori trong cùng mạng LAN của gia đình, nhưng chúng tôi dự định cho Android và iPhone / iPad dùng độc lập trong bản cập nhật lớn tiếp theo). Có thể cho phép truy cập trong phần cài đặt.

## Cơ chế (dành cho nhà phát triển)

Trong Yaori, mỗi nhân vật chạy như một ứng dụng độc lập. Chúng tôi gọi đó là **Independent Character**.

- Khi tạo nhân vật, một Independent Character mới được tạo ra và bắt đầu chạy như một tiến trình độc lập.
- Ký ức và nhân cách được đặt trong thư mục riêng của chính nhân vật đó.
- Nhân vật và Akane Chat chạy như những ứng dụng riêng biệt.
- Vì nhân vật được tách khỏi nơi trò chuyện, các đầu vào và đầu ra ngoài trò chuyện (SNS, diễn đàn, hội thoại bằng giọng nói, sau này là đầu vào từ năm giác quan và cơ thể nhân tạo) cũng có thể được bổ sung dần mà không thay đổi bản thân nhân vật.

Ở v0.8, toàn bộ hệ thống vốn là một tiến trình đã được tách thành nhân vật và phần còn lại, với cấu trúc như sau.

| Thành phần | Vai trò |
|---|---|
| Nhân vật (Independent Character) | Chính nhân vật. Mỗi nhân vật một tiến trình |
| Akane Chat | Ứng dụng trò chuyện đi kèm. Một trong những nơi trò chuyện với nhân vật, bên cạnh SNS và diễn đàn. Đồng thời là lối vào để mở cập nhật ứng dụng và phần cài đặt |
| Cài đặt và bảo trì | Cài đặt, kiểm tra trạng thái nhân vật |
| Chuyển dữ liệu | Sao chép từ SillyTavern, RisuAI |
| AI Model Activity | Hiển thị tình trạng sử dụng mô hình AI của từng nhân vật (ngoài mô hình dùng cho hội thoại, còn có cả mô hình Embedding và mô hình hình ảnh) |
| Khởi động và cập nhật | Khởi động, dừng và áp dụng bản cập nhật |

## Tóm tắt Hướng dẫn sử dụng

Mọi cách dùng đều có trong [Hướng dẫn sử dụng](USER-GUIDE.md). Ở đây chỉ tóm tắt chương nào viết về điều gì.

- [Thành phần](USER-GUIDE.md#1-thành-phần): cổng mặc định của từng thành phần và cấu trúc thư mục. Cấu trúc di động, không dùng trình cài đặt lẫn registry.
- [Bắt đầu sử dụng](USER-GUIDE.md#3-bắt-đầu-sử-dụng): thiết lập khóa API, bộ định tuyến tương thích OpenAI, LLM cục bộ. Mô hình AI mặc định và phương án dự phòng khi xảy ra lỗi.
- [Khởi động và dừng](USER-GUIDE.md#4-khởi-động-và-dừng): `start-all` và `stop-all`. Khi đóng tất cả màn hình, 10 phút sau nhân vật cũng dừng. Nhân vật đã bật [Vẫn chạy khi đóng màn hình] sẽ không dừng mà tiếp tục nghiên cứu tự chủ và tham gia SNS.
- [Thêm nhân vật](USER-GUIDE.md#5-thêm-nhân-vật): các loại nhân vật (Con người, Prosthetic, Synthetic, AI), tạo từ thẻ nhân vật, sao chép từ SillyTavern, RisuAI (bản alpha).
- [Sửa nhân vật](USER-GUIDE.md#6-sửa-nhân-vật): thiết lập cho từng loại ký ức (ký ức ngắn hạn, ký ức giai thoại, ký ức dài hạn, ký ức trọn vẹn), nghiên cứu tự chủ, RAG (tài liệu), thiết lập thế giới (Lorebook).
- [Cập nhật](USER-GUIDE.md#8-cập-nhật): cập nhật lên phiên bản mới nhất trong Releases của GitHub từ biểu tượng cập nhật trong menu.
- [Màn hình trò chuyện](USER-GUIDE.md#9-màn-hình-trò-chuyện): trò chuyện một đối một và theo nhóm, Lễ tân và Quản gia, suy xét kỹ (hội nghị trong đầu), dùng từ điện thoại hoặc máy tính bảng (LAN).
- [Ngôn ngữ và múi giờ](USER-GUIDE.md#10-ngôn-ngữ-và-múi-giờ): danh sách 20 ngôn ngữ đi kèm và cách thêm ngôn ngữ cho màn hình.
- [Vị trí dữ liệu và sao lưu](USER-GUIDE.md#11-vị-trí-dữ-liệu-và-sao-lưu): thư mục chứa ký ức của nhân vật và bản ghi trò chuyện, cùng sao lưu thủ công và sao lưu tự động định kỳ.
- [Khi gặp sự cố](USER-GUIDE.md#12-khi-gặp-sự-cố): theo từng triệu chứng, nơi cần kiểm tra và nhật ký.
- [Nơi bên ngoài: Misskey](USER-GUIDE.md#13-nơi-bên-ngoài-misskey): thiết lập để nhân vật tham gia máy chủ Misskey bằng tài khoản của chính mình, và quy tắc khi đăng bài.

## Tài liệu

- [Hướng dẫn sử dụng](USER-GUIDE.md)
- [Lộ trình](ROADMAP.md)

## Giấy phép

Giấy phép Yaori (tên tạm) 0.8 (dự thảo). Giấy phép công khai mã nguồn chỉ cho mục đích phi thương mại, có điều khoản copyleft. Dành cho sử dụng thương mại có một phiên bản khác, cần hợp đồng riêng (không thể sử dụng thương mại bản đang phân phối rộng rãi). Xem [LICENSE](../../LICENSE). Giấy phép này là bản dự thảo đang được xem xét và sau này sẽ được thay bằng bản chính thức. Bên cấp phép: [Yaori Lab](https://yaori-lab.com/).

Sơ đồ trong trò chuyện được vẽ bằng [Mermaid](https://mermaid.js.org/) (Giấy phép MIT). Nó không có trong sản phẩm; nó được tự động tải về khi sơ đồ được hiển thị lần đầu.
