# F4 · Sandbox trên main ngày 22/12/2026

**Đạt M1–M9 và bài biên dịch, thực thi mẫu.** [Job Sandbox attacks trên main](https://github.com/JakeConal/leetkob/actions/runs/51025021247/job/157534337669) kiểm tra [`c763f870f0c458906bd7f32ab22f618b01cb2b5e`](https://github.com/JakeConal/leetkob/commit/c763f870f0c458906bd7f32ab22f618b01cb2b5e) sau khi merge [PR #101](https://github.com/JakeConal/leetkob/pull/101). Bước **Verify F4 sandbox controls M1 through M9** chạy từ 16:42:26 đến 16:43:38 giờ Việt Nam. Không có ca bị bỏ qua. [Báo cáo JSON trên main](sandbox-f4.json) giữ nguyên từng byte từ [artifact của lần chạy đầu tiên](https://github.com/JakeConal/leetkob/actions/runs/51025021247/artifacts/17533640600).

## Mở khi demo

Chọn tên test để xem điều kiện kiểm tra trong Go, hoặc mở tệp C++ để xem bài thử. Cột thời gian tính cả khâu chuẩn bị và đối chứng. Ví dụ, M2 chạy test trong 5,89 giây với giới hạn CPU của bài nộp là 1 giây.

| Mục         | Bài thử                                                                 | Test                                                                                                     | Kết quả | Giây |
| ----------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ------- | ---: |
| Compile/run | Chương trình mẫu                                                        | [TestImageProvenanceAndIsolatedHello](../../../../apps/backend/internal/sandbox/live_test.go#L61)        | Đạt     | 0,69 |
| M1          | [network.cpp](../../../../apps/backend/sandbox/attacks/network.cpp)     | [TestNetworkIsolation](../../../../apps/backend/internal/sandbox/live_test.go#L97)                       | Đạt     | 3,07 |
| M2          | [cpu.cpp](../../../../apps/backend/sandbox/attacks/cpu.cpp)             | [TestCPULimit](../../../../apps/backend/internal/sandbox/live_test.go#L139)                              | Đạt     | 5,89 |
| M3          | [wall.cpp](../../../../apps/backend/sandbox/attacks/wall.cpp)           | [TestWallDeadlineRemovesTheContainer](../../../../apps/backend/internal/sandbox/live_test.go#L178)       | Đạt     | 5,19 |
| M4          | [memory.cpp](../../../../apps/backend/sandbox/attacks/memory.cpp)       | [TestMemoryLimitIncludesSwapAndReadback](../../../../apps/backend/internal/sandbox/live_test.go#L207)    | Đạt     | 1,60 |
| M5          | [processes.cpp](../../../../apps/backend/sandbox/attacks/processes.cpp) | [TestProcessCeilingDoesNotAffectAnotherRun](../../../../apps/backend/internal/sandbox/live_test.go#L253) | Đạt     | 1,63 |
| M6          | [output.cpp](../../../../apps/backend/sandbox/attacks/output.cpp)       | [TestOutputCollectionStaysBounded](../../../../apps/backend/internal/sandbox/live_test.go#L315)          | Đạt     | 1,06 |
| M7          | [nonroot.cpp](../../../../apps/backend/sandbox/attacks/nonroot.cpp)     | [TestNonRootIdentity](../../../../apps/backend/internal/sandbox/live_test.go#L344)                       | Đạt     | 1,01 |
| M8          | [mounts.cpp](../../../../apps/backend/sandbox/attacks/mounts.cpp)       | [TestNoHostMountOrDockerSocket](../../../../apps/backend/internal/sandbox/live_test.go#L380)             | Đạt     | 1,43 |
| M9          | [secrets.cpp](../../../../apps/backend/sandbox/attacks/secrets.cpp)     | [TestSecretsStayOutOfEnvFilesAndIncludes](../../../../apps/backend/internal/sandbox/live_test.go#L430)   | Đạt     | 2,93 |

**M1** · Chỉ ra listener hoạt động ở hai lượt đối chứng. Ở lượt cách ly, cùng chương trình không kết nối được. Nhờ vậy có thể phân biệt tác dụng của cấu hình mạng với lỗi listener.

**M9** · Mở test và chỉ ra chuỗi giả lập được tạo riêng cho mỗi lần chạy. Test kiểm tra đường truyền qua môi trường, file và include khi biên dịch. Không dùng khóa thật. Chỉ chạy lại bằng [lệnh trong tài liệu sandbox](../../../../apps/backend/sandbox/README.md#f4-sandbox-checks-in-ci) với Docker Linux đủ điều kiện.

## Phân biệt hai lượt CI

- [CI của PR](https://github.com/JakeConal/leetkob/actions/runs/51023865727/job/157530408359) kiểm tra bản merge tạm `291048b360cecfc7bdd7626361b1f10e7f232261`. [Báo cáo PR](pr-sandbox-f4.json) chỉ dùng để đối chiếu trước merge.
- [CI khi push lên main](https://github.com/JakeConal/leetkob/actions/runs/51025021247) kiểm tra `c763f87`. Hai lượt có cùng danh sách test, file và kết quả. Commit lưu bằng chứng được tạo sau lượt này. Khi đổi bản demo, kiểm tra riêng SHA ứng dụng và CI của bản đó.

[Workflow](../../../../.github/workflows/quality.yml) chạy toàn bộ package với `-count=1` và [đọc sự kiện Go](../../../../scripts/evaluation/sandbox-report.mjs). Một test bị skip, fail, thiếu hoặc trùng làm bước kiểm tra thất bại. [Bảng F4](../../../../plans/pa6-final-demo/phase-01-build-audit.md#f4) giải thích giới hạn của từng ca. Kết quả trên runner Linux không chứng nhận cấu hình của VM đang triển khai.
