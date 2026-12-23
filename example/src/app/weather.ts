export type Weather = 'clear' | 'clouds' | 'rain' | 'storm' | 'snow' | 'fog';
export type Language = 'ru' | 'en';
export interface City {
  ru: string;
  en: string;
  lat: number;
  lon: number;
  zone: string;
}
export interface Observation {
  temp: number;
  feels: number;
  wind: number;
  humidity: number;
  zone: string;
  weather: Weather;
  night: boolean;
  stamp: number;
}

export const places: City[] = [
  { ru: 'Санкт-Петербург', en: 'Saint Petersburg', lat: 59.94, lon: 30.32, zone: 'Europe/Moscow' },
  { ru: 'Москва', en: 'Moscow', lat: 55.75, lon: 37.62, zone: 'Europe/Moscow' },
  { ru: 'Сочи', en: 'Sochi', lat: 43.6, lon: 39.73, zone: 'Europe/Moscow' },
  { ru: 'Рейкьявик', en: 'Reykjavík', lat: 64.15, lon: -21.94, zone: 'Atlantic/Reykjavik' },
  { ru: 'Токио', en: 'Tokyo', lat: 35.69, lon: 139.69, zone: 'Asia/Tokyo' },
  { ru: 'Нью-Йорк', en: 'New York', lat: 40.71, lon: -74.01, zone: 'America/New_York' },
];

export function condition(code: number): Weather {
  if ([0, 1].includes(code)) return 'clear';
  if ([2, 3].includes(code)) return 'clouds';
  if ([45, 48].includes(code)) return 'fog';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'snow';
  if ([95, 96, 99].includes(code)) return 'storm';
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return 'rain';
  throw Error('Unsupported weather code');
}

function validZone(zone: string) {
  if (!zone) throw Error('Missing timezone');
  new Intl.DateTimeFormat('en', { timeZone: zone });
  return zone;
}

async function request(url: URL, signal: AbortSignal) {
  const res = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!res.ok) throw Error('Weather service unavailable');
  return res.json();
}

export async function observation(city: City, signal: AbortSignal): Promise<Observation> {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.search = new URLSearchParams({
    latitude: city.lat.toFixed(2),
    longitude: city.lon.toFixed(2),
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day',
    timeformat: 'unixtime',
    wind_speed_unit: 'ms',
    timezone: 'auto',
  }).toString();
  const data = await request(url, signal);
  const c = data.current;
  if (
    !c ||
    ![c.temperature_2m, c.apparent_temperature, c.relative_humidity_2m, c.wind_speed_10m, c.time].every(
      Number.isFinite,
    ) ||
    ![0, 1].includes(c.is_day)
  )
    throw Error('Incomplete observation');
  return {
    temp: Math.round(c.temperature_2m),
    feels: Math.round(c.apparent_temperature),
    wind: Math.round(c.wind_speed_10m),
    humidity: c.relative_humidity_2m,
    zone: validZone(data.timezone),
    weather: condition(c.weather_code),
    night: !c.is_day,
    stamp: c.time * 1000,
  };
}

export async function findCities(query: string, language: Language, signal: AbortSignal): Promise<City[]> {
  const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
  url.search = new URLSearchParams({ name: query, language, count: '6' }).toString();
  const data = await request(url, signal);
  return (data.results ?? [])
    .filter((c: any) => Number.isFinite(c.latitude) && Number.isFinite(c.longitude) && c.timezone && c.name)
    .map((c: any) => ({
      ru: c.name,
      en: c.name,
      zone: validZone(c.timezone),
      lat: c.latitude,
      lon: c.longitude,
      detail: [c.admin1, c.country].filter(Boolean).join(', '),
    }));
}
