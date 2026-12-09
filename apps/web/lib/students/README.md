# Lớp truy cập dữ liệu "Học sinh" (Feature 002)

- Component chỉ gọi `useStudentData()` → interface `StudentDataSource` (`data-source.ts`). Mỗi phương thức ứng với
  một route trong `specs/002-student-profile/contracts/api-v1.md`; kiểu dữ liệu ở `types.ts`.
- `http-adapter.ts`: API thật. Lane A thay `body<T>()` bằng schema Zod của `packages/contracts` khi T036 xong;
  component không phải sửa.
- `mock-adapter.ts` + `mock-fixtures.ts`: **dữ liệu GIẢ LẬP, chỉ dùng ở dev/test**. Tên người, trẻ, chi nhánh đều bịa,
  có nhãn "(GIẢ LẬP)" / `isSynthetic: true`.

## Adapter giả lập KHÔNG được dùng ở production

`chooseDataSourceKind()` chỉ trả `mock` khi **cả hai** biến lúc build:

```
NEXT_PUBLIC_STUDENT_DATA_SOURCE=mock
NEXT_PUBLIC_APP_ENV=development | test
```

`NEXT_PUBLIC_APP_ENV=production` (hoặc không đặt) → luôn dùng API thật, kể cả khi lỡ đặt cờ `mock`. Module giả lập
chỉ được tải động khi đã chọn `mock`, nên bản build production không bao giờ tải nó. Có test ở
`tests/unit/students-data.test.ts`.

Chạy thử giao diện với dữ liệu giả lập:

```
NEXT_PUBLIC_APP_ENV=test NEXT_PUBLIC_STUDENT_DATA_SOURCE=mock pnpm --filter @sea/web exec next build
pnpm --filter @sea/web test:e2e -- stub-students          # e2e 360 px + 1280 px + axe
pnpm --filter @sea/web exec playwright test --config playwright.screens-002.config.ts   # ảnh docs/screenshots/002
```
