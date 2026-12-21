// Mobile forms and confirmation sheets.

let dirty=false, confirmFn, lastControl;
function popup(title,body,form='',id='') {
  clearTimeout(timerMsg);
  $('#toast').textContent='';
  if(!layer.firstElementChild) focusReturn=document.activeElement;
  $('#screen').inert=true;
  dirty=false;
  const inForm=form?`<form data-form="${form}" data-id="${id}" novalidate>${body}
      <p role="alert" class="err" hidden></p>
      <div class="actions">${id&&form!=='project'?action('remove:'+form+':'+id,icon('trash',18),'square danger','删除记录'):''}
      ${action('close','取消','secondary')}<button type="submit" class="primary">${form==='login'?'登录':'保存'}</button></div>
    </form>`:body;
  layer.innerHTML=`<div class="shade"><section role="dialog" aria-modal="true" aria-labelledby="dialog-title" class="sheet">
    <div class="sheet-title"><h2 id="dialog-title">${title}</h2>${action('close',icon('close',21),'square','关闭')}</div>
    ${inForm}</section></div>`;
  ($('input:not([type=radio]),textarea',layer)||$('button',layer))?.focus({preventScroll:true});
}
function closeSheet() {
  dirty=false;
  confirmFn=undefined;
  layer.replaceChildren();
  $('#screen').inert=false;
  if(focusReturn?.isConnected) focusReturn.focus({preventScroll:true});
  focusReturn=null;
}
function confirmAction(title,detail,cta,fn) {
  clearTimeout(timerMsg);
  $('#toast').textContent='';
  confirmFn=fn;
  lastControl=document.activeElement;
  if(!layer.firstElementChild) focusReturn=lastControl;
  $('#screen').inert=true;
  if($('.sheet')) $('.sheet').inert=true;
  layer.insertAdjacentHTML('beforeend',`<div class="shade dialog-bg"><section role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" class="dialog">
    <h2 id="confirm-title">${title}</h2><p>${esc(detail)}</p>
    <div class="actions">${action('cancel','取消','secondary')+action('confirm',cta,'primary danger')}</div></section></div>`);
  $('[data-do=cancel]',layer).focus();
}
function tryClose() {
  if($('.dialog-bg')) {
    $('.dialog-bg').remove();
    if($('.sheet')) $('.sheet').inert=false;
    else $('#screen').inert=false;
    lastControl?.focus({preventScroll:true});
    confirmFn=undefined;
  } else if(dirty) {
    confirmAction('放弃这次修改？','未保存的输入将丢失。','放弃修改',closeSheet);
  } else closeSheet();
}
function errorMsg(message,input) {
  const el=$('.err',layer);
  el.hidden=false;
  el.textContent=message;
  input?.focus();
  el.scrollIntoView({block:'nearest'});
}
function input(name,title,value='',attrs='') {
  return `<label class="field"><span>${title}</span><input name="${name}" value="${esc(value)}" ${attrs}></label>`;
}
function note(name,title,value) {
  return `<label class="field"><span>${title}（选填）</span><textarea name="${name}" rows="3" placeholder="补充一点细节">${esc(value)}</textarea></label>`;
}
function radio(name,options,picked) {
  return `<div class="choices">${Object.entries(options).map(([value,label])=>
    `<label><input type="radio" name="${name}" value="${esc(value)}" ${String(picked)===value?'checked':''}><span>${esc(label)}</span></label>`
  ).join('')}</div>`;
}
function billCats(kind,selected) {
  const list=[...new Set([...categories[kind],selected].filter(Boolean))];
  return radio('category',Object.fromEntries(list.map(v=>[v,v])),selected||list[0]);
}
function billSheet(id) {
  if(id==='b0'&&state.conflict) return conflictSheet();
  const r=state.records.find(v=>v.id===id),kind=r?.kind||'expense';
  const defaultDate=state.day||(state.month===today.slice(0,7)?today:state.month+'-01');
  const initialKind=state.kind===2?'income':'expense';
  popup(r?'编辑账单':'记一笔',
    radio('kind',{expense:'支出',income:'收入'},r?kind:initialKind)
    +input('money','金额（元）',r?(r.cents/100).toFixed(2):'','inputmode="decimal" placeholder="0.00" autocomplete="off"')
    +`<fieldset><legend>分类</legend><div id="cats">${billCats(r?kind:initialKind,r?.category)}</div></fieldset>
      <div class="duo">${input('date','日期',r?.date||defaultDate,'type="date" max="'+today+'"')}
      ${input('time','时间',r?.time||'09:41','type="time"')}</div>`
    +input('note','备注（选填）',r?.note,'placeholder="这笔收支用于什么？"'),'bill',id);
}
function todoSheet(id) {
  const r=state.todos.find(t=>t.id===id);
  popup(r?'编辑待办':'新建待办',
    input('title','待办内容',r?.title,'placeholder="接下来要做什么？"')
    +input('date','日期',r?.date||(state.period===1?'2026-12-22':today),'type="date" min="'+today+'"')
    +input('time','桌面提醒（选填）',r?.time,'type="time"')
    +'<p class="hint">选未来日期会放入「已安排」。提醒由电脑上的灵动岛发出。</p>','todo',id);
}
function historySheet(id) {
  const r=state.todos.find(t=>t.id===id);
  popup(dateText(r.date),`<h3 class="wrap">${esc(r.title)}</h3>
    <p class="hint">${r.done?'已完成':'未完成'} · 历史记录仅供查看。未完成待办由电脑按设置结转。</p>`+action('close','知道了','primary'));
}
function projectSheet(id) {
  const p=state.projects.find(v=>v.id===id);
  popup(p?'编辑项目':'新建项目',
    input('name','项目名称',p?.name,'placeholder="给项目起个名字"')
    +note('description','项目描述',p?.description),'project',id);
}
function itemSheet(id) {
  const p=currentProject(), r=p.items.find(t=>t.id===id);
  popup(r?'编辑事项':'添加事项',`<p class="hint wrap">所属项目 · ${esc(p.name)}</p>`+
    input('title','事项标题',r?.title,'placeholder="添加一件要做的事"')+
    note('note','备注',r?.note)+(r?'<p class="hint">在事项列表中点状态可切换进度。</p>':'<p class="hint">新事项将进入「待办」。</p>'),'item',id);
}
function chooseSheet() {
  const list=state.offline?[currentProject()]:state.projects;
  popup('切换项目',(state.offline?'<p class="hint">离线时只显示最近打开的项目。</p>':'')+list.map(p=>action('chooseProject:'+p.id,
    `${icon('folder')}<span class="line-text"><b>${esc(p.name)}</b><small>${progress(p).count} / ${p.items.length} 已完成</small></span>
    ${p===currentProject()?icon('check'):icon('go',16)}`,'pick')).join('')+action('project',icon('plus')+'新建项目','secondary wide'));
}
function stageSheet(id) {
  const item=currentProject().items.find(t=>t.id===id);
  popup('更新状态',`<p class="hint wrap">${esc(item.title)}</p>`+stages.map((label,i)=>action('setStage:'+id+':'+i,
    `<span class="badge ${colors[i]}">${label}</span><span class="grow"></span>${i===item.status?icon('check'):''}`,'pick')).join(''));
}
function loginSheet() {
  popup('登录灵动岛','<p class="hint">请输入电脑端「设置 → 跨设备同步」生成的一次性登录码。</p>'+
    input('code','登录码','','inputmode="numeric" autocomplete="off" placeholder="输入 6 位数字" maxlength="6"')+
    '<p class="example">原型演示码 246810，使用虚构账号</p>','login');
}
function syncSheet() {
  if(!state.signedIn) return loginSheet();
  const detail=state.conflict?'有一笔账的金额在两端不一致。':state.offline?
    '当前使用手机缓存，恢复联网后自动补传。':'上次同步 '+state.last+' · 前台每 30 秒检查一次';
  popup('同步状态',`<div class="sync-summary">${icon(syncGlyph(),34)}<h2>${syncLabel()}</h2><p class="hint">${detail}</p></div>`+
    (state.conflict?action('conflict','查看金额冲突','primary'):
      action(state.offline?'online':'retry',icon('sync',17)+(state.offline?'模拟恢复联网':'立即同步'),'primary')));
}
function scopeSheet() {
  popup('同步范围',`<p class="hint">只同步下面三类内容。年视图只读取月度汇总，其他月份的明细、历史待办和未打开的项目按需读取。</p>
    <div class="info-row"><b>账单</b>收支明细、分类、日期和备注</div>
    <div class="info-row"><b>待办</b>标题、完成状态、日期和提醒时间</div>
    <div class="info-row"><b>项目</b>项目名称与描述、事项、状态和备注</div>
    <p class="hint">每日笔记、薪资设置、插件配置等不会传到手机。</p>`+action('close','知道了','primary'));
}
function conflictSheet() {
  const r=state.records.find(v=>v.id==='b0');
  popup('选择要保留的金额',`<p class="hint wrap">${dateText(r.date)} · ${esc(r.note)}<br>两端修改了同一笔账，选中的金额将同步到两端。</p>`+
    action('resolve:phone','<span>保留手机金额</span><b>¥'+amount(r.cents)+'</b>'+icon('go',15),'pick')+
    action('resolve:cloud','<span>保留电脑金额</span><b>¥32.50</b>'+icon('go',15),'pick')+
    action('close','稍后处理','secondary wide'));
}
