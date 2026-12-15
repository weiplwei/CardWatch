const CW = (() => {
  const sources = [
    {id:'poke', name:'Poke TCG Alerts', user:'poketcgalerts', uid:'61594640766909', url:'https://www.facebook.com/Poketcgalerts'},
    {id:'rip', name:'RipSociety', user:'ripsociety', uid:'61594057028722', url:'https://www.facebook.com/profile.php?id=61594057028722'},
    ...['5FLX7OXLF5G0','160ANQXN7ZV7'].map((sku,i)=>({id:'v'+(i+9),vol:i+9,sku,
      name:'One Piece Illustration Box Vol. '+(i+9),url:'https://www.walmart.ca/en/ip/seort/'+sku}))
  ];

  const all=d=>sources.concat(d.custom||[]);
  const seriesUrl='https://p-bandai.com/us/series/onepiece-series?_f_shops=05-0004&_f_series=03-002';
  function isSeries(u){
    return u.origin==='https://p-bandai.com' && !u.username && !u.password &&
      u.pathname.replace(/\/+$/,'')==='/us/series/onepiece-series' &&
      u.searchParams.getAll('_f_shops').join(',')==='05-0004' &&
      u.searchParams.getAll('_f_series').join(',')==='03-002';
  }
  function parseSource(raw,label='',existing=sources){
    const bad=()=>{throw Error('请使用 Facebook 主页、Walmart.ca 商品或 P-Bandai 美国海贼王卡牌列表链接')};
    let u;try{u=new URL(raw.trim())}catch{bad()}
    if(u.protocol!=='https:'||u.port||u.username||u.password)bad();
    const path=u.pathname.replace(/\/+$/,'');
    const name=String(label).replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,' ').trim().slice(0,80);
    let s;
    if(isSeries(u)){
      s={id:'pb-onepiece',bandai:true,name:name||'P-Bandai US · 海贼王卡牌',url:seriesUrl};
    }else if(['www.walmart.ca','walmart.ca'].includes(u.hostname)){
      const sku=path.match(/^\/(?:en|fr)\/ip\/(?:[^/]+\/)?([a-z0-9]{6,20})$/i)?.[1]?.toUpperCase();
      if(!sku)bad();
      s={id:'wm-'+sku,name:name||'Walmart · '+sku,sku,url:'https://www.walmart.ca/en/ip/seort/'+sku};
    }else if(['www.facebook.com','facebook.com','m.facebook.com'].includes(u.hostname)){
      const uid=path==='/profile.php'?u.searchParams.get('id'):path.match(/^\/(?:people\/[^/]+\/)?(\d+)$/i)?.[1];
      const slug=path.match(/^\/([a-z0-9.]{2,80})(?:\/posts)?$/i)?.[1];
      if(uid && /^\d{5,24}$/.test(uid)){
        s={id:'fb-'+uid,uid,name:name||'Facebook · '+uid,url:'https://www.facebook.com/profile.php?id='+uid};
      }else{
        if(!slug||/^\d+$|\.php$|^(?:login|help|groups|share|events|pages|watch|friends|stories|settings|marketplace|reels?|messages|notifications|search|home|gaming|people|posts|photo|videos|me|security|checkpoint)$/i.test(slug)||!/^[a-z0-9]+(?:\.[a-z0-9]+)*$/i.test(slug))bad();
        const user=slug.toLowerCase();
        s={id:'fb-'+user,user,name:name||slug,url:'https://www.facebook.com/'+slug};
      }
    }else bad();
    if(existing.some(x=>x.id===s.id || (s.uid&&x.uid===s.uid) || (s.user&&x.user===s.user) || (s.sku&&x.sku===s.sku)))throw Error('这个目标已在列表中');
    return {...s,custom:true};
  }
  // Runs in the isolated world of an extension-created tab. No secrets are passed in.
  function inspect(s) {
    // executeScript serializes this function alone. Return a safe, specific
    // error from inside the page instead of losing exceptions at the tab boundary.
    try{return readPage()}
    catch(e){
      const reason=['TypeError','ReferenceError','SyntaxError','RangeError'].includes(e?.name)?e.name:'Error';
      return {error:'页面解析异常（'+reason+'），请反馈目标名称和版本',hold:false};
    }
    function readPage(){
    const flat=x=>(x||'').replace(/\s+/g,' ').trim();
    const root=document.body, body=root?.innerText || '';
    const error=(message,hold=false)=>({error:message,hold});
    const path=location.pathname.toLowerCase().replace(/\/+$/,'');
    if(location.origin!==new URL(s.url).origin) return error('页面离开目标网站',true);
    if(/\/(blocked|checkpoint|captcha|challenge|login)(\/|$)/i.test(path) ||
       /Verify Your Identity|Security Check|安全验证|身份验证/i.test(document.title) ||
       /we like real shoppers|press and hold the button below/i.test(body.slice(0,500)))
      return error('请在监控标签页完成验证或登录',true);
    if(!root || !body.trim()) return error('网页尚未加载');
    if(s.bandai){
      const params=new URL(location.href).searchParams;
      if(path!=='/us/series/onepiece-series' || params.getAll('_f_shops').join(',')!=='05-0004' ||
         params.getAll('_f_series').join(',')!=='03-002')
        return error('P-Bandai 的美国站或海贼王卡牌筛选已改变');
      // Search results and the unrelated recommendation carousel share the same card class.
      const cards=document.querySelectorAll('.o-search-product a.c-product__link[href]');
      const clean=x=>flat((x||'').replace(/[\u200b-\u200f\ufeff]/g,''));
      const active=new Map(),closed=new Set(),scanned=new Set();
      const visible=e=>e.getClientRects().length&&!e.closest('[hidden],[aria-hidden="true"]')&&
        getComputedStyle(e).visibility!=='hidden';
      for(const link of cards){
        if(!visible(link)||link.closest('.c-search-recommend-carousel'))continue;
        const u=new URL(link.href), id=u.pathname.match(/^\/us\/item\/([a-z0-9_-]+)\/?$/i)?.[1];
        if(!id||u.origin!==location.origin)continue;
        const title=clean(link.querySelector('.c-product__title')?.innerText);
        if(!title)continue;
        scanned.add(id);
        if(!/\bONE\s*PIECE\s+CARD\s+GAME\b/i.test(title) ||
          /\b(?:play\s*mats?|sleeves?|deck\s*(?:cases?|boxes?)|card\s*(?:cases?|holders?|binders?)|storage\s*box)\b/i.test(title) &&
          !/\b(?:boosters?|cards|packs?|set|collection)\b/i.test(title))continue;
        const flags=[...link.querySelectorAll('.p-flag__item')].filter(visible)
          .map(el=>clean(el.innerText).toUpperCase().replace(/[‐‑‒–—]/g,'-'));
        if(flags.some(f=>/CLOSED|ENDED|SOLD OUT|OUT OF STOCK|NO LONGER AVAILABLE|NOT AVAILABLE/.test(f))){
          closed.add(id);active.delete(id);continue;
        }
        if(!flags.includes('PRE-ORDER')||flags.some(f=>/COMING SOON|UPCOMING|NOT YET/.test(f))||closed.has(id))continue;
        const currency=clean(link.querySelector('.c-product__price')?.innerText);
        const price=currency.match(/US\$\s*[\d,]+(?:\.\d{2})?/i)?.[0].replace(/\s+/g,'')||'';
        active.set(id,{id,title:title.slice(0,210),price,url:u.origin+'/us/item/'+id});
      }
      if(!scanned.size){
        if(/\b0 results\b/i.test(body)&&/BANDAI CARD SHOP/i.test(body))return {items:[],closed:[],count:0};
        return error('尚未读到 P-Bandai 列表，请检查页面或地区');
      }
      return {items:[...active.values()],closed:[...closed],count:scanned.size};
    }
    if(s.sku){
      const heading=flat(document.querySelector('#main-title,h1')?.innerText);
      const sku=path.split('/').at(-1).toUpperCase();
      if(sku!==s.sku || !heading || (s.vol && !new RegExp('One Piece.*Illustration Box Vol\\.?\\s*'+s.vol+'\\b','i').test(heading)))
        return error('商品编号或版本不符，请检查页面');
      // Only consider the main purchase area following the product price.
      const titleAt=body.indexOf(document.querySelector('#main-title,h1').innerText);
      const detail=body.slice(Math.max(0,titleAt));
      const start=detail.search(/current price is|price when purchased online/i);
      const offer=start<0?'':detail.slice(start,start+2200).split(/About this item|Add to list|More seller options|Similar items|Customers also|Product details|You may also like/i)[0];
      const seller=flat(offer.match(/Sold\s+(?:(?:and|&)\s+shipped\s+)?by[ \t]*\n?([^\n|•]+)/i)?.[1])
        .replace(/\s+(?:and\s+)?(?:shipped|fulfilled) by .*$/i,'').trim();
      // Seller provenance must be established before interpreting price or availability.
      if(!offer || !seller) return error('主报价卖家未确认，暂不提醒');
      const out=/sorry, this item is out of stock|currently out of stock/i.test(body.slice(0,600)) ||
         /(?:^|\n)\s*(?:currently )?out of stock\s*(?:\n|$)/i.test(offer);
      if(!/^Walmart(?:\.ca| Canada(?: Corp\.?)?)?$/i.test(seller))
        return {state:'other',seller:seller.slice(0,70),out};
      const price=offer.match(/Current price is\s*(?:CAD\s*)?\$[\d,.]+/i)?.[0].match(/\$[\d,.]+/)?.[0]||'';
      if(out)return {state:'out',seller,price};
      const button=[...document.querySelectorAll('button')].some(b=>{
        const label=flat(b.getAttribute('aria-label')||b.innerText);
        return /^Add to cart\b/i.test(label) && !b.disabled && b.getAttribute('aria-disabled')!=='true' &&
          b.getClientRects().length && (/^Add to cart$/i.test(label)||label.toLowerCase().includes(heading.toLowerCase()));
      });
      if(!button || !/(?:^|\n)\s*Add to cart\s*(?:\n|$)/i.test(offer))
        return error('已见自营报价，尚未确认可加入购物车');
      return {state:'in',price,seller};
    }
    const identity=href=>{
      // DOM anchors expose .search but not URL.searchParams. Normalize both
      // page and author hrefs before reading a numeric profile ID.
      let u;
      try{u=new URL(href,location.href)}catch{return false}
      if(u.origin!==location.origin)return false;
      const key=u.pathname.replace(/\/+$/,'').replace(/\/posts$/i,'').toLowerCase();
      return !!((s.user&&key==='/'+s.user) || (s.uid&&(key==='/'+s.uid ||
        (key.startsWith('/people/')&&key.endsWith('/'+s.uid)) ||
        (key==='/profile.php' && u.searchParams.get('id')===s.uid))));
    };
    if(!identity(location.href))return error('主页地址与目标不一致，请核对跳转后的网址');
    const norm=t=>flat(t).replace(/[\u200b-\u200f\ufeff]/g,'').toLowerCase();
    const names=new Set([s.custom?'':norm(s.name),s.user,
      ...[...document.querySelectorAll('main h1,[role="main"] h1,h1,[role="heading"][aria-level="1"]')]
        .filter(h=>!h.closest('[role="article"]')).map(h=>norm(h.innerText))]
      .filter(t=>t && t!=='facebook'));
    const owner=article=>{
      if(!article)return false;
      const heading=article.querySelector('h2,h3,h4,[role="heading"],strong');
      const by=heading?.querySelector('a[href]');
      if(by && identity(by.href))return true;
      if(by && s.uid && by.pathname==='/profile.php' && /[?&]id=\d+/.test(by.search))return false;
      return names.has(norm(heading?.innerText)) || names.has(norm(article.innerText?.split('\n')[0]));
    };
    const postContainer=node=>{
      const card=node.closest('[role="article"],[aria-posinset]');
      if(card)return card;
      // Some logged-in feeds have an unlabelled wrapper around title and message.
      for(let el=node.parentElement,n=0;el&&n<12;el=el.parentElement,n++){
        if(el.matches('main,[role="main"],[role="feed"],body'))break;
        if(el.querySelector('h2,h3,h4,[role="heading"]'))return el;
      }
      return null;
    };
    const found=new Map(),linked=new Map();
    for(const link of document.querySelectorAll('a[href]')){
      if(!link.getClientRects().length) continue;
      let u;try{u=new URL(link.href)}catch{continue}
      if(u.origin!==location.origin || u.searchParams.has('comment_id') || u.searchParams.has('reply_comment_id')) continue;
      if(!/\/posts\/|\/videos\/|^\/(reel\/|permalink\.php|story\.php)/i.test(u.pathname))continue;
      const article=postContainer(link);
      const own=owner(article);
      const p=u.pathname.split('/').filter(Boolean);
      let id,url;
      if(p[1]==='posts' && ([s.user,s.uid].includes(p[0].toLowerCase()) || (own && s.uid && !s.user && /^\D/.test(p[0])))){
        id=p[2];url=u.origin+'/'+p[0]+'/posts/'+id;
      }else if(['/permalink.php','/story.php'].includes(u.pathname) && (s.uid?u.searchParams.get('id')===s.uid:own && /^\d+$/.test(u.searchParams.get('id')))){
        id=u.searchParams.get('story_fbid'); url=u.origin+'/permalink.php?story_fbid='+id+'&id='+u.searchParams.get('id');
      }else if(own && (p[0]==='reel'||p[1]==='videos')){
        id=p[0]==='reel'?p[1]:p[2];url=u.origin+u.pathname;
      }else continue;
      if(!/^(?:pfbid[A-Za-z0-9]+|\d+)$/.test(id||''))continue;
      const context=link.parentElement?.parentElement?.parentElement?.innerText||'';
      const stamp=context.match(/(20\d\d)年(\d+)月(\d+)日[^\n\d]{0,8}(\d+):(\d+)/);
      const time=stamp ? new Date(+stamp[1],+stamp[2]-1,+stamp[3],+stamp[4],+stamp[5]).getTime() : 0;
      const age=flat(link.getAttribute('aria-label')||link.innerText);
      const old=/\d+\s*(?:days?|weeks?|years?|[dwy]\b|天|周|年|月)/i.test(age);
      if(!found.has(id)) found.set(id,{id,url,time,old});
      if(article&&own&&!linked.has(article))linked.set(article,id);
    }
    // Some layouts only expose a permalink after interaction. Keep a local
    // fingerprint, never a copy of the message, and reconcile a later permalink.
    for(const m of document.querySelectorAll('[data-ad-preview="message"],[data-ad-comet-preview="message"],[data-ad-rendering-role="story_message"]')){
      const article=postContainer(m);
      const text=flat(m.innerText);
      if(!text || !m.getClientRects().length || !owner(article))continue;
      let hash=2166136261;
      for(let i=0;i<text.length;i++)hash=Math.imul(hash^text.charCodeAt(i),16777619);
      const key='text-'+text.length+'-'+(hash>>>0);
      const direct=found.get(linked.get(article));
      if(direct){direct.key=key;found.delete(key)}
      else if(![...found.values()].some(x=>x.key===key))found.set(key,{id:key,key,url:s.url,fallback:true});
    }
    if(!found.size){
      if(document.querySelector('input[type=password]'))return error('页面要求登录，请打开此主页确认',true);
      return error('未找到可识别的帖子链接或正文，请检查页面加载情况');
    }
    return {posts:[...found.values()].slice(0,60)};
    }
  }
  function process(s,prev,r,now){
    const next={...prev,checked:now,hold:false,fail:0},events=[];
    if(r.error){
      next.fail=(prev.fail||0)+1;next.hold=!!r.hold;next.status=r.error;next.kind='warn';
      if((next.hold||next.fail>=3)&&!prev.warned){
        next.warned=true;events.push({text:'⚠️ '+s.name+'\n'+r.error+(r.hold?'。已暂停此项。':'。将继续尝试。'),url:s.url});
      }
    }else{
      next.warned=false;next.ok=now;next.kind='ok';
      if(s.bandai){
        const notified=new Set(prev.notified||[]);
        for(const id of r.closed)notified.delete(id);
        for(const item of r.items){
          if(notified.has(item.id))continue;
          events.push({preorder:item.id,url:item.url,text:'🔴 P-Bandai US · PRE-ORDER\n'+item.title+
            (item.price?'\n'+item.price:'')+'\n请打开商品页确认预售时间和余量。'});
          notified.add(item.id);
        }
        next.notified=[...notified].slice(-2000);
        next.status='本页 '+r.count+' 件 · PRE-ORDER '+r.items.length+' 件'+(events.length?' · 新增 '+events.length:'');
      }else if(s.sku){
        next.status=r.state==='other'
          ? '第三方 · '+r.seller+(r.out?' · 缺货':'')+'（已过滤）'
          : (r.seller||'Walmart')+(r.state==='out'?' · 自营缺货':' · 自营可加入购物车')+(r.price?' · CA'+r.price:'');
        if(r.state==='in' && prev.stock!=='in')
          events.push({text:'🛒 Walmart Canada 自营'+(prev.stock?'补货':'有货')+'\n'+s.name+(r.price?'\nCA'+r.price:'')+'\n请核对配送地区和结算价格。',url:s.url});
        next.stock=r.state;
      }else{
        const known=new Set(prev.seen||[]);
        next.baseline=prev.baseline||now;
        for(const p of [...r.posts].reverse()){
          if(prev.seen && !known.has(p.id) && !(p.key&&known.has(p.key)) && (p.time ? p.time>=(next.baseline-60000) : !p.old))
            events.push({text:'📢 '+s.name+(p.fallback?' 发现新内容，点开主页查看':' 发布了新帖'),url:p.url});
          known.add(p.id);
          if(p.key)known.add(p.key);
        }
        next.seen=[...known].slice(-2000);
        next.status=(prev.seen?'本轮读取 ':'首次记录 ')+r.posts.length+' 条'+(r.posts.some(p=>p.fallback)?' · 含正文识别':'')+(events.length?' · 新增 '+events.length+' 条':'');
      }
    }
    return {next,events};
  }
  return {sources,all,parseSource,inspect,process,isSeries,seriesUrl};
})();
