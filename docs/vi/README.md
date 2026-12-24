# Yaori (tên tạm), AkaneChat (tên cũ)

[日本語](../ja/README.md) / [English](../en/README.md)

Tạo những nhân vật có ký ức liên tục và không quên, rồi giao lưu với họ.
Mỗi nhân vật tự suy nghĩ và tự hành động.

## Cần có

- Windows hoặc Linux
- Dung lượng trống trên SSD:
  - Bản thân Yaori: khoảng 30 MB.
  - Node.js mà Yaori chạy trên đó: nếu máy này không có (hoặc có bản cũ), `start-all` sẽ đề nghị tải vào thư mục này (`servers/local/node`) và chạy bằng nó (hiện giấy phép và hỏi trước): khoảng 120 MB trên Windows, 240 MB trên Linux (khoảng 160 MB / 300 MB trong lúc giải nén).
  - Chỗ cho các cuộc trò chuyện, ký ức và hình ảnh; tăng dần khi dùng.
  - LLM cục bộ hoặc mô hình cục bộ khác: để an toàn, khoảng gấp ba kích thước trọng số (khi chuẩn bị, tệp tải về và tệp tạo từ nó cùng nằm trên đĩa).
- Khóa API, hoặc môi trường LLM cục bộ (VRAM từ 10 GB trở lên)

## Bắt đầu

1. Khởi động bằng start-all trong thư mục đã giải nén ZIP.
   - Windows: nhấp đúp vào `start-all.cmd`
   - Linux: `./start-all.sh` (hoặc `sh start-all.sh`)
   - Trên Linux, mở <http://127.0.0.1:8010/> bằng trình duyệt
   - Không cần cài đặt. Hãy chuyển thư mục đến nơi bạn thích

2. Làm theo hướng dẫn để nhập khóa API, hoặc thiết lập LLM cục bộ.
   ※ Bạn cũng có thể chuyển sang từ SillyTavern hoặc RisuAI.

3. Vài giây sau, Lễ tân và Quản gia sẽ xuất hiện và hướng dẫn cách dùng.

4. Nếu bạn đã dựng mạng LAN trong nhà, có thể cho phép truy cập từ điện thoại hoặc máy tính bảng trong phần cài đặt.

## Giấy phép

Giấy phép Yaori (tên tạm) 0.8 (dự thảo). Giấy phép công khai mã nguồn chỉ cho mục đích phi thương mại, có điều khoản copyleft. Sử dụng thương mại cần hợp đồng riêng. Xem [LICENSE](../../LICENSE). Giấy phép này là bản dự thảo đang được xem xét và sau này sẽ được thay bằng bản chính thức.
