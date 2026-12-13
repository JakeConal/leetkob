---
phase: 4
title: "Container 80 bài và post-mortem"
status: in-progress
priority: P1
effort: 7h
dependencies: [3]
---

# 04 · Hai bộ bằng chứng độc lập, mỗi bộ 20 điểm

## A. Container cho giảng viên chạy lại

- [x] Chuẩn bị khung từ 13/12 trong **load/**, có **Dockerfile**, script Node dùng API công khai, fixture C++ hợp lệ và test đếm kết quả. Tái sử dụng ý tưởng từ scripts/e2e.mjs. Image tự chứa, lúc chạy chỉ cần mạng, URL gốc và thông tin xác thực được cấp riêng. Không cần mount, truy cập DB, Docker socket, file máy chủ hay khóa model. Ghi chính xác lệnh build và run đã thử trong PA5.md. Đề xuất `docker build -t leetkob-load ./load` rồi `docker run --rm -e BASE_URL -e LOAD_CREDENTIALS leetkob-load` với biến đã cấp riêng. _(Đã xây dựng và đạt 5/5 test trên host lẫn trong image `--network none`; còn chép lệnh đã thử public vào `PA5.md`.)_
- [x] Cấp sẵn lớp gồm 80 tài khoản sinh viên riêng và TA thử tải. Mỗi lần chạy tạo một lab mới trong lớp qua API TA với deadline còn đủ xa, test, ràng buộc cứng và ràng buộc cần model. Dùng bộ bài AC đi tới model. Không lệ thuộc vào lab cũ hết hạn hoặc dữ liệu lần trước. Tạo phiên độc lập, xử lý CSRF và kiểm tra thành viên trước khi nhả tải. Không in dữ liệu đăng nhập. _(Đã hoàn thiện và kiểm thử local với `cmd/provision-pa5` và `load/run.mjs`; còn cấp tài khoản trên DB Azure khi deploy.)_
- [x] Tính **15 phút từ khi container bắt đầu**, kể cả chuẩn bị và in báo cáo. Chuẩn bị đồng thời có giới hạn, sau đó nhả 80 POST cùng một mốc. Ghi thời điểm từng lần gửi đầu và độ trải ≤10 giây. Mỗi người một bài, một Idempotency-Key ổn định. Khi 429 tôn trọng Retry-After và thử lại cùng khóa trong thời gian còn lại. Ghi riêng mọi lần thử, 5xx và lỗi mạng. Không coi bài bị từ chối vĩnh viễn là thành công.
- [x] Theo dõi GET trạng thái với nhịp hợp lý. Đối chiếu lịch sử theo từng người và lab mới để phát hiện trùng ngay cả khi client chỉ nhận một ID. Lấy số liệu queue và model theo lab qua API chỉ đọc đã thống nhất ở 01–03. Dùng số submission ID riêng đã tới model và tổng chi phí cuộc gọi thực, tách phần bị chặn bởi cap. Không suy ra số gọi từ AC. Không trao quyền DB hoặc khóa provider cho container.
- [x] In tiến độ định kỳ và bảng cuối trước giới hạn, ví dụ tại giây 870 nếu còn dở. Báo số nhận, số có kết quả judge cuối, số thất bại theo status, số chưa xong, số tạo trùng, p50/p95 từ gửi đầu tới nhận kết quả judge, thời gian queue rút hết, bài tới model và chi phí. Ghi mẫu số và cách tính percentile. Tách queue judge/checker, ghi rõ nếu chưa rút hết hoặc chi phí còn chờ. Không coi lỗi hạ tầng là kết quả judge.
- [ ] Chạy thử nhỏ rồi 80 trên URL public đã được phép với sandbox đầy đủ, model thật và cap giữ nguyên. Chụp dashboard ngay lúc chạy. Đo CPU/RAM, worker, backlog và giới hạn model. apps/backend/cmd/worker/main.go chạy judge rồi checker tuần tự, nên đo thời gian từng phần trước khi tăng số worker. Xác định chỗ bão hòa đầu tiên, sửa có căn cứ qua commit và chạy lại. Lưu cả lần chưa đạt. Nếu chưa thấy bão hòa, ghi rõ điều quan sát được. _(Đã tách poller `judge`/`check` trong `cmd/worker/main.go` và đo local `MODEL_OFF=1` giảm từ `102,6s` / `p95 95,2s` xuống `29,0s` / `p95 24,3s` với 2 worker; còn chạy thật trên URL public với NVIDIA NIM.)_
- [x] Kiểm tra riêng trên máy thử trường hợp worker dừng sau khi nhận job. Lease judge trong apps/backend/cmd/worker/main.go dài 15 phút, bằng cả thời gian chấm tải. Xác minh thu hồi lease, từ chối kết quả lần cũ và cách xử lý khi hết retry. Runbook cần ghi cách phục hồi không đổi received_at, không tạo bài mới, không bỏ qua điều kiện Publish. Nếu chưa có cách phục hồi, ghi rủi ro và ưu tiên sửa trước khi phát hành. _(Đã hạ lease mặc định xuống `60s` judge / `90s` check kèm heartbeat gia hạn mỗi 1/3 chu kỳ, bổ sung `Store.RequeueFailedJob` + CLI `cmd/recover-job` cấp `jobs.id` mới giữ nguyên `received_at` và chặn trên lab đã publish, kiểm thử `SIGKILL` worker thật + PostgreSQL `-race` đạt 100%, và ghi runbook tại [deploy/RECOVERY.md](../../deploy/RECOVERY.md).)_
- [ ] **load/RESULT.md** ghi giờ và múi giờ, URL, SHA thật mỗi lần, đầu ra script, ảnh dashboard, giới hạn máy, chế độ model, cap/unsure, nút thắt, link commit thay đổi và so sánh trước/sau. Giải thích biến động p95 có thể kiểm chứng. Giữ tài khoản hoạt động cho lần chạy của giảng viên. Mục tiêu 80/80 có kết quả trong 15 phút, không trùng, không 5xx, không mất, queue rút hết. Kiểm tra lại từ container sạch.

## B. Một sự cố có thật

- [x] Ưu tiên sự cố CI đã có dấu vết [PA4](../../docs/evidence/pa4-eval-reliability.md) và [đợt xác minh](../../docs/evidence/pa4-release-verification.md) nếu đủ log, commit sửa và kiểm tra lại cho cùng một nguyên nhân. Nếu thiếu, dùng sự cố đo tải thực hoặc diễn tập đã thực sự chạy ở 03. Với diễn tập, dòng đầu tiên phải ghi rõ chủ động gây lỗi. Lưu bằng chứng trước khi hết hạn lưu trữ.
- [x] Viết **docs/postmortem/YYYY-MM-DD-slug.md** đủ bảy phần bên dưới. Không ghép các lỗi độc lập, không viết lại lịch sử commit, không coi khởi động lại là bằng chứng đã sửa nguyên nhân. _(Đã hoàn thành [2026-12-01-pa4-model-provider-rate-limit.md](../../docs/postmortem/2026-12-01-pa4-model-provider-rate-limit.md) đủ 7 phần, đối chiếu metadata GitHub Actions và commit `3687963` / PR #70.)_

| Phần       | Cần đối chiếu                                                                                      |
| ---------- | -------------------------------------------------------------------------------------------------- |
| Summary    | 2–3 câu nêu sự cố và cách phục hồi                                                                 |
| Impact     | Ai, bao nhiêu người hoặc bài, kéo dài bao lâu, có thời điểm nào sai điểm không                     |
| Timeline   | Từ tín hiệu đầu đến khôi phục, từng giờ có múi giờ và link log, alert, CI hoặc commit              |
| Detection  | Cách phát hiện, độ trễ, SLO hiện nay có bắt được không và vì sao                                   |
| Root cause | Cơ chế gây lỗi và bằng chứng xác nhận                                                              |
| Fix        | Link commit/PR sửa thật và kết quả kiểm tra lại                                                    |
| Follow-up  | Người phụ trách, trạng thái từng việc, ít nhất một việc hoàn tất có link và một cải tiến phát hiện |

**Nghiệm thu** Tính lại được kết quả tải từ dữ liệu đã lọc. Mỗi mốc trong sự cố truy được về bằng chứng gốc. Chỉ công bố trường được phép, kiểm tra ảnh và log trước khi đưa vào repo.
