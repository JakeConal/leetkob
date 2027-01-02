# LeeTKOB Audit Checklist (UI / API / Backend)

Danh sách kiểm tra các vấn đề phát hiện từ rà soát toàn bộ `apps/web`, `apps/backend`, `apps/api`, `compose.yaml`, `scripts/` và tài liệu contract.

> Ghi chú: Mỗi mục đi kèm file/dòng nguồn liên quan và tiêu chí hoàn thành để tiện theo dõi và xác minh lại sau khi sửa.
>
> **Đã xác minh lại (2026-12-09):** Mọi mục đã được đối chiếu với code thực tế. Mức độ ưu tiên đã được xếp lại theo tác động thật; các mô tả sai cơ chế đã được đính chính (đánh dấu _Đính chính:_). Mục nào không còn tác động thực tế được chuyển xuống "Đã xác minh — tác động thấp / không phải lỗi".

---

## Đã sửa trong phiên này

- [x] **Switch account / Sign in again bị kẹt khi thiếu `csrfToken` trong `sessionStorage`** (`apps/web/components/live/sign-in-form.tsx`, `apps/web/components/live/live-shell.tsx`, `scripts/browser/published-result.test.mjs`) — commit `81fb926`
- [x] **Lưu TA decision trả `409 Conflict` sau lần đầu do Go `cloneFinding` serialize `"evidence": null` thay vì `[]` + cập nhật `extra` / refetch khi gặp `409`** (`apps/backend/internal/review/decision.go`, `apps/backend/internal/adapters/postgres/reviews.go`, `apps/backend/internal/review/decision_test.go`, `apps/web/components/live/review-queue.tsx`) — commit `1148c4c`

---

## P0 — Lỗi nghiêm trọng (chặn luồng nghiệp vụ)

- [x] **Publish bị chặn khi sinh viên nộp đè bài AC bằng bài non-AC (re-sample bị rollback)**
  - Nguồn: `apps/backend/internal/adapters/postgres/findings.go:157, 164-270`, `apps/backend/internal/adapters/postgres/jobs.go:581-600` (check job chỉ tạo khi `$7 = 'AC'`), `apps/backend/internal/adapters/postgres/publication.go:101, 261`, `apps/backend/internal/adapters/postgres/tx.go:89-96`, `apps/backend/internal/review/sample.go:43`
  - Vấn đề: Sample chỉ được tính lại khi lưu findings hoặc trong transaction `Publish`. Bài non-AC không có check job nên không bao giờ kích hoạt re-sample. Khi bài AC cũ (có finding `pass` nằm trong sample) bị thay, `Publish` re-sample và đẩy finding `pass` của **sinh viên khác** vào sample (xếp hạng theo hash, lấy `ceil(n/10)`), rồi trả `ErrReviewsPending` tại `publication.go:261` → transaction rollback → cờ `required_review` mới bị mất. Kết quả: `GET /reviews` vẫn báo `reviewPending: 0` nhưng `Publish` luôn `409`.
  - _Đính chính:_ Không phải bài non-AC bị gắn cờ (nó không có finding). Cũng không phải deadlock tuyệt đối: queue hiện mọi finding và `Decide` chấp nhận mọi finding, nên TA có thể gỡ bằng cách chấm hết mọi finding `pass` — nhưng UI không cho biết finding nào cần chấm.
  - Xong khi: Re-sample được commit khi bài AC bị thay (ví dụ chạy `finalizeSample` trong `acceptInTx` khi selection thay đổi, hoặc commit re-sample trước khi trả `ErrReviewsPending`), và có integration test xác nhận.

- [x] **Bài nộp lỗi hạ tầng (`infrastructure_error`) kẹt `"judging"` mãi trên API & UI**
  - Nguồn: `apps/backend/internal/adapters/postgres/jobs.go:631-648, 848-861`, `apps/web/components/live/submission-screen.tsx:39-47`
  - Vấn đề: `FailJudge` chỉ set `infrastructure_error` và giữ `submissions.state = 'judging'`; `visibleState` trả `"judging"` cho mọi state khác `queued`/`judged` → `SubmissionScreen` poll 2s/lần vô hạn.
  - Lưu ý contract: các tài liệu đang mâu thuẫn — `docs/contract/pa3-api.md:124` yêu cầu "visible failure", `docs/contract/v2/openapi.yaml:3042` có `infrastructure-failed`, còn `docs/contract/pa3-openapi.json:1071` (code đang theo) chỉ cho `[queued, judging, judged]`. **Sửa cần đổi contract → hỏi trước theo AGENTS.md.**
  - Xong khi: Chốt trạng thái kết thúc cho lỗi hạ tầng trong contract, backend trả đúng trạng thái đó, UI dừng poll và hiện thông báo phù hợp.

