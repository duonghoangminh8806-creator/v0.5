/* =====================================================================
 *  script.js — FILE ĐIỀU PHỐI CHÍNH CỦA ỨNG DỤNG "WEATHER & AIR"
 * =====================================================================
 *
 *  File này KHÔNG tự gọi API hay tự vẽ giao diện. Nó chỉ làm vai trò
 *  "nhạc trưởng", gọi các module khác theo đúng thứ tự:
 *
 *    - js/config.js  : cấu hình (địa chỉ API, thành phố mặc định...)
 *    - js/api.js     : gọi API (tìm thành phố, lấy thời tiết + AQI, định vị)
 *    - js/storage.js : lưu / đọc dữ liệu trong localStorage
 *    - js/charts.js  : vẽ biểu đồ 24 giờ bằng Chart.js
 *    - js/view.js    : cập nhật giao diện (DOM)
 *
 *  LUỒNG CHẠY CHÍNH:
 *    Người dùng nhập tên thành phố
 *      -> tìm thành phố (geocoding) -> có tọa độ
 *      -> tải thời tiết + chất lượng không khí cùng lúc
 *      -> lưu cache -> vẽ lại giao diện và biểu đồ
 *
 *  Bố cục file:
 *    1. Import và hằng số
 *    2. State (trạng thái chung của ứng dụng)
 *    3. Các hàm hiển thị / thông báo nhỏ
 *    4. Các hàm xử lý giới hạn lượt gọi API (rate limit)
 *    5. Hủy các yêu cầu đang chạy
 *    6. Tải dữ liệu thời tiết của một địa điểm
 *    7. Tìm kiếm thành phố
 *    8. Định vị bằng GPS
 *    9. Gắn sự kiện cho các nút, ô nhập, ...
 *   10. Xử lý mất mạng / có mạng lại
 *   11. Khởi động ứng dụng
 */


/* ---------------------------------------------------------------------
 * 1. IMPORT VÀ HẰNG SỐ
 * ------------------------------------------------------------------- */

import { API, DEFAULT_LOCATION, QUICK_LOCATIONS } from './js/config.js';
import { AppError, detectLocation, fetchDashboard, searchCities } from './js/api.js';
import { readCache, readUnit, saveCache, saveUnit } from './js/storage.js';
import { notifications } from './js/notifications.js';
import { renderChart } from './js/charts.js';
import * as view from './js/view.js';

// Nội dung thông báo chuẩn khi mất mạng và có mạng trở lại
const OFFLINE_WITH_CACHE_MSG = 'Mất kết nối Internet. Dữ liệu đang hiển thị là dữ liệu đã lưu, chưa được cập nhật.';
const OFFLINE_NO_CACHE_MSG = 'Bạn đang ngoại tuyến và chưa có dữ liệu thời tiết. Vui lòng kết nối Internet và thử lại.';
const RECONNECTING_MSG = 'Đã kết nối Internet. Đang cập nhật dữ liệu...';

// Độ dài tên thành phố hợp lệ khi tìm kiếm
const SEARCH_MIN_LENGTH = 2;
const SEARCH_MAX_LENGTH = 100;

// Nếu API báo "gọi quá nhiều" mà không nói rõ phải chờ bao lâu thì chờ 60 giây
const DEFAULT_RATE_LIMIT_WAIT_MS = 60 * 1000;

// Cứ 60 giây thì cập nhật lại đồng hồ giờ địa phương
const CLOCK_UPDATE_INTERVAL_MS = 60 * 1000;

// Mỗi lần bấm nút mũi tên, thanh dự báo 7 ngày cuộn 75% chiều rộng của nó
const FORECAST_SCROLL_RATIO = 0.75;

// Hàm rút gọn: lấy phần tử HTML theo id
function getElement(id) {
  return document.getElementById(id);
}


/* ---------------------------------------------------------------------
 * 2. STATE — TRẠNG THÁI CHUNG CỦA ỨNG DỤNG
 * ---------------------------------------------------------------------
 * Gom mọi dữ liệu "đang thay đổi" vào một chỗ để dễ theo dõi.
 */

