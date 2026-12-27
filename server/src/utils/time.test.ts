import { describe, expect, it } from 'vitest';

import {
  buildStartAt,
  formatTimeLeft,
  getDateOptions,
  getTimeOptions,
  toLocalDate,
  toLocalTime,
} from './time.js';

const NOW = new Date('2026-01-01T12:00:00.000Z');

describe('time', () => {
  it('строит окно дат в таймзоне сообщества', () => {
    const options = getDateOptions(NOW, 'Europe/Moscow');

    expect(options).toHaveLength(12);
    expect(options[0]?.date).toBe('2026-01-01');
    expect(options[11]?.date).toBe('2026-01-12');
    expect(options[0]?.label).toContain('01.01.2026');
  });

  it('строит сетку времени 5:00–19:30 с шагом 30 минут', () => {
    const options = getTimeOptions();

    expect(options[0]).toBe('5:00');
    expect(options[1]).toBe('5:30');
    expect(options.at(-1)).toBe('19:30');
    expect(options).toHaveLength(30);
  });

  it('переводит локальное время старта в UTC', () => {
    expect(buildStartAt('2026-01-02', '5:30', 'Europe/Moscow').toISOString()).toBe(
      '2026-01-02T02:30:00.000Z'
    );
  });

  it('считает время до старта', () => {
    expect(formatTimeLeft(new Date('2026-01-01T14:15:00.000Z'), NOW)).toBe('2ч, 15мин');
  });

  it('сообщает о прошедшем старте', () => {
    expect(formatTimeLeft(new Date('2026-01-01T11:00:00.000Z'), NOW)).toBe(
      'СТАРТ УЖЕ БЫЛ!!!'
    );
  });

  it('форматирует дату и время в таймзоне сообщества', () => {
    const date = new Date('2026-01-01T22:30:00.000Z');

    expect(toLocalDate(date, 'Europe/Moscow')).toBe('2026-01-02');
    expect(toLocalTime(date, 'Europe/Moscow')).toBe('1:30');
  });
});
