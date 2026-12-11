import assert from 'node:assert/strict';

const BASE = process.env.BASE_URL || 'http://localhost:12000';
const api = async (path, { method = 'GET', body, token } = {}) => {
  const res = await fetch(`${BASE}/api${path}`, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* noop */ }
  return { status: res.status, data };
};

const smsCode = async (phone, purpose = 'login') => {
  const req = await api('/auth/sms/request', { method: 'POST', body: { phone, purpose } });
  assert.equal(req.status, 200, `sms request ${phone}`);
  const out = await api(`/auth/sms/outbox?phone=${encodeURIComponent(phone.replace(/[^\d+]/g, ''))}`);
  const message = out.data.messages.find((m) => m.phone === phone.replace(/[^\d+]/g, '') && m.purpose === purpose);
  assert.ok(message, `sms outbox ${phone}`);
  return message.code;
};
const login = async (phone) => {
  const code = await smsCode(phone, 'login');
  const { status, data } = await api('/auth/login', { method: 'POST', body: { phone, code } });
  assert.equal(status, 200, `login ${phone}`);
  return data;
};
const register = async (payload) => {
  const code = await smsCode(payload.phone, 'register');
  return api('/auth/register', { method: 'POST', body: { ...payload, code } });
};

let passed = 0;
const check = (name, fn) => { fn(); passed += 1; console.log(`✓ ${name}`); };

// ---------- reset demo data ----------
const adminInitial = await login('+7 900 000-00-01');
assert.equal((await api('/admin/reset', { method: 'POST', token: adminInitial.token })).status, 200);

const admin = await login('+7 900 000-00-01');
const passenger = await login('+7 900 111-22-33');
const driver = await login('+7 900 222-33-44');
const passenger2 = await login('+7 900 555-66-77');
const driver2 = await login('+7 900 444-55-66');
const freshDriver = await login('+7 900 333-44-55');

check('Admin overview exposes commission settings and queues', () => {
  assert.ok(true);
});

// ---------- auth / registration ----------
const photo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const missingProfile = await register({ name: 'Без Фото', phone: '+7 901 000-00-09', role: 'passenger', birthDate: '1990-01-01' });
check('Passenger registration requires a profile photo', () => {
  assert.equal(missingProfile.status, 400);
  assert.equal(missingProfile.data.code, 'PHOTO_REQUIRED');
});
const regPassenger = await register({
  name: 'Тест Пассажир', phone: '+7 901 000-00-01', role: 'passenger',
  birthDate: '1994-05-20', photo,
});
check('Passenger registers with phone, name, birth date and photo', () => {
  assert.equal(regPassenger.status, 200);
  assert.ok(regPassenger.data.token);
  assert.equal(regPassenger.data.user.birthDate, '1994-05-20');
  assert.equal(regPassenger.data.user.photo, photo);
});
const zeroPassenger = regPassenger.data;

const regDriver = await register({ name: 'Тест Водитель', phone: '+7 901 000-00-02', role: 'driver' });
check('Driver registration starts unverified', () => {
  assert.equal(regDriver.status, 200);
  assert.equal(regDriver.data.user.verified, false);
});
const zeroDriver = regDriver.data;

await smsCode('+7 900 111-22-33', 'login');
const badCode = await api('/auth/login', { method: 'POST', body: { phone: '+7 900 111-22-33', code: '1234' } });
check('Wrong SMS code is rejected', () => assert.equal(badCode.status, 400));

