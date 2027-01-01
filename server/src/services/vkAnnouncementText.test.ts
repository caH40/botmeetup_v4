import { describe, expect, it } from 'vitest';

import { buildVkAnnouncementText } from './vkAnnouncementText.js';

const baseInput = {
  activityType: 'run',
  startAt: new Date('2026-08-15T06:00:00.000Z'),
  timezone: 'Europe/Moscow',
  description: 'Лёгкий темп по набережной',
  distance: '10 км',
  speed: '6:00 мин/км',
  leader: '@runner',
  cancelled: false,
  startPlace: { name: 'Набережная', description: 'У фонтана' },
  trackUrl: 'https://meetup.example/track/abc',
};

describe('buildVkAnnouncementText', () => {
  it('собирает текст объявления без Telegram-разметки', () => {
    const text = buildVkAnnouncementText(baseInput);

    expect(text).toContain('Лёгкий темп по набережной');
    expect(text).toContain('Тип активности: Бег');
    expect(text).toContain('Место старта: У фонтана Набережная');
    expect(text).toContain('Дистанция: 10 км');
    expect(text).toContain('Темп: 6:00 мин/км');
    expect(text).toContain('Организатор: @runner');
    expect(text).toContain('https://meetup.example/track/abc');
    expect(text).not.toContain('<b>');
    expect(text).not.toContain('Осталось до старта');
    expect(text).not.toContain('Количество участников');
  });

  it('добавляет подходящую пометку об отмене', () => {
    expect(
      buildVkAnnouncementText({ ...baseInput, cancelled: true })
    ).toContain('Данный забег отменён');

    expect(
      buildVkAnnouncementText({
        ...baseInput,
        activityType: 'road',
        cancelled: true,
      })
    ).toContain('Данный заезд отменён');
  });
});
