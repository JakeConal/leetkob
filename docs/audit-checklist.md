# LeeTKOB Audit Checklist (UI / API / Backend)

Danh sách kiểm tra các vấn đề phát hiện từ rà soát toàn bộ `apps/web`, `apps/backend`, `apps/api`, `compose.yaml`, `scripts/` và tài liệu contract.

> Ghi chú: Mỗi mục đi kèm file/dòng nguồn liên quan và tiêu chí hoàn thành để tiện theo dõi và xác minh lại sau khi sửa.

---

## Đã sửa trong phiên này

- [x] **Switch account / Sign in again bị kẹt khi thiếu `csrfToken` trong `sessionStorage`** (`apps/web/components/live/sign-in-form.tsx`, `apps/web/components/live/live-shell.tsx`, `scripts/browser/published-result.test.mjs`)
- [x] **Lưu TA decision trả `409 Conflict` sau lần đầu do Go `cloneFinding` serialize `"evidence": null` thay vì `[]` + cập nhật `extra` / refetch khi gặp `409`** (`apps/backend/internal/review/decision.go`, `apps/backend/internal/adapters/postgres/reviews.go`, `apps/backend/internal/review/decision_test.go`, `apps/web/components/live/review-queue.tsx`)

---

## P0 — Lỗi nghiêm trọng (chặn luồng nghiệp vụ / sai bất biến dữ liệu)

### Review, Sampling & Publication

- [ ] **Deadlock không thể Publish khi sinh viên nộp đè bài AC bằng bài non-AC**
  - Nguồn: `apps/backend/internal/adapters/postgres/jobs.go:581-600`, `apps/backend/internal/adapters/postgres/findings.go:181-270`, `apps/backend/internal/adapters/postgres/publication.go:101-111`, `apps/backend/internal/adapters/postgres/tx.go:89-96`
  - Vấn đề: `finalizeSample` chỉ chạy khi lưu findings hoặc trong transaction `Publish`; khi `Publish` gắn `required_review = true` cho bài thay thế rồi trả `ErrReviewsPending`, transaction bị rollback nên `GET /reviews` vẫn hiện `reviewPending: 0`.
  - Xong khi: Re-sample pass được commit khi bài AC bị thay bằng non-AC (hoặc không bị rollback bởi `ErrReviewsPending`), và có integration test xác nhận.

- [ ] **Race condition giữa `Publish` và `admission_leases` đang mở (vi phạm FAQ-12 & bất biến sau Publish)**
  - Nguồn: `apps/backend/internal/adapters/postgres/publication_readiness.go:7-43`, `apps/backend/internal/adapters/postgres/publication.go:98-111`, `apps/backend/internal/adapters/postgres/jobs.go:118-265`, `apps/backend/internal/submit/http.go:112`
  - Vấn đề: `Publish` không kiểm tra `admission_leases` chưa tiêu thụ trước deadline; `acceptInTx` không kiểm tra `labPublished()` nên bài nộp trễ lock vẫn ghi `202 Accepted` vào lab đã publish.
  - Xong khi: `countedWorkIncomplete` / `Publish` chặn khi còn lease hợp lệ trước deadline và `acceptInTx` từ chối bài nộp vào lab đã publish.

- [ ] **TA không thể chấm `Violation` trên UI cho finding `unsure` hoặc `pass` mẫu (`evidence: []`)**
  - Nguồn: `apps/web/components/live/review-queue.tsx:281-286, 416-437` vs `apps/backend/internal/review/decision.go:57-66, 92-102`
  - Vấn đề: Backend cho phép TA trích dẫn bất kỳ dòng hợp lệ nào trong `finding.source`, nhưng UI chỉ cho chọn radio từ `finding.evidence` (rỗng với `pass` / `unsure` do timeout hoặc `MODEL_OFF`).
  - Xong khi: UI cho phép TA chọn bất kỳ dòng code không rỗng nào từ `finding.source` khi chấm `Violation`, có test xác nhận gửi đúng `{ line, text }`.