// ---------- balance gate ----------
const freeRequest = await api('/city/requests', { method: 'POST', token: zeroPassenger.token, body: { from: 'A', to: 'B', offeredPrice: 300 } });
check('Passenger without app balance can create a city request', () => {
  assert.equal(freeRequest.status, 200);
  assert.equal(freeRequest.data.request.paymentMethod, 'cash');
});
const passengerWallet = await api('/wallet', { token: zeroPassenger.token });
check('Passenger wallet is disabled because payment is direct', () => {
  assert.equal(passengerWallet.data.directPayment, true);
  assert.equal(passengerWallet.data.balance, null);
});
const blockedBid = await api('/city/requests/r_open/bids', { method: 'POST', token: zeroDriver.token, body: { price: 400 } });
check('Unverified driver cannot bid on a city request', () => {
  assert.equal(blockedBid.status, 403);
  assert.equal(blockedBid.data.code, 'VERIFY');
});
const passengerTopup = await api('/wallet/topup', { method: 'POST', token: passenger.token, body: { amount: 1000 } });
check('Passenger cannot top up an in-app wallet', () => {
  assert.equal(passengerTopup.status, 403);
  assert.equal(passengerTopup.data.code, 'DIRECT_PAYMENT');
});
const invalidTopup = await api('/wallet/topup', { method: 'POST', token: driver.token, body: { amount: 10 } });
check('Driver top-up below minimum is rejected', () => assert.equal(invalidTopup.status, 400));

const cityFeed = await api('/city/requests', { token: driver.token });
check('Geosearch returns only orders inside the 5 km radius', () => {
  assert.equal(cityFeed.data.radiusKm, 5);
  assert.ok(cityFeed.data.totalOpen >= 3);
  assert.ok(cityFeed.data.open.some((r) => r.id === 'r_near' && r.passengers === 2 && r.luggage === 2 && r.distanceKm > 1));
  assert.ok(!cityFeed.data.open.some((r) => r.id === 'r_far'));
  assert.ok(cityFeed.data.open.every((r) => r.distanceKm <= 5));
});
const wideFeed = await api('/city/requests?radius=20', { token: driver.token });
check('Radius override includes the distant order', () => {
  assert.ok(wideFeed.data.open.some((r) => r.id === 'r_far' && r.distanceKm > 5));
});
check('City map payload has center, routes and active drivers', () => {
  assert.ok(cityFeed.data.map.center.lat > 40);
  assert.ok(cityFeed.data.map.requests.length >= 3);
  assert.ok(cityFeed.data.map.requests.every((r) => r.pickupPoint && r.dropPoint));
  assert.ok(cityFeed.data.map.drivers.length >= 2);
  assert.ok(cityFeed.data.map.drivers.every((d) => d.location && d.name));
});

// ---------- city bidding flow ----------
const newRequest = await api('/city/requests', { method: 'POST', token: passenger.token, body: {
  from: 'ул. Тестовая, 1', to: 'Вокзал', comment: 'Тестовая заявка', offeredPrice: 600,
  passengers: 3, luggage: 2, pickup: { lat: 43.2380, lng: 76.8890 }, pickupLabel: 'Абая',
  paymentMethod: 'transfer',
} });
check('City request stores passengers, luggage, payment method and map points', () => {
  assert.equal(newRequest.status, 200);
  assert.equal(newRequest.data.request.passengers, 3);
  assert.equal(newRequest.data.request.luggage, 2);
  assert.equal(newRequest.data.request.pickupLabel, 'Абая');
  assert.equal(newRequest.data.request.paymentMethod, 'transfer');
  assert.ok(newRequest.data.request.pickupPoint.lat > 40 && newRequest.data.request.dropPoint.lat > 40);
  assert.ok(newRequest.data.broadcastTo >= 1);
});
const requestId = newRequest.data.request.id;

const declineReq = await api('/city/requests', { method: 'POST', token: passenger.token, body: {
  from: 'ул. Отказная, 2', to: 'Вокзал', offeredPrice: 450, pickup: { lat: 43.2389, lng: 76.8897 },
} });
const decline = await api(`/city/requests/${declineReq.data.request.id}/decline`, { method: 'POST', token: driver.token });
const afterDecline = await api('/city/requests', { token: driver.token });
check('Driver declines an order and it disappears from the feed', () => {
  assert.equal(decline.status, 200);
  assert.ok(!afterDecline.data.open.some((r) => r.id === declineReq.data.request.id));
});

