# Benchmark ClamAV — T176 (research R2-09, FQ-5, FR-051a)

- Ngày đo: 2026-12-05 → 2026-12-06. Người chạy: agent T176 (worktree `agent/002-clamav-bench`).
- Script (đã commit): `infra/scripts/bench/clamav-bench.sh` (điều phối container, chế độ `startup` / `clamd` /
  `clamscan`) và `infra/scripts/bench/clamav-bench.mts` (tạo tệp giả lập, quét, lấy mẫu cgroup, đo API).
- Kết quả thô (JSON/log) nằm trong thư mục tạm của phiên, **không** commit. Mọi số dưới đây là số đo thật từ các lần
  chạy đó; mục nào chưa đo ghi rõ "chưa đo".

> **Kết quả mang tính chỉ báo.** Máy đo **không phải VM pilot**: đây là container phát triển (4 vCPU Intel Xeon
> 2,10 GHz, 16 GB RAM, **không có swap**, kernel 6.18, Docker 29.9.3, cgroup v1). VM pilot dự kiến 4 vCPU / 8 GB
> (`docs/architecture/architecture-proposal.md`). Số vCPU trùng nhau; RAM được mô phỏng bằng giới hạn bộ nhớ của
> container ClamAV. Cần đo lại nhanh trên VM pilot thật trước khi go-live (script chạy được nguyên trạng).

## 1. Cấu hình đã dùng

| Mục | Giá trị |
|---|---|
| Image | `clamav/clamav:1.4.3` (đúng bản trong `infra/compose/*.yml`), cấu hình clamd mặc định của image |
| Cơ sở dữ liệu chữ ký | **Chữ ký thật, đi kèm image**: `main.cvd` (3.287.027 chữ ký, build 16/12/2025), `daily.cvd` 27927 (355.149 chữ ký, build 01/03/2026), `bytecode.cvd` |
| `freshclam` | **Bị chặn mạng**: proxy của môi trường trả 403 cho `database.clamav.net` (container báo "Could not resolve hostname"). Không cập nhật được chữ ký → dùng DB đi kèm image (cũ ~9 tháng). DB hiện hành lớn hơn một chút (daily tăng dần) nên RAM thực tế có thể cao hơn vài chục MB. |
| Giới hạn RAM container | `--memory` = `--memory-swap` (không swap) với các mức: 3g, 2g, 1536m, 1280m, 1024m, 896m (xem từng mục) |
| CPU | Không giới hạn (4 vCPU của máy) |
| Đường quét | Mã thật của sản phẩm: `ClamdScanner` (INSTREAM/TCP) bọc bởi `limitScanner` (`CLAMD_MAX_CONCURRENCY`, FIFO) — đúng như `registerFileJobs` dựng cho job `files.scan`. Hàng đợi pg-boss **không** nằm trong vòng đo (worker chạy `files.scan` với `localConcurrency = CLAMD_MAX_CONCURRENCY`, nên hàng đợi trong tiến trình là `limitScanner`). |
| Stack | PostgreSQL 16 (container), API thật (`src/main.http.ts`) trên dữ liệu seed giả lập (`db:seed:synthetic`, 141 trẻ giả lập), worker thật (`src/main.worker.ts`) để đo RAM nền. Web (Next.js) và Caddy **không** chạy. |
| Tệp mẫu | Toàn bộ giả lập, tạo lúc chạy: bytes ngẫu nhiên 0,1/1/5/10/20 MB; PDF (pdfkit) 0,01 / 1,51 / 20,17 MB; JPEG nhiễu 1,30 / 10,02 MB; PNG nhiễu 3,44 / 17,89 MB; XLSX (exceljs) 500 dòng 0,03 MB và 5.000 dòng 0,27 MB; EICAR ghép chuỗi trong bộ nhớ (không ghi ra repo). |

**Lưu ý phương pháp:** clamd **cache kết quả sạch theo hash nội dung** — lần chạy đầu tiên của tôi quét lặp lại
cùng một buffer nên phần lớn là cache hit (vài ms). Số liệu bên dưới là lần chạy lại, mỗi lần quét nối thêm 32 byte
ngẫu nhiên để luôn là quét "nguội" đầy đủ (giống tải lên thật: nội dung mới). Mỗi tệp quét 7 lần.

## 2. RAM

