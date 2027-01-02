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
    vkSection: 'Публикация в VK',
    vkHint:
      'Можно подключить несколько VK-сообществ. Новые объявления, изменения, отмена и удаление будут автоматически повторяться на их стенах. В записи будут ссылка на точку старта и погода на момент сохранения. Если у объявления есть трек, к записи добавятся карта и GPX-файл. Обновления по таймеру в VK не отправляются. Уже опубликованные до подключения объявления не копируются; выключение синхронизации не удаляет созданные записи VK.',
    vkNotConfigured:
      'VK-интеграция не настроена на сервере. Добавьте параметры приложения VK ID в окружение.',
    vkNotConnected: 'VK-сообщества ещё не подключены.',
    vkConnectedGroup: 'Подключённые сообщества VK',
    vkEnabled: 'Синхронизация включена',
    vkDisabled: 'Синхронизация выключена',
    vkNeedsReconnect: 'Требуется переподключить VK.',
    vkLastError: (message: string): string => `Последняя ошибка VK: ${message}`,
    vkEnableLabel: 'Публиковать новые и изменённые объявления в VK',
    vkGroupLabel: 'Ссылка или ID сообщества VK',
    vkGroupPlaceholder: 'https://vk.com/club12345678 или короткое имя',
    vkGroupHint:
      'Укажите сообщество, в котором вы администратор. Можно добавить несколько. Повторный ввод того же сообщества обновит его доступ. Нужны доступы VK «Стена», «Фотографии», «Документы» и «Сообщества»; право «Сообщества» используется для проверки администратора.',
    vkGroupRequired: 'Укажите ссылку или ID сообщества VK.',
    vkConnectButton: 'Подключить VK',
    vkAddButton: 'Подключить ещё VK-сообщество',
    vkDisconnectButton: 'Отсоединить',
    vkReconnectButton: 'Переподключить VK',
    vkDisconnectConfirm: (name: string): string =>
      `Отсоединить сообщество «${name}» от синхронизации? Уже опубликованные в VK записи останутся.`,
    vkCheckStatus: 'Проверить статус',
    vkOpening: 'Подготавливаем переход в VK…',
    vkOpenHint:
      'Откроется страница VK ID. Войдите под администратором сообщества и подтвердите доступ, затем вернитесь сюда и нажмите «Проверить статус».',
    telegramSection: 'Публикация в Telegram',
    telegramHint:
      'Бот должен быть администратором в выбранном канале или группе. Новые объявления, правки, отмена, удаление и обновления подписи будут повторяться в подключённых чатах. В подписи будет ссылка на первоисточник. Опросы, погода и сообщения с треком пока не копируются. Уже опубликованные до подключения объявления не копируются.',
    telegramNotConfigured:
      'Telegram-репосты сейчас недоступны: бот не настроен на сервере.',
    telegramNotConnected: 'Telegram-каналы и группы ещё не подключены.',
    telegramConnected: 'Подключённые Telegram-каналы и группы',
    telegramChannel: 'Канал',
    telegramGroup: 'Группа',
    telegramEnableLabel: 'Публиковать новые и изменённые объявления в Telegram',
    telegramLastError: (message: string): string =>
      `Последняя ошибка Telegram: ${message}`,
    telegramDisconnectConfirm: (name: string): string =>
      `Отключить репосты в «${name}»? Уже опубликованные сообщения останутся.`,
    telegramAddChannelButton: 'Добавить канал',
    telegramAddGroupButton: 'Добавить группу',
    telegramRequestSending: 'Отправляем запрос в чат с ботом…',
    telegramRequestSent:
      'Бот отправил в личный чат кнопку выбора чата. Перейдите в чат с ботом, нажмите её и выберите канал или группу, затем нажмите «Проверить статус».',
    repostErrorNotificationsSection: 'Уведомления об ошибках',
    repostErrorNotificationsLabel:
      'Отправлять ошибки репостов в чат с ботом',
    repostErrorNotificationsHint:
      'Бот пришлёт владельцу сообщества сообщение в личный чат, если публикацию или обновление репоста в VK или Telegram не удалось выполнить. При включении отправятся уже возникшие ошибки. Одинаковые ошибки не дублируются, пока направление не восстановится.',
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
  reposts: {
    title: 'Репосты в соцсети',
    intro:
      'Здесь настраивается автоматическая публикация объявлений выбранного Telegram-канала в другие площадки. Основные настройки сообщества остались в /settings.',
    noDestinations: 'Направления репостов ещё не подключены.',
    destinationsCount: (count: number): string =>
      `Подключено направлений: ${count}`,
  },
  auth: {
    noInitData: 'Откройте это приложение из Telegram-бота.',
  },
  track: {
    title: 'Маршрут',
    loading: 'Загрузка маршрута…',
    notFound: 'Трек не найден.',
    elevationProfile: 'Профиль высоты',
    elevationHint:
      'Ведите курсором или пальцем по графику — точка на карте следует за маршрутом.',
    elevationProfileAria: 'Профиль высоты маршрута',
    noElevationData: 'В GPX-файле нет данных высоты.',
    statsTitle: 'Данные трека',
    mapLabel: 'Карта маршрута',
    distance: 'Дистанция',
    altitude: 'Высота',
    elevation: 'Набор высоты',
    avgGrade: 'Средний градиент',
    maxGrade: 'Максимальный градиент',
    lowestElevation: 'Минимальная высота',
    highestElevation: 'Максимальная высота',
    download: 'Скачать GPX',
  },
} as const;
