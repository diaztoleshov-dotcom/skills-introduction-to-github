import { esc, money, stars } from './ui.js';

export function cityMapShell({ drivers = 0, routes = 0, active = false }) {
  return `<div class="map-card">
    <div class="map-head">
      <div>
        <div class="map-title"><span class="map-live"></span> Карта города</div>
        <div class="map-sub">Маршруты, точки подачи и таксисты онлайн</div>
      </div>
      <div class="map-counters">
        <span class="pill green">${drivers} такси</span>
        <span class="pill yellow">${routes} маршрут${routes === 1 ? '' : 'а'}</span>
      </div>
    </div>
    <div class="map-canvas" id="city-map"></div>
    <div class="map-foot">
      <span><i class="lg-point pickup"></i> Подача</span>
      <span><i class="lg-point drop"></i> Назначение</span>
      <span><i class="lg-driver"></i> Таксист</span>
      ${active ? '<span class="pill yellow" style="margin-left:auto">активная поездка</span>' : ''}
    </div>
  </div>`;
}

export function mountCityMap(container, data, { onRequest } = {}) {
  const el = container.querySelector('#city-map');
  if (!el) return;
  if (el._ktMap) { el._ktMap.remove(); el._ktMap = null; }
  if (!window.L) {
    el.innerHTML = `<div class="map-fallback"><b>Карта загружается</b><span>Проверьте соединение и обновите экран</span></div>`;
    return;
  }
  const L = window.L;
  const map = L.map(el, {
    zoomControl: false,
    attributionControl: true,
    scrollWheelZoom: false,
    doubleClickZoom: true,
    tap: true,
  });
  el._ktMap = map;
  map.setView([data.center?.lat || 55.7961, data.center?.lng || 49.1064], data.zoom || 12);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap',
  }).addTo(map);

  L.control.zoom({ position: 'bottomright' }).addTo(map);

  const bounds = [];
  const routeLayer = L.layerGroup().addTo(map);
  (data.requests || []).forEach((r) => {
    if (!r.pickupPoint || !r.dropPoint) return;
    const p = [r.pickupPoint.lat, r.pickupPoint.lng];
    const d = [r.dropPoint.lat, r.dropPoint.lng];
    bounds.push(p, d);
    const active = data.activeId === r.id;
    L.polyline([p, d], {
      color: '#0b0d11', weight: active ? 9 : 7, opacity: 0.55, lineCap: 'round',
    }).addTo(routeLayer);
    L.polyline([p, d], {
      color: active ? '#ffd60a' : '#63a9ff', weight: active ? 5 : 3.5, opacity: active ? 1 : 0.75,
      dashArray: active ? null : '8 8', lineCap: 'round',
    }).addTo(routeLayer);
    const pickup = L.marker(p, {
      icon: L.divIcon({ className: '', html: '<div class="kt-point pickup">A</div>', iconSize: [28, 28], iconAnchor: [14, 14] }),
      keyboard: false,
    }).addTo(routeLayer);
    const drop = L.marker(d, {
      icon: L.divIcon({ className: '', html: '<div class="kt-point drop">B</div>', iconSize: [28, 28], iconAnchor: [14, 14] }),
      keyboard: false,
    }).addTo(routeLayer);
    const label = `<div class="kt-popup"><b>${esc(r.from)} → ${esc(r.to)}</b><span>${money(r.price || r.offeredPrice || 0)} · ${r.status === 'open' ? 'ждёт ставки' : 'в поездке'}</span></div>`;
    pickup.bindTooltip(label, { direction: 'top', offset: [0, -10], className: 'kt-tip' });
    drop.bindTooltip(label, { direction: 'top', offset: [0, -10], className: 'kt-tip' });
    if (onRequest) {
      pickup.on('click', () => onRequest(r));
      drop.on('click', () => onRequest(r));
    }
  });

  (data.drivers || []).forEach((d) => {
    if (!d.location) return;
    const p = [d.location.lat, d.location.lng];
    bounds.push(p);
    const html = d.photo
      ? `<div class="kt-driver"><img src="${esc(d.photo)}" alt="" /></div>`
      : `<div class="kt-driver"><span>${esc((d.name || 'Т').slice(0, 1))}</span></div>`;
    const marker = L.marker(p, {
      icon: L.divIcon({ className: '', html, iconSize: [38, 38], iconAnchor: [19, 40] }),
      keyboard: false,
    }).addTo(map);
    marker.bindTooltip(`<div class="kt-popup"><b>${esc(d.name)}</b><span>${esc(d.car?.model || 'Такси')} ${esc(d.car?.plate || '')}</span><span>${stars(d.rating || 0)}</span></div>`, {
      direction: 'top', offset: [0, -16], className: 'kt-tip',
    });
  });

  if (bounds.length) {
    map.fitBounds(bounds, { padding: [58, 58], maxZoom: 13 });
  }
  setTimeout(() => map.invalidateSize(), 220);
  setTimeout(() => map.invalidateSize(), 800);
  return map;
}
