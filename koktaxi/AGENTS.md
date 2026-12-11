# KokTaxi — заметки для агентов

## Запуск и проверка
- `npm install` — Express 5 и puppeteer-core.
- `npm start` — сервер на `0.0.0.0:12000`, статика из `public/`, данные в `server/data.json`.
- `npm test` — 76 end-to-end проверок API (`scripts/smoke.mjs`). Тест сбрасывает демо-данные.
- Google-вход: `server/google.js` + Firebase Web SDK в `public/js/views/auth.js`; конфиг через `FIREBASE_*`, проверка ID-токена через Identity Toolkit.
- `node scripts/capture.mjs` — пересобрать 16 скриншотов и галерею `public/screenshots/index.html`.
- `node scripts/capture-passenger.mjs` — 7 скриншотов пассажирского потока и `public/screenshots/passenger.html`; нужен запущенный сервер и Chromium `/usr/bin/chromium`.
- `node scripts/capture-driver.mjs` — 14 скриншотов водительского приложения и `public/screenshots/driver.html`; сбрасывает демо-данные и отменяет активную поездку `r_active`, чтобы показать главный экран со статистикой.

## Архитектура
- `server/index.js` — все API-роуты, сессии в `db.sessions`, бизнес-правила баланса и комиссии.
- `server/store.js` — JSON-хранилище, `resetDb()`.
- `server/seed.js` — демо-пользователи, заявки, рейсы, чаты, отзывы.
- `public/js/app.js` — shell, hash-роутинг, bootstrap, роли.
- `public/js/views/*.js` — экраны; `public/js/actions.js` — модалки пополнения, звонка, SOS, отзыва.
- `public/js/ui.js` — иконки, деньги, даты, тосты, модалки, статусы.
- `public/js/driverPrefs.js` — настройки водителя, тарифы, навигаторы, тема; `driverStatsFor()` в `server/index.js` отдаёт `driverStats` в `/api/bootstrap` (уровень, доход, бонусы, поездки).

## Мобильный UI и языки
- Основной экран — карта; навигация в боковом меню (`data-menu-toggle`, `.sidebar`, `.menu-backdrop`).
- Пассажирский поток — `.pf-*`: шаги `home → route → checkout → searching` в `sessionStorage.koktaxi_passenger_flow`; недавние адреса в `koktaxi_recent_addresses`. Активная поездка по-прежнему открывается в `.map-sheet` с `cityActiveCard`.
- Водительский главный экран — карта на весь экран, пульсирующий `.driver-radar`, карточка статистики `.driver-stats-card` и плавающая кнопка `.driver-quick-btn`; нижней панели вкладок нет.
- Лента заказов — `views/driverOrders.js` (`#/orders`), настройки — `views/driverSettings.js` (`#/settings`); настройки водителя хранятся в `localStorage.koktaxi_driver_prefs` (`driverPrefs.js`): тарифы, фильтр, тёмная тема, звук, цепочка заказов, навигатор.
- На немаповых экранах водителя `body.driver-shell` скрывает дублирующий заголовок топбара; тема переключается классом `body.light-mode`.
- На 621–980px статический сайдбар скрыт, но открывается как drawer: на карте — `.map-top [data-menu-toggle]`, на остальных экранах — `.menu-btn` в топбаре.
- Breakpoint 390 px: проверять `document.body.scrollWidth === 390`; у `.ic-card` и `.pill` обязательны `min-width: 0` / перенос, иначе межгород даёт горизонтальный скролл.
- Чат на мобильном: `.chat-list-panel.hide-mobile` скрывается, `.chat-panel` занимает высоту экрана; шапка чата переносит кнопки на вторую строку.
- Язык: `tr(ru, kk)` из `public/js/i18n.js` для динамических строк; `applyI18n()` — для статических. Валюта всегда `₸`.
- Скриншоты: `scripts/capture.mjs` сбрасывает демо-данные, создаёт активную городскую поездку, чат и снимает пассажира/водителя/админа/камеру/KK.

