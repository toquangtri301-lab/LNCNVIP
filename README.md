# Learning Chinese Pro

Web app học tiếng Trung theo HSK1-HSK6, tối ưu cho màn hình dọc iPhone và chạy tĩnh trên GitHub Pages.

## Thành phần chính
- Vocabulary theo HSK1-HSK6
- Luyện phản xạ theo level
- Bài hội thoại theo level
- Lưu tiến độ bằng localStorage
- Menu ba gạch bên trái, tiêu đề giữa, icon app bên phải

## Cách chạy trên GitHub Pages
1. Tạo một repository mới trên GitHub.
2. Upload toàn bộ file trong thư mục này lên nhánh `main`.
3. Vào **Settings** → **Pages**.
4. Ở mục **Build and deployment**, chọn **Deploy from a branch**.
5. Chọn nhánh **main** và thư mục **/(root)**, rồi bấm **Save**.
6. Chờ GitHub Pages publish và mở đường dẫn site của bạn.

## Ghi chú
- File `.nojekyll` đã được thêm sẵn để GitHub Pages có thể deploy trực tiếp nội dung tĩnh mà không cần Jekyll.
- `404.html` đã được thêm sẵn để tránh lỗi khi truy cập nhầm đường dẫn tĩnh.
- Có `manifest.webmanifest` và icon để trải nghiệm tốt hơn khi thêm ra màn hình chính trên điện thoại.

## Cấu trúc chính
- `index.html`: giao diện chính
- `style.css`: style iPhone portrait
- `app.js`: logic ứng dụng
- `data.js`: dữ liệu HSK1-HSK6
- `assets/`: icon cho app/web app

## Deploy bằng GitHub Actions (tùy chọn)
Thư mục `.github/workflows/pages.yml` đã được thêm sẵn. Nếu muốn dùng workflow thay vì branch deploy, vào **Settings** → **Pages** và chọn nguồn là **GitHub Actions**.
