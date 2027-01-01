export const ru = {
  bot: {
    start:
      'Привет! Я бот для анонсов велозаездов, пробежек и хайкинга.\n\n' +
      'Подключение канала — /addchannel.\n' +
      'Настройка города, таймзоны и ключей — /settings.\n' +
      'Репосты в соцсети — /repost.\n' +
      'Полный список команд — /help.',
    help:
      '🚴 /rideon — Создать объявление\n' +
      '❓ /help — Помощь\n' +
      '✏️ /edit — Мои объявления\n' +
      '🛡 /moderate — Модерация объявлений\n' +
      '📢 /addchannel — Подключить канал\n' +
      '🔁 /repost — Репосты в соцсети\n' +
      '⚙️ /settings — Настройки сообщества\n' +
      '🚀 /start — Запуск бота',
    helpGuideButton: '📖 Инструкция',
    unhandledError: 'Произошла ошибка. Попробуйте ещё раз.',
    addChannelPrompt:
      'Пришлите ссылку или @username канала либо перешлите любой пост из канала.\n\nВажно: бот должен быть администратором канала и привязанной группы, а вы — владельцем канала и привязанной группы и состоять в обеих площадках.',
    addChannelNotFound:
      'Не удалось найти канал. Проверьте ссылку/@username и попробуйте снова или перешлите пост из канала.',
    addChannelNotChannel: 'Это не канал. Нужен именно Telegram-канал.',
    addChannelNoGroup:
      'У канала нет привязанной группы-обсуждения. Сначала включите обсуждение в настройках канала.',
    addChannelBotNotAdmin:
      'Бот не является администратором канала или привязанной группы. Добавьте бота администратором и в канал, и в группу.',
    addChannelUserNotOwner:
      'Вы должны быть владельцем и канала, и привязанной группы и состоять в обеих площадках.',
    addChannelUserLeftChannel:
      'Вы не состоите в канале. Вступите в канал и повторите /addchannel.',
    addChannelUserLeftGroup:
      'Вы не состоите в привязанной группе. Вступите в группу и повторите /addchannel — на момент подключения нужно быть участником обеих площадок.',
    addChannelAlreadyRegistered: 'Этот канал уже подключён к боту.',
    addChannelGroupAlreadyRegistered:
      'Эта группа обсуждения уже привязана к другому каналу.',
    addChannelGroupUpdated: (title: string): string =>
      `Группа обсуждения для канала «${title}» обновлена. Остальные настройки сообщества сохранены.`,
    addChannelSuccess: (title: string): string =>
      `Канал «${title}» подключён. Настройте город, таймзону и ключи в мини-приложении. Без своих ключей доступны общие ключи с суточными лимитами.`,
    addChannelUnknownError: 'Не удалось подключить канал. Проверьте права и попробуйте ещё раз.',
    settingsNoCommunities:
      'У вас нет подключённых сообществ. Подключите канал командой /addchannel.',
    settingsHeader: 'Ваши сообщества:\n',
    settingsHint:
      '\n\nОткройте настройки, чтобы указать город, таймзону и ключи.\n\nРепосты в соцсети — /repost.',
    repostsHeader: 'Ваши сообщества:\n',
    repostsHint: '\n\nОткройте страницу репостов, чтобы настроить VK и Telegram.',
    repostTelegramChannelPrompt: (title: string): string =>
      `Добавление Telegram-канала для сообщества «${title}».\n\nДобавьте бота администратором в нужный канал с правом публикации, затем нажмите «Выбрать канал».`,
    repostTelegramGroupPrompt: (title: string): string =>
      `Добавление Telegram-группы для сообщества «${title}».\n\nДобавьте бота администратором в нужную группу, затем нажмите «Выбрать группу».`,
    repostTelegramChooseChannelButton: 'Выбрать канал',
    repostTelegramChooseGroupButton: 'Выбрать группу',
    repostTelegramTargetAdded: (title: string): string =>
      `Telegram-направление «${title}» добавлено. Нажмите «Открыть репосты», чтобы увидеть его в списке.`,
    repostTelegramExpired:
      'Запрос устарел. Откройте /repost и заново нажмите кнопку добавления Telegram-канала или группы.',
    repostTelegramWrongType:
      'Выбран неподходящий тип чата. Начните добавление заново из /repost.',
    repostTelegramBotNotAdmin:
      'Бот не администратор выбранного канала или группы. Добавьте его администратором с правом публикации и попробуйте снова.',
    repostTelegramUserNotAdmin:
      'Вы должны быть администратором выбранного канала или группы.',
    repostTelegramSelfTarget:
      'Исходный канал сообщества или его группа обсуждения не могут быть целью репоста.',
    repostTelegramChatUnavailable:
      'Не удалось получить доступ к выбранному чату. Проверьте, что бот добавлен в него администратором.',
    repostTelegramCommunityUnavailable:
      'Сообщество не найдено или больше недоступно.',
    repostTelegramUnknownError:
      'Не удалось добавить Telegram-канал или группу. Попробуйте ещё раз.',
    openRepostsButton: 'Открыть репосты',
    openSettingsButton: 'Открыть настройки',
    privateChatOnly: 'Команды работают только в личном чате с ботом.',
    inDevelopment: 'Раздел ещё в разработке. Скоро будет доступен.',
    rideon: {
      usernameRequired:
        'Для создания объявления нужен username в Telegram. Включите его в настройках аккаунта и попробуйте снова.',
      noChannels: 'Вы не подписаны ни на один подключённый канал.',
      chooseChannel: 'Выберите канал для объявления:',
      setupMissing:
        'Сообщество ещё не настроено: владельцу нужно указать город и ключи в /settings.',
      discussionLinkMissing:
        'Объявления недоступны: у канала нет привязанной группы обсуждения. Привяжите группу и повторите /addchannel с этим каналом.',
      discussionLinkMismatch:
        'Объявления недоступны: к каналу привязана другая группа, чем сохранена в боте. Повторите /addchannel с этим каналом.',
      discussionBotNotAdmin:
        'Объявления недоступны: бот не администратор группы обсуждения или не может получить к ней доступ. Назначьте @MeetUpBikeBot администратором группы.',
      discussionUnavailableForUser:
        'Создание объявлений в канале временно недоступно: проблема с настройкой обсуждения. Сообщите владельцу канала.',
      discussionLinkError:
        'Не удалось проверить привязку группы обсуждения. Попробуйте ещё раз позже.',
      limitReached: (limit: number): string =>
        `Достигнут лимит объявлений на сегодня (${limit} в сутки). Попробуйте завтра.`,
      menuTitle: 'Выберите блок заполнения',
      menuTitleEditing: 'Выберите блок для редактирования',
      activityTypes: {
        road: 'Шоссе',
        mtb: 'МТБ',
        gravel: 'Гревел',
        run: 'Бег',
        hiking: 'Хайкинг',
      },
      activityTypeTitle: 'Выберите тип активности',
      buttonActivityType: 'Тип активности',
      activityTypeMenuLabel: (label: string): string => `Тип: ${label}`,
      dateTitle: 'Дата старта',
      timeTitle: 'Время старта',
      distanceTitle: 'Дистанция',
      speedTitle: 'Средняя скорость',
      speedTitleRun: 'Темп, мин/км',
      picturePrompt:
        'Загрузите картинку: нажмите на скрепку 📎 в поле ввода сообщения, выберите фото и отправьте его боту.',
      descriptionPrompt: 'Введите описание мероприятия.',
      descriptionCurrentLabel: 'Текущее описание:',
      descriptionExistingHint:
        'Отправьте новый текст описания или нажмите «Оставить текущее».',
      descriptionCopyHint:
        'Чтобы не набирать заново, скопируйте текущее описание кнопкой ниже.',
      descriptionCopyTooLong:
        'Описание длиннее 256 символов — скопируйте его из блока выше вручную.',
      copyDescriptionButton: 'Скопировать описание',
      leaveDescriptionButton: 'Оставить текущее',
      back: 'Назад',
      buttonDate: 'Дата старта',
      buttonTime: 'Время старта',
      buttonStartPlace: 'Место старта',
      buttonWeatherPlace: 'Погода',
      buttonDistance: 'Дистанция',
      buttonSpeed: 'Скорость',
      buttonSpeedRun: 'Темп',
      buttonPicture: 'Картинка',
      buttonDescription: 'Описание',
      buttonTrack: 'Трек',
      buttonUseTemplate: '📋 Использовать шаблон',
      buttonSummary: 'Сводные данные',
      buttonPublish: 'Опубликовать',
      buttonSaveChanges: 'Сохранить изменения',
      buttonEdit: 'Редактировать',
      missingFields: (fields: string): string => `Заполните поля: ${fields}`,
      draftNotFound: 'Черновик не найден. Начните заново: /rideon.',
      notActual: 'Данные устарели. Выберите значение заново.',
      noPhoto:
        'Нужна фотография. Нажмите на скрепку 📎 в поле ввода сообщения и отправьте фото.',
      photoTooLarge: 'Фото слишком большое (максимум 10 МБ).',
      photoUploadError: 'Не удалось сохранить фото. Попробуйте ещё раз.',
      noDescription: 'Отправьте текст описания.',
      trackPrompt:
        'Загрузите GPX-трек: нажмите на скрепку 📎 в поле ввода сообщения, выберите «Файл» и отправьте файл с расширением .gpx.',
      trackFileRequired:
        'Нужен GPX-файл. Нажмите на скрепку 📎 в поле ввода сообщения, выберите «Файл» и отправьте файл с расширением .gpx.',
      trackBadFormat: 'Нужен файл с расширением .gpx.',
      trackTooLarge: 'GPX-файл слишком большой (максимум 5 МБ).',
      trackParseError:
        'Не удалось разобрать GPX. Проверьте, что в файле есть несколько точек маршрута.',
      trackUploadError: 'Не удалось сохранить трек. Попробуйте ещё раз.',
      templateTitle: 'Выберите завершённое объявление как шаблон:',
      templateHint:
        'Дата и время старта не копируются — их нужно выбрать заново. Кнопка «Удалить» убирает объявление только из шаблонов.',
      templateNone: 'У вас нет завершённых объявлений, подходящих для шаблона.',
      templateNotFound: 'Шаблон недоступен. Выберите другое объявление.',
      templateApplied: 'Шаблон применён. Выберите дату и время старта.',
      templateRemoved:
        'Шаблон убран из списка. Объявление осталось в канале и истории.',
      templateUseButton: (label: string): string => `✅ Использовать · ${label}`,
      templateDeleteButton: '🗑 Удалить',
      trackOpenButton: 'Открыть трек',
      trackCaption: {
        title: 'Маршрут',
        distance: 'Дистанция',
        elevationGain: 'Набор высоты',
        avgGrade: 'Средний градиент',
        maxGrade: 'Максимальный градиент',
        lowestElevation: 'Минимальная высота',
        highestElevation: 'Максимальная высота',
        attribution:
          '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
      },
      weatherQuotaExceeded:
        'Общий суточный лимит погоды исчерпан. Добавьте свои ключи в настройках сообщества или попробуйте завтра.',
      descriptionTooLong: (max: number): string =>
        `Описание не должно превышать ${max} символов.`,
      captionTooLong: 'Подпись получилась слишком длинной. Сократите описание.',
      startPassed: 'Дата и время старта уже прошли. Измените дату или время.',
      publishError: 'Не удалось опубликовать объявление. Попробуйте ещё раз.',
      previewError: 'Не удалось показать предпросмотр. Попробуйте ещё раз.',
      published: (channelLabel: string): string =>
        `Объявление опубликовано${channelLabel}.`,
      edited: (channelLabel: string): string =>
        `Изменения сохранены${channelLabel}.`,
      editError: 'Не удалось сохранить изменения. Попробуйте ещё раз.',
      editUnavailable: 'Объявление уже недоступно для редактирования.',
      cancelledBannerRide: '❗️❗️❗️Данный заезд отменён!',
      cancelledBannerRun: '❗️❗️❗️Данный забег отменён!',
      cancelledBannerHiking: '❗️❗️❗️Данный хайкинг отменён!',
      pollQuestion: 'Кто участвует в заезде?',
      pollQuestionRun: 'Кто участвует в пробежке?',
      pollQuestionHiking: 'Кто участвует в хайкинге?',
      activityTypeNotAllowed:
        'Этот тип активности отключён для канала. Выберите другой в меню.',
      lateVote: (name: string): string =>
        `${name}, вы опоздали с голосованием — старт уже состоялся!`,
      participantFallback: 'Участник',
    },
    edit: {
      noAnnouncements: 'У вас нет объявлений для редактирования или удаления.',
      cardTitle: (number: number): string => `Объявление №${number}`,
      singleTitle: 'Объявление',
      community: 'Канал',
      activityType: 'Тип активности',
      startDate: 'Дата старта',
      startTime: 'Время старта',
      distance: 'Дистанция',
      status: 'Статус',
      statusPublished: 'Активно',
      statusCancelled: 'Отменено',
      buttonEdit: '✏️ Редактировать',
      buttonCancel: '❌ Отменить',
      buttonDelete: '🗑 Удалить',
      back: 'Назад',
      cancelConfirm: 'Отменить объявление?',
      cancelConfirmHint:
        'Опрос будет остановлен, а в канале появится пометка об отмене.',
      cancelConfirmButton: 'Да, отменить',
      deleteConfirm: 'Удалить объявление?',
      deleteConfirmHint:
        'Сообщения объявления, фото и файлы трека будут удалены из канала, обсуждения и хранилища. Действие необратимо.',
      deleteConfirmButton: 'Да, удалить',
      cancelled: 'Объявление отменено.',
      deleted: 'Объявление удалено.',
      deletedWithWarnings:
        'Объявление удалено, но не все сообщения или файлы удалось удалить.',
      unavailable: 'Объявление не найдено или уже недоступно для этого действия.',
      actionError: 'Не удалось выполнить действие. Попробуйте ещё раз.',
    },
    moderate: {
      noCommunities: 'У вас нет сообществ, где вы владелец канала.',
      chooseCommunity: 'Выберите сообщество для модерации:',
      accessDenied: 'Не удалось подтвердить права владельца канала. Модерация недоступна.',
      accessError: 'Не удалось проверить права владельца канала. Попробуйте позже.',
      noAnnouncements: 'В этом канале пока нет объявлений.',
      listTitle: (title: string): string => `Объявления канала «${title}»:`,
      listHint: 'Выберите объявление для действий:',
      page: (page: number, total: number): string => `Страница ${page} из ${total}`,
      cardTitle: 'Объявление',
      author: 'Автор',
      statusPublished: 'Активно',
      statusCancelled: 'Отменено',
      statusFinished: 'Завершено',
      backToList: '⬅️ К списку',
      backToCommunities: '⬅️ К сообществам',
      cancelButton: '❌ Отменить',
      deleteButton: '🗑 Удалить',
      cancelConfirm: 'Отменить объявление?',
      cancelConfirmHint:
        'Опрос будет остановлен, а подпись и фото в канале получат отметку об отмене.',
      cancelConfirmButton: 'Да, отменить',
      deleteConfirm: 'Удалить объявление?',
      deleteConfirmHint:
        'Сообщения, фото и файлы трека будут удалены. Действие необратимо.',
      deleteConfirmButton: 'Да, удалить',
      cancelled: 'Объявление отменено.',
      deleted: 'Объявление удалено.',
      deletedWithWarnings:
        'Объявление удалено, но не все сообщения или файлы удалось удалить.',
      unavailable: 'Объявление не найдено или уже недоступно.',
      actionError: 'Не удалось выполнить действие. Попробуйте ещё раз.',
      cancelNotification: (title: string): string =>
        `Владелец сообщества отменил ваше объявление в канале «${title}».`,
      deleteNotification: (title: string): string =>
        `Владелец сообщества удалил ваше объявление в канале «${title}».`,
    },
  },
} as const;
