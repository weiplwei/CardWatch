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
 a.equal(h.data.data.queue.length,1);h.context.offline=false;h.data.data.queue[0].retryAt=0;await h.tick();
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
test('已登录布局的第一个标题是 Facebook，两个目标的帖子仍应可读',()=>{
  for(const [s,href] of [[p,'/Poketcgalerts/posts/pfbidONE'],[r,'/permalink.php?story_fbid=pfbidTWO&id=61594057028722']]){
    const html='<h1>Facebook</h1><main><h1>'+s.name+'</h1>'+post(s,href)+'</main>';
    const result=view(s,html);
    a.equal(result.error,undefined);
    a.equal(result.posts.length,1);
  }
});
test('主页标题缺失仍能识别目标链接，无关域名和其他账号链接必须拒绝',()=>{
 const good=post(p,'/Poketcgalerts/posts/123');
 a.equal(view(p,good).posts?.length,1);
 a.equal(view(p,good,p.url+'/posts/').posts?.length,1);
 a.ok(view(p,good,'https://www.facebook.com/Other').error);
 a.ok(view(p,post(p,'/Other/posts/123')).error);
 a.ok(view(p,'<h1>Facebook</h1><p>Loading</p>').error.includes('链接'));
 a.equal(view(p,'<form><input type="password">Login</form>').hold,true);
});
test('可见正文无永久链接时使用内容去重，只接收目标作者，后补链接不重发',()=>{
 const html=(who,body,href='')=>'<section role="article"><h3>'+who+'</h3><div data-ad-preview="message">'+body+'</div>'+href+'</section>';
 const good=html(p.name,'New cards today'),noise=html('Other','Some news');
 const x=view(p,good+noise);a.equal(x.posts?.length,1);a.equal(x.posts[0].url,p.url);
 const init=cw.process(p,{},x,1).next;
 const next=view(p,html(p.name,'New cards today','<a href="/Poketcgalerts/posts/123">5 min</a>')+html(p.name,'Another restock'));
 a.equal(cw.process(p,init,next,2).events.length,1)
});
test('添加网址仅接受主页和商品，去掉跟踪参数、拒绝重复和外站',()=>{
 const fb=cw.parseSource('https://m.facebook.com/ExampleTCG/?ref=share','卡牌店',cw.sources);
 a.equal(fb.url,'https://www.facebook.com/ExampleTCG');a.equal(fb.user,'exampletcg');
 a.equal(view(fb,post({name:'Other Name'},'/ExampleTCG/posts/112')).posts?.length,1);
 const num=cw.parseSource('https://www.facebook.com/people/Test/1234567890/','',[]);
 a.equal(num.uid,'1234567890');
 const prod=cw.parseSource('https://www.walmart.ca/en/ip/card-box/AAA123456789?ref=x','A',[]);
 a.equal(prod.sku,'AAA123456789');a.equal(view(prod,shop().replace('One Piece','New card')).state,'in');
 for(const url of [p.url,r.url,w.url,'https://facebook.com/groups/123','https://www.facebook.com/Poketcgalerts/posts/123','https://facebook.com.evil.org/d','https://www.walmart.ca/en/search?q=x','https://facebook.com/login','https://www.facebook.com/permalink.php?story_fbid=123'])a.throws(()=>cw.parseSource(url,'',cw.sources));
});
test('自定义目标保存后手动启用，参与检查，删除后不再轮询',async()=>{
 const h=harness();h.data.auth={chat:12,token:'123456:'+'a'.repeat(32)};
 const {id}=await h.handle({op:'add',url:'https://facebook.com/ExampleTCG',name:'Example'});
 a.ok(!(await h.handle({op:'view'})).d.enabled.includes(id));
 await h.handle({op:'start',ids:[id],agree:true,minutes:2});a.equal(h.created.length,1);
 h.seen[1]={posts:[{id:'a'}]};await h.poll(1);a.ok(h.data.data.states[id].seen);
 await h.handle({op:'remove',id});await h.tick();a.equal(h.data.data.running,false);a.ok(!h.data.data.states[id]);a.equal(h.data.data.custom.length,0);
 await a.rejects(h.handle({op:'remove',id:'poke'}));
});
test('在旧版配对和设置基础上，面板能添加、应用、移除，保留原目标和配对',async()=>{
 const h=harness();
 h.data.auth={chat:12,token:'123456:'+'a'.repeat(32),bot:'FakeBot'};
 const before={...h.data.auth};
 h.data.data={running:true,minutes:2,states:{poke:{seen:['11'],ok:1}},enabled:['poke','v9'],queue:[],history:[]};
 const b=new JSDOM(read('index.html'),{url:'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/index.html',runScripts:'outside-only'}).window;
 try{
   b.chrome={runtime:{id:'test',sendMessage:async m=>({ok:true,...await h.handle(m)})}};
   b.confirm=()=>true;
   b.eval(read('core.js')+'\n'+read('panel.js'));
   await new Promise(resolve=>setImmediate(resolve));
   const ui=id=>b.document.getElementById(id);
   a.equal(ui('minutes').value,'2');a.equal(ui('paired').textContent,'已配对');
   ui('toggleAdd').click();a.equal(ui('adding').hidden,false);
   ui('targetUrl').value='https://www.facebook.com/ExampleTCG';
   ui('targetName').value='Example';
   await ui('addTarget').onclick();
   a.equal(ui('enablefb-exampletcg').checked,true);a.equal(ui('fb-exampletcg').innerText||ui('fb-exampletcg').textContent,'待应用');
   await ui('start').onclick();
   a.deepEqual(Array.from(h.data.data.enabled),['poke','v9','fb-exampletcg']);
   a.equal(h.created.length,3);a.equal(ui('minutes').value,'2');
   await ui('remove-fb-exampletcg').onclick();a.equal(ui('fb-exampletcg'),null);
   a.deepEqual(Array.from(h.data.data.enabled),['poke','v9']);a.equal(h.data.data.states.poke.seen[0],'11');
   a.deepEqual(h.data.auth,before);
 }finally{b.close()}
});
test('没有 article 标签的主页可按发布者区分正文，慢加载不会立即报错',async()=>{
 const html='<main><h1>Poke TCG Alerts</h1><div><h3>Poke TCG Alerts</h3><div data-ad-comet-preview="message">Restock</div></div><div><h3>Other</h3><div data-ad-comet-preview="message">Reply</div></div></main>';
 a.equal(view(p,html).posts.length,1);
 const h=harness();h.data.auth={chat:12,token:'123456:'+'a'.repeat(32)};
 await h.handle({op:'start',ids:['poke'],agree:true,minutes:2});
 h.seen[1]={error:'页面未就绪'};await h.poll(1);
 a.ok(h.data.data.states.poke.wait);a.ok(!h.data.data.states.poke.fail);
 h.seen[1]=view(p,html);await h.poll(1);
 a.equal(h.data.data.states.poke.kind,'ok');a.equal(h.sent.length,0);
});
test('第三方 tcg vault 缺货时仍标明卖家，第三方价格不会显示或推送',()=>{
 const sample='Sorry, this item is out of stock\nShop similar\n'+shop('tcg vault','Currently out of stock').replace('$29.95','$79.69');
 const result=view(v,sample);
 a.equal(result.state,'other');a.equal(result.seller,'tcg vault');a.ok(!result.price);
 const first=cw.process(v,{},result,1);
 a.match(first.next.status,/tcg vault/);a.match(first.next.status,/第三方/);a.doesNotMatch(first.next.status,/79\.69|自营缺货/);
 a.equal(first.events.length,0);
 const third=cw.process(v,first.next,view(v,shop('tcg vault')),2);
 a.equal(third.events.length,0);a.doesNotMatch(third.next.status,/\$/);
 const stock=cw.process(v,third.next,view(v,shop('Walmart Canada')),3);
 a.equal(stock.events.length,1);a.match(stock.next.status,/Walmart Canada/);
});
test('未知卖家、由 Walmart 配送的第三方均不推送，已知自营缺货可展示自营价格',()=>{
 const missing=view(v,shop('','Currently out of stock').replace('Sold and shipped by ',''));
 a.ok(!missing.price);a.ok(missing.error);a.equal(cw.process(v,{},missing,1).events.length,0);
 const fulfilled=view(v,shop('Walmart').replace('Sold and shipped by Walmart','Sold by tcg vault and shipped by Walmart'));
 a.equal(fulfilled.state,'other');a.equal(fulfilled.seller,'tcg vault');a.ok(!fulfilled.price);
 const self=cw.process(v,{},view(v,shop('Walmart','Currently out of stock')),2);
 a.match(self.next.status,/Walmart/);a.match(self.next.status,/缺货/);a.match(self.next.status,/29.95/);a.equal(self.events.length,0);
});
test('升级后移除旧版未核实的缺货价格并保留 Telegram 配对',async()=>{
 const h=harness();h.data.auth={bot:'TestBot'};
 h.data.data={running:false,minutes:2,states:{v9:{stock:'out',status:'缺货 · CA$79.69'}},enabled:['v9'],queue:[],history:[{url:v.url,text:v.name+' · 缺货 · CA$79.69'}]};
 const {d,bot}=await h.handle({op:'view'});
 a.doesNotMatch(JSON.stringify(d),/79\.69/);a.match(d.states.v9.status,/核对卖家/);a.equal(bot,'TestBot');
});
const series='https://p-bandai.com/us/series/onepiece-series?_f_shops=05-0004&_f_series=03-002';
const bandai={id:'pb-onepiece',name:'ONE PIECE',bandai:true,url:series};
const product=(sku,flag,title='ONE PIECE CARD GAME Booster Box',cost='120.00')=>
 '<a class="c-product__link" href="/us/item/'+sku+'?ref=shop"><p class="c-product__title">'+title+'</p><div class="c-product__price">US$\u200c'+cost+'</div><ul class="p-flag"><li class="p-flag__item">'+flag+'</li></ul></a>';