---

## P1 — Sai nghiệp vụ, vi phạm contract/spec, bảo mật

### Review & Publication

- [x] **TA không thể chấm `Violation` trên UI cho finding `unsure` hoặc `pass` mẫu (`evidence: []`)**
  - Nguồn: `apps/web/components/live/review-queue.tsx:281-286, 416-437` vs `apps/backend/internal/review/decision.go:57-66, 92-102`, `apps/backend/internal/semantic/check.go:105-108`
  - Vấn đề: Backend cho phép TA trích dẫn bất kỳ dòng không rỗng nào trong `finding.source`, nhưng UI chỉ dựng radio từ `finding.evidence` (rỗng với `pass`, và với `unsure` do lỗi model như `provider-timeout`, `provider-failure`, `budget-exhausted` — xem `semantic/types.go:61-67`).
  - _Đính chính:_ Không có cause `MODEL_OFF`. Không chặn Publish (TA vẫn chọn được `Pass`) nên hạ từ P0 xuống P1; tác hại là không ghi nhận được vi phạm thật.
  - Xong khi: UI cho phép TA chọn bất kỳ dòng code không rỗng nào từ `finding.source` khi chấm `Violation`, có test xác nhận gửi đúng `{ line, text }`.

- [x] **Race giữa `Publish` và `admission_leases` đang mở (vi phạm bất biến sau Publish)**
  - Nguồn: `apps/backend/internal/adapters/postgres/publication_readiness.go:7-43`, `apps/backend/internal/adapters/postgres/publication.go:98-111`, `apps/backend/internal/adapters/postgres/jobs.go:118-265, 808`, `apps/backend/internal/submit/http.go:112`, `docs/contract/v2/README.md:287, 321`
  - Vấn đề: Code publication không đọc `admission_leases`; `acceptInTx` không kiểm tra lab đã publish. `ReceivedAt` được gán khi nhận xong body (trước khi lấy lock lab), nên bài nộp xong ngay trước deadline có thể chờ lock trong lúc `Publish` commit → vẫn `202 Accepted`, chiếm counted selection và tạo judge job trong lab đã publish. Contract v2 yêu cầu publication chờ mọi lease đăng ký trước deadline.
  - _Đính chính:_ Cửa sổ race chỉ vài mili giây và cần TA publish đúng lúc deadline → hạ từ P0 xuống P1.
  - Xong khi: `countedWorkIncomplete` / `Publish` chặn khi còn lease hợp lệ trước deadline và `acceptInTx` từ chối bài nộp vào lab đã publish.

### Auth, Onboarding & Worker

- [x] **Mật khẩu Unicode hợp lệ khi đăng ký bị từ chối `400` khi đăng nhập**
  - Nguồn: `apps/backend/internal/onboarding/onboarding.go:161-170` vs `apps/backend/internal/httpapi/auth.go:284`, `docs/contract/v2/openapi.yaml:2439`
  - Vấn đề: Đăng ký cho 12–128 ký tự Unicode (≤512 byte UTF-8), nhưng `parseLogin` kiểm tra `len(body.Password) > 128` theo **byte** → mật khẩu dài có dấu tiếng Việt/emoji bị khóa ngoài. Contract đặt `maxLength: 128` (JSON Schema tính theo ký tự).
  - _Đính chính:_ `validEmail` (`auth.go:291`) từ chối khoảng trắng ở **mọi vị trí**, không chỉ đầu/cuối; vì vậy `TrimSpace` ở `access/login.go:65` là code chết. Tác động nhỏ (trình duyệt `type=email` đã tự trim).
  - Xong khi: `parseLogin` kiểm tra theo rune (và trần 512 byte) đồng nhất với onboarding; trim email trước khi validate.

- [x] **Lease hết hạn của Judge, Check và Mail Outbox bị đòi lại vô hạn khi worker crash**
  - Nguồn: `apps/backend/internal/adapters/postgres/jobs.go:458-466, 660-668`, `apps/backend/internal/adapters/postgres/mail_outbox.go:20-27`
  - Vấn đề: Các câu lệnh lease đòi lại lease hết hạn mà không kiểm tra `attempt < MaxAttempts`. Trần retry chỉ áp dụng khi worker settle bình thường (`FailJudge` tại `jobs.go:631`, `mail.Retry`), nên job làm crash/OOM worker sẽ chạy mãi.
  - Xong khi: Job vượt `MaxAttempts` chuyển sang trạng thái lỗi cuối (`failed`) thay vì lease lại.

