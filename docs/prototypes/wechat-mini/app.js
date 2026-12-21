const device=$('#device'), page=$('#page'), layer=$('#layer'), tools=$('#tools');
let inspectorOpen=false, timer, timerMsg, focusReturn, queued=false;
let size='normal';
let synced=copyData(state);
const scenes={normal:'正常',empty:'空态',loading:'加载',error:'报错',long:'长文案',offline:'离线',conflict:'金额冲突',signedOut:'未登录'};
function inspector() {
  tools.innerHTML=action('inspector',icon('sliders',15)+'检查原型','','检查原型',`aria-expanded="${inspectorOpen}"`)+
    (inspectorOpen?`<section class="inspector"><b>原型检查</b><p>仅供原型演示，使用虚构数据。切换场景会重置修改。</p>
    <div>${Object.entries(scenes).map(([key,title])=>action('scene:'+key,title,'','',`aria-pressed="${state.scene===key}"`)).join('')}</div>
    ${state.signedIn?desktopExample():''}
    <p></p><div class="sizes">${['narrow','normal','large'].map((key,i)=>action('size:'+key,['320','390','430'][i]+' px','','',`aria-pressed="${key===size}"`)).join('')}</div>
    ${action('reset','重置演示数据','wide')}</section>`:'');
}
function render(reset=false) {
  const before=page.scrollTop;
  const active=document.activeElement;
  const keepFocus=!reset&&page.contains(active)?active.dataset.do:null;
  $('#screen').dataset.page=state.page;
  topBar();
  const pages={home,me,money:()=>moneyPage(),todos:()=>todoPage(),projects:()=>projectPage()};
  page.innerHTML=(!state.signedIn||state.view!=='normal')?fallback():pages[state.page]();
  renderDock();
  if(reset) page.focus({preventScroll:true});
  else if(keepFocus) {
    const target=Array.from(page.querySelectorAll('button[data-do]:not(:disabled)')).find(el=>el.dataset.do===keepFocus);
    target?.focus({preventScroll:true});
  }
  page.scrollTop=reset?0:before;
  inspector();
}
render();

