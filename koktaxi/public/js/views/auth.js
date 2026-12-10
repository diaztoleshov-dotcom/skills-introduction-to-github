import { auth, setToken } from '../api.js';
import { icon, toast } from '../ui.js';
import { getLang, setLang, tr, applyI18n } from '../i18n.js';

export default function renderAuth(root) {
  let mode = 'login';
  let role = 'passenger';
  let phone = '';
  let step = 'phone';
  let timerId = null;
  let photoData = '';
  let cooldown = 0;
  let demoCode = '';

  const draw = () => {
    const lang = getLang();
    root.innerHTML = `
      <div class="auth auth-mobile">
        <div class="auth-top">
          <div class="brand">
            <div class="brand-mark">K</div>
            <div><div class="brand-name">KOK<span>TAXI</span></div><div class="brand-tag">${tr('Казахстан · KZT', 'Қазақстан · KZT')}</div></div>
          </div>
          <div class="lang-switch auth-lang">
            <button data-lang="ru" class="${lang === 'ru' ? 'active' : ''}">РУ</button>
            <button data-lang="kk" class="${lang === 'kk' ? 'active' : ''}">ҚАЗ</button>
          </div>
        </div>

        <div class="auth-visual">
          <div class="auth-glow"></div>
          <div class="auth-map-lines"></div>
          <div class="auth-pin">${icon('car', 'lg')}</div>
          <h1>${tr('Такси по Казахстану', 'Қазақстан бойынша такси')}</h1>
          <p>${tr('Город с торгами и межгород с фиксированной ценой. Оплата водителю напрямую.', 'Саудаласатын қала және белгіленген бағамен қалааралық. Жүргізушіге тікелей төлем.')}</p>
        </div>

        <div class="auth-card mobile-card">
          <div class="auth-tabs">
            <button data-tab="login" class="${mode === 'login' ? 'active' : ''}">${tr('Вход', 'Кіру')}</button>
            <button data-tab="register" class="${mode === 'register' ? 'active' : ''}">${tr('Регистрация', 'Тіркелу')}</button>
          </div>
          <div id="auth-error"></div>

          <form id="login-form" class="${mode === 'login' ? '' : 'hide'}">
            <h2>${step === 'phone' ? tr('Вход по номеру', 'Нөмір арқылы кіру') : tr('Введите код из SMS', 'SMS кодын енгізіңіз')}</h2>
            <p class="lead">${step === 'phone' ? tr('Отправим одноразовый код. Пароль не нужен.', 'Бір реттік код жібереміз. Құпиясөз қажет емес.') : `${tr('Код отправлен на', 'Код жіберілді')} ${phone}`}</p>
            <div class="field">
              <label>${tr('Номер телефона', 'Телефон нөмірі')}</label>
              <div class="input-group">${icon('phone')}<input class="input" id="login-phone" value="${phone}" placeholder="+7 700 000 00 00" autocomplete="tel" inputmode="tel" ${step === 'code' ? 'disabled' : ''} /></div>
            </div>
            <div class="field ${step === 'code' ? '' : 'hide'}" id="login-code-field">
              <label>${tr('Код из SMS', 'SMS коды')}</label>
              <div class="input-group">${icon('lock')}<input class="input code-input" id="login-code" inputmode="numeric" maxlength="6" placeholder="••••••" autocomplete="one-time-code" /></div>
              ${step === 'code' && demoCode ? `<div class="auth-note demo-code">${icon('shield', 'sm')} ${tr('Демо-SMS: код', 'Демо-SMS: код')} <b>${demoCode}</b> ${tr('— уже подставлен', '— қойылды')}</div>` : ''}
            </div>
            <button class="btn btn-primary btn-lg btn-block" type="submit" id="login-btn">
              ${step === 'phone' ? tr('Получить код', 'Код алу') : tr('Войти', 'Кіру')} ${icon('arrow-right', 'sm')}
            </button>
            ${step === 'code' ? `<button class="btn btn-ghost btn-block" type="button" id="login-resend">${tr('Отправить код ещё раз', 'Кодты қайта жіберу')}</button>
            <button class="btn btn-ghost btn-block" type="button" id="login-back">${tr('Изменить номер', 'Нөмірді өзгерту')}</button>` : ''}
            <div class="auth-note">${icon('shield', 'sm')} ${tr('Код действует 5 минут. Никому его не сообщайте.', 'Код 5 минут жарамды. Оны ешкімге айтпаңыз.')}</div>
          </form>

          <form id="register-form" class="${mode === 'register' ? '' : 'hide'}">
            <h2>${step === 'phone' ? tr('Создать аккаунт', 'Аккаунт жасау') : tr('Подтвердите номер', 'Нөмірді растаңыз')}</h2>
            <p class="lead">${step === 'phone' ? tr('Пассажир получает доступ сразу. Водитель проходит верификацию внутри приложения.', 'Жолаушы бірден қол жеткізеді. Жүргізуші қосымша ішінде верификациядан өтеді.') : `${tr('Код отправлен на', 'Код жіберілді')} ${phone}`}</p>
            <div class="${step === 'code' ? 'hide' : ''}" id="reg-main-fields">
              <div class="field">
                <label>${tr('Я регистрируюсь как', 'Мен тіркелемін')}</label>
                <div class="segmented wide" id="role-switch">
                  <button type="button" data-role="passenger" class="${role === 'passenger' ? 'active' : ''}">${icon('user', 'sm')} ${tr('Пассажир', 'Жолаушы')}</button>
                  <button type="button" data-role="driver" class="${role === 'driver' ? 'active' : ''}">${icon('car', 'sm')} ${tr('Водитель', 'Жүргізуші')}</button>
                </div>
              </div>
              <div class="field">
                <label>${tr('Имя и фамилия', 'Аты-жөні')}</label>
                <div class="input-group">${icon('user')}<input class="input" id="reg-name" placeholder="${tr('Айгерим Нурланова', 'Айгерим Нұрланова')}" autocomplete="name" /></div>
              </div>
              <div class="field">
                <label>${tr('Номер телефона', 'Телефон нөмірі')}</label>
                <div class="input-group">${icon('phone')}<input class="input" id="reg-phone" value="${phone}" placeholder="+7 700 000 00 00" autocomplete="tel" inputmode="tel" /></div>
              </div>
              <div id="reg-passenger-fields" class="${role === 'passenger' ? '' : 'hide'}">
                <div class="field">
                  <label>${tr('Дата рождения', 'Туған күні')}</label>
                  <div class="input-group">${icon('calendar')}<input class="input" id="reg-birth" type="date" /></div>
                </div>
                <div class="field">
                  <label>${tr('Фото профиля', 'Профиль суреті')}</label>
                  <label class="photo-upload compact" for="reg-photo">
                    <input type="file" id="reg-photo" accept="image/*" />
                    <span class="photo-preview" id="reg-photo-preview">${icon('camera', 'lg')}<b>${tr('Добавить фото', 'Сурет қосу')}</b><small>${tr('Селфи или портрет', 'Селфи немесе портрет')}</small></span>
                  </label>
                </div>
              </div>
            </div>
            <div class="field ${step === 'code' ? '' : 'hide'}" id="reg-code-field">
              <label>${tr('Код подтверждения', 'Растау коды')}</label>
              <div class="input-group">${icon('lock')}<input class="input code-input" id="reg-code" inputmode="numeric" maxlength="6" placeholder="••••••" autocomplete="one-time-code" /></div>
              ${step === 'code' && demoCode ? `<div class="auth-note demo-code">${icon('shield', 'sm')} ${tr('Демо-SMS: код', 'Демо-SMS: код')} <b>${demoCode}</b> ${tr('— уже подставлен', '— қойылды')}</div>` : ''}
            </div>
            <button class="btn btn-primary btn-lg btn-block" type="submit" id="reg-btn">
              ${step === 'phone' ? tr('Получить код', 'Код алу') : tr('Создать аккаунт', 'Аккаунт жасау')} ${icon('arrow-right', 'sm')}
            </button>
            ${step === 'code' ? `<button class="btn btn-ghost btn-block" type="button" id="reg-resend">${tr('Отправить код ещё раз', 'Кодты қайта жіберу')}</button>
            <button class="btn btn-ghost btn-block" type="button" id="reg-back">${tr('Назад', 'Артқа')}</button>` : ''}
            <div class="auth-note">${icon('shield', 'sm')} ${tr('SMS подтверждает номер. Код действует 5 минут.', 'SMS нөмірді растайды. Код 5 минут жарамды.')}</div>
          </form>
        </div>

        <div class="auth-foot mobile-foot">
          <span>© 2026 KokTaxi</span>
          <span>${tr('Алматы · Казахстан', 'Алматы · Қазақстан')}</span>
          <span>KZT ₸</span>
        </div>
      </div>`;
    applyI18n(root);
    bind();
  };

  const errorBox = () => root.querySelector('#auth-error');
  const showError = (msg) => { errorBox().innerHTML = `<div class="form-error">${msg}</div>`; };
  const clearError = () => { errorBox().innerHTML = ''; };

  const startCooldown = () => {
    cooldown = 45;
    clearInterval(timerId);
    const resend = root.querySelector(mode === 'login' ? '#login-resend' : '#reg-resend');
    if (!resend) return;
    const base = tr('Отправить код ещё раз', 'Кодты қайта жіберу');
    const tick = () => {
      if (cooldown <= 0) {
        clearInterval(timerId);
        resend.disabled = false;
        resend.textContent = base;
        return;
      }
      resend.disabled = true;
      resend.textContent = `${base} · ${cooldown} ${tr('с', 'с')}`;
      cooldown -= 1;
    };
    tick();
    timerId = setInterval(tick, 1000);
  };

  const bind = () => {
    root.querySelectorAll('[data-lang]').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.lang === getLang()) return;
      setLang(b.dataset.lang);
      draw();
    }));
    root.querySelectorAll('[data-tab]').forEach((tab) => tab.addEventListener('click', () => {
      mode = tab.dataset.tab; step = 'phone'; clearError(); draw();
    }));
    root.querySelectorAll('[data-role]').forEach((btn) => btn.addEventListener('click', () => {
      role = btn.dataset.role;
      root.querySelectorAll('[data-role]').forEach((b) => b.classList.toggle('active', b.dataset.role === role));
      root.querySelector('#reg-passenger-fields').classList.toggle('hide', role !== 'passenger');
    }));
    const photo = root.querySelector('#reg-photo');
    if (photo) photo.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (!file.type.startsWith('image/')) return toast(tr('Выберите изображение', 'Сурет таңдаңыз'), 'error');
      const reader = new FileReader();
      reader.onload = () => {
        photoData = String(reader.result);
        root.querySelector('#reg-photo-preview').innerHTML = `<img src="${photoData}" alt="" /><span>${tr('Изменить фото', 'Суретті өзгерту')}</span>`;
      };
      reader.readAsDataURL(file);
    });

    root.querySelector('#login-form').addEventListener('submit', async (e) => {
      e.preventDefault(); clearError();
      const btn = root.querySelector('#login-btn');
      btn.disabled = true;
      try {
        if (step === 'phone') {
          phone = root.querySelector('#login-phone').value.trim();
          const res = await auth.requestSms(phone, 'login');
          demoCode = res.debugCode || '';
          toast(demoCode ? tr(`Демо-SMS: код ${demoCode}. Подставлен автоматически.`, `Демо-SMS: код ${demoCode}. Автоматически қойылды.`) : tr(`SMS отправлено. Код действует ${Math.round((res.expiresIn || 300) / 60)} мин.`, `SMS жіберілді. Код ${Math.round((res.expiresIn || 300) / 60)} мин жарамды.`), 'success');
          step = 'code'; draw();
          if (demoCode) root.querySelector('#login-code').value = demoCode;
          setTimeout(() => root.querySelector('#login-code')?.focus(), 80);
          startCooldown();
        } else {
          const res = await auth.login(phone, root.querySelector('#login-code').value.trim());
          finish(res);
        }
      } catch (err) {
        showError(err.message); btn.disabled = false;
      }
    });

    root.querySelector('#register-form').addEventListener('submit', async (e) => {
      e.preventDefault(); clearError();
      const btn = root.querySelector('#reg-btn');
      btn.disabled = true;
      try {
        if (step === 'phone') {
          phone = root.querySelector('#reg-phone').value.trim();
          const payload = {
            name: root.querySelector('#reg-name').value.trim(),
            phone,
            role,
            birthDate: role === 'passenger' ? root.querySelector('#reg-birth').value : undefined,
            photo: role === 'passenger' ? photoData : undefined,
          };
          if (!payload.name) throw new Error(tr('Укажите имя и фамилию', 'Аты-жөнін жазыңыз'));
          if (role === 'passenger' && !payload.birthDate) throw new Error(tr('Укажите дату рождения', 'Туған күнін жазыңыз'));
          if (role === 'passenger' && !payload.photo) throw new Error(tr('Добавьте фото профиля', 'Профиль суретін қосыңыз'));
          sessionStorage.setItem('koktaxi_reg', JSON.stringify(payload));
          const res = await auth.requestSms(phone, 'register');
          demoCode = res.debugCode || '';
          toast(demoCode ? tr(`Демо-SMS: код ${demoCode}. Подставлен автоматически.`, `Демо-SMS: код ${demoCode}. Автоматически қойылды.`) : tr(`SMS отправлено. Код действует ${Math.round((res.expiresIn || 300) / 60)} мин.`, `SMS жіберілді. Код ${Math.round((res.expiresIn || 300) / 60)} мин жарамды.`), 'success');
          step = 'code'; draw();
          if (demoCode) root.querySelector('#reg-code').value = demoCode;
          setTimeout(() => root.querySelector('#reg-code')?.focus(), 80);
          startCooldown();
        } else {
          const payload = JSON.parse(sessionStorage.getItem('koktaxi_reg') || '{}');
          payload.code = root.querySelector('#reg-code').value.trim();
          const res = await auth.register(payload);
          sessionStorage.removeItem('koktaxi_reg');
          finish(res);
        }
      } catch (err) {
        showError(err.message); btn.disabled = false;
      }
    });

    const resend = async (purpose) => {
      try {
        const res = await auth.requestSms(phone, purpose);
        demoCode = res.debugCode || '';
        toast(demoCode ? tr(`Демо-SMS: код ${demoCode}. Подставлен автоматически.`, `Демо-SMS: код ${demoCode}. Автоматически қойылды.`) : tr('SMS отправлено повторно', 'SMS қайта жіберілді'), 'success');
        draw();
        const input = root.querySelector(purpose === 'login' ? '#login-code' : '#reg-code');
        if (input && demoCode) input.value = demoCode;
        startCooldown();
      } catch (err) { showError(err.message); }
    };
    root.querySelector('#login-resend')?.addEventListener('click', () => resend('login'));
    root.querySelector('#reg-resend')?.addEventListener('click', () => resend('register'));
    root.querySelector('#login-back')?.addEventListener('click', () => { step = 'phone'; draw(); });
    root.querySelector('#reg-back')?.addEventListener('click', () => { step = 'phone'; draw(); });
  };

  const finish = (res) => {
    setToken(res.token);
    toast(tr(`Добро пожаловать, ${res.user.name.split(' ')[0]}!`, `Қош келдіңіз, ${res.user.name.split(' ')[0]}!`), 'success');
    window.dispatchEvent(new CustomEvent('koktaxi:authed'));
  };

  draw();
  return () => clearInterval(timerId);
}
