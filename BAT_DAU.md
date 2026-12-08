# GreenSync · Camera AI + Email + Web Push + Telegram
**Bản deploy Telegram bật/tắt + nhãn AI động ngày 08/12/2026 — NEEDS VERIFICATION.**

## 1. Chỉ dùng bản này

- `site/`: website/PWA. 4 relay đúng bản vá R1 mới nhất, không có nút bơm mô phỏng.
- `worker/`: Cloudflare Worker và cấu hình. Giữ KV, VAPID, PUSH_PAIRING_CODE, weather, MQTT GS1. Thêm Durable Object `MONITOR_STATE` (migration SQLite `monitor-v1`). Không xóa KV hoặc tạo lại Worker cũ.
- `firmware/GreenSync_OhStem_Final.json` hoặc `.py`: firmware chính. Các firmware khác là tài liệu cũ cho các bài test và **không được nạp** vào mạch 4 relay này.
- `mail/Code.gs`: Apps Script gửi email. Gmail CLB đã cấp quyền ở bước thử trước đó.
- `camera/camera_monitor.py`: trạm camera nội bộ dự phòng HTTPS/HTTP/CORS, dùng Python 3 chuẩn (không cần pip).
- `telegram/setup_telegram.py`: thiết lập webhook cho @GreenSync_HTK_STEM_CM_bot, nhập khóa riêng trên máy.
- `docs/TEST_DEPLOY_FINAL.md`: kiểm thử công tắc Telegram; `docs/TEST_TELEGRAM.md`: kiểm thử trước đó; `docs/TEST_DYNAMIC.md` và `docs/TEST_FINAL.md`: các báo cáo lưu trữ.

| Relay | Kênh MQTT | Chức năng |
|---|---|---|
| R1 | V21 | Máy bơm thuốc, thủ công |
| R2 | V5 | Đèn trồng cây |
| R3 | V6 | Bơm tưới nước |
| R4 | V7 | Quạt |

AI chỉ giám sát/cảnh báo. Không có quyền phát lệnh relay. Firmware giữ logic an toàn bơm 60 giây của bản gốc.

## 2. Cấu hình email một lần

1. Vào Google Apps Script `GreenSync Mail`, đúng tài khoản `clbroboticshtk@gmail.com`. Thay toàn bộ nội dung Mã.gs bằng `mail/Code.gs` và Lưu.
2. Tạo một chuỗi bí mật ngẫu nhiên ít nhất 32 ký tự. Ví dụ trong PowerShell (chạy trên máy cá nhân, không chia sẻ kết quả):

   ```powershell
   $b=New-Object byte[] 32; $r=[System.Security.Cryptography.RandomNumberGenerator]::Create(); $r.GetBytes($b); $r.Dispose(); [Convert]::ToBase64String($b)
   ```

   Vào Cài đặt dự án Apps Script (bánh răng) → Thuộc tính tập lệnh (Script properties) → thêm `MAIL_SHARED_SECRET`, giá trị là chuỗi vừa tạo. Không ghi vào mã nguồn.
3. Triển khai → Triển khai mới → Ứng dụng web. Thực thi dưới tư cách **Tôi** (Gmail CLB); ai có quyền truy cập: **Bất kỳ ai / Anyone** (không cần đăng nhập Google). Endpoint tự kiểm tra khóa bí mật; không cung cấp quyền đọc Gmail. Sao chép URL **/exec**. Nếu Google Workspace cấm ứng dụng web anonymous, cách triển khai này sẽ không hoạt động; cần quản trị viên hoặc phương án gửi email khác.
4. Trong Cloudflare Dashboard, đúng Worker GreenSync hiện tại → Settings → Variables and Secrets. Thêm hai **Secret**:

   - `MAIL_WEBAPP_URL`: URL /exec của Apps Script.
   - `MAIL_SHARED_SECRET`: đúng khóa ở bước 2.

   Giữ nguyên `PUSH_PAIRING_CODE`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, các secret khác. Có thể dùng `MONITOR_TOKEN` (secret riêng, tối thiểu 12 ký tự; nên 32+) nếu muốn tách quyền giám sát khỏi mã ghép nối Push. Nếu không có thì dùng `PUSH_PAIRING_CODE` hiện tại. Không gửi khóa cho người lạ.

## 3. Deploy Cloudflare

Giải nén ZIP, mở PowerShell trong `GreenSync/worker`.