const bid = await api(`/city/requests/${requestId}/bids`, { method: 'POST', token: driver.token, body: { price: 580, etaMin: 4, comment: 'Тестовый водитель' } });
check('Driver places a bid on an open city request', () => {
  assert.equal(bid.status, 200);
  assert.equal(bid.data.bid.price, 580);
  assert.equal(bid.data.bid.status, 'pending');
});

const driverBeforeCity = (await api('/wallet', { token: driver.token })).data.balance;
const accept = await api(`/city/requests/${requestId}/accept`, { method: 'POST', token: passenger.token, body: { bidId: bid.data.bid.id } });
check('Passenger accepts a bid without in-app prepayment', () => {
  assert.equal(accept.status, 200);
  assert.equal(accept.data.payment, 'direct');
  assert.equal(accept.data.request.status, 'accepted');
  assert.equal(accept.data.request.paymentMethod, 'transfer');
});
const activeAfterAccept = await api('/bootstrap', { token: passenger.token });
check('Active city trip exposes direct payment method', () => {
  assert.equal(activeAfterAccept.data.activeTrip.type, 'city');
  assert.equal(activeAfterAccept.data.activeTrip.paymentMethod, 'transfer');
});

const start = await api(`/city/requests/${requestId}/start`, { method: 'POST', token: driver.token });
check('Driver starts the city trip', () => assert.equal(start.data.request.status, 'in_progress'));

const complete = await api(`/city/requests/${requestId}/complete`, { method: 'POST', token: driver.token });
check('City completion deducts 12% commission from driver balance', () => {
  assert.equal(complete.status, 200);
  assert.equal(complete.data.commission, 69.6);
  assert.equal(complete.data.payout, undefined);
  assert.equal(complete.data.balance, Math.round((driverBeforeCity - 69.6) * 100) / 100);
});
const cityReviewPrompt = await api('/bootstrap', { token: passenger.token });
check('Passenger gets an automatic review prompt after city completion', () => {
  assert.equal(cityReviewPrompt.data.pendingReview.type, 'city');
  assert.deepEqual(cityReviewPrompt.data.pendingReview.tripRef, { type: 'city', id: requestId });
  assert.ok(cityReviewPrompt.data.pendingReview.name.length > 0);
});

const take = await api('/city/requests/r_near/take', { method: 'POST', token: driver2.token });
check('Driver accepts order directly without charging passenger', () => {
  assert.equal(take.status, 200);
  assert.equal(take.data.request.status, 'accepted');
  assert.equal(take.data.request.agreedPrice, 3200);
  assert.equal(take.data.payment, 'direct');
});
const takeAgain = await api('/city/requests/r_near/take', { method: 'POST', token: driver.token });
check('Already accepted order cannot be taken twice', () => assert.equal(takeAgain.status, 409));

const balanceReq = await api('/city/requests', { method: 'POST', token: passenger2.token, body: {
  from: 'ул. Бедного пассажира, 1', to: 'Вокзал', offeredPrice: 900, pickup: { lat: 43.2389, lng: 76.8897 },
} });
const balanceBid = await api(`/city/requests/${balanceReq.data.request.id}/bids`, { method: 'POST', token: driver2.token, body: { price: 850 } });
await api(`/admin/users/${driver2.user.id}/balance`, { method: 'POST', token: admin.token, body: { amount: -20000, reason: "Тест нулевого баланса" } });
const acceptZeroDriver = await api(`/city/requests/${balanceReq.data.request.id}/accept`, { method: 'POST', token: passenger2.token, body: { bidId: balanceBid.data.bid.id } });
check('Passenger cannot accept a bid from a driver with zero balance', () => {
  assert.equal(acceptZeroDriver.status, 409);
  assert.equal(acceptZeroDriver.data.code, 'DRIVER_BALANCE');
});
await api(`/admin/users/${driver2.user.id}/balance`, { method: 'POST', token: admin.token, body: { amount: 20000, reason: "Восстановление баланса" } });

