const CW = (() => {
  const sources = [
    {id:'poke', name:'Poke TCG Alerts', user:'poketcgalerts', uid:'61594640766909', url:'https://www.facebook.com/Poketcgalerts'},
    {id:'rip', name:'RipSociety', user:'ripsociety', uid:'61594057028722', url:'https://www.facebook.com/profile.php?id=61594057028722'},
    ...['5FLX7OXLF5G0','160ANQXN7ZV7'].map((sku,i)=>({id:'v'+(i+9),vol:i+9,sku,
      name:'One Piece Illustration Box Vol. '+(i+9),url:'https://www.walmart.ca/en/ip/seort/'+sku}))
  ];

  // Runs in the isolated world of an extension-created tab. No secrets are passed in.
  function inspect(s) {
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
    if(s.sku){
      const heading=flat(document.querySelector('#main-title,h1')?.innerText);
      const sku=path.split('/').at(-1).toUpperCase();
      if(sku!==s.sku || !new RegExp('One Piece.*Illustration Box Vol\\.?\\s*'+s.vol+'\\b','i').test(heading))
        return error('商品编号或版本不符，请检查页面');
      // Only consider the main purchase area following the product price.
      const start=body.search(/current price is|price when purchased online/i);
      const offer=start<0?'':body.slice(start,start+2200).split(/About this item|Add to list|More seller options|Similar items|Customers also|Product details|You may also like/i)[0];
      const seller=flat(offer.match(/Sold\s+(?:(?:and|&)\s+shipped\s+)?by[ \t]*\n?([^\n|•]+)/i)?.[1])
        .replace(/\s+(?:and\s+)?(?:shipped|fulfilled) by .*$/i,'').trim();
      const price=offer.match(/Current price is\s*(?:CAD\s*)?\$[\d,.]+/i)?.[0].match(/\$[\d,.]+/)?.[0]||'';
      if(/sorry, this item is out of stock|currently out of stock/i.test(body.slice(0,600)) ||
         /(?:^|\n)\s*(?:currently )?out of stock\s*(?:\n|$)/i.test(offer)) return {state:'out',price};
      if(!offer || !seller) return error('无法确认主报价卖家');
      if(!/^Walmart(?:\.ca| Canada(?: Corp\.?)?)?$/i.test(seller)) return {state:'other',seller:seller.slice(0,70),price};
      const button=[...document.querySelectorAll('button')].some(b=>{
        const label=flat(b.getAttribute('aria-label')||b.innerText);
        return /^Add to cart\b/i.test(label) && !b.disabled && b.getAttribute('aria-disabled')!=='true' &&
          b.getClientRects().length && (/^Add to cart$/i.test(label)||label.toLowerCase().includes(heading.toLowerCase()));
      });
      if(!button || !/(?:^|\n)\s*Add to cart\s*(?:\n|$)/i.test(offer))
        return error('已见自营报价，尚未确认可加入购物车');
      return {state:'in',price,seller};
    }
    const title=flat(document.querySelector('h1')?.innerText).toLowerCase();
    if(!(path==='/'+s.user || path==='/'+s.uid || path.endsWith('/'+s.uid) ||
      (path==='/profile.php' && new URL(location.href).searchParams.get('id')===s.uid)) ||
      !title.startsWith(s.name.toLowerCase())) return error('请检查主页是否可见或需登录');
    const found=new Map();
    for(const link of document.querySelectorAll('a[href]')){
      if(!link.getClientRects().length) continue;
      let u;try{u=new URL(link.href)}catch{continue}
      if(u.origin!==location.origin || u.searchParams.has('comment_id') || u.searchParams.has('reply_comment_id')) continue;
      const article=link.closest('[role="article"]');
      const author=flat(article?.querySelector('h2,h3,h4,strong')?.innerText || article?.innerText?.split('\n')[0]);
      const own=author.toLowerCase().startsWith(s.name.toLowerCase());
      const p=u.pathname.split('/').filter(Boolean);
      let id,url;
      if(p[1]==='posts' && [s.user,s.uid].includes(p[0].toLowerCase())){
        id=p[2];url=u.origin+'/'+p[0]+'/posts/'+id;
      }else if(['/permalink.php','/story.php'].includes(u.pathname) && u.searchParams.get('id')===s.uid){
        id=u.searchParams.get('story_fbid'); url=u.origin+'/permalink.php?story_fbid='+id+'&id='+s.uid;
      }else if(own && (p[0]==='reel'||p[1]==='videos')){
        id=p[0]==='reel'?p[1]:p[2];url=u.origin+u.pathname;
      }else continue;
      if(!/^(?:pfbid[A-Za-z0-9]+|\d+)$/.test(id||'') || (author && !own && !flat(article.innerText).toLowerCase().startsWith(s.name.toLowerCase()))) continue;
      const context=link.parentElement?.parentElement?.parentElement?.innerText||'';
      const stamp=context.match(/(20\d\d)年(\d+)月(\d+)日[^\n\d]{0,8}(\d+):(\d+)/);
      const time=stamp ? new Date(+stamp[1],+stamp[2]-1,+stamp[3],+stamp[4],+stamp[5]).getTime() : 0;
      const age=flat(link.getAttribute('aria-label')||link.innerText);
      const old=/\d+\s*(?:days?|weeks?|years?|[dwy]\b|天|周|年|月)/i.test(age);
      if(!found.has(id)) found.set(id,{id,url,time,old});
    }
    if(!found.size) return error('未读到帖子链接，请在标签页检查登录或可见性');
    return {posts:[...found.values()].slice(0,60)};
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
      if(s.sku){
        next.status=({out:'缺货',other:'已过滤第三方 · '+(r.seller||''),in:'自营可加入购物车'})[r.state]+(r.price?' · CA'+r.price:'');
        if(r.state==='in' && prev.stock!=='in')
          events.push({text:'🛒 Walmart Canada 自营'+(prev.stock?'补货':'有货')+'\n'+s.name+(r.price?'\nCA'+r.price:'')+'\n请核对配送地区和结算价格。',url:s.url});
        next.stock=r.state;
      }else{
        const known=new Set(prev.seen||[]);
        next.baseline=prev.baseline||now;
        for(const p of [...r.posts].reverse()){
          if(prev.seen && !known.has(p.id) && (p.time ? p.time>=(next.baseline-60000) : !p.old))
            events.push({text:'📢 '+s.name+' 发布了新帖',url:p.url});
          known.add(p.id);
        }
        next.seen=[...known].slice(-2000);
        next.status=(prev.seen?'本轮读取 ':'首次记录 ')+r.posts.length+' 条'+(events.length?' · 新增 '+events.length+' 条':'');
      }
    }
    return {next,events};
  }
  return {sources,inspect,process};
})();
