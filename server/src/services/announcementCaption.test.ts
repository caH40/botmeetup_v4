import { DateTime } from 'luxon';
import { describe, expect, it } from 'vitest';

import {
  buildAnnouncementCaption,
  formatWeatherInline,
  getWeatherPlaceLabel,
} from './announcementCaption.js';

const startPlace = {
  name: 'Пятигорск',
  description: 'Парк «Цветник»',
  coords: { lat: 44.039, lon: 43.061 },
};

const weatherPlace = {
  name: 'Пятигорск',
  description: 'Гора Машук',
  coords: { lat: 44.051, lon: 43.064 },
};

const startAt = DateTime.fromISO('2030-07-15T09:00', {
  zone: 'Europe/Moscow',
}).toJSDate();

describe('buildAnnouncementCaption', () => {
  it('собирает подпись с местами, погодой, организатором и количеством участников', () => {
    const caption = buildAnnouncementCaption({
      activityType: 'road',
      startAt,
      timezone: 'Europe/Moscow',
      description: 'Лёгкая покатушка',
      distance: '60км',
      speed: '25км/ч',
      startPlace,
      weatherPlace,
      leader: '@leader',
      pollQuantity: 3,
      weather: {
        tempDay: 18,
        tempMin: 12,
        tempMax: 21,
        humidity: 65,
        windSpeed: 4,
        pop: 0.2,
        description: 'облачно',
      },
      now: new Date('2030-07-14T09:00:00+03:00'),
    });

    expect(caption).toContain('Лёгкая покатушка');
    expect(caption).toContain('Тип активности:</b> Шоссе;');
    expect(caption).toContain('15.07.2030');
    expect(caption).toContain('Время старта:</b> 9:00;');
    expect(caption).toContain('Дистанция:</b> 60км;');
    expect(caption).toContain('Скорость:</b> 25км/ч;');
    expect(caption).toContain('https://yandex.ru/maps/?pt=43.061,44.039&z=16&l=map');
    expect(caption).toContain('Парк «Цветник» Пятигорск');
    expect(caption).toContain('Погода');
    expect(caption).toContain(">Пятигорск</a>):</b>");
    expect(caption).not.toContain('Гора Машук');
    expect(caption).toContain('облачно, +18°C (от +12°C до +21°C), ветер 4 м/с');
    expect(caption).toContain('влажность 65%');
    expect(caption).toContain('осадки 20%');
    expect(caption).toContain('Организатор:</b> @leader;');
    expect(caption).toContain('Количество участников:</b> 3');
  });

  it('показывает тип активности и темп для бега', () => {
    const caption = buildAnnouncementCaption({
      activityType: 'run',
      startAt,
      timezone: 'Europe/Moscow',
      description: 'Утренняя пробежка',
      distance: '42,2км',
      speed: '5:30/км',
      startPlace,
      weatherPlace,
      leader: '@leader',
      pollQuantity: 0,
    });

    expect(caption).toContain('Тип активности:</b> Бег;');
    expect(caption).toContain('Дистанция:</b> 42,2км;');
    expect(caption).toContain('Темп:</b> 5:30/км;');
  });

  it.each([
    ['road', '❗️❗️❗️Данный заезд отменён!'],
    ['mtb', '❗️❗️❗️Данный заезд отменён!'],
    ['gravel', '❗️❗️❗️Данный заезд отменён!'],
    ['run', '❗️❗️❗️Данный забег отменён!'],
    ['hiking', '❗️❗️❗️Данный хайкинг отменён!'],
  ] as const)('добавляет пометку об отмене для типа %s', (activityType, banner) => {
    const caption = buildAnnouncementCaption({
      activityType,
      startAt,
      timezone: 'Europe/Moscow',
      description: 'Покатушка',
      distance: '60км',
      speed: '25км/ч',
      startPlace,
      weatherPlace,
      leader: '@leader',
      pollQuantity: 0,
      cancelled: true,
    });

    expect(caption.startsWith(`<b>${banner}</b>\n\n`)).toBe(true);
  });

  it('экранирует HTML в пользовательском описании', () => {
    const caption = buildAnnouncementCaption({
      startAt,
      timezone: 'Europe/Moscow',
      description: '<b>ломаем</b> разметку & всё',
      distance: '60км',
      speed: '25км/ч',
      startPlace,
      weatherPlace,
      leader: '@leader',
      pollQuantity: 0,
    });

    expect(caption).toContain('&lt;b&gt;ломаем&lt;/b&gt; разметку &amp; всё');
    expect(caption).not.toContain('<b>ломаем</b>');
  });

  it('не добавляет блок погоды, если прогноза нет', () => {
    const caption = buildAnnouncementCaption({
      startAt,
      timezone: 'Europe/Moscow',
      description: null,
      distance: '60км',
      speed: '25км/ч',
      startPlace,
      weatherPlace,
      leader: '@leader',
      pollQuantity: 0,
      weather: null,
    });

    expect(caption).not.toContain('Погода (');
    expect(caption).toContain('Детали мероприятия:');
  });
});

describe('formatWeatherInline', () => {
  it('не выводит переданные нулевые значения как отсутствие данных', () => {
    expect(
      formatWeatherInline({
        tempDay: 0,
        tempMin: 0,
        tempMax: 0,
        humidity: 0,
        windSpeed: 0,
        pop: 0,
        description: null,
      })
    ).toBe('+0°C (от +0°C до +0°C), ветер 0 м/с, влажность 0%, осадки 0%');
  });
});

describe('getWeatherPlaceLabel', () => {
  it('возвращает «Место», если название населённого пункта не задано', () => {
    expect(getWeatherPlaceLabel({ name: '   ' })).toBe('Место');
  });
});
