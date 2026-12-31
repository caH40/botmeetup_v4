export const ui = {
  common: {
    loading: 'Загрузка…',
    saving: 'Сохранение…',
    back: 'Назад',
  },
  map: {
    titleStart: 'Выбор места старта',
    titleWeather: 'Выбор места контроля погоды',
    mapLoading: 'Загрузка карты…',
    mapError:
      'Не удалось загрузить карту. Проверьте ключ JavaScript API и ограничение HTTP Referer.',
    geolocation: 'Моё местоположение',
    address: 'Адрес',
    addressPrompt: 'Нажмите на карту, чтобы выбрать точку.',
    addressLoading: 'Определяем адрес…',
    submit: 'Отправить локацию',
    saving: 'Сохраняем…',
    saved: 'Локация сохранена.',
    invalidLink: 'Некорректная ссылка. Откройте выбор места из бота заново.',
    geolocationUnavailable: 'Геолокация недоступна в этом браузере.',
    geolocationFailed: 'Не удалось получить ваше местоположение.',
  },
  settings: {
    title: 'Настройки сообщества',
    communitiesTitle: 'Мои сообщества',
    noCommunities: 'У вас нет подключённых сообществ.',
    cityNotSet: 'Город не указан',
    basicSection: 'Основное',
    keysSection: 'Ключи',
    activityTypesSection: 'Типы активностей в канале',
    activityTypesHint:
      'Отметьте один или несколько типов — в /rideon будут доступны только они. Если выбран один тип, он подставится автоматически.',
    activityTypes: {
      road: 'Шоссе',
      mtb: 'МТБ',
      gravel: 'Гревел',
      run: 'Бег',
      hiking: 'Хайкинг',
    },
    activityTypesNeedOne: 'Выберите хотя бы один тип активности.',
    saveActivityTypes: 'Сохранить типы',
    city: 'Город',
    cityPlaceholder: 'Например, Пятигорск',
    find: 'Найти',
    searching: 'Ищем…',
    cityNotFound: 'Город не найден.',
    cityTooShort: 'Введите минимум 2 символа.',
    selectedCity: (name: string): string => `Будет сохранён: ${name}`,
    timezone: 'Часовой пояс',
    timezoneNotSelected: 'Не выбран',
    currentCity: 'Текущий город',
    saveBasic: 'Сохранить основное',
    saved: 'Сохранено.',
    noBasic: 'Нечего сохранять: выберите город или таймзону.',
    keysHint: 'Ключи сообщества. Пустое поле означает «не менять».',
    keyPlaceholder: 'Оставьте пустым, чтобы не менять',
    keyLabels: {
      yandexMapsApiKey: 'JavaScript API v3 (Яндекс Карты)',
      yandexGeocoderApiKey: 'API Геокодера (Яндекс)',
      openWeatherApiKey: 'OpenWeatherMap (One Call API)',
    },
    keyHints: {
      yandexMapsApiKey:
        'Ключ JavaScript API v3 с ограничением HTTP Referer на домен мини-приложения.',
      yandexGeocoderApiKey:
        'Ключ API Геокодера. Можно указать тот же ключ, что и для карты, если он даёт доступ к обоим API и в HTTP Referer указан домен приложения.',
      openWeatherApiKey:
        'Ключ OpenWeatherMap. С подпиской One Call — прогноз на 12 дней; без неё доступен бесплатный API 2.5 (5 дней).',
    },
    keyStatus: {
      own: 'свой ключ',
      fallback: 'общий ключ',
      missing: 'не задан',
    },
    saveKeys: 'Сохранить ключи',
    noKeys: 'Введите хотя бы один ключ.',
    sharedQuotaHint: (
      openWeather: number,
      geocoder: number,
      maps: number
    ): string =>
      `Если своих ключей нет, действуют общие с суточными лимитами: погода — ${openWeather}, геокодер — ${geocoder}, карты — ${maps}.`,
    sharedKeysUnavailable:
      'Общие ключи недоступны — добавьте собственные ключи в настройках.',
    cannotCreate:
      'Для создания объявлений нужны город, ключ JavaScript API и ключ API Геокодера.',
    canCreate: 'Создание объявлений доступно.',
    weatherUnavailable:
      'Погода недоступна: не задан ключ OpenWeatherMap с подпиской One Call API.',
    weatherAvailable: 'Погода доступна (12 дней с One Call, иначе 5 дней).',
  },
  auth: {
    noInitData: 'Откройте это приложение из Telegram-бота.',
  },
  track: {
    title: 'Маршрут',
    loading: 'Загрузка маршрута…',
    notFound: 'Трек не найден.',
    distance: 'Дистанция',
    elevation: 'Набор высоты',
    avgGrade: 'Средний градиент',
    maxGrade: 'Максимальный градиент',
    lowestElevation: 'Минимальная высота',
    highestElevation: 'Максимальная высота',
    download: 'Скачать GPX',
  },
} as const;
