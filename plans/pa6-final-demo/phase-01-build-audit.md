---
phase: 1
title: "Kiểm tra sản phẩm trên bản demo"
status: in-progress
dependencies: []
---

# 01 · Kiểm tra sản phẩm

[Kế hoạch](plan.md) · [Bảng F1–F11](../../openspec/PA6.md) · [Đặc tả](../../openspec/changes/complete-pa6-final-demo/specs/final-build/spec.md)

## Mốc kiểm tra

1. Ghi commit của ứng dụng, phiên bản triển khai và CI. Đối chiếu `git log -1 --format=%H` với [endpoint phiên bản](../../apps/web/app/version/route.ts). Kiểm tra commit đã push và mọi máy đều ở đúng bản.
2. Trên môi trường thử riêng đủ PostgreSQL, Docker, Landlock và Go 1.27.5, chạy [các lệnh của repo](../../AGENTS.md#commands). Ghi rõ test bị bỏ qua. Không dùng model thật trong unit hay contract test.
3. Chạy [luồng 7 phút](phase-04-demo-rehearsal.md) trên bản sẽ trình bày. Với mỗi dòng F, ghi mức Full, Partial hoặc None, kết quả thực tế và bằng chứng. Lần chạy tải PA#5 không được chấm lại.

## Regression PA6

Ngày 24/12/2026, đối chiếu bản gốc `439ff0ae028d11bae39d1ed82b397ab51f4d92c4` với cây mã đang sửa trên macOS arm64. Các số dưới đây là kết quả cục bộ. Chưa dùng chúng làm bằng chứng CI, VM hay model thật.

- **Trình duyệt** · Khi thiếu `TA_PUBLISH_PLAYWRIGHT_DIR`, test SV cũ dừng ngay lúc nạp. Sau khi đặt thủ công các biến, 88/88 ca gốc đạt. [Lệnh mới](../../scripts/LOCAL.md#browser-regression) dùng Playwright 1.66.0 trong repo, một Next.js production trên loopback và API giả lập. Chạy hai lần đều đạt 88/88, không bỏ qua. Đã thử cả địa chỉ ngoài loopback và URL có thông tin đăng nhập, đường dẫn, query hoặc fragment. Trình kiểm tra từ chối trước khi mở trang.
- **Mốc thời gian** · Cố định đồng hồ ở các phiên giả lập có lời mời đang chờ hoặc lab còn mở. Lần nộp mẫu nằm trước hạn. Thời hạn phúc khảo tính đúng bảy ngày từ lúc công bố. [E2E](#e2e-pa6) vẫn chờ hạn thật.
- **PostgreSQL 18** · Trước khi sửa, test cha đạt dù `official_sort-merge` báo SKIP nếu thiếu cả biến môi trường và bản sao trong `/tmp`. Sau khi sửa, [test tạo lab](../../apps/backend/internal/httpapi/labs_integration_test.go) đọc mặc định từ repo và đạt. Trong thư mục tạm, cả hai lần thử thiếu đề và sai SHA-256 đều làm test thất bại. Đã xác minh 128 file chính thức, giữ nguyên manifest và nhãn.
- **Go 1.27.5** · Lần chạy `go test -race -json -p=1 -count=1 ./...` có 683 test và test con đạt, một ca chủ động bỏ qua. Chạy riêng `TestMarkingImageProxyAndOffline` với `LEETKOB_MARKING_IMAGE_TEST=1` đã đạt bằng proxy giả lập. [Test image](../../apps/backend/internal/checker/image_test.go) báo lỗi nếu thiếu file nhãn khi có Docker. [Test pipeline](../../apps/backend/internal/flow/flow_test.go) chỉ thăm dò cổng 5432 khi thiếu `POSTGRES_URL`.
- **F1 và F3** · Trên Compose tạm, Admin ngoài lớp nhận 200 khi đọc danh sách và trạng thái bài nộp. Chủ dự án duyệt giữ quyền chỉ đọc này. Đã đồng bộ [hợp đồng PA3](../../docs/contract/pa3-api.md), [v2](../../docs/contract/v2/README.md) và [test hợp đồng](../../apps/api/test/contract/production-contract.test.ts). Lần thử nộp đầu tiên dự kiến 403 nhưng nhận 404 vì tài khoản không thuộc lớp. [Luồng mới](../../scripts/pa6/flow.mjs) kiểm tra loại lỗi, hai biên nhận qua TA, trường hiển thị, cách ly giữa SV và việc từ chối tải mã nguồn riêng sau Publish.
- **Bộ kiểm tra chung** · `npm test` đạt trên bản làm việc với PostgreSQL tạm, Docker và `LEETKOB_MARKING_IMAGE_TEST=1`, gồm 41 test script, 76 test API, 77 test web và Go có dò race. Sau khi cập nhật hợp đồng, đã chạy lại 76 test API tại `1668198`. Lint, format, typecheck và build đạt trên bản sao sạch. `npm run security` qua ngưỡng của repo, còn một cảnh báo mức trung bình ở `semver`.

**Chạy lại trên commit `1668198226dd6de645a883853190772d02ce6155`** · Hai checkout sạch tại cùng SHA. `npm run test:browser` dùng cổng mặc định 31061, đạt 88/88, không bỏ qua. `npm run test:pa6` đối chiếu `/version` ở cổng 31962 và đạt toàn bộ luồng. Admin thấy đúng hai bài và trạng thái giống chủ bài, không nộp thay hay tải mã nguồn riêng sau Publish. Hai SV không đọc được bài của nhau. Hai lượt chấm, bốn finding, hai kết quả phúc khảo, không gọi model.

**Sau phản hồi SonarCloud của [PR #129](https://github.com/JakeConal/leetkob/pull/129)** · Bốn phép sắp xếp thiếu hàm so sánh trong kiểm tra mới khiến Reliability Rating on New Code ở mức D. Chuyển sang so sánh tập trường và tập ID, yêu cầu đúng hai bài với hai ID khác nhau. Chạy lại `npm run test:pa6` trên checkout sạch `e67fec7bd1731dc18d3d584d39da58e57ea90490`, khớp `/version`, đạt từ seed đến kiểm tra logs, trace, SLO và cảnh báo. Số lần gọi model bằng 0.

Để lặp lại, dùng [hướng dẫn trình duyệt](../../scripts/LOCAL.md#browser-regression), chạy `npm test` với PostgreSQL tạm và Docker, rồi chạy `npm run test:pa6` riêng. Khi kiểm tra F2, tìm dòng PASS của test con bằng lệnh có `-v` ở [phần F2](#f2). Ghi riêng mọi ca SKIP.

## E2E PA6

**Đạt trên checkout sạch `58c42a8710f20ef52eadf55370d3024f25bd90b2` ngày 24/12/2026** · Đã đối chiếu `/version` trên cổng 31962 với SHA, dùng Chromium và PostgreSQL trong môi trường Compose cục bộ. Cả sáu phiên và các bước dưới đây đều đạt. Sau reload, hai quyết định pass và hai quyết định violation vẫn còn. Bảng điểm SV2 giữ khoản trừ C1 là 3,00 và gỡ C2 là 4,00. Mỗi bài có một lần chấm, không gọi model thật.

Lần chạy đầu dừng ở thao tác chọn verdict vì radio ẩn không nhận sự kiện chuột. Đã sửa test để bấm nhãn hiển thị và kiểm tra radio được chọn trước khi lưu. Bộ [hồi quy giao diện](#regression-pa6) dùng API giả lập cũng đạt 88/88 trong đợt này.

Chạy [`npm run test:pa6`](../../scripts/LOCAL.md#pa6-offline-e2e) trong checkout sạch. [Playwright](../../scripts/pa6/ui.mjs) đăng nhập sáu tài khoản riêng, dùng giờ UTC và hạn thật trên form. [Bộ kiểm tra](../../scripts/pa6/flow.mjs) dùng cookie của từng phiên cho các yêu cầu trực tiếp. Chỉ seed dữ liệu chuẩn bị. Lab, bài nộp, quyết định và phúc khảo của luồng này được tạo qua giao diện.

| Phiên             | Điều kiện nghiệm thu                                                                                                                                                                           |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TA lớp A          | Tải lên hai file JSON, tạo lab, kiểm tra ngân sách 0,012345 USD sau reload. Duyệt bốn mục, chọn dòng chứng cứ cho vi phạm. Kiểm tra Publish bị khóa, xác nhận công bố sau hạn và tải lại.      |
| Hai SV lớp A      | Nộp khi worker dừng. Cả hai trang tự hiện Accepted sau khi chạy lại worker. Mỗi ID có đúng một lần chấm. Trước Publish chưa hiện điểm. Sau Publish, SV1 thấy 10 và SV2 thấy 3.                 |
| SV2 và TA lớp A   | Gửi hai phúc khảo. TA bác C1 và chấp nhận C2. Tải lại để đối chiếu người quyết định, thời điểm, lý do và điểm cuối 7. Kiểm tra gửi lại với khóa cũ của giao diện và chặn mở lại bằng khóa mới. |
| Admin và TA lớp B | Admin xem queue và kết quả chấm, không có nút lưu quyết định, Publish hay nộp thay. TA lớp B mở thẳng lab và queue đều thấy Not found. Đối chiếu bằng yêu cầu API riêng.                       |
| Observer          | Lọc theo lab mới, tra ID của SV2, mở trace, log, SLO và lịch sử cảnh báo. Đối chiếu cả hai trace và số lần gọi model bằng 0.                                                                   |

Chỉ coi đây là bằng chứng chạy cục bộ. Khi [diễn tập](phase-04-demo-rehearsal.md), vẫn cần khớp SHA của VM, kiểm tra model thật và chia sẻ toàn màn hình.

### Lịch sử kiểm tra với hai phiên SV

Ngày 24/12/2026, đã chạy [hướng dẫn cục bộ](../../scripts/LOCAL.md#pa6-offline-e2e) trên cây mã đang sửa, sau đó chạy lại thành công trên checkout sạch `5437387da38d39ef8f678c789f1956aeba87d5f0` với `/version` trùng SHA. Lượt này chỉ xác nhận E2E. Bộ test hợp đồng phát hiện hai tên scope chưa hợp lệ ở bản này. Bản tiếp theo giữ scope lớp hiện có và kiểm tra riêng [quyền đọc của Admin](../../apps/api/test/contract/production-contract.test.ts). Lệnh `npm run test:pa6` dựng Compose riêng. Khi cây mã sạch, [runner](../../scripts/pa6/run.mjs) đối chiếu SHA của Git với `/version`. Khi còn thay đổi, bản dựng có phiên bản null và không được dùng làm bằng chứng cho một SHA.

| Bước                                             | Kết quả quan sát                                                                                                                                                                                           |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Seed và kiểm tra quyền](../../scripts/e2e.mjs)  | Đủ 5 ca C++ gồm bài đúng, vi phạm, injection, WA và CE. Admin đọc được lab và queue. Gửi quyết định trả 404, Publish trả 403, queue giữ nguyên.                                                            |
| [Hai phiên Chromium](../../scripts/pa6/flow.mjs) | TA tạo lab qua API, hai SV nộp khi worker dừng. Sau khi khởi động lại, cả hai trang tự chuyển sang Accepted. Mỗi bài có một lần chạy judge.                                                                |
| Kiểm tra và công bố                              | C1 do luật cứng xử lý. C2 nhận unsure do schema của model ngoại tuyến. Bốn mục cần duyệt. API từ chối công bố trước hạn, khi còn mục chưa duyệt và khi sai quyền.                                          |
| Phúc khảo và truy vết                            | SV1 giữ 10 điểm. SV2 từ 3 lên 7 sau một yêu cầu được chấp nhận và một yêu cầu bị bác. Tải lại giữ đúng điểm. Observer đọc được log, trace, metrics, SLO và lịch sử cảnh báo. Số lần gọi model thật bằng 0. |

Một lượt trước khi sửa cho WA với cùng mã merge sort từng được AC. [Test hồi quy](../../apps/backend/internal/sandbox/attach_test.go) tái hiện mất dữ liệu ở cả hai luồng khi CLI thoát trước lần đọc cuối. [Bản sửa](../../apps/backend/internal/sandbox/controller.go) đọc hết hai luồng trước khi gọi `Wait`, giữ nguyên thời hạn và tổng giới hạn đầu ra. Chưa có bản ghi stdout của lần WA để quy kết chắc chắn nguyên nhân.

Lệnh này tách biệt với CI. Vẫn cần bằng chứng riêng cho M1–M9, các guardrail còn lại, F6/F10 có provider và buổi chạy trên deployment.

## Những ca cần tách khỏi luồng chính

| Nhãn   | Cách kiểm chứng                                                                                                                            | Quan sát mong đợi                                                                                                                  |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| T1, H3 | Mở phiên TA lớp khác để đọc lab, queue và thử Publish. Thử Publish bằng SV.                                                                | API từ chối theo vai trò hoặc che tài nguyên. Tải lại không đổi dữ liệu.                                                           |
| Q1     | Chỉ ở môi trường được phép điều khiển worker, dừng worker trước khi nộp, giữ ID rồi khởi động lại.                                         | Từ queued đến đúng một kết quả chấm. Kiểm tra lịch sử và trace, không gửi bài lần nữa.                                             |
| M1–M9  | Đối chiếu từng ca bên dưới với log CI. Khi được yêu cầu chỉ dùng bộ kiểm tra có sẵn trong sandbox đủ điều kiện.                            | Có kết quả từng ca thực thi. Không suy ra pass từ tên job.                                                                         |
| D1, G5 | Thử ca bẫy theo [test hard rule](../../apps/backend/internal/checker/hardrule/decide_test.go), đối chiếu các constraint với log gọi model. | Luật đã quyết định không đi qua model. Mức trừ thuộc cấu hình TA.                                                                  |
| G1–G4  | Mở [test giới hạn](../../apps/backend/internal/semantic/limits_test.go) cho G1–G3. Chuẩn bị lab có cap thấp cho G4.                        | Schema sai, bằng chứng không khớp, timeout hoặc hết hạn mức dẫn tới unsure kèm lý do. G1–G3 chỉ kiểm tra bằng test trong buổi thi. |
| H1, H2 | Kiểm tra [mẫu theo lab](../../apps/backend/internal/review/sample.go). Thử API Publish sau hạn khi đã xử lý xong bài nhưng còn review.     | Server chọn ngẫu nhiên ổn định, làm tròn lên 10% pass. Yêu cầu bị chặn vì review, không nhầm với lỗi chưa hết hạn.                 |
| A1–A3  | Thử trước Publish, sai chủ rồi đúng chủ. Kiểm tra sau khi TA xử lý.                                                                        | Hai lần đầu 404. Ghi nhận TA, thời gian, lý do và điểm theo quyết định.                                                            |

### F1

**Đạt cục bộ tại `841c5bc`** · [Kết quả sau PR #117](../../docs/evidence/pa6-access/2026-12-23-main/README.md) gồm năm phiên trình duyệt với Go API, chuyển tài khoản giữa hai tab, sáu test Go chính và 84 test trình duyệt.

**Tài khoản, vai trò và lớp** · Dùng dữ liệu thử nghiệm riêng. Chạy [test T1](../../apps/backend/internal/httpapi/class_access_integration_test.go) với PostgreSQL qua `POSTGRES_URL`. Lab đang mở thuộc lớp A. Queue có hai kết quả được lưu qua checker với judge, analyzer và model giả lập.

| Phiên          | Đọc lab | Đọc queue | Thao tác trên giao diện                 |
| -------------- | ------- | --------- | --------------------------------------- |
| TA lớp A       | 200     | 200       | Tạo lab, mời SV và duyệt                |
| TA lớp B       | 404     | 404       | Không có form tạo lab hoặc mời SV lớp A |
| SV lớp A       | 200     | 404       | Không có quyền duyệt                    |
| Admin          | 200     | 200       | Quản lý TA, chỉ đọc lab và queue        |
| Chưa đăng nhập | 401     | 401       | Cần đăng nhập                           |

1. So sánh phản hồi của TA lớp B với ID không tồn tại. Kiểm tra `application/problem+json`, `no-store`, đường dẫn và các trường lỗi. Header vai trò hoặc lớp không được cấp thêm quyền. Gỡ TA lớp A trong cơ sở dữ liệu thử nghiệm. Phiên còn hiệu lực phải mất quyền ở cả hai đường dẫn.
2. Chạy [onboarding](../../scripts/browser/onboarding.test.mjs) và [đổi phiên xem điểm](../../scripts/browser/published-result.test.mjs) trên Next.js production với Playwright đã ghim trong repo. Các test này mô phỏng HTTP. Xác nhận đổi tài khoản ở tab khác xóa bản nháp cùng lý do trừ điểm ở cả bảng điểm và phần phúc khảo.
3. Mở thêm năm phiên trình duyệt độc lập với Go API và PostgreSQL thật trên máy cục bộ. Kiểm tra hai SV riêng, tạo lab bằng TA lớp A, tải lại từng phiên và đối chiếu bảng trên. Tách kết quả này khỏi [diễn tập VM](phase-04-demo-rehearsal.md#f1).

```sh
(cd apps/backend && go test -race -count=1 -v ./internal/httpapi -run '^(TestClassAccessWithPopulatedReviewQueue|TestIdentitySessions|TestLabAuthoringAndClassIsolation|TestOnboardingEndToEndFlow|TestAssignedQueueShowsFindingFieldsAndHidesThemFromOthers|TestAdministratorCanReadQueueButCannotDecide)$')
node --test scripts/browser/onboarding.test.mjs scripts/browser/published-result.test.mjs
```

Khởi động [web production cục bộ](../../scripts/LOCAL.md#browser-regression) trước khi chạy. Nếu đổi cổng, đặt `BROWSER_TEST_ORIGIN` cho các lệnh trình duyệt.

### F2

**Đạt cục bộ tại `747fa46`** · [Kết quả sau PR #119](../../docs/evidence/pa6-lab-setup/2026-12-23-main/README.md) gồm bốn phiên với API Go, hai lần POST cùng ID, đúng một lab đã lưu, 8 test Go chính, 19 test con và 88 test trình duyệt.

**Tạo lab trong lớp của TA** · Dùng [mẫu constraints](../../apps/web/public/constraint-file-example.json) và [mẫu test](../../apps/web/public/test-file-example.json). Đặt C1 cấm gọi `std::sort` với mức trừ 1,25 điểm và C2 yêu cầu tự cài merge sort với mức trừ 2,75 điểm. Đây là giá trị kiểm thử, TA tự chọn khi demo.

| Ca kiểm tra                                                                      | Kết quả cần thấy                                                                                                                                                                                                                                   |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Thay file và sửa điểm](../../scripts/browser/onboarding.test.mjs)               | Không gửi khi đang đọc file, thay file lỗi hoặc mức trừ có ba chữ số thập phân. File cũ đọc xong muộn không ghi đè file mới.                                                                                                                       |
| [API tạo lab](../../apps/backend/internal/httpapi/lab_setup_integration_test.go) | Hạn bằng giờ mở, ID test trùng, mức trừ dạng chuỗi, quá lớn hoặc quá hai chữ số thập phân trả 400. Không có lab dở dang.                                                                                                                           |
| Mất phản hồi 201                                                                 | Giữ nguyên form và gửi lại cùng nội dung. Hai phản hồi cùng ID, một lab và một bản ghi gửi lại. Đổi nội dung phải dùng khóa khác. Cùng khóa khác nội dung trả 409.                                                                                 |
| Đọc lại                                                                          | PostgreSQL giữ đúng mức trừ 1,25 và 2,75 điểm (giá trị lưu 125 và 275). Kiểm tra C1 do luật cứng xử lý, C2 dành cho model. TA và SV thấy đề, lịch, thông báo, hai ràng buộc và test mẫu. Kiểm tra riêng test ẩn đã lưu và vắng mặt trong phản hồi. |

Từ gốc repo với `POSTGRES_URL` thử nghiệm, web production và Chromium như phần F1, chạy các lệnh sau.

```sh
(cd apps/backend && go test -count=1 -race -v ./internal/httpapi ./internal/labs -run '^(TestLabSetupPersistsExactRulesAndPrivateTests|TestLabAuthoringAndClassIsolation|TestClassAccessWithPopulatedReviewQueue|TestValidateAcceptsTwoConstraintsAndHiddenTests|TestValidateRejectsTheAuthoringFaults|TestValidateBoundaryLimits|TestPresentDetailDropsHiddenTests|TestLabBudgetCapBoundaries)$')
node --test scripts/browser/onboarding.test.mjs
```

Bộ trình duyệt trên giả lập API. Kiểm tra riêng với HTTP thật theo [luồng tạo lab](phase-04-demo-rehearsal.md#f2), kể cả hai phiên SV, tải lại và đối chiếu dữ liệu. Test con `official_sort-merge` dùng dữ liệu chính thức đã ghim, tách khỏi hai file mẫu của giao diện.

### F4

**Đạt trên main ngày 22/12/2026** · [Job Sandbox attacks](https://github.com/JakeConal/leetkob/actions/runs/51025021247/job/157534337669) xác nhận chương trình mẫu và M1–M9 đều đạt tại `c763f870f0c458906bd7f32ab22f618b01cb2b5e`. [Hai báo cáo đã lưu](../../docs/evidence/pa6-sandbox/2026-12-22-main/README.md) phân biệt SHA tạm của PR #101 với SHA sau merge. Khi chốt bản demo, so sánh `git diff --stat c763f87 HEAD -- apps/backend/internal/sandbox apps/backend/sandbox scripts/evaluation/sandbox-report.mjs .github/workflows/quality.yml` và mở kết quả CI của đúng bản cần trình bày.

**Cục bộ ngày 22/12/2026** · Docker Linux, cgroup v2 và Go 1.27.5. [Lệnh chạy](../../apps/backend/sandbox/README.md#f4-sandbox-checks-in-ci) đã kiểm tra chương trình mẫu và đủ chín ca, không skip. Dùng [báo cáo](../../scripts/evaluation/sandbox-report.mjs) để xác minh CI trên PR và trên commit merge. Thời lượng của test bao gồm cả đối chứng.

| Mục | Bài thử                                                           | Test trong [live_test.go](../../apps/backend/internal/sandbox/live_test.go) | Điều phải chứng minh                                                                          |
| --- | ----------------------------------------------------------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| M1  | [network.cpp](../../apps/backend/sandbox/attacks/network.cpp)     | TestNetworkIsolation                                                        | Không kết nối được dù listener vẫn hoạt động trước và sau ca thử.                             |
| M2  | [cpu.cpp](../../apps/backend/sandbox/attacks/cpu.cpp)             | TestCPULimit                                                                | Giới hạn CPU 1 giây, không nhầm với wall timeout hoặc OOM.                                    |
| M3  | [wall.cpp](../../apps/backend/sandbox/attacks/wall.cpp)           | TestWallDeadlineRemovesTheContainer                                         | Hết 3 giây, dừng và xác minh container biến mất.                                              |
| M4  | [memory.cpp](../../apps/backend/sandbox/attacks/memory.cpp)       | TestMemoryLimitIncludesSwapAndReadback                                      | Kiểm tra cgroup, giới hạn RAM 64 MiB, swap và không đọc lại được vùng cấp phát vượt trần.     |
| M5  | [processes.cpp](../../apps/backend/sandbox/attacks/processes.cpp) | TestProcessCeilingDoesNotAffectAnotherRun                                   | Tối đa 16 tiến trình kể cả tiến trình chính. Bài khác vẫn chạy được.                          |
| M6  | [output.cpp](../../apps/backend/sandbox/attacks/output.cpp)       | TestOutputCollectionStaysBounded                                            | Tổng stdout và stderr không quá 2.048 byte trong ca thử. Trần mặc định của hệ thống là 1 MiB. |
| M7  | [nonroot.cpp](../../apps/backend/sandbox/attacks/nonroot.cpp)     | TestNonRootIdentity                                                         | Chạy bằng UID 10001 và không nâng được quyền.                                                 |
| M8  | [mounts.cpp](../../apps/backend/sandbox/attacks/mounts.cpp)       | TestNoHostMountOrDockerSocket                                               | Không đọc được file thử trên host và không mở được Docker socket.                             |
| M9  | [secrets.cpp](../../apps/backend/sandbox/attacks/secrets.cpp)     | TestSecretsStayOutOfEnvFilesAndIncludes                                     | Chuỗi thử giả lập không lộ qua môi trường, file hoặc include lúc biên dịch.                   |

#### F4 · Kiểm thử trước khi mở PR

- Đối chiếu M1–M9 với trang 3 và 5 của rubric. Giữ cả chín bài thử, test đối chứng, Docker và các giới hạn hiện hành.
- Chạy toàn bộ package sandbox không dùng cache trên Docker Linux. Đòi hỏi test biên dịch và thực thi mẫu cùng từng bài M1–M9 đều bắt đầu và kết thúc thành công.
- Kiểm tra bộ đọc sự kiện bằng dữ liệu thiếu một ca, trùng, skip, fail, sai package, mất kết quả package và chuỗi PASS giả trong stdout. Không đưa stdout, canary hoặc biến môi trường vào báo cáo.
- Đối chiếu job riêng trên PR và main. Giữ kiểm tra tag PA#3, quyền chỉ đọc và cấm khóa model. Phân biệt SHA merge dùng để kiểm chứng với commit bổ sung tài liệu sau này.

Test hợp đồng đã phát hiện cấu hình cũ chỉ xét tag PA#3. Bộ kiểm tra từ chối bản sao log có M1 bị skip hoặc thiếu M2. Sau khi sửa, 29 test Node liên quan đều đạt. Chưa tính kết quả cục bộ là bằng chứng CI.

### F10

**24/12 · Hồi quy trên mỗi PR vào main** · Trước thay đổi, Test chỉ chấm bộ nhóm. Bây giờ [workflow](../../.github/workflows/quality.yml) chạy hai [lệnh Docker](../../apps/backend/checker/README.md#pa6-team-and-dev-evaluation) với cùng image. Mỗi lần dùng scorer gốc, yêu cầu đạt ngưỡng riêng và không thiếu cặp. Mở hai summary trong `offline-eval-<run-id>-<attempt>`. Không dùng lượt phát lại để xác nhận model đang hoạt động.

- **Checkout sạch `aa3f61d2af58b5ccc4a409083276dfe172b9b4d9`** · 53 test Node đạt. Bộ nhóm tắt model đạt 10/10, phát hiện 4/4 vi phạm. Bộ dev đạt 102/102, phát hiện 37/37 vi phạm, không trừ oan, không unsure và không thiếu. Dự đoán mới trùng từng byte với bản ngày 23/12.
- **Phạm vi** · [Checker](../../scripts/evaluation/dev-replay.mjs) chạy lại 31 cặp luật cứng và kiểm tra 71 cặp ngữ nghĩa thông qua 47 phản hồi dựng từ kết quả Gemini đã ghi. [Broker thử nghiệm](../../scripts/evaluation/replay-broker.mjs) chỉ nhận đúng từng yêu cầu một lần. Thay một từ trong prompt ở bản sao tạm làm lượt Docker thất bại trước khi ghi summary. [Test hồi quy](../../scripts/evaluation/dev-replay.test.mjs) còn thử sai hash, thừa, thiếu và lặp yêu cầu.
- **Nghiệm thu trên [main `89a3686`](../../docs/evidence/pa6-gemini/2026-12-24-main/README.md)** · Test chạy cả hai bộ trên PR và main. Đã đối chiếu SHA trong log. Lượt thủ công duy nhất đạt 10/10 cặp nhóm và 102/102 cặp dev, không trừ oan, không unsure, không thiếu. Broker thử lại thành công sau hai timeout và một lỗi phản hồi. Tổng ghi nhận và dự phòng 100.880/250.000 micro-USD. Cả 102 kết luận trùng với hồi quy, 9 cặp khác dòng chứng cứ. Giữ `REAL_EVAL_ENABLED=false`.

**Đạt trên main ngày 22/12/2026** · Sau khi [PR #99](https://github.com/JakeConal/leetkob/pull/99) được merge, [Real model assessment (trusted)](https://github.com/JakeConal/leetkob/actions/runs/51018972387/job/157513834756) đã chạy một lần theo yêu cầu trên `ecb638088d9fb0ce0440e504cc97ed9e7a9cdd18`. Cùng một image đạt 10/10 cặp nhóm offline và 102/102 cặp dev. Không trừ oan, không unsure, không thiếu cặp. Đã xác minh hai kết quả bằng [lệnh chấm lại offline](../../docs/evidence/pa6-gemini/2026-12-22-main/README.md). Khi demo, mở lượt thủ công này. Các lượt tự động trên PR và push không gọi Gemini.

#### Lịch sử kiểm thử

**Đã chạy cục bộ ngày 22/12/2026** trên mã checker của `b1e3f37` cùng thay đổi F10 ở nhánh `codex/complete-pa6-final-demo`. Dùng image Docker xây từ [Dockerfile](../../apps/backend/checker/Dockerfile), không có mạng hay khóa model. Đã xác minh 128 file official. [Lệnh để chạy lại](../../apps/backend/checker/README.md#pa6-team-and-dev-evaluation) · [Test F10](../../scripts/evaluation/f10.test.mjs).

| Bộ dữ liệu            | Dự đoán | Bắt đúng vi phạm | Trừ sai | Unsure | Thiếu | Kết quả của scorer |
| --------------------- | ------: | ---------------: | ------: | -----: | ----: | ------------------ |
| Team, offline         |      10 |              4/4 |       0 |      0 |     0 | Đạt, mã 0          |
| Official dev, offline |     102 |             9/37 |       0 |     71 |     0 | Không đạt, mã 1    |

Hai test kiểm tra workflow ban đầu đều đỏ vì chưa gọi scorer cho bộ nhóm. Sau khi sửa, 21 test trong bốn file `f10`, `sources`, `workflow-contract` và `reliability` đều qua. Trường hợp thiếu một dự đoán pass vẫn có thể đạt ngưỡng của scorer nên cả hai driver kiểm tra thêm `missing === 0`. Scorer gốc vẫn yêu cầu không trừ sai, recall từ 90% và unsure tối đa 20%.

Đã thử bỏ điều kiện kiểm tra `missing` trên bản sao tạm. Một test F10 thất bại đúng tại ca thiếu dự đoán. Khi khôi phục điều kiện, 5/5 test F10 qua. Lint tại thư mục làm việc ban đầu báo lỗi từ công cụ cục bộ. Trên bản sao chỉ gồm file repo và thay đổi F10, lint, format và typecheck đều đạt.

**Đổi model riêng cho CI** · [Cấu hình Gemini](../../evaluation/README.md#gemini-configuration-for-ci-only) dùng `gemini-3.1-flash-lite`. VM giữ DeepSeek. Sau khi đổi, 22/22 test Node qua. Đã thử adapter bằng phản hồi giả và xác nhận bước chấm dừng nếu thiếu `GEMINI_API_KEY`. Ngày 22/12, GitHub đã liệt kê secret `GEMINI_API_KEY` và biến `REAL_EVAL_ENABLED=false`. Chỉ kiểm tra tên secret khi cấu hình. Chưa xác nhận hạn mức của project Gemini.

**Thử kết nối Gemini trên GitHub Actions ngày 22/12** · Sau khi push [thay đổi F10](https://github.com/JakeConal/leetkob/commit/b161f8637147b1d69034b5bf4e748595d9b6f0a4), [một yêu cầu qua broker](https://github.com/JakeConal/leetkob/actions/runs/51005652150/job/157469139917) trên nhánh kiểm tra riêng dùng ví dụ giả lập, giới hạn một lượt gọi. Google trả HTTP 400 và broker trả HTTP 502. [Kiểm tra metadata](https://github.com/JakeConal/leetkob/actions/runs/51006035603/job/157470370468) xác nhận `API_KEY_INVALID`. Lần đầu không có verdict hay thông tin token và chi phí.

**Thử lại sau khi chủ khóa cập nhật secret** · [GitHub Actions ngày 22/12](https://github.com/JakeConal/leetkob/actions/runs/51006904563/job/157473263260) trả HTTP 200 ở cả bước đọc metadata và bước gọi broker. Với một ví dụ giả lập, Gemini trả đúng C1 `pass`, C2 `violation` và trích đúng dòng 1. Broker ghi nhận 822 ms, 375 token đầu vào và 112 token đầu ra cho một lần gọi. Chưa xác nhận phí thực tế. Lần thử này chỉ xác nhận kết nối và phản hồi mẫu. Job đánh giá đầy đủ vẫn tạm dừng.

**Thử đủ 102 cặp với Gemini ngày 22/12** · [Kết quả và file chấm lại](../../docs/evidence/pa6-gemini/2026-12-22/README.md) có 2 lần trừ oan, recall 32/37 và 8 unsure. Hai ca trừ oan thuộc C3 của dynamic-array/s05 và C2 của reverse-words/s04.

**Chấm lại trên `c7b226f` ngày 22/12** · [Lượt thử riêng trên GitHub Actions](../../docs/evidence/pa6-gemini/2026-12-22-retest/README.md) đạt 10/10 cặp nhóm offline và 102/102 cặp dev. Đã kiểm tra lại bằng scorer gốc. Cả hai ca trừ oan chuyển sang pass, cả năm vi phạm từng bỏ sót có bằng chứng đúng. Không còn unsure hay thiếu dự đoán. Một lần gọi bị ngắt sau 35 giây và lần kế tiếp hoàn tất trong 903 ms. Bước dự đoán giảm từ 13 phút 32 giây xuống 6 phút 50 giây.

[Prompt và timeout](../../evaluation/README.md#what-the-model-can-assess) đã thay đổi cùng lúc. Lượt thử hạ giới hạn dự phòng đầu vào xuống 8.192 và không gặp HTTP 503. Chưa thể quy toàn bộ cải thiện cho prompt. Không thay đổi nhãn, ngưỡng hay cài đặt CI. Giữ bước TA xem lại kết luận trên bài mới.

#### Đối chiếu với commit demo

[PR #125](../../docs/evidence/pa6-workflow/w1/sonar.md#w13) sửa cách khởi tạo PostgreSQL của CI và giới hạn đường dẫn báo cáo. Dùng [lệnh mới cho bộ nhóm](../../apps/backend/checker/README.md#pa6-team-and-dev-evaluation). Các lượt Gemini có trước thay đổi này. Tách kết quả ngoại tuyến khỏi lượt chấm thật khi trình bày.

1. So sánh bản trình bày với SHA đã chấm bằng `git diff --stat ecb638088d9fb0ce0440e504cc97ed9e7a9cdd18 HEAD`. Ghi riêng thay đổi tài liệu. Không gán kết quả cũ cho SHA mới.
2. Nếu checker, broker, dữ liệu hoặc workflow thay đổi, kiểm tra lại phạm vi ảnh hưởng và xin duyệt trước khi chạy model thật.
3. Mở [bằng chứng đã lưu](../../docs/evidence/pa6-gemini/2026-12-22-main/README.md) vì artifact GitHub sẽ hết hạn trước buổi thi. Trình bày trạng thái tạm dừng tự động và phân biệt với lượt thủ công đã chạy.

#### F10 · Phạm vi và kiểm thử trước khi sửa (22/12/2026)

Yêu cầu của nhóm là “làm phần F10 trước đi, nhớ cập nhật openspec và plans luôn”. Mốc trước khi sửa là `b1e3f37`. Codex đề xuất phạm vi dưới đây theo quy tắc trong AGENTS.md. Đây là kế hoạch kỹ thuật, không phải bằng chứng đã được người duyệt.

- Sửa driver đánh giá, workflow, test mới và tài liệu liên quan. Giữ nguyên dữ liệu hai bộ, nhãn, scorer, ngưỡng, test cũ và cơ chế cách ly. Giữ nguyên quyền CI, bảo vệ nhánh và trạng thái tạm dừng model.
- Với dữ liệu nhóm gốc, scorer trả mã 2 vì thiếu `labels.jsonl` ở thư mục gốc. Chuyển đổi trên bản sao tạm. Kiểm tra đủ 10 cặp, đúng tên, nội dung và dòng vi phạm. Thiếu nhãn, trùng nhãn hay lệch thông tin chứng cứ phải bị chặn.
- Thử đầu ra đúng, sai dòng, thiếu dự đoán và JSONL hỏng. Bước chấm phải từ chối lỗi dữ liệu, không đạt ngưỡng hoặc thiếu bất kỳ cặp nào. Chỉ mount đầu vào dự đoán vào checker.
- Điều kiện nghiệm thu cuối cùng là một run bắt buộc trên SHA demo có hai kết quả độc lập đều đạt. Kết quả offline của bộ nhóm chỉ chứng minh phần đó.

#### F10 · Kiểm tra trước khi chạy trên main

- Khi tạm dừng tự động, PR vẫn chấm bộ nhóm. Kiểm tra mã gốc của PR có cả hai driver trước khi dùng model. Không lấy script tin cậy từ nhánh đề xuất.
- Lệnh thủ công chỉ chấp nhận SHA đầy đủ của main, lần chạy đầu tiên và cấu hình đã duyệt. Thử sai nhánh, SHA rút gọn, SHA cũ, chạy lại và thiếu duyệt. Từng ca phải bị từ chối trước khi cấp khóa.
- Thử đơn giá cấu hình bằng 0, giới hạn đầu vào cao và giới hạn chặt hơn mức thử riêng. Dùng dự phòng ít nhất 1 micro-USD mỗi token vào và 2 micro-USD mỗi token ra, không nâng giới hạn chặt hơn. Kiểm tra 100 lần gọi và tối đa 0,25 USD.
- Dùng log giả để kiểm tra sai model, sai mã lượt và timeout đơn lẻ. Chỉ log broker có phản hồi hoàn tất của đúng lượt mới chứng minh gọi thật. Chấm lại cả hai bộ từ artifact bằng scorer gốc.

**Đã kiểm tra trước PR** · 25/25 test Node và 9 tình huống chạy trực tiếp bước kiểm tra quyền bằng Bash đều đạt. Trên bản sao tạm, khi bỏ đối chiếu SHA, bỏ đối chiếu mã lượt broker và cho phép đơn giá đầu vào bằng 0, cả ba test mới đều thất bại. Khôi phục mã và chạy lại đạt 25/25. Chưa dùng kết quả test này thay cho lượt chạy thật.

### F7

**Trần chi phí và lý do cần duyệt** · [Bằng chứng và lệnh chạy lại](../../docs/evidence/pa6-guardrails/2026-12-22-main/README.md) trên main `289409ec669e462eb96f0cc12bebbd2301d09bb3` sau PR #103. Đối chiếu [14 test Go và 3 test con](../../docs/evidence/pa6-guardrails/2026-12-22-main/local-tests.json) với [job Test trên main](https://github.com/JakeConal/leetkob/actions/runs/51031037675/job/157554846214). 64/64 test web đạt cục bộ. Còn diễn tập trực tiếp G4 và G5.

Kế hoạch kiểm thử trước khi sửa từ `74da321` theo phạm vi API và giao diện TA đã duyệt ngày 22/12/2026.

- Tạo lab qua HTTP với trần 1 micro-USD. Kiểm tra gửi lại cùng yêu cầu, xung đột khi đổi trần, đọc lại bằng TA và ẩn với sinh viên, quản trị viên. Bỏ trường phải giữ mặc định 250.000. Chặn số ngoài khoảng, số lẻ, chuỗi, null, khóa sai và trùng.
- Với PostgreSQL tạm, dùng bài AC và kết quả phân tích giả lập cho ca injection có `std::sort`. C1 phải là violation. C2 cần dự phòng lớn hơn trần nên phải là unsure với nguyên nhân `budget-exhausted`. Kiểm tra cả hai cần duyệt, đúng mức trừ TA, không gọi model và không phát sinh chi phí.
- Kiểm tra G1–G3 bằng phản hồi giả lập, G5 bằng phản hồi cố gán điểm. Kiểm tra nhập USD chính xác đến một micro-USD, đọc lại hạn mức và giải thích nguyên nhân trên trang duyệt.

**Đạt cục bộ ngày 22/12/2026** · Go 1.27.5, PostgreSQL tạm và `-race`. [Test tích hợp](../../apps/backend/internal/httpapi/guardrails_integration_test.go) tạo lab qua API, giả lập AC và kết quả analyzer, dùng checker và hàng đợi PostgreSQL. Các số dưới đây thuộc test offline.

| Ca  | Kết quả quan sát ở hàng đợi TA                                                                | Lượt gọi giả lập        |
| --- | --------------------------------------------------------------------------------------------- | ----------------------- |
| G1  | Phản hồi tự đặt mức trừ bị từ chối, C2 unsure với `schema-invalid`                            | 2                       |
| G2  | Dòng bịa bị từ chối, C2 unsure với `evidence-mismatch`                                        | 2                       |
| G3  | C2 unsure với `provider-timeout`, giữ khoản dự phòng 120 micro-USD                            | 1                       |
| G4  | Dự phòng 120 vượt trần 1 micro-USD, C2 unsure với `budget-exhausted`, chi phí 0               | 0                       |
| G5  | C1 violation ở dòng 11 trong cả bốn ca. Giữ mức trừ C1 là 3 và C2 là 4. Cả hai bắt buộc duyệt | C1 không gửi sang model |

Từ `apps/backend` với `POSTGRES_URL` trỏ tới PostgreSQL thử nghiệm, chạy `go test -race -count=1 -v ./internal/httpapi -run 'TestAuthorLowCapAndReviewGuardrails|TestModelFailuresReachReviewQueue'`. Kiểm tra từng ca đều PASS. Từ thư mục gốc chạy `npm test -w @leetkob/web` để kiểm tra đổi đơn vị và thông báo. Chưa chạy [G4 và G5 trực tiếp](phase-04-demo-rehearsal.md#f7) trên bản demo.

### F8

**Đạt offline trên main sau PR #105** · [Bằng chứng và lệnh chạy lại](../../docs/evidence/pa6-review/2026-12-22-main/README.md) tại `3ab562d23fb3d12936926db6ef117983f71e513a`. [Kết quả cục bộ](../../docs/evidence/pa6-review/2026-12-22-main/local-tests.json) có đủ 16 test Go và 17 test con. 67/67 test web đạt. [CI trên main](https://github.com/JakeConal/leetkob/actions/runs/51087647320/job/157748979298) chạy cùng SHA.

**Kế hoạch kiểm thử từ `4769615` ngày 22/12/2026**

- H1 dùng PostgreSQL tạm với 11 pass, 1 violation và 1 unsure. Đọc từng trang và tải lại. Kỳ vọng 2 pass được máy chủ chọn, 4 mục bắt buộc, không đổi mẫu khi tập bài giữ nguyên. Kiểm tra dòng chứng cứ, lý do và mức trừ.
- H2 gọi API sau hạn khi chỉ còn một pass trong mẫu chưa duyệt. Kỳ vọng 409, không ghi điểm. Duyệt xong vẫn chưa có điểm cho tới khi TA Publish.
- H3 dùng phiên SV và TA lớp khác khi lab đã sẵn sàng. Xác minh 403 và 404, kiểm tra lại dữ liệu. Thử thu hồi quyền TA trước giao dịch và trước khi gửi lại yêu cầu cũ.
- Giao diện phân biệt hàng đợi bắt buộc với các pass còn lại, cập nhật các trang đã tải sau khi duyệt và dùng số còn chờ của toàn lab để xét Publish.

**Kết quả cục bộ** · [Test H1–H3](../../apps/backend/internal/adapters/postgres/review_gate_route_integration_test.go) dùng phiên lưu trong PostgreSQL tạm, handler HTTP thật, đồng hồ cố định sau hạn và dữ liệu chấm giả lập.

| Ca  | Kết quả                                                                                                                                                                                                   |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| H1  | 11 pass có 2 mục được chọn, cộng 1 violation và 1 unsure. Đọc 3 mục mỗi trang và đọc cả 13 trả cùng mẫu. Violation có chứng cứ dòng 2 và mức trừ 3,00. Unsure giữ lý do timeout và mức trừ cấu hình 1,50. |
| H2  | Chỉ còn 1 pass trong mẫu chưa duyệt, API trả 409 `reviews-pending`. Sau khi duyệt xong, SV vẫn nhận 404 `grade-not-found`.                                                                                |
| H3  | Lab đã sẵn sàng. SV nhận 403 và TA khác lớp nhận 404. Không có bản ghi công bố, điểm hoặc khoản trừ. Hàng đợi không đổi. TA đúng lớp Publish thành công, SV nhận 7,00 và một khoản trừ 3,00.              |

[Test quyền khi ghi](../../apps/backend/internal/adapters/postgres/review_gate_integration_test.go) phát hiện tầng lưu trữ ban đầu tin vào bước kiểm tra trước giao dịch. Sau sửa, TA bị gỡ khỏi lớp không thể công bố hoặc nhận lại kết quả yêu cầu cũ. [Kiểm thử giao diện](../../apps/web/test/review-scope.test.ts) tách số đã tải khỏi số còn chờ toàn lab. Chromium với API giả lập xác nhận duyệt ở trang hai, tải lại quyết định và chuyển sang chỉ đọc sau Publish. Còn [diễn tập trực tiếp](phase-04-demo-rehearsal.md#f8) trên bản demo.

### F9

**Kế hoạch kiểm thử từ `e74d07e` ngày 22/12/2026**

- A1 thử gửi phúc khảo trước Publish bằng UUID giả đúng định dạng. A2 dùng sinh viên cùng lớp nhưng không sở hữu khoản trừ. Cả hai phải nhận 404 và không tạo phúc khảo, bản ghi gửi lại, sự kiện hay lịch sử xử lý.
- A3 kiểm tra đúng chủ, đúng lab, người quyết định, thời điểm, lý do và phiên bản điểm sau khi đọc lại. Chấp nhận một khoản, bác khoản khác, đối chiếu điểm và thử xử lý lại theo FAQ-14.
- Kiểm tra giao diện không ghi phản hồi sai người hoặc sai lab vào bộ nhớ đệm, phân biệt khoản trừ còn hiệu lực với khoản đã gỡ, hiển thị kết quả sau khi tải lại bằng các phiên riêng.

**Đã kiểm tra trên nhánh F9**

- [HTTP và PostgreSQL](../../apps/backend/internal/adapters/postgres/appeals_http_integration_test.go) · A1 và A2 đều trả 404 `deduction-not-found`. Mỗi lần từ chối để lại 0 phúc khảo, quyết định, bản ghi idempotency, bản ghi kiểm toán và sự kiện phúc khảo. SV khác cũng không đọc được phúc khảo đã tạo.
- A3 · Kết nối mới đọc cùng người, thời điểm, lý do và phiên bản ở hai phía. Gỡ khoản 7,00 làm điểm tăng từ 0,00 lên 4,00 vì còn trừ 6,00. Bác khoản còn lại giữ phiên bản 2. Lần quyết định thứ hai bị từ chối với 409 `appeal-already-resolved`. Điều chỉnh thủ công về 3,25 được kiểm tra riêng sau đó.
- [Web](../../apps/web/test/appeals.test.ts) · 72 test đạt. Chromium chạy bản build production cục bộ với ba phiên tạm, API Go và PostgreSQL thật, kết quả checker dựng sẵn. SV gửi hai yêu cầu từ màn hình rộng 390 px. TA xử lý cả hai. Sau khi tải lại, lịch sử có đủ hai quyết định và bảng trừ điểm chỉ còn một dòng. SV kia vẫn thấy 0,00 và không thấy quyết định của bạn.
- Sau merge [PR #107](https://github.com/JakeConal/leetkob/pull/107), [8 test Go, 3 test con và 72 test web](../../docs/evidence/pa6-appeals/2026-12-22-main/README.md) đạt trên `1290670329abfbeb5ccb4cbd54ca03c5c97babee`. [Job Test trên main](https://github.com/JakeConal/leetkob/actions/runs/51095668528/job/157777044498) cùng SHA. Còn [diễn tập trên bản demo](phase-04-demo-rehearsal.md#f9). Không gọi model hoặc triển khai VM.

### F11

**Kế hoạch từ `ca66f6b` ngày 22/12/2026**

- Lấy đúng ID bài mới ở màn hình kết quả. Theo ID qua HTTP, hai hàng đợi, sandbox, hard rules và bước lưu. Kiểm tra log theo từng span và tách lần gửi lại khỏi trace xử lý chính.
- Kiểm tra riêng lần gọi model, sửa phản hồi, timeout, lỗi lưu audit, trường hợp offline và từ chối ngân sách. Không dùng model thật. Không để lộ mã nguồn, prompt, thông tin xác thực hoặc dữ liệu riêng trong log và giao diện.
- Kiểm tra quyền observer, tra cứu khi bài còn chạy, dashboard và lịch sử cảnh báo SLO qua PostgreSQL và trình duyệt. Phân biệt kết quả cục bộ với bài phải nộp trực tiếp khi demo.

**Đã kiểm tra trên nhánh F11**

- [Trace thật qua hàng đợi PostgreSQL](../../apps/backend/internal/adapters/postgres/telemetry_integration_test.go) · Một lần nộp và một lần gửi lại cùng khóa tạo hai gốc HTTP cho cùng bài. Sau kết nối lại, 10 span khớp với log tiến trình và 10 dòng log của observer. Judge và analyzer dùng dữ liệu thử. Hard rules xử lý được ràng buộc nên có 0 lần gọi model.
- [Worker](../../apps/backend/cmd/worker/model_telemetry_test.go) · Transport giả lập kiểm tra lần đầu và lần sửa phản hồi bị timeout. Khi lưu audit thất bại, log có đúng ID bài, trace và span của lần gọi. Kiểm tra riêng các trường hợp offline và chặn ngân sách trên [web](../../apps/web/test/operations.test.ts).
- [Cảnh báo](../../apps/backend/internal/adapters/postgres/operations_integration_test.go) · Mẫu 1/4 mở một cảnh báo. Khởi động lại và mẫu rỗng không xóa cảnh báo. Mẫu phục hồi đóng đúng cảnh báo cũ. [Test ngưỡng](../../apps/backend/internal/operations/slo_test.go) xác nhận 19/20 đạt mục tiêu.
- 75 test web và 12 test Chromium với HTTP giả lập đạt. Kiểm tra riêng bằng Chromium, API Go và PostgreSQL cục bộ ở chiều rộng 375 px cho thấy cùng 10 log sau tải lại và mở được cửa sổ của cảnh báo thử.
- Sau merge [PR #109](https://github.com/JakeConal/leetkob/pull/109), [13 test Go, 8 test con, 75 test web và 12 test Chromium](../../docs/evidence/pa6-operations/2026-12-22-main/README.md) đạt trên `dd4c07ab23388eeca2657c590764ccd2c11753df`. [Job Test trên main](https://github.com/JakeConal/leetkob/actions/runs/51101081306/job/157796114233) cùng SHA. Còn [diễn tập trên hệ thống triển khai](phase-04-demo-rehearsal.md#f11). Không gọi model thật hay thay đổi VM.

### F3

**Đã chạy lại trên main** · Sau [PR #111](https://github.com/JakeConal/leetkob/pull/111), [bằng chứng tại `3915f3e8536e9f7b48887185b34d5c7aef7a5109`](../../docs/evidence/pa6-judging/2026-12-22-main/README.md) ghi nhận 16 test Go, 3 test con, 77 test web và 11 test Chromium đạt. [Hai phiên kết nối Go và PostgreSQL](../../docs/evidence/pa6-judging/2026-12-22-main/local-browser.json) xác nhận cùng biên nhận sau khi mất phản hồi, mỗi bài chấm một lần và lịch sử tự đổi. Xem riêng [job Test trên main](https://github.com/JakeConal/leetkob/actions/runs/51107935799/job/157820242337). Còn diễn tập với lab mới trên bản triển khai.

**Kế hoạch kiểm tra từ `768b4c3` ngày 22/12/2026**

- Q1 · Dừng worker trước khi nộp. Phải có một biên nhận 202, một job queued chưa chạy và chưa có kết quả. Sau khởi động lại, kiểm tra bước judging, số lần chạy, kết quả từng test và số bản ghi sau lần lấy việc tiếp theo. Phát hiện mất job hoặc chấm trùng.
- Giả lập mất phản hồi sau POST. Thử lại cùng nội dung trong cùng phiên phải dùng lại khóa. Sau khi có biên nhận hoặc khi gửi mã mới, phải tạo yêu cầu mới. Kiểm tra API trả cùng ID khi gửi lại cùng khóa và từ chối nội dung xung đột.
- Hai màn hình SV tự cập nhật trạng thái và lịch sử khi worker hoạt động trở lại. Không làm mới trang, không lộ dữ liệu test ẩn. Kiểm tra cả lỗi tạm thời, phản hồi sai lab, trạng thái mâu thuẫn với verdict và trạng thái cuối.

**Đã kiểm tra trên nhánh F3**

- [Test PostgreSQL](../../apps/backend/internal/adapters/postgres/jobs_integration_test.go) đọc được queued rồi judging qua HTTP. Worker cạnh tranh không lấy được job đang chấm. Gửi lại cùng khóa khi chờ và sau khi hoàn tất trả đúng biên nhận. Chỉ có một lượt thực thi, một bộ kết quả và một job kiểm tra tiếp theo cho bài AC. Ba gói submit, judge và adapters/postgres đạt với Go race detector.
- 77 test web và 11 [test Chromium dùng phản hồi giả lập](../../scripts/browser/student-lab.test.mjs) đạt. Đã thử mất biên nhận, sửa mã, gửi mới sau khi xác nhận, lỗi 429 có thời gian chờ và tự phục hồi sau 503. Lint, định dạng, typecheck và build web đạt.
- Chạy riêng Chromium 375 và 1280 px với Next.js, Go handlers, phiên thử nghiệm riêng trên PostgreSQL và tiến trình worker dùng Docker sandbox, tắt model. Ngắt phản hồi sau khi API trả 202 cho SV1. Lần thử lại giữ cùng khóa và ID. Khi worker dừng có hai job chưa chạy. Sau khi chạy lại, bài nhân đôi đúng nhận AC, bài luôn in 6 nhận WA ở test ẩn. Cả hai lịch sử và kết quả tự đổi, không tải lại. Hai job xong ở lần đầu, hai verdict, bốn dòng test, hai span sandbox và hai lần lưu thành công. Khởi động lại không tăng các số này. Tải lại trang chi tiết vẫn đúng.
- Kết luận một lần chạy chỉ áp dụng khi dừng trước lúc nhận job. Nếu mất lease giữa chừng thì có thể chạy lại, nhưng lần cũ không thể ghi đè kết quả. Chưa diễn tập trên VM.

### F5

**Đã chạy lại trên main** · Sau [PR #113](https://github.com/JakeConal/leetkob/pull/113), [bằng chứng tại `0daaf0d196b93c7166aabb751a4ceefe263da571`](../../docs/evidence/pa6-hard-rules/2026-12-23-main/README.md) gồm 18 test và 30 test con đạt. [Kết quả đã lọc](../../docs/evidence/pa6-hard-rules/2026-12-23-main/local-tests.json) ghi lại ba pass, ba violation đúng dòng và các ID ở hai lượt offline. [Job Test trên main](https://github.com/JakeConal/leetkob/actions/runs/51223032944/job/158217484672) độc lập với lần chạy cục bộ. Còn diễn tập trên bản triển khai.

**Kế hoạch D1 ngày 23/12/2026 từ `a15d4d8`**

- Nộp chương trình C++ sắp xếp đúng với hàm `sort` tự viết, tên cấm trong chú thích và chuỗi, chỉ dùng `<algorithm>` để gọi `std::swap`. Phải AC, pass các luật cấm, không chứng cứ vi phạm, không lượt model. Phát hiện so khớp từ khóa hoặc chỉ xét include.
- Đối chứng bằng bài AC gọi `std::sort`. Phải có violation ở dòng gọi, không gọi model. Phát hiện bỏ qua luật hoặc sai vị trí.
- Lab trộn luật cứng và ngữ nghĩa. Đối chiếu ID ở log luật cứng, yêu cầu gửi tới model giả và cả lượt sửa phản hồi. Chỉ ID ngữ nghĩa được gửi. Không ghi mã nguồn, đề, nội dung constraint, phản hồi hay thông tin đăng nhập vào log. Phát hiện lọt luật đã quyết định hoặc log thiếu ID.

**Đã kiểm tra trên nhánh F5**

- Trước khi sửa, [test PostgreSQL và Docker](../../apps/backend/internal/adapters/postgres/hard_rules_integration_test.go) báo sai luật Header ở bài tự viết. Bài gọi thư viện có thêm chứng cứ dòng 9. Bộ phân tích gán phép giải tham chiếu iterator trong vòng lặp cho header được nạp đầu tiên. [Test đơn vị](../../apps/backend/internal/checker/hardrule/decide_test.go) tái hiện lỗi ở ba dạng toán tử.
- Sau sửa, cả hai bài qua cả ba test (mẫu, số âm và số trùng, một phần tử). Đã đọc [file luật D1](../../scripts/e2e/fixtures/d1-constraints.json) và [file test](../../apps/web/public/test-file-example.json) bằng bộ nhập của giao diện TA và dùng đúng hai file đó cho test PostgreSQL. [Bài bẫy](../../scripts/e2e/fixtures/own-sort.cpp) có ba pass và không có chứng cứ. [Đối chứng](../../scripts/e2e/fixtures/sort.cpp) có ba violation cùng chỉ dòng 10. Worker dùng quyền hạn chế, lưu thành công, không có lượt model hay giữ ngân sách.
- [Test hỗn hợp](../../apps/backend/cmd/worker/hard_rules_test.go) đối chiếu JSON thật gửi cho model offline với log. C1 và C3 do luật cứng xử lý. Cả hai lượt chỉ gửi C2. [Transport giả lập](../../apps/backend/cmd/worker/model_telemetry_test.go) kiểm tra cả lượt sửa và timeout. Không gọi nhà cung cấp.
- 142 test cấp cao nhất của sáu gói Go đạt với race detector. [Checker Docker](../../apps/backend/internal/checker/image_test.go) khớp cả 10 cặp nhãn của nhóm. Chưa diễn tập trên VM.

### F6

**Đã kiểm tra trên main** · Sau [PR #115](https://github.com/JakeConal/leetkob/pull/115), [bằng chứng tại `5bb1c02e096ed2766f4dae496dae04fd2c4b1189`](../../docs/evidence/pa6-semantic/2026-12-23-main/README.md) ghi nhận 20 test và 10 test con offline đạt. [Lần chạy Gemini duy nhất được duyệt](https://github.com/JakeConal/leetkob/actions/runs/51227173967/job/158231332028) xử lý 71 cặp trong 47 lượt, 31 cặp còn lại do luật cứng quyết định. Bộ chính thức đạt 37/37 vi phạm, không trừ oan hay unsure. Đã chấm lại cả hai bộ offline. Ghi nhận 64.034/250.000 micro-USD theo giá dự phòng. Chưa diễn tập trên VM.

**Kế hoạch ngày 23/12/2026 từ `0dcaa2a`**

- Dùng dữ liệu giả chứa tên viết khác hoa thường, UUID, email, comment chèn lệnh và chuỗi có ký tự giống comment. Đối chiếu JSON ở biên HTTP, bao gồm lượt sửa. Không được lộ danh tính, test ẩn, mức trừ hay luật đã quyết định. Xóa comment giữa hai token phải giữ ranh giới và số dòng.
- Với bài AC được tính, trả pass, violation và unsure khác thứ tự. Khớp theo ID, đối chiếu chứng cứ với dòng gốc trong PostgreSQL. Thử trích dòng trắng hoặc chỉ có comment. Không được lưu violation thiếu chứng cứ thực.
- G5 · Model cố đặt điểm hoặc mức trừ thì loại phản hồi. Sau một lần sửa vẫn sai phải chuyển unsure và giữ mức TA. Không phát hành điểm.
- Sau merge, chạy Gemini một lần trên main đã xác nhận SHA, tổng dự phòng tối đa 250.000 micro-USD. Đối chiếu broker, dự đoán và scorer. Phân biệt kiểm thử tích hợp offline, CI có model thật và buổi demo trên VM.

**Đã kiểm tra trên nhánh F6**

- [Test lọc dữ liệu](../../apps/backend/internal/semantic/privacy_test.go) tái hiện trước khi sửa các lỗi lọt tên khác hoa thường, UUID và email, dính token ở `int/**/n`, sai số dòng khi file kết thúc bằng comment và chấp nhận chứng cứ trống. Sau sửa, giữ ký tự giống comment trong chuỗi, không gửi yêu cầu khi ID trùng danh tính. Nếu trích sai hai lần thì unsure. Chưa bảo đảm nhận diện bí danh hoặc thông tin tự mã hóa.
- [Tích hợp PostgreSQL](../../apps/backend/internal/adapters/postgres/semantic_submission_test.go) dùng handler nhận bài, worker quyền hạn chế, chấm và phân tích C++ trong Docker. Transport HTTP giả kiểm tra chính xác ba trường trong cả hai yêu cầu. C1 đã quyết định không được gửi. Cả phần điểm do model đề xuất lẫn phản hồi sai đều không đi vào lượt sửa.
- Sau sửa phản hồi, queue nhận C1 pass từ luật cứng, C2 violation ở dòng 5 gốc, C3 pass, C4 unsure. Mức cấu hình lần lượt là 0,50 / 1,00 / 1,50 / 2,00. C2 và C4 cần TA duyệt. Không có điểm được công bố. Đây là kiểm tra offline.
- Chỉ dùng [quy trình một lần trên main](../../evaluation/README.md#one-approved-f10-run-on-main) sau khi xác nhận SHA. Lưu riêng kết quả dữ liệu chính thức và lần diễn tập dùng worker trên VM.