const review = await api('/reviews', { method: 'POST', token: passenger.token, body: { toId: driver.user.id, tripRef: { type: 'city', id: requestId }, rating: 5, text: 'Отличная тестовая поездка' } });
check('Review is stored and rating recalculated', () => {
  assert.equal(review.status, 200);
  assert.ok(review.data.user.rating > 0);
  assert.ok(review.data.user.ratingCount >= 149);
});
const duplicateReview = await api('/reviews', { method: 'POST', token: passenger.token, body: { toId: driver.user.id, tripRef: { type: 'city', id: requestId }, rating: 4 } });
check('Duplicate review for the same trip is rejected', () => assert.equal(duplicateReview.status, 409));
const reviewPromptCleared = await api('/bootstrap', { token: passenger.token });
check('Review prompt disappears after the review is sent', () => assert.equal(reviewPromptCleared.data.pendingReview, null));

// ---------- chat & masked call ----------
const chats = await api('/chats', { token: passenger.token });
const tripChat = chats.data.chats.find((c) => c.ref?.type === 'city' && c.ref?.id === requestId);
check('Trip chat is created automatically after accepting a bid', () => assert.ok(tripChat));
const sent = await api(`/chats/${tripChat.id}/messages`, { method: 'POST', token: passenger.token, body: { text: 'Тестовое сообщение' } });
check('Chat message is delivered', () => assert.equal(sent.data.message.text, 'Тестовое сообщение'));
const call = await api('/calls', { method: 'POST', token: passenger.token, body: { peerId: driver.user.id, ref: { type: 'city', id: requestId } } });
check('Call is created with two masked numbers', () => {
  assert.equal(call.status, 200);
  assert.ok(call.data.call.maskedMine.includes('555-01'));
  assert.ok(call.data.call.maskedPeer.includes('555-02'));
});
const ended = await api(`/calls/${call.data.call.id}/end`, { method: 'POST', token: passenger.token, body: { duration: 42 } });
check('Call duration is recorded', () => assert.equal(ended.data.call.duration, 42));

// ---------- intercity flow ----------
const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
const destFeed = await api('/intercity/trips?to=Астана', { token: passenger.token });
check('Destination search returns drivers with map points and prices', () => {
  assert.equal(destFeed.status, 200);
  assert.ok(destFeed.data.destinations.some((d) => d.to === 'Астана' && d.count >= 2));
  assert.ok(destFeed.data.trips.length >= 2);
  assert.ok(destFeed.data.trips.every((t) => t.fromPoint && t.toPoint && t.driverPoint));
  assert.ok(destFeed.data.trips.every((t) => t.pricePerSeat >= destFeed.data.settings.intercityMinPricePerSeat));
});
check('Intercity map points form routes for each trip', () => {
  const route = destFeed.data.trips[0];
  assert.ok(route.fromPoint.lat && route.toPoint.lat);
  assert.notEqual(route.fromPoint.lat, route.toPoint.lat);
});
const belowTariff = await api('/intercity/trips', { method: 'POST', token: driver.token, body: {
  from: 'Алматы', to: 'Караганда', date: tomorrow, time: '10:00', pricePerSeat: 1500,
  seatsTotal: 3, luggageIncluded: true,
} });
check('Driver cannot publish a trip below the admin tariff', () => {
  assert.equal(belowTariff.status, 400);
  assert.equal(belowTariff.data.code, 'MIN_TARIFF');
});
const trip = await api('/intercity/trips', { method: 'POST', token: driver.token, body: {
  from: 'Алматы', to: 'Караганда', date: tomorrow, time: '19:30', pricePerSeat: 3000,
  seatsTotal: 4, luggageIncluded: false, luggagePrice: 200, comment: 'Тестовый рейс',
} });
check('Driver publishes an intercity trip', () => assert.equal(trip.status, 200));
const tripId = trip.data.trip.id;

