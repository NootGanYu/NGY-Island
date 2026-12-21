function topBar() {
  const root=['home','me'].includes(state.page);
  const sync=action(state.signedIn?'sync':'login',
    icon(syncGlyph(),17)+'<span>'+syncLabel()+'</span>',
    'cloud '+(state.pending||state.conflict||state.view==='error'?'attention':''),'同步状态，'+syncLabel());
  $('#nav').innerHTML=`${root?sync:action('go:home',icon('back',23),'bar-back','返回首页')}
    <strong>${names[state.page]}</strong>
    <div class="capsule" aria-hidden="true"><i></i><span></span></div>`;
  $('#tabs').hidden=!root;
  $('#tabs').innerHTML=['home','me'].map((key,i)=>action('go:'+key,
    icon(i?'user':'home',23)+(i?'我的':'首页'),'tab','',state.page===key?'aria-current="page"':'')).join('');
}
function heading(title,aside='') {
  return `<span class="heading"><b>${title}</b><span class="grow"></span>${aside}${icon('go',15)}</span>`;
}
function graph() {
  const totals=Array.from({length:7},(_,i)=>sum(state.records.filter(r=>r.date==='2026-12-'+(15+i))));
  const max=Math.max(...totals,1);
  return `<span class="chart" aria-label="近七日支出"><span class="bars">${totals.map(v=>
    `<i style="height:${Math.max(3,Math.round(v/max*100))}%"></i>`).join('')}</span><span>近 7 天支出</span></span>`;
}
function home() {
  const month=state.records.filter(r=>r.date.startsWith(today.slice(0,7)));
  const showMoney=v=>state.show?'¥'+amount(v):'••••';
  const list=state.todos.filter(t=>t.date===today);
  const open=list.filter(t=>!t.done);
  const previewProjects=state.offline?[currentProject()].filter(Boolean):state.projects.slice(0,2);
  const shortcuts=Object.keys(routes).map(key=>action('go:'+key,
    `<span class="tile ${swatches[key]}">${icon(routes[key],25)}</span>${names[key]}`,'shortcut')).join('');
  const eye=action('mask',icon(state.show?'eye':'hide',16),'eye',state.show?'隐藏金额':'显示金额');
  const bills=`<div class="panel home-money">
    ${action('go:money',`<span class="flex"><b>本月支出</b><span class="grow"></span>${icon('go',15)}</span>
      <span class="money-main"><span class="hero-num mono ${amount(sum(month)).length>9?'large':''}">${state.show?'<small>¥</small>'+amount(sum(month)):'••••'}</span>
      ${state.show?graph():''}</span>
      <span class="sub-totals"><span>今日支出 <b class="mono">${showMoney(sum(month.filter(r=>r.date===today)))}</b></span>
        <span>本月收入 <b class="mono">${showMoney(sum(month,'income'))}</b></span></span>`,'home-bill','查看账单')}
    ${eye}
  </div>`;
  const agenda=action('go:todos',heading('今日待办',`<span class="small">${list.length-open.length} / ${list.length} 已完成</span>`)
    +`<span class="previews">${open.length?open.slice(0,3).map(t=>`<span class="preview-line"><i></i><span class="clip">${esc(t.title)}</span>
       ${t.time?`<span class="remind">${icon('clock',13)}${t.time}</span>`:''}</span>`).join(''):
       `<span class="quiet">${list.length?'今天的待办都完成了':'今天还没有待办'}</span>`}</span>`,'panel preview','查看今日待办');
  const projects=action('go:projects',heading('项目进度',`<span class="small">${state.offline?'最近打开':state.projects.length+' 个项目'}</span>`)
    +`<span class="previews">${previewProjects.map((p,i)=>`<span class="preview-line ${i?'green':'blue'}">
        ${icon('folder',17)}<span class="clip">${esc(p.name)}</span><span class="progress"><i style="width:${progress(p).pct}%"></i></span>
        <span class="percent mono">${progress(p).pct}%</span></span>`).join('')||'<span class="quiet">创建第一个项目</span>'}</span>`,
    'panel preview','查看项目进度');
  return `<div class="hero">${coast()}<h1 class="clip">早上好，${esc(state.name)}</h1><p>12 月 21 日<span>星期一</span></p></div>
    <div class="stack home-body"><div class="panel shortcuts">${shortcuts}</div>${bills}${agenda}${projects}</div>`;
}
function me() {
  const row=(key,glyph,title,sub)=>action(key,`<span class="spot green">${icon(glyph,19)}</span>
    <span class="grow">${title}</span><span class="small">${sub}</span>${icon('go',15)}`,'setting');
  return `<div class="profile">${coast()}<span class="avatar">${esc(Array.from(state.name).at(-1))}</span></div>
    <div class="stack profile-body">
    <section class="panel identity"><h1>${esc(state.name)}</h1><p>${esc(state.account)}</p><span class="badge green">${icon('check',14)} 已登录</span></section>
    <section class="panel settings">
      ${row('sync',syncGlyph(),'同步状态',syncLabel())}
      ${row('scope','shield','同步范围','仅 3 个功能')}
    </section>
    <section class="panel settings">${row('logout','logout','退出登录','')}</section></div>`;
}

