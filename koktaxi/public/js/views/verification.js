import { api } from '../api.js';
import { icon, esc, badge, toast, empty, spinnerBlock, modal, bind } from '../ui.js';

const STEPS = [
  { key: 'passport', title: 'Паспорт', short: 'Паспорт', icon: 'user', frame: 'doc',
    hint: 'Разворот с фотографией и данными. Без бликов, все углы в кадре.',
    tips: ['Разворот с фото', 'Данные читаемы', 'Без бликов и обрезанных углов'] },
  { key: 'license', title: 'Водительское удостоверение', short: 'Права', icon: 'badge-check', frame: 'doc',
    hint: 'Лицевая сторона удостоверения целиком, серия и категории читаемы.',
    tips: ['Удостоверение целиком', 'Фото и серия видны', 'Категории не закрыты'] },
  { key: 'car', title: 'Автомобиль', short: 'Авто', icon: 'car', frame: 'car',
    hint: 'Фото автомобиля спереди-сбоку, виден госномер и марка.',
    tips: ['Авто целиком', 'Госномер читаем', 'Совпадает с профилем'] },
  { key: 'selfie', title: 'Селфи водителя', short: 'Селфи', icon: 'camera', frame: 'face',
    hint: 'Лицо анфас без маски, очков и головного убора. Хорошее освещение.',
    tips: ['Лицо анфас', 'Без маски и очков', 'Только вы в кадре'] },
];

function docTiles(photos = {}) {
  return STEPS.map((step) => photos[step.key]
    ? `<div class="verify-doc"><img src="${esc(photos[step.key])}" alt="${esc(step.title)}" /><span>${esc(step.short)}</span></div>`
    : `<div class="verify-doc missing" title="${esc(step.title)}">${icon(step.icon, 'lg')}</div>`).join('');
}

function docGallery(photos = {}) {
  if (!Object.keys(photos).length) return '';
  return `<div class="verify-docs">${docTiles(photos)}</div>`;
}

export default async function renderVerification(root, ctx) {
  root.innerHTML = spinnerBlock('Проверяем статус верификации…');
  let data;
  try { data = await api('/verification'); } catch (e) {
    root.innerHTML = empty('sos', 'Не удалось загрузить статус', e.message); return;
  }
  const v = data.verification || { status: 'none' };
  const photos = v.photos || (v.photo ? { selfie: v.photo } : {});
  const approved = v.status === 'approved';
  const pending = v.status === 'pending';
  const rejected = v.status === 'rejected';
  const captured = STEPS.filter((s) => photos[s.key]).length;

  root.innerHTML = `
    <div class="verify-hero">
      <div class="card" style="display:flex;flex-direction:column">
        <div class="card-head">
          <div>
            <div class="card-title">${icon('camera', 'sm')} Верификация водителя</div>
            <div class="card-sub">Пошаговые фото документов, автомобиля и селфи</div>
          </div>
          ${badge(v.status)}
        </div>

        ${approved ? `
          <div class="notice" style="background:var(--green-soft);border-color:rgba(61,220,151,.25);color:#a9f3cf;margin-bottom:16px">
            ${icon('shield', 'sm')}<div><b>Документы и автомобиль проверены.</b> Доступ к городским заказам и межгородским рейсам открыт.</div>
          </div>` : pending ? `
          <div class="notice yellow" style="margin-bottom:16px">
            ${icon('clock', 'sm')}<div><b>Документы на проверке.</b> Администратор проверит паспорт, права, авто и селфи. Обычно это занимает до 15 минут.</div>
          </div>` : rejected ? `
          <div class="notice" style="background:var(--red-soft);border-color:rgba(255,95,102,.25);color:#ffb3b6;margin-bottom:16px">
            ${icon('sos', 'sm')}<div><b>Верификация отклонена.</b> Переснимите документы и автомобиль: все данные должны быть читаемы.</div>
          </div>` : `
          <div class="notice yellow" style="margin-bottom:16px">
            ${icon('info', 'sm')}<div><b>Проверка ещё не пройдена.</b> Сделайте 4 фото: паспорт, права, автомобиль и селфи. Это займёт около 2 минут.</div>
          </div>`}

        ${docGallery(photos)}

        <div class="row between" style="margin:12px 0 4px">
          <span class="muted small">Заполнено ${captured} из 4 шагов</span>
          <span class="pill ${captured === 4 ? 'green' : 'yellow'}">${captured}/4</span>
        </div>
        <div class="verify-progress" style="margin-bottom:16px">
          ${STEPS.map((s, i) => `<i class="${photos[s.key] ? 'done' : i === captured ? 'active' : ''}" style="width:100%"></i>`).join('')}
        </div>

        <div class="row wrap" style="gap:9px;margin-top:auto">
          ${!approved ? `<button class="btn btn-primary" data-verify-start>${icon('camera', 'sm')} ${pending ? 'Переснять документы' : rejected ? 'Пройти заново' : 'Начать проверку'}</button>` : ''}
          <a class="btn btn-ghost" href="#/profile">${icon('user', 'sm')} В профиль</a>
          ${approved ? `<span class="pill green">${icon('badge-check', 'sm')} проверен</span>` : ''}
        </div>
      </div>

      <div class="stack">
        <div class="card">
          <div class="card-head" style="margin-bottom:12px"><div><div class="card-title">${icon('shield', 'sm')} 4 шага проверки</div><div class="card-sub">Данные видит только администратор</div></div></div>
          <div class="verify-steps">
            ${STEPS.map((s, i) => `<div class="v-step"><i>${photos[s.key] ? '✓' : i + 1}</i><div><b>${esc(s.title)}</b><span>${esc(s.hint)}</span></div></div>`).join('')}
            <div class="v-step"><i>5</i><div><b>Решение администратора</b><span>После одобрения открываются город и межгород</span></div></div>
          </div>
          <div class="divider"></div>
          <div class="row" style="gap:9px;color:var(--muted)">
            ${icon('lock', 'sm')}
            <span class="tiny">Фото хранятся в защищённом виде. Паспорт и права не показываются пассажирам.</span>
          </div>
        </div>
        <div class="card tight">
          <div class="row between"><div><b class="small">Автомобиль</b><div class="tiny muted">${esc(data.car?.model || 'Не указан')} · ${esc(data.car?.plate || '')}</div></div><span class="pill ${data.car?.plate ? 'green' : 'yellow'}">${data.car?.plate ? 'указан' : 'добавьте номер'}</span></div>
        </div>
        <div class="card tight">
          <div class="row between"><div><b class="small">Баланс</b><div class="tiny muted">Комиссия удерживается после поездки</div></div><b>${ctx.me.balance.toLocaleString('ru-RU')} ₸</b></div>
        </div>
      </div>
    </div>`;

  bind(root, '[data-verify-start]', 'click', () => verificationWizard(ctx, photos));
}