**Kiểm tra trước:** `wrangler.greensync.jsonc` của bản nguồn có name `greensync`, SITE_ORIGIN `https://greensync.tranthanhliem-cmpp.workers.dev`, KV IDs của bản cũ. Nếu Worker đang hoạt động thực tế là `greensync-stem` hoặc URL khác, sửa name và SITE_ORIGIN cho đúng, đồng thời đối chiếu 2 KV bindings với Dashboard. Đăng nhập đúng Account ID (không tự tạo namespace mới). Giữ cấu hình `ALLOW_REAL_OUTPUTS` như hệ thống trước; không cần thay đổi nó cho MQTT GS1. Không chạy `wrangler deploy` trần với file mặc định `wrangler.jsonc` (cấu hình backend riêng cũ).

```powershell
npm.cmd install
npx.cmd wrangler whoami
npx.cmd wrangler deploy --config wrangler.greensync.jsonc --keep-vars --dry-run
```

Chỉ khi tài khoản, Worker và KV đúng, chạy:

```powershell
npx.cmd wrangler deploy --config wrangler.greensync.jsonc --keep-vars
```

Migration tạo Durable Object mới; không thay đổi KV cũ. Kiểm tra Dashboard có binding `MONITOR_STATE`. Kiểm tra SITE_ORIGIN đúng URL website đang dùng (không dấu `/` cuối). Mở trang, Ctrl+F5. Giữ nguyên dữ liệu và quyền Web Push. Nếu trình duyệt vẫn dùng cache cũ, đóng rồi mở lại PWA, không xóa toàn bộ dữ liệu trang vì sẽ mất định danh đăng ký email trên trình duyệt.

## 3B. Cấu hình Telegram một lần (sau khi deploy đúng Worker)

Bot mặc định: **@GreenSync_HTK_STEM_CM_bot** — https://t.me/GreenSync_HTK_STEM_CM_bot. Phải tạo bot bằng BotFather trước; chưa xác minh bot đã tồn tại hoặc token thuộc bot đó. Nếu Telegram chưa cấu hình, Email/Web Push và các chức năng khác vẫn chạy độc lập.

1. Tại PowerShell trong `GreenSync/worker`, đăng nhập đúng tài khoản Cloudflare, kiểm tra đúng tên Worker và KV như mục 3. Nhập Bot Token của BotFather khi được hỏi:

   ```powershell
   npx.cmd wrangler secret put TELEGRAM_BOT_TOKEN --config wrangler.greensync.jsonc
   ```

2. Tạo một khóa webhook ngẫu nhiên, chỉ dùng trên máy của cậu. Lưu riêng để nhập lại ở bước 3 (không gửi trong chat, không đưa vào code):

   ```powershell
   py -3 -c "import secrets; print(secrets.token_urlsafe(32))"
   npx.cmd wrangler secret put TELEGRAM_WEBHOOK_SECRET --config wrangler.greensync.jsonc
   ```

   Dán khóa mới tạo khi Wrangler hỏi. Nếu máy dùng `python` thay vì `py -3`, thay lệnh tương ứng. Không xóa hoặc thay các Secret cũ. Cần token và webhook secret tối thiểu 32 ký tự theo định dạng được chấp nhận; **token BotFather dùng nguyên văn**, không tự tạo token khác.

3. Trở về thư mục `GreenSync`, chạy script đăng ký webhook (thay URL bằng URL Worker thực tế đang phục vụ GreenSync):

   ```powershell
   cd ..
   py -3 telegram\setup_telegram.py --worker https://greensync.tranthanhliem-cmpp.workers.dev
   ```

   Script hỏi Bot Token và webhook secret bằng nhập ẩn, kiểm tra `getMe` đúng username, đăng ký `https://<worker>/api/telegram/webhook` và kiểm tra URL webhook. Nếu bot đã có webhook khác, script hỏi trước khi thay. Không in token. Không dùng `getUpdates` đồng thời với webhook. Không đưa token vào URL trình duyệt. Nếu script báo lỗi, kiểm tra token/URL/chính sách mạng; kiểm tra trạng thái thực tế bằng cách liên kết rồi gửi thử.

4. Vào website → **Cài đặt → Thông báo Telegram → Bật công tắc Nhận thông báo Telegram** (hoặc bấm Liên kết Telegram). Nhập mã ghép nối giám sát cũ nếu được hỏi. Bấm **Mở bot và bấm Start**, quay lại web chờ trạng thái cập nhật (poll khoảng 10 giây). Bấm **Gửi thử Telegram** và kiểm tra cuộc trò chuyện. Mỗi trình duyệt có một đăng ký; cùng tài khoản Telegram ở nhiều trình duyệt chỉ nhận một bản tin mỗi sự kiện. Chỉ nhận liên kết qua chat riêng tư. Link liên kết dùng một lần và hết hạn sau 10 phút; không chia sẻ link này.