const state = {
  // --- Dữ liệu đang hiển thị ---
  bundle: null,             // Gói dữ liệu gần nhất (vị trí + thời tiết + AQI). null = chưa có gì
  unit: readUnit(),         // Đơn vị nhiệt độ: 'C' hoặc 'F' (đọc từ localStorage)
  metric: 'both',           // Biểu đồ hiển thị gì: 'both' | 'temperature' | 'humidity'
  isCached: false,          // true nếu dữ liệu đang hiển thị là bản đã lưu (cũ)

  // --- Chống "phản hồi cũ ghi đè phản hồi mới" ---
  // Mỗi lần bắt đầu một yêu cầu mới, ta tăng số id lên 1.
  // Khi phản hồi về, nếu id không còn khớp nghĩa là người dùng đã
  // đổi ý (chọn thành phố khác) -> bỏ qua phản hồi cũ.
  loadId: 0,                // id cho việc tải thời tiết
  searchId: 0,              // id cho việc tìm thành phố
  geoId: 0,                 // id cho việc định vị

  // --- Bộ điều khiển để hủy yêu cầu mạng đang chạy (AbortController) ---
  loadCtrl: null,
  searchCtrl: null,

  // --- Khác ---
  searchResults: [],             // Danh sách thành phố vừa tìm được
  retryLocation: DEFAULT_LOCATION, // Địa điểm sẽ tải lại khi bấm "Thử lại"
  rateLimitUntil: 0,             // Mốc thời gian (ms) mà trước đó không được gọi API nữa
};


/* ---------------------------------------------------------------------
 * 3. CÁC HÀM HIỂN THỊ / THÔNG BÁO NHỎ
 * ------------------------------------------------------------------- */

// Vẽ lại toàn bộ giao diện và biểu đồ từ dữ liệu trong state.bundle
function renderAll() {
  if (!state.bundle) return; // Chưa có dữ liệu thì không có gì để vẽ

  view.renderBundle(state.bundle, state.unit, state.isCached);
  renderChart(state.bundle.weather, state.unit, state.metric);
}

// Đánh dấu dữ liệu đang hiển thị là "bản đã lưu" (do lỗi hoặc mất mạng)
function markAsCached() {
  if (!state.bundle) return;

  state.isCached = true;
  view.updateDataStatus(state.bundle, true);
}

// Hiện thông báo lỗi nghiêm trọng (ưu tiên cao) khi đang ngoại tuyến
function showOffline(message) {
  view.setLoading(false);
  if (state.bundle) {
    state.isCached = true;
    markAsCached();
  } else {
    state.isCached = false;
    view.clearDataStatus('Chưa có dữ liệu đã lưu');
  }
  view.updateConnectionStatus('offline');
  view.showNotice('error', message, {
    canRetry: true,
    label: state.bundle ? 'Mất kết nối' : 'Ngoại tuyến',
    icon: 'wifi-off',
  });
  notifications.notify('offline');
}

// Ánh xạ mã lỗi sang nhãn tiếng Việt dễ nhận biết không phụ thuộc màu sắc
function getErrorLabel(error) {
  if (!navigator.onLine) return 'Mất kết nối';
  if (!(error instanceof AppError)) return 'Lỗi tải dữ liệu';
  if (error.code === 'NETWORK') return 'Lỗi kết nối mạng';
  if (error.code === 'TIMEOUT') return 'Quá thời gian chờ';
  if (error.code === 'RATE_LIMIT') return 'Giới hạn lượt gọi (HTTP 429)';
  if (error.code === 'ACCESS') return 'Từ chối truy cập';
  if (error.code === 'HTTP') return error.status >= 500 ? 'Lỗi máy chủ' : 'Lỗi HTTP';
  if (error.code === 'INVALID_DATA') return 'Lỗi dữ liệu JSON';
  if (error.code === 'LOCATION') return 'Tọa độ không hợp lệ';
  return 'Lỗi tải dữ liệu';
}