const seriesPage=cards=>'<main><h1>ONE PIECE</h1><div class="o-search-product">'+cards+'</div><div class="c-search-recommend-carousel">'+product('F2900447001','PRE-ORDER','DIGIMON TAMAGOTCHI')+product('N111','PRE-ORDER')+'</div></main>';
test('前台查看 RipSociety 仍读取现有帖子，切到后台后恢复刷新',async()=>{
 const h=harness();h.data.auth={chat:12,token:'123456:'+'a'.repeat(32)};
 const start={op:'start',ids:['rip'],agree:true,minutes:2};
 let reloads=0;h.context.chrome.windows={get:async()=>({focused:true})};
 h.context.chrome.tabs.reload=async()=>{reloads++};
 await h.handle(start);h.seen[1]={posts:[{id:'a',url:r.url}]};await h.poll(1);
 h.created[0].active=true;await h.handle(start);
 a.equal(reloads,0);a.notEqual(h.data.data.states.rip.kind,'warn');
 h.seen[1]={posts:[{id:'b',url:r.url}]};await h.poll(1);
 a.equal(h.sent.length,1);a.match(h.data.data.states.rip.status,/前台/);
 h.created[0].active=false;await h.tick();a.equal(reloads,1);
 await h.poll(1);a.equal(h.sent.length,1);a.doesNotMatch(h.data.data.states.rip.status,/前台/);
});
test('只接受 P-Bandai 美国海贼王卡牌筛选，链接可去跟踪参数与去重',()=>{
 const s=cw.parseSource(series+'&utm_source=x');a.equal(s.url,series);a.equal(s.bandai,true);
 a.throws(()=>cw.parseSource(series.replace('05-0004','04-1111')));
 a.throws(()=>cw.parseSource(series.replace('p-bandai.com','p-bandai.com.invalid')));
 a.throws(()=>cw.parseSource('https://p-bandai.com/us/series/onepiece-series?_f_series=03-002&_f_shops=05-0004','',[s]));
 a.ok(JSON.parse(read('manifest.json')).optional_host_permissions.includes('https://p-bandai.com/*'));
});
test('真实列表结构只识别独立 PRE-ORDER 标签，排除关闭、相似字样、配件和推荐位',()=>{
 const closed=product('N9065182001','PRE-ORDER CLOSED');
 const items=closed+product('N12','PRE-ORDER SOON')+product('N13','PRE-ORDER','ONE PIECE CARD GAME Official Playmat')+
 product('N14','PRE-ORDER','DIGIMON CARD GAME')+product('N15','SOLD OUT','ONE PIECE CARD GAME PRE-ORDER')+
 product('N16','PRE-ORDER')+product('N16','PRE-ORDER')+product('N17','PRE-ORDER</li><li class="p-flag__item">SOLD OUT');
 const check=view(bandai,seriesPage(items));a.equal(check.items?.length,1);
 a.equal(check.items[0].url,'https://p-bandai.com/us/item/N16');a.equal(check.items[0].price,'US$120.00');
 a.equal(view(bandai,seriesPage(closed)).items.length,0);a.ok(view(bandai,seriesPage('')).error);
 a.ok(view(bandai,seriesPage(items),series.replace('03-002','00-000')).error);
});
test('预售首次命中通知，跨轮去重，重排、暂时缺失或读取失败不重发，显式关闭后再开放可重发',()=>{
 const active=view(bandai,seriesPage(product('N12','PRE-ORDER')));
 const absent=view(bandai,seriesPage(product('N34','PRE-ORDER CLOSED')));
 const closed=view(bandai,seriesPage(product('N12','PRE-ORDER CLOSED')));
 let prev={},counts=[];for(const sample of [active,active,absent,{error:'loading'},active,closed,active]){
   const {next,events}=cw.process(bandai,prev,sample,1);counts.push(events.length);prev=next;
 }a.deepEqual(counts,[1,0,0,0,0,0,1])
});
test('只有在启用 P-Bandai 时请求可选权限，拒绝不改原监控；同意后发出商品直链',async()=>{
 const h=harness();h.data.auth={chat:12,token:'123456:'+'a'.repeat(32),bot:'FakeBot'};
 h.data.data={running:true,minutes:2,states:{},enabled:['rip'],queue:[],history:[],sellerRevision:1};
 const b=new JSDOM(read('index.html'),{url:'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/index.html',runScripts:'outside-only'}).window;
 let granted=false,requests=0;
 h.context.chrome.permissions={contains:async()=>granted};
 try{
   b.chrome={permissions:{request:async({origins})=>{requests++;a.equal(origins.join(','),'https://p-bandai.com/*');return granted}},runtime:{id:'test',sendMessage:async m=>({ok:true,...await h.handle(m)})}};
   b.eval(read('core.js')+'\n'+read('panel.js'));await new Promise(resolve=>setImmediate(resolve));
   const ui=id=>b.document.getElementById(id);
   ui('toggleAdd').click();ui('fillBandai').click();a.equal(ui('targetUrl').value,series);
   await ui('addTarget').onclick();a.equal(requests,0);
   await ui('start').onclick();a.equal(requests,1);a.equal(h.created.length,0);a.deepEqual(h.data.data.enabled,['rip']);
   granted=true;await ui('start').onclick();a.equal(h.created[1].url,series);
   h.seen[2]=view(bandai,seriesPage(product('N12','PRE-ORDER')));
   await h.poll(2);a.equal(h.sent.length,1);
   const button=h.sent[0].reply_markup.inline_keyboard[0][0];
   a.equal(button.url,'https://p-bandai.com/us/item/N12');a.equal(button.text,'查看预售商品');
   a.match(h.sent[0].text,/US\$120.00/);a.match(h.sent[0].text,/PRE-ORDER/);
   a.match(h.data.data.states['pb-onepiece'].status,/PRE-ORDER 1 件/);
   await ui('start').onclick();await h.poll(2);a.equal(h.created.length,2);a.equal(h.sent.length,1);
 }finally{b.close()}
});
test('预售已结束时丢弃断网积压，撤销网站权限后不再打开页面',async()=>{
 const h=harness();h.data.auth={chat:12,token:'123456:'+'a'.repeat(32)};
 let granted=true;h.context.chrome.permissions={contains:async()=>granted};
 const {id}=await h.handle({op:'add',url:series});
 const start={op:'start',ids:[id],agree:true,minutes:2};
 await h.handle(start);h.context.offline=true;
 h.seen[1]=view(bandai,seriesPage(product('N12','PRE-ORDER')));await h.poll(1);a.equal(h.data.data.queue.length,1);
 await h.handle(start);h.seen[1]=view(bandai,seriesPage(product('N12','PRE-ORDER CLOSED')));await h.poll(1);
 a.equal(h.data.data.queue.length,0);a.equal(h.sent.length,0);
 delete h.sessionData.watchTabs;granted=false;await h.tick();a.equal(h.created.length,1);a.match(h.data.data.states[id].status,/未授权/);
});
function groupHarness(){
 const h=harness();
 h.data.auth={chat:12,bot:'TestBot',token:'123456:'+'a'.repeat(32)};
 return h;
}
async function prepareGroup(h){
 const {command}=await h.handle({op:'groupBegin'});
 a.match(command,/^\/pair@TestBot [a-f0-9]{12}$/);
 const message={chat:{id:-100999,type:'supergroup',title:'Card Group'},from:{id:12},text:command};
 h.updates.push({message});await h.handle({op:'groupFind',command});
 const {pendingGroup}=await h.handle({op:'view'});
 a.equal(pendingGroup.title,'Card Group');a.equal(h.sent.length,0);return command;
}
test('群组只有已配对主人可绑定，阻止其他人、私聊、频道、匿名转发和过期命令',async()=>{
 const h=groupHarness();
 const {command}=await h.handle({op:'groupBegin'});
 const msg={chat:{id:-99,type:'group',title:'Group'},from:{id:12},text:command};
 for(const mod of [{from:{id:13}},{chat:{type:'private',id:12}},{chat:{type:'channel',id:-99}},{sender_chat:{}},{forward_origin:{}},{text:'wrong'}])h.updates.push({message:{...msg,...mod}});
 await a.rejects(h.handle({op:'groupFind',command}));a.equal(h.sent.length,0);
 h.updates.push({message:msg});h.sessionData.pendingGroup.until=0;
 await a.rejects(h.handle({op:'groupFind',command}));a.ok(!h.data.auth.group);
});
test('确认群名才发测试消息，默认只向群发送新提醒，解除群绑定后恢复私聊',async()=>{
 const h=groupHarness(),command=await prepareGroup(h);
 await h.handle({op:'groupConfirm',command,both:false});a.equal(h.sent[0].chat_id,-100999);
 const start={op:'start',ids:['v9'],agree:true,minutes:2};
 await h.handle(start);h.seen[1]={state:'in',seller:'Walmart'};await h.poll(1);
 a.deepEqual(h.sent.map(x=>x.chat_id),[-100999,-100999]);
 const state=await h.handle({op:'view'});a.ok(!JSON.stringify(state).includes('123456:'));a.equal(state.group.title,'Card Group');
 await h.handle({op:'groupRemove'});a.equal(h.data.auth.chat,12);a.ok(!h.data.auth.group);
 await h.handle(start);h.seen[1]={state:'out'};await h.poll(1);
 await h.handle(start);h.seen[1]={state:'in'};await h.poll(1);a.equal(h.sent.at(-1).chat_id,12);
});
test('群和私聊独立投递，失败只重试失败的群，解除后移除群待发消息',async()=>{
 const h=groupHarness(),command=await prepareGroup(h);
 await h.handle({op:'groupConfirm',command,both:true});h.sent.length=0;
 const base=h.context.fetch;let blocked=true;
 h.context.fetch=async(url,opts)=>{
   if(blocked&&JSON.parse(opts.body).chat_id===-100999)return {json:async()=>({ok:false,error_code:403})};
   return base(url,opts)
 };
 const start={op:'start',ids:['v9'],agree:true,minutes:2};
 await h.handle(start);h.seen[1]={state:'in',seller:'Walmart'};await h.poll(1);
 a.deepEqual(h.sent.map(x=>x.chat_id),[12]);a.equal(h.data.data.queue.length,1);
 blocked=false;h.data.data.queue[0].retryAt=0;
 await h.tick();a.deepEqual(h.sent.map(x=>x.chat_id),[12,-100999]);a.equal(h.data.data.queue.length,0);
 await h.handle(start);h.seen[1]={state:'out'};await h.poll(1);
 blocked=true;await h.handle(start);h.seen[1]={state:'in'};await h.poll(1);
 a.equal(h.data.data.queue.length,1);await h.handle({op:'groupRemove'});a.equal(h.data.data.queue.length,0);
});
test('群组面板按顺序生成命令、核对群名、发送测试、切换双发并解除',async()=>{
 const h=groupHarness(), b=new JSDOM(read('index.html'),{url:'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/index.html',runScripts:'outside-only'}).window;
 try{
   b.chrome={runtime:{id:'test',sendMessage:async m=>({ok:true,...await h.handle(m)})}};
   b.confirm=()=>true;
   b.eval(read('core.js')+'\n'+read('panel.js'));await new Promise(resolve=>setImmediate(resolve));
   const ui=id=>b.document.getElementById(id);
   await ui('groupBegin').onclick();const text=ui('groupCommand').value;
   a.match(text,/^\/pair@TestBot /);a.ok(ui('groupCheck').hidden);
   h.updates.push({message:{from:{id:12},text,chat:{id:-912345,type:'group',title:'<Team>'}}});
   await ui('groupFind').onclick();a.equal(ui('groupCheck').hidden,false);
   a.match(ui('checkName').textContent,/<Team>/);a.equal(h.sent.length,0);
   await ui('groupConfirm').onclick();a.equal(h.sent.length,1);a.equal(ui('groupReady').hidden,false);
   await ui('groupMode').onclick();a.equal(h.data.auth.group.both,true);
   await ui('groupTest').onclick();a.equal(h.sent[1].chat_id,-912345);
   await ui('groupRemove').onclick();a.equal(ui('groupReady').hidden,true);a.equal(h.data.auth.chat,12)
 }finally{b.close()}
});
test('群发送受限不会保存失败绑定，异常消息仅私发，重复确认无效',async()=>{
 const h=groupHarness(),command=await prepareGroup(h);
 h.context.offline=true;await a.rejects(h.handle({op:'groupConfirm',command}));a.ok(!h.data.auth.group);
 h.context.offline=false;await h.handle({op:'groupConfirm',command});await a.rejects(h.handle({op:'groupConfirm',command}));
 await h.handle({op:'start',ids:['rip'],agree:true,minutes:2});
 h.seen[1]={error:'需要验证',hold:true};await h.poll(1);a.deepEqual(h.sent.map(s=>s.chat_id),[-100999,12]);
});
const ripLayout=(author=r.url)=>'<main><h1>RipSociety</h1><div role="article"><h3><a href="'+author+'">RipSociety</a></h3>\n<a href="/permalink.php?story_fbid=pfbidExample&id=61594057028722">刚刚</a><div data-ad-preview="message">Card update</div></div></main>';
test('RipSociety 作者使用 profile.php 数字 ID 时，监控后台仍能读取帖子',async()=>{
 const h=harness();h.data.auth={chat:12,token:'123456:'+'a'.repeat(32)};
 await h.handle({op:'start',ids:['rip'],agree:true,minutes:2});
 h.context.chrome.scripting.executeScript=async({args:[s]})=>[{result:view(s,ripLayout(),'https://www.facebook.com/people/RipSociety/61594057028722/')}];
 await h.poll(1);
 const st=h.data.data.states.rip;
 a.equal(st.status,'首次记录 1 条');a.equal(st.kind,'ok');
});
test('RipSociety 作者主页带数字 ID 时可解析原帖并忽略追踪参数',()=>{
 const result=view(r,ripLayout('/profile.php?id=61594057028722&ref=feed'));
 a.equal(result.posts.length,1);a.equal(result.posts[0].id,'pfbidExample');
});
test('作者链接变化不重复提醒，第二条新帖只发一次，其他数字 ID 的正文不冒充目标',()=>{
 const posts=markup=>view(r,'<h1>RipSociety</h1>'+markup);
 const foreign=ripLayout('/profile.php?id=123456789').replace('id=61594057028722','id=123456789');
 const update=ripLayout().replace('pfbidExample','pfbidNew').replace('Card update','Next update');
 const previous=cw.process(r,{},posts(ripLayout()),100).next;
 const shuffled=posts(foreign+ripLayout('/people/RipSociety/61594057028722/')+update);
 a.equal(shuffled.posts.length,2);
 const result=cw.process(r,previous,shuffled,200);
 a.equal(result.events.length,1);a.match(result.events[0].url,/story_fbid=pfbidNew&id=61594057028722$/);
 a.equal(cw.process(r,result.next,shuffled,300).events.length,0);
});
test('页面异常、权限不足和导航中断单独提示，不记录错误里的私密地址',async()=>{
 for(const [err,expected] of [['Cannot access contents of url','网站访问权限'],['Frame was removed','正在跳转'],['','未返回结果'],['Other','未能执行页面检查']]){
  const h=harness();h.data.auth={chat:12,token:'123456:'+'a'.repeat(32)};
  await h.handle({op:'start',ids:['rip'],agree:true,minutes:2});h.data.data.states.rip.wait=Date.now()-25000;
  h.context.chrome.scripting.executeScript=async()=>{if(err)throw Error(err+' PRIVATE_DATA');return [{}]};
  await h.poll(1);
  a.ok(h.data.data.states.rip.status.includes(expected));a.ok(!JSON.stringify(h.data.data).includes('PRIVATE_DATA'))
 }
 const page=new JSDOM('<h1>RipSociety</h1>',{url:r.url,runScripts:'outside-only'}).window;
 try{
   Object.defineProperty(page.document.body,'innerText',{get(){throw new TypeError('PRIVATE_DATA')}});
   const result=page.eval('('+cw.inspect.toString()+')')(r);
   a.match(result.error,/页面解析异常（TypeError）/);a.ok(!result.error.includes('PRIVATE_DATA'));
 }finally{page.close()}
});
test('Chrome 首次没有结果时重读，恢复后不误报失败',async()=>{
 const h=harness();h.data.auth={chat:12,token:'123456:'+'a'.repeat(32)};
 await h.handle({op:'start',ids:['rip'],agree:true,minutes:2});await h.poll(1);
 a.ok(h.data.data.states.rip.wait);a.equal(h.data.data.states.rip.fail,undefined);
 h.seen[1]=view(r,ripLayout());await h.poll(1);
 a.equal(h.data.data.states.rip.kind,'ok');a.equal(h.sent.length,0)
});