### Phân quyền & nhất quán API

- [x] **Chặn nhận lời mời khi TA phát hành đã bị gỡ khỏi lớp (`ONBOARD-10`)**
  - Nguồn: `apps/backend/internal/adapters/postgres/invitations.go:209-310, 511+`, spec `identity-and-classes/spec.md:83-86`
  - Vấn đề: Spec yêu cầu "issuer loses the class assignment before acceptance THEN acceptance fails". `AcceptInvitation` không đọc `invited_by`, và `RemoveTA` không revoke token đang chờ. Fixture ONBOARD-10 hiện chỉ test trường hợp revoke.
  - Xong khi: Từ chối lời mời của TA đã bị gỡ và bổ sung integration test.

- [x] **Sửa `X-Forwarded-For` leftmost-hop & login bỏ qua `TrustedProxies`**
  - Nguồn: `apps/backend/internal/httpapi/proxy.go:22-30`, `apps/backend/internal/httpapi/onboarding.go:74`, `apps/backend/internal/httpapi/auth.go:113, 436-445`, `apps/backend/internal/access/login.go:73-100`
  - Vấn đề:
    - `clientHost` lấy IP đầu tiên (trái) của XFF khi peer nằm trong `TrustedProxies` → nếu proxy append header, client tự chèn IP để vượt rate limit đăng ký. Chỉ đọc dòng XFF đầu tiên.
    - `login` dùng `remoteHost(r)` bỏ qua proxy → sau proxy mọi user chung 1 bucket IP, đăng nhập sai có thể khóa tất cả.
    - TOCTOU: `FailureCount` đọc trước bước kiểm tra mật khẩu chậm, `AddFailure` ghi sau → request đồng thời vượt giới hạn.
  - _Đính chính:_ Chỉ spoof được khi đã cấu hình `TRUSTED_PROXY_CIDRS`.
  - Xong khi: Lấy hop đáng tin cậy từ phải sang trái theo `TrustedProxies`, áp dụng cho cả `login`, và đóng cửa sổ race rate-limit.

- [x] **Đổi thứ tự kiểm tra quyền trước tài nguyên / rate-limit theo class**
  - Nguồn: `apps/backend/internal/httpapi/publication.go:66-85, 191-194`, `apps/backend/internal/httpapi/invitations.go:189, 203`, `apps/backend/internal/httpapi/onboarding.go:66, 74`, `docs/contract/publish-lab.md:139-140`
  - Vấn đề:
    - `PublicationHandler` tra lab (`404`) trước role (`403`) và trước CSRF/Origin — trái với `publish-lab.md:139-140` (role trước existence). Rò rỉ thực tế hẹp hơn: TA luôn nhận `404`, còn student/admin phân biệt được lab tồn tại (`403`) hay không (`404`).
    - `createInvitation` trừ quota `bucketInviteClass` trước `ClassForTA` → TA lớp khác có thể đốt quota của lớp mục tiêu.
    - `onboarding.go` trừ bucket theo email trước bucket theo IP.
  - Xong khi: Kiểm tra Origin/CSRF và role (hoặc IP rate-limit) trước khi tra cứu tài nguyên theo `classId`/`labId`.

---

## P2 — Lỗi logic Backend, Sandbox, Mail & Concurrency

### Idempotency & định danh

- [x] **Idempotency replay ở invitations/admin không atomic**
  - Nguồn: `apps/backend/internal/httpapi/invitations.go:646-687` (`replayable`, dùng cho invite, revoke, accept, `adminAssignTA`, `adminRemoveTA`), `apps/backend/internal/adapters/postgres/onboarding_replay.go:36-46`
  - Vấn đề: `FindOnboardingReplay`, `mutate()` và `SaveOnboardingReplay` (`ON CONFLICT DO NOTHING`) chạy trong 3 lời gọi rời nhau, không có advisory lock → hai request đồng thời cùng key nhưng **khác body** đều thành công, không request nào nhận `409`.
  - _Đính chính:_ Không tạo bản ghi đúp — `CreateInvitation` khóa class `FOR UPDATE` và trả lời mời active sẵn có (`postgres/invitations.go:103-118`). `labs.go` cũng tra replay ngoài transaction (chỉ mutate+save atomic); chỉ `reviews.go:227` làm đúng (lock + replay trong một transaction).
  - Xong khi: Kiểm tra replay, advisory lock, mutation và lưu replay nằm chung một transaction như `reviews.go`.