| Tình huống | Đo được |
|---|---|
| Khởi động (nạp chữ ký) → trả lời `PING` | 12,3–15,7 s (8 lần khởi động) |
| RAM nền clamd sau khi nạp (RSS) | **942 MB** (cgroup usage gồm page cache ≈ 1.056 MB) |
| Đỉnh lúc khởi động | 1.069 MB usage (gồm cache) |
| Đỉnh khi quét tuần tự (đồng thời 1) | RSS 1.034 MB (usage 1.159 MB) |
| Đỉnh khi quét lô 10 tệp, đồng thời 1 / 2 | RSS 1.034 MB / 1.040 MB |
| **Nạp lại chữ ký (`RELOAD`, như sau mỗi lần freshclam cập nhật) — mặc định `ConcurrentDatabaseReload yes`** | **RSS đỉnh 1.892 MB** (gấp đôi: engine mới nạp song song engine cũ), ~20 s; vẫn phục vụ quét trong lúc nạp (18/18 lượt quét sạch) |
| `RELOAD` với `ConcurrentDatabaseReload no` | RSS đỉnh 953 MB; clamd **chặn** quét trong lúc nạp (~15–20 s): 1/7 lượt quét thử (timeout 10 s) trả `error`, còn lại chờ rồi xong |
| clamscan theo lô (mỗi lô nạp lại toàn bộ DB) | đỉnh 0,96–1,19 GB |
| RAM nền phần còn lại của stack (rảnh) | API ≈ 126 MB RSS, worker ≈ 125 MB RSS, PostgreSQL ≈ 36 MB (DB nhỏ, seed giả lập). Web/Caddy: chưa đo. |

**Giới hạn RAM container — ngưỡng OOM (không swap):**

| Giới hạn | Khởi động | `RELOAD` (đồng thời) |
|---|---|---|
| 3g | OK | OK (đỉnh 1,9 GB, failcnt 0) |
| 1536m | OK | **OOM**: kernel giết `clamd` (`oom_kill 1`, `OOMKilled=true`); 17/20 lượt quét sau đó trả `error` |
| 1280m, 1024m | OK (1024m chạm trần nhưng chỉ do page cache, RSS 942 MB) | chưa đo (chắc chắn OOM vì đã OOM ở 1536m) |
| 896m | **OOM khi nạp chữ ký** (dmesg: `Killed process (clamd) anon-rss:912384kB`) | — |

**Phát hiện quan trọng:** khi `clamd` bị OOM-kill, **container vẫn ở trạng thái Running** (tini + freshclam còn
sống, `clamd` thành tiến trình zombie) nên `restart: unless-stopped` **không** khởi động lại. Ngay sau sự cố
`docker inspect` vẫn báo `healthy` (HEALTHCHECK `clamdcheck.sh` của image có start period 360 s; chưa theo dõi đến khi
chuyển `unhealthy`). Hậu quả với dữ liệu: an toàn (mọi tệp thành `failed`, không bao giờ `clean` — xem §5), nhưng
tải lên sẽ kẹt ở "chưa xác nhận an toàn" cho tới khi có người can thiệp.

Không có swap trên máy đo (SwapTotal = 0); không ghi nhận swap ở bất kỳ pha nào (`hostSwapUsed` = 0).

## 3. CPU và thời gian quét (clamd thường trú)

clamd quét **mỗi tệp trên một luồng**: khi quét tuần tự CPU trung bình ≈ 97 % (≈ 1 vCPU), đỉnh 118 %. Rảnh: 0 %.

Thời gian quét một tệp (ms, đồng thời 1, 7 lần/tệp, quét nguội):

| Tệp | Kích thước | p50 | p95 |
|---|---|---|---|
| ngẫu nhiên | 0,1 MB | 32 | 44 |
| ngẫu nhiên | 1 MB | 122 | 159 |
| ngẫu nhiên | 5 MB | 494 | 808 |
| ngẫu nhiên | 10 MB | 1.003 | 1.238 |
| ngẫu nhiên | 20 MB | 1.134 | 1.370 |
| PDF chữ | 0,01 MB | 33 | 206 |
| PDF có ảnh | 1,51 MB | 156 | 218 |
| PDF có ảnh | 20,17 MB | 1.590 | 1.981 |
| JPEG | 1,30 MB | 160 | 196 |
| JPEG | 10,02 MB | 1.006 | 1.218 |
| PNG | 3,44 MB | 239 | 262 |
| PNG | 17,89 MB | 1.202 | 1.372 |
| XLSX 500 dòng | 0,03 MB | 82 | 229 |
| XLSX 5.000 dòng | 0,27 MB | 286 | 355 |

Với đồng thời 2, thời gian từng tệp gần như giống (p50 tệp 20 MB PDF 1.919 ms, p95 2.121 ms — chậm hơn nhẹ do tranh
CPU). Tệp ≤ 20 MB đều trong giới hạn stream mặc định của clamd (`StreamMaxLength` mặc định 100M).

**clamscan theo lô** (không daemon): lô 2 tệp nhỏ 13,1–17,8 s; lô 10 tệp (84,6 MB) 20,8–25,1 s — gần như toàn bộ là
thời gian nạp chữ ký, lặp lại ở **mỗi** lô, và vẫn cần ~1–1,2 GB RAM đỉnh trong lúc chạy.

