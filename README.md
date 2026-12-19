# Weather & Air

Bài tập lớn đề tài 2 — **Real-Time Weather & Air Quality Dashboard**.
HTML, CSS và JavaScript ES Modules thuần; Chart.js 4.4.8 đã được lưu trong `vendor/`.
Không cần npm install, tài khoản API, API key hay cơ sở dữ liệu.

## Chạy trên Windows

1. Giải nén toàn bộ ZIP, mở thư mục `weather-air-dashboard`.
2. Mở CMD tại thư mục đó. Chạy một trong hai cách:

```bat
node server.mjs
```

Hoặc nếu đã có Python:

```bat
py -m http.server 8080 --bind 127.0.0.1
```

3. Mở **http://localhost:8080** bằng Chrome, Edge hoặc Firefox.
4. Dừng máy chủ bằng **Ctrl+C**. Lần sau chạy lại cùng lệnh.

Với XAMPP có thể đặt thư mục trong `C:\xampp\htdocs\weather-air-dashboard`, bật Apache,
rồi mở `http://localhost/weather-air-dashboard/`.

**Không mở `index.html` bằng cách nhấp đúp:** ES Modules cần HTTP/HTTPS.
Định vị cần HTTPS hoặc localhost và sự đồng ý của người dùng. Bật dịch vụ vị trí
trên thiết bị nếu cần. Tìm thành phố luôn là lựa chọn thay thế.

## Deploy lên Render

Tạo **Web Service**, kết nối repo GitHub và chọn nhánh `main`:

- **Build Command:** `npm install`
- **Start Command:** `npm start`

Máy chủ dùng cổng từ biến `PORT` và lắng nghe trên `0.0.0.0` khi Render tự đặt
`RENDER=true`. Khi chạy trên máy cá nhân, máy chủ chỉ lắng nghe trên `127.0.0.1`.
Sau khi đẩy thay đổi lên GitHub, chọn **Manual Deploy → Deploy latest commit**
nếu dịch vụ chưa tự deploy.

## Sử dụng

- Nhập tên thành phố, bấm **Tìm thành phố**, rồi chọn đúng địa điểm/quốc gia.
- Bấm **Dùng vị trí của tôi** để lấy tọa độ qua Geolocation API.
- Xem nhiệt độ, cảm giác như, độ ẩm, gió, áp suất mặt đất, US AQI, PM2.5 và PM10.
- Chuyển °C/°F; đơn vị được đổi đồng bộ ở thời tiết, forecast, biểu đồ và bảng.
- Chọn **Cả hai / Nhiệt độ / Độ ẩm**; chạm/di chuột lên biểu đồ để xem từng giờ.
- Mở **Xem bảng số liệu 24 giờ** để đọc số liệu bằng bàn phím hoặc trình đọc màn hình.
- Vuốt ngang, dùng thanh cuộn hoặc hai nút mũi tên để xem 7 ngày dự báo.
- **Làm mới dữ liệu** tải lại thủ công; trang tự tải lại mỗi 10 phút khi đang hiển thị.
- Trong **Cài đặt thông báo**, dùng công tắc **Bật âm thanh cảnh báo** (hỗ trợ phím `Tab`/`Space`) và nút **Kiểm tra âm thanh** để bật hoặc thử âm báo ngắn.

## Hệ thống thông báo đa phương thức & hỗ trợ tiếp cận

Ứng dụng hỗ trợ người khiếm thị, người khiếm thính, người dùng trình đọc màn hình và thiết bị có hỗ trợ rung:

- **Cấu hình ưu tiên tập trung (`NOTICE_CONFIG` trong `js/notifications.js`):**
  - `info` (`priority: "low"`): `role="status"`, `aria-live="polite"`, `soundEnabled: false` — thông tin tải dữ liệu và thông báo kết nối lại.
  - `warning` (`priority: "medium"`): `role="status"`, `aria-live="polite"`, `soundEnabled: false` — cảnh báo AQI lỗi/thiếu hoặc giới hạn lượt gọi khi đang chờ.
  - `error` (`priority: "high"`): `role="alert"`, `aria-live="assertive"`, `soundEnabled: true` — mất mạng và lỗi API nghiêm trọng (banner đỏ nổi bật, giữ đến khi được xử lý).