// Cuộn thanh dự báo 7 ngày sang trái (direction = -1) hoặc phải (direction = 1)
function scrollForecast(direction) {
  const rail = getElement('forecast-rail');

  // Nếu người dùng bật "giảm chuyển động" trong hệ điều hành thì cuộn ngay, không hiệu ứng mượt
  const userPrefersReducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const behavior = userPrefersReducedMotion ? 'instant' : 'smooth';

  rail.scrollBy({
    left: direction * rail.clientWidth * FORECAST_SCROLL_RATIO,
    behavior: behavior,
  });
}


/* ---------------------------------------------------------------------
 * 4. GIỚI HẠN LƯỢT GỌI API (RATE LIMIT)
 * ---------------------------------------------------------------------
 * API miễn phí có thể trả lỗi 429 "gọi quá nhiều". Khi đó ta ghi nhớ
 * thời điểm được phép gọi lại và chặn người dùng gọi tiếp trong lúc chờ.
 */

// Trả về câu thông báo nếu còn đang bị giới hạn; trả về '' nếu được phép gọi
function getRateLimitNotice() {
  const secondsLeft = Math.ceil((state.rateLimitUntil - Date.now()) / 1000);

  if (secondsLeft > 0) {
    return `Dịch vụ đang giới hạn lượt gọi. Vui lòng thử lại sau khoảng ${secondsLeft} giây.`;
  }
  return '';
}

// Nếu lỗi nhận được là lỗi RATE_LIMIT thì ghi nhớ mốc thời gian phải chờ
function saveRateLimit(error) {
  if (error?.code !== 'RATE_LIMIT') return;

  // Ưu tiên thời gian chờ do server báo (retryAfter), nếu không có thì chờ 60 giây
  const waitUntil = error.retryAfter || Date.now() + DEFAULT_RATE_LIMIT_WAIT_MS;

  // Giữ mốc lớn hơn để không vô tình rút ngắn thời gian chờ
  state.rateLimitUntil = Math.max(state.rateLimitUntil, waitUntil);
}


/* ---------------------------------------------------------------------
 * 5. HỦY CÁC YÊU CẦU ĐANG CHẠY
 * ------------------------------------------------------------------- */

// Được gọi trước khi bắt đầu tải địa điểm mới hoặc khi mất mạng
function stopActiveRequests() {
  // Hủy việc tải thời tiết: tăng id để phản hồi cũ bị bỏ qua + ngắt kết nối đang chạy
  state.loadId += 1;
  state.loadCtrl?.abort();
  state.loadCtrl = null;

  // Hủy việc định vị: chỉ cần tăng id
  state.geoId += 1;

  // Hủy việc tìm kiếm thành phố
  cancelSearch();
}


/* ---------------------------------------------------------------------
 * 6. TẢI DỮ LIỆU THỜI TIẾT CỦA MỘT ĐỊA ĐIỂM
 * ------------------------------------------------------------------- */