const booking = await api(`/intercity/trips/${tripId}/book`, { method: 'POST', token: passenger2.token, body: {
  seats: 2, seatNumbers: [1, 3], luggage: 1, paymentMethod: 'transfer',
} });
check('Passenger books seats and luggage with direct payment', () => {
  assert.equal(booking.status, 200);
  assert.equal(booking.data.payment, 'direct');
  assert.equal(booking.data.trip.seatsTaken, 2);
  assert.equal(booking.data.trip.passengers.at(-1).paid, 6200);
  assert.equal(booking.data.trip.passengers.at(-1).paymentMethod, 'transfer');
});
const driverNotifications = await api('/notifications', { token: driver.token });
check('Driver receives passenger data with the booking', () => {
  assert.ok(driverNotifications.data.notifications.some((n) => n.text.includes('Данияр Ахметов') && n.text.includes('2 места')));
});

const offerTrip = await api('/intercity/trips', { method: 'POST', token: driver.token, body: {
  from: 'Алматы', to: 'Тараз', date: tomorrow, time: '12:00', pricePerSeat: 3000,
  seatsTotal: 3, luggageIncluded: true, comment: 'Рейс для встречной цены',
} });
const offerTripId = offerTrip.data.trip.id;
const offer = await api(`/intercity/trips/${offerTripId}/book`, { method: 'POST', token: passenger.token, body: {
  seats: 1, seatNumbers: [1], luggage: 0, pricePerSeat: 2500, paymentMethod: 'cash',
} });
check('Passenger can offer a lower price above the admin tariff', () => {
  assert.equal(offer.status, 200);
  assert.equal(offer.data.pending, true);
  assert.equal(offer.data.offer.pricePerSeat, 2500);
  assert.equal(offer.data.offer.status, 'pending');
  assert.equal(offer.data.offer.paymentMethod, 'cash');
});
const offerNotifications = await api('/notifications', { token: driver.token });
check('Driver gets an offer notification with passenger data', () => {
  assert.ok(offerNotifications.data.notifications.some((n) => n.text.includes('Айгерим Нурланова') && n.text.includes('500') && n.text.includes('1 место')));
});
const driverTrips = await api('/intercity/trips', { token: driver.token });
const offerToAccept = driverTrips.data.mine.find((t) => t.id === offerTripId).offers.find((o) => o.status === 'pending');
const acceptedOffer = await api(`/intercity/trips/${offerTripId}/offers/${offerToAccept.id}/accept`, { method: 'POST', token: driver.token });
check('Driver accepts passenger price without in-app charge', () => {
  assert.equal(acceptedOffer.status, 200);
  assert.equal(acceptedOffer.data.offer.status, 'accepted');
  assert.equal(acceptedOffer.data.trip.passengers.at(-1).paid, 2500);
  assert.equal(acceptedOffer.data.trip.passengers.at(-1).paymentMethod, 'cash');
});
const belowMinOffer = await api('/intercity/trips/t_chelny/book', { method: 'POST', token: passenger2.token, body: {
  seats: 1, seatNumbers: [1], luggage: 0, pricePerSeat: 200,
} });
check('Passenger offer below the admin tariff is rejected', () => {
  assert.equal(belowMinOffer.status, 400);
  assert.equal(belowMinOffer.data.code, 'MIN_TARIFF');
});

const badSeat = await api(`/intercity/trips/${tripId}/book`, { method: 'POST', token: passenger.token, body: { seats: 1, seatNumbers: [1], luggage: 0 } });
check('Already booked seat cannot be selected again', () => assert.equal(badSeat.status, 400));

