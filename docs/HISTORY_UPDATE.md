# GreenSync — History / Analytics (bản thử nghiệm)

Bản vá dựa trên GreenSync_OhStem_Final.py và frontend ngày 08/12/2026. Giữ V21, các kênh GS1, logic relay, camera, thời tiết, Email và Web Push. Thêm một Worker lịch sử riêng để không thay thế Worker hiện hữu. Dữ liệu lịch sử lưu theo username có hai khóa riêng: ghi (firmware) và đọc (web). Không tự tạo account chỉ bằng username.

## 1. Áp dụng lên repo

Giải nén gói bên cạnh bản clone `green-sync-proto`. Mở terminal ở thư mục gói (không ở repo). Python 3 và Node.js khuyến nghị. Tạo nhánh riêng trong repo trước khi áp dụng, lưu các thay đổi đang làm.

```
cd /path/to/green-sync-proto
git status
git switch -c feature/history-no-telegram
cd /path/to/GreenSync_History_Update
python tools/apply_history_update.py /path/to/green-sync-proto
python tools/apply_history_update.py /path/to/green-sync-proto --apply
```

Windows dùng `py -3` và đường dẫn có dấu ngoặc kép. Script mặc định dry-run; chỉ sửa nếu anchor đúng phiên bản. Nếu báo lỗi, không bỏ kiểm tra anchor. Đừng áp dụng firmware vào các bản legacy. Script không sửa file Blockly .json: dùng file .py làm bản chính của lần nâng cấp này. Script không sửa phần backend hiện hữu chưa truy cập được; xem mục Telegram. Không đưa khóa thật hoặc Wi-Fi vào GitHub.

## 2. Worker lịch sử (Cloudflare, độc lập với worker hiện có)

Trong repo sau khi áp dụng:

```
cd history-worker
npx wrangler login
npx wrangler d1 create greensync-history
```

Dán **database_id** được trả về vào `wrangler.toml` (thay `REPLACE_WITH_D1_ID`). Kiểm tra đúng tài khoản và Worker; không thay đổi KV/D1 của Worker cũ. `ALLOWED_ORIGINS` mặc định có URL Cloudflare hiện tại và GitHub Pages; nếu có URL frontend khác, thêm origin chính xác. Không thêm đường dẫn repo vào origin.

```
npx wrangler d1 migrations apply greensync-history --remote
```

Tại thư mục repo, chạy (thay `greensync` bằng MQTT_USERNAME đang sử dụng; tool trong gói hoặc repo nếu đã copy):

```
python tools/provision_history.py greensync
```

File `history-accounts.local.json` chỉ nằm trên máy riêng và đã được ignore. Mỗi username dùng hai token độc lập. Nếu đã có account, không tạo lại/ghi đè. Để thêm nhiều nhà kính, chạy cùng lệnh với username mới rồi cập nhật secret chứa toàn bộ JSON, giữ các entry trước đó. Không chia sẻ token. Tại thư mục `history-worker`:

```
npx wrangler secret put HISTORY_ACCOUNTS
```

Dán nguyên nội dung JSON local vào prompt bí mật của Wrangler (nếu prompt không nhận nhiều dòng, dùng JSON một dòng; không in token vào log). Sau đó:

```
npx wrangler deploy
```

Lấy hostname thực tế của Worker mới, ví dụ dạng `greensync-history.<subdomain>.workers.dev`; không dùng URL ví dụ như URL thật. Ghi `https://<hostname>` vào `site/history-config.js`. Deploy lại thư mục site lên Worker cũ hoặc GitHub Pages như quy trình hiện tại. Worker lịch sử có API riêng, không yêu cầu CORS thay đổi trên Worker cũ. URL frontend `history.html` nằm cạnh `index.html`.

## 3. Firmware: cấu hình một lần

Chỉ dùng bản Python đã vá. Tạo bản local không commit:

```
cp firmware/GreenSync_OhStem_Final.py firmware/GreenSync_History.local.py
```

Trên Windows dùng Copy-Item. Trong bản local, nhập SSID/mật khẩu, MQTT_USERNAME (chỉ một biến), HISTORY_HOST (hostname Worker mới), HISTORY_WRITE_TOKEN (token `write` của đúng username), HISTORY_CA_FILE. Thêm tệp CA tin cậy `history_ca.der` lên thiết bị từ nguồn CA chính thức phù hợp với chuỗi chứng chỉ của endpoint. Không dùng chứng chỉ lá hết hạn hoặc tắt xác minh TLS. Firmware cần SSLContext, CERT_REQUIRED và asyncio.open_connection hỗ trợ server_hostname; cần RTC đúng giờ (NTP), không chỉ đồng hồ lịch tưới của ứng dụng. Bản mặc định để placeholder nên không gửi dữ liệu. Nếu OhStem không hỗ trợ API TLS này, không hạ xuống HTTP/insecure; dùng gateway MQTT có xác thực thay thế hoặc cập nhật môi trường phù hợp.