async function loadLocation(location, options = {}) {
  // Bước 1: Hủy mọi yêu cầu cũ, rồi lấy id riêng cho lần tải này
  stopActiveRequests();
  const currentLoadId = state.loadId;
  state.retryLocation = location; // Nhớ địa điểm này để nút "Thử lại" dùng

  // Bước 2: Đang bị giới hạn lượt gọi thì không gọi API nữa
  const rateLimitMessage = getRateLimitNotice();
  if (rateLimitMessage) {
    view.setLoading(false);
    if (state.bundle) markAsCached();
    view.updateConnectionStatus(navigator.onLine ? 'error' : 'offline');
    return view.showNotice('warning', rateLimitMessage, {
      canRetry: true,
      label: 'Giới hạn lượt gọi',
    });
  }

  // Bước 3: Không có mạng thì báo ngoại tuyến mức độ ưu tiên cao
  if (!navigator.onLine) {
    if (state.bundle) {
      const detail = location.name !== state.bundle.location.name
        ? `${OFFLINE_WITH_CACHE_MSG} Chưa tải được ${location.name}.`
        : OFFLINE_WITH_CACHE_MSG;
      return showOffline(detail);
    }
    return showOffline(OFFLINE_NO_CACHE_MSG);
  }

  // Bước 4: Chuẩn bị tải — tạo bộ điều khiển hủy, bật trạng thái "đang tải"
  state.loadCtrl = new AbortController();
  view.setLoading(true);
  view.updateConnectionStatus('reconnecting');
  view.showNotice(
    'info',
    options.initialNotice ?? `Đang tải thời tiết và không khí tại ${location.name}…`,
    options.initialLabel ? { label: options.initialLabel, icon: options.initialIcon } : false,
  );

  try {
    // Bước 5: Gọi API (thời tiết + AQI được tải cùng lúc bên trong fetchDashboard)
    const bundle = await fetchDashboard(location, state.loadCtrl.signal);

    // Trong lúc chờ, người dùng có thể đã chọn thành phố khác -> bỏ kết quả này
    if (currentLoadId !== state.loadId) return;

    // Bước 6: Lưu dữ liệu mới vào state và vào localStorage
    state.bundle = bundle;
    state.isCached = false;
    const savedToStorage = saveCache(bundle); // true nếu lưu thành công
    saveRateLimit(bundle.airError);           // API không khí có thể bị giới hạn riêng
    notifications.markOnline();
    view.updateConnectionStatus('online');

    // Bước 7: Vẽ lại giao diện và biểu đồ
    renderAll();

    // Bước 8: Chỉ xóa thông báo khi tải thành công đầy đủ
    const airDataMissing = bundle.airError || !bundle.air || bundle.air.aqi === null;

    if (airDataMissing) {
      // Thời tiết OK nhưng AQI bị lỗi / thiếu (giữ nguyên dữ liệu thời tiết)
      const airMessage = bundle.airError?.message ?? 'AQI chưa có dữ liệu cho vị trí này.';
      view.showNotice('warning', `Thời tiết đã tải. ${airMessage}`, {
        canRetry: true,
        label: 'Thiếu dữ liệu AQI',
      });
    } else if (!savedToStorage) {
      // Mọi thứ OK nhưng trình duyệt không cho lưu cache
      view.showNotice('info', 'Dữ liệu đã tải. Trình duyệt không cho lưu dữ liệu để xem lại khi mất mạng.');
    } else {
      // Mọi thứ OK -> xóa thông báo "Đang tải..." / "Đã kết nối Internet..."
      view.showNotice('info', '');
    }

  } catch (error) {
    // Nếu là yêu cầu cũ bị hủy chủ động (AbortError) thì không coi là lỗi
    const isOutdatedRequest = currentLoadId !== state.loadId;
    const isAborted = error?.name === 'AbortError';
    if (isOutdatedRequest || isAborted) return;

    // Lỗi thật: ghi nhớ rate limit (nếu có) và báo cho người dùng
    saveRateLimit(error);

    const mainMessage = error instanceof AppError
      ? error.message
      : 'Chưa tải được dữ liệu. Vui lòng thử lại.';
    const keepDataMessage = state.bundle
      ? ` Đang giữ dữ liệu đã lưu của ${state.bundle.location.name}.`
      : '';

    view.showNotice('error', mainMessage + keepDataMessage, {
      canRetry: true,
      label: getErrorLabel(error),
      icon: !navigator.onLine ? 'wifi-off' : 'alert',
    });
    markAsCached(); // Dữ liệu cũ đang hiển thị được gắn nhãn "Bản đã lưu"
    if (!navigator.onLine) {
      view.updateConnectionStatus('offline');
      notifications.notify('offline');
    } else {
      view.updateConnectionStatus('error');
      notifications.notify('error', { key: error?.code ?? 'UNKNOWN' });
    }

  } finally {
    // Chỉ tắt trạng thái "đang tải" nếu đây vẫn là lần tải mới nhất
    if (currentLoadId === state.loadId) {
      state.loadCtrl = null;
      view.setLoading(false);
    }
  }
}


