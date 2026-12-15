importScripts('core.js');
const local=chrome.storage.local, session=chrome.storage.session;
const secured=local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'});
const init=()=>({running:false,states:{},queue:[],history:[],minutes:5,enabled:CW.sources.map(x=>x.id)});
const read=async()=>{
  await secured;
  const d=(await local.get('data')).data||init();
  if(!d.sellerRevision){
    // Older out-of-stock records had no verified seller. Never present those
    // prices as first-party when the extension starts after an upgrade.
    for(const s of CW.all(d).filter(s=>s.sku)){
      const st=d.states[s.id];
      if(st?.stock==='out'||st?.stock==='other'){
        st.status='等待重新核对卖家';st.kind='loading';st.due=0;
      }
      for(const h of d.history){
        if(h.url===s.url && /^.* · (缺货|已过滤第三方)/.test(h.text))
          h.text=h.text.replace(/ · CA\$[\d,.]+$/,'')+'（旧版记录）';
      }
    }
    d.sellerRevision=1;
  }
  return d;
};
async function save(d){
  await local.set({data:d});
  const bad=d.pushError||d.enabled.some(id=>d.states[id]?.kind==='warn');
  await chrome.action.setBadgeBackgroundColor({color:bad?'#b45309':'#107764'});
  await chrome.action.setBadgeText({text:d.running?(bad?'!':'ON'):''});
}
const log=(d,text,url)=>{d.history.unshift({text,url,time:Date.now()});d.history.length=Math.min(d.history.length,60)};
const nonce=()=>Array.from(crypto.getRandomValues(new Uint8Array(6)),n=>n.toString(16).padStart(2,'0')).join('');
const cleanTitle=name=>String(name||'未命名群组').replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,' ').slice(0,100);
const groupSummary=g=>g?{title:g.title,suffix:String(g.chat).slice(-4),both:!!g.both}:null;
async function telegram(token,method,body={}){
  if(!/^\d{5,16}:[A-Za-z0-9_-]{24,100}$/.test(token||'')) throw Error('请粘贴 BotFather 提供的完整 Token');
  let res;
  try{
    const result=await fetch('https://api.telegram.org/bot'+token+'/'+method,{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
      redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(10000)});
    res=await result.json();
  }catch{throw Error('无法连接 Telegram，请检查网络')}
  if(!res.ok) throw Error(({401:'Token 无效',404:'Token 无效',403:'请先在 Telegram 启动机器人',409:'机器人已接入其他服务，请使用专用机器人',429:'请求过多，稍后再试'})[res.error_code]||'Telegram 请求失败');
  return res.result;
}
async function send(auth,e,group=false){
  const text=e.text+(e.time?'\n'+new Date(e.time).toLocaleString('zh-CN',{hour12:false}):'');
  const label=e.url?.startsWith('https://p-bandai.com/')?(e.preorder?'查看预售商品':'查看预售列表'):
    e.url?.includes('walmart.ca/')?'打开商品':'查看 Facebook';
  return telegram(auth.token,'sendMessage',{chat_id:group?auth.group.chat:auth.chat,text,link_preview_options:{is_disabled:true},
    ...(e.url?{reply_markup:{inline_keyboard:[[{text:label,url:e.url}]]}}:{})});
}
async function flush(d){
  if(!d.queue.length)return;
  const {auth}=await local.get('auth');
  if(!auth)return;
  const attempted=new Set(),failed=new Set();
  for(let i=0;i<6;i++){
    const index=d.queue.findIndex(x=>!failed.has(x.route||'private') && (!x.retryAt||x.retryAt<=Date.now()));
    if(index<0)break;
    const item=d.queue[index],route=item.route||'private',group=route!=='private';
    if(group && route!==auth.group?.key){d.queue.splice(index,1);continue}
    if(item.preorder && (Date.now()-item.time>15*60000 || !d.states[item.source]?.notified?.includes(item.preorder))){
      d.queue.splice(index,1);log(d,'已丢弃过期预售提醒');continue;
    }
    if(item.stock && (Date.now()-item.time>15*60000 || d.states[item.source]?.stock!=='in')){
      d.queue.splice(index,1);log(d,'已丢弃过期库存提醒');continue;
    }
    if(attempted.has(route))await new Promise(done=>setTimeout(done,group?3050:1150));
    attempted.add(route);
    try{
      await send(auth,item,group);
      d.queue.splice(index,1);log(d,(group?'群组':'私聊')+'已发送 · '+item.text.split('\n')[0],item.url);
    }catch(e){
      failed.add(route);
      item.failure=(group?'群组':'私聊')+'发送失败 · '+e.message;
      item.attempts=(item.attempts||0)+1;
      item.retryAt=Date.now()+60000*Math.min(30,2**(item.attempts-1));
    }
    d.pushError=d.queue.find(x=>x.failure)?.failure||'';
    await save(d);
  }
  d.pushError=d.queue.find(x=>x.failure)?.failure||'';
  await save(d);
}
function matches(s,raw){
  try{
    const u=new URL(raw),path=u.pathname.toLowerCase().replace(/\/+$/,'').replace(/\/posts$/,'');
    if(u.origin!==new URL(s.url).origin)return false;
    if(s.bandai)return CW.isSeries(u);
    return s.sku ? path.endsWith('/'+s.sku.toLowerCase()) && path.includes('/ip/') :
      !!((s.user && path==='/'+s.user) || (s.uid && (path==='/'+s.uid ||
      path.startsWith('/people/') && path.endsWith('/'+s.uid) ||
      path==='/profile.php' && u.searchParams.get('id')===s.uid)));
  }catch{return false}
}
async function tabs(){return (await session.get('watchTabs')).watchTabs||{}}
async function getTab(id){if(id)try{return await chrome.tabs.get(id)}catch{}}
async function record(d,s,r){
  const old=d.states[s.id]||{},now=Date.now();
  const {next,events}=CW.process(s,old,r,now);
  next.wait=0;
  if(old.foreground&&!r.error){
    next.status+=' · 前台只读，切走后刷新';
    next.resumeRefresh=true;
  }
  next.foreground=false;
  next.due=now+60000*Math.min(60,d.minutes*(r.error?2**Math.min(4,next.fail-1):1));
  d.states[s.id]=next;
  if(s.sku && r.state && r.state!=='in')d.queue=d.queue.filter(e=>!(e.source===s.id && e.stock));
  if(s.bandai && r.closed?.length)d.queue=d.queue.filter(e=>!(e.source===s.id && r.closed.includes(e.preorder)));
  if(!d.queue.length)d.pushError='';
  if(old.status!==next.status||events.length)log(d,s.name+' · '+next.status,s.url);
  if(events.length){
    const {auth}=await local.get('auth');
    // Freeze each audience at detection time. Diagnostics stay with the owner.
    const g=!r.error && auth?.group;
    const routes=g?(g.both?['private',g.key]:[g.key]):['private'];
    for(const event of events)for(const route of routes)
      d.queue.push({...event,route,source:s.id,stock:r.state==='in',time:now});
  }
}
async function requestTab(d,s,map){
  const st=d.states[s.id]||={};
  const t=await getTab(map[s.id]);
  try{
    st.foreground=false;st.resumeRefresh=false;
    if(t && matches(s,t.url)){
      st.foreground=!!(t.active && (await chrome.windows.get(t.windowId)).focused);
      if(!st.foreground)await chrome.tabs.reload(t.id);
    }else{
      const nt=await chrome.tabs.create({url:s.url,active:false});
      map[s.id]=nt.id;await session.set({watchTabs:map});
    }
    st.wait=Date.now();st.status='正在读取页面…';st.kind='loading';
    scheduleRead(map[s.id]);
  }catch{await record(d,s,{error:'无法打开标签页，请保持普通 Chrome 窗口开启'})}
}
async function poll(tabId){
  const d=await read(); if(!d.running)return;
  const map=await tabs(),s=CW.all(d).find(x=>map[x.id]===tabId);
  if(!s || !d.enabled.includes(s.id))return;
  const st=d.states[s.id]; if(!st?.wait && !st?.hold)return;
  const tab=await getTab(tabId);
  if(tab?.status==='loading' && Date.now()-st.wait<80000)return;
  let r;
  try{
    if(!tab || (st.hold && !matches(s,tab.url)))return;
    const frames=await chrome.scripting.executeScript({target:{tabId},func:CW.inspect,args:[s]});
    r=frames?.[0]?.result||{error:'页面脚本未返回结果，可能正在跳转或重新载入'};
  }catch(e){
    const msg=String(e?.message||'');
    if(/cannot access|permission|host access/i.test(msg)){
      r={error:'Chrome 未允许读取此页，请检查扩展的网站访问权限'};
    }else if(/frame|removed|closed|navigat|no tab|discarded/i.test(msg)){
      r={error:'目标标签页正在跳转、已休眠或被关闭'};
    }else{
      r={error:'Chrome 未能执行页面检查，请重新加载扩展'};
    }
  }
  if(!s.sku && r?.error && !r.hold && st.wait && Date.now()-st.wait<17000){
    st.status=s.bandai?'等待商品列表加载…':'等待帖子加载，稍后再读…';
    await save(d);
    setTimeout(()=>run(()=>poll(tabId)),10000);
    return;
  }
  await record(d,s,r);
  await save(d);await flush(d);
}
function scheduleRead(id){setTimeout(()=>run(()=>poll(id)),7500)}
async function tick(){
  const d=await read(); if(!d.running)return;
  const map=await tabs(),later=[];
  for(const s of CW.all(d)){
    if(!d.enabled.includes(s.id))continue;
    const st=d.states[s.id]||={};
    if(s.bandai && !await chrome.permissions.contains({origins:['https://p-bandai.com/*']})){
      st.status='未授权 P-Bandai，请重新应用设置';st.kind='warn';st.wait=0;
      d.queue=d.queue.filter(e=>e.source!==s.id);
      continue;
    }
    const t=await getTab(map[s.id]);
    if(st.hold){if(t && matches(s,t.url))later.push(t.id);continue}
    if(st.wait && t){
      if(Date.now()-st.wait>7000)later.push(t.id);
      continue;
    }
    const leftForeground=st.resumeRefresh && t && (!t.active || !(await chrome.windows.get(t.windowId)).focused);
    if(!t || !st.due || st.due<=Date.now() || leftForeground) await requestTab(d,s,map);
  }
  await save(d);await flush(d);
  for(const id of later)run(()=>poll(id));
}
let tail=Promise.resolve();
function run(task){const p=tail.then(task);tail=p.catch(()=>{});return p}
async function ensure(){
  if(!await chrome.alarms.get('cw'))await chrome.alarms.create('cw',{periodInMinutes:1});
}
async function handle(m){
  const d=await read(),{auth}=await local.get('auth');
  if(m.op==='view'){
    const {pending:p}=await session.get('pending');
    const {pendingGroup:g}=await session.get('pendingGroup');
    return {d,bot:auth?.bot,pairing:!auth && p?.until>Date.now()?{bot:p.bot,code:p.code}:null,
      group:groupSummary(auth?.group),
      pendingGroup:auth && g?.until>Date.now()?{command:g.command,...groupSummary(g.candidate)}:null};
  }
  if(m.op.startsWith('group')){
    if(!auth?.chat)throw Error('请先完成 Telegram 私聊配对');
    if(m.op==='groupCancel'){await session.remove('pendingGroup');return {}}
    if(m.op==='groupRemove'){
      delete auth.group;
      d.queue=d.queue.filter(x=>!x.route||x.route==='private');
      d.pushError=d.queue.find(x=>x.failure)?.failure||'';
      await local.set({auth});await session.remove('pendingGroup');
      log(d,'已解除群组，后续提醒发往私聊');await save(d);return {};
    }
    if(m.op==='groupMode'||m.op==='groupTest'){
      if(!auth.group)throw Error('请先绑定群组');
      if(m.op==='groupTest'){
        await send(auth,{text:'✅ CardWatch 群组测试消息',time:Date.now()},true);
      }else{
        auth.group.both=!!m.both;await local.set({auth});
      }
      return {};
    }
    if(auth.group)throw Error('请先解除原群组');
    if(m.op==='groupBegin'){
      const command='/pair@'+auth.bot+' '+nonce();
      await session.set({pendingGroup:{command,owner:auth.chat,until:Date.now()+600000}});
      return {command};
    }
    const {pendingGroup:g}=await session.get('pendingGroup');
    if(!g||g.owner!==auth.chat||g.command!==m.command||g.until<=Date.now())throw Error('命令已失效，请重新绑定群组');
    if(m.op==='groupFind'){
      const updates=await telegram(auth.token,'getUpdates',{limit:100,timeout:0,offset:-100});
      const groups=new Map();
      for(const {message:x} of updates){
        if(!x || !['group','supergroup'].includes(x.chat?.type) || !Number.isSafeInteger(x.chat.id) || x.chat.id>=0 ||
          x.from?.id!==auth.chat || x.sender_chat || x.forward_origin || x.forward_date || x.text?.trim()!==g.command)continue;
        groups.set(x.chat.id,{title:cleanTitle(x.chat.title),chat:x.chat.id});
      }
      if(!groups.size)throw Error('未找到命令，请用已配对的本人账号在群内直接发送，不能匿名或转发。');
      if(groups.size!==1){await session.remove('pendingGroup');throw Error('命令出现在多个群，请重新生成并只发送到一个群。')}
      g.candidate=groups.values().next().value;await session.set({pendingGroup:g});return {};
    }
    if(m.op==='groupConfirm'){
      if(!g.candidate)throw Error('请先查找并核对群名');
      const group={...g.candidate,both:!!m.both,key:nonce()};
      await send({...auth,group},{text:'✅ CardWatch 群组配对成功。今后的新帖、补货与预售提醒会发到本群。'},true);
      await local.set({auth:{...auth,group}});await session.remove('pendingGroup');
      log(d,'已绑定 Telegram 群组');await save(d);return {};
    }
    throw Error('未知的群组操作');
  }
  if(m.op==='cancel'){await session.remove('pending');return {}}
  if(m.op==='add'){
    const item=CW.parseSource(m.url,m.name,CW.all(d));
    d.custom=[...(d.custom||[]),item];
    log(d,'加入列表 · '+item.name,item.url);
    await save(d);return {id:item.id};
  }
  if(m.op==='remove'){
    const item=d.custom?.find(s=>s.id===m.id);
    if(!item)throw Error('预设目标可通过取消勾选停用');
    d.custom=d.custom.filter(s=>s.id!==m.id);
    d.enabled=d.enabled.filter(id=>id!==m.id);
    d.queue=d.queue.filter(x=>x.source!==m.id);
    if(!d.queue.length)d.pushError='';
    delete d.states[m.id];
    const map=await tabs();delete map[m.id];await session.set({watchTabs:map});
    if(!d.enabled.length){d.running=false;await chrome.alarms.clear('cw')}
    log(d,'移出列表 · '+item.name);await save(d);return {};
  }
  if(m.op==='verify'){
    if(auth)throw Error('请先解除当前配对');
    const bot=await telegram(m.token,'getMe');
    const code=nonce();
    const pending={token:m.token,code,bot:bot.username,until:Date.now()+600000};
    await session.set({pending});return {code,bot:bot.username};
  }
  if(m.op==='pair'){
    const {pending:p}=await session.get('pending');
    if(!p || p.until<Date.now() || p.code!==m.code)throw Error('配对已过期，请重新验证 Token');
    const updates=await telegram(p.token,'getUpdates',{timeout:0,limit:100});
    const msg=updates.map(u=>u.message).find(x=>x?.chat.type==='private' && x.from?.id===x.chat.id &&
      [p.code,'/start '+p.code].includes(x.text?.trim()));
    if(!msg)throw Error('还没收到配对码，请私聊机器人发送下方配对码后重试');
    const a={token:p.token,chat:msg.chat.id,bot:p.bot};
    await send(a,{text:'✅ CardWatch 配对成功。请回到电脑面板启动监控。'});
    await local.set({auth:a});await session.remove('pending');
    d.pushError='';d.retry=0;log(d,'已配对 @'+a.bot);await save(d);return {};
  }
  if(m.op==='forget'){
    await local.remove('auth');await session.remove('pending');await session.remove('pendingGroup');
    d.running=false;d.queue=[];d.pushError='';d.retry=0;await chrome.alarms.clear('cw');await save(d);return {};
  }
  if(m.op==='test'){
    if(!auth)throw Error('请先配对 Telegram');
    await send(auth,{text:'✅ CardWatch 测试消息 · 手机通知通道正常',time:Date.now()});return {};
  }
  if(m.op==='focus'){
    const s=CW.all(d).find(x=>x.id===m.id);if(!s)return {};
    const t=await getTab((await tabs())[s.id]);
    if(t && (matches(s,t.url)||t.url?.startsWith(new URL(s.url).origin+'/blocked')||t.url?.startsWith('https://www.facebook.com/login'))){
      await chrome.windows.update(t.windowId,{focused:true});await chrome.tabs.update(t.id,{active:true});
    }else{
      const nt=await chrome.tabs.create({url:s.url});
      if(d.running && d.enabled.includes(s.id)){
        const map=await tabs();map[s.id]=nt.id;await session.set({watchTabs:map});
        const st=d.states[s.id]||={};st.wait=Date.now();
        await save(d);scheduleRead(nt.id);
      }
    }
    return {};
  }
  if(m.op==='stop'){
    d.running=false;await chrome.alarms.clear('cw');log(d,'已暂停监控');await save(d);return {};
  }
  if(m.op==='start'){
    if(!auth)throw Error('请先完成 Telegram 配对');
    if(!m.agree)throw Error('请先确认监控范围和网站许可');
    const enabled=CW.all(d).filter(s=>m.ids.includes(s.id)).map(s=>s.id);
    if(!enabled.length)throw Error('至少选择一个监控目标');
    d.enabled=enabled; d.minutes=[2,5,10,15,30].includes(m.minutes)?m.minutes:5;
    d.running=true;d.queue=d.queue.filter(e=>enabled.includes(e.source));
    for(const state of Object.values(d.states)){state.due=0;state.wait=0;state.hold=false}
    log(d,'启动监控 · '+enabled.length+' 个目标');await save(d);await ensure();await tick();return {};
  }
  throw Error('不支持的操作');
}
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  if(sender.url!==chrome.runtime.getURL('index.html'))return;
  run(()=>handle(msg)).then(v=>reply({ok:true,...v}),e=>reply({ok:false,error:e.message}));return true;
});
chrome.tabs.onUpdated.addListener((id,change)=>{
  if(change.status==='complete')tabs().then(map=>{if(Object.values(map).includes(id))scheduleRead(id)});
});
chrome.alarms.onAlarm.addListener(a=>{if(a.name==='cw')run(tick)});
chrome.action.onClicked.addListener(()=>chrome.runtime.openOptionsPage());
async function resume(){
  const d=await read(); if(d.running){await ensure();await tick()}
}
chrome.runtime.onStartup.addListener(()=>run(resume));
chrome.runtime.onInstalled.addListener(e=>{if(e.reason==='install')chrome.runtime.openOptionsPage();else run(resume)});