function verificationWizard(ctx, initialPhotos = {}) {
  let stream = null;
  let stepIndex = 0;
  let photos = { ...initialPhotos };
  const stop = () => { if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; } };

  const m = modal({
    title: 'Верификация водителя', subtitle: '4 шага: документы, автомобиль и селфи',
    size: 'wide', iconName: 'camera', onClose: stop,
    body: `
      <div class="verify-wizard-head">
        <div>
          <div class="verify-step-name" id="verify-step-name"></div>
          <div class="hint" id="verify-step-hint"></div>
        </div>
        <div class="verify-progress" id="verify-progress">${STEPS.map(() => '<i></i>').join('')}</div>
      </div>
      <div class="grid-2" style="gap:18px;align-items:start">
        <div>
          <div class="camera-box" id="cam-box">
            <video id="cam-video" autoplay playsinline muted></video>
            <div class="verify-frame-doc hide" id="cam-frame"></div>
            <div class="cam-hint" id="cam-hint">${icon('camera', 'xl')}<b style="color:var(--text)">Запрашиваем доступ к камере…</b><span class="small">Разрешите использование камеры в браузере</span></div>
            <button class="cam-shutter hide" id="cam-shutter" aria-label="Сделать фото"></button>
          </div>
          <div class="row" style="gap:8px;margin-top:10px;justify-content:center">
            <button class="btn btn-sm btn-soft hide" id="cam-retake">${icon('refresh', 'sm')} Переснять</button>
            <label class="btn btn-sm btn-ghost" style="margin:0">${icon('camera', 'sm')} Загрузить фото<input type="file" id="cam-file" accept="image/*" style="display:none" /></label>
          </div>
        </div>
        <div class="stack">
          <div>
            <div class="row between" style="margin-bottom:7px"><span class="small muted">Фото проверки</span><span class="pill yellow" id="verify-count">0/4</span></div>
            <div class="verify-docs" id="verify-grid" style="grid-template-columns:repeat(2,1fr)">${docTiles(photos)}</div>
          </div>
          <div class="summary-box" id="verify-tips"></div>
          <div class="notice yellow">${icon('lock', 'sm')}<div>Фото документов и авто увидит только администратор. После проверки селфи станет вашим фото в профиле.</div></div>
          <div class="modal-foot" style="padding:6px 0 0">
            <button class="btn btn-ghost" data-modal-close>Отмена</button>
            <button class="btn btn-primary" id="verify-next" disabled>Далее</button>
          </div>
        </div>
      </div>`,
    onMount(el, close) {
      const video = el.querySelector('#cam-video');
      const hint = el.querySelector('#cam-hint');
      const shutter = el.querySelector('#cam-shutter');
      const retake = el.querySelector('#cam-retake');
      const frame = el.querySelector('#cam-frame');
      const next = el.querySelector('#verify-next');
      const box = el.querySelector('#cam-box');

      const hidePreview = () => {
        box.querySelector('img.preview')?.remove();
        video.classList.remove('hide');
        frame.classList.remove('hide');
        hint.classList.add('hide');
      };

      const renderStep = () => {
        const step = STEPS[stepIndex];
        el.querySelector('#verify-step-name').innerHTML = `${icon(step.icon, 'sm')} Шаг ${stepIndex + 1} из 4 · ${esc(step.title)}`;
        el.querySelector('#verify-step-hint').textContent = step.hint;
        el.querySelector('#verify-progress').innerHTML = STEPS.map((s, i) => `<i class="${photos[s.key] ? 'done' : i === stepIndex ? 'active' : ''}"></i>`).join('');
        el.querySelector('#verify-grid').innerHTML = docTiles(photos);
        el.querySelector('#verify-count').textContent = `${STEPS.filter((s) => photos[s.key]).length}/4`;
        el.querySelector('#verify-tips').innerHTML = `<div class="row" style="gap:9px;margin-bottom:8px">${icon('shield', 'sm')}<b class="small">Требования к шагу</b></div>${step.tips.map((t) => `<div class="v-step" style="margin-top:6px"><i>✓</i><div><b>${esc(t)}</b></div></div>`).join('')}`;
        frame.className = step.frame === 'face' ? 'face-frame' : `verify-frame-${step.frame}`;
        frame.classList.toggle('hide', !video.videoWidth);
        next.innerHTML = stepIndex === STEPS.length - 1 ? `${icon('check', 'sm')} Отправить на проверку` : `${icon('arrow-right', 'sm')} Далее`;
        next.disabled = !photos[step.key];
        hidePreview();
      };

      const showPreview = (dataUrl) => {
        photos[STEPS[stepIndex].key] = dataUrl;
        video.classList.add('hide');
        frame.classList.add('hide');
        let img = box.querySelector('img.preview');
        if (!img) { img = document.createElement('img'); img.className = 'preview'; box.appendChild(img); }
        img.src = dataUrl;
        shutter.classList.add('hide');
        retake.classList.remove('hide');
        hint.classList.add('hide');
        next.disabled = false;
        el.querySelector('#verify-grid').innerHTML = docTiles(photos);
        el.querySelector('#verify-count').textContent = `${STEPS.filter((s) => photos[s.key]).length}/4`;
        el.querySelector('#verify-progress').innerHTML = STEPS.map((s, i) => `<i class="${photos[s.key] ? 'done' : i === stepIndex ? 'active' : ''}"></i>`).join('');
      };

      const start = async () => {
        stop();
        const step = STEPS[stepIndex];
        hint.innerHTML = `${icon('camera', 'xl')}<b style="color:var(--text)">Запрашиваем доступ к камере…</b><span class="small">Разрешите использование камеры</span>`;
        hint.classList.remove('hide');
        shutter.classList.add('hide');
        retake.classList.add('hide');
        try {
          if (!navigator.mediaDevices?.getUserMedia) throw new Error('unsupported');
          const constraints = { video: { facingMode: step.key === 'selfie' ? 'user' : 'environment', width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false };
          try { stream = await navigator.mediaDevices.getUserMedia(constraints); }
          catch { stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false }); }
          video.srcObject = stream;
          await video.play().catch(() => {});
          hint.classList.add('hide');
          shutter.classList.remove('hide');
          frame.classList.remove('hide');
        } catch {
          hint.innerHTML = `${icon('camera', 'xl')}<b style="color:var(--text)">Камера недоступна</b><span class="small">Разрешите доступ в браузере или загрузите фото кнопкой ниже</span>`;
          hint.classList.remove('hide');
          shutter.classList.add('hide');
        }
      };

      shutter.addEventListener('click', () => {
        if (!video.videoWidth) return toast('Камера ещё не готова', 'error');
        const canvas = document.createElement('canvas');
        canvas.width = 720; canvas.height = 540;
        canvas.getContext('2d').drawImage(video, 0, 0, video.videoWidth, video.videoHeight, 0, 0, 720, 540);
        showPreview(canvas.toDataURL('image/jpeg', 0.82));
        stop();
      });

      retake.addEventListener('click', () => {
        delete photos[STEPS[stepIndex].key];
        el.querySelector('#verify-grid').innerHTML = docTiles(photos);
        next.disabled = true;
        start();
      });

      el.querySelector('#cam-file').addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (!file.type.startsWith('image/')) return toast('Выберите изображение', 'error');
        const reader = new FileReader();
        reader.onload = () => { stop(); showPreview(String(reader.result)); };
        reader.readAsDataURL(file);
      });

      next.addEventListener('click', async () => {
        if (!photos[STEPS[stepIndex].key]) return;
        if (stepIndex < STEPS.length - 1) {
          stepIndex += 1;
          renderStep();
          start();
          return;
        }
        const missing = STEPS.filter((s) => !photos[s.key]);
        if (missing.length) return toast(`Не хватает фото: ${missing.map((s) => s.short).join(', ')}`, 'error');
        next.disabled = true;
        next.textContent = 'Отправляем…';
        try {
          await api('/verification', { method: 'POST', body: { photos } });
          stop();
          toast('Документы отправлены. Ожидайте проверки администратора.', 'success');
          close();
          await ctx.refresh();
          ctx.reload();
        } catch (e) {
          toast(e.message, 'error');
          next.disabled = false;
          next.innerHTML = `${icon('check', 'sm')} Отправить на проверку`;
        }
      });

      renderStep();
      start();
    },
  });
  return m;
}
