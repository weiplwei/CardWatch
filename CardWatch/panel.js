const $=id=>document.getElementById(id);
let code='',loaded=false,wasRunning=false;
const live=!!globalThis.chrome?.runtime?.id && location.protocol==='chrome-extension:';
const clock=t=>new Date(t).toLocaleTimeString('zh-CN',{hour12:false});
function el(tag,cls,text){const node=document.createElement(tag);node.className=cls;node.textContent=text;return node}
function show(id,text,success=false){$(id).textContent=text;$(id).className=success?'success':''}
async function rpc(op,fields={}){
  const r=await chrome.runtime.sendMessage({op,...fields});
  if(!r?.ok)throw Error(r?.error||'扩展连接中断，请重新打开面板');
  return r;
}
function bind(id,task,dest='msg'){
  $(id).onclick=async()=>{
    $(id).disabled=true;show(dest,'处理中…');
    try{const result=await task();show(dest,result||'',true);await refresh()}
    catch(e){show(dest,e.message)}
    finally{$(id).disabled=false}
  };
}
for(const s of CW.sources){
  const row=el('div','row',''),check=el('input','',''),info=el('div','info','');
  check.id='enable'+s.id;check.type='checkbox';check.checked=true;check.setAttribute('aria-label',s.name);
  const btn=el('button','link',s.name);btn.id='open'+s.id;
  const status=el('div','state','未检查');status.id=s.id;
  info.append(btn,el('div','mute',s.sku?'Walmart 自营 · '+s.sku:'Facebook · 全部新帖'));
  row.append(check,el('div',s.sku?'icon box':'icon',s.sku?'V'+s.vol:'f'),info,status);$('rows').append(row);
  bind(btn.id,async()=>{await rpc('focus',{id:s.id})},'actionMsg');
}
async function refresh(){
  const {d,bot,pairing}=await rpc('view');
  if(pairing && !code){
    code=pairing.code;$('code').textContent=code;$('botlink').textContent='@'+pairing.bot;
    $('botlink').href='https://t.me/'+pairing.bot+'?start='+code;
  }
  if(bot)code='';
  if(!loaded||wasRunning!==d.running){
    $('minutes').value=d.minutes;$('agree').checked=d.running;
    for(const s of CW.sources)$('enable'+s.id).checked=d.enabled.includes(s.id);
    loaded=true;wasRunning=d.running;
  }
  const n=d.enabled.filter(id=>d.states[id]?.kind==='warn').length;
  $('live').textContent=!d.running?'已停止':d.pushError?'Telegram 发送失败':n?n+' 项需检查':'监控运行中';
  $('live').className=!d.running?'':n||d.pushError?'warn':'on';
  $('stop').hidden=!d.running;$('start').textContent=d.running?'应用设置并重新检查':'启动监控';
  $('paired').textContent=bot?'已配对':'未配对';$('paired').className=bot?'tag on':'tag';
  $('setup').hidden=!!bot||!!code;$('pairing').hidden=!code;$('connected').hidden=!bot;
  $('bot').textContent=bot?'私聊 @'+bot:'';
  $('queue').textContent=(d.pushError||'')+(d.queue.length?' · 待发 '+d.queue.length:'');
  for(const s of CW.sources){
    const st=d.states[s.id],holder=$(s.id);
    const active=d.enabled.includes(s.id);
    const overdue=d.running&&active&&st&&!st.hold&&((st.wait && Date.now()-st.wait>125000)||(!st.wait && st.due && Date.now()-st.due>125000));
    holder.replaceChildren(el('div',overdue?'warn':active?st?.kind||'':'',!active?'未启用':overdue?'检查延迟，请重试':st?.status||'未检查'));
    if(st?.checked&&active)holder.append(el('div','mute','上次检查 '+clock(st.checked)));
  }
  if(d.history.length){
    const list=d.history.map(h=>{
      const row=el('div','',''),a=el(h.url?'a':'span','',h.text);
      if(h.url){a.href=h.url;a.target='_blank';a.rel='noopener'}
      row.append(el('time','',new Date(h.time).toLocaleDateString('zh-CN',{month:'numeric',day:'numeric'})+' '+clock(h.time)),a);return row;
    });$('events').replaceChildren(...list);
  }
}
bind('verify',async()=>{
  const res=await rpc('verify',{token:$('token').value.trim()});
  $('token').value='';code=res.code;$('code').textContent=code;$('botlink').textContent='@'+res.bot;
  $('botlink').href='https://t.me/'+res.bot+'?start='+code;
});
bind('back',async()=>{await rpc('cancel');code=''});
bind('pair',async()=>{await rpc('pair',{code});code='';$('code').textContent='';return '测试消息已发出，请确认 iPhone 收到提醒。'});
bind('test',async()=>{await rpc('test');return '已发送，请检查 Telegram。'});
bind('forget',async()=>{if(confirm('将暂停监控并清除本地配对和待发消息，确定继续？')){await rpc('forget');return '已解除配对。'}});
bind('start',async()=>{
  await rpc('start',{ids:CW.sources.filter(s=>$('enable'+s.id).checked).map(s=>s.id),minutes:Number($('minutes').value),agree:$('agree').checked});
  return '已启动。请查看每项的读取结果。';
},'actionMsg');
bind('stop',async()=>{await rpc('stop');return '已暂停，专用标签页可以关闭。'},'actionMsg');
if(live){
  const update=()=>refresh().catch(()=>show('actionMsg','无法连接扩展，请重新打开面板。'));
  update();setInterval(update,4000);
}else{
  $('preview').hidden=false;
  for(const input of document.querySelectorAll('input,button,select'))input.disabled=true;
}