5. **Tắt công tắc** ngừng cảnh báo, vẫn giữ liên kết; **bật lại** tiếp tục nhận cảnh báo mà không cần Start lại. Công tắc áp dụng cho cùng tài khoản Telegram ở tất cả trình duyệt đã liên kết (đồng bộ trạng thái khoảng 10 giây); tài khoản khác không bị ảnh hưởng. Nếu đang tắt, Gửi thử bị khóa. Tin đã gửi hoặc đang gửi có thể vẫn đến. Không gửi lại cảnh báo bị bỏ qua khi tắt. Khi liên kết thêm trình duyệt vào tài khoản đang tắt, trạng thái tắt được giữ lại. Người dùng không nhập số điện thoại; Telegram yêu cầu Start lần đầu.

6. **Hủy liên kết** trên web xóa đăng ký của trình duyệt đó; gửi `/stop` trong chat bot xóa mọi đăng ký thuộc tài khoản Telegram đó (kể cả khi mất localStorage). Tin đang gửi có thể vẫn đến một lần. Gửi thử tối đa một lần mỗi phút cho mỗi chat; tối đa 20 đăng ký, 120 lượt gửi cảnh báo/thử mỗi ngày (giờ Việt Nam). Giới hạn loại cảnh báo 15 phút như trước. Telegram API chấp nhận tin không đồng nghĩa người dùng đã đọc. Nếu bot bị chặn hoặc Telegram báo lỗi thì không ghi nhận thành công. Không tự thử lại các bản tin đã claim để tránh gửi trùng.

## 4. Sử dụng

**Email và Web Push:** Vào Cài đặt → Thông báo email → Kết nối quyền giám sát (nhập mã ghép nối GreenSync hoặc MONITOR_TOKEN nếu đã đặt). Nhập email, bấm Lưu email, bấm Gửi thử. Để trống và bấm Lưu là tắt email trên đăng ký của trình duyệt đó. Mỗi trình duyệt có định danh riêng; cùng email ở nhiều trình duyệt chỉ nhận một thư mỗi sự kiện. Xóa localStorage có thể làm mất định danh cũ; khi ấy cần quản trị dọn đăng ký cũ, không tạo lại hàng loạt. Tối đa 20 đăng ký, 60 lượt email/ngày (giờ Việt Nam), giới hạn cảnh báo cùng loại 15 phút. Email gửi từ tài khoản CLB, người nhận không cấp quyền Gmail. Web Push vẫn dùng công tắc trên điện thoại và mã ghép nối Push cũ; iPhone cần PWA cài vào màn hình chính.

**Camera:** Vào Cài đặt → Địa chỉ camera, nhập IP nội bộ; trong Giám sát bấm Kiểm tra / chạy AI. Link mô hình mặc định đã điền sẵn: `https://teachablemachine.withgoogle.com/models/QaF13FUWm/`. Trong Cài đặt → Mô hình Camera AI, kết nối quyền giám sát bằng mã ghép nối hiện có, rồi bấm **Lưu và cập nhật mô hình AI**. Backend tải metadata trực tiếp từ Teachable Machine, lấy nguyên văn tên và thứ tự nhãn. Mô hình phải là Image Model đã xuất bản công khai (2–100 nhãn khác nhau, tối đa 120 ký tự/nhãn, tổng JSON nhãn tối đa 12 KB). Không cần nhập lại link mặc định. Sau khi thêm, xóa, đổi tên nhãn hoặc train và xuất bản lại, dù URL không đổi, bấm cập nhật. Nếu URL đổi, dán URL mới. Danh sách được đồng bộ với thiết bị đã xác thực và trạm camera qua polling khoảng 10 giây; trạm đang chạy sẽ tự nạp lại. Khi nhãn mới xuất hiện, chọn nhãn muốn cảnh báo và bấm **Lưu nhãn cảnh báo**. Nhãn mới mặc định chưa bật cảnh báo, các lựa chọn cũ giữ lại theo tên chính xác; lần đầu với link mặc định, các tên bệnh quen thuộc được bật nếu có trong metadata. Mỗi lần cập nhật tạo phiên bản mới; kết quả phiên bản trước bị loại bỏ. Khi bắt đầu nhận diện, trình duyệt tải mới metadata, model và weights, kiểm tra SHA-256 metadata, số đầu ra và từng nhãn. Nếu chỉ đọc được metadata nhưng không tải được model/weights, giao diện hiện lỗi và không có điểm AI. Nếu không tải được metadata khi lưu, backend giữ cấu hình đang dùng. Không tự suy điểm còn thiếu. Mô hình thật, IP camera và khả năng stream chưa kiểm chứng được trong môi trường build.

Nếu trang HTTPS không truy cập được camera HTTP hoặc camera thiếu CORS, dùng trạm camera kèm theo. Trên máy tính cùng mạng với camera, mở PowerShell tại thư mục `GreenSync`:

```powershell
py -3 camera\camera_monitor.py --worker https://greensync.tranthanhliem-cmpp.workers.dev
```