## 4. Hàng đợi khi tải 10 tệp/lần và ảnh hưởng tới API

Lô 10 tệp hỗn hợp (2 PDF nhỏ, PDF 20 MB, JPEG 1,3 và 10 MB, PNG 3,4 và 17,9 MB, XLSX 5.000 dòng, tệp 10 và 20 MB;
tổng 84,6 MB — kịch bản nặng hơn thực tế) gửi cùng lúc, 3 vòng:

| | Đồng thời 1 | Đồng thời 2 |
|---|---|---|
| Thời gian xử lý hết lô | 7,2 / 7,4 / 8,0 s | 4,9 / 4,9 / 5,3 s |
| Chờ + quét mỗi tệp p50 / p95 / max | 3,3 / 7,4 / 7,9 s | 2,3 / 4,9 / 5,3 s |
| Độ dài hàng đợi tối đa | 10 (giảm dần về 0) | 9 |
| CPU clamd trung bình / đỉnh | 76 % / 117 % | 120 % / 221 % |
| RSS clamd đỉnh | 1.034 MB | 1.040 MB |

Độ trễ API (API thật, đăng nhập giáo viên giả lập, ~5 req/s luân phiên `/api/v1/session`, `/api/v1/branches`,
`/api/v1/me/notifications`, `/api/v1/health/ready`; tất cả 200):

| Pha | Đồng thời 1: p50 / p95 / max (ms) | Đồng thời 2: p50 / p95 / max (ms) |
|---|---|---|
| Rảnh (ClamAV đã nạp, không quét) | 13,6 / 20,3 / 23,6 | 13,4 / 21,4 / 26,5 |
| Đang quét tuần tự | 14,2 / 26,5 / 50,6 | 12,8 / 25,4 / 45,2 |
| Đang quét lô 10 tệp | 13,2 / 24,7 / 39,8 | 12,3 / 25,1 / 47,4 |

→ Quét làm API p95 tăng ~4–6 ms, không đáng kể trên 4 vCPU. **SC-012 (thẻ trẻ/danh sách trẻ): chưa đo** — các route
danh sách/thẻ trẻ (`/api/v1/students…`) chưa được lane students đăng ký trong code hiện tại (trả 404), nên không có
endpoint để đo. Cần đo lại khi lane students xong.

## 5. Hành vi khi clamd timeout và khi clamd chết (FR-051a)

| Tình huống | Cách kiểm | Kết quả |
|---|---|---|
| clamd treo (`docker pause`) | `ClamdScanner` thật + `limitScanner`, timeout 5 s | `error` sau đúng 5.000 ms; sau `unpause` quét lại → `clean` |
| clamd dừng (`docker stop`) | như trên | `error` ngay (≈ 3,5 ms, ECONNREFUSED); `docker start` → PONG sau 12,8 s, quét lại `clean` |
| clamd bị OOM-kill trong lúc `RELOAD` (giới hạn 1536m) | như trên | 17/20 lượt quét → `error` (không lượt nào bị coi là sạch nhờ lỗi) |
| EICAR | quét thật | `infected` (7,6 ms) |
| `error`/timeout trong job `files.scan` | test bảo mật hiện có `apps/api/tests/security/student-files.test.ts` (chạy lại 2026-12-06: **11/11 đạt**), ca "scanner error or timeout → failed after limited retries; never clean, still quarantined and unreadable" | `scan_status = failed`, `quarantined = true`, `scan_attempts = 3`, `readFileContent` → 409 `file_not_ready`. Ca "clean, infected, timeout → error, connection refused → error" kiểm `ClamdScanner` với server giả lập giao thức. |

Kết luận: khi clamd chậm/treo/chết, tệp **luôn ở trạng thái không dùng được** (`failed`, vẫn trong vùng cách ly),
đúng FR-051a. Việc nối `ClamdScanner` thật → job → DB với clamd thật bị dừng chưa được chạy thành một test tự động
đầu-cuối; bằng chứng là ghép hai phần trên (verdict thật = `error`, và job xử lý `error` → `failed` đã có test).

## 6. Kết luận và khuyến nghị

1. **Chế độ:** giữ **clamd thường trú** (đúng thiết kế hiện tại). clamscan theo lô không tiết kiệm RAM đỉnh
   (~1–1,2 GB mỗi lần chạy) mà thêm 13–25 s nạp chữ ký cho mỗi lô; chỉ đáng cân nhắc nếu RAM cực kỳ thiếu.
2. **`CLAMD_MAX_CONCURRENCY = 1`** (giữ mặc định). Đồng thời 2 rút lô 10 tệp từ ~7,5 s xuống ~5 s nhưng chiếm tới
   2 vCPU, RAM gần như không đổi. Với 1, tệp chờ lâu nhất ~8 s trong kịch bản 85 MB — chấp nhận được cho quét nền.
   Chỉ tăng lên 2 nếu đo thực tế thấy hàng đợi tồn lâu; RAM không phải lý do để không tăng.
