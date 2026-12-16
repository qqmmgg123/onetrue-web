/** Open-Meteo：按城市取天气。自动定位城市，或手动选城；失败默认上海。 */

export const WEATHER_CITY_AUTO = "";
export const DEFAULT_WEATHER_CITY = "上海";
export const WEATHER_CITY_PREF_KEY = "tihu_weather_city";

export const WEATHER_CITIES = [
  "北京",
  "上海",
  "广州",
  "深圳",
  "杭州",
  "南京",
  "苏州",
  "成都",
  "重庆",
  "武汉",
  "西安",
  "长沙",
  "郑州",
  "天津",
  "青岛",
  "厦门",
  "合肥",
  "福州",
  "济南",
  "宁波",
  "南昌",
  "昆明",
  "大连",
  "无锡",
  "佛山",
];

const CITY_CENTERS = [
  ["北京", 39.9042, 116.4074],
  ["上海", 31.2304, 121.4737],
  ["广州", 23.1291, 113.2644],
  ["深圳", 22.5431, 114.0579],
  ["杭州", 30.2741, 120.1551],
  ["南京", 32.0603, 118.7969],
  ["苏州", 31.2989, 120.5853],
  ["成都", 30.5728, 104.0668],
  ["重庆", 29.563, 106.5516],
  ["武汉", 30.5928, 114.3055],
  ["西安", 34.3416, 108.9398],
  ["长沙", 28.2282, 112.9388],
  ["郑州", 34.7466, 113.6254],
  ["天津", 39.3434, 117.3616],
  ["青岛", 36.0671, 120.3826],
  ["厦门", 24.4798, 118.0894],
  ["合肥", 31.8206, 117.2272],
  ["福州", 26.0745, 119.2965],
  ["济南", 36.6512, 117.1201],
  ["宁波", 29.8683, 121.544],
  ["南昌", 28.682, 115.8579],
  ["昆明", 25.0389, 102.7183],
  ["大连", 38.914, 121.6147],
  ["无锡", 31.4912, 120.3119],
  ["佛山", 23.0215, 113.1214],
  ["东莞", 23.0207, 113.7518],
  ["沈阳", 41.8057, 123.4315],
  ["哈尔滨", 45.8038, 126.5349],
  ["石家庄", 38.0428, 114.5149],
  ["太原", 37.8706, 112.5489],
];

export const DEFAULT_WEATHER_PLACE = {
  label: DEFAULT_WEATHER_CITY,
  latitude: 31.2304,
  longitude: 121.4737,
  isDefault: true,
};

let _cache = null;
let _cacheAt = 0;
let _cacheCityKey = "";
const CACHE_TTL_MS = 30 * 60 * 1000;

export function clearWeatherCache() {
  _cache = null;
  _cacheAt = 0;
  _cacheCityKey = "";
}

export function getPreferredWeatherCity() {
  try {
    if (typeof localStorage === "undefined") return WEATHER_CITY_AUTO;
    return String(localStorage.getItem(WEATHER_CITY_PREF_KEY) || "").trim();
  } catch (_) {
    return WEATHER_CITY_AUTO;
  }
}

/** 空 = 自动定位城市 */
export function setPreferredWeatherCity(city) {
  try {
    if (typeof localStorage === "undefined") return;
    const v = String(city || "").trim();
    if (!v) localStorage.removeItem(WEATHER_CITY_PREF_KEY);
    else localStorage.setItem(WEATHER_CITY_PREF_KEY, v);
  } catch (_) {}
  clearWeatherCache();
}

export function weatherCodeLabel(code) {
  const c = Number(code);
  if (c === 0) return "晴";
  if (c === 1) return "晴间多云";
  if (c === 2) return "多云";
  if (c === 3) return "阴";
  if (c === 45 || c === 48) return "雾";
  if (c >= 51 && c <= 57) return "毛毛雨";
  if (c >= 61 && c <= 67) return "雨";
  if (c >= 71 && c <= 77) return "雪";
  if (c >= 80 && c <= 82) return "阵雨";
  if (c === 85 || c === 86) return "阵雪";
  if (c >= 95 && c <= 99) return "雷雨";
  return "天气";
}

export function normalizeWeatherCityName(raw) {
  let s = String(raw || "").trim();
  for (const suffix of [
    "特别行政区",
    "自治区",
    "壮族自治区",
    "回族自治区",
    "维吾尔自治区",
    "市",
    "地区",
  ]) {
    if (s.endsWith(suffix) && s.length > suffix.length) {
      s = s.slice(0, -suffix.length);
      break;
    }
  }
  if (s.endsWith("省") && s.length <= 4) s = s.slice(0, -1);
  return s;
}