/* ---------------------------------------------------------------------
 * 7. TÌM KIẾM THÀNH PHỐ
 * ------------------------------------------------------------------- */

// Hủy việc tìm kiếm đang chạy, xóa thông báo và đóng danh sách kết quả
function cancelSearch() {
  state.searchId += 1;
  state.searchCtrl?.abort();
  state.searchCtrl = null;

  view.searchFeedback();  // gọi không tham số = xóa dòng thông báo
  view.closeResults();
}

// Chạy khi người dùng bấm "Tìm thành phố" hoặc nhấn Enter trong ô nhập
async function handleSearch(event) {
  event.preventDefault(); // Không cho form tải lại trang
  cancelSearch();         // Hủy lần tìm trước (nếu có)

  const cityInput = getElement('city-input');
  const query = cityInput.value.trim();

  // Kiểm tra 1: độ dài tên thành phố
  if (query.length < SEARCH_MIN_LENGTH || query.length > SEARCH_MAX_LENGTH) {
    view.searchFeedback(`Nhập tên thành phố từ ${SEARCH_MIN_LENGTH} đến ${SEARCH_MAX_LENGTH} ký tự.`);
    return cityInput.focus();
  }

  // Kiểm tra 2: có mạng không
  if (!navigator.onLine) {
    return view.searchFeedback('Bạn đang ngoại tuyến. Kết nối mạng để tìm thành phố.');
  }

  // Kiểm tra 3: có đang bị giới hạn lượt gọi không
  const rateLimitMessage = getRateLimitNotice();
  if (rateLimitMessage) {
    return view.searchFeedback(rateLimitMessage);
  }

  // Chuẩn bị tìm: tạo id mới + bộ điều khiển hủy + hiện "Đang tìm..."
  state.searchId += 1;
  const currentSearchId = state.searchId;
  state.searchCtrl = new AbortController();
  view.searchFeedback('Đang tìm thành phố…', true); // true = kiểu thông báo "đang xử lý"

  try {
    const cities = await searchCities(query, state.searchCtrl.signal);

    // Người dùng đã bắt đầu tìm lại hoặc hủy -> bỏ kết quả cũ
    if (currentSearchId !== state.searchId) return;

    view.searchFeedback(); // Xóa dòng "Đang tìm..."
    state.searchResults = cities;

    // Chỉ có đúng 1 kết quả -> tải luôn, không cần bắt người dùng chọn
    if (cities.length === 1) {
      await loadLocation(cities[0]);
      return;
    }

    // Nhiều kết quả -> hiện danh sách cho người dùng chọn
    view.renderSearchResults(cities);
    view.searchFeedback(`Tìm thấy ${cities.length} địa điểm. Chọn trong danh sách bên dưới.`, true);
    getElement('search-button').disabled = false;

  } catch (error) {
    const isOutdatedRequest = currentSearchId !== state.searchId;
    const isAborted = error.name === 'AbortError';
    if (isOutdatedRequest || isAborted) return;

    saveRateLimit(error);
    view.searchFeedback(error.message);

  } finally {
    // Nếu đây vẫn là lần tìm mới nhất thì giải phóng bộ điều khiển
    if (currentSearchId === state.searchId) {
      state.searchCtrl = null;
    }
  }
}


/* ---------------------------------------------------------------------
 * 8. ĐỊNH VỊ BẰNG GPS ("Dùng vị trí của tôi")
 * ------------------------------------------------------------------- */

async function handleGeolocation() {
  state.geoId += 1;
  const currentGeoId = state.geoId;
  const locationButton = getElement('location-button');

  locationButton.disabled = true; // Chặn bấm liên tục trong lúc đang định vị
  view.showNotice('info', 'Đang xác định vị trí. Cho phép quyền vị trí trong trình duyệt khi được hỏi.');

  try {
    const place = await detectLocation();

    // Chỉ tải thời tiết nếu người dùng chưa hủy / chưa làm việc khác
    if (currentGeoId === state.geoId) {
      await loadLocation(place);
    }
  } catch (error) {
    if (currentGeoId === state.geoId) {
      view.showNotice('warning', error.message);
    }
  } finally {
    locationButton.disabled = false;
  }
}