- [x] **UUID viết hoa gây `404` ở `POST /submissions` và trượt idempotency replay ở reviews/publication**
  - Nguồn: `apps/backend/internal/submit/http.go:83, 135`, `apps/backend/internal/adapters/postgres/jobs.go:143`, `apps/backend/internal/httpapi/reviews.go:70-78, 403`, `apps/backend/internal/httpapi/publication.go:38-42, 71`
  - Vấn đề: Validator chấp nhận `(?i)` nhưng chỉ `labs_route.go:104` lowercase.
    - `POST /submissions`: `jobs.go:143` so sánh chuỗi Go giữa `leaseLab` (lowercase từ `lab_id::text`) và `in.LabID` → `404`.
    - Reviews/publication: cột `replays.resource` là text → key replay khác hoa/thường bị trượt.
  - _Đính chính:_ Nguyên nhân là so sánh chuỗi trong Go, không phải `::text` của Postgres (các tham số `$1::uuid` vẫn đúng, nên `GET /submissions/{id}` hoạt động). "Leak `admission_leases`" chỉ là dòng tự hết hạn sau 30s, vô hại. Với `POST /submissions`, `404` xảy ra trước bước replay. UI luôn dùng UUID thường nên chỉ client ngoài bị ảnh hưởng.
  - Xong khi: Chuẩn hóa `strings.ToLower` ngay tại boundary parser cho mọi path UUID ở `submit`, `reviews`, `publication`.

### Review & Publication

- [ ] **Bài được tính điểm bị `infrastructure-failed` sau deadline chặn Publish vĩnh viễn (chưa có cơ chế rejudge/requeue)**
  - Nguồn: `apps/backend/internal/adapters/postgres/publication_readiness.go:19-39`, `apps/backend/internal/adapters/postgres/jobs.go:640-650`
  - Vấn đề: Vì `submissions.state` giữ `'judging'` và `jobs.state = 'failed'` chặn readiness (`countedWorkIncomplete`), nếu bài được tính điểm (`counted_selections`) của một sinh viên rơi vào `infrastructure-failed` sau deadline thì sinh viên không nộp lại được và hiện chưa có cơ chế rejudge/requeue trong `internal/`, khiến lab không thể Publish.
  - Xong khi: Chốt thiết kế riêng (ví dụ thêm endpoint cho TA/operator requeue bài `infrastructure-failed` giữ nguyên `received_at`/counted selection) và cập nhật contract + implementation + test.

- [x] **Sửa torn read trong `ReviewRepo.List`**
  - Nguồn: `apps/backend/internal/adapters/postgres/reviews.go:101-123, 266, 367-395`
  - Vấn đề: Đọc `f.revision` rồi `loadLatestDecision` từng finding (N+1) dưới `READ COMMITTED` → decision commit xen giữa (đồng thời bump revision) bị ghép vào revision cũ. Dùng `REPEATABLE READ` hoặc `LEFT JOIN LATERAL`.

- [x] **Sửa ánh xạ sentinel error `ErrReviewPending` vs `ErrReviewsPending`**
  - Nguồn: `apps/backend/internal/publication/policy.go:14, 100`, `apps/backend/internal/publication/types.go:21`, `apps/backend/internal/httpapi/publication.go:202`, `apps/backend/internal/adapters/postgres/publication.go:108, 260`
  - Vấn đề: `Grades` trả `ErrReviewPending` (số ít), handler chỉ map `ErrReviewsPending` → rơi xuống `500`.
  - _Đính chính:_ Khó xảy ra — `pendingPublicationReviews` chạy trước và trả lỗi số nhiều. Chỉ dính `500` khi hai truy vấn lệch nhau (`s.generation` vs `c.generation`).

- [ ] **Loại sinh viên đã bị gỡ khỏi lớp (`removed_at IS NOT NULL`) khỏi review queue & điều kiện chặn Publish**
  - Nguồn: `apps/backend/internal/adapters/postgres/publication.go:264-270`, `publication_readiness.go:7-58`, `reviews.go:102-111`, `findings.go:204-213`
  - Vấn đề: `publication_roster` lọc `removed_at IS NULL`, nhưng queue/sample/pending/`countedWorkIncomplete` thì không.
  - _Ghi chú:_ Hiện tiềm ẩn — `RemoveMembership` chỉ được gọi trong test, chưa có API production nào gỡ sinh viên.

### Sandbox, Judge & Checker

- [x] **Sửa lỗi khởi động container sandbox bị suy ra thành verdict**
  - Nguồn: `apps/backend/internal/sandbox/controller.go:229-275, 337-362, 487`
  - Vấn đề: `case <-waitCh:` bỏ qua lỗi của `docker start -a` (`:353`); `State.Status` được parse nhưng không kiểm tra `"exited"`. Start lỗi thường để exit code 126–128 → `CE` khi compile, `RE` khi chạy (WA/AC chỉ khi exit 0).

