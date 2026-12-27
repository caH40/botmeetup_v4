import axios from 'axios';
import { HttpsProxyAgent } from 'https-proxy-agent';

import { env } from '../config/env.js';
import { normalizeProxyUrl } from '../utils/proxy.js';

const ONE_CALL_CURRENT_URL = 'https://api.openweathermap.org/data/4.0/onecall/current';
const CURRENT_WEATHER_URL = 'https://api.openweathermap.org/data/2.5/weather';
const REQUEST_TIMEOUT_MS = 15_000;

const proxyUrl = normalizeProxyUrl(env.PROXY);
const proxyAgent = proxyUrl ? new HttpsProxyAgent(proxyUrl) : undefined;

const DEFAULT_POINT = { lat: 44.051, lon: 43.064 };

export type OpenWeatherKeyCheck = {
  oneCall: boolean;
};

function requestWeather(url: string, apiKey: string, point: { lat: number; lon: number }) {
  return axios.get(url, {
    params: {
      lat: point.lat,
      lon: point.lon,
      units: 'metric',
      lang: 'ru',
      appid: apiKey,
    },
    timeout: REQUEST_TIMEOUT_MS,
    ...(proxyAgent ? { httpAgent: proxyAgent, httpsAgent: proxyAgent } : {}),
  });
}

/**
 * Проверка ключа OpenWeatherMap.
 *
 * Сначала пробуем One Call 4.0 (он даёт прогноз на нужную дату в пределах окна
 * записи). Если подписки One Call нет, проверяем бесплатный API 2.5 — такой ключ
 * тоже принимаем: прогноз по нему доступен только на 5 дней вперёд.
 */
export async function checkOpenWeatherKey(
  apiKey: string,
  point: { lat: number; lon: number } = DEFAULT_POINT
): Promise<OpenWeatherKeyCheck> {
  try {
    await requestWeather(ONE_CALL_CURRENT_URL, apiKey, point);

    return { oneCall: true };
  } catch (oneCallError) {
    if (axios.isAxiosError(oneCallError)) {
      const status = oneCallError.response?.status;

      if (status === 429) {
        throw new Error('Превышен лимит запросов OpenWeatherMap', {
          cause: oneCallError,
        });
      }

      if (status !== 401 && status !== 403) {
        throw new Error('Не удалось проверить ключ OpenWeatherMap', {
          cause: oneCallError,
        });
      }
    } else {
      throw new Error('Не удалось проверить ключ OpenWeatherMap', {
        cause: oneCallError,
      });
    }

    try {
      await requestWeather(CURRENT_WEATHER_URL, apiKey, point);

      return { oneCall: false };
    } catch (fallbackError) {
      if (axios.isAxiosError(fallbackError)) {
        const status = fallbackError.response?.status;

        if (status === 429) {
          throw new Error('Превышен лимит запросов OpenWeatherMap', {
            cause: fallbackError,
          });
        }

        if (status === 401 || status === 403) {
          throw new Error('Ключ OpenWeatherMap недействителен', {
            cause: fallbackError,
          });
        }
      }

      throw new Error('Не удалось проверить ключ OpenWeatherMap', {
        cause: fallbackError,
      });
    }
  }
}
