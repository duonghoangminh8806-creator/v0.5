// Vẽ biểu đồ nhiệt độ và độ ẩm 24 giờ (tái sử dụng 1 biểu đồ duy nhất)
import { localTime, temperature } from './model.js';

const numFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const TOOLTIP_FMT = { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' };
let chart = null;
let latestWeather = null;

function showFallback(placeholder, message) {
  placeholder.hidden = false;
  placeholder.textContent = message;
  document.querySelector('.hourly-table').open = true;
  return false;
}

export function renderChart(weather, unit, metric = 'both') {
  const placeholder = document.getElementById('chart-placeholder');
  if (typeof globalThis.Chart !== 'function') {
    return showFallback(placeholder, 'Không tải được Chart.js. Bạn có thể xem đầy đủ dữ liệu trong bảng bên dưới.');
  }

  latestWeather = weather;
  const noMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const labels = weather.hourly.map(h => localTime(h.time, weather.timezone, { hour: '2-digit', minute: '2-digit' }));
  const baseLine = { pointRadius: 0, pointHoverRadius: 5, pointHitRadius: 14, tension: 0.35, spanGaps: false };
  const datasets = [
    {
      ...baseLine, label: `Nhiệt độ (°${unit})`, yAxisID: 'temperature',
      data: weather.hourly.map(h => temperature(h.temperature, unit)),
      borderColor: '#3159d9', backgroundColor: '#3159d916', borderWidth: 2.5, fill: true, hidden: metric === 'humidity',
    },
    {
      ...baseLine, label: 'Độ ẩm (%)', yAxisID: 'humidity',
      data: weather.hourly.map(h => h.humidity),
      borderColor: '#3d9a9a', backgroundColor: '#3d9a9a12', borderWidth: 2, borderDash: [5, 4], fill: false, hidden: metric === 'temperature',
    },
  ];

  const baseTicks = { color: '#68798e', padding: 10, font: { size: 10 } };
  const scales = {
    x: { grid: { display: false }, border: { display: false }, ticks: { color: '#64758b', maxTicksLimit: 8, maxRotation: 0, font: { size: 10 } } },
    temperature: {
      display: metric !== 'humidity', type: 'linear', position: 'left', border: { display: false },
      title: { display: true, text: `°${unit}`, color: '#3159d9', font: { size: 10 } },
      grid: { color: '#e9edf4', drawTicks: false }, ticks: { ...baseTicks, maxTicksLimit: 5 },
    },
    humidity: {
      display: metric !== 'temperature', type: 'linear', position: 'right', min: 0, max: 100, border: { display: false },
      title: { display: true, text: '%', color: '#3d9a9a', font: { size: 10 } },
      grid: { drawOnChartArea: metric === 'humidity', color: '#e9edf4', drawTicks: false }, ticks: { ...baseTicks, stepSize: 25 },
    },
  };

  try {
    if (chart) {
      chart.data = { labels, datasets };
      chart.options.scales = scales;
      chart.update(noMotion ? 'none' : 'default');
    } else {
      chart = new globalThis.Chart(document.getElementById('hourly-chart'), {
        type: 'line', data: { labels, datasets },
        options: {
          responsive: true, maintainAspectRatio: false,
          animation: noMotion ? false : { duration: 350 },
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: '#172b48', padding: 12, cornerRadius: 10, displayColors: true,
              callbacks: {
                title: items => localTime(latestWeather.hourly[items[0].dataIndex].time, latestWeather.timezone, TOOLTIP_FMT),
                label: ctx => `${ctx.dataset.label}: ${ctx.parsed.y == null ? '—' : numFormat.format(ctx.parsed.y)}`,
              },
            },
          },
          scales,
        },
      });
    }
    placeholder.hidden = true;
    return true;
  } catch {
    chart?.destroy();
    chart = null;
    return showFallback(placeholder, 'Chưa thể vẽ biểu đồ. Bảng số liệu bên dưới vẫn có đầy đủ 24 giờ.');
  }
}
