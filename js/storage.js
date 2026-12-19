// Lưu và đọc dữ liệu từ localStorage (an toàn kể cả khi trình duyệt chặn lưu trữ)
import { API } from './config.js';
import { isNumber, isValidTimezone, validLocation } from './model.js';

const CACHE_KEY = 'weather-air:cache:v1';
const UNIT_KEY = 'weather-air:unit:v1';

export function saveCache(bundle) {
  try {
    const airError = bundle.airError ? { message: bundle.airError.message } : null;
    localStorage.setItem(CACHE_KEY, JSON.stringify({ ...bundle, airError }));
    return true;
  } catch { return false; }
}

export function readCache(now = Date.now()) {
  try {
    const bundle = JSON.parse(localStorage.getItem(CACHE_KEY));
    if (!bundle || !validLocation(bundle.location) || !isNumber(bundle.fetchedAt)) return null;
    const age = now - bundle.fetchedAt;
    if (age < -60000 || age > API.maxCacheAge) return null;
    const { weather } = bundle;
    if (!isNumber(weather?.current?.time) || !isValidTimezone(weather.timezone)) return null;
    if (!Array.isArray(weather.hourly) || weather.hourly.length !== 24 || !weather.hourly.every(h => isNumber(h?.time))) return null;
    if (!Array.isArray(weather.daily) || weather.daily.length < 5 || !weather.daily.every(d => isNumber(d?.time))) return null;
    return bundle;
  } catch { return null; }
}

export function readUnit() {
  try { return localStorage.getItem(UNIT_KEY) === 'F' ? 'F' : 'C'; }
  catch { return 'C'; }
}

export function saveUnit(unit) {
  try { localStorage.setItem(UNIT_KEY, unit); } catch {}
}