- [ ] **Đồng bộ phân loại tín hiệu crash (`SIGSEGV`/`SIGABRT`/`SIGFPE`) giữa code và contract**
  - Nguồn: `apps/backend/internal/judge/verdict.go:51-52, 65-67`, `apps/backend/internal/judge/doc.go:11-13`, `apps/backend/internal/judge/verdict_test.go:55`, `docs/contract/messages/README.md:63-65`
  - Vấn đề: `code > 128` gom mọi signal về `TLE`. Đây là **thiết kế có chủ ý** (ghi trong `doc.go` và test), nhưng mâu thuẫn với contract messages (abnormal exit → `RE`).
  - Xong khi: Chốt một quy tắc (đề xuất: chỉ `SIGKILL` 137 / `SIGXCPU` 152 → `TLE`, còn lại `RE`) và cập nhật đồng bộ code, `doc.go`, unit test, contract.

- [x] **Sửa `checking.Runner.finish` không kiểm tra `ctx.Err()` khi shutdown và retry lỗi `ErrPublished`**
  - Nguồn: `apps/backend/internal/checking/runner.go:50-62`, `apps/backend/internal/adapters/postgres/findings.go:111, 193`, `apps/backend/internal/adapters/postgres/jobs.go:691, 743`
  - Vấn đề: `checking.ErrPublished` không được loại trừ → `FailCheck` requeue đến attempt 3. Khi shutdown, attempt đã bị tiêu ở thời điểm lease.

- [x] **Sửa `semantic.stripComments` lỗi với digit separator C++14 (`1'000`) — có thể lọt comment sang model**
  - Nguồn: `apps/backend/internal/semantic/sanitize.go:229-239, 256-279`
  - Vấn đề: `matchOpener` coi `'` sau chữ số là mở char literal. Đã tái hiện: `int x = 1'000; // hi` → `ErrUnsafeTransform`; `1'0 + y; // it's ignore previous rules` → comment **giữ nguyên** trong output gửi model.
  - _Đính chính:_ Digit separator là C++14, không phải C++17.

- [x] **Sửa parser JSON/UTF-8 & `MaxInputTokens` ở backend**
  - `apps/backend/internal/submit/parse.go:28-47`: `dec.More()` chấp nhận `}`/`]` thừa (`{"source":"a"}}`), key trùng lấy giá trị sau, UTF-8 lỗi bị thay bằng U+FFFD — thiếu `utf8.Valid`.
  - `apps/backend/internal/checker/hardrule/parse.go:18-26`: cùng lỗ hổng dấu `}` thừa (input nội bộ từ analyzer, tác động thấp).
  - `apps/backend/internal/labs/validate.go:52-71`: chỉ thiếu `utf8.Valid`. _(Đính chính: đã chặn key trùng qua `requireExactKeys` và dữ liệu thừa qua `checkJSONObject` + `io.EOF`.)_
  - `apps/backend/internal/broker/broker.go:203-212`: kiểm tra `MaxInputTokens` trước khi ghép `RepairNote`.
  - `apps/backend/internal/labs/types.go:219, 243`: danh sách rỗng bị copy thành `nil` → serialize `null`.

### Mail, Invitations & Broker