/* ---------------------------------------------------------------------
 * 9. GẮN SỰ KIỆN
 * ------------------------------------------------------------------- */

// ---------- 9.1. Ô tìm kiếm thành phố ----------

// Gửi form tìm kiếm (bấm nút hoặc Enter)
getElement('search-form').addEventListener('submit', handleSearch);

// Người dùng gõ tiếp vào ô nhập -> hủy kết quả tìm kiếm cũ
getElement('city-input').addEventListener('input', cancelSearch);

// Bấm vào một thành phố trong danh sách kết quả
getElement('search-results').addEventListener('click', event => {
  const resultButton = event.target.closest('button[data-result]');
  if (!resultButton) return;

  // data-result chứa số thứ tự của thành phố trong mảng searchResults
  const selectedCity = state.searchResults[Number(resultButton.dataset.result)];
  if (!selectedCity) return;

  loadLocation(selectedCity);
  getElement('city-input').focus();
});

// Phím tắt trong ô tìm kiếm
getElement('search-form').addEventListener('keydown', event => {
  const cityInput = getElement('city-input');
  const resultsBox = getElement('search-results');

  // Nhấn Esc: đóng danh sách và quay lại ô nhập
  if (event.key === 'Escape') {
    cancelSearch();
    cityInput.focus();
  }

  // Nhấn mũi tên xuống khi đang ở ô nhập và danh sách đang mở: nhảy xuống kết quả đầu tiên
  const isArrowDownInInput = event.key === 'ArrowDown' && event.target === cityInput;
  if (isArrowDownInInput && !resultsBox.hidden) {
    event.preventDefault();
    resultsBox.querySelector('button')?.focus();
  }
});

// Bấm ra ngoài khung tìm kiếm -> đóng danh sách kết quả
document.addEventListener('click', event => {
  const clickedInsideSearchForm = getElement('search-form').contains(event.target);
  if (!clickedInsideSearchForm) {
    view.closeResults();
  }
});

// ---------- 9.2. Các nút chọn vị trí / tải dữ liệu ----------

// Bấm một thành phố gợi ý ở thanh bên (Hà Nội, TP.HCM, ...)
getElement('quick-cities').addEventListener('click', event => {
  const cityButton = event.target.closest('[data-city]');
  if (!cityButton) return;

  const cityIndex = Number(cityButton.dataset.city);
  loadLocation(QUICK_LOCATIONS[cityIndex]);
});

// Nút "Dùng vị trí của tôi"
getElement('location-button').addEventListener('click', handleGeolocation);

// Nút "Làm mới dữ liệu": tải lại địa điểm đang xem (chưa có thì dùng mặc định)
getElement('refresh-button').addEventListener('click', () => {
  const locationToRefresh = state.bundle?.location ?? DEFAULT_LOCATION;
  loadLocation(locationToRefresh);
});

// Nút "Thử lại" trong khung thông báo lỗi
getElement('retry-button').addEventListener('click', () => {
  loadLocation(state.retryLocation);
});

// ---------- 9.3. Đổi đơn vị °C / °F ----------

document.querySelectorAll('[data-unit]').forEach(unitButton => {
  unitButton.addEventListener('click', () => {
    state.unit = unitButton.dataset.unit; // 'C' hoặc 'F'
    saveUnit(state.unit);                 // Nhớ lựa chọn cho lần mở sau
    view.updateUnitButtons(state.unit);   // Đổi nút nào đang được chọn
    renderAll();                          // Vẽ lại mọi số liệu theo đơn vị mới
  });
});

// ---------- 9.4. Chọn dữ liệu biểu đồ (Cả hai / Nhiệt độ / Độ ẩm) ----------

