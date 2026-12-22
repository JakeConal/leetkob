# PA#6 · Thử Gemini 3.1 Flash-Lite ngày 22/12/2026

**Không đạt bộ official.** [GitHub Actions 51009705286](https://github.com/JakeConal/leetkob/actions/runs/51009705286/job/157482599750) chạy từ 15:22:04 đến 15:37:10 (UTC+7), riêng bước dự đoán mất 13 phút 32 giây. [Bản thử](https://github.com/JakeConal/leetkob/commit/e5442e889d9f8a983ded652859ee28aad2b910ab) lấy mã và dữ liệu từ [b52f7ab](https://github.com/JakeConal/leetkob/tree/b52f7ab05206d369a287b43a11daa9359bc987d2). Đây là lượt chạy riêng theo yêu cầu. Job bắt buộc trên main vẫn tạm dừng.

| Kiểm tra     |        Kết quả | Ngưỡng |
| ------------ | -------------: | -----: |
| Trừ oan      |              2 |      0 |
| Recall       | 32/37 (86,49%) |  ≥ 90% |
| Unsure       |  8/102 (7,84%) |  ≤ 20% |
| Cặp bị thiếu |              0 |      0 |

[102 dự đoán](predictions.jsonl) khớp đủ 102 khóa duy nhất của 47 bài. Checker kết hợp luật cứng và Gemini cho phần ngữ nghĩa. Có 60 pass, 34 violation và 8 unsure. [Kết quả official](summary.json) khớp từng byte với bản GitHub Actions khi chạy lại scorer cục bộ, mã thoát 1. Bản JSON lưu ở đây đã định dạng lại, giữ nguyên các giá trị. [Bộ nhóm offline](team/summary.json) đạt 10/10 trên cùng image checker.

## Hai trường hợp trừ oan

- [dynamic-array/s05 C3](../../../../evaluation/official/solutions/dynamic-array/s05.cpp#L7) · Dòng 7 khai báo đối tượng tự quản lý bộ nhớ. C3 chấp nhận giải phóng qua destructor. Vi phạm về container thuộc ràng buộc khác.
- [reverse-words/s04 C2](../../../../evaluation/official/solutions/reverse-words/s04.cpp#L8) · Dòng 5 và 7 chỉ khai báo và đọc chuỗi. Dòng 8 đảo trực tiếp trên chuỗi này. Lệnh gọi hàm thư viện thuộc C1.

Cả năm vi phạm bị bỏ sót đều là unsure ở C2 của binary-search/s06 và sort-merge/s06 đến s09. Ba unsure còn lại thuộc nhãn pass. Để đạt ngưỡng cần loại cả hai lỗi trừ oan và phát hiện đúng tối thiểu 34/37 vi phạm mà không vượt ngưỡng unsure.

## Lượt gọi và giới hạn

[Thống kê broker](attempts.json) có 50 lượt gọi gồm 41 hoàn tất, 5 HTTP 503 và 4 timeout. Các lượt hoàn tất báo tổng 42.877 token đầu vào, 4.187 token đầu ra và độ trễ trung vị 833 ms. Không có chi phí thực tế từ nhà cung cấp hoặc số token của các lượt lỗi.

Lượt thử giãn cách yêu cầu 6,5 giây, giới hạn 90 giây mỗi yêu cầu, tối đa 100 lần gọi và 0,25 USD. Để kiểm soát chi phí, lượt thử dùng đơn giá dự phòng 1 và 2 micro-USD mỗi token đầu vào và đầu ra, giới hạn 16.000 và 2.048 token. Theo [quy tắc giữ ngân sách](../../../../apps/backend/internal/broker/budget.go), 41 lượt hoàn tất tính 51.251 micro-USD, 9 lượt lỗi giữ 180.864 micro-USD. Còn 17.885 micro-USD, thấp hơn 20.096 cần giữ cho lượt tiếp theo. Thống kê không gắn lý do từng lỗi với từng bài nên không thể kết luận nguyên nhân của từng unsure.

## Chấm lại tại thư mục gốc repo

Không cần gọi model. Mã 1 từ scorer phản ánh hai ngưỡng chưa đạt. Dùng `diff` để đối chiếu nội dung hai file JSON.

```bash
node scripts/evaluation/sources.mjs verify evaluation/official
d=docs/evidence/pa6-gemini/2026-12-22
out=$(mktemp -d)
node evaluation/official/eval.mjs --data evaluation/official --predictions "$d/predictions.jsonl" --json "$out/summary.json"
diff -u <(jq -S . "$out/summary.json") <(jq -S . "$d/summary.json")
```