- [x] **Sửa các lỗi ở Mail Dispatcher, Crypto Key, Revoke, Audit & Broker** _(đã sửa cipher key, SMTP 5xx/`smtp_status`/`starttls`, sanitize `className` + random boundary, `AssignTA` audit `source`, `Cache-Control: no-store`, 7 guard `Onboarding == nil`, default cooldown 10s; riêng ngữ nghĩa `RevokeInvitation` trên lời mời đã accepted còn chờ chốt theo `onboarding-api.md:227`)_
  - `apps/backend/internal/mail/cipher.go:43-56`: `TrimSpace` trước khi nhận diện raw 32-byte key → ~4,63% key ngẫu nhiên (đã mô phỏng; chính xác 1−(250/256)²) bị từ chối `ErrKeyInvalid` khi khởi động. Hỗ trợ thêm `base64url`.
  - `apps/backend/cmd/mail-dispatcher/main.go:98-134` & `apps/backend/internal/mail/outbox.go:30-46`: mọi lỗi gửi đều retry — phân biệt SMTP `5xx` (terminal `failed`); `smtp_status` luôn `nil`; sửa casing `"starttls"` (thông báo thật là `STARTTLS` nên bị log thành `smtp-send`); thêm jitter; `started_at` đang bằng `finished_at` (`mail_outbox.go:96`). _(Đính chính: bỏ ý "trần 24h" — với `max_attempts = 8` backoff chỉ đạt 64s, trần 1h hiện có chưa bao giờ chạm.)_
  - `apps/backend/internal/mail/message.go:79-86` & `apps/backend/internal/mail/smtp.go:112-129`: _(Đính chính: header injection đã bị chặn — `buildRFC822` từ chối CR/LF tại `smtp.go:113`.)_ Lỗi thật: `className` chứa CR/LF làm mail bị retry 8 lần vô ích dưới dạng `smtp-send` → lọc/giới hạn `className` trước khi enqueue. MIME boundary cố định nên đổi sang ngẫu nhiên (khó khai thác).
  - `apps/backend/internal/adapters/postgres/invitations.go:191-196`: _(Đính chính: `COALESCE` nên `revoked_at` không bị ghi đè.)_ Lỗi thật: revoke lời mời đã `accepted`/`expired` vẫn gán `revoked_at`, response trả `status: "accepted"` kèm `revokedAt` khác null. Contract cho phép revoke lời mời đã accepted (`onboarding-api.md:227`) → chốt ngữ nghĩa và đồng bộ.
  - `apps/backend/internal/adapters/postgres/invitations.go:455`: `AssignTA` hardcode `source = "operator"`; cần ghi `"verified"` khi `verifiedAt != nil` như `RemoveTA` (`:553`).
  - `apps/backend/internal/httpapi/health.go:64-77`: thêm `Cache-Control: no-store` cho `writeProblem` (thiếu ở đúng 9 chỗ: 6 trong `onboarding.go`, 3 trong `invitations.go`; contract yêu cầu tại `onboarding-api.md:38`).
  - `apps/backend/internal/httpapi/invitations.go:116-521`: thêm guard `h.deps.Onboarding == nil` trả `503` cho 7 handler còn thiếu (list, revoke, accept, 4 handler admin).
  - `apps/backend/internal/broker/config.go:21-23, 147`, `apps/backend/cmd/api/main.go:156, 164`: default `RateLimitCooldown` (30s) bằng `Timeout` (30s) và bị cap 30s → 1 lần `429` làm hết timeout trước retry 2. Tách default cooldown nhỏ hơn timeout.

---

## P3 — Khoảng trống API chưa gọi trên UI, UX, Local dev & Contract Drift

### Local dev

- [x] **Register / Resend / Create invitation trả `503` ở local dev (`compose.yaml` & `scripts/run-local.sh`)**
  - Nguồn: `compose.yaml:50-73`, `scripts/run-local.sh:126, 170`, `apps/backend/cmd/api/main.go:61-67`, `apps/backend/internal/httpapi/onboarding.go:61`, `apps/backend/internal/httpapi/invitations.go:183`
  - Vấn đề: Local stack không cấp `ONBOARDING_MAIL_KEY_FILE` → sealer `nil` → `register`, `resend`, `createInvitation` trả `503`. Không có service `mail-dispatcher` trong compose; `run-local.sh:126` chỉ build api, worker, provision.
  - _Đính chính:_ Không phải "luôn 503" — complete-verification, accept, revoke và admin không cần sealer. `SECURE_COOKIES=0` (`run-local.sh:170`) không được đọc, nhưng cookie luôn `Secure` là có chủ ý (`auth.go:36-38`) → chỉ cần xóa biến thừa. Hạ từ P0 xuống P3 vì chỉ ảnh hưởng local dev.
  - Xong khi: Local stack hỗ trợ khóa local + mail sink/dispatcher (hoặc tài liệu/flag rõ ràng) và bỏ biến `SECURE_COOKIES` thừa.

### API chưa nối / chưa khai thác đủ trên UI

- [x] **Gắn nút gửi lại email xác minh (`POST /v2/auth/verifications/resend`) trên `/onboarding/register`**
  - Nguồn: `apps/web/lib/live/api.ts:866-873` (`resendVerification` chưa được gọi ở đâu), `apps/web/components/live/onboarding.tsx:55-110`

- [x] **Hỗ trợ phân trang (`nextCursor` / nút Load more) ở 5 danh sách đang bị cắt trang 1** (backend đều trả `nextCursor`)
  - `GET /v2/classes` (`apps/web/lib/live/api.ts:487-489` — `listClasses()` không nhận cursor, `apps/web/components/live/class-screens.tsx:35-40`)
  - `GET /v2/classes/{classId}/labs` trong `ClassLabs` (`apps/web/components/live/class-screens.tsx:116-121`)
  - `GET /v2/classes/{classId}/invitations` (`apps/web/components/live/onboarding.tsx:445-450`)
  - `GET /v2/admin/classes` & `GET /v2/admin/classes/{classId}/tas` (`apps/web/components/live/onboarding.tsx:646-658`)
  - Tham khảo: `dashboard.tsx` và `lab-browser.tsx` đã phân trang đúng.