Thử trên bàn kiểm thử có người giám sát, không kết nối tải/thiết bị chấp hành; kiểm tra log `History: sent`, backend nhận mẫu, ngắt mạng/reconnect, TLS fail, chu kỳ task_safety và bộ nhớ. Mã hiện tại dùng asyncio nhưng DNS/TLS có thể chặn trên một số bản MicroPython; chưa xác minh trên YOLO UNO thật, do đó không khẳng định giữ thời hạn an toàn khi tải đang hoạt động. Không đưa vào vận hành thực tế trước khi xác nhận. Task chỉ thử gửi khi cả hai bơm đang tắt và có mẫu mới; không thay đổi relay hay quy tắc tự động. Nếu mất mạng không lưu bù, biểu đồ có khoảng trống. Chu kỳ mặc định 60 giây; nếu thay đổi, không giảm dưới 60 giây (backend chỉ nhận một mẫu mỗi phút).

## 4. Web

Mở mục Lịch sử. Username được tự điền từ `greensync.gs1.mqtt.v3` nếu đã cấu hình. Nhập khóa `read` một lần mỗi phiên trình duyệt; không lưu token trong localStorage, không để token trong URL. Khi chuyển nhà kính dùng token tương ứng. Trang tự cập nhật mỗi 1/2/5 phút tùy lựa chọn, lọc 12–168 giờ (UI có 12,24,48,72,120,168), giãn cách 1–60 phút hoặc tự động, sáu cảm biến, Min/Max/Avg, số mẫu và CSV gốc. Dữ liệu nhận theo UTC, hiển thị giờ Việt Nam. D1 lưu mỗi phút tối đa một bản ghi/username/phút; cron dọn bản ghi cũ hơn 8 ngày hàng ngày. Không có dữ liệu giả, không nội suy. CORS không phải cơ chế xác thực; backend luôn kiểm token riêng theo username. Giới hạn bảo vệ chưa gồm rate-limit theo IP; tránh cấp khóa cho bên thứ ba. Không dùng chung một token giữa hai quyền hoặc hai nhà kính.

Phần history tách biệt, không thay đổi mô hình AI, email, quyền giám sát cũ hay cơ chế MQTT hiện hữu. Những chức năng cũ vẫn có thể dùng chung backend cũ và chưa được cách ly toàn diện theo username. Không phải hệ thống đăng nhập SSO. Lịch sử AI Pest/Growth và đồng bộ toàn bộ cấu hình tài khoản chưa được triển khai trong bản này.

## 5. Telegram

Bản vá gỡ khối Telegram ở index.html, code Telegram trong monitor.js, đổi cache PWA. Worker cũ không truy cập được toàn bộ nguồn trong phiên tạo bản vá, vì vậy không xóa tự động các hàm Telegram/DO migration ở backend, tránh làm hỏng Email/Web Push. Để ngừng gửi thật: chủ bot thu hồi token bằng BotFather và quản trị viên xóa `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` ở Settings > Variables and Secrets của **Worker cũ** (không xóa các secret Email, Push, MONITOR_TOKEN). Có thể xóa thư mục `telegram/` và tài liệu test Telegram khỏi repo sau khi kiểm tra không còn tham chiếu. Dùng `git grep -in telegram` để rà soát các đường dẫn API, tests, trang camera station và tài liệu còn lại; không xóa DO binding/Migrations dùng chung. Nếu muốn loại bỏ hoàn toàn mã backend, cần source Worker thực tế. Không chạy setup_telegram.py lại. Việc ngừng dịch vụ thực tế chưa được thực hiện trong gói này.

## 6. Kiểm thử và commit

Tại repo:

```
node --test tests/history.test.mjs
python -m py_compile firmware/GreenSync_OhStem_Final.py
node --check site/monitor.js
node --check site/history.js
git diff --check
git status
git diff
```

Bản test chạy mock D1, không kết nối Cloudflare. Xác minh trên Worker thật: POST đúng khóa thành công, sai khóa/đọc chéo username bị 401, hai lần một phút chỉ một hàng, tắt web vẫn có bản ghi khi firmware chạy, số liệu chart khớp CSV, mất mạng có khoảng trống. Test lại camera/Email/Push. Kiểm tra không có secret trước khi git add. Commit chỉ file đã review, không add toàn bộ mù quáng:

```
git add site history-worker firmware/GreenSync_OhStem_Final.py .gitignore tools tests/history.test.mjs docs/HISTORY_UPDATE.md
git diff --cached --check
git diff --cached --stat
git commit -m "Add per-farm history analytics and remove Telegram UI"
git push -u origin feature/history-no-telegram
```

Tạo PR, kiểm tra diff và thử nghiệm trước merge. Không deploy tự động bằng gói này. Nếu quay lại bản cũ, rollback commit frontend/firmware; không xóa D1 hoặc dữ liệu nếu chưa sao lưu.