### Auth, Onboarding & Idempotency

- [ ] **Mật khẩu Unicode hợp lệ khi đăng ký bị từ chối `400` khi đăng nhập**
  - Nguồn: `apps/backend/internal/onboarding/onboarding.go:161-170` vs `apps/backend/internal/httpapi/auth.go:284`
  - Vấn đề: Đăng ký cho 12–128 ký tự Unicode (≤512 byte UTF-8), nhưng `parseLogin` kiểm tra `len(body.Password) > 128` theo byte; đồng thời `validEmail` (`auth.go:291`) từ chối khoảng trắng đầu/cuối trước khi trim.
  - Xong khi: `parseLogin` kiểm tra theo rune/512 byte đồng nhất với onboarding và trim email trước khi validate.

- [ ] **Idempotency replay ở onboarding/invitations/admin không atomic**
  - Nguồn: `apps/backend/internal/httpapi/invitations.go:646-687`, `apps/backend/internal/adapters/postgres/onboarding_replay.go:36-46`
  - Vấn đề: `FindOnboardingReplay`, `mutate()` và `SaveOnboardingReplay` (`ON CONFLICT DO NOTHING`) chạy trong 3 transaction rời nhau → race tạo bản ghi đúp và mất `409 conflict`.
  - Xong khi: Kiểm tra replay, advisory lock, mutation và lưu replay nằm chung một transaction như `labs.go` / `reviews.go`.

- [ ] **UUID viết hoa làm lỗi `404` + leak `admission_leases` ở `POST /submissions` và trượt idempotency replay**
  - Nguồn: `apps/backend/internal/submit/http.go:61, 83, 135`, `apps/backend/internal/httpapi/reviews.go:70-78`, `apps/backend/internal/httpapi/publication.go:38-42`, `apps/backend/internal/adapters/postgres/jobs.go:133, 143`
  - Vấn đề: Chấp nhận UUID không phân biệt hoa/thường nhưng không `strings.ToLower` như `labs_route.go:104`, gây lệch so sánh với Postgres `::text` và trượt `replays.resource`.
  - Xong khi: Chuẩn hóa `strings.ToLower` ngay tại boundary parser cho mọi path UUID ở `submit`, `reviews`, `publication`.

### Worker, Judge & Outbox

- [ ] **Lease hết hạn của Judge, Check và Mail Outbox retry vô hạn khi worker crash**
  - Nguồn: `apps/backend/internal/adapters/postgres/jobs.go:458-496, 660-700`, `apps/backend/internal/adapters/postgres/mail_outbox.go:20-39`
  - Vấn đề: Các câu lệnh lease không kiểm tra `attempt < MaxAttempts`, nên job gây crash/OOM sẽ bị đòi lại và chạy vô hạn.
  - Xong khi: Chuyển job quá `MaxAttempts` sang trạng thái lỗi cuối (`failed`) thay vì lease lại mãi.

- [ ] **Bài nộp lỗi hạ tầng vĩnh viễn (`infrastructure_error`) kẹt `"judging"` mãi trên API & UI**
  - Nguồn: `apps/backend/internal/adapters/postgres/jobs.go:630-648, 848-861`, `apps/web/components/live/submission-screen.tsx:39-47`
  - Vấn đề: `FailJudge` giữ `submissions.state = 'judging'`, `visibleState` luôn trả `"judging"` → `SubmissionScreen` poll 2s/lần vô hạn.
  - Xong khi: Có trạng thái kết thúc rõ ràng cho lỗi hạ tầng theo contract (`v2/openapi.yaml` / `pa3-api.md`) và UI dừng poll + hiện thông báo phù hợp.

