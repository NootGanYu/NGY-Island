// The prototype computes both views from the same fixtures. The real annual view needs monthly totals only.
function switchCalendar(command,value) {
  const current=today.slice(0,7);
  if(command==='day') {
    state.day=state.day===value?'':value;
    renderLedgerList();
    return;
  }
  if(state.offline && (command==='year'||command==='step')) {
    return toast(command==='year'?'年账单需要联网查看':'其他月份需要联网查看');
  }
  if(command==='step') {
    const m=new Date(state.month+'-01T00:00:00Z');
    m.setUTCMonth(m.getUTCMonth()+Number(value)*(state.annual?12:1));
    const next=m.toISOString().slice(0,7);
    state.month=next>current?current:next;
  } else if(command==='current') {
    state.month=current;
  } else {
    state.annual=command==='year';
    if(value) state.month=value;
  }
  state.day='';
  render(true);
}
function renderLedgerList() {
  render();
  // A six-week calendar can push the first matching row below the fold on smaller phones.
  const first=$('.seg',page).nextElementSibling;
  const visible=first.classList.contains('empty')?first.offsetHeight:112;
  const needed=first.getBoundingClientRect().top+visible-page.getBoundingClientRect().bottom;
  if(needed>0) page.scrollTop+=needed;
}
function ledgerHeader(rows) {
  const {annual,month}=state;
  const year=month.slice(0,4);
  const period=annual?year:month;
  const current=today.startsWith(period);
  const title=year+'年'+(annual?'':Number(month.slice(5))+'月');
  const exp=sum(rows),inc=sum(rows,'income');
  const values=[['支出',exp],['收入',inc],['结余',inc-exp]];
  const long=values.some(([,value])=>amount(value).length>10);
  const mode=(key,label,selected)=>action('calendar:'+key,label,'','',`aria-pressed="${selected}"`);
  return `<header class="ledger-head">
    <div class="ledger-nav">
      ${action('calendar:step:-1',icon('back',18),'step',annual?'上一年':'上个月',period===(annual?'0001':'0001-01')?'disabled':'')}
      <strong aria-live="polite">${title}</strong>
      ${action('calendar:step:1',icon('go',18),'step',annual?'下一年':'下个月',current?'disabled':'')}
      <span class="grow"></span>
      ${current?'':action('calendar:current',annual?'今年':'本月','jump-current')}
      <div class="ledger-mode" role="group" aria-label="账单周期">${mode('month','月',!annual)}${mode('year','年',annual)}</div>
    </div>
    <div class="ledger-cols mono${long?' vertical':''}">${values.map(([name,n])=>
      `<span>${name}<b>${signedAmount(n,'¥')}</b></span>`).join('')}</div>
  </header>`;
}
function signedAmount(cents,prefix='') {
  return (cents<0?'−':'')+prefix+amount(Math.abs(cents));
}
function periodLabel(name,rows,exp,inc,future,futureText) {
  if(future) return name+'，'+futureText;
  if(!rows.length) return name+'，暂无记录';
  if(state.kind===1) return name+'，支出 '+amount(exp);
  if(state.kind===2) return name+'，收入 '+amount(inc);
  return name+'，支出 '+amount(exp)+'，收入 '+amount(inc);
}
function conciseAmount(cents) {
  const value=cents/100;
  if(value>=99995000) return +(value/1e8).toFixed(1)+'亿';
  if(value>=1e6) return Math.round(value/1e4)+'万';
  if(value>=1e4) return +(value/1e4).toFixed(1)+'万';
  if(!state.annual&&value>=1000) return String(+value.toFixed(1));
  return String(value);
}
function calendarValue(cents,income=false) {
  const sign=income?'+':state.annual?'−':'';
  const value=cents?sign+conciseAmount(cents):'';
  return `<span class="mono cal-value ${income?'positive':'cost'}${value.length>5?' compact':''}">${value}</span>`;
}
function monthlyGrid(groups) {
  const first=new Date(state.month+'-01T00:00:00Z');
  const offset=(first.getUTCDay()+6)%7;
  first.setUTCMonth(first.getUTCMonth()+1,0);
  const weekdays=Array.from('一二三四五六日',name=>`<span aria-hidden="true">${name}</span>`).join('');
  const days=Array.from({length:first.getUTCDate()},(_,i)=>{
    const date=state.month+'-'+String(i+1).padStart(2,'0');
    const rows=groups.get(date)||[];
    const exp=sum(rows),inc=sum(rows,'income');
    const current=date===today?'aria-current="date"':'';
    const attrs=`aria-pressed="${state.day===date}" ${current} ${date>today?'disabled':''}`;
    const label=periodLabel(dateText(date),rows,exp,inc,date>today,'未到日期');
    return action('calendar:day:'+date,`<b>${i+1}</b>${calendarValue(exp||inc,!exp)}`,
      'cal-day'+(rows.length?' populated':''),label,attrs);
  });
  return `<div class="calendar-days">${weekdays}${'<i></i>'.repeat(offset)}${days.join('')}</div>`;
}
function annualGrid(groups) {
  const cells=Array.from({length:12},(_,i)=>{
    const month=state.month.slice(0,5)+String(i+1).padStart(2,'0');
    const rows=groups.get(month)||[];
    const exp=sum(rows),inc=sum(rows,'income');
    const label=(i+1)+'月';
    const contents=`<b>${label}</b>`+(rows.length?
      (exp?calendarValue(exp):'')+(inc?calendarValue(inc,true):''):'<span class="quiet">—</span>');
    const attrs=today.startsWith(month)?'aria-current="date"':month>today.slice(0,7)?'disabled':'';
    return action('calendar:month:'+month,contents,'cal-month',
      periodLabel(label,rows,exp,inc,month>today.slice(0,7),'未到月份'),attrs);
  });
  return `<div class="calendar-months">${cells.join('')}</div>`;
}
function dailyGroup(key,day) {
  const total=sum(day,'income')-sum(day);
  const date=state.day?dateText(key):key===today?'今天':key===yesterday?'昨天':dateText(key);
  return `<section><div class="caption">${date}
    ${state.day?action('calendar:day:'+key,'查看整月','link clear-day'):''}
    <span class="grow"></span><span class="mono">${total>=0?'+':'−'}¥${amount(Math.abs(total))}</span></div>
    <div class="panel lines bill-lines">${day.map(r=>action('bill:'+r.id,
      `<span class="spot ${r.kind==='income'?'green':r.category==='餐饮'?'orange':'blue'}">${icon(categoryIcons[r.category]||'wallet')}</span>
       <span class="line-text"><b>${esc(r.note||r.category)}</b><small>${r.time} · ${esc(r.category)}</small></span>
       <span class="mono amount ${r.kind==='income'?'positive':''}">${r.kind==='income'?'+':'−'}${amount(r.cents)}</span>`,'row')).join('')}</div></section>`;
}
function monthlyList(groups) {
  const single=state.kind!==0;
  const labels=single?['月份','笔数',state.kind===1?'支出':'收入']:['月份','支出','收入','结余'];
  let vertical=false;
  const rows=[...groups].map(([month,records])=>{
    const exp=sum(records),inc=sum(records,'income');
    const label=Number(month.slice(5))+'月';
    const values=single?[records.length+' 笔',amount(exp||inc)]:[amount(exp),amount(inc),signedAmount(inc-exp)];
    if(values.some(n=>n.length>9)) vertical=true;
    return action('calendar:month:'+month,
      `<b>${label}</b>${values.map((value,i)=>`<span data-label="${labels[i+1]}" class="mono ${i===1&&state.kind!==1?'positive':''}">${value}</span>`).join('')}${icon('go',14)}`,
      'summary-row','查看'+label+'账单，'+labels.slice(1).map((s,i)=>s+' '+values[i]).join('，'));
  });
  return `<section class="panel monthly-list${single?' single':''}${vertical?' vertical':''}">
    <div class="summary-row">${labels.map(s=>`<span>${s}</span>`).join('')}</div>${rows.join('')}</section>`;
}
function moneyPage() {
  const {annual,month,kind,day}=state;
  const rows=state.records.filter(r=>r.date.startsWith(annual?month.slice(0,4):month))
    .sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time));
  const groups=new Map();
  for(const record of rows) {
    if(kind && record.kind!==(kind===1?'expense':'income')) continue;
    const key=annual?record.date.slice(0,7):record.date;
    if(!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(record);
  }
  const list=annual?(groups.size?monthlyList(groups):''):[...groups]
    .filter(([key])=>!day||key===day).map(([key,entries])=>dailyGroup(key,entries)).join('');
  const scope=annual?'这一年':day?dateText(day):'这个月';
  return `<div class="stack">${statusLine()}
    <section class="panel ledger" aria-label="${annual?'年':'月'}账单">
      ${ledgerHeader(rows)}${annual?annualGrid(groups):monthlyGrid(groups)}
    </section>
    ${submenu(['全部','支出','收入'],kind,'kind')}
    ${list||emptyBox('wallet',scope+'暂无相应记录',day?action('calendar:day:'+day,'查看整月','link'):'点下方「记一笔」添加收支')}</div>`;
}
