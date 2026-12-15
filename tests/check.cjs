const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),{JSDOM}=require('jsdom');
const read=f=>fs.readFileSync('CardWatch/'+f,'utf8');
const cw=vm.runInNewContext(read('core.js')+'\nCW',{URL});
const [p,r,v,w]=cw.sources;
function view(s,html,url=s.url){
 const {window:b}=new JSDOM(html,{url,runScripts:'outside-only'});
 Object.defineProperty(b.HTMLElement.prototype,'innerText',{get(){return this.textContent}});
 b.HTMLElement.prototype.getClientRects=()=>[1];
 const result=b.eval('('+cw.inspect.toString()+')')(s); b.close();return result;
}
const shop=(seller='Walmart Canada',action='Add to cart',vol=9)=>'<button>Add to cart</button>\n<h1>Bandai One Piece TCG: Illustration Box Vol. '+vol+'</h1>\nM8, $117.26, Out of stock\nCurrent price is\n$29.95\nPrice when purchased online\n<button>'+action+'</button>\nSold and shipped by '+seller+'\nAdd to list\nAbout this item\n<button>Add to cart</button>';
test('主报价必须是自营，匹配 SKU 和版本',()=>{
 a.equal(view(v,shop()).state,'in');a.equal(view(w,shop('Walmart','Add to cart',10)).state,'in');
 for(const s of ['tcg vault','Walmart Deals','Rarewaves','ShopWalmart','abc and shipped by Walmart'])a.equal(view(v,shop(s)).state,'other');
 a.equal(view(v,shop('Walmart','Currently out of stock')).state,'out');
 a.ok(view(v,shop(),w.url).error);a.ok(view(v,shop('Walmart','Add to cart',10)).error);
 a.ok(view(v,shop('Walmart','See options')).error);a.equal(view(v,shop()).price,'$29.95');
});
test('验证页单独暂停，错误不重置库存',()=>{
 const block=view(w,'Verify','https://www.walmart.ca/blocked?url=test');
 a.equal(block.hold,true);let {next,events}=cw.process(w,{stock:'in'},block,1);a.equal(events.length,1);
 a.equal(cw.process(w,next,block,2).events.length,0);a.equal(cw.process(w,next,{state:'in'},3).events.length,0)
});
test('库存持续有货只发一次，恢复供货重新提醒',()=>{
 let st={},res=[];for(const state of ['out','other','in','in','out','in']){let {next,events}=cw.process(v,st,{state},1);res.push(events.length);st=next}a.deepEqual(res,[0,0,1,0,0,1])
});
const post=(s,href,age='5分钟')=>'<section role="article"><h3>'+s.name+'</h3>\n<a href="'+href+'">'+age+'</a></section>';
test('两个账号及两种链接，过滤评论、错号和跟踪参数',()=>{
 let html='<h1>RipSociety</h1>'+post(r,'/permalink.php?story_fbid=pfbidABC&id=61594057028722&foo=1')+post(r,'/permalink.php?story_fbid=pfbidC&id=61594057028722&comment_id=123')+post(p,'/Poketcgalerts/posts/111');
 const q=view(r,html,'https://www.facebook.com/people/RipSociety/61594057028722/');
 a.equal(q.posts.length,1);a.equal(q.posts[0].url,'https://www.facebook.com/permalink.php?story_fbid=pfbidABC&id=61594057028722');
 const f=view(p,'<h1>Poke TCG Alerts</h1>'+post(p,'/Poketcgalerts/posts/112?ref=abc')+post(p,'/Poketcgalerts/posts/112'));
 a.equal(f.posts.length,1);a.equal(f.posts[0].id,'112');a.ok(view(p,'<h1>login</h1>').error)
});
test('首轮静默，置顶重排、多帖、去重、可识别旧帖',()=>{
 const posts=(...ids)=>({posts:ids.map(id=>({id,url:'https://www.facebook.com/'+id,old:id==='old'}))});
 const {next,events}=cw.process(p,{},posts('a','b'),1);a.equal(events.length,0);
 const update=cw.process(p,next,posts('b','a','c','d','old'),2);a.equal(update.events.length,2);
 a.equal(cw.process(p,update.next,posts('c','a','d','b'),3).events.length,0)
});
test('扩展清单和本地预览',()=>{
 const manifest=JSON.parse(read('manifest.json'));a.equal(manifest.host_permissions.length,3);
 const b=new JSDOM(read('index.html'),{runScripts:'outside-only'}).window;
 b.eval(read('core.js')+'\n'+read('panel.js'));a.equal(b.document.querySelectorAll('.row').length,4);
 a.equal(b.document.getElementById('verify').disabled,true);b.close()
});
function harness(){
 const data={},sessionData={},sent=[],created=[],updates=[],seen={},evt={addListener:()=>{}};
 const storage=o=>({get:async k=>({[k]:structuredClone(o[k])}),set:async x=>Object.assign(o,structuredClone(x)),remove:async k=>delete o[k],setAccessLevel:async()=>{}});
 const context={URL,crypto,AbortSignal,importScripts:()=>{},setTimeout:(fn,ms)=>ms<2000?fn():0,
 chrome:{storage:{local:storage(data),session:storage(sessionData)},action:{onClicked:evt,setBadgeText(){},setBadgeBackgroundColor(){}},runtime:{onMessage:evt,onInstalled:evt,onStartup:evt},tabs:{onUpdated:evt,create:async o=>{const t={id:created.length+1,...o};created.push(t);return t},get:async id=>created[id-1],reload:async()=>{}},alarms:{onAlarm:evt,clear:async()=>{},get:async()=>{},create:async()=>{}},scripting:{executeScript:async x=>[{result:seen[x.target.tabId]}]}},
 fetch:async(url,opts)=>{if(context.offline)throw Error('offline');let out;
 if(url.endsWith('getMe'))out={username:'TestBot'};
 if(url.endsWith('getUpdates'))out=updates;
 if(url.endsWith('sendMessage')){sent.push(JSON.parse(opts.body));out=true}
 return {json:async()=>({ok:true,result:out})}}};
 const api=vm.runInNewContext(read('core.js')+'\n'+read('worker.js')+'\n;({handle,poll,tick})',context);
 return {...api,data,sessionData,created,sent,seen,updates,context}
}
test('模拟完整配对、私聊校验、启动、失败重试、暂停与解绑',async()=>{
 const h=harness(),op=(op,rest)=>h.handle({op,...rest});
 await a.rejects(op('start',{agree:true}),/配对/);
 const {code}=await op('verify',{token:'123456:'+'a'.repeat(32)});
 const m=(type,text)=>({message:{chat:{id:12,type},from:{id:12},text}});
 h.updates.push(m('group',code),m('private','111'));await a.rejects(op('pair',{code}),/配对码/);
 h.updates.push(m('private','/start '+code));await op('pair',{code});a.equal(h.sent[0].chat_id,12);
 a.ok(!JSON.stringify(await op('view')).includes('123456:'));
 await op('start',{agree:true,minutes:5,ids:['poke','rip','v9','v10']});a.equal(h.created.length,4);
 h.seen[1]={posts:[{id:'abc'}]};await h.poll(1);a.equal(h.sent.length,1);
 h.seen[3]={state:'in',seller:'Walmart',price:'$30'};h.context.offline=true;await h.poll(3);
 a.equal(h.data.data.queue.length,1);h.context.offline=false;h.data.data.retry=0;await h.tick();
 a.equal(h.sent.length,2);a.ok(h.sent[1].text.includes('自营'));a.equal(h.data.data.queue.length,0);
 await op('stop');await h.poll(4);a.equal(h.data.data.running,false);await op('forget');a.ok(!h.data.auth)
});
test('帖子延迟展示不因上一轮检查而被跳过，屏蔽基线前发布的旧帖',()=>{
 const t=1700000000000, first=cw.process(p,{}, {posts:[{id:'original'}]},t).next;
 const later=cw.process(p,first,{posts:[{id:'original'}]},t+1800000).next;
 const update=cw.process(p,later,{posts:[{id:'late',time:t+120000,url:'late'},{id:'pre',time:t-120000,url:'pre'}]},t+2100000);
 a.equal(update.events.length,1);a.equal(update.events[0].url,'late')
});
test('重启后恢复监控但不重发旧帖，停用的目标不会重开',async()=>{
 const h=harness();h.data.auth={chat:12,token:'123456:'+'a'.repeat(32)};
 await h.handle({op:'start',agree:true,minutes:5,ids:['rip']});
 h.seen[1]={posts:[{id:'a'}]};await h.poll(1);
 delete h.sessionData.watchTabs;
 await h.tick();a.equal(h.created.length,2);a.equal(h.created[1].url,r.url);
 h.seen[2]={posts:[{id:'a'},{id:'b',url:r.url}]};await h.poll(2);a.equal(h.sent.length,1);
 await h.poll(2);a.equal(h.sent.length,1)
});
test('网络不通期间售罄的商品不补发过期提醒',async()=>{
 const h=harness();h.data.auth={chat:12,token:'123456:'+'a'.repeat(32)};
 const start={op:'start',agree:true,minutes:5,ids:['v10']};await h.handle(start);h.context.offline=true;
 h.seen[1]={state:'in'};await h.poll(1);a.equal(h.data.data.queue.length,1);await h.handle(start);
 h.seen[1]={state:'out'};await h.poll(1);a.equal(h.data.data.queue.length,0);a.equal(h.sent.length,0)
});