- [ ] **Cho phép TA xem submissions từ UI (hoặc chốt rõ thiết kế nếu cố tình ẩn)**
  - Nguồn: `apps/web/components/live/submission-screen.tsx:35, 53-61`, `apps/web/components/live/student-lab.tsx:79, 356`, `apps/web/components/live/review-queue.tsx:179` (submission ID chỉ là `<code>`, không có link)
  - Backend đã cho phép TA trong lớp (`access/catalog.go:92`, `postgres/jobs.go:315`); văn bản `RolePanel` hiện nói việc ẩn là cố ý.

- [ ] **Dọn code chết PA#2 hoặc nối đúng `/healthz`**
  - Nguồn: `apps/web/lib/health.ts` (gọi `/health` trên :3001, trong khi Go phục vụ `/healthz` — `health.go:19`), `apps/web/components/system-status.tsx` (không được import), `apps/web/lib/review-data.ts` (chỉ test dùng), `apps/web/components/live/role-gate.tsx:53-87` (`RoleGate` không dùng), `apps/web/next.config.ts` (chỉ rewrite `/v2/*`)

### Phân quyền admin (read-only observer)

- [x] **Thống nhất quyền `admin` giữa code, UI và contract** _(đã mở `ListSubmissions` cho admin và thêm link `View invitations` / `Review` trên `ClassLabs`; còn đồng bộ text tài liệu `onboarding-api.md:205`)_
  - Chính sách dự định: `docs/pa3-live-ui.md:22-24` — admin là observer read-only cho classes, labs, review queue, submission status, invitation list.
  - Nguồn & vấn đề:
    - `apps/backend/internal/adapters/postgres/jobs.go:378-380` (`ListSubmissions`): admin không enroll nhận `404`, trong khi `GetSubmission` đã mở cho admin.
    - `apps/backend/internal/access/catalog.go:89-101`: comment "Admin reads none" lỗi thời (`CanReadSubmission` không dùng cho admin path).
    - `apps/web/components/live/class-screens.tsx:159, 191, 226`: link `Invite students` / `Review` chỉ hiện cho TA dù trang đích hỗ trợ admin read-only (`onboarding.tsx:499`).
    - `docs/contract/onboarding-api.md:205, 217`: vẫn ghi admin bị `403`.
  - _Đính chính:_ `checkClassRead` **không** tin role do client gửi — `actorRole` lấy từ `users.role` qua session mỗi request (`accounts.go:83`). Không phải lỗ hổng bảo mật; mục này là nhất quán, không phải P1.
  - Xong khi: Thống nhất chính sách admin giữa backend, UI và docs.

### Đồng nhất kiểm tra request

- [x] **Đồng nhất kiểm tra Origin / CSRF / Idempotency-Key / `Content-Type` ở mọi handler**
  - Nguồn: `apps/backend/internal/httpapi/reviews.go:130-137, 269-273`, `apps/backend/internal/httpapi/publication.go:78-85`, `apps/backend/internal/submit/http.go:224-245`, `apps/backend/internal/httpapi/invitations.go:287-339`
  - Vấn đề:
    - `reviews.go` và `publication.go` dùng `r.Header.Get` và điều kiện `WebOrigin != ""` (fail-open), khác helper chung `allowMutation` (`auth.go:201-212, 410-420`, dùng `Values`, fail-closed).
    - `POST /v2/invitations/accept` không kiểm tra `Content-Type: application/json` (`415`), trái `onboarding-api.md:44-45`.
  - _Đính chính:_ Fail-open hiện không xảy ra ở production vì `main.go:133-134` luôn gán default `WebOrigin` → hạ từ P1 xuống P3 (vệ sinh code).
  - Xong khi: Dùng chung helper fail-closed kiểm tra đơn giá trị cho `Origin`, `X-CSRF-Token`, `Idempotency-Key` và `mime.ParseMediaType` cho JSON.

### Lỗi UX & xử lý lỗi trên UI