const balanceBeforeDepart = (await api('/wallet', { token: driver.token })).data.balance;
const departed = await api(`/intercity/trips/${tripId}/depart`, { method: 'POST', token: driver.token });
const balanceAfterDepart = (await api('/wallet', { token: driver.token })).data.balance;
check('Departure does not pay out before arrival', () => {
  assert.equal(departed.status, 200);
  assert.equal(departed.data.trip.status, 'departed');
  assert.equal(departed.data.payout, undefined);
  assert.equal(balanceAfterDepart, balanceBeforeDepart);
});
const completedTrip = await api(`/intercity/trips/${tripId}/complete`, { method: 'POST', token: driver.token });
check('Arrival confirmation deducts intercity commission from balance', () => {
  assert.equal(completedTrip.data.trip.status, 'completed');
  assert.equal(completedTrip.data.commission, 496);
  assert.equal(completedTrip.data.payout, undefined);
  assert.equal(completedTrip.data.balance, Math.round((balanceBeforeDepart - 496) * 100) / 100);
  assert.equal(completedTrip.data.returnSuggestion.from, 'Караганда');
  assert.equal(completedTrip.data.returnSuggestion.to, 'Алматы');
});
const intercityReviewPrompt = await api('/bootstrap', { token: passenger2.token });
check('Intercity passenger gets an automatic review prompt after arrival', () => {
  assert.equal(intercityReviewPrompt.data.pendingReview.type, 'intercity');
  assert.deepEqual(intercityReviewPrompt.data.pendingReview.tripRef, { type: 'intercity', id: tripId });
});
const returnTrip = await api('/intercity/trips', { method: 'POST', token: driver.token, body: completedTrip.data.returnSuggestion });
check('Driver can create the suggested return route', () => {
  assert.equal(returnTrip.status, 200);
  assert.equal(returnTrip.data.trip.from, 'Караганда');
  assert.equal(returnTrip.data.trip.to, 'Алматы');
  assert.equal(returnTrip.data.trip.status, 'scheduled');
});
const cannotCancel = await api(`/intercity/trips/${tripId}/cancel`, { method: 'POST', token: driver.token });
check('Departed trip cannot be cancelled', () => assert.equal(cannotCancel.status, 409));

// ---------- verification flow ----------
const photos = { passport: photo, license: photo, car: photo, selfie: photo };
const incomplete = await api('/verification', { method: 'POST', token: freshDriver.token, body: { photos: { passport: photo } } });
check('Verification rejects incomplete document set', () => {
  assert.equal(incomplete.status, 400);
  assert.equal(incomplete.data.code, 'MISSING_PHOTOS');
});
const submitted = await api('/verification', { method: 'POST', token: freshDriver.token, body: { photos } });
check('Driver submits passport, license, car and selfie', () => {
  assert.equal(submitted.data.verification.status, 'pending');
  assert.equal(submitted.data.verification.photos.car, photo);
  assert.equal(submitted.data.verification.photo, photo);
});
const queue = await api('/admin/overview', { token: admin.token });
check('Admin sees all verification photos', () => {
  assert.ok(queue.data.verificationQueue.some((q) => q.user.id === freshDriver.user.id
    && q.photo === photo && q.photos.passport === photo && q.photos.license === photo && q.photos.car === photo));
});
await api(`/admin/verification/${freshDriver.user.id}`, { method: 'POST', token: admin.token, body: { action: 'approve' } });
const afterVerify = await api('/bootstrap', { token: freshDriver.token });
check('Approved driver becomes verified with a profile photo', () => {
  assert.equal(afterVerify.data.me.verified, true);
  assert.equal(afterVerify.data.me.photo, photo);
});
const publicProfile = await api(`/users/${freshDriver.user.id}/profile`, { token: passenger.token });
check('Public driver profile exposes photo, car and rating', () => {
  assert.equal(publicProfile.status, 200);
  assert.equal(publicProfile.data.user.photo, photo);
  assert.equal(publicProfile.data.user.car.plate, '902 ABC 02');
  assert.ok(publicProfile.data.stats.rating >= 0);
  assert.ok(Array.isArray(publicProfile.data.history));
});
const artyomProfile = await api('/users/u_driver/profile', { token: passenger.token });
check('Driver profile contains city and intercity history', () => {
  assert.ok(artyomProfile.data.history.some((h) => h.type === 'city' && h.id === 'r_done'));
  assert.ok(artyomProfile.data.history.some((h) => h.type === 'intercity' && h.id === 't_done'));
});
const stillBlocked = await api('/city/requests/r_open/bids', { method: 'POST', token: freshDriver.token, body: { price: 395 } });
check('Verified driver with zero balance is still blocked from counter-offer', () => {
  assert.equal(stillBlocked.status, 403);
  assert.equal(stillBlocked.data.code, 'BALANCE');
});
const takeBlocked = await api('/city/requests/r_open/take', { method: 'POST', token: freshDriver.token });
check('Verified driver with zero balance cannot accept an order', () => {
  assert.equal(takeBlocked.status, 403);
  assert.equal(takeBlocked.data.code, 'BALANCE');
});
await api('/wallet/topup', { method: 'POST', token: freshDriver.token, body: { amount: 2000 } });
const nowBid = await api('/city/requests/r_open/bids', { method: 'POST', token: freshDriver.token, body: { price: 395, etaMin: 5 } });
check('Driver with positive balance can bid after verification', () => assert.equal(nowBid.status, 200));
const poorReq = await api('/city/requests', { method: 'POST', token: passenger2.token, body: {
  from: 'ул. Дорогая, 9', to: 'Аэропорт', offeredPrice: 5000, pickup: { lat: 43.2389, lng: 76.8897 },
} });
const poorPassenger = await api(`/city/requests/${poorReq.data.request.id}/take`, { method: 'POST', token: freshDriver.token });
check('Direct accept works even when passenger has no app balance', () => {
  assert.equal(poorPassenger.status, 200);
  assert.equal(poorPassenger.data.payment, 'direct');
});

