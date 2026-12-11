const now = Date.now();
const iso = (offsetMs = 0) => new Date(now + offsetMs).toISOString();
const day = 86400000;
const dateOnly = (offsetDays = 0) => new Date(now + offsetDays * day).toISOString().slice(0, 10);
const portrait = (bg, shirt) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240"><rect width="240" height="240" fill="${bg}"/><circle cx="120" cy="94" r="42" fill="#f2c9a8"/><path d="M42 240c0-48 35-78 78-78s78 30 78 78" fill="${shirt}"/><path d="M80 82c8-28 24-40 40-40s32 12 40 40c-12-10-24-14-40-14s-28 4-40 14z" fill="#2a211d"/><circle cx="104" cy="96" r="4" fill="#2a211d"/><circle cx="136" cy="96" r="4" fill="#2a211d"/><path d="M106 116q14 10 28 0" stroke="#b5645b" stroke-width="3" fill="none" stroke-linecap="round"/></svg>`)}`;

export function buildSeed() {
  const users = [
    {
      id: 'u_admin', name: 'Анна Смирнова', phone: '+7 900 000-00-01', role: 'admin',
      balance: 0, rating: 0, ratingCount: 0, verified: true, createdAt: iso(-90 * day),
      verification: { status: 'approved', reviewedAt: iso(-80 * day) },
    },
    {
      id: 'u_pass', name: 'Айгерим Нурланова', phone: '+7 900 111-22-33', role: 'passenger',
      balance: 0, birthDate: '1992-04-18', photo: portrait('#1d3040', '#2d5f8a'),
      rating: 4.9, ratingCount: 24, verified: true, createdAt: iso(-40 * day),
      verification: { status: 'none' },
    },
    {
      id: 'u_pass2', name: 'Данияр Ахметов', phone: '+7 900 555-66-77', role: 'passenger',
      balance: 0, birthDate: '1995-09-03', photo: portrait('#3b2e3a', '#8a4f6d'),
      rating: 4.8, ratingCount: 11, verified: true, createdAt: iso(-30 * day),
      verification: { status: 'none' },
    },
    {
      id: 'u_pass3', name: 'Алия Сеитова', phone: '+7 900 777-88-99', role: 'passenger',
      balance: 0, birthDate: '1988-12-11', photo: portrait('#243527', '#3d6b48'),
      rating: 4.7, ratingCount: 8, verified: true, createdAt: iso(-20 * day),
      verification: { status: 'none' },
    },
    {
      id: 'u_driver', name: 'Ерлан Волков', phone: '+7 900 222-33-44', role: 'driver',
      balance: 8400, bonus: 500, rating: 4.9, ratingCount: 148, verified: true, createdAt: iso(-200 * day),
      car: { model: 'Kia Rio', color: 'Белый', plate: '245 ABC 02' }, location: { lat: 43.2380, lng: 76.8890 },
      photo: portrait('#263445', '#38506b'),
      verification: { status: 'approved', reviewedAt: iso(-190 * day) },
    },
    {
      id: 'u_driver2', name: 'Марина Орлова', phone: '+7 900 444-55-66', role: 'driver',
      balance: 12000, bonus: 300, rating: 4.8, ratingCount: 96, verified: true, createdAt: iso(-150 * day),
      car: { model: 'Hyundai Solaris', color: 'Серый', plate: '817 XYZ 02' }, location: { lat: 43.2450, lng: 76.9300 },
      photo: portrait('#3b2e3a', '#6a4b63'),
      verification: { status: 'approved', reviewedAt: iso(-140 * day) },
    },
    {
      id: 'u_driver3', name: 'Игорь Лебедев', phone: '+7 900 333-44-55', role: 'driver',
      balance: 0, bonus: 0, rating: 0, ratingCount: 0, verified: false, createdAt: iso(-2 * day),
      car: { model: 'Lada Vesta', color: 'Синий', plate: '902 ABC 02' }, location: { lat: 43.2389, lng: 76.8897 },
      verification: { status: 'none' },
    },
  ];

  const cityRequests = [
    {
      id: 'r_active', passengerId: 'u_pass', from: 'ул. Абая, 10', to: 'Кок-Тобе',
      comment: 'Жду у главного входа, буду с сумкой', offeredPrice: 1800,
      passengers: 1, luggage: 1, pickup: { lat: 43.2380, lng: 76.8890 }, pickupLabel: 'Абая', paymentMethod: 'transfer',
      status: 'in_progress', driverId: 'u_driver', acceptedBidId: 'b_active', agreedPrice: 1800,
      createdAt: iso(-25 * 60000), acceptedAt: iso(-18 * 60000), startedAt: iso(-6 * 60000),
    },
    {
      id: 'r_open', passengerId: 'u_pass2', from: 'пр. Достык, 5', to: 'ТРЦ Mega Alma-Ata',
      comment: 'Поеду с ребёнком', offeredPrice: 1500, status: 'open',
      passengers: 1, luggage: 0, pickup: { lat: 43.2350, lng: 76.9250 }, pickupLabel: 'Достык', paymentMethod: 'cash',
      driverId: null, acceptedBidId: null, declinedBy: [], createdAt: iso(-12 * 60000),
    },
    {
      id: 'r_near', passengerId: 'u_pass2', from: 'Площадь Республики', to: 'Аэропорт Алматы',
      comment: 'Две сумки, выезд через 10 минут', offeredPrice: 3200, status: 'open',
      passengers: 2, luggage: 2, pickup: { lat: 43.2380, lng: 76.9450 }, pickupLabel: 'Республики', paymentMethod: 'cash',
      driverId: null, acceptedBidId: null, declinedBy: [], createdAt: iso(-4 * 60000),
    },
    {
      id: 'r_far', passengerId: 'u_pass2', from: 'Медеу', to: 'ТРЦ Mega Alma-Ata',
      comment: 'Подача со стороны Медеу', offeredPrice: 2200, status: 'open',
      passengers: 1, luggage: 0, pickup: { lat: 43.1574, lng: 77.0590 }, pickupLabel: 'Медеу',
      driverId: null, acceptedBidId: null, declinedBy: [], createdAt: iso(-8 * 60000),
    },
    {
      id: 'r_done', passengerId: 'u_pass', from: 'Аэропорт Алматы', to: 'Площадь Республики',
      comment: '', offeredPrice: 4500, status: 'completed', driverId: 'u_driver',
      passengers: 2, luggage: 2, pickup: { lat: 43.3521, lng: 77.0405 }, pickupLabel: 'Аэропорт',
      acceptedBidId: 'b_done', agreedPrice: 4500, createdAt: iso(-4 * day), acceptedAt: iso(-4 * day + 3 * 60000),
      startedAt: iso(-4 * day + 12 * 60000), completedAt: iso(-4 * day + 52 * 60000),
    },
  ];

  const bids = [
    {
      id: 'b_active', requestId: 'r_active', driverId: 'u_driver', price: 1800, etaMin: 4,
      comment: 'Буду через 4 минуты, белый Kia Rio', status: 'accepted', createdAt: iso(-19 * 60000),
    },
    {
      id: 'b_open_1', requestId: 'r_open', driverId: 'u_driver2', price: 1450, etaMin: 6,
      comment: 'Серый Hyundai, детское кресло есть', status: 'pending', createdAt: iso(-10 * 60000),
    },
    {
      id: 'b_open_2', requestId: 'r_open', driverId: 'u_driver', price: 1550, etaMin: 9,
      comment: 'Могу подъехать, если ещё актуально', status: 'pending', createdAt: iso(-8 * 60000),
    },
    {
      id: 'b_done', requestId: 'r_done', driverId: 'u_driver', price: 4500, etaMin: 5,
      comment: 'Встречаю в зоне прилёта', status: 'accepted', createdAt: iso(-4 * day),
    },
  ];

  const intercityTrips = [
    {
      id: 't_samara', driverId: 'u_driver', from: 'Алматы', to: 'Астана',
      date: dateOnly(1), time: '08:30', pricePerSeat: 8500, seatsTotal: 4, seatsTaken: 1,
      luggageIncluded: false, luggagePrice: 500, comment: 'Выезд от автовокзала «Сайран», остановка в Балхаше',
      status: 'scheduled', passengers: [
        { userId: 'u_pass2', seats: 1, seatNumbers: [2], luggage: 1, paid: 9000, paymentMethod: 'transfer', bookedAt: iso(-6 * 60000) },
      ],
      offers: [
        {
          id: 'o_seed', tripId: 't_samara', userId: 'u_pass3', pricePerSeat: 7500, seats: 1,
          seatNumbers: [3], luggage: 0, total: 7500, status: 'pending', createdAt: iso(-35 * 60000),
        },
      ],
      createdAt: iso(-1 * day),
    },
    {
      id: 't_samara2', driverId: 'u_driver2', from: 'Алматы', to: 'Астана',
      date: dateOnly(1), time: '14:00', pricePerSeat: 9000, seatsTotal: 3, seatsTaken: 0,
      luggageIncluded: true, luggagePrice: 0, comment: 'Багаж включён, Wi-Fi в салоне',
      status: 'scheduled', passengers: [], offers: [], createdAt: iso(-18 * 3600000),
    },
    {
      id: 't_done', driverId: 'u_driver', from: 'Алматы', to: 'Шымкент',
      date: dateOnly(-7), time: '09:00', pricePerSeat: 6500, seatsTotal: 4, seatsTaken: 2,
      luggageIncluded: false, luggagePrice: 500, comment: 'Завершённый рейс · история водителя',
      status: 'completed', passengers: [
        { userId: 'u_pass', seats: 1, seatNumbers: [1], luggage: 1, pricePerSeat: 6500, paid: 7000, paymentMethod: 'cash', bookedAt: iso(-8 * day) },
        { userId: 'u_pass2', seats: 1, seatNumbers: [2], luggage: 0, pricePerSeat: 6500, paid: 6500, paymentMethod: 'transfer', bookedAt: iso(-8 * day) },
      ], offers: [], createdAt: iso(-9 * day), departedAt: iso(-7 * day + 4 * 3600000),
      completedAt: iso(-7 * day + 9 * 3600000),
    },
    {
      id: 't_ufa', driverId: 'u_driver2', from: 'Алматы', to: 'Караганда',
      date: dateOnly(2), time: '07:00', pricePerSeat: 7000, seatsTotal: 4, seatsTaken: 0,
      luggageIncluded: false, luggagePrice: 500, comment: 'Комфортный седан, кондиционер',
      status: 'scheduled', passengers: [], createdAt: iso(-20 * 3600000),
    },
    {
      id: 't_chelny', driverId: 'u_driver2', from: 'Алматы', to: 'Конаев',
      date: dateOnly(0), time: '18:00', pricePerSeat: 3000, seatsTotal: 3, seatsTaken: 0,
      luggageIncluded: true, luggagePrice: 0, comment: 'Отправление ровно в 18:00',
      status: 'scheduled', passengers: [], createdAt: iso(-4 * 3600000),
    },
  ];

  const chats = [
    {
      id: 'c_active', participants: ['u_pass', 'u_driver'], ref: { type: 'city', id: 'r_active' },
      subject: 'Городская поездка', createdAt: iso(-18 * 60000),
      messages: [
        { id: 'm1', senderId: 'u_driver', text: 'Здравствуйте! Уже выезжаю, буду через 4 минуты.', at: iso(-16 * 60000) },
        { id: 'm2', senderId: 'u_pass', text: 'Отлично, жду у главного входа.', at: iso(-15 * 60000) },
        { id: 'm3', senderId: 'u_driver', text: 'Вижу вас, белый Kia Rio с аварийкой.', at: iso(-7 * 60000) },
      ],
    },
    {
      id: 'c_intercity', participants: ['u_pass2', 'u_driver'], ref: { type: 'intercity', id: 't_samara' },
      subject: 'Алматы → Астана', createdAt: iso(-6 * 60000),
      messages: [
        { id: 'm4', senderId: 'u_pass2', text: 'Добрый день! Возьмёте небольшую сумку в багаж?', at: iso(-5 * 60000) },
        { id: 'm5', senderId: 'u_driver', text: 'Да, конечно. Багаж уже включён в стоимость.', at: iso(-4 * 60000) },
      ],
    },
  ];

  const reviews = [
    {
      id: 'rv1', fromId: 'u_pass', toId: 'u_driver', tripRef: { type: 'city', id: 'r_done' },
      rating: 5, text: 'Встретил в аэропорту, помог с чемоданами. Всё чётко.', createdAt: iso(-4 * day),
    },
    {
      id: 'rv2', fromId: 'u_pass2', toId: 'u_driver', tripRef: { type: 'intercity', id: 't_done' },
      rating: 5, text: 'Аккуратная езда и приятная беседа.', createdAt: iso(-3 * day),
    },
    {
      id: 'rv3', fromId: 'u_pass', toId: 'u_driver2', tripRef: { type: 'city', id: 'r_old' },
      rating: 4, text: 'Приехала быстро, но немного поторопилась с разворотом.', createdAt: iso(-9 * day),
    },
  ];

  const transactions = [
    { id: 'tx1', userId: 'u_driver', type: 'topup', amount: 15000, description: 'Пополнение баланса комиссии', at: iso(-7 * day) },
    { id: 'tx2', userId: 'u_driver', type: 'commission', amount: -540, description: 'Комиссия 12% за городскую поездку', at: iso(-4 * day + 52 * 60000) },
    { id: 'tx3', userId: 'u_driver2', type: 'topup', amount: 15000, description: 'Пополнение баланса комиссии', at: iso(-5 * day) },
    { id: 'tx4', userId: 'u_driver2', type: 'commission', amount: -520, description: 'Комиссия 8% за межгород', at: iso(-3 * day) },
  ];

  const notifications = [
    { id: 'n1', userId: 'u_pass', type: 'chat', text: 'Ерлан Волков: «Вижу вас, белый Kia Rio с аварийкой»', read: false, at: iso(-7 * 60000), link: '#/chats/c_active' },
    { id: 'n2', userId: 'u_pass', type: 'trip', text: 'Поездка началась. Хорошей дороги!', read: true, at: iso(-6 * 60000), link: '#/city' },
    { id: 'n3', userId: 'u_driver', type: 'bid', text: 'Ваша ставка 1 800 ₸ принята пассажиром', read: false, at: iso(-18 * 60000), link: '#/city' },
    { id: 'n4', userId: 'u_driver2', type: 'order', text: 'Новая заявка: пр. Достык, 5 → ТРЦ Mega Alma-Ata', read: false, at: iso(-12 * 60000), link: '#/city' },
    { id: 'n6', userId: 'u_driver', type: 'order', text: 'Новый заказ в 1,4 км: Площадь Республики → Аэропорт Алматы · 3 200 ₸', read: false, at: iso(-4 * 60000), link: '#/city' },
    { id: 'n7', userId: 'u_driver', type: 'offer', text: 'Алия Сеитова (4.7★) предлагает 7 500 ₸/место · 1 место · багаж 0. Алматы → Астана', read: false, at: iso(-35 * 60000), link: '#/intercity' },
    { id: 'n5', userId: 'u_admin', type: 'verification', text: 'Игорь Лебедев ожидает верификации', read: false, at: iso(-2 * day), link: '#/admin/verification' },
  ];

  const calls = [];
  const sos = [];

  const settings = {
    commissionCity: 12,
    commissionIntercity: 8,
    cityRadiusKm: 5,
    intercityMinPricePerSeat: 2000,
    currency: 'KZT',
    currencySymbol: '₸',
    minTopup: 2000,
    supportPhone: '+7 727 350-00-00',
  };

  return {
    users, cityRequests, bids, intercityTrips, chats, reviews, transactions,
    notifications, calls, sos, settings, sessions: {}, counter: 100,
  };
}