- **Trạng thái trực quan không chỉ dựa vào màu sắc:** Mỗi thông báo có `data-type`, `data-priority`, `aria-atomic="true"`, biểu tượng SVG phân biệt (`info`, `warning`, `alert`, `wifi-off`), nhãn mức độ chữ (`Thông tin`, `Cảnh báo`, `Lỗi nghiêm trọng`), cùng nhãn trạng thái kết nối (`Trực tuyến`, `Ngoại tuyến`, `Đang cập nhật…`, `Lỗi kết nối`) và nhãn **Bản đã lưu** khi hiển thị dữ liệu cache.
- **Âm thanh ngắn bằng Web Audio API (`js/notifications.js`):** Không tải file âm thanh ngoài. Tạo 3 mẫu âm khác biệt cho *mất mạng* (2 nốt giảm dần), *có mạng trở lại* (2 nốt tăng dần) và *lỗi API nghiêm trọng* (3 nốt ngắn). Có chống phát lặp (chỉ phát khi đổi trạng thái + cooldown 3 giây) và không phát khi làm mới bình thường.
- **Cài đặt âm thanh:** Mặc định **tắt** và được lưu riêng tại `localStorage` khóa `weather-air:notification-settings:v1` (không ảnh hưởng `weather-air:cache:v1` và `weather-air:unit:v1`). Do chính sách autoplay của trình duyệt, `AudioContext` chỉ được kích hoạt sau thao tác người dùng (bật công tắc, nhấn **Kiểm tra âm thanh**, hoặc tương tác đầu tiên nếu đã bật ở phiên trước).
- **Rung tùy chọn:** Gọi `navigator.vibrate()` khi thiết bị hỗ trợ và bỏ qua an toàn nếu trình duyệt không hỗ trợ.
- **Giới hạn trình duyệt/AT:** iOS Safari và đa số trình duyệt máy tính không hỗ trợ `navigator.vibrate()`; trình đọc màn hình có thể đọc khác nhau khi một vùng live đổi `role` từ `status` sang `alert`; nếu trình duyệt chặn bộ nhớ cục bộ hoặc không có `AudioContext`, cảnh báo trực quan và ARIA vẫn hoạt động bình thường.

## Dữ liệu và kiến trúc

| File | Trách nhiệm |
| --- | --- |
| `index.html` | HTML ngữ nghĩa, nhãn, các vùng dữ liệu và trạng thái |
| `style.css` | Bố cục responsive, focus, giảm chuyển động, 5 theme |
| `script.js` | Điều phối trạng thái, sự kiện, hủy yêu cầu cũ, cache và timer |
| `js/config.js` | Endpoint, timeout và địa điểm mặc định |
| `js/api.js` | fetch, async/await, Promise.all, geocoding, weather, AQI, định vị |
| `js/model.js` | Chuẩn hóa JSON, WMO, AQI, múi giờ và chuyển đơn vị |
| `js/view.js` | Cập nhật DOM bằng textContent/createElement |
| `js/charts.js` | Chart.js, hai trục, tooltip và cập nhật một instance |
| `js/storage.js` | Cache dữ liệu gần nhất, kiểm tra dữ liệu lưu và đơn vị |
| `js/notifications.js` | `NOTICE_CONFIG`, âm thanh Web Audio API, chống lặp, rung và lưu cài đặt thông báo |
| `server.mjs` | Máy chủ localhost tùy chọn, dùng thư viện chuẩn Node |
| `tests/` | Kiểm thử logic và trang giả lập lỗi để kiểm tra giao diện |
| `vendor/` | Chart.js 4.4.8 và giấy phép MIT |
| `assets/` | SVG nội bộ, font Be Vietnam Pro và giấy phép OFL |

Luồng chính: tên thành phố → geocoding → tọa độ → weather + AQI đồng thời
→ chuẩn hóa JSON → cập nhật DOM, theme và biểu đồ.
Định vị cung cấp tọa độ trực tiếp, không cần geocoding theo tên.

Thời gian dùng Unix seconds + IANA timezone từ API; không ghép chuỗi ngày giờ
rồi mặc định múi giờ thiết bị. Forecast giờ là **24 mốc tiếp theo**, kể từ giờ
tròn đầu tiên không sớm hơn thời điểm dữ liệu hiện tại. Ngày dự báo gồm hôm nay.

## Xử lý lỗi