document.querySelectorAll('[data-metric]').forEach(metricButton => {
  metricButton.addEventListener('click', () => {
    state.metric = metricButton.dataset.metric;
    view.updateMetricButtons(state.metric);

    // Chỉ cần vẽ lại biểu đồ, không cần vẽ lại cả trang
    if (state.bundle) {
      renderChart(state.bundle.weather, state.unit, state.metric);
    }
  });
});

// ---------- 9.5. Dự báo 7 ngày: nút mũi tên và phím mũi tên ----------

getElement('forecast-prev').addEventListener('click', () => scrollForecast(-1));
getElement('forecast-next').addEventListener('click', () => scrollForecast(1));

getElement('forecast-rail').addEventListener('keydown', event => {
  const isLeft = event.key === 'ArrowLeft';
  const isRight = event.key === 'ArrowRight';
  if (!isLeft && !isRight) return;

  event.preventDefault();
  scrollForecast(isLeft ? -1 : 1);
});

// ---------- 9.6. Thanh điều hướng bên trái: tô sáng mục đang chọn ----------

document.querySelectorAll('.nav-link').forEach(clickedLink => {
  clickedLink.addEventListener('click', () => {
    document.querySelectorAll('.nav-link').forEach(link => {
      // Chỉ mục vừa bấm mới có class "active"
      link.classList.toggle('active', link === clickedLink);
    });
  });
});


// ---------- 9.7. Cài đặt âm thanh thông báo ----------

// Nếu người dùng đã bật âm thanh ở phiên trước, mở khóa AudioContext khi có tương tác đầu tiên
notifications.bindUserGestureUnlock(document);

getElement('sound-toggle').addEventListener('change', async event => {
  const enabled = event.target.checked;
  const { saved } = notifications.setEnabled(enabled);
  const supported = notifications.isSupported();
  const storageNote = saved ? '' : ' Không lưu được cài đặt do trình duyệt chặn bộ nhớ cục bộ.';

  if (!enabled) {
    view.updateSoundSettings({
      enabled: false,
      supported,
      feedback: `Đã tắt âm thanh cảnh báo.${storageNote}`,
      isError: !saved,
    });
    return;
  }

  // Người dùng chủ động bật -> mở khóa AudioContext ngay trong thao tác người dùng
  const unlockResult = await notifications.unlock();
  if (unlockResult.reason === 'unsupported') {
    view.updateSoundSettings({
      enabled: true,
      supported: false,
      feedback: `Đã lưu bật âm thanh, nhưng trình duyệt không hỗ trợ Web Audio API. Cảnh báo trực quan và trình đọc màn hình vẫn hoạt động.${storageNote}`,
      isError: true,
    });
  } else if (!unlockResult.unlocked) {
    view.updateSoundSettings({
      enabled: true,
      supported: true,
      feedback: `Đã bật âm thanh cảnh báo. Nhấn "Kiểm tra âm thanh" để kích hoạt trên trình duyệt.${storageNote}`,
      isError: false,
    });
  } else {
    view.updateSoundSettings({
      enabled: true,
      supported: true,
      feedback: `Đã bật âm thanh cảnh báo. Âm thanh đã sẵn sàng.${storageNote}`,
      isError: false,
    });
  }
});

getElement('test-sound-button').addEventListener('click', async () => {
  const supported = notifications.isSupported();
  if (!notifications.isEnabled()) {
    view.updateSoundSettings({
      enabled: false,
      supported,
      feedback: 'Âm thanh cảnh báo đang tắt. Hãy bật công tắc "Bật âm thanh cảnh báo" trước khi kiểm tra.',
      isError: false,
    });
    return;
  }

  const result = await notifications.testSound();
  if (result.played) {
    view.updateSoundSettings({
      enabled: true,
      supported: true,
      feedback: 'Đã phát âm thanh kiểm tra (chỉ báo ngắn ở mức âm lượng vừa phải).',
      isError: false,
    });
  } else if (result.reason === 'unsupported') {
    view.updateSoundSettings({
      enabled: true,
      supported: false,
      feedback: 'Trình duyệt không hỗ trợ Web Audio API. Các cảnh báo trực quan và trình đọc màn hình vẫn hoạt động.',
      isError: true,
    });
  } else if (result.reason === 'cooldown') {
    view.updateSoundSettings({
      enabled: true,
      supported: true,
      feedback: 'Đang chống phát lặp. Vui lòng chờ giây lát rồi thử lại.',
      isError: false,
    });
  } else {
    view.updateSoundSettings({
      enabled: true,
      supported: true,
      feedback: 'Trình duyệt chưa cho phép phát âm thanh. Vui lòng nhấn lại nút Kiểm tra âm thanh.',
      isError: true,
    });
  }
});


