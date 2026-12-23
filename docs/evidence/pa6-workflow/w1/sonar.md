# W1 · Sửa cấu hình CI và giới hạn đường dẫn

[OpenSpec](../../../../openspec/PA6.md) · [Diễn tập 95 giây](../../../../plans/pa6-final-demo/phase-02-llm-workflow.md#w1) · [Ví dụ khác về Gemini](README.md)

## W1.1

Mở [brief được duyệt](sonar-brief.md) trước khi xem mã. Mục tiêu là đưa Security Rating on New Code từ E lên A. Không thay đổi test cũ, nhãn, scorer, hợp đồng API, sandbox, quyền CI hay ngưỡng kiểm tra. Chủ dự án chỉ đồng ý đổi template Azure nếu vẫn tương thích và không phát sinh chi phí mới.

## W1.2

- [e54b118](https://github.com/JakeConal/leetkob/commit/e54b118cb5fca1d1a0362fc6832f870970dccf9c) là bản main trước yêu cầu. [SonarCloud](https://github.com/JakeConal/leetkob/runs/158306288524) báo E. [Danh sách 9 cảnh báo](sonar-before.json) lấy theo bộ lọc `sinceLeakPeriod=true` của lần phân tích `19a03011-f7af-4d2c-9807-562625b6e521`. Hai cảnh báo cũ ở `scripts/scan-secrets.mjs` nằm ngoài kỳ này.
- [6056046](https://github.com/JakeConal/leetkob/commit/60560462a3c995d4bf0fcf3ffed4d0fa27ad1cd9) chỉ thêm brief sau khi chủ dự án duyệt, trước khi Codex sửa mã.
- [5b5a6b7](https://github.com/JakeConal/leetkob/commit/5b5a6b7868f9c35315410775082ae705e749d3e4) là bản sửa đầu của Codex. PostgreSQL dùng mật khẩu ngẫu nhiên từng lần chạy, cổng tạm trên loopback và dọn container khi thoát. Các lệnh ghi báo cáo chỉ nhận đích đã định. Docker được gọi qua đường dẫn cài đặt cố định. Helper dùng file riêng của người chạy.

```sh
git diff --name-status e54b118 6056046
git diff --name-status 6056046 5b5a6b7
git diff 6056046 5b5a6b7 -- .github/workflows/quality.yml
```

## W1.3

| Kiểm tra ngày 23/12 | Trước                                                                            | Tại 5b5a6b7                                                                                                                            |
| ------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Bốn test Node mới   | 4 lỗi trên mã cũ                                                                 | 4 đạt trong 36 test đánh giá                                                                                                           |
| Đường dẫn cấu hình  | Đường dẫn tùy ý đi tới bước chọn Azure CLI giả. Hàm kiểm tra file riêng chưa có. | 10 test Python đạt với dữ liệu giả                                                                                                     |
| PostgreSQL          | Mật khẩu cố định trong workflow                                                  | Thử khởi động cùng image, dùng cổng động và chạy `TestPublishBlocksReviewAndCommitsSnapshot` với `-race` thành công                    |
| Bộ nhóm             | Duy trì kết quả chuẩn                                                            | 10/10 cặp, bắt đúng 4/4 vi phạm, không trừ oan, không thiếu cặp hoặc unsure, dùng image cục bộ `leetkob-checker:f10` với `MODEL_OFF=1` |

Khi tập, chạy từ gốc repo. Không dùng khóa thật. Các lệnh này không thay thế kết quả phân tích trên main.

```sh
node scripts/evaluation/sources.mjs verify evaluation/official
node --test scripts/evaluation/*.test.mjs
python3 -m unittest discover -s deploy -p 'test_configure_nim*.py' -v
```

### Sau merge

[PR #125](https://github.com/JakeConal/leetkob/pull/125) đạt [mức A](https://github.com/JakeConal/leetkob/runs/158314566530) trên phần thay đổi. [Job Test](https://github.com/JakeConal/leetkob/actions/runs/51252261601/job/158314223733) chạy bản hợp nhất tạm `fc65422ced373805bb21a614b2d8fbf741b5e8f8`. Cây Git của bản này, đầu PR `5b5a6b7` và bản merge `d626f03` đều là `419886bc4e40cf077796b1c5954039cb94f2896f`.

[GitHub Actions trên main](https://github.com/JakeConal/leetkob/actions/runs/51253180397) có 7 job đạt. [Job Test](https://github.com/JakeConal/leetkob/actions/runs/51253180397/job/158317246620) checkout đúng `d626f03fe2445e06b7666df68b08bdd446ca464d`. Bước npm test với PostgreSQL tạm, chấm bộ nhóm và test Python đều đạt. [Job sandbox](https://github.com/JakeConal/leetkob/actions/runs/51253180397/job/158317246652) xác minh M1–M9 và lưu báo cáo thành công. Job model thật vẫn tạm dừng.

**Mục tiêu A trên main chưa đạt.** [SonarCloud sau merge](https://github.com/JakeConal/leetkob/runs/158317712533) đánh giá kỳ mã mới từ 24/10/2026. [Kết quả](sonar-after.json) ghi mức C thay cho E. Số cảnh báo loại vulnerability giảm từ 9 xuống 3 trong cùng kỳ. Cả sáu cảnh báo liên quan PostgreSQL, đường dẫn và Docker đã hết. Không thay đổi bộ quy tắc hay đánh dấu bỏ qua.

[Template Azure](../../../../deploy/azure.json) còn S6378 về danh tính VM ở dòng 158 và S6388 về đĩa cùng mã hóa tại host ở dòng 180 và 222. [Microsoft mô tả mã hóa mặc định của managed disk](https://learn.microsoft.com/en-us/azure/virtual-machines/disk-encryption-overview). Cảnh báo về cấu hình đĩa không chứng minh dữ liệu đang lưu ở dạng rõ. [Mã hóa tại host](https://learn.microsoft.com/en-us/azure/virtual-machines/linux/disks-enable-host-based-encryption-cli) cần kiểm tra đăng ký tính năng, SKU và kế hoạch dừng máy. Giữ nguyên template và VM vì chưa xác minh được tính tương thích và chi phí của phương án thay đổi. Cần đánh giá riêng nhu cầu định danh của VM và chính sách khóa trước khi thay đổi hạ tầng.

## W1.4

**Quyết định của chủ dự án.** Sau khi biết cảnh báo về đường dẫn, chủ dự án [yêu cầu kiểm tra đầu vào và dùng mật khẩu PostgreSQL tạm](https://github.com/JakeConal/leetkob/blob/60560462a3c995d4bf0fcf3ffed4d0fa27ad1cd9/docs/evidence/pa6-workflow/w1/sonar-brief.md#L7-L11). Mở một thay đổi cụ thể trên đoạn mã F4 có trợ lý tham gia.

1. [Nhật ký F4](https://github.com/JakeConal/leetkob/blob/c763f870f0c458906bd7f32ab22f618b01cb2b5e/AI-LOG.md#L1275-L1279) ghi vai trò của Codex. [Mã cũ tại 4725c6e](https://github.com/JakeConal/leetkob/blob/4725c6ee09fdab1b106f6b5356fe598cfba8aa62/scripts/evaluation/sandbox-report.mjs#L73-L81) dùng trực tiếp đường dẫn do người gọi cung cấp. Cờ `wx` chặn ghi đè nhưng vẫn cho phép tạo file mới ngoài đích dự kiến.
2. [Bản sửa tại 5b5a6b7](https://github.com/JakeConal/leetkob/blob/5b5a6b7868f9c35315410775082ae705e749d3e4/scripts/evaluation/sandbox-report.mjs#L58-L66) giới hạn báo cáo JSON ở `$RUNNER_TEMP/sandbox-f4.json`. [Bước ghi](https://github.com/JakeConal/leetkob/blob/5b5a6b7868f9c35315410775082ae705e749d3e4/scripts/evaluation/sandbox-report.mjs#L80-L88) giữ nguyên `wx`. Các điều kiện M1–M9 không đổi.

Chủ dự án chọn yêu cầu sửa và giới hạn phạm vi. Codex chọn cách triển khai và viết bản vá. Không có bằng chứng thành viên tự sửa từng dòng hoặc bác một bản vá sau khi xem diff.

## W1.5

[AI-LOG](../../../../AI-LOG.md#2026-12-23--pa6-w1-sonarcloud) ghi yêu cầu, thay đổi và kết quả. Dùng `git diff 6056046 5b5a6b7 -- scripts/evaluation/sandbox-report.mjs` để đối chiếu quyết định với mã thực tế.