- [ ] **Onboarding & Invitations luôn trả `503` ở local dev (`compose.yaml` & `scripts/run-local.sh`)**
  - Nguồn: `compose.yaml:50-74`, `scripts/run-local.sh:126, 169-171`, `apps/backend/cmd/api/main.go:61-67`, `apps/backend/internal/httpapi/auth.go:460-482`
  - Vấn đề: Local stack không cấp `ONBOARDING_MAIL_KEY_FILE` và không chạy `mail-dispatcher` → `register` / `resend` / `createInvitation` luôn lỗi `503`. Ngoài ra `SECURE_COOKIES=0` trong `run-local.sh:170` không được `cmd/api/main.go` đọc.
  - Xong khi: Local stack hỗ trợ khóa local + mail sink/dispatcher (hoặc tài liệu/flag rõ ràng) và xử lý đúng cấu hình cookie local.

---

## P1 — Bảo mật, phân quyền & nhất quán API

- [ ] **Sửa lỗi `X-Forwarded-For` leftmost-hop & login bỏ qua `TrustedProxies`**
  - Nguồn: `apps/backend/internal/httpapi/proxy.go:25-30`, `apps/backend/internal/httpapi/auth.go:113, 436-445`, `apps/backend/internal/access/login.go:73-102`
  - Vấn đề: `clientHost` đọc IP đầu tiên (trái) dễ bị spoof vượt rate limit đăng ký; `login` dùng `remoteHost(r)` khiến mọi user sau proxy dùng chung 1 bucket IP; TOCTOU giữa `FailureCount` và `AddFailure`.
  - Xong khi: Lấy hop đáng tin cậy từ phải sang trái theo `TrustedProxies`, áp dụng cho cả `login`, và đóng cửa sổ race rate-limit.

- [ ] **Đổi thứ tự kiểm tra quyền trước tài nguyên / rate-limit theo class**
  - Nguồn: `apps/backend/internal/httpapi/publication.go:66-77, 125-136`, `apps/backend/internal/httpapi/reviews.go:126-136`, `apps/backend/internal/httpapi/invitations.go:189-207`, `apps/backend/internal/httpapi/onboarding.go:67-80`
  - Vấn đề:
    - `PublicationHandler` tìm lab (`404`) trước khi kiểm tra role (`403`) và trước kiểm tra CSRF/Origin → lộ tồn tại UUID lab lớp khác.
    - `createInvitation` trừ quota `bucketInviteClass` trước `ClassForTA` → TA lớp khác có thể đốt quota của lớp mục tiêu.
    - `onboarding.go` trừ bucket theo email trước khi kiểm tra bucket theo IP.
  - Xong khi: Kiểm tra Origin/CSRF và role (hoặc IP rate-limit) trước khi tra cứu tài nguyên theo `classId`/`labId`.

- [ ] **Đồng nhất kiểm tra Origin / CSRF / Idempotency-Key / `Content-Type` ở mọi handler**
  - Nguồn: `apps/backend/internal/httpapi/reviews.go:129-141, 269-273`, `apps/backend/internal/httpapi/publication.go:78-90`, `apps/backend/internal/submit/http.go:224-245`, `apps/backend/internal/httpapi/invitations.go:287-349`
  - Vấn đề:
    - `reviews.go` và `publication.go` fail-open khi `WebOrigin == ""` và dùng `r.Header.Get` thay vì `r.Header.Values` (`len == 1`).
    - `POST /v2/invitations/accept` không kiểm tra `Content-Type: application/json` (`415`).
  - Xong khi: Dùng chung helper fail-closed kiểm tra đơn giá trị cho `Origin`, `X-CSRF-Token`, `Idempotency-Key` và `mime.ParseMediaType` cho JSON.

- [ ] **Chặn nhận lời mời khi TA phát hành đã bị gỡ khỏi lớp (`ONBOARD-10`)**
  - Nguồn: `apps/backend/internal/adapters/postgres/invitations.go:210-309`
  - Vấn đề: `AcceptInvitation` không kiểm tra `onboarding_tokens.invited_by` còn active `role = 'ta'` và `removed_at IS NULL` ở `class_id`.
  - Xong khi: Từ chối lời mời của TA đã bị gỡ và bổ sung integration test.

