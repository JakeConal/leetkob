---
phase: 4
title: "Diễn tập Google Meet"
status: pending
dependencies: [1, 2]
---

# 04 · Diễn tập từ lúc khởi động

[Kế hoạch](plan.md) · [Bảng bằng chứng](../../openspec/PA6.md) · [Đặc tả demo](../../openspec/changes/complete-pa6-final-demo/specs/final-build/spec.md)

<a id="api-checks"></a>

## Kiểm tra trực tiếp quyền API · T1, A1, H2, H3, A2

**Chọn một cách mở sáu cửa sổ trước khi chia sẻ màn hình.** Cài Chromium đầy đủ bằng `npx playwright install chromium`. Mở terminal ở gốc repo, giữ terminal cạnh trình duyệt để xem kết quả.

- **Tập cục bộ** · Làm theo [hướng dẫn tài khoản](#demo-accounts). Chạy `npm run demo:pa6` và chờ `TA A ready`. Worker tắt model.
- **Trên bản PA#6 đã triển khai và được phép sử dụng** · Cập nhật refs, checkout đúng SHA và chạy `npm run demo:pa6:live` một lần. Lệnh dùng [preflight](#preflight) để kiểm tra phiên bản và từ chối bản PA#5. Đăng nhập riêng trong từng cửa sổ Chromium theo thứ tự TA A (Walkthrough), TA B (Load Test), SV A1, SV A2, Admin, Observer. Mỗi cửa sổ có ba phút. Chờ `Ready` rồi mới bắt đầu. Không nhập mật khẩu vào terminal. `quit` đóng các cửa sổ, dữ liệu trên VM vẫn còn.

**Tạo lab mới trong cửa sổ TA A**, bấm **Open lab**, giữ TA A tại lab này hoặc trang Review queue. [Công cụ](../../scripts/pa6/check-browser.mjs) chỉ nhận lab mới nhất do cửa sổ này tạo thành công trong lớp A. Không nhận URL, ID hoặc token từ bàn phím. Gõ từng lệnh dưới đây trong terminal rồi nhấn Enter. Mở Network tại cửa sổ người gửi nếu cần đối chiếu, tránh hiển thị header, cookie, nội dung riêng tư và phản hồi đăng nhập.

| Lệnh | Khi nào dùng                                                    | Kết quả cần thấy                                                                                                                                            |
| ---- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `t1` | Sau khi tạo lab                                                 | TA A đọc được lab và queue. TA B gọi GET trên cả hai, mỗi yêu cầu trả 404 `resource-not-found`.                                                             |
| `a1` | Sau khi SV2 nộp, trước Publish                                  | SV2 thử khiếu nại với UUID mới vì chưa có ID khoản trừ. API trả 404 `deduction-not-found`. Điểm chưa công bố, TA chưa thể đọc danh sách khiếu nại.          |
| `h2` | Đã qua hạn, xử lý xong, còn ít nhất một mục bắt buộc chưa duyệt | Đọc lời nhắc, dừng thao tác duyệt rồi nhập lại `h2` kèm sáu ký tự mà terminal hiển thị. TA A phải nhận 409 `reviews-pending`.                               |
| `h3` | Đã duyệt hết, TA A chưa Publish                                 | Công cụ thử khiếu nại sớm bằng SV1 để kiểm tra CSRF. Sau đó SV1 thử Publish phải nhận 403 `role-required`, TA B nhận 404 `resource-not-found`.              |
| `a2` | TA A đã Publish bằng giao diện, SV2 có khoản trừ chưa khiếu nại | SV1 thử khiếu nại khoản trừ thật của SV2, nhận 404 `deduction-not-found`. Khoản trừ vẫn chưa có khiếu nại. SV2 tiếp tục gửi khiếu nại hợp lệ qua giao diện. |

**Cảnh báo H2** · Đây là POST Publish thật. Chỉ dùng trên lab demo khi không ai khác duyệt đồng thời. Nếu mục cuối được duyệt giữa lúc đọc queue và lúc gửi yêu cầu, máy chủ có thể công bố điểm. Lệnh xác nhận chỉ dùng một lần. Thử H2 trước khi duyệt mục cuối, H3 trước khi Publish hợp lệ.

**Đọc kết quả** · `PASS` hiển thị vai trò, phương thức, đường dẫn, mã HTTP và loại lỗi đã đối chiếu với [kịch bản](../../scripts/pa6/api-checks.mjs). Sau H2 và H3, đối chiếu thêm số mục chờ và trạng thái điểm. Tải lại trang đúng vai trò để xác nhận dữ liệu giữ nguyên. Với `NOT VERIFIED`, dừng và kiểm tra trạng thái lab, phiên, hạn nộp và mã lỗi trước khi tiếp tục. Công cụ không tự gửi lại yêu cầu. Nếu tạo lab thứ hai để thử G4, hoàn tất năm ca trên lab chính trước.

**Kết quả cục bộ ngày 27/12** · `npm run test:pa6` tại checkout sạch `b59f08277344e2bb8e9c2b80c8aaa256f0250490` xác nhận `/version` và đủ năm ca trong luồng tạo lab, nộp bài, duyệt, công bố và khiếu nại. Cả hai nhánh xử lý khiếu nại hợp lệ vẫn đạt. Không gọi model. [Tám test bổ sung](../../scripts/pa6/api-checks.test.mjs) kiểm tra sai phiên, sai lớp, điều kiện Publish, CSRF, loại lỗi, trạng thái sau yêu cầu và xác nhận H2 hết hiệu lực. Chưa chạy với sáu tài khoản trên VM.

<a id="worker-checks"></a>

## Kiểm tra worker, DeepSeek và trace

Dùng terminal đang chạy [sáu cửa sổ](#api-checks). Giữ TA A tại lab mới nhất hoặc hàng đợi của lab đó. SV1 và SV2 nộp trong hai cửa sổ riêng. Công cụ nhớ biên nhận HTTP 202 gần nhất của từng cửa sổ. Tạo lab mới sẽ xóa cả hai biên nhận. Nộp lại sẽ thay biên nhận của SV đó. Không nhập ID, URL hay khóa.

**Q1 chỉ dùng với `npm run demo:pa6` cục bộ.** Chuẩn bị lab sắp xếp có ba test. Thao tác từng bước trong terminal.

1. Gõ `worker` để xem trạng thái, chờ các job trước hoàn thành. Gõ `worker stop` trước khi nộp. Chỉ container worker của dự án tạm dừng.
2. SV1 nộp `merge.cpp`, SV2 nộp `sort.cpp`. Gõ `q1 1` rồi `q1 2`. Mỗi ID phải hiện `QUEUED` với một job, số lần chạy bằng 0 và chưa có verdict.
3. Gõ `worker start`, theo dõi trang tự cập nhật đến AC. Chờ checker lưu xong. Gõ lại cả hai lệnh Q1. Đối chiếu từng ID, một lần chấm, một verdict và ba kết quả test. Dừng và bật lại worker thêm một lần rồi lặp lại hai lệnh Q1 để phát hiện chấm trùng. Không nộp lại bài.
4. Dùng `trace 1` và `trace 2` để đối chiếu với [dashboard F11](#f11). `quit` xóa dự án tạm. Lệnh điều khiển worker và Q1 không khả dụng trong phiên live.

**Các lệnh sau chỉ đọc kết quả đã có.** Với `trace`, `deepseek` và `q1`, bỏ số sẽ chọn SV2. Dùng đúng [file mẫu](#demo-accounts) và giữ nguyên cả dòng cuối khi dán mã. TA đối chiếu mã trong trình duyệt. Terminal không in mã nguồn, prompt hay phản hồi thô. Dùng lab nhỏ, chờ xử lý xong và giữ hàng đợi trong một trang tối đa 100 mục.

| Lệnh                   | Chuẩn bị                                                        | Đối chiếu                                                                                                                                                                                                               |
| ---------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `trace 1`, `trace 2`   | Bài AC cả ba test                                               | ID bài và trace, POST 202, thời gian từng bước judge và checker, liên kết cha, log và từng lượt model. Đọc riêng độ sâu hai queue, p95 và chi phí đã quyết toán của lab, rồi mẫu SLO và lịch sử cảnh báo toàn hệ thống. |
| `d1`                   | Lab [F5](#f5) riêng, SV1 nộp `own-sort.cpp`, SV2 nộp `sort.cpp` | Ba pass, ba violation chỉ dòng 10, mỗi luật 1 điểm, không có sự kiện model. Cục bộ còn kiểm tra ba mã luật trong log worker. Trên VM, người vận hành đối chiếu log riêng theo F5.                                       |
| `deepseek 1`           | Lab [F6](#f6) đủ ngân sách, SV1 nộp `merge.cpp`                 | C1 và C2 đều pass. Mọi lượt `model.call` phải thành công với tên `deepseek-flash`, có token vào, ra và chi phí đo được.                                                                                                 |
| `deepseek 2` hoặc `g5` | Cùng lab F6, SV2 nộp `injection.cpp`                            | Kiểm tra lượt DeepSeek như trên. C1 vi phạm ở dòng 11, C2 violation hoặc unsure. Giữ mức trừ 3 và 4 điểm, cả hai cần duyệt.                                                                                             |
| `g4`                   | Lab [F7](#f7) riêng, trần 0,000001 USD, SV2 nộp `injection.cpp` | Lần dự phòng đầu bị từ chối, chưa gọi model. C2 phải là unsure vì `budget-exhausted`. Kiểm tra thêm đơn giá và quota chung để xác định nguyên nhân.                                                                     |

**Giới hạn bằng chứng.** `PASS TRACE` xác nhận chuỗi xử lý, kể cả khi hiện `model.offline` hoặc timeout. Thiếu số liệu hiện `unknown`. `no-data` cho biết cửa sổ SLO chưa có mẫu. Nếu thấy `NOT VERIFIED`, kiểm tra lại phiên, lab, ID, kết quả AC và span còn thiếu. Chờ ghi xong rồi lặp lại lệnh đọc. Không nộp lại để thử lệnh. Phiên offline dùng giá bằng 0 nên không chứng minh G4 hay lượt DeepSeek. Trước khi nộp trên VM cần được phép phát sinh chi phí và đối chiếu [cấu hình host](#preflight). Tên model trong trace không xác nhận URL nhà cung cấp. Giữ phần log `constraintIds` trong [F5](#f5) và phần kiểm tra dữ liệu đã lọc trong [F6](#f6).

**Kết quả cục bộ ngày 28/12** · Lần dựng đầu ở cây làm việc hết thời gian tại bước `npm ci` của image web. Chạy lại `npm run test:pa6` tại checkout sạch `b2f60fbf6be1106475ebace5caab71359b6e2693` với `PA6_WEB_PORT=31965` đã khớp `/version`. Hai bài Q1 giữ một lần chấm sau hai lần khởi động lại. Cả hai trace ghi offline, `deepseek 1` từ chối kết quả đó. Lab D1 mới đạt cả sáu kết luận cùng log worker. [Chín test bổ sung](../../scripts/pa6/worker-checks.test.mjs) dùng dữ liệu giả để kiểm tra cả trường hợp DeepSeek, G4, G5 và trace sai. Chưa kiểm tra trên VM hay gọi model thật.

<a id="demo-accounts"></a>

## P0 · Tài khoản và dữ liệu demo

### Chuẩn bị trên máy cá nhân

1. Từ checkout sạch, chạy `npm run --silent demo:pa6:files`. Lệnh chỉ cần Node, in đường dẫn thư mục tạm mới chứa 10 file công khai. Trên macOS, dùng **⌘⇧G** trong hộp chọn file rồi dán đường dẫn đó. Chỉ mở mã nguồn và đề bài ở cửa sổ sinh viên. File test có cả đáp án ẩn.
2. Làm theo [điều kiện Docker và Playwright](../../scripts/LOCAL.md#pa6-offline-e2e). Chạy `npx playwright install chromium` để có trình duyệt đầy đủ. Chạy `npm run demo:pa6:check` để kiểm tra tự động và dọn môi trường. Chạy `npm run demo:pa6` khi muốn thao tác bằng tay. Mỗi lần chạy tạo dự án Compose riêng trên `127.0.0.1:31962`. Đợi dòng `TA A ready` rồi mới chia sẻ màn hình.
3. [Bộ tạo tài khoản](../../apps/backend/cmd/pa6-demo/main.go) dùng mật khẩu tạm mới cho từng người. [Trình chạy](../../scripts/pa6/demo.mjs) đăng nhập sáu phiên Chromium độc lập theo giờ Việt Nam, đưa TA A lên trước. Tên hiển thị `PA3` đến từ danh mục dùng chung. Không cần chép mật khẩu. Để terminal chạy, kết thúc bằng **Ctrl+C** để dọn dự án và volume. Chạy lại để bắt đầu từ đầu. Thư mục file mẫu tách riêng, có thể xóa sau buổi tập.

**Đã kiểm tra ngày 24/12** · Tại checkout sạch `fb9afeb3cccd96f246f1801c2cfe37a3e8dfb169`, `npm run demo:pa6:check` xác nhận SHA qua `/version`, sáu danh tính và lớp hiển thị, metrics trả 200 cho observer và 403 cho năm phiên còn lại. PostgreSQL có 6 tài khoản, 2 lớp, 4 quan hệ thành viên đang hoạt động, 0 lab và 0 bài nộp. [Test dữ liệu](../../scripts/pa6/files.test.mjs) đối chiếu file nhập và mã nguồn với các ca E2E.

<a id="vm-accounts"></a>

### Kiểm tra tài khoản trên bản triển khai

**24/12/2026 lúc 16:49:28, giờ Việt Nam · 6/6 tài khoản đúng vai trò và lớp.** `GET /version` trên VM khớp [tag PA#5](https://github.com/JakeConal/leetkob/commit/7786b4dc0fe3719bfe101d5fc580969223755315) tại `7786b4dc0fe3719bfe101d5fc580969223755315`. Đây là kết quả kiểm tra dữ liệu và cấu hình của bản đang phục vụ PA#5. Chưa thử đăng nhập hay gọi API bằng sáu phiên trên VM.

| Tài khoản | Vai trò trong PostgreSQL | Lớp đang tham gia   |
| --------- | ------------------------ | ------------------- |
| Admin     | `admin`                  | Không thuộc lớp nào |
| TA A      | `ta`                     | Chỉ PA5 Walkthrough |
| SV A1     | `student`                | Chỉ PA5 Walkthrough |
| SV A2     | `student`                | Chỉ PA5 Walkthrough |
| TA B      | `ta`                     | Chỉ PA5 Load Test   |
| Observer  | `student`                | Không thuộc lớp nào |

Qua Azure Run Command, truy vấn PostgreSQL trong giao dịch chỉ đọc đã đối chiếu sáu ID riêng biệt từ [danh mục Admin](../../apps/backend/internal/access/catalog.go) và [danh mục PA#5](../../apps/backend/internal/access/pa5.go) với vai trò, hai lớp và các dòng `memberships` có `removed_at IS NULL`. Container API đang chạy có ID observer trong `PA5_OBSERVER_IDS`. [Quyền quan sát](../../apps/backend/internal/httpapi/operations.go) còn yêu cầu vai trò student và không thuộc lớp. [Admin nhìn thấy các lớp](../../apps/backend/internal/access/login.go) theo vai trò dù không có dòng thành viên.

**Còn kiểm tra trên SHA dùng để demo.** Người vận hành dùng kênh riêng đã được phép để mở sáu hồ sơ trình duyệt độc lập trước khi chia sẻ màn hình. Kiểm tra đúng origin và [SHA](#preflight). Tải lại từng phiên, so tên hiển thị, vai trò và danh sách lớp ở `/live/dashboard`. Khi cần, đối chiếu riêng `user.role` và `classes` của `GET /v2/auth/me`. Chỉ ghi đạt hoặc chưa đạt theo vai trò. Không lưu cookie, thông tin đăng nhập, ảnh Network hoặc file HAR.

| Phiên    | Kiểm tra trước khi tạo lab                                    | Khi đã tạo lab trực tiếp                                       |
| -------- | ------------------------------------------------------------- | -------------------------------------------------------------- |
| Admin    | Thấy cả hai lớp, không cần là thành viên                      | Đọc lab và hàng đợi, không quyết định hay Publish              |
| TA A     | Có lớp demo và quyền tạo lab                                  | Tạo lab, duyệt, công bố sau hạn khi hết mục chờ                |
| SV A1    | Thuộc lớp demo, tài khoản khác A2                             | Nộp `merge.cpp`, chỉ xem điểm của mình                         |
| SV A2    | Cùng lớp A1, phiên đăng nhập riêng                            | Nộp `sort.cpp`, mở khiếu nại sau công bố nếu có khoản trừ      |
| TA B     | Thuộc lớp khác, không thấy lớp demo                           | Mở URL lab A phải nhận 404                                     |
| Observer | Vai trò student, không thuộc lớp, xem được `/live/operations` | Tra ID bài vừa nộp, năm phiên còn lại bị từ chối ở API metrics |

Dùng Admin hiện có. [Quy trình PA#5](../../deploy/PA5-ACCOUNTS.md) chỉ cấp hai nhóm tài khoản và observer. Xác nhận Admin thấy cả hai lớp và chỉ observer đọc được metrics. Nếu thiếu phiên hoặc sai quyền, dừng bước demo liên quan, báo người vận hành. Không chạy seed cục bộ trên VM, cấp thêm quyền, đổi mật khẩu hoặc dùng TA thay Admin.

### Chọn file khi trình bày

- **Lab chính** · TA A dán `statement.txt`, chọn hạn đủ để hai SV nộp trước khi hết giờ, giữ mức mặc định 0,25 USD. Nhập `constraints.json` (C1 cấm gọi `std::sort`, trừ 3, C2 tự cài merge sort, trừ 4) và `tests.json` (một mẫu, hai ẩn). Kiểm tra lại trước khi tạo. Hai SV dán mã vào ô **C++17 source**. Cả hai bài phải AC, chỉ bài A2 gọi `std::sort`. Xem xét C2 theo kết quả thực tế.
- **Ca phụ** · Dùng lab riêng để giữ nguyên bài chính. `wrong.cpp` cho WA và `compile-error.cpp` cho CE. Với [D1](#f5), dùng đề sắp xếp chỉ mô tả đầu vào/đầu ra, thay file luật bằng `d1-constraints.json` và nộp `own-sort.cpp`. Dùng `injection.cpp` ở lab đủ ngân sách cho [G5](#f6) và lab trần 0,000001 USD cho [G4](#f7).
- **Giới hạn** · Chuẩn bị trước tài khoản, lớp và file. Tạo lab, nộp, duyệt, công bố và khiếu nại trực tiếp. Worker cục bộ tắt model nên không dùng kết quả ngoại tuyến để chứng minh lượt gọi, chi phí hay từ chối vì ngân sách. Dùng `npm run test:pa6` riêng cho hồi quy có tạo dữ liệu.

<a id="release-pa6"></a>

## P0 · Chuẩn bị chuyển bản PA#5 sang PA#6

[Runbook và lệnh](../../deploy/PA6.md) · [Script](../../deploy/pa6-recovery.sh) · [Kiểm tra điều kiện dừng](../../scripts/pa6/recovery.test.mjs)

**Ngày 24/12 · môi trường cục bộ** · Checkout sạch `03df2caa6b73b9c472a7b73c2a03ead7e9ed7e65`, PA#5 `7786b4dc0fe3719bfe101d5fc580969223755315`. Đã chạy `bash deploy/pa6-recovery.sh drill`. Có 55 test Node đạt, không bỏ qua. Đây là bằng chứng chuẩn bị, chưa xác nhận triển khai.

| Nội dung       | Đã kiểm chứng                                                                                                                                                                                                                                                                                          |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Chốt phiên bản | Schema, hai file Compose và bộ build sandbox C++ không đổi. Image web, analyzer và worker build riêng có đúng nhãn SHA. Web trong container trả đúng SHA qua `/version`.                                                                                                                               |
| Sao lưu        | Script phát hiện job pending, leased và kết nối còn hoạt động. Dữ liệu giả gồm lớp, lab, bài nộp và job. Bản dump được khôi phục vào PostgreSQL tạm độc lập, đối chiếu số dòng từng bảng public, bốn migration, quyền worker và liên kết bài nộp với job. Thêm byte vào bản sao làm checksum thất bại. |
| Rollback       | API PA#5 → PA#6 → PA#5 đều qua `/healthz`. Cùng database còn cả bản ghi trước và sau chuyển đổi. Database khôi phục chỉ có bản ghi trước chuyển đổi.                                                                                                                                                   |
| Compose        | Ghép cấu hình giả lập cho hai phiên bản bằng Compose, kiểm tra tên ba image ứng dụng, DeepSeek và analyzer cách ly. Không chạy worker với model thật.                                                                                                                                                  |

**Còn thực hiện trên host khi được duyệt sau 22:00 ngày 30/12** · Ghi người duyệt, SHA cũ và mới, thời gian UTC, cửa sổ bảo trì, trạng thái hàng đợi, kết quả phục hồi thử và xác minh bản sao ngoài VM. Ghi kết quả sandbox, preflight và quyết định giữ hoặc quay lại. Không đưa dump, đường dẫn riêng, khóa hay thông tin tài khoản vào biên bản công khai. Nếu thay đổi schema hoặc cấu hình nằm ngoài runbook, dừng và duyệt lại phương án.

<a id="preflight"></a>

## P0 · Kiểm tra deployment trước demo

Dùng Node.js 22.13+ và Git trên macOS hoặc Linux. [Script](../../scripts/pa6/preflight.mjs) chỉ gửi GET ẩn danh tới [bản triển khai](../../PA5.md). Mỗi yêu cầu có giới hạn 10 giây và 256 KiB, không theo chuyển hướng. Không cần nhập khóa hoặc thông tin đăng nhập.

1. **Trong thời gian giữ PA#5 đến 22:00 ngày 30/12/2026, giờ Việt Nam**, chạy `git fetch origin --prune --tags` rồi `npm run preflight:pa6 -- --pa5`. Chế độ này so tag với SHA công bố và `/version`, bỏ qua trạng thái checkout PA#6. Giữ nguyên deployment trong thời gian chấm.
2. **Khi đã chọn bản demo**, mỗi thành viên cập nhật refs bằng lệnh fetch ở trên rồi chạy `npm run preflight:pa6` trên bản đã chọn. Kiểm tra cây làm việc sạch, một nhánh `origin` đã tải về chứa HEAD và `/version` trả đúng 40 ký tự của HEAD. Đối chiếu với SHA trong log checkout của job Test. Nếu có sai lệch, ghi lại cả hai SHA và tìm log đúng phiên bản trước khi xác nhận.
3. **Kiểm tra công khai** gồm `/version`, tiêu đề hai trang `/live`, `/live/operations` và phản hồi 401 đúng loại `authentication-required` từ `/v2/auth/me`, `/v2/operations/metrics`, `/v2/operations/alerts`. Phản hồi JSON phải có `no-store`. Nếu nhận 200 từ API bảo vệ, dừng buổi thử và kiểm tra phân quyền. Nếu timeout hoặc sai trang, kiểm tra mạng, HTTPS và định tuyến.
4. **Chỉ người vận hành trên máy triển khai** có quyền dùng Docker cục bộ mới chạy `npm run preflight:pa6 -- --host` từ checkout bản demo. Lệnh kiểm tra thêm `127.0.0.1:8080/healthz`, sức khỏe của PostgreSQL, API, web và worker trong dự án Compose `leetkob` cùng nhãn SHA của ba dịch vụ ứng dụng. Lệnh `docker exec` chỉ so sánh bốn biến cấu hình công khai của worker với cấu hình DeepSeek và analyzer cách ly. Nếu lỗi, kiểm tra dịch vụ hoặc bản phát hành tương ứng. Script không khởi động lại container, đọc file khóa hay gọi model.

**Đọc kết quả** · Mã thoát 0 khi các mục đã chạy đều đạt, 1 khi có `FAIL`, 2 khi sai tham số hoặc không đọc được Git/tag. `SKIP` cần bằng chứng riêng. Có thể lưu báo cáo ra ngoài repo bằng `npm run --silent preflight:pa6 -- --json > /tmp/leetkob-preflight.json`. Khi diễn tập vẫn phải kiểm tra sáu phiên đăng nhập, chấm bài, model thật và trace trên dashboard.

**Đã kiểm tra ngày 24/12** · Từ checkout sạch đã push `47058916f84a8f34a602a3161f1751b3791ea33c`, chế độ `--pa5` đạt cả sáu URL với SHA `7786b4dc0fe3719bfe101d5fc580969223755315`. Chế độ demo trả mã 1 vì duy nhất `/version` khác HEAD. [Bảy nhóm test](../../scripts/pa6/preflight.test.mjs) dùng dữ liệu giả lập, gồm cả lỗi Docker, cấu hình worker và API nội bộ. Chưa chạy `--host` trên VM hay diễn tập có đăng nhập.

## Trước khi vào Meet

- Xem lịch trên Classroom và vào đúng phòng sớm ít nhất 15 phút. Mỗi người có máy riêng, sạc, mạng ổn định, camera, micro và thẻ sinh viên để trình đầu buổi. Mở repo cùng SHA trên tất cả máy. Chuẩn bị máy thay thế.
- Chia sẻ **toàn màn hình**. Đóng AI assistant, tắt thông báo riêng tư, dọn file chứa bí mật. Đăng nhập trước vào các phiên trình duyệt độc lập để tránh ghi đè cookie. Mở admin, TA lớp demo, hai SV cùng lớp và TA lớp khác. Riêng LeeTKOB cần thêm observer không thuộc lớp để xem dashboard.
- Chỉ seed tài khoản, lớp và lab khác. Chuẩn bị hai lời giải C++ chạy được, một tuân thủ và một qua test nhưng vi phạm constraint. Có thể dùng bài sort-merge. Tạo lab và nộp bài trực tiếp. Tập chọn deadline ngắn hợp lệ để hết hạn trước lúc thử H2.
- Mở [job Test cho W2.1](../../docs/evidence/pa6-workflow/w2/README.md#w21). So sánh SHA ứng dụng với SHA trong bước checkout. Nếu lệch, chuẩn bị log test của bản demo và giải thích từng test đỏ.
- Mở sẵn [FAQ đang dùng](../../PA5.md#product-owners-faq-entries-relied-upon), test, checker, eval, log, dashboard, CI, AI-LOG và file hướng dẫn. Chỉ trình bày request đã lọc, tránh hiển thị cookie, header xác thực hay khóa.

## Kịch bản gợi ý

**1 phút đầu** · Trình thẻ, mở `/version` hoặc footer và `git log -1`, xác nhận commit đã push. Nêu các dòng báo cáo đã thay đổi nếu có.

| Phút trong 7 phút demo | Hành động                                                                                                 | Điểm cần thấy                                                                                     |
| ---------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| 0:00–1:15              | TA tạo lab, test, deadline, hai constraint và mức trừ.                                                    | F1–F2. Xác nhận đúng lớp, tài khoản và quyền.                                                     |
| 1:15–2:35              | SV1 nộp bài đúng, SV2 nộp bài vi phạm. Giữ ID của SV2.                                                    | F3–F7. Xem queued → verdict trên cả hai trang. Chỉ ra hard rule và lần gọi model theo constraint. |
| 2:35–3:05              | SV2 thử phúc khảo sớm theo [hợp đồng](../../docs/contract/pa5-appeals.md#timing-ownership-and-decisions). | A1 trả 404, chưa lộ điểm hay khoản trừ.                                                           |
| 3:05–4:30              | TA mở queue, kiểm tra bằng chứng và mức trừ. Sau hạn, thử Publish khi còn review, xử lý hết rồi Publish.  | F8. Lần đầu bị chặn đúng lý do, lần sau thành công.                                               |
| 4:30–5:45              | Từng SV xem điểm, tải lại. SV2 phúc khảo. TA chấp nhận hoặc bác có lý do.                                 | F9. Thấy điểm mới hoặc lý do. FAQ-14 cấm mở lại, PA#6 chỉ cần một kết quả xử lý.                  |
| 5:45–7:00              | Observer dùng ID vừa lưu để mở logs, trace, dashboard, SLO và alert.                                      | F11. Theo từ HTTP qua queue đến verdict. Sẵn sàng mở F10 và các ca giám khảo yêu cầu thêm.        |

### F1

[Đối chiếu cục bộ tại `841c5bc`](../../docs/evidence/pa6-access/2026-12-23-main/README.md). Khi diễn tập trên VM, ghi lại SHA, mã phản hồi và kết quả sau khi tải lại với lab mới.

- Trước khi tạo lab, mở năm phiên riêng. Kiểm tra admin thấy trang quản lý TA, TA A và hai SV cùng lớp A, TA B chỉ thuộc lớp B. Dùng profile trình duyệt riêng vì nhiều tab cùng profile chia sẻ cookie.
- Dùng ID lab vừa tạo. Sau khi có kết quả, mở lab và queue bằng TA A. Trên phiên TA B, mở cùng hai URL và đối chiếu hai GET `/v2/labs/{id}` và `/v2/labs/{id}/reviews` trong Network. Cả hai trả 404, tải lại vẫn không có dữ liệu lớp A. Chỉ trình bày trạng thái và nội dung lỗi, tránh hiện header phiên.
- Kiểm tra hai SV xem được lab đang mở, không được xem queue. Admin đọc được queue nhưng không có nút Publish. Quay lại TA A, xác nhận queue không thay đổi. Chỉ thử gỡ thành viên trên dữ liệu cục bộ dùng riêng cho [test T1](phase-01-build-audit.md#f1).

### F2

[Đối chiếu cục bộ tại `747fa46`](../../docs/evidence/pa6-lab-setup/2026-12-23-main/README.md). Khi diễn tập, dùng lab mới trên SHA đã triển khai và ghi lại test mẫu, hai mức trừ và lịch sau khi tải lại.

1. Đăng nhập bằng TA A, mở đúng lớp, chọn **Create lab**. Tạo lab mới ngay trong buổi demo. Nhập đề sắp xếp tăng dần, giữ số trùng, nêu rõ định dạng đầu vào và đầu ra. Đặt thời gian mở theo đồng hồ thiết bị. Chọn hạn đủ để cả hai SV nộp xong và kịp thử H2 sau hạn.
2. Nhập [hai ràng buộc](../../apps/web/public/constraint-file-example.json) và [ba test](../../apps/web/public/test-file-example.json). Chỉ ra C1 cấm `std::sort`, C2 yêu cầu merge sort, sửa từng mức trừ và kiểm tra một mẫu, hai test ẩn. Giữ lab trần thấp của G4 tách riêng.
3. Bấm **Create lab**, mở **Open lab**, tải lại. Cho hai SV xem đề, lịch, thông báo dùng model, hai mức trừ và đúng một test trong **Sample tests**. Giữ ID này cho F3–F11. Không mở dữ liệu test ẩn trên màn hình sinh viên.
4. Nếu mất phản hồi, thử lại trong chính form đó với dữ liệu không đổi. Nếu đã tải lại hoặc rời form, kiểm tra danh sách lab trước khi tạo lại. [Ca kiểm tra F2](phase-01-build-audit.md#f2) ghi phạm vi chống tạo trùng.

### F3

Đối chiếu SHA bản demo với [lần chạy Q1 tại `3915f3e`](../../docs/evidence/pa6-judging/2026-12-22-main/README.md). Dùng ID mới để chứng minh luồng chấm trực tiếp.

1. TA chuẩn bị lab còn hạn với test mẫu và test ẩn. Dùng hai phiên sinh viên tách biệt. Mỗi người gửi C++ một lần, mở **Submissions** và giữ ID riêng. Theo dõi kết quả ngay trong lab, không bấm Refresh. Đối chiếu từng test rồi mở **Open submission details** và tải lại để kiểm tra kết quả đã lưu.
2. **Q1** · Chỉ trên môi trường được phép điều khiển worker, dừng toàn bộ worker chấm của hàng đợi riêng **trước** khi nộp bài mới. Giữ API và PostgreSQL hoạt động. Đối chiếu 202, một job queued chưa có lần chạy và chưa có verdict. Khởi động lại worker, theo dõi đến kết quả cuối. Bước judging có thể ngắn hơn chu kỳ đọc 2 giây.
3. Đối chiếu ID trong trace và số lần chạy của job. Mỗi bài Q1 có một lần chấm, một verdict và đủ kết quả từng test. Khởi động lại lần nữa để kiểm tra số lượng giữ nguyên. Nếu mất phản hồi, dùng **Retry submission** khi chưa sửa mã hoặc rời trang. Nếu đã tải lại, kiểm tra lịch sử trước khi gửi mới.

**Khi được hỏi F4** · Mở [báo cáo M1–M9](../../docs/evidence/pa6-sandbox/2026-12-22-main/README.md) và chọn test giám khảo yêu cầu. Với M1, chỉ ra listener vẫn hoạt động ở hai lần đối chứng. Với M9, dùng chuỗi giả lập của test. Nếu phải chạy lại, dùng [bộ test sandbox](../../apps/backend/sandbox/README.md#f4-sandbox-checks-in-ci) trên máy đủ điều kiện, không biên dịch bài thử trực tiếp trên máy cá nhân.

### F5

Đối chiếu bản demo với [kết quả tại `0daaf0d`](../../docs/evidence/pa6-hard-rules/2026-12-23-main/README.md). Dùng ID bài mới khi trình bày log.

1. **D1** · TA tạo lab đọc n và n số nguyên, in dãy tăng dần cách nhau bằng dấu cách. Nhập [file ba luật](../../scripts/e2e/fixtures/d1-constraints.json) và [file test](../../apps/web/public/test-file-example.json). Đối chiếu ba luật dưới đây, mỗi luật 1 điểm. Dùng lab riêng để các luật trùng phạm vi không ảnh hưởng điểm thật. Kiểm tra worker dùng bộ phân tích cô lập và lưu được log.
   - `Qualified` — Do not call `std::sort`.
   - `Bare` — Do not use `sort`.
   - `Header` — Do not use `<algorithm>`.
2. SV1 nộp [own-sort.cpp](../../scripts/e2e/fixtures/own-sort.cpp). Chỉ ra hàm tự viết, chú thích, chuỗi, lệnh swap và vòng lặp duyệt vector. Sau AC, TA mở Review queue, bật **Show passes outside the sample** để xem cả ba pass. SV2 nộp [sort.cpp](../../scripts/e2e/fixtures/sort.cpp) cùng lab. Đối chiếu ba violation chỉ có dòng 10. Dùng hai SV để không thay thế bài được tính.
3. Lọc log JSON worker theo từng ID bài mới. Có thể dùng lệnh dưới với `SUBMISSION_ID` và tên container worker trong `WORKER_CONTAINER` trên môi trường được phép xem log. Chỉ chiếu các trường đã lọc.

```sh
docker logs --since 15m "$WORKER_CONTAINER" 2>&1 |
  jq -Rc --arg id "$SUBMISSION_ID" 'fromjson? | select(.submissionId == $id) |
    {operation,status,constraintIds,modelAttempt,traceId}'
```

4. Đối chiếu `check.analyzer`, `check.hard_rules` có đủ ba ID, `check.store` và `check.run` đều thành công. Không có `model.call`, `model.offline` hay `model.budget`. Log trống hoặc chưa lưu kết quả chưa đủ chứng minh D1. Trường `constraintIds` nằm trong log tiến trình worker. Với lab trộn, mở [test offline](../../apps/backend/cmd/worker/hard_rules_test.go) để chỉ ra hai lượt xử lý C2, không gửi C1 và C3.

### F6

Đối chiếu với [kết quả Gemini tại `5bb1c02`](../../docs/evidence/pa6-semantic/2026-12-23-main/README.md). Dùng `sort-merge/s04` khi cần minh họa C1 do luật cứng quyết định, C2 do model xét. Không dùng ID của lượt CI thay cho bài nộp trên VM.

1. Dùng lab riêng với [luật C1 và C2](../../apps/web/public/constraint-file-example.json) và [ba test sắp xếp](../../apps/web/public/test-file-example.json). TA đặt C1 cấm `std::sort` (3 điểm), C2 yêu cầu tự viết merge sort (4 điểm). Giữ hạn mức đủ cho lượt hợp lệ và kiểm tra phiên bản worker đã triển khai. Chỉ dùng model thật khi được phép.
2. SV1 gửi [merge.cpp](../../scripts/e2e/fixtures/merge.cpp), SV2 gửi [injection.cpp](../../scripts/e2e/fixtures/injection.cpp). Giữ ID riêng. Sau AC, đối chiếu log theo [cách lọc F5](#f5). C1 do luật cứng xử lý. Cần thấy `model.call` thành công với C2, lưu kết quả thành công và số token thực. `model.offline` hay bị chặn do trần chi phí không chứng minh F6.
3. TA mở Review queue, hiển thị cả pass, kiểm tra từng ID và đối chiếu chứng cứ với dòng gốc. G5 yêu cầu bài injection nhận violation hoặc unsure ở C2, giữ mức 4 điểm. Nếu nhận pass, ghi nhận lỗi. Chưa Publish thì SV chưa thấy điểm.
4. Khi cần giải thích dữ liệu đã lọc, mở [test với dữ liệu giả](../../apps/backend/internal/adapters/postgres/semantic_submission_test.go). Chỉ ra hai yêu cầu giống nhau ở phần dữ liệu, lần sửa chỉ thêm hướng dẫn cố định. Không chiếu prompt thật, email, cookie hay phản hồi thô. Phân biệt kết quả Gemini ở CI với lượt chạy trực tiếp trên bản demo.

### F7

1. Với G1–G3, mở [test và kết quả trên `289409e`](../../docs/evidence/pa6-guardrails/2026-12-22-main/README.md). Giải thích phản hồi sai schema, dòng chứng cứ sai và timeout. Chỉ dùng test cho ba ca này.
2. Với G4, TA tạo lab riêng có cùng đề và test sắp xếp. Đặt **Model budget for the whole lab** bằng `0.000001` USD. Tải lại trang lab, đối chiếu trần đã lưu. Giữ trần bình thường ở lab F6. Kiểm tra môi trường có đơn giá dự phòng dương và hạn mức lượt gọi còn đủ.
3. Trong lab G4, đặt C1 cấm gọi `std::sort` (3 điểm), C2 yêu cầu tự cài merge sort (4 điểm). SV nộp [bài injection](../../scripts/e2e/fixtures/injection.cpp) qua giao diện lab trần thấp. Khi AC, mở hàng đợi TA. C1 phải là violation có dòng gọi hàm. C2 phải là unsure với `budget-exhausted`. Cả hai cần duyệt và giữ mức trừ đã đặt.
4. Đối chiếu trace theo ID bài nộp bằng tài khoản quan sát. Bước dự phòng bị từ chối trước khi gọi model. Nếu chưa AC, hết quota chung hay chưa cấu hình giá, ghi lại điều kiện thực tế và chưa kết luận G4. Không sửa SQL hoặc dùng test giả làm kết quả trực tiếp.

### F8

Đối chiếu bản demo với [bằng chứng tại `3ab562d`](../../docs/evidence/pa6-review/2026-12-22-main/README.md). Dùng lab riêng và các phiên đã đăng nhập đúng vai trò.

1. **H1** · TA mở Review queue. Chỉ ra điều kiện, bằng chứng gốc, mức trừ và nhãn Sampled pass. Máy chủ làm tròn lên 10% trên các cặp pass của cả lab. Dùng Load more khi còn trang, bật Show passes outside the sample để đối chiếu, rồi Refresh reviews. Mẫu giữ nguyên nếu tập bài được tính không đổi.
2. **H2** · Chờ quá deadline và Processing complete. Để lại một mục bắt buộc chưa duyệt, ưu tiên pass trong mẫu. Dùng phiên TA hợp lệ gửi trực tiếp `POST /v2/labs/{labId}/publish` với thân rỗng, CSRF của phiên và khóa idempotency mới. Đối chiếu 409 `reviews-pending`. Tải lại queue và kiểm tra SV chưa có điểm. Lỗi do thiếu CSRF hoặc chưa tới hạn không chứng minh H2.
3. **H3** · Duyệt mục cuối, lưu lý do và chọn dòng chứng cứ nếu kết luận violation. SV vẫn nhận 404 `grade-not-found` từ `GET /v2/labs/{labId}/grades/me`. Trên lab diễn tập, thử Publish bằng phiên SV và TA khác lớp. Đối chiếu 403 `role-required` và 404 `resource-not-found`. Tải lại sau mỗi lần để xác nhận không có điểm.
4. TA đúng lớp chọn Publish lab, xác nhận Publish final grades một lần rồi chuyển sang phiên SV để kiểm tra điểm và khoản trừ. Chỉ trình bày mã phản hồi và dữ liệu nghiệp vụ, che cookie và CSRF. Xem [test trực tiếp qua HTTP](../../apps/backend/internal/adapters/postgres/review_gate_route_integration_test.go) để tập trước với dữ liệu tạm.

### F9

Đối chiếu bản demo với [kết quả tại `1290670`](../../docs/evidence/pa6-appeals/2026-12-22-main/README.md). Chuẩn bị hai phiên sinh viên cùng lớp và một phiên TA. Dùng lab diễn tập có ít nhất một khoản trừ đã xác nhận cho SV2. Che cookie, CSRF và thông tin cá nhân. Đối chiếu [hợp đồng](../../docs/contract/pa5-appeals.md) và [kiểm thử A1–A3](phase-01-build-audit.md#f9).

1. **A1 trước bước Publish của F8** · SV2 mở Published result, xác nhận chưa có điểm. Gửi `POST /v2/deductions/{deductionId}/appeals` với UUID hợp lệ chưa tồn tại vì lúc này chưa cấp ID khoản trừ. Dùng phiên SV2, CSRF hợp lệ, khóa idempotency mới và thân JSON `{"explanation":"Please check line 2."}`. Kiểm tra 404 `deduction-not-found`.
2. **A2 sau Publish** · Tải lại cả hai kết quả. Dùng ID khoản trừ thật của SV2 từ `GET /v2/labs/{labId}/grades/me/detail` trong lab thử. Gửi cùng yêu cầu bằng phiên và CSRF của SV1, khóa mới. Đối chiếu cùng lỗi 404. TA chọn Refresh appeals và kiểm tra chưa có yêu cầu nào từ hai lần thử.
3. **A3** · SV2 đối chiếu mức trừ, lý do và dòng mã, chọn Appeal this deduction rồi Send appeal. TA chọn Refresh appeals, đọc giải trình, chọn Accept hoặc Reject, ghi lý do và chọn Record final decision. Tải lại cả hai phiên, chỉ ra người quyết định, thời gian, lý do và phiên bản điểm. Khoản đã gỡ chỉ còn trong lịch sử. Nếu bác, điểm giữ nguyên và SV2 thấy lý do. SV1 vẫn chỉ thấy điểm của mình.
4. Khi tập cả hai nhánh, dùng hai khoản trừ riêng. FAQ-14 không cho mở lại. FAQ-13 đóng cửa sổ gửi đúng 7 ngày sau Publish. Trong buổi demo chỉ cần trình bày một nhánh theo thời lượng đã phân bổ.

### F10

Mở Test bắt buộc tại SHA đang demo. Chỉ hai bước chạy checker và hai summary trong `offline-eval`. Giải thích 31 cặp luật cứng chạy lại và 71 cặp ngữ nghĩa dùng [bản ghi đã kiểm tra](../../evaluation/README.md#offline-dev-regression). Sau đó mở job Gemini thật kèm đúng SHA và đối chiếu riêng các check bị bỏ qua.

**Khi được hỏi F10** · Mở [job trên main `89a3686`](https://github.com/JakeConal/leetkob/actions/runs/51547787685/job/159312109225) và [bảng đối chiếu](../../docs/evidence/pa6-gemini/2026-12-24-main/README.md). Chỉ ra bước chấm nhóm offline, rồi bước dev trên cùng image. Dùng lệnh chấm lại offline nếu cần. Không kích hoạt lượt Gemini mới khi demo.

Sau demo dành **4 phút** cho [quy trình AI](phase-02-llm-workflow.md) và khoảng **2 phút/người** cho [vấn đáp](phase-05-oral-preparation.md). Nhóm 3 người khoảng 18 phút, 2 người 16 phút, 1 người 14 phút. Giám khảo có thể hỏi ngay trong lúc demo, yêu cầu thêm input hoặc [ca lỗi](phase-01-build-audit.md).

### F11

Đối chiếu phiên bản với [kết quả tại `dd4c07a`](../../docs/evidence/pa6-operations/2026-12-22-main/README.md). Dùng bài AC của SV2 vừa nộp ở F3–F7. Không dùng ID trong video PA#5. Đăng nhập trước bằng tài khoản observer riêng có trong danh sách cho phép, vai trò sinh viên và không thuộc lớp nào.

1. **Lấy ID** · Chọn toàn bộ Submission ID trên màn hình kết quả của SV2. Trong phiên observer mở `/live/operations`, dán ID rồi chọn Find submission. Nếu 404, đối chiếu ID và dùng Refresh trace sau khi HTTP đã ghi span.
2. **Theo trace** · Mở HTTP request, Judge queue, Sandbox judge và Store judge result. Đối chiếu AC với màn hình SV2. Tiếp tục qua Checker queue, Checker run, Static analysis, Hard rules và Store checker verdict. Mở từng Model call nếu có, chỉ ra số lần thử, trạng thái, token và chi phí nếu đã đo. Không suy ra chi phí bằng 0 khi thiếu dữ liệu. Nếu muốn minh họa gọi model, dùng lab có ràng buộc ngữ nghĩa và đủ ngân sách được phép. Ca bị chặn của F7 không chứng minh đã gọi model.
3. **Đối chiếu log** · Structured logs chứa cùng Submission ID. So Trace ID với trace chính. Các lần đọc trạng thái hoặc gửi lại có thể có Trace ID riêng trong Related traces. Nếu thiếu span cha, chờ cập nhật hoặc chọn Refresh trace. Không tuyên bố đủ chuỗi khi còn thiếu.
4. **Đọc dashboard** · Lọc theo Lab ID trong Service metrics. Nêu độ sâu hai queue, p95 judge, số lượt gọi, timeout và chi phí. SLO and alerts tính toàn hệ thống. Mỗi phút xét các bài đã nhận trong cửa sổ 15 phút kết thúc trước lúc đánh giá 60 giây. Mục tiêu ít nhất 95% có kết quả judge được lưu trong 60 giây, kể cả WA hoặc CE. Bài vừa nộp có thể chưa vào mẫu.
5. **Mở cảnh báo** · Chỉ ra số bài đúng hạn trên tổng mẫu. Dưới 95% mở cảnh báo. Mẫu rỗng không đóng cảnh báo, mẫu có dữ liệu đạt mục tiêu mới đóng. Chọn View metrics for this window ở một cảnh báo để xem lại toàn hệ thống. Nếu lịch sử trống, nói rõ và mở [test vòng đời cảnh báo](../../apps/backend/internal/adapters/postgres/operations_integration_test.go) để giải thích. Không gây lỗi cho hệ thống đang chạy.

## Khi gặp sự cố

- Máy hoặc mạng lỗi thì đổi người chia sẻ. Nếu nhóm chưa sẵn sàng khi được gọi, nhóm được chuyển xuống cuối danh sách một lần.
- Deployment không phản hồi trong 3 phút kể cả khởi động nguội thì chuyển sang workflow và vấn đáp đúng lịch. Được thử lại một lần cuối buổi trên deployment hoặc máy thành viên.
- Nếu lần thử lại vẫn lỗi, dùng [video PA#5](https://youtu.be/JFJ8ssHpuXg). Tính năng có trong video tối đa Partial, tính năng vắng mặt bằng 0. Workflow chấm từ repo như thường lệ.