| Tình huống | Hành vi |
| --- | --- |
| Tên trống/ngắn hoặc không có thành phố | Hiện lỗi dưới ô tìm kiếm, giữ dữ liệu đang xem |
| Người dùng từ chối định vị | Giải thích cách cấp quyền hoặc tìm theo tên |
| HTTP 429 | Đọc Retry-After, báo lỗi HTTP 429 và chặn gọi tiếp trong thời gian chờ |
| HTTP 401/403/5xx, JSON lỗi, mất mạng hoặc quá 12 giây | Phân biệt rõ loại lỗi, hiện banner mức cao, nút thử lại, giữ dữ liệu trước đó với nhãn **Bản đã lưu** |
| Mất mạng khi có/chưa có cache | Banner đỏ `role="alert"` / `aria-live="assertive"`, nút thử lại, nhãn **Ngoại tuyến**; giữ nguyên thành phố cũ nếu có cache |
| Có mạng trở lại | Hiện *"Đã kết nối Internet. Đang cập nhật dữ liệu..."*, tự tải lại địa điểm gần nhất; chỉ xóa thông báo khi thành công |
| AQI lỗi nhưng thời tiết thành công | Hiển thị thời tiết và forecast, AQI đánh dấu thiếu |
| Một giá trị null | Hiển thị “—”, không coi null là 0; biểu đồ để khoảng trống |
| Đổi địa điểm liên tiếp | AbortController và requestId bảo vệ khỏi phản hồi cũ |
| localStorage hỏng, đầy hoặc bị chặn | Bỏ qua dữ liệu lỗi; ứng dụng vẫn hoạt động |
| Chart.js thiếu hoặc lỗi | Bảng 24 giờ vẫn đọc được, thông báo thay thế biểu đồ |

Cache chỉ giữ **bộ dữ liệu thành công gần nhất**, tối đa 24 giờ, gồm địa điểm/tọa độ
và thời điểm tải. Dữ liệu cũ luôn có nhãn “Bản đã lưu”; không gán dữ liệu cũ cho
thành phố mới khi tải thất bại. Có thể xóa dữ liệu trang trong cài đặt trình duyệt.
Không có Service Worker: xem lại khi mất mạng cần trang đã được mở hoặc đang được
phục vụ từ máy chủ cục bộ. Ứng dụng không cam kết khởi động từ máy chủ web từ xa
khi thiết bị hoàn toàn mất kết nối.

## Kiểm thử

Cần Node.js 20 trở lên (khuyến nghị bản LTS đang được hỗ trợ):

```bat
node --test
```

Hoặc `npm test`. Bộ kiểm thử không gọi API thật và không cài dependency.
Kết quả sau nâng cấp: **40/40 kiểm thử đạt** (gồm `model.test.js`, `api.test.js`, `storage.test.js`, `notifications.test.js` và `view.test.js`). Chi tiết ban đầu ở `docs/TEST_RESULTS.md`.

Sau khi chạy máy chủ, mở **http://localhost:8080/tests/browser.html** để kiểm tra
responsive và đủ 12 kịch bản thông báo/lỗi bằng dữ liệu giả lập (có giả lập
`localStorage`, `navigator.onLine`, `AudioContext`, `navigator.vibrate`, mất mạng/có mạng lại
và đổi thành phố nhanh để kiểm tra `AbortError`). Trang này có nhãn riêng,
cache riêng trong bộ nhớ và không được ứng dụng chính nhập vào. Chọn kịch bản,
chiều rộng, bấm **Chạy kịch bản**, chờ dữ liệu rồi **Kiểm tra bố cục & thông báo**.

## Giới hạn và nguồn

“Real-time” ở đây là tải dữ liệu mô hình mới nhất nhà cung cấp trả về; không phải
luồng đo trực tiếp từng giây. Thời tiết và AQI có thể có giờ dữ liệu khác nhau.
US AQI không phải VN AQI; giao diện ghi rõ hệ chỉ số và giờ dữ liệu không khí.
Định vị hiển thị “Vị trí của bạn”, không suy đoán tên thành phố qua reverse geocoding.
API miễn phí dành cho sử dụng phi thương mại theo điều khoản hiện hành của nhà cung cấp.
Khi chuyển sang API thương mại có secret, cần backend/proxy giữ secret; không ghi
secret vào JavaScript phía trình duyệt hoặc URL công khai.

- [Weather API](https://open-meteo.com/en/docs)
- [Air Quality API và quy đổi US AQI](https://open-meteo.com/en/docs/air-quality-api)
- [Geocoding API](https://open-meteo.com/en/docs/geocoding-api)
- [Open-Meteo terms](https://open-meteo.com/en/terms)
- [CAMS](https://atmosphere.copernicus.eu/)
- [GeoNames](https://www.geonames.org/)
- [Chart.js](https://www.chartjs.org/docs/latest/)
- [Be Vietnam Pro](https://github.com/google/fonts/tree/main/ofl/bevietnampro)

Giấy phép thư viện giữ tại `vendor/Chart.js-LICENSE.md`; font tại `assets/fonts/OFL.txt`.