function centerOf(city) {
  const n = normalizeWeatherCityName(city);
  return CITY_CENTERS.find(([name]) => name === n) || null;
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const r = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(a));
}

function nearestCity(lat, lng, maxKm = 150) {
  let best = null;
  let bestKm = maxKm;
  for (const [name, clat, clng] of CITY_CENTERS) {
    const d = haversineKm(lat, lng, clat, clng);
    if (d < bestKm) {
      bestKm = d;
      best = name;
    }
  }
  return best;
}

function readGeoPosition(timeoutMs = 6000) {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      resolve(null);
      return;
    }
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      resolve(v);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    try {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          clearTimeout(timer);
          finish({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
          });
        },
        () => {
          clearTimeout(timer);
          finish(null);
        },
        {
          enableHighAccuracy: false,
          maximumAge: 10 * 60 * 1000,
          timeout: timeoutMs,
        },
      );
    } catch (_) {
      clearTimeout(timer);
      finish(null);
    }
  });
}

/** 城市名 → 坐标 */
export async function placeFromCityName(city) {
  const name = normalizeWeatherCityName(city);
  if (!name) return null;
  const hit = centerOf(name);
  if (hit) {
    return { label: hit[0], latitude: hit[1], longitude: hit[2], isDefault: false };
  }
  try {
    const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
    url.searchParams.set("name", name);
    url.searchParams.set("count", "1");
    url.searchParams.set("language", "zh");
    url.searchParams.set("countryCode", "CN");
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    const res = await fetch(url.toString(), { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    const first = data?.results?.[0];
    if (
      !first ||
      typeof first.latitude !== "number" ||
      typeof first.longitude !== "number"
    ) {
      return null;
    }
    const label = normalizeWeatherCityName(first.name || name) || name;
    return {
      label,
      latitude: first.latitude,
      longitude: first.longitude,
      isDefault: false,
    };
  } catch (_) {
    return null;
  }
}

export async function locateCityName() {
  const pos = await readGeoPosition();
  if (!pos) return null;
  return nearestCity(pos.latitude, pos.longitude);
}

/** 偏好城市 > 定位城市 > 上海 */
export async function resolveWeatherPlace() {
  const pref = getPreferredWeatherCity();
  if (pref) {
    const fixed = await placeFromCityName(pref);
    if (fixed) return fixed;
  }
  const located = await locateCityName();
  if (located) {
    const fromLocate = await placeFromCityName(located);
    if (fromLocate) return fromLocate;
  }
  return { ...DEFAULT_WEATHER_PLACE };
}

export function formatWeatherText(snap) {
  if (!snap) return "";
  const t = `${snap.condition} ${snap.temperatureC}°`;
  const label = String(snap.place?.label || "").trim();
  return label ? `${label} · ${t}` : t;
}

export async function fetchWeather({ place, force = false } = {}) {
  const now = Date.now();
  const p = place || (await resolveWeatherPlace());
  const cacheKey = String(p.label || "");
  if (
    !force &&
    _cache &&
    _cacheCityKey === cacheKey &&
    now - _cacheAt < CACHE_TTL_MS
  ) {
    return _cache;
  }

  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", Number(p.latitude).toFixed(4));
  url.searchParams.set("longitude", Number(p.longitude).toFixed(4));
  url.searchParams.set(
    "current",
    "temperature_2m,weather_code,apparent_temperature",
  );
  url.searchParams.set("timezone", "Asia/Shanghai");
  url.searchParams.set("forecast_days", "1");

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    const res = await fetch(url.toString(), { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return _cache;
    const data = await res.json();
    const current = data?.current;
    if (
      current == null ||
      typeof current.temperature_2m !== "number" ||
      typeof current.weather_code !== "number"
    ) {
      return _cache;
    }
    const snap = {
      place: p,
      condition: weatherCodeLabel(current.weather_code),
      temperatureC: Math.round(current.temperature_2m),
      apparentC:
        typeof current.apparent_temperature === "number"
          ? Math.round(current.apparent_temperature)
          : null,
    };
    snap.text = formatWeatherText(snap);
    _cache = snap;
    _cacheAt = now;
    _cacheCityKey = cacheKey;
    return snap;
  } catch (_) {
    return _cache;
  }
}
