# W1 · Sửa cấu hình CI và giới hạn đường dẫn

[OpenSpec](../../../../openspec/PA6.md) · [Diễn tập 95 giây](../../../../plans/pa6-final-demo/phase-02-llm-workflow.md#w1) · [Ví dụ khác về Gemini](README.md)

## W1.1

Mở [brief được duyệt](sonar-brief.md) trước khi xem mã. Mục tiêu là đưa Security Rating on New Code từ E lên A. Không thay đổi test cũ, nhãn, scorer, hợp đồng API, sandbox, quyền CI hay ngưỡng kiểm tra. Chủ dự án chỉ đồng ý đổi template Azure nếu vẫn tương thích và không phát sinh chi phí mới.

## W1.2

- [e54b118](https://github.com/JakeConal/leetkob/commit/e54b118cb5fca1d1a0362fc6832f870970dccf9c) là bản main trước yêu cầu. [SonarCloud](https://github.com/JakeConal/leetkob/runs/158306288524) báo E. [Danh sách 9 cảnh báo](sonar-before.json) lấy theo bộ lọc `sinceLeakPeriod=true` của lần phân tích `19a03011-f7af-4d2c-9807-562625b6e521`. Hai cảnh báo cũ ở `scripts/scan-secrets.mjs` nằm ngoài kỳ này.
- [6056046](https://github.com/JakeConal/leetkob/commit/60560462a3c995d4bf0fcf3ffed4d0fa27ad1cd9) chỉ thêm brief sau khi chủ dự án duyệt, trước khi Codex sửa mã.
- [5b5a6b7](https://github.com/JakeConal/leetkob/commit/5b5a6b7868f9c35315410775082ae705e749d3e4) là bản sửa đầu của Codex. PostgreSQL dùng mật khẩu ngẫu nhiên từng lần chạy, cổng tạm trên loopback và dọn container khi thoát. Các lệnh ghi báo cáo chỉ nhận đích đã định. Docker được gọi qua đường dẫn cài đặt cố định. Helper dùng file riêng của người chạy.
- Sau khi [PR #125](https://github.com/JakeConal/leetkob/pull/125) vào main tại `d626f03`, chủ dự án yêu cầu giữ tương thích cho đúng một đường dẫn. [860e8c4](https://github.com/JakeConal/leetkob/commit/860e8c404eb24488047bccba1cbf8e380e571167) chỉ sửa helper, thêm test hồi quy và cập nhật hướng dẫn vận hành.

```sh
git diff --name-status e54b118 6056046
git diff --name-status 6056046 5b5a6b7
git diff 6056046 5b5a6b7 -- .github/workflows/quality.yml
git diff --name-status d626f03 860e8c4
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

### Kiểm tra lại sau phản hồi

Với [test hồi quy mới](https://github.com/JakeConal/leetkob/blob/860e8c404eb24488047bccba1cbf8e380e571167/deploy/test_configure_nim_compat.py) trên `d626f03`, cả hai dạng truyền đường dẫn hợp lệ bằng dấu cách và dấu `=` đều thoát với mã 2. Tại `860e8c4`, cả 12 test Python đạt. Test dùng thư mục nhà tạm và dừng trước khi đọc khóa. Đường dẫn khác, tên tương đối, chuỗi rỗng, đường dẫn chứa `..` và liên kết tượng trưng bị từ chối trước khi gọi Azure.

[Job Test của PR #127](https://github.com/JakeConal/leetkob/actions/runs/51255124408/job/158323570850) chạy bản hợp nhất tạm `6c791008462bf2e7a8bb19dad6f022cbb52712f7`. Cây Git `6dcb67e54d8fe4e1c7b1f1d8a11059bb6466fb2b` trùng với đầu PR `860e8c4` và bản merge `1d0bda5`. [SonarCloud trên PR](https://github.com/JakeConal/leetkob/runs/158323858122) không ghi nhận vấn đề mới.

[Job Test trên main](https://github.com/JakeConal/leetkob/actions/runs/51256078076/job/158326701797) checkout đúng `1d0bda518f56653624b9e77290bd8db04f94fe7c`. Cả 7 job đang bật đều đạt. Job model thật vẫn tạm dừng.

[SonarCloud trên cùng SHA](https://github.com/JakeConal/leetkob/runs/158327163007) vẫn báo C, Quality Gate chưa đạt. Lần phân tích `31d1f731-9371-41c5-8677-e4a827552a2a` có cùng ba mã cảnh báo Azure như [kết quả ở d626f03](sonar-after.json). So sánh bằng `git diff e54b118 1d0bda5 -- deploy/azure.json` cho thấy template không đổi.

## W1.4

Ngày 23/12/2026, chủ dự án bác phần thay đổi làm hỏng lệnh cũ trong [bản đầu của Codex](https://github.com/JakeConal/leetkob/blob/d626f03fe2445e06b7666df68b08bdd446ca464d/deploy/configure-nim.py#L122-L127). Bản đó chỉ nhận cờ `--env-file` đứng riêng. Yêu cầu của chủ dự án trong phiên làm việc là

> Giữ giới hạn và hỗ trợ luôn cú pháp cũ khi đường dẫn trùng đúng file cho phép

Codex thực hiện quyết định này trong [PR #127](https://github.com/JakeConal/leetkob/pull/127). [Bộ phân tích đối số](https://github.com/JakeConal/leetkob/blob/860e8c404eb24488047bccba1cbf8e380e571167/deploy/configure-nim.py#L131-L139) chấp nhận cả `--env-file` và `--env-file "$HOME/.config/leetkob/.env"`. [Hàm kiểm tra](https://github.com/JakeConal/leetkob/blob/860e8c404eb24488047bccba1cbf8e380e571167/deploy/configure-nim.py#L86-L106) chỉ so sánh chuỗi đầu vào rồi trả về `True`. Helper tự dựng đường dẫn cố định, kiểm tra chủ sở hữu và quyền riêng tư trước khi đọc. Nhờ vậy lệnh cũ có thể tiếp tục chạy với đúng file được phép.

Chủ dự án cũng chốt phạm vi xử lý ba cảnh báo còn lại sau khi xem xét tính tương thích và chi phí.

> Giữ nguyên Azure, sửa các lỗi còn lại và ghi đúng điểm SonarCloud thực tế

## W1.5

Đối chiếu mục **Rejected** và **Changed** trong [AI-LOG](../../../../AI-LOG.md#2026-12-23--pa6-w1-sonarcloud) với `git diff d626f03 860e8c4 -- deploy/configure-nim.py deploy/test_configure_nim_compat.py`. Chủ dự án quyết định giữ cú pháp cũ trong phạm vi cho phép. Codex viết bản sửa và test.
