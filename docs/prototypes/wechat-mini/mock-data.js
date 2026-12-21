const today = '2026-12-21';
const yesterday = '2026-12-20';
const periods = ['今日','已安排','历史'];
const stages = ['待办','进行中','验证','已完成'];
const colors = ['neutral','blue','orange','green'];
const categories = {
  expense: ['餐饮','交通','购物','生活','学习','其他'],
  income: ['工资','兼职','其他']
};
const categoryIcons = { 餐饮:'food', 交通:'car', 购物:'shop', 生活:'coffee', 学习:'book', 工资:'wallet', 兼职:'gift' };
const names = { home:'灵动岛', me:'我的', money:'账单', todos:'待办', projects:'项目' };
const routes = { money:'wallet', todos:'checkList', projects:'folder' };
const swatches = { money:'green', todos:'orange', projects:'blue' };
const longText = '去沿海的旧书店挑一本关于海洋的摄影集和一张蓝绿色的风景明信片';
function sampleData(scene='normal') {
  const records = [
    ['21','09:15','餐饮',2850,'早餐和拿铁'], ['21','08:10','交通',1800,'打车'],
    ['20','18:30','餐饮',8600,'周末晚餐'], ['19','15:30','购物',12200,'保温杯'],
    ['18','11:50','餐饮',3900,'午饭'], ['17','16:10','学习',6600,'摄影画册'],
    ['16','13:20','购物',14800,'冬季围巾'], ['15','10:20','生活',9800,'花材'],
    ['10','10:00','工资',860000,'十二月薪资'], ['02','11:30','生活',188000,'房租'],
    ['11-26','19:00','餐饮',5800,'夜市'], ['11-10','10:00','工资',860000,'十一月薪资'],
    ['10-22','14:20','购物',35800,'秋季外套'], ['10-04','09:18','交通',31600,'高铁票'],
    ['09-24','18:25','餐饮',21550,'生日晚餐'], ['09-16','13:30','学习',12800,'插画课'],
    ['08-09','11:00','生活',54700,'海边民宿'], ['07-12','16:15','购物',28400,'徒步鞋'],
    ['06-19','10:00','交通',13300,'动车票'], ['05-02','15:30','生活',15850,'鲜花'],
    ['04-03','16:00','学习',25900,'摄影课'], ['03-27','19:20','餐饮',38600,'朋友聚餐'],
    ['02-06','10:10','购物',68800,'年货'], ['01-15','10:20','生活',35700,'年卡'],
    ...Array.from({length:10},(_,i)=>{
      const month=String(i+1).padStart(2,'0');
      return [[month+'-10','10:00','工资',i<6?820000:860000,(i+1)+'月薪资'],
        [month+'-01','11:30','生活',188000,'房租']];
    }).flat(),
    ['2025-12-31','19:00','餐饮',16800,'跨年晚餐'], ['2025-12-10','10:00','工资',820000,'十二月薪资']
  ].map(([day,time,category,cents,note],i)=>({
    id:'b'+i,date:day.length===2?'2026-12-'+day:day.length===5?'2026-'+day:day,time,category,cents,note,
    kind:category==='工资'||category==='兼职'?'income':'expense'
  }));
  const todos = [
    ['确认新版首页设计稿','10:30'],['寄出朋友的生日礼物','14:00'],['晚饭后散步半小时',''],
    ['整理会议纪要','',true],['预约周末的展览','',true],
    ['给阳台的绿植换盆','',false,yesterday],['制定本周计划','',true,yesterday],
    ['去图书馆还书','10:00',false,'2026-12-22'],['周五和爸妈吃饭','18:30',false,'2026-12-25']
  ].map(([title,time,done=false,date=today],i)=>({id:'t'+i,title,time,done,date}));
  const projects = [
    ['个人网站改版','整理过去一年的作品，更新个人主页。',[
      ['调整首页移动端排版',1,'检查小屏幕上的图片和标题'],['更新项目详情页',2],['正式上线',0],
      ['确定页面结构',3],['整理摄影作品',3],['更新关于我',3],['制作图标',3],['设计配色',3],
      ['生成缩略图',3],['校对介绍文案',3]]],
    ['冬日旅行计划','去海边看一次冬天的日出。',[
      ['预订海边民宿',1],['确定徒步路线',0],['准备摄影器材',0],['购买车票',3],['确认同行人数',3]]]
  ].map(([name,description,items],i)=>({id:'p'+i,name,description,
    items:items.map(([title,status,note=''],j)=>({id:'i'+i+'-'+j,title,status,note}))}));
  const data = { name:'阿屿', account:'ayu@example.com', records, todos, projects };
  if(scene==='empty') return {...data,records:[],todos:[],projects:[]};
  if(scene==='long') {
    data.name='沿海第一次看到日出的旅行者';
    data.account='averylongnamefortestingtheaccountlayout@example.com';
    records[0].note=longText.repeat(3);
    records[0].cents=9999999999;
    todos[0].title=longText.repeat(2);
    projects[0].name=longText;
    projects[0].description=longText.repeat(3);
    projects[0].items[0].title=longText.repeat(3);
  }
  return data;
}
const $ = (s,root=document) => root.querySelector(s);
const esc = x => String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function amount(n) {
  return (n/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
}
function sum(rows,kind='expense') {
  return rows.filter(v=>v.kind===kind).reduce((n,v)=>n+v.cents,0);
}
function dateText(day) {
  const [year,month,n]=day.split('-').map(Number);
  return (year===2026?'':year+'年')+month+'月'+n+'日';
}
function progress(p) {
  const count=p.items.filter(i=>i.status===3).length,total=p.items.length;
  return {count,total,pct:total?Math.round(100*count/total):0};
}
function initial(scene='normal') {
  return { ...sampleData(scene), page:'home', month:today.slice(0,7), projectId:'p0', filter:-1, period:0,
    annual:false, day:'', kind:0, show:true, busy:false, signedIn:scene!=='signedOut', offline:scene==='offline', pending:scene==='offline'?1:0,
    conflict:scene==='conflict', view:['loading','error'].includes(scene)?scene:'normal', scene, last:'09:41' };
}
let state=initial();
let seq=0;
function currentProject() { return state.projects.find(p=>p.id===state.projectId)||state.projects[0]; }
function syncLabel() {
  if(!state.signedIn) return '未登录';
  if(state.view==='loading') return '加载中';
  if(state.busy) return '同步中';
  if(state.conflict) return '需处理';
  if(state.pending) return state.pending+' 条待上传';
  if(state.offline) return '已离线';
  if(state.view==='error') return '同步失败';
  return '已同步';
}
function syncGlyph() {return state.busy?'sync':state.conflict||state.view==='error'?'alert':state.offline?'offline':'cloud';}
function action(key,contents,classes='',label='',attrs='') {
  return `<button type="button" data-do="${key}" class="${classes}" ${label?'aria-label="'+esc(label)+'"':''} ${attrs}>${contents}</button>`;
}
function emptyBox(glyph,title,detail) {
  return `<div class="empty"><span class="spot green">${icon(glyph,26)}</span><b>${title}</b><span>${detail}</span></div>`;
}