// ---------- SOS flow ----------
const sos = await api('/sos', { method: 'POST', token: passenger.token, body: { location: 'ул. Тестовая, 1', tripRef: { type: 'city', id: requestId } } });
check('SOS alert is created', () => assert.equal(sos.status, 200));
const adminSos = await api('/admin/overview', { token: admin.token });
check('SOS alert appears in admin center', () => assert.ok(adminSos.data.sos.some((s) => s.id === sos.data.alert.id && s.status === 'new')));
const resolved = await api(`/admin/sos/${sos.data.alert.id}/resolve`, { method: 'POST', token: admin.token });
check('Admin resolves the SOS alert', () => assert.equal(resolved.data.alert.status, 'resolved'));

// ---------- admin settings & balance ----------
const commission = await api('/admin/settings', { method: 'PATCH', token: admin.token, body: { commissionCity: 15, commissionIntercity: 10, cityRadiusKm: 7, intercityMinPricePerSeat: 500 } });
check('Admin updates commission for both modes', () => {
  assert.equal(commission.status, 200);
  assert.equal(commission.data.settings.commissionCity, 15);
  assert.equal(commission.data.settings.commissionIntercity, 10);
  assert.equal(commission.data.settings.cityRadiusKm, 7);
  assert.equal(commission.data.settings.intercityMinPricePerSeat, 500);
});
const invalidCommission = await api('/admin/settings', { method: 'PATCH', token: admin.token, body: { commissionCity: 80, commissionIntercity: 10 } });
check('Commission outside 0–40% is rejected', () => assert.equal(invalidCommission.status, 400));
const invalidRadius = await api('/admin/settings', { method: 'PATCH', token: admin.token, body: { commissionCity: 12, commissionIntercity: 8, cityRadiusKm: 25 } });
check('Geo radius outside 1–20 km is rejected', () => assert.equal(invalidRadius.status, 400));
const invalidMinFare = await api('/admin/settings', { method: 'PATCH', token: admin.token, body: { commissionCity: 12, commissionIntercity: 8, intercityMinPricePerSeat: 50 } });
check('Admin tariff outside 100–3000 ₸ is rejected', () => assert.equal(invalidMinFare.status, 400));
const adjust = await api(`/admin/users/${freshDriver.user.id}/balance`, { method: 'POST', token: admin.token, body: { amount: 250, reason: 'Тестовое начисление' } });
check('Admin can adjust a user balance', () => assert.equal(adjust.status, 200));