function fallback() {
  const n=!state.signedIn;
  const loading=state.view==='loading'&&!n;
  const block= n?`${emptyBox('user','登录灵动岛','在电脑的「跨设备同步」中获取一次性登录码，登录同一账号。')}
    ${action('login','输入登录码','primary')}`:loading?
    `<div class="skeleton" role="status"><p>正在载入…</p><i></i><i></i><i></i></div>${action('retry','结束加载演示','link')}`:
    `${emptyBox('offline','数据暂时没有加载成功','请检查网络后再试。已保存的修改会保留。')}
      ${action('retry',icon('sync',18)+'重新加载','primary')}`;
  return `<div class="stack"><div class="panel pad">${block}</div></div>`;
}
function submenu(options,current,verb) {
  return `<div class="seg">${options.map((name,i)=>action(verb+':'+i,name,'','',`aria-pressed="${i===current}"`)).join('')}</div>`;
}
function statusLine() {
  if(!state.pending&&!state.conflict&&!state.offline&&!state.busy) return '';
  const desc=state.conflict?'账单金额不一致，点此处理':state.busy?'正在同步…':state.pending?syncLabel()+' · 查看同步状态':'离线浏览 · 仅显示缓存';
  return action('sync',icon(syncGlyph(),16)+desc+icon('go',14),'notice');
}
function todoLine(t) {
  const past=t.date<today;
  const mark=t.date===today?action('done:'+t.id,`<i>${t.done?icon('check',14):''}</i>`,'mark',t.done?'取消完成 '+t.title:'完成 '+t.title):
    `<span class="mark">${icon(t.done?'check':'calendar',17)}</span>`;
  const detail=t.time?icon('clock',13)+t.time:'';
  return `<div class="row task ${t.done?'done':''}">${mark}
    ${action((past?'history:':'todo:')+t.id,`<span class="line-text"><b>${esc(t.title)}</b>${detail?'<small>'+detail+' · 桌面提醒</small>':''}</span>`+icon(past?'go':'edit',16),'edit-line')}
    </div>`;
}
function taskList(label,rows) {
  return rows.length?`<section><h3 class="caption">${label} · ${rows.length}</h3><div class="panel lines">${rows.map(todoLine).join('')}</div></section>`:'';
}
function todoPage() {
  const items=state.todos.filter(t=>t.date===today),done=items.filter(t=>t.done);
  const old=state.period===2;
  const others=state.todos.filter(t=>old?t.date<today:t.date>today);
  const dates=[...new Set(others.map(t=>t.date))].sort();
  if(old) dates.reverse();
  const groups=dates.map(date=>taskList(dateText(date),others.filter(t=>t.date===date))).join('');
  const yesterdayRows=state.offline?[]:state.todos.filter(t=>t.date===yesterday&&!t.done);
  const content=state.period?groups||emptyBox('calendar',old?'暂无历史待办':'还没有安排','在新建待办时可以选择日期'):
    `<section class="panel pad"><div class="heading"><b>12 月 21 日 · 星期一</b><span class="grow"></span>
      <span class="small">${done.length} / ${items.length} 已完成</span></div>
      <div class="progress full"><i style="width:${done.length/(items.length||1)*100}%"></i></div></section>
    ${items.length?taskList('待完成',items.filter(t=>!t.done))+taskList('已完成',done):emptyBox('calendar','今天还没有待办','把接下来要做的事记下来')}
    ${taskList('昨日未完成',yesterdayRows)}`;
  return `<div class="stack">${statusLine()}${submenu(periods,state.period,'period')}${content}</div>`;
}
function projectPage() {
  const p=currentProject();
  if(!p) return `<div class="stack">${statusLine()}${emptyBox('folder','创建第一个项目','用项目整理事项和跟踪进度')}</div>`;
  const {count,total,pct}=progress(p);
  const pick=action('choose',icon('folder',21)+'<b class="clip">'+esc(p.name)+'</b>'+icon('down',15),'project-picker','切换项目，'+p.name);
  const filtered=p.items.filter(t=>state.filter===-1||state.filter===t.status);
  const rows=filtered.map(t=>`<div class="row item">
    ${action('item:'+t.id,`<span class="line-text"><b>${esc(t.title)}</b>${t.note?'<small>'+esc(t.note)+'</small>':''}</span>`,'edit-line')}
    ${action('stage:'+t.id,stages[t.status]+icon('down',14),'badge '+colors[t.status],'更改状态，'+t.title+'，'+stages[t.status])}</div>`).join('');
  return `<div class="stack">${statusLine()}<section class="panel pad">
    <div class="flex">${pick}${action('project:'+p.id,icon('edit',18),'square','编辑项目')}</div>
    ${p.description?`<p class="desc">${esc(p.description)}</p>`:''}
    <div class="heading"><span class="small">已完成 ${count} / ${total} 项</span><span class="grow"></span><b class="positive mono">${pct}%</b></div>
    <div class="progress full"><i style="width:${pct}%"></i></div>
  </section>
    <div class="filterbar"><b>项目事项</b>${action('project',icon('plus',16)+'新项目','link')}</div>
    ${submenu(['全部',...stages],state.filter+1,'filter')}
    ${rows?`<div class="panel lines">${rows}</div>`:emptyBox('layers','这里还没有事项','切换筛选，或点下方「添加事项」')}</div>`;
}
function renderDock() {
  const dock=$('#dock');
  const key=state.page;
  const options={money:['bill','记一笔'],todos:['todo','新建待办'],projects:currentProject()?['item','添加事项']:['project','新建项目']};
  dock.hidden=!(options[key] && state.signedIn && state.view==='normal');
  dock.innerHTML=dock.hidden?'':action(options[key][0],icon('plus',21)+options[key][1],'primary');
}