3. **Giới hạn RAM container `clamav`: 2560m (`mem_limit: 2560m`, `memswap_limit: 2560m`), giữ
   `ConcurrentDatabaseReload` mặc định (yes).** Lý do: nền 942 MB, đỉnh khi nạp lại chữ ký 1.892 MB (đo với DB cũ hơn
   hiện hành) → còn ~670 MB dự phòng cho DB lớn dần. 1536m **không đủ**: clamd bị OOM ở lần cập nhật chữ ký đầu tiên.
   Phương án tiết kiệm RAM thay thế: `CLAMD_CONF_ConcurrentDatabaseReload=no` + giới hạn 1536m (đỉnh 953 MB), đổi lại
   quét bị chặn ~15–20 s mỗi lần cập nhật (image chạy `freshclam --checks=1`: kiểm 1 lần/ngày, nạp lại khi có bản mới) — chấp nhận
   được vì timeout 60 s + retry có giới hạn, nhưng một số tệp có thể rơi vào `failed` nếu trùng lúc.
4. **Ngân sách RAM VM 8 GB (ước tính từ số đo):** clamd 0,95 GB nền / 1,9 GB đỉnh + API 0,13 GB + worker 0,13 GB +
   PostgreSQL (nhỏ lúc này, sẽ tăng theo `shared_buffers`/dữ liệu) + web/Caddy (chưa đo) + hệ điều hành → nằm trong
   8 GB với dư địa rộng. **Không cần nâng RAM VM, không phát sinh chi phí** — không lập đề xuất chi phí. Nếu đo trên
   VM pilot thật cho kết quả khác (vd. VM nhỏ hơn 8 GB), sẽ lập đề xuất chi phí riêng để founder duyệt (FQ-5).
5. **Việc nên làm (cần quyết định của agent chính / plan, chưa sửa trong lane này):**
   - Thêm `mem_limit`/`memswap_limit` cho dịch vụ `clamav` trong `infra/compose/prod.yml` theo mục 3.
   - Có cơ chế khôi phục khi `clamd` chết bên trong container còn sống (container không tự thoát): theo dõi
     health `unhealthy` + cảnh báo vận hành / khởi động lại container; và cảnh báo khi số tệp `failed` tăng.
   - Volume `clamavdb` + freshclam cần ra được `database.clamav.net` ở production (ở môi trường này bị chặn);
     nếu không, chữ ký cũ dần — cần cảnh báo khi DB quá 7 ngày.
6. **HEIC: chưa kiểm chứng** (không có encoder HEIC để tạo tệp mẫu thật trong môi trường này). Không chặn việc gì:
   ClamAV quét HEIC như mọi stream byte; chi phí quét phụ thuộc kích thước, tương tự JPEG/PNG cùng cỡ.

## 7. Giới hạn của lần đo

- Không phải VM pilot; RAM mô phỏng bằng giới hạn container; không có swap nên không đo được hành vi swap thật.
- Chữ ký cũ (DB đi kèm image, 01/03/2026) do freshclam bị chặn; chưa đo `RELOAD` do freshclam thật kích hoạt (đã
  mô phỏng bằng lệnh `RELOAD` — cùng cơ chế nạp).
- Không đo qua hàng đợi pg-boss/tải lên HTTP; đo trực tiếp lớp `ClamdScanner` + `limitScanner` mà job dùng.
- SC-012 chưa đo (chưa có endpoint). Web/Caddy không chạy. Tệp mẫu là dữ liệu ngẫu nhiên/nhiễu (khó nén, nặng hơn
  tài liệu thật) — thời gian quét có xu hướng bi quan.

## Cách chạy lại

```bash
# Cần Docker; API thật + seed giả lập nếu muốn đo độ trễ API (BENCH_API_URL, BENCH_API_LOGIN, BENCH_API_PASSWORD).
export BENCH_WORKDIR=/tmp/clamav-bench BENCH_REPS=7
infra/scripts/bench/clamav-bench.sh startup 1536m                       # thời gian nạp + RAM khởi động
infra/scripts/bench/clamav-bench.sh clamd 3g 1 idle,sizes,burst,eicar,timeout,down,reload
infra/scripts/bench/clamav-bench.sh clamd 3g 2 idle,sizes,burst
CLAMD_DOCKER_ARGS="-e CLAMD_CONF_ConcurrentDatabaseReload=no" infra/scripts/bench/clamav-bench.sh clamd 3g 1 idle,reload
infra/scripts/bench/clamav-bench.sh clamscan 3g                         # chế độ theo lô (cần tệp từ lần chạy clamd)
```