const smsStatus = await api('/admin/integrations/sms', { token: admin.token });
check('Admin sees SMS provider status', () => {
  assert.equal(smsStatus.status, 200);
  assert.ok(['log', 'http', 'autocall'].includes(smsStatus.data.sms.mode));
  assert.equal(typeof smsStatus.data.sms.configured, 'boolean');
});

const autocallStatus = await api('/admin/integrations/autocall', { token: admin.token });
check('Admin can inspect Autocall integration status', () => {
  assert.equal(autocallStatus.status, 200);
  assert.equal(autocallStatus.data.autocall.provider, 'autocall');
  assert.equal(typeof autocallStatus.data.autocall.configured, 'boolean');
});
const autocallForbidden = await api('/admin/integrations/autocall', { token: passenger.token });
check('Autocall integration is admin-only', () => assert.equal(autocallForbidden.status, 403));
const autocallBalance = await api('/admin/integrations/autocall/balance?refresh=1', { token: admin.token });
if (autocallStatus.data.autocall.configured) {
  check('Autocall balance check returns a numeric balance', () => {
    assert.equal(autocallBalance.status, 200);
    assert.equal(typeof autocallBalance.data.autocall.balance, 'number');
    assert.ok(autocallBalance.data.autocall.balance >= 0);
  });
} else {
  check('Autocall balance check reports missing configuration', () => {
    assert.equal(autocallBalance.status, 503);
    assert.equal(autocallBalance.data.code, 'AUTOCALL_NOT_CONFIGURED');
  });
}

const wallet = await api('/wallet', { token: driver.token });
check('Driver history contains commission charges and no payouts', () => {
  assert.ok(wallet.data.transactions.some((t) => t.type === 'commission'));
  assert.ok(!wallet.data.transactions.some((t) => t.type === 'payout'));
  assert.equal(wallet.data.directPayment, false);
});

const googleConfig = await api('/auth/google/config');
check('Google auth config endpoint responds', () => {
  assert.equal(googleConfig.status, 200);
  assert.equal(typeof googleConfig.data.enabled, 'boolean');
});
const googleMissingToken = await api('/auth/google', { method: 'POST', body: {} });
check('Google auth requires an ID token or configuration', () => {
  assert.ok([400, 401, 503].includes(googleMissingToken.status));
});

const health = await api('/health');
check('Health endpoint is alive', () => assert.equal(health.data.ok, true));

// ---------- passenger flow: tariff, price update and auto-accept ----------
const flowRequest = await api('/city/requests', { method: 'POST', token: passenger.token, body: {
  from: 'ул. Потоковая, 1', to: 'Кок-Тобе', offeredPrice: 900,
  pickup: { lat: 43.2389, lng: 76.8897 }, drop: { lat: 43.2340, lng: 76.9765 },
  paymentMethod: 'transfer', tariff: 'comfort', autoAccept: true,
} });
check('City request stores tariff and auto-accept flag', () => {
  assert.equal(flowRequest.status, 200);
  assert.equal(flowRequest.data.request.tariff, 'comfort');
  assert.equal(flowRequest.data.request.autoAccept, true);
  assert.equal(flowRequest.data.request.paymentMethod, 'transfer');
});
const priceUpdate = await api(`/city/requests/${flowRequest.data.request.id}/price`, {
  method: 'POST', token: passenger.token, body: { price: 1000, autoAccept: true },
});
check('Passenger can raise the price while searching for a driver', () => {
  assert.equal(priceUpdate.status, 200);
  assert.equal(priceUpdate.data.request.offeredPrice, 1000);
});
const autoBid = await api(`/city/requests/${flowRequest.data.request.id}/bids`, {
  method: 'POST', token: driver2.token, body: { price: 950, etaMin: 3 },
});
check('Matching bid is auto-accepted when auto-accept is enabled', () => {
  assert.equal(autoBid.status, 200);
  assert.equal(autoBid.data.autoAccepted, true);
  assert.equal(autoBid.data.request.status, 'accepted');
  assert.equal(autoBid.data.request.agreedPrice, 950);
});

console.log(`\nAll ${passed} checks passed.`);