- [ ] **Thống nhất quyền `admin` (read-only observer) giữa code, UI và contract**
  - Nguồn: `apps/backend/internal/adapters/postgres/jobs.go:378-391` (`ListSubmissions`), `apps/backend/internal/adapters/postgres/invitations.go:43-53` (`checkClassRead`), `apps/backend/internal/access/catalog.go:89-101`, `apps/web/components/live/class-screens.tsx:159-226`, `docs/contract/pa3-api.md`, `docs/contract/onboarding-api.md`
  - Vấn đề: `ListSubmissions` quên mở quyền đọc cho `admin`; `checkClassRead` tin `actorRole` truyền vào thay vì đọc `users.role` trong DB; UI ẩn link `Invite students` và `Review` khỏi admin dù có màn hình read-only; tài liệu contract vẫn ghi admin bị `403`.
  - Xong khi: Thống nhất chính sách admin giữa backend, UI và docs.

- [ ] **Loại sinh viên đã bị gỡ khỏi lớp (`removed_at IS NOT NULL`) khỏi review queue & điều kiện chặn Publish**
  - Nguồn: `apps/backend/internal/adapters/postgres/publication.go:264-270`, `publication_readiness.go:12-14, 49-51`, `reviews.go:106-111`, `findings.go:206-213`
  - Vấn đề: `publication_roster` chỉ lấy sinh viên đang active, nhưng queue/sample/pending vẫn tính cả sinh viên đã bị gỡ khỏi lớp.
  - Xong khi: Mọi truy vấn active finding và readiness lọc theo membership chưa bị gỡ nhất quán với `publication_roster`.

---

## P2 — Lỗi logic Backend, Sandbox, Mail & Concurrency

- [ ] **Sửa ánh xạ sentinel error `ErrReviewPending` vs `ErrReviewsPending`**
  - Nguồn: `apps/backend/internal/publication/policy.go:14, 100`, `apps/backend/internal/publication/types.go:21`, `apps/backend/internal/httpapi/publication.go:202`
  - Vấn đề: `publication.Grades` trả `ErrReviewPending` nhưng HTTP handler chỉ map `ErrReviewsPending`, có thể rơi xuống `500`.

- [ ] **Sửa torn read trong `ReviewRepo.List`**
  - Nguồn: `apps/backend/internal/adapters/postgres/reviews.go:74-174, 367-395`
  - Vấn đề: N+1 query (`findings` rồi `loadLatestDecision`) dưới `READ COMMITTED` có thể ghép decision mới vào `finding.revision` cũ. Dùng `REPEATABLE READ` hoặc `LEFT JOIN LATERAL`.

- [ ] **Sửa lỗi khởi động container sandbox bị hiểu nhầm thành `CE`/`WA`/`AC`**
  - Nguồn: `apps/backend/internal/sandbox/controller.go:229-275, 337-362`
  - Vấn đề: Không kiểm tra lỗi từ `waitCh` và không kiểm tra `doc.State.Status == "exited"` trước khi suy ra verdict.

- [ ] **Rà soát phân loại tín hiệu crash (`SIGSEGV`/`SIGABRT`/`SIGFPE`) đang trả `TLE` thay vì `RE`**
  - Nguồn: `apps/backend/internal/judge/verdict.go:51-52, 65-67`, `apps/backend/internal/judge/verdict_test.go:55`, `apps/backend/internal/judge/doc.go:12-13`
  - Vấn đề: `code > 128` gom toàn bộ signal về `TLE` thay vì chỉ `SIGKILL` (137) / `SIGXCPU` (152). _(Cần cập nhật đồng bộ tài liệu và unit test khi đổi.)_

- [ ] **Sửa `checking.Runner.finish` không kiểm tra `ctx.Err()` khi shutdown và retry 3 lần lỗi `ErrPublished`**
  - Nguồn: `apps/backend/internal/checking/runner.go:50-62`

- [ ] **Sửa `semantic.stripComments` lỗi với C++17 digit separator (`1'000`)**
  - Nguồn: `apps/backend/internal/semantic/sanitize.go:229-239, 256-279`

