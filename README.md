# blog-app-sync

Tự động đăng app lên blog **haidang4u.blogspot.com** với nhãn **APP**.

## Cách hoạt động

- Mỗi giờ (hoặc khi bấm chạy tay), GitHub Action tìm các app cần đăng:
  1. Repo GitHub của bạn có gắn topic **`blog-app`**.
  2. Các app ghi trong file `apps.json` (dùng cho app chỉ có trên Vercel, hoặc đăng bù).
- Với mỗi app, công cụ chụp ảnh màn hình, rồi tạo bài trên Blogger gồm: tên, mô tả, ảnh, nút **Mở app**, link mã nguồn.
- Mỗi bài có một dấu ẩn, nên chạy lại nhiều lần cũng **không đăng trùng**. Nếu bạn đổi mô tả/tên thì bài cũ được cập nhật.

## Đăng một app mới

1. Vào repo của app trên GitHub, bấm biểu tượng ⚙️ cạnh **About**.
2. Điền **Website** = link Vercel của app (ví dụ `https://qr-nova.vercel.app`) và **Description** = mô tả ngắn.
3. Ở ô **Topics**, thêm `blog-app`. Lưu lại.

Trong vòng 1 giờ bài sẽ lên blog. Muốn tùy chỉnh thêm, tạo file `blog.json` ở gốc repo app:

```json
{ "name": "QR Nova", "description": "Tạo mã QR đẹp, miễn phí", "url": "https://qr-nova.vercel.app", "image": "https://.../anh.png" }
```

Nếu có `VERCEL_TOKEN`, ô Website có thể bỏ trống: công cụ tự tìm link Vercel theo repo.

## Cài đặt một lần: lấy khóa Blogger API

### Bước 1. Tạo dự án Google Cloud và bật Blogger API
1. Mở https://console.cloud.google.com/ , đăng nhập bằng tài khoản Google quản lý blog.
2. Chọn **Select a project → New project**, đặt tên `blog-app-sync`, bấm **Create**.
3. Vào **APIs & Services → Library**, tìm **Blogger API v3**, bấm **Enable**.

### Bước 2. Màn hình đồng ý OAuth
1. **APIs & Services → OAuth consent screen** (hoặc **Google Auth Platform**). Chọn **External**, điền tên app và email của bạn.
2. Ở mục **Audience**, thêm email của bạn vào **Test users**.
3. Quan trọng: bấm **Publish app** để chuyển sang **In production**. Nếu để ở chế độ Testing, khóa sẽ hết hạn sau 7 ngày. (Google có thể báo "unverified app", với dùng cá nhân thì không sao.)

### Bước 3. Tạo OAuth Client
1. **APIs & Services → Credentials → Create credentials → OAuth client ID**.
2. Loại: **Web application**.
3. Ở **Authorized redirect URIs**, thêm: `https://developers.google.com/oauthplayground`
4. Bấm **Create**, chép lại **Client ID** và **Client secret**.

### Bước 4. Lấy Refresh token
1. Mở https://developers.google.com/oauthplayground
2. Bấm ⚙️ góc phải, tích **Use your own OAuth credentials**, dán Client ID và Client secret.
3. Ô bên trái, ở dòng **Input your own scopes**, nhập `https://www.googleapis.com/auth/blogger` rồi bấm **Authorize APIs**. Đăng nhập, bấm **Advanced → Go to ... (unsafe)** nếu được hỏi, rồi **Allow**.
4. Bấm **Exchange authorization code for tokens**. Chép giá trị **Refresh token**.

### Bước 5. Lưu vào GitHub Secrets
Trong repo `blog-app-sync`: **Settings → Secrets and variables → Actions → New repository secret**, tạo 3 secret:

| Tên | Giá trị |
|---|---|
| `GOOGLE_CLIENT_ID` | Client ID ở bước 3 |
| `GOOGLE_CLIENT_SECRET` | Client secret ở bước 3 |
| `GOOGLE_REFRESH_TOKEN` | Refresh token ở bước 4 |

Tùy chọn: `VERCEL_TOKEN` (tạo ở https://vercel.com/account/tokens) và biến `VERCEL_TEAM_ID` = `team_gdkGLMhKmmBaBJNr7cOO7qra` ở tab **Variables**.

### Bước 6. Chạy thử
Tab **Actions → Đồng bộ app lên blog → Run workflow**, nhập `1` ở ô chạy thử để xem danh sách sẽ đăng mà chưa đăng thật. Ổn rồi thì chạy lại với `0`.

## Ghi chú
- Repo này cần để **public** để ảnh chụp màn hình hiển thị được trên blog.
- Bài cũ bạn tự viết tay không có dấu ẩn, nên công cụ không đụng tới chúng.