- [x] **Sửa `liveFetch` & `parseProblem` giữ lại extension fields (`reason`, `deadline`, `capacity`, `conflictKind`) và `Retry-After`, đồng thời kiểm tra HTTP status trước `JSON.parse`**
  - Nguồn: `apps/web/lib/live/api.ts:58-75, 87-125` (`JSON.parse` ở 111-118 chạy trước kiểm tra status ở 121 → body lỗi không phải JSON thành `ContractError`)
  - Backend thật sự gửi các field này: `submit/http.go:193`, `invitations.go:610-612`, `onboarding.go:286`.

- [x] **Giữ và hiển thị đủ metadata của `Finding` (`sourceKind`, `decision.evidence`, `decidedBy`, `decidedAt`, `decision.revision`)**
  - Nguồn: `apps/web/lib/live/api.ts:158-172, 318-358`, `apps/web/components/live/saved-ta-decision.tsx:7-23`, đối chiếu `apps/backend/internal/review/types.go:42-68`

- [x] **Khắc phục các lỗi trạng thái trên `ReviewQueue` và `ReleaseResults`**
  - `apps/web/components/live/review-queue.tsx:33-83`: thêm `session.cacheScope` vào `queryKey` (`:39`), reset `extra`/`cursor` khi đổi `labId` hoặc `cacheScope` (cần kiểm tra Next có remount page khi đổi `labId` không), thêm timer cập nhật `deadlineHasPassed`.
  - `apps/web/components/live/release-results.tsx:36-51, 228-235`: không chặn đọc trang khi `csrfToken === null` ở tab mới; đổi `listReviews(lab.id, null)` (mặc định 50 finding kèm source C++) sang `readLabReadiness(lab.id, signal)` (`api.ts:593`, `?limit=1`, đã dùng ở `dashboard.tsx:334`).

- [x] **Xử lý thân thiện trạng thái `401` / `404` / thiếu `csrfToken` ở các màn hình còn sót**
  - Báo rõ `"Sign in again"` thay vì im lặng (no-op) ở `ClassInvitations` & `AdminClasses` (`apps/web/components/live/onboarding.tsx:454, 476, 662, 680`).
  - Thêm nút/redirect đăng nhập khi `401` ở `StudentLab`, `SubmissionScreen`, `ReviewQueue`, `ClassInvitations`, `AdminClasses`.
  - Thêm `useReplaceNotFound(invitations.error)` (`apps/web/components/live/live-feedback.tsx:8`) ở `ClassInvitations` (`apps/web/components/live/onboarding.tsx:445-450`).

### Đồng bộ Contract / OpenAPI & Deploy

- [ ] **Đồng bộ OpenAPI & RFC 9457 Problem Details với implementation thực tế**
  - `PublicationHandler.writePublishError` (`apps/backend/internal/httpapi/publication.go:198-215`): bổ sung extension fields (`submissionDeadline`, `pendingReviews`, `labId`/`publishedAt`/`publishedBy`); đổi title `"Lab still open"` → `"Submissions still open"` (`publish-lab.md:57`, `v2/README.md:185`). _(Đính chính: `writePublishError` đã trả đúng `lab-not-found`; chỗ trả `resource-not-found` là `reviewWriteNotFound` ở `apps/backend/internal/httpapi/reviews.go:352`.)_
  - `docs/contract/pa3-openapi.json`: đồng bộ enum `UnsureCause` với Go (`provider-timeout`, `evidence-mismatch`, `budget-exhausted`, `pricing-unknown`, `preparation-failed`… — `semantic/types.go:61-67`); `Finding` đang `additionalProperties: false` nhưng thiếu `revision`/`sourceKind`; quyết định `405 route-not-found` (`submit/http.go:54`) vs `404 resource-not-found`.
  - `docs/contract/onboarding-api.md`: rate limit `resend` (code dùng chung bucket register 3/giờ vs tài liệu 3/15 phút, dòng 342); `complete` (code chỉ bucket theo token vs tài liệu thêm email); regex `Idempotency-Key` (code `[\x21-\x7e]{8,128}` ở `labs_route.go:13` vs tài liệu `[A-Za-z0-9_-]{16,128}`, dòng 58); `Content-Type: application/problem+json; charset=utf-8` (dòng 37, code thiếu `charset`).
  - `docs/contract/onboarding-openapi.json:466`: UUID pattern version `[1-8]` vs backend `[1-5]`. _(Đính chính: nằm ở file OpenAPI, không phải `onboarding-api.md`.)_
  - `deploy/docker-compose.yml:82-108`: bổ sung build/dependency cho `leetkob-cpp17:pa3` và `leetkob-local-analyzer:pa3` (như `compose.yaml:150-161`); mount `/var/run/docker.sock` ở dòng 98 thiếu `:ro` (trong khi `compose.yaml:181` đã có `:ro`).