- [ ] **Sửa parser JSON/UTF-8 & `MaxInputTokens` ở backend**
  - Nguồn: `apps/backend/internal/submit/parse.go:28-47` (dùng `dec.More()` bỏ lọt dấu `}` thừa, không chặn duplicate key, không kiểm tra `utf8.Valid`), `apps/backend/internal/checker/hardrule/parse.go:18-26`, `apps/backend/internal/labs/validate.go:52-71`, `apps/backend/internal/broker/broker.go:203-212` (kiểm tra `MaxInputTokens` trước khi ghép `RepairNote`), `apps/backend/internal/labs/types.go:219, 243` (phòng vệ `len == 0` tránh `nil` slice).

- [ ] **Sửa các lỗi ở Mail Dispatcher, Crypto Key, Revoke & Audit**
  - `apps/backend/internal/mail/cipher.go:43-56`: Không `TrimSpace` trước khi nhận diện raw 32-byte key (hiện làm hỏng ~4.6% key ngẫu nhiên) và hỗ trợ `base64url`.
  - `apps/backend/cmd/mail-dispatcher/main.go:98-134` & `apps/backend/internal/mail/outbox.go:30-46`: Phân biệt lỗi SMTP `5xx` (terminal `failed`), lưu `smtp_status`, sửa casing `"starttls"`, thêm jitter và trần 24h, lưu đúng `started_at`.
  - `apps/backend/internal/mail/message.go:79-86` & `apps/backend/internal/mail/smtp.go:112-129`: Lọc `\r`/`\n` + giới hạn độ dài `className`, dùng MIME boundary ngẫu nhiên.
  - `apps/backend/internal/adapters/postgres/invitations.go:191-196`: `RevokeInvitation` không được ghi đè `revoked_at` trên lời mời đã `accepted` hoặc đã `expired`.
  - `apps/backend/internal/adapters/postgres/invitations.go:455`: `AssignTA` ghi đúng audit `source = "verified"` khi `verifiedAt != nil`.
  - `apps/backend/internal/httpapi/health.go:64-77`: Thêm `Cache-Control: no-store` cho mọi phản hồi `writeProblem` (đang thiếu ở 9 đường trả lỗi onboarding/invitations).
  - `apps/backend/internal/httpapi/invitations.go:139-501`: Thêm guard `h.deps.Onboarding == nil` trả `503` cho đủ 7 handler còn thiếu.
  - `apps/backend/internal/broker/config.go:21-23`: Tách default `RateLimitCooldown` nhỏ hơn `Timeout` (`30s == 30s` khiến 1 lần `429` làm hết timeout trước retry 2).

---

## P3 — Khoảng trống API chưa gọi trên UI, UX & Contract Drift

### API chưa nối / chưa khai thác đủ trên UI

- [ ] **Gắn nút gửi lại email xác minh (`POST /v2/auth/verifications/resend`) trên `/onboarding/register`**
  - Nguồn: `apps/web/lib/live/api.ts:866-873`, `apps/web/components/live/onboarding.tsx:55-110`

- [ ] **Hỗ trợ phân trang (`nextCursor` / nút Load more) ở 5 danh sách đang bị cắt trang 1**
  - `GET /v2/classes` (`apps/web/lib/live/api.ts:487-489`, `apps/web/components/live/class-screens.tsx:35-40`)
  - `GET /v2/classes/{classId}/labs` trong `ClassLabs` (`apps/web/components/live/class-screens.tsx:116-121`)
  - `GET /v2/classes/{classId}/invitations` (`apps/web/components/live/onboarding.tsx:445-450`)
  - `GET /v2/admin/classes` & `GET /v2/admin/classes/{classId}/tas` (`apps/web/components/live/onboarding.tsx:646-658`)