Thay URL nếu Worker thực tế khác. Nếu không có lệnh `py`, dùng `python`. Trình duyệt sẽ mở `http://127.0.0.1:8765`. Nhập mã ghép nối, nhập IP camera, bấm Kiểm tra / chạy AI. Trạm sử dụng cùng link và nhãn đã đồng bộ từ Worker, cũng có ô chỉnh link nếu cần. Nhập username MQTT đúng với mạch, bấm Kết nối cảm biến. Trạm chỉ đọc MQTT V10/V19, gửi handshake V10, **không phát lệnh điều khiển**. Giữ trạm và máy tính hoạt động, không cho máy ngủ. Website trên điện thoại sẽ nhận kết quả và ảnh thu nhỏ sau khi kết nối quyền giám sát. Ảnh được tải từ camera thật và gửi qua HTTPS, không lưu video lịch sử; người có mã giám sát có thể xem ảnh mới. Hãy đặt camera chỉ quay cây trồng. Nếu camera không hỗ trợ `/stream` hoặc format không phải JPEG/MJPEG thì cần xác minh endpoint camera thực tế để sửa, không đổi dây tùy tiện.

**Quan trọng:** Mô hình chạy trong trình duyệt hoặc trạm camera, không chạy trên Cloudflare/YOLO UNO. Cần một trình duyệt/trạm giám sát hoạt động liên tục để có nhận diện và cảnh báo cảm biến. Điện thoại nhận Web Push/email khi đóng GreenSync miễn trạm vẫn hoạt động. Nếu tất cả trạm đều đóng, không có dữ liệu AI/cảm biến mới; Cron vẫn chạy thời tiết và cảnh báo thiếu dữ liệu (tối đa khoảng 15 phút sau khi vượt ngưỡng 2 phút). Không hứa giám sát 24/7 nếu không có thiết bị đang thu thập. Ảnh và điểm cũ ẩn sau 30 giây.

**Firmware:** Nếu firmware Relay 1 cũ đang chạy tốt, không bắt buộc nạp lại để dùng đầy đủ điểm theo nhãn của trạm (trạm dùng ảnh camera và V19 hiện có). File Final bổ sung tùy chọn UART chỉ khi camera đã được kết nối đúng A1/A2 và có extension `ai_vision_camera` từ trước. Mặc định CAMERA_MODE='off'; không tự đổi chân. Chỉ bật `vision_a1_a2` nếu xác nhận đúng kết nối/driver hiện tại; UART chỉ gửi nhãn cao nhất theo mapping cũ. Bản nhãn động không dùng UART cho bảng kết quả hoặc cảnh báo AI, tránh trộn nhãn cố định với mô hình mới. Điền Wi-Fi cũ tại máy cậu, giữ MQTT username cũ, giữ settings. Đừng nạp firmware AI Vision cũ vì mapping 3 relay khác.

## 5. Cảnh báo và nghiệm thu

- Cảnh báo bệnh: 2 báo cáo cùng lớp đã chọn cảnh báo >90%, cách nhau ít nhất 4 giây; không tự bật bơm thuốc.
- Cảm biến: nhiệt độ, ánh sáng, đất khô theo ngưỡng cũ của mạch; độ ẩm không khí <30% hoặc >90% là ngưỡng mặc định mới chỉ để cảnh báo. Không có dữ liệu thì không coi là trở lại bình thường.
- Gửi tối đa mỗi loại 15 phút; có thông báo phục hồi. Giới hạn 60 sự kiện và 60 lượt email/ngày. Gửi mail/push best effort; không tự thử lại yêu cầu đã claim để tránh gửi trùng nếu kết quả gửi không rõ. Kiểm tra Gmail và thông báo điện thoại thực tế. Nếu nhiều người nhận, giới hạn thời gian và subrequest của Worker có thể ảnh hưởng giao hàng; bản hiện tại chưa kiểm thử trên Cloudflare thật.
- Telegram gửi cùng các cảnh báo AI theo nhãn được chọn, cảm biến, thời tiết, mất dữ liệu và phục hồi. Endpoint `/api/event` cũ vẫn giữ vai trò Web Push riêng; không thay hợp đồng cũ. Bot chỉ thông báo, không có lệnh điều khiển relay. Không có token trong gói, chưa gửi thử với bot thật.

Thứ tự nghiệm thu: 4 relay cũ → nhập email/gửi thử → Push điện thoại → Telegram liên kết/gửi thử/tắt/bật lại/hủy → kết nối IP/camera → đúng toàn bộ nhãn thật → kiểm tra email/push/Telegram khi tắt màn hình điện thoại nhưng trạm vẫn chạy. Chưa xác nhận tất cả các bước này trên thiết bị thật.
