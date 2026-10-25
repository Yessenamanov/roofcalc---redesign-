// Delivery only. Calculation inputs/snapshots never leave the calculator.
const VERSION = document.querySelector('meta[name="roof-build"]').content;
const supported=Boolean(navigator.serviceWorker && isSecureContext);
const base = new URL('../', import.meta.url);
const panel = document.createElement('details');
panel.className = 'delivery-panel';
panel.innerHTML = `<summary><span id="offline-state" role="status" aria-live="polite">Подготовка работы без интернета…</span></summary>
<div class="delivery-details"><p id="offline-help">Дождитесь подготовки всех файлов приложения.</p>
<p id="update-state" hidden></p><button type="button" id="offline-retry">Проверить готовность</button>
<button type="button" id="install-app" hidden>Установить приложение</button>
<p id="install-help">В Chrome или Edge откройте меню браузера и выберите установку приложения. На iPhone или iPad: «Поделиться» → «На экран Домой».</p>
<p>Перед выездом без связи проверьте готовность и пробный запуск. Размеры сохраняются в «Мои объекты» отдельно от файлов приложения. Дождитесь статуса «Изменения сохранены» и сделайте резервную копию JSON: браузер может очистить данные сайта.</p></div>`;
document.querySelector('.banner').after(panel);
const versionLine=document.createElement('p');versionLine.id='app-version';versionLine.textContent='Сборка '+VERSION+' · адрес '+location.origin+base.pathname;panel.querySelector('.delivery-details').append(versionLine);
const workerLine=document.createElement('p');workerLine.id='worker-version';workerLine.textContent='Версия офлайн-комплекта пока не подтверждена.';panel.querySelector('.delivery-details').append(workerLine);
const $ = id => panel.querySelector('#'+id);
const state = text => { $('offline-state').textContent = text; };
let registration, installPrompt, checking, preparationFailed=false, recheck=false;
const online = () => navigator.onLine;
function requestStatus(worker, restore) {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const timeout = setTimeout(() => { channel.port1.close(); reject(new Error('STATUS_TIMEOUT')); }, 15000);
    channel.port1.onmessage = event => { clearTimeout(timeout); channel.port1.close(); resolve(event.data); };
    worker.postMessage({type:'ROOF_OFFLINE_STATUS', restore}, [channel.port2]);
  });
}
function updateNotice() {
  $('update-state').hidden = !registration?.waiting;
  if (registration?.waiting) $('update-state').textContent = 'Новая версия полностью подготовлена. Она откроется после закрытия всех окон калькулятора. Сначала сохраните печать или запишите размеры. Текущий расчёт продолжает работать.';
}
async function check() {
  if(!supported)return;
  if (checking) { recheck=true; return checking; }
  checking = (async () => {
    updateNotice();
    const worker = navigator.serviceWorker.controller || registration?.active;
    if (!worker) {
      state(preparationFailed ? 'Работа без интернета не подготовлена' : online() ? 'Файлы для работы без интернета ещё готовятся' : 'Без сети: готовность пока не подтверждена');
      if(preparationFailed) $('offline-help').textContent='Браузер не смог сохранить все файлы. Проверьте подключение и свободное место, затем нажмите «Проверить готовность». Открытый расчёт можно продолжить.';
      return;
    }
    try {
      const result = await requestStatus(worker, online());
      workerLine.textContent='Офлайн-комплект '+result.version+(result.version===VERSION?' · совпадает с открытой сборкой.':' · отличается от открытой сборки. Сохраните изменения и закройте все окна калькулятора после подготовки обновления.');
      const ready = result.version === VERSION && result.ready;
      state(ready ? (online() ? 'Готово к работе без интернета' : 'Без сети: калькулятор готов к работе') : 'Работа без интернета пока не готова');
      $('offline-help').textContent = ready ? 'Оба материала, поддерживаемые крыши, схемы, ведомости и предварительная печать доступны без сети. Это состояние проверено сейчас.' : 'Не все файлы этой версии доступны. Подключитесь к сети и нажмите «Проверить готовность». Если версия на сайте обновилась, сохраните размеры и закройте все окна калькулятора перед повторным запуском.';
    } catch {
      state('Готовность без интернета не подтверждена');
      $('offline-help').textContent = 'Подключитесь к сети и повторите проверку. Открытый расчёт можно продолжить.';
    }
  })().finally(() => { checking = null; if(recheck){recheck=false;check();} });
  return checking;
}
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault(); installPrompt = event; $('install-app').hidden = false;
});
$('install-app').addEventListener('click', async () => {
  if (!installPrompt) return;
  await installPrompt.prompt(); await installPrompt.userChoice;
  installPrompt = null; $('install-app').hidden = true;
});
window.addEventListener('appinstalled', () => { $('install-app').hidden = true; $('install-help').textContent = 'Приложение установлено. Открывайте его из меню приложений.'; });
$('offline-retry').addEventListener('click', async () => {
  if(supported&&online()&&!registration?.active&&!registration?.installing)try{await registerApp();}catch{preparationFailed=true;}
  await check(); if (online()) registration?.update().catch(() => {});
});
for (const event of ['online','offline','focus']) window.addEventListener(event, check);
document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
async function registerApp() {
    preparationFailed=false;
    registration = await navigator.serviceWorker.register(new URL('sw.js',base), {scope:base.pathname, updateViaCache:'none'});
    const watch = worker => worker?.addEventListener('statechange', () => { if(worker.state==='redundant'&&!registration.active)preparationFailed=true;updateNotice(); check(); });
    watch(registration.installing);
    registration.addEventListener('updatefound', () => watch(registration.installing));
}
if (supported) {
  try {
    await registerApp();
    await check();
  } catch {
    state('Работа без интернета не подготовлена');
    $('offline-help').textContent = 'Не удалось подготовить файлы. Проверьте подключение и разрешённое место в браузере. Затем повторно откройте приложение.';
  }
} else {
  $('offline-retry').disabled=true;
  state('Работа без интернета недоступна в этом браузере');
  $('offline-help').textContent = 'Откройте приложение в современном браузере по HTTPS. Для проверки на этом компьютере подходит localhost или 127.0.0.1.';
}