- [ ] **Cho phép TA xem submissions từ UI (hoặc chốt rõ thiết kế nếu cố tình ẩn)**
  - Nguồn: `apps/web/components/live/submission-screen.tsx:35, 53-61`, `apps/web/components/live/student-lab.tsx:79, 356`, `apps/web/components/live/review-queue.tsx:179`

- [ ] **Dọn code chết PA#2 hoặc nối đúng `/healthz`**
  - Nguồn: `apps/web/lib/health.ts`, `apps/web/components/system-status.tsx`, `apps/web/lib/review-data.ts`, `apps/web/components/live/role-gate.tsx:53-87` (`RoleGate` không dùng), `apps/web/next.config.ts`

### Lỗi UX & xử lý lỗi trên UI

- [ ] **Sửa `liveFetch` & `parseProblem` giữ lại extension fields (`reason`, `deadline`, `capacity`, `conflictKind`) và `Retry-After`, đồng thời kiểm tra HTTP status trước `JSON.parse`**
  - Nguồn: `apps/web/lib/live/api.ts:5-11, 58-75, 111-125`

- [ ] **Giữ và hiển thị đủ metadata của `Finding` (`sourceKind`, `decision.evidence`, `decidedBy`, `decidedAt`)**
  - Nguồn: `apps/web/lib/live/api.ts:158-172, 318-358`, `apps/web/components/live/saved-ta-decision.tsx:7-23`

- [ ] **Khắc phục các lỗi trạng thái trên `ReviewQueue` và `ReleaseResults`**
  - `apps/web/components/live/review-queue.tsx:33-83`: Thêm `session.cacheScope` vào `queryKey`, reset `extra`/`cursor` khi đổi `labId` hoặc `cacheScope`, thêm timer cập nhật `deadlineHasPassed`.
  - `apps/web/components/live/release-results.tsx:36-51, 228-235`: Không chặn đọc trang khi `csrfToken === null` ở tab mới; đổi `listReviews(lab.id, null)` sang `readLabReadiness(lab.id, signal)` (`?limit=1`) để tránh tải 50 source C++.

- [ ] **Xử lý thân thiện trạng thái `401` / `404` / thiếu `csrfToken` ở các màn hình còn sót**
  - Báo rõ `"Sign in again"` thay vì im lặng (no-op) ở `ClassInvitations` & `AdminClasses` (`apps/web/components/live/onboarding.tsx:454, 476, 662, 680`).
  - Thêm nút/redirect đăng nhập khi `401` ở `StudentLab`, `SubmissionScreen`, `ReviewQueue`, `ClassInvitations`, `AdminClasses`.
  - Thêm `useReplaceNotFound(invitations.error)` ở `ClassInvitations` (`apps/web/components/live/onboarding.tsx:445-450`).

### Đồng bộ Contract / OpenAPI & Deploy

- [ ] **Đồng bộ OpenAPI & RFC 9457 Problem Details với implementation thực tế**
  - `PublicationHandler.writePublishError` (`apps/backend/internal/httpapi/publication.go:198-215`): bổ sung extension fields (`submissionDeadline`, `pendingReviews`, `labId`/`publishedAt`/`publishedBy`) và thống nhất `resource-not-found` vs `lab-not-found`, title `"Submissions still open"`.
  - `docs/contract/pa3-openapi.json`: đồng bộ enum `UnsureCause`, các field `revision`/`sourceKind` trên `Finding`, và quyết định xử lý `405 route-not-found` vs `404 resource-not-found`.
  - `docs/contract/onboarding-api.md`: đồng bộ cửa sổ rate limit `resend` (`3/15m` vs `3/h`), `complete` (thêm bucket email), regex `Idempotency-Key` (`16..128` vs `8..128`), UUID version `[1-8]`, và `Content-Type: application/problem+json; charset=utf-8`.
  - `deploy/docker-compose.yml:82-108`: bổ sung build/dependency cho `leetkob-cpp17:pa3` và `leetkob-local-analyzer:pa3` (giống `compose.yaml`), và kiểm tra mount `:ro` của `/var/run/docker.sock` ở `compose.yaml:181`.