function copyData({name,account,records,todos,projects}) {
  return JSON.parse(JSON.stringify({name,account,records,todos,projects}));
}
function desktopExample() {
  const bills=synced.records.filter(v=>v.date===today);
  const tasks=synced.todos.filter(v=>v.date===today);
  const p=synced.projects.find(v=>v.id===currentProject()?.id)||synced.projects[0];
  const active=!(state.pending||state.busy||state.offline||state.conflict||state.view!=='normal');
  const val=p?progress(p).pct+'%':'—';
  return `<section class="pc"><b>模拟电脑端</b>
    <p>今日支出 ${state.show?'¥'+amount(sum(bills)):'••••'} · 待办已完成 ${tasks.filter(v=>v.done).length}/${tasks.length}<br>
      ${p?esc(p.name):'项目'} · ${val}</p>
    ${active?`<div>${action('pc:money','记账 ¥12')+action('pc:todos','加待办')+action('pc:projects','完成事项','','',p?.items.some(i=>i.status!==3)?'':'disabled')}</div>`:
      '<small>恢复正常同步后，可模拟电脑操作。</small>'}
    ${action('revoke','模拟撤销登录授权','wide')}</section>`;
}
function demoWrite(key) {
  if(layer.childElementCount||state.pending||state.busy||state.conflict||state.offline) return toast('请先处理当前操作');
  const id='demo'+(++seq);
  if(key==='money') synced.records.unshift({id,date:today,time:'09:42',kind:'expense',cents:1200,category:'餐饮',note:'咖啡'});
  if(key==='todos') synced.todos.unshift({id,date:today,title:'整理电脑端的参考资料',time:'',done:false});
  if(key==='projects') {
    const p=synced.projects.find(v=>v.id===currentProject()?.id);
    const item=p?.items.find(v=>v.status!==3);
    if(!item) return;
    item.status=3;
  }
  inspectorOpen=false;
  Object.assign(state,copyData(synced),{last:'09:42',scene:'normal'});
  go(key);
  toast('已收到模拟电脑端的修改');
}
function toast(text) {
  clearTimeout(timerMsg);
  $('#toast').textContent=text;
  timerMsg=setTimeout(()=>$('#toast').textContent='',2100);
}
function go(next) {
  closeSheet();
  if(next==='money') Object.assign(state,{month:today.slice(0,7),annual:false,day:'',kind:0});
  if(next==='todos') state.period=0;
  if(next==='projects') state.filter=-1;
  state.page=next;
  render(true);
}
function sync(message='同步完成') {
  clearTimeout(timer);
  state.view='normal';
  state.busy=true;
  render();
  timer=setTimeout(()=>{
    if(!state.signedIn) return;
    state.busy=false;
    const beforeConflict=state.conflict&&synced.records.find(r=>r.id==='b0');
    synced=copyData(state);
    if(beforeConflict) Object.assign(synced.records.find(r=>r.id==='b0'),beforeConflict);
    state.pending=0;
    state.last='09:42';
    if(!state.conflict&&!['empty','long'].includes(state.scene)) state.scene='normal';
    render();
    if(message) toast(message);
  },420);
}
function changed(message,top=false) {
  closeSheet();
  state.pending++;
  render(top);
  if(state.offline) toast(message+'，待上传');
  else {toast(message);sync('');}
}
function sessionEnd(revoked) {
  clearTimeout(timer);
  closeSheet();
  queued=false;
  state={...initial('signedOut'),records:[],todos:[],projects:[],account:'',name:''};
  render(true);
  toast(revoked?'授权已撤销，已清理缓存':'已退出，手机缓存已清理');
}
function logout() {
  const unsaved=state.pending||state.busy||state.conflict;
  confirmAction(unsaved?'还有未同步的修改':'退出登录？',unsaved?
    '取消后可先到同步状态处理。继续退出将放弃本机未同步的改动，清除缓存。':'清除手机上的缓存。重新登录需要电脑登录码。',
    unsaved?'放弃并退出':'退出登录',()=>sessionEnd(false));
}
function submitForm(form) {
  const {id,form:type}=form.dataset;
  const fields=Object.fromEntries(new FormData(form));
  const value=k=>fields[k]?.trim()||'';
  const field=k=>form.elements.namedItem(k);
  const uid=id||'new'+(++seq);
  const put=(list,data)=>{
    if(id) Object.assign(list.find(t=>t.id===id),data);
    else list.unshift({id:uid,...data});
  };
  if(type==='login') {
    if(value('code')!=='246810') return errorMsg('登录码无效或已过期，请重新获取。',field('code'));
    state={...initial(),...copyData(synced)};
    go('home');
    return toast('已登录并同步');
  }
  if(type==='bill') {
    if(!/^\d{1,8}(\.\d{1,2})?$/.test(value('money'))||Number(value('money'))<=0)
      return errorMsg('请输入大于 0 的金额，整数最多 8 位，小数最多 2 位。',field('money'));
    if(!value('date')||value('date')>today||!field('date').validity.valid)
      return errorMsg('请选择今天或以前的日期。',field('date'));
    if(!value('time')) return errorMsg('请选择时间。',field('time'));
    if(state.offline&&value('date').slice(0,7)!==today.slice(0,7))
      return errorMsg('离线时只可记录本月账单。',field('date'));
    put(state.records,{cents:Math.round(Number(value('money'))*100),kind:fields.kind,
      note:value('note'),date:value('date'),time:value('time'),category:fields.category});
    state.month=value('date').slice(0,7);
    state.annual=false;
    if(state.day) state.day=value('date');
    state.kind=0;
  } else if(type==='todo') {
    if(!value('title')) return errorMsg('请写下要做的事。',field('title'));
    if(!value('date')||value('date')<today||!field('date').validity.valid)
      return errorMsg('请选择今天或未来的日期。',field('date'));
    const was=state.todos.find(t=>t.id===id);
    state.period=value('date')===today?0:1;
    put(state.todos,{title:value('title'),date:value('date'),time:value('time'),done:!state.period&&!!was?.done});
  } else if(type==='project') {
    if(!value('name')) return errorMsg('请输入项目名称。',field('name'));
    put(state.projects,{name:value('name'),description:value('description'),...(id?{}:{items:[]})});
    state.projectId=uid;
    state.filter=-1;
  } else if(type==='item') {
    if(!value('title')) return errorMsg('请输入事项标题。',field('title'));
    put(currentProject().items,{title:value('title'),note:value('note'),...(id?{}:{status:0})});
    if(!id) state.filter=-1;
  }
  changed(id?'修改已保存':({bill:'已记一笔',todo:state.period?'已加入计划':'已添加待办',item:'已添加事项',project:'已新建项目'})[type],true);
  if(type==='bill') $('[data-do="bill:'+uid+'"]')?.scrollIntoView({block:'nearest'});
}
function removeRow(kind,id) {
  const list={bill:state.records,todo:state.todos,item:currentProject()?.items}[kind];
  const i=list.findIndex(r=>r.id===id);
  const item=list[i];
  const what=kind==='bill'?'¥'+amount(item.cents)+' · '+item.category:item.title;
  confirmAction('确认删除这条记录？','「'+what+'」将从手机和电脑同步删除。','确认删除',()=>{
    list.splice(i,1);
    changed('已删除');
  });
}
function scene(key) {
  closeSheet();
  clearTimeout(timer);
  clearTimeout(timerMsg);
  $('#toast').textContent='';
  const prior=state.page;
  state=initial(key);
  synced=copyData(state);
  if(state.offline) synced.records.shift();
  if(state.conflict) synced.records[0].cents=3250;
  if(key!=='signedOut') state.page=prior;
  inspectorOpen=false;
  render(true);
}
function dispatch(key) {
  const [verb,arg,extra]=key.split(':');
  const sheets={bill:billSheet,todo:todoSheet,project:projectSheet,item:itemSheet,scope:scopeSheet,
    stage:stageSheet,choose:chooseSheet,history:historySheet,login:loginSheet,sync:syncSheet,conflict:conflictSheet};
  if(sheets[verb]) return sheets[verb](arg);
  switch(verb) {
    case 'pc': return demoWrite(arg);
    case 'go': return go(arg);
    case 'close': case 'cancel': return tryClose();
    case 'confirm': return confirmFn?.();
    case 'mask': state.show=!state.show; render(); return;
    case 'kind': state.kind=+arg; return renderLedgerList();
    case 'period':
      if(state.offline&&arg==='2') return toast('历史待办需要联网查看');
      state.period=+arg; render(true); return;
    case 'filter': state.filter=Number(arg)-1; render(true); return;
    case 'calendar': return switchCalendar(arg,extra);
    case 'done': {
      const t=state.todos.find(t=>t.id===arg);
      t.done=!t.done;
      return changed(t.done?'待办已完成':'已恢复到待完成');
    }
    case 'setStage':
      currentProject().items.find(t=>t.id===arg).status=+extra;
      if(state.filter!==-1&&state.filter!==+extra) state.filter=-1;
      return changed('已改为「'+stages[+extra]+'」');
    case 'chooseProject':
      if(arg!==currentProject()?.id&&state.offline) return toast('其他项目需要联网查看');
      state.projectId=arg; state.filter=-1; closeSheet(); render(true); return;
    case 'remove': return removeRow(arg,extra);
    case 'resolve':
      if(arg==='cloud') state.records.find(r=>r.id==='b0').cents=3250;
      state.conflict=false; return changed('已保留'+(arg==='cloud'?'电脑':'手机')+'金额');
    case 'logout': return logout();
    case 'revoke':
      inspectorOpen=false;
      inspector();
      if(state.offline) {
        queued=true;
        closeSheet();
        return toast('电脑已撤销授权，手机联网后生效');
      }
      return sessionEnd(true);
    case 'online':
      if(queued) {queued=false;return sessionEnd(true);}
      state.offline=false;
      closeSheet(); return sync('网络已恢复，修改已同步');
    case 'retry':
      closeSheet(); return sync();
    case 'inspector': inspectorOpen=!inspectorOpen; return inspector();
    case 'size':
      size=arg; device.dataset.size=size; return inspector();
    case 'reset': state.page='home'; size='normal'; device.dataset.size=size; queued=false; return scene('normal');
    case 'scene': queued=false; return scene(arg);
  }
}
document.addEventListener('click',event=>{
  const btn=event.target.closest('button[data-do]');
  if(btn) {
    if(!tools.contains(btn)&&inspectorOpen) {inspectorOpen=false;inspector();}
    dispatch(btn.dataset.do);
  } else if(event.target.classList.contains('shade')) tryClose();
  else if(!tools.contains(event.target)&&inspectorOpen) {inspectorOpen=false;inspector();}
});
layer.addEventListener('submit',e=>{ e.preventDefault(); submitForm(e.target); });
layer.addEventListener('input',e=>{
  if(e.target.closest('form')?.dataset.form!=='login') dirty=true;
  if($('.err',layer)) $('.err',layer).hidden=true;
});
layer.addEventListener('change',e=>{
  if(e.target.name==='kind') $('#cats').innerHTML=billCats(e.target.value);
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape') {
    if(inspectorOpen) {inspectorOpen=false;inspector();}
    else if(layer.childElementCount) tryClose();
    else if(state.signedIn&&!['home','me'].includes(state.page)) go('home');
  }
  if(e.key==='Tab'&&layer.childElementCount&&!inspectorOpen) {
    const top=layer.lastElementChild;
    const fields=Array.from(top.querySelectorAll('button:not(:disabled),input:not([type=radio]),textarea'));
    if(e.shiftKey&&document.activeElement===fields[0]) {e.preventDefault();fields.at(-1).focus();}
    if(!e.shiftKey&&document.activeElement===fields.at(-1)) {e.preventDefault();fields[0].focus();}
  }
});
let startY=null;
page.addEventListener('touchstart',e=>{startY=page.scrollTop===0?e.touches[0].clientY:null;},{passive:true});
page.addEventListener('touchend',e=>{
  if(startY!==null&&e.changedTouches[0].clientY-startY>70&&state.signedIn) {
    if(state.offline||state.conflict) syncSheet(); else sync();
  }
  startY=null;
},{passive:true});
