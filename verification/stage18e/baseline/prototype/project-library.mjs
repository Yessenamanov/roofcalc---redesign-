import {openProjectStore} from './project-store.mjs';
import {makeProject,projectSchemaVersion,parseProjectArchive,serializeProjectArchive,MAX_ARCHIVE_BYTES} from './project-data.mjs';

// DTO object key order is irrelevant; every saved user value must agree.
function sameValues(a,b){
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
  const keys=Object.keys(a);
  return keys.length===Object.keys(b).length&&keys.every(key=>Object.hasOwn(b,key)&&sameValues(a[key],b[key]));
}

export async function mountProjectLibrary({form,workspace}){
  const $=id=>document.getElementById(id),controls=document.querySelector('.controls');
  const current=document.createElement('div');current.className='project-current';current.innerHTML=`<strong id="project-current">Первый расчёт</strong><span id="project-save-state" role="status" aria-live="polite">Открытие хранилища…</span>`;
  const opener=document.createElement('button');opener.type='button';opener.id='project-library-open';opener.textContent='Мои объекты';opener.setAttribute('aria-haspopup','dialog');opener.setAttribute('aria-controls','project-library');
  const header=document.querySelector('.app-header');header.querySelector('.brand').after(current);header.querySelector('.header-actions').prepend(opener);
  const panel=document.createElement('dialog');panel.id='project-library';panel.className='project-library';panel.setAttribute('aria-labelledby','project-library-title');
  panel.innerHTML=`<div class="project-panel-heading"><h2 id="project-library-title">Мои объекты</h2><button id="project-library-close" type="button" aria-label="Закрыть мои объекты">Закрыть</button></div><div class="project-content">
  <p id="project-empty" class="hint">Создайте первый объект или начните вводить размеры: черновик сохранится автоматически.</p>
  <div class="project-fields"><label>Сохранённые объекты<select id="project-list" size="6" aria-label="Сохранённые объекты"></select></label></div>
  <div class="project-actions"><button id="project-open" class="primary" type="button">Открыть</button><button id="project-new" type="button">Создать объект</button></div>
  <div class="project-fields"><label>Название открытого объекта<input id="project-name" type="text" maxlength="200" placeholder="Название объекта" autocomplete="off"></label></div>
  <div class="project-actions"><button id="project-copy" type="button">Создать копию</button><button id="project-export" type="button">Объект в JSON</button></div>
  <div id="project-conflict" hidden><p>Этот объект изменён или удалён в другом окне. Ваши правки остаются здесь. Перед открытием актуальной версии выгрузите их в JSON или сохраните отдельной копией.</p><div class="project-actions"><button id="project-latest" type="button">Открыть актуальную версию</button><button id="project-rescue" type="button">Сохранить правки отдельной копией</button></div></div>
  <p id="project-error" class="invalid" role="alert" hidden></p>
  <button id="project-retry" type="button" hidden>Повторить сохранение</button>
  <h3>Резервные копии</h3><p class="hint">Объекты хранятся в этом браузере. Очистка его данных может удалить объекты. Сохраняйте копии JSON.</p>
  <div class="project-actions"><button id="project-backup" type="button">Резервная копия всех</button><button id="project-import" type="button">Импорт JSON</button></div>
  <details><summary>Возврат к прежней версии</summary><p class="hint">Объекты с новым обмером требуют обновлённого приложения. Перед первым сохранением нового обмера старого объекта его прежняя версия резервируется отдельно. Эта копия не включает последующие правки.</p><button id="project-legacy-backup" type="button">Копия до нового обмера</button></details>
  <input id="project-file" type="file" accept="application/json,.json" hidden>
  <details><summary>О хранении данных</summary><p class="hint">Удаление профиля или приложения вместе с данными и смена адреса могут удалить объекты. Полная копия создаётся после сохранения правок. При конфликте или ошибке сохранения выгрузите черновик кнопкой «Объект в JSON». Импорт добавляет отдельные копии. Файл не подтверждает пригодность расчёта для заказа.</p>
  <button id="project-persist" type="button">Запросить постоянное хранение</button><span id="project-persist-state" class="hint" role="status"></span>
  </details><div class="project-danger"><button id="project-delete" type="button">Удалить открытый объект</button></div></div>`;
  document.body.append(panel);
  let returnFocus=null,bodyOverflow='',scrollLocked=false;
  function showPanel(){if(panel.open)return;returnFocus=document.activeElement;bodyOverflow=document.body.style.overflow;scrollLocked=true;document.body.style.overflow='hidden';panel.showModal();$('project-library-close').focus();}
  function restoreFocus(){if(panel.open||!scrollLocked)return;scrollLocked=false;document.body.style.overflow=bodyOverflow;(returnFocus?.isConnected?returnFocus:opener).focus({preventScroll:true});}
  function closePanel(){panel.close();restoreFocus();}
  opener.addEventListener('click',showPanel);$('project-library-close').addEventListener('click',closePanel);panel.addEventListener('close',restoreFocus);
  panel.addEventListener('cancel',event=>{event.preventDefault();closePanel();});
  panel.addEventListener('keydown',event=>{
    if(event.key!=='Tab')return;
    const items=[...panel.querySelectorAll('button,input,select,summary,[tabindex="0"]')].filter(n=>!n.disabled&&n.getClientRects().length);
    const first=items[0],last=items.at(-1);
    if(!first){event.preventDefault();return;}
    if(event.shiftKey&&(document.activeElement===first||!panel.contains(document.activeElement))){event.preventDefault();last.focus();}
    else if(!event.shiftKey&&(document.activeElement===last||!panel.contains(document.activeElement))){event.preventDefault();first.focus();}
  });
  panel.addEventListener('click',event=>{if(event.target===panel){const r=panel.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)closePanel();}});
  // Native modal dialog supplies keyboard focus containment and Escape; scrolling
  // is contained separately so touch/wheel cannot move the calculator behind it.
  let store=null,active=null,stored=false,dirty=false,conflict=false,restoring=true,busy=false,version=0,timer=null,pending=null,saveError=null;
  function state(text){$('project-save-state').textContent=text;}
  function error(e){$('project-error').hidden=false;$('project-error').textContent=e.message??String(e);$('project-retry').hidden=false;showPanel();}
  function clearError(){$('project-error').hidden=true;$('project-error').textContent='';$('project-retry').hidden=true;}
  function title(){$('project-current').textContent=active?'Открыт: '+(active.name||'Без названия'):'Первый расчёт';$('project-current').dataset.projectId=active?.id??'';$('project-name').value=active?.name??'';$('project-empty').hidden=!!active;}
  function changed(){
    if(restoring||busy)return;
    const data=form.capture();
    if(active&&JSON.stringify(data)===JSON.stringify(active.data))return;
    if(!active){active=makeProject({name:'Объект 1',data:form.defaults()});stored=false;title();}
    active.data=data;active.schemaVersion=projectSchemaVersion(data);version++;dirty=true;state('Есть несохранённые изменения');schedule();
  }
  function schedule(){clearTimeout(timer);if(!conflict)timer=setTimeout(()=>void flush(),300);}
  async function connect(){if(!store)store=await openProjectStore();return store;}
  async function refresh(selected){
    const list=await store.list(),choice=selected??($('project-list').value||active?.id);$('project-list').replaceChildren();
    for(const p of list){const option=new Option((p.name||'Без названия')+(p.readable?'':' · не поддерживается'),p.id);option.title=p.readable?'Изменён '+new Date(p.updatedAt).toLocaleString('ru-RU'):p.error;$('project-list').add(option);}
    if([...$('project-list').options].some(o=>o.value===choice))$('project-list').value=choice;
    $('project-open').disabled=!list.length;$('project-backup').disabled=!list.length&&!active;
  }
  async function flush(){
    clearTimeout(timer);
    if(pending){const ok=await pending;return ok&&dirty?flush():ok;}
    if(!dirty)return true;if(conflict)return false;
    const target=active,stamp=version,submitted=structuredClone(active),wasStored=stored;
    state('Сохранение…');
    pending=(async()=>{
      try{
        await connect();const saved=wasStored?await store.save(submitted,submitted.revision):await store.create({name:submitted.name,data:submitted.data});
        if(active===target){
          // A newer edit may have arrived during this transaction. Keep its raw values.
          for(const key of ['id','revision','createdAt','updatedAt'])active[key]=saved[key];
          $('project-current').dataset.projectId=active.id;
          stored=true;dirty=version!==stamp;saveError=null;state(dirty?'Есть несохранённые изменения':'Изменения сохранены');clearError();
        }
        try{await refresh();}catch(e){error(e);}
        return true;
      }catch(e){
        dirty=true;saveError=e;state('Не удалось сохранить');
        if(e.code==='CONFLICT'){conflict=true;$('project-conflict').hidden=false;}
        error(e);return false;
      }
    })();
    const ok=await pending;pending=null;
    if(ok&&dirty)return flush();return ok;
  }
  async function activate(project){
    restoring=true;try{active=structuredClone(project);stored=true;dirty=false;conflict=false;saveError=null;version++;clearTimeout(timer);$('project-conflict').hidden=true;clearError();title();form.restore(project.data);workspace.setStage('roof');state('Изменения сохранены');await refresh(project.id);}finally{restoring=false;}
  }
  function download(projects,name){
    const text=serializeProjectArchive(projects),url=URL.createObjectURL(new Blob([text],{type:'application/json'})),link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function exportCurrent(){if(!active)throw new Error('Сначала создайте объект или введите размеры.');download([active],'roofcalc-project.json');}
  // Lock only during deliberate navigation; ordinary autosave never blocks editing.
  async function action(fn){
    if(busy||restoring)return;busy=true;controls.inert=true;
    const buttons=[...panel.querySelectorAll('button,input,select')],disabled=buttons.map(b=>b.disabled);buttons.forEach(b=>b.disabled=true);
    try{await fn();}catch(e){error(e);}finally{busy=false;controls.inert=false;buttons.forEach((b,i)=>b.disabled=disabled[i]);$('project-open').disabled=!$('project-list').options.length;$('project-backup').disabled=!$('project-list').options.length&&!active;}
  }
  const on=(id,fn)=>$(id).addEventListener('click',()=>void action(fn));
  on('project-new',async()=>{
    if(!await flush())return;await connect();
    const project=await store.create({name:'Новый объект',data:form.defaults()});await activate(project);$('project-name').focus();$('project-name').select();
  });
  on('project-open',async()=>{
    const id=$('project-list').value;if(!id||!await flush())return;
    const project=await store.get(id);if(!project)throw new Error('Объект удалён в другом окне.');await store.setLastId(id);await activate(project);
  });
  async function copy(){
    if(!active)throw new Error('Сначала создайте объект.');
    // Also recovers a conflicting or failed draft without overwriting its source.
    const draft=structuredClone(active);await connect();
    const project=await store.create({name:(draft.name||'Объект').slice(0,192)+' (копия)',data:draft.data});await activate(project);
  }
  on('project-copy',copy);on('project-rescue',copy);
  on('project-latest',async()=>{
    if(!active||!confirm('Открыть версию из хранилища? Несохранённые правки этого окна будут заменены. Сначала можно выгрузить их в JSON или сохранить отдельной копией.'))return;
    const project=await store.get(active.id);if(!project)throw new Error('Объект удалён. Сохраните текущие правки отдельной копией.');await store.setLastId(project.id);await activate(project);
  });
  on('project-delete',async()=>{
    if(!active||!confirm('Удалить объект «'+active.name+'» из этого браузера?'))return;
    if(!await flush())return;await store.remove(active.id,active.revision);
    active=null;stored=false;dirty=false;conflict=false;saveError=null;restoring=true;
    try{form.restore(form.defaults());title();$('project-conflict').hidden=true;clearError();state('Объект удалён');await refresh();}finally{restoring=false;}
  });
  on('project-export',async()=>exportCurrent());
  on('project-backup',async()=>{
    const refuse=reason=>{throw new Error('Полная резервная копия не создана: '+reason+' Текущие правки можно выгрузить кнопкой «Объект в JSON».');};
    // Let an in-flight explicit retry finish; do not silently retry a failed save.
    if(!pending&&saveError)refuse(saveError.message);
    if(!await flush())refuse(saveError?.message??'Не удалось подтвердить сохранение правок.');
    // exportProjects reads all validated records in one readonly transaction.
    // Compare against that result, never replace it with the in-memory branch.
    await connect();const projects=await store.exportProjects();
    if(active){
      if(!stored||dirty||pending||conflict)refuse('Не удалось подтвердить сохранение всех правок.');
      const saved=projects.find(p=>p.id===active.id);
      if(!saved)refuse('Открытый объект отсутствует в хранилище: возможно, он удалён в другом окне.');
      if(saved.revision!==active.revision)refuse('Объект изменён в другом окне. Открытая версия устарела.');
      if(!sameValues(saved,active))refuse('Открытые данные не совпадают с сохранённой версией объекта.');
    }
    download(projects,'roofcalc-backup.json');
  });
  on('project-legacy-backup',async()=>{
    if(!await flush())return;await connect();const projects=await store.exportLegacyProjects();
    if(!projects.length)throw new Error('Копий до нового обмера пока нет. Они создаются при первом сохранении нового обмера в старом объекте.');
    download(projects,'roofcalc-before-survey-v1.json');
  });
  on('project-retry',async()=>{await flush();});
  $('project-import').addEventListener('click',()=>{if(!busy&&!restoring)$('project-file').click();});
  $('project-file').addEventListener('change',()=>void action(async()=>{
    const file=$('project-file').files[0];$('project-file').value='';if(!file)return;
    if(file.size>MAX_ARCHIVE_BYTES)throw new Error('Файл больше 32 МБ. Выберите резервную копию меньшего размера.');
    const projects=parseProjectArchive(await file.text());if(!await flush())return;await connect();
    const imported=await store.importProjects(projects);if(imported.length)await activate(imported[0]);else{await refresh();state('В файле нет объектов');}
  }));
  $('project-name').addEventListener('input',()=>{
    if(restoring||busy)return;
    if(!active){active=makeProject({name:'Объект 1',data:form.capture()});stored=false;}
    active.name=$('project-name').value;version++;dirty=true;$('project-current').textContent='Открыт: '+(active.name||'Без названия');state('Есть несохранённые изменения');schedule();
  });
  controls.addEventListener('input',changed);controls.addEventListener('change',changed);
  controls.addEventListener('click',e=>{if(e.target.closest('button'))queueMicrotask(changed);});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&!restoring)void flush();});
  // An unload prompt is supplemental; asynchronous work is committed during editing.
  addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
  $('project-persist').addEventListener('click',async()=>{
    try{const granted=await navigator.storage?.persist?.();$('project-persist-state').textContent=granted?' Постоянное хранение разрешено. Резервные копии всё равно нужны.':' Браузер не предоставил постоянное хранение. Объекты доступны; делайте резервные копии.';}catch{$('project-persist-state').textContent=' Постоянное хранение недоступно. Делайте резервные копии JSON.';}
  });
  controls.inert=true;
  try{
    await connect();await refresh();const id=await store.getLastId();
    if(id){const project=await store.get(id);if(project)await activate(project);else state('Создайте первый объект');}
    else{state('Создайте первый объект');}
  }catch(e){state('Не удалось сохранить');error(e);}
  finally{restoring=false;controls.inert=false;}
  title();
  return {flush};
}
