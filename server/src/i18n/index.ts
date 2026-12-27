import { ru } from './ru.js';

export type Dictionary = typeof ru;
export type Locale = 'ru';

export const DEFAULT_LOCALE: Locale = 'ru';

const dictionaries: Record<Locale, Dictionary> = {
  ru,
};

export function getDictionary(locale: Locale = DEFAULT_LOCALE): Dictionary {
  return dictionaries[locale];
}
