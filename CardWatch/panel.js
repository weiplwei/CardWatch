const $=id=>document.getElementById(id);
let code='',loaded=false,wasRunning=false,groupCopy=false;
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
  const button=$(id);
  button.onclick=async()=>{
    button.disabled=true;show(dest,'处理中…');
    try{const result=await task();show(dest,result||'',true);await refresh()}
    catch(e){show(dest,e.message)}
    finally{button.disabled=false}
  };
}
let current=CW.sources;
function addRow(s){
  const row=el('div','row',''),check=el('input','',''),info=el('div','info','');
  check.id='enable'+s.id;check.type='checkbox';check.checked=true;check.setAttribute('aria-label',s.name);
  const btn=el('button','link',s.name);btn.id='open'+s.id;
  const status=el('div','state','未检查');status.id=s.id;
  info.append(btn,el('div','mute',s.bandai?'P-Bandai US · 仅 PRE-ORDER':s.sku?'仅提醒自营 · '+s.sku:'Facebook · 全部新帖'));
  row.id='row-'+s.id;
  const icon=s.bandai?el('div','icon bandai','PB'):el('div',s.sku?'icon box':'icon',s.sku?(s.vol?'V'+s.vol:'W'):'f');
  row.append(check,icon,info,status);$('rows').append(row);
  btn.title=s.url;
  if(s.custom){
    const remove=el('button','remove','移除');remove.id='remove-'+s.id;
    info.lastChild.append(remove);
    bind(remove.id,async()=>{
      if(!confirm('从列表移除「'+s.name+'」并停止其提醒？'))return;
      await rpc('remove',{id:s.id});return '已移除，可关闭对应标签页。';
    },'actionMsg');
  }
  bind(btn.id,async()=>{await rpc('focus',{id:s.id})},'actionMsg');
}
current.forEach(addRow);
function toggleAdd(open){
  $('adding').hidden=!open;
  $('toggleAdd').setAttribute('aria-expanded',String(open));
  $('toggleAdd').textContent=open?'收起':'＋ 添加监控';
  if(open)$('targetUrl').focus();
}
$('toggleAdd').onclick=()=>toggleAdd($('adding').hidden);
$('fillBandai').onclick=()=>{
  $('targetUrl').value=CW.seriesUrl;
  show('addMsg','');
  $('addTarget').focus();
};
bind('addTarget',async()=>{
  const {id}=await rpc('add',{url:$('targetUrl').value,name:$('targetName').value});
  await refresh();
  $('enable'+id).checked=true;
  $('targetUrl').value='';$('targetName').value='';
  toggleAdd(false);
  show('actionMsg','已加入列表，点击「'+$('start').textContent+'」启用新目标。',true);
},'addMsg');
async function refresh(){
  const {d,bot,pairing,group,pendingGroup}=await rpc('view');
  $('groupBegin').hidden=!!group||!!pendingGroup;
  $('groupWizard').hidden=!pendingGroup;
  $('groupReady').hidden=!group;
  $('groupCheck').hidden=!pendingGroup?.title;
  $('groupFind').hidden=!!pendingGroup?.title;
  const command=pendingGroup?.command||'';
  if($('groupCommand').value!==command){
    $('groupCommand').value=command;$('groupBoth').checked=false;
  }
  $('checkName').textContent=pendingGroup?.title?'目标群 · '+pendingGroup.title+'（尾号 '+pendingGroup.suffix+'）':'';
  groupCopy=!!group?.both;
  $('groupName').textContent=group?'群组 · '+group.title+'（尾号 '+group.suffix+'）':'';
  $('groupSummary').textContent=groupCopy?'发送给群组和本人':'新帖、补货和预售只发群组';
  $('groupMode').textContent=groupCopy?'改为只发群组':'同时发给我';
  const next=CW.all(d);
  for(const s of current)if(!next.some(x=>x.id===s.id))$('row-'+s.id)?.remove();
  for(const s of next)if(!$('row-'+s.id)){addRow(s);$('enable'+s.id).checked=d.enabled.includes(s.id)}
  current=next;
  if(pairing && !code){
    code=pairing.code;$('code').textContent=code;$('botlink').textContent='@'+pairing.bot;
    $('botlink').href='https://t.me/'+pairing.bot+'?start='+code;
  }
  if(bot)code='';
  if(!loaded||wasRunning!==d.running){
    $('minutes').value=d.minutes;$('agree').checked=d.running;
    for(const s of current)$('enable'+s.id).checked=d.enabled.includes(s.id);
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
  for(const s of current){
    const st=d.states[s.id],holder=$(s.id);
    const active=d.enabled.includes(s.id);
    const overdue=d.running&&active&&st&&!st.hold&&((st.wait && Date.now()-st.wait>125000)||(!st.wait && st.due && Date.now()-st.due>125000));
    holder.replaceChildren(el('div',overdue?'warn':active?st?.kind||'':'',!active?($('enable'+s.id).checked?'待应用':'未启用'):overdue?'检查延迟，请重试':st?.status||'未检查'));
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
bind('forget',async()=>{if(confirm('将暂停监控并清除本人、群组配对和待发消息，确定继续？')){await rpc('forget');return '已解除配对。'}});
$('groupCommand').onclick=()=>$('groupCommand').select();
bind('groupBegin',async()=>{await rpc('groupBegin');return '点击命令可全选，复制到目标群。'});
bind('groupCancel',async()=>{await rpc('groupCancel')});
bind('groupFind',async()=>{await rpc('groupFind',{command:$('groupCommand').value});return '已找到，请先核对群名。'});
bind('groupConfirm',async()=>{
  await rpc('groupConfirm',{command:$('groupCommand').value,both:$('groupBoth').checked});
  return '已绑定，测试消息已发到该群。';
});
bind('groupTest',async()=>{await rpc('groupTest');return '已向绑定群发送测试消息。'});
bind('groupMode',async()=>{await rpc('groupMode',{both:!groupCopy});return '后续提醒接收方式已更新。'});
bind('groupRemove',async()=>{
  if(confirm('解除群组并取消待发群消息？后续提醒将发给本人。')){
    await rpc('groupRemove');return '已恢复本人私聊提醒。';
  }
});
bind('start',async()=>{
  const selected=current.filter(s=>$('enable'+s.id).checked);
  if(!$('agree').checked)throw Error('请先确认监控范围和网站许可');
  if(selected.some(s=>s.bandai)){
    const granted=await chrome.permissions.request({origins:['https://p-bandai.com/*']});
    if(!granted)throw Error('未授权 P-Bandai，本次设置未生效。可取消勾选此项后重试。');
  }
  await rpc('start',{ids:selected.map(s=>s.id),minutes:Number($('minutes').value),agree:true});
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