## SMS-авторизация
- Без `SMS_PROVIDER`/`SMS_PROVIDER_URL` код пишется в `smsOutbox` и возвращается как `debugCode` (только при `SMS_DEBUG`); UI сам подставляет его в поле.
- `SMS_PROVIDER=autocall` — `server/sms.js` делает POST `/api/v1/otp/sms` с `number`, `code`, `brand`, `language`, `ttl`; ключ из `AUTOCALL_API_KEY`.
- С `SMS_PROVIDER_URL` сервер делает POST `{to,text}`; `SMS_PROVIDER_TOKEN` уходит в `Authorization: Bearer`.
- При реальном провайдере `SMS_DEBUG` принудительно выключается: коды не возвращаются в API, `/auth/sms/outbox` недоступен.
- Cooldown 45 секунд относится только к кнопке «Отправить код ещё раз», не блокирует «Войти».

## AutoCall.kz
- Клиент баланса: `server/autocall.js`; ключ читается только на сервере из `AUTOCALL_API_KEY`.
- OTP SMS: `server/sms.js`, режим `SMS_PROVIDER=autocall`, POST `/api/v1/otp/sms`.
- Проверка баланса: `GET /api/v1/balance`; кэш в `autocallBalanceState`, TTL `AUTOCALL_BALANCE_TTL_MS`.
- Админ-эндпоинты: `GET /api/admin/integrations/autocall` и `/balance` (`?refresh=1` — без кэша).
- Ошибки upstream не отдают ключ; код ошибки `AUTOCALL_AUTH`, `AUTOCALL_RATE_LIMIT`, `AUTOCALL_TIMEOUT`, `AUTOCALL_UNAVAILABLE`.
- `AUTOCALL_LOW_BALANCE` задаёт порог предупреждения в админке.

## Важные правила
- Цена городской поездки: `agreedPrice ?? offeredPrice`. Не использовать `offeredPrice` для выплат после принятия ставки.
- Комиссия: `settings.commissionCity` / `commissionIntercity`, выплата = сумма − комиссия.
- Доступ водителя: `verified === true && balance > 0`. Пассажира: `balance > 0`.
- Геопоиск: `pickup {lat,lng}` у заявки, `location {lat,lng}` у водителя, haversine в `pointDistance()`, радиус `settings.cityRadiusKm`.
- Прямое принятие: `POST /api/city/requests/:id/take`; отказ: `/decline`; встречное предложение: `/bids`. Все проверяют `requireDriverAccess()`, `take` дополнительно баланс пассажира.
- Пассажирский поток: `POST /api/city/requests` принимает `tariff`, `autoAccept`, `promo`, `entrance`, `extraPoint`; `POST /api/city/requests/:id/price` меняет цену и `autoAccept`, пока заявка `open`.
- При `autoAccept: true` ставка водителя не выше `offeredPrice` принимается сразу в `/bids` (`acceptedVia: auto`, комиссия и чат создаются как при обычном принятии).
- Межгород: `CITY_POINTS` + `fromPoint/toPoint/driverPoint` для карты. `intercityMinPricePerSeat` — нижняя граница для рейса и предложения пассажира.
- Пассажир с ценой ниже водителя создаёт `trip.offers[]` со статусом `pending`; водитель принимает через `/offers/:offerId/accept` (списание) или отклоняет.
- Комиссия межгорода списывается в `/complete` (подтверждение прибытия), `/depart` только меняет статус. `/complete` возвращает `returnSuggestion`.
- Чаты создаются через `ensureChat(a,b,{type,id},subject)` при принятии ставки/бронировании.
- Маскированные номера генерируются в `POST /api/calls`, реальные номера собеседнику не отдаются.
- Верификация: `/api/verification` принимает `photos {passport,license,car,selfie}`; все 4 обязательны, иначе `400 MISSING_PHOTOS`. Селфи сохраняется в `user.photo` и в `verification.photo` для совместимости.
- Публичный профиль: `GET /api/users/:id/profile` возвращает `user`, `stats`, `reviews`, `history` (город + межгород). Пассажиру доступны только профили водителей.
- Автооценка: `/api/bootstrap` возвращает `pendingReview` для завершённых за последние 24 часа поездок без отзыва. `app.js` открывает `openReview` один раз за сессию (`sessionStorage`).
- Оценка 1–3 показывает готовые жалобы, 4–5 — положительные теги; выбранные теги добавляются к комментарию.
- Межгород: после `/complete` клиент показывает `returnPromptModal` с Да/Нет; «Да» открывает `returnTripModal` с готовым `returnSuggestion`.
- Скриншоты должны сниматься с реального UI; для камеры в Chromium включены `--use-fake-device-for-media-stream` и `--use-fake-ui-for-media-stream`.
- Не создавать файлы > ~12 КБ одной командой heredoc: писать частями и проверять `node --check` / `wc -c`.