/* ---------------------------------------------------------------------
 * 10. XỬ LÝ MẤT MẠNG / CÓ MẠNG LẠI
 * ------------------------------------------------------------------- */

// Mất mạng: dừng mọi yêu cầu đang chạy, giữ nguyên dữ liệu cũ và cảnh báo mức cao
window.addEventListener('offline', () => {
  stopActiveRequests();
  showOffline(state.bundle ? OFFLINE_WITH_CACHE_MSG : OFFLINE_NO_CACHE_MSG);
});

// Có mạng lại: thông báo trực quan/screen reader và tự động tải lại địa điểm gần nhất
window.addEventListener('online', () => {
  notifications.notify('online');
  view.updateConnectionStatus('reconnecting');
  loadLocation(state.retryLocation, {
    initialNotice: RECONNECTING_MSG,
    initialLabel: 'Đã kết nối lại',
    initialIcon: 'wifi',
  });
});


/* ---------------------------------------------------------------------
 * 11. KHỞI ĐỘNG ỨNG DỤNG
 * ------------------------------------------------------------------- */

// ---------- 11.1. Hai bộ hẹn giờ chạy ngầm ----------

// Tự làm mới dữ liệu theo chu kỳ (API.refreshInterval, mặc định 10 phút)
// Chỉ làm mới khi: trang đang hiển thị + có mạng + không có lần tải nào đang chạy + đã có dữ liệu
setInterval(() => {
  const pageIsVisible = !document.hidden;
  const noRequestRunning = !state.loadCtrl;

  if (pageIsVisible && navigator.onLine && noRequestRunning && state.bundle) {
    loadLocation(state.bundle.location);
  }
}, API.refreshInterval);

// Cập nhật đồng hồ giờ địa phương của thành phố đang xem (mỗi phút)
setInterval(() => {
  const pageIsVisible = !document.hidden;

  if (pageIsVisible && state.bundle) {
    view.updateClock(state.bundle.weather.timezone);
  }
}, CLOCK_UPDATE_INTERVAL_MS);

// ---------- 11.2. Dựng giao diện ban đầu ----------

view.renderQuickCities(QUICK_LOCATIONS); // Vẽ danh sách thành phố gợi ý
view.updateUnitButtons(state.unit);      // Hiển thị đúng đơn vị đã lưu
view.updateSoundSettings({
  enabled: notifications.isEnabled(),
  supported: notifications.isSupported(),
  feedback: notifications.isSupported()
    ? ''
    : 'Trình duyệt không hỗ trợ Web Audio API. Cảnh báo trực quan và trình đọc màn hình vẫn hoạt động.',
});

// Nếu lần trước đã lưu dữ liệu thì hiển thị ngay (đánh dấu là bản đã lưu)
// để người dùng không phải nhìn màn hình trống trong lúc chờ tải
const cachedBundle = readCache();
if (cachedBundle) {
  state.bundle = cachedBundle;
  state.isCached = true;
  state.retryLocation = cachedBundle.location;
  renderAll();
}

// ---------- 11.3. Tải dữ liệu mới ----------
// Ưu tiên địa điểm đã xem lần trước, nếu chưa có thì dùng địa điểm mặc định
loadLocation(cachedBundle?.location ?? DEFAULT_LOCATION);