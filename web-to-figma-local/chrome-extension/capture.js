/* Self-contained function, injected into the active page's isolated world. */
async function capturePage(options) {
  const warnings = [], urls = new Set();
  const maxNodes = 22000, maxHeight = 100000;
  const original = {x:scrollX,y:scrollY};
  const wait = ms => new Promise(r=>setTimeout(r,ms));
  const root = document.documentElement;
  let count=0, skipped=0, truncated=false; const paused=[]; let clipped=0;
  const round = x => Math.round(x*100)/100;
  const rect = r => ({x:round(r.left+scrollX),y:round(r.top+scrollY),w:round(r.width),h:round(r.height)});
  const num = v => parseFloat(v)||0;
  const colorVisible = c => c && c!=='transparent' && !/^rgba\([^)]*,\s*0(?:\.0+)?\s*\)$/.test(c);
  function source(v){try{const u=new URL(v,location.href);if(['http:','https:','data:','blob:'].includes(u.protocol)){urls.add(u.href);return u.href;}}catch(e){}return null;}
  // Parse each computed CSS URL, including quoted URLs containing parentheses.
  const urlPattern=/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi;
  function cssUrls(value){return [...String(value||'').matchAll(urlPattern)].map(m=>m[1]??m[2]??m[3].trim());}
  const NS='http://www.w3.org/2000/svg', spriteDocs=new Map();
  const svgProps=['fill','fill-opacity','fill-rule','stroke','stroke-width','stroke-opacity','stroke-linecap','stroke-linejoin','stroke-dasharray','stroke-dashoffset','stroke-miterlimit','opacity','color','stop-color','stop-opacity','clip-rule','clip-path','mask','filter','visibility','display','paint-order','vector-effect','marker-start','marker-mid','marker-end'];
  const hrefOf=e=>e.getAttribute('href')||e.getAttribute('xlink:href')||'';
  function localize(v){return String(v).replace(/url\(["']?([^)'" ]+)["']?\)/g,(m,u)=>{try{const a=new URL(u,location.href),b=new URL(location.href);if(a.origin===b.origin&&a.pathname===b.pathname&&a.search===b.search&&a.hash)return 'url('+a.hash+')';}catch(_){}return m;});}
  async function loadSprites(){const jobs=[];for(const u of document.querySelectorAll('svg use')){const ref=hrefOf(u);if(!ref||ref.startsWith('#'))continue;try{const url=new URL(ref,location.href);if(!url.hash)continue;url.hash='';if(spriteDocs.has(url.href))continue;spriteDocs.set(url.href,null);jobs.push((async()=>{try{const r=await fetch(url.href,{credentials:'same-origin',signal:AbortSignal.timeout(6000)});if(!r.ok)throw Error('HTTP '+r.status);const txt=await r.text();if(txt.length>4000000)throw Error('sprite too large');const doc=new DOMParser().parseFromString(txt,'image/svg+xml');if(doc.querySelector('parsererror'))throw Error('invalid SVG');spriteDocs.set(url.href,doc);}catch(e){warnings.push('SVG-спрайт недоступен: '+url.href);}})());}catch(_){}}await Promise.all(jobs);}
  function inlineSVG(el){
    const clone=el.cloneNode(true), originals=[el,...el.querySelectorAll('*')], copies=[clone,...clone.querySelectorAll('*')];
    const b=el.getBoundingClientRect();const baseColor=getComputedStyle(el).color;
    function attrs(o,c){const st=getComputedStyle(o);for(const p of svgProps){let v=st.getPropertyValue(p);if(!v)continue;v=localize(v);if(v==='currentcolor'||v==='currentColor')v=st.color;if(p==='stroke-width'||p==='stroke-dashoffset')v=v.replace(/px$/,'');c.setAttribute(p,v);c.style.removeProperty(p);}if(!c.getAttribute('style'))c.removeAttribute('style');}
    originals.forEach((o,i)=>{if(copies[i])attrs(o,copies[i]);});
    // Resolve local/external sprite references into actual geometry, preserving symbol viewBox.
    let unresolved=0,expanded=0;const defs=document.createElementNS(NS,'defs');const copied=new Set();
    function refTarget(ref,doc,base){if(!ref)return null;if(ref.startsWith('#'))return {target:doc.getElementById(ref.slice(1)),doc,base};try{const u=new URL(ref,base);const id=decodeURIComponent(u.hash.slice(1));u.hash='';const current=new URL(base);current.hash='';const d=u.href===current.href?doc:spriteDocs.get(u.href);return d&&id?{target:d.getElementById(id),doc:d,base:u.href}:null;}catch(_){return null;}}
    function addDefs(container,doc,base){for(const e of [container,...container.querySelectorAll('*')])for(const a of [...e.attributes])for(const m of a.value.matchAll(/url\(["']?#([^)'" ]+)["']?\)/g)){const id=m[1];if(copied.has(id)||clone.querySelectorAll('[id]').length&&[...clone.querySelectorAll('[id]')].some(x=>x.id===id))continue;copied.add(id);const t=doc.getElementById(id);if(t){const c=t.cloneNode(true);defs.append(c);addDefs(c,doc,base);}}}
    function expand(container,doc,base,stack=[]){for(const u of [...container.querySelectorAll('use')]){if(!container.contains(u))continue;const ref=hrefOf(u),r=refTarget(ref,doc,base);if(!r?.target||stack.includes(r.target)||stack.length>12){unresolved++;continue;}const t=r.target,copy=t.cloneNode(true),tag=t.localName;
      const g=document.createElementNS(NS,'g');for(const a of [...u.attributes])if(!['href','xlink:href','x','y','width','height','id','xmlns'].includes(a.name))g.setAttribute(a.name,a.value);
      // A use's x/y is applied after its transform. Nested svg performs symbol viewport scaling.
      const x=u.getAttribute('x')||'0',y=u.getAttribute('y')||'0';let inner;
      if(tag==='symbol'||tag==='svg'){inner=document.createElementNS(NS,'svg');for(const a of [...copy.attributes])if(!['id','width','height','x','y','xmlns'].includes(a.name))inner.setAttribute(a.name,a.value);inner.setAttribute('x',x);inner.setAttribute('y',y);inner.setAttribute('width',u.getAttribute('width')||copy.getAttribute('width')||'100%');inner.setAttribute('height',u.getAttribute('height')||copy.getAttribute('height')||'100%');while(copy.firstChild)inner.append(copy.firstChild);}
      else{inner=document.createElementNS(NS,'g');if(x!=='0'||y!=='0')inner.setAttribute('transform','translate('+ (parseFloat(x)||0)+' '+(parseFloat(y)||0)+')');copy.removeAttribute('id');inner.append(copy);}
      const col=u.getAttribute('color')||g.getAttribute('color')||baseColor;for(const e of [inner,...inner.querySelectorAll('*')])for(const a of [...e.attributes])if(/currentcolor/i.test(a.value))e.setAttribute(a.name,a.value.replace(/currentcolor/gi,col));
      addDefs(inner,r.doc,r.base);expand(inner,r.doc,r.base,[...stack,t]);g.append(inner);u.replaceWith(g);expanded++;}}
    addDefs(clone,document,location.href);expand(clone,document,location.href);
    if(defs.childNodes.length)clone.prepend(defs);
    clone.querySelectorAll('script,foreignObject').forEach(e=>e.remove());
    for(const c of [clone,...clone.querySelectorAll('*')])for(const a of [...c.attributes]){if(/^on/i.test(a.name)||(/^(href|xlink:href)$/i.test(a.name)&& !a.value.startsWith('#')&&!a.value.startsWith('data:image/')))c.removeAttribute(a.name);}
    // Do not multiply root opacity twice: the layer's opacity is applied by the importer.
    clone.removeAttribute('opacity');clone.setAttribute('xmlns',NS);clone.setAttribute('width',String(b.width));clone.setAttribute('height',String(b.height));if(!clone.getAttribute('viewBox'))clone.setAttribute('viewBox','0 0 '+(el.width?.baseVal?.value||b.width)+' '+(el.height?.baseVal?.value||b.height));
    const complex=!!clone.querySelector('use,mask,filter,pattern,image,text,svg')||!!clone.querySelector('[filter]:not([filter="none"]),[mask]:not([mask="none"])');
    return {svg:new XMLSerializer().serializeToString(clone),complex,unresolved,expanded};
  }
  // Skip content entirely outside its clipping ancestors, including offscreen carousel slides.
  const clipValues=new Set(['hidden','clip','scroll','auto']);
  function outsideClip(r,el){
    const vw=root.clientWidth||innerWidth;
    if(r.right<=0||r.left>=vw)return true;
    for(let a=el;a&&a!==document.body&&a!==root;a=a.parentElement){
      const st=getComputedStyle(a);if(!clipValues.has(st.overflowX)&&!clipValues.has(st.overflowY))continue;
      const q=a.getBoundingClientRect();if(clipValues.has(st.overflowX)&&(r.right<=q.left+.1||r.left>=q.right-.1))return true;
      if(clipValues.has(st.overflowY)&&(r.bottom<=q.top+.1||r.top>=q.bottom-.1))return true;
    }return false;
  }
  function textNode(t,s){
    const raw=t.nodeValue||''; if(!raw.trim())return null;
    const preserve=['pre','pre-wrap','break-spaces'].includes(s.whiteSpace);
    const transform=v=>{if(!preserve)v=v.replace(/\s+/g,' ');if(s.textTransform==='uppercase')return v.toUpperCase();if(s.textTransform==='lowercase')return v.toLowerCase();if(s.textTransform==='capitalize')return v.replace(/\b\p{L}/gu,m=>m.toUpperCase());return v;};
    const range=document.createRange();let start=0,end=raw.length;if(!preserve){start=raw.search(/\S/);end=raw.length-(raw.match(/\s*$/)?.[0].length||0);}range.setStart(t,start);range.setEnd(t,end);
    const all=[...range.getClientRects()].filter(r=>r.width>.15&&r.height>.15);
    if(!all.length)return null;
    const lineHeight=num(s.lineHeight)||num(s.fontSize)*1.2;
    const style={font:s.fontFamily,size:num(s.fontSize),weight:num(s.fontWeight)||400,italic:s.fontStyle!=='normal',variation:s.fontVariationSettings,stretch:s.fontStretch,lineHeight,letterSpacing:num(s.letterSpacing),color:colorVisible(s.webkitTextFillColor)?s.webkitTextFillColor:s.color,align:s.textAlign,decoration:s.textDecorationLine,whiteSpace:s.whiteSpace};
    const make=(v,r)=>{const b=rect(r);const n={type:'text',name:v.trim().slice(0,75),x:b.x,y:round(b.y+(b.h-lineHeight)/2),w:b.w,h:lineHeight,text:v,exactLine:true,style};
      if(/^[\uE000-\uF8FF\u{F0000}-\u{FFFFD}\u{100000}-\u{10FFFD}\s]+$/u.test(v)&&v.trim()){try{const c=document.createElement('canvas'),scale=3;c.width=Math.max(1,Math.ceil(b.w*scale));c.height=Math.max(1,Math.ceil(lineHeight*scale));const ctx=c.getContext('2d');ctx.scale(scale,scale);ctx.font=`${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;ctx.fillStyle=s.color;ctx.textBaseline='alphabetic';const m=ctx.measureText(v);const a=m.fontBoundingBoxAscent||m.actualBoundingBoxAscent,d=m.fontBoundingBoxDescent||m.actualBoundingBoxDescent;ctx.fillText(v,0,(lineHeight-a-d)/2+a);n.type='image';n.url=source(c.toDataURL());n.name='Icon font: '+s.fontFamily;n.style={fit:'contain',opacity:1};}catch(e){warnings.push('Не удалось отрисовать иконочный шрифт: '+s.fontFamily);}}
      return n;};
    if(all.length===1){if(outsideClip(all[0],t.parentElement)){clipped++;return null;}const v=transform(raw.slice(start,end));return make(v,all[0]);}
    // Recover exact visual lines instead of allowing Figma to wrap the whole range again.
    const lines=[];let offset=0;
    const units=typeof Intl.Segmenter==='function'?[...new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(raw)].map(x=>x.segment):Array.from(raw);
    for(const ch of units){const begin=offset;offset+=ch.length;range.setStart(t,begin);range.setEnd(t,offset);const r=[...range.getClientRects()].find(q=>q.width>.15&&q.height>.15);if(!r||(!preserve&&(begin<start||begin>=end)))continue;
      let l=lines.find(q=>Math.abs(q.top-r.top)<Math.max(1,r.height*.25));if(!l){l={top:r.top,bottom:r.bottom,left:r.left,right:r.right,start:begin,end:offset};lines.push(l);}else{l.end=offset;l.left=Math.min(l.left,r.left);l.right=Math.max(l.right,r.right);l.bottom=Math.max(l.bottom,r.bottom);}}
    const children=lines.filter(l=>!outsideClip(l,t.parentElement)).map(l=>make(preserve?transform(raw.slice(l.start,l.end)):transform(raw.slice(l.start,l.end)).trim(),{left:l.left,top:l.top,width:l.right-l.left,height:l.bottom-l.top})).filter(n=>n.text.trim());
    if(!children.length)return null;if(children.length===1)return children[0];
    const b=rect(t.parentElement.getBoundingClientRect());const x=Math.min(...children.map(n=>n.x)),y=Math.min(...children.map(n=>n.y)),w=Math.max(...children.map(n=>n.x+n.w))-x,h=Math.max(...children.map(n=>n.y+n.h))-y;
    return {type:'box',name:transform(raw).trim().slice(0,75),x,y,w,h,style:{opacity:1},children};
  }
  // Capture CSS-generated icons/text as temporary DOM elements, then restore the page.
  const pseudoAttr='data-webfig-temp-'+Math.random().toString(36).slice(2);
  const pseudoSheet=document.createElement('style');pseudoSheet.textContent=`[${pseudoAttr}]::before,[${pseudoAttr}]::after{content:none!important;display:none!important}`;
  const pseudoNodes=[];
  function materializePseudos(){
    const elements=[...document.body.querySelectorAll('*')];
    for(const el of elements){if(el.namespaceURI!=='http://www.w3.org/1999/xhtml'||/^(IMG|INPUT|VIDEO|CANVAS|IFRAME|SCRIPT|STYLE|TEXTAREA|SELECT|BR|HR)$/.test(el.tagName))continue;
      const candidates=[];for(const side of ['before','after']){const ps=getComputedStyle(el,'::'+side),content=ps.content;if(!content||content==='none'||content==='normal'||ps.display==='none'||ps.visibility==='hidden')continue;
        const span=document.createElement('span');span.setAttribute('data-webfig-pseudo',side);for(let i=0;i<ps.length;i++){const k=ps[i];if(k!=='content')try{span.style.setProperty(k,ps.getPropertyValue(k));}catch(e){}}span.style.setProperty('animation','none','important');span.style.setProperty('transition','none','important');
        if(/^url\(/.test(content)){span.style.backgroundImage=content;span.style.backgroundRepeat='no-repeat';span.style.backgroundSize='contain';}else if(/^['"]/.test(content)){let value=content.slice(1,-1);try{value=JSON.parse(content);}catch(e){}span.textContent=value;}
        candidates.push([side,span]);}
      if(candidates.length){el.setAttribute(pseudoAttr,'');for(const [side,span] of candidates){if(side==='before')el.prepend(span);else el.append(span);pseudoNodes.push([el,span]);}}
    }
  }
  function visit(el){
    if(count>=maxNodes){truncated=true;return null;}const tag=el.tagName.toLowerCase();if(['script','style','link','meta','noscript','template','head','title'].includes(tag))return null;
    const s=getComputedStyle(el);if(s.display==='none'||s.visibility==='hidden'||s.visibility==='collapse'||+s.opacity===0||s.contentVisibility==='hidden')return null;
    const bounds=el.getBoundingClientRect();const b=rect(bounds);if(b.y>maxHeight||b.y+b.h<0||b.x+b.w<0)return null;if(b.w>.2&&b.h>.2&&s.position!=='fixed'&&outsideClip(bounds,el.parentElement)){clipped++;return null;}
    if(s.display==='contents'){const children=[];for(const ch of el.childNodes){const v=ch.nodeType===1?visit(ch):ch.nodeType===3?textNode(ch,s):null;if(v)children.push(...(v.type==='transparent'?v.children:[v]));}return {type:'transparent',children};}
    if(b.w<0.2||b.h<0.2){if(s.overflowX==='visible'&&s.overflowY==='visible'){const children=[];for(const ch of el.children){const v=visit(ch);if(v)children.push(...(v.type==='transparent'?v.children:[v]));}return children.length?{type:'transparent',children}:null;}return null;}count++;
    const id=el.id?'#'+el.id:'';const classes=typeof el.className==='string'?el.className.trim().split(/\s+/).filter(Boolean).slice(0,2).map(c=>'.'+c).join(''):'';
    const n={type:'box',name:(el.hasAttribute('data-webfig-pseudo')?'::'+el.getAttribute('data-webfig-pseudo'):el.getAttribute('aria-label')||tag+id+classes).slice(0,100),...b,style:{background:s.backgroundColor,backgroundImage:s.backgroundImage,bgSize:s.backgroundSize,bgPosition:s.backgroundPosition,bgRepeat:s.backgroundRepeat,bgOrigin:s.backgroundOrigin,bgClip:s.backgroundClip,bgBlend:s.backgroundBlendMode,filter:s.filter,padding:[s.paddingTop,s.paddingRight,s.paddingBottom,s.paddingLeft].map(num),opacity:+s.opacity,radii:[s.borderTopLeftRadius,s.borderTopRightRadius,s.borderBottomRightRadius,s.borderBottomLeftRadius].map(num),borders:['Top','Right','Bottom','Left'].map(k=>({width:num(s['border'+k+'Width']),color:s['border'+k+'Color'],style:s['border'+k+'Style']})),shadow:s.boxShadow,clip:clipValues.has(s.overflowX)&&clipValues.has(s.overflowY),z:s.zIndex==='auto'?0:num(s.zIndex),position:s.position},children:[]};
    if(el.hasAttribute('data-webfig-hero'))n.heroCapture=true;
    // A rotated thin CSS pseudo-element (e.g. crossed-out price) must not become its thick axis-aligned bounding box.
    if(tag!=='svg'&&tag!=='img'&&!el.children.length&&!el.textContent.trim()&&s.transform!=='none')try{const m=new DOMMatrixReadOnly(s.transform);const pure=m.is2D&&Math.abs(m.a*m.a+m.b*m.b-1)<.001&&Math.abs(m.c*m.c+m.d*m.d-1)<.001&&Math.abs(m.a*m.c+m.b*m.d)<.001&&Math.abs(m.b)>.001&&m.a*m.d-m.b*m.c>0;let ancestorTransformed=false;for(let a=el.parentElement;a&&a!==document.body;a=a.parentElement){if(getComputedStyle(a).transform!=='none'){ancestorTransformed=true;break;}}if(pure&&!ancestorTransformed){const extraX=s.boxSizing==='border-box'?0:num(s.paddingLeft)+num(s.paddingRight)+num(s.borderLeftWidth)+num(s.borderRightWidth),extraY=s.boxSizing==='border-box'?0:num(s.paddingTop)+num(s.paddingBottom)+num(s.borderTopWidth)+num(s.borderBottomWidth);const w=num(s.width)+extraX||el.offsetWidth,h=num(s.height)+extraY||el.offsetHeight;if(w>0&&h>0){n.w=w;n.h=h;n.x=b.x+b.w/2-(m.a*w+m.c*h)/2;n.y=b.y+b.h/2-(m.b*w+m.d*h)/2;n.matrix=[m.a,m.b,m.c,m.d];}}}catch(_){}
    const mask=cssUrls(s.maskImage||s.webkitMaskImage||'');if(mask.length){n.style.maskUrl=source(mask[0]);n.style.maskColor=colorVisible(s.backgroundColor)?s.backgroundColor:s.color;n.style.maskSize=s.maskSize||s.webkitMaskSize;n.style.maskPosition=s.maskPosition||s.webkitMaskPosition;}
    const bg=cssUrls(s.backgroundImage);if(bg.length){n.style.bgSources=bg.map(v=>({raw:v,url:source(v)}));n.style.bgUrl=n.style.bgSources[0].url;}
    if(tag==='svg'){try{n.type='svg';const a=inlineSVG(el);n.svg=a.svg;n.svgComplex=a.complex;n.svgUnresolved=a.unresolved;n.svgExpanded=a.expanded;if(a.unresolved)warnings.push('Неразрешенные SVG-ссылки: '+n.name+' ('+a.unresolved+')');}catch(e){skipped++;warnings.push('Ошибка SVG: '+n.name+' '+e.message);}return n;}
    if(tag==='img'){n.type='image';n.url=source(el.currentSrc||el.src);n.style.fit=s.objectFit;n.style.objectPosition=s.objectPosition;try{if(n.url?.startsWith('blob:')){const c=document.createElement('canvas');c.width=Math.min(el.naturalWidth,4096);c.height=Math.min(el.naturalHeight,4096);c.getContext('2d').drawImage(el,0,0,c.width,c.height);n.url=source(c.toDataURL());}}catch(e){}return n;}
    if(tag==='canvas'){try{n.type='image';n.url=source(el.toDataURL('image/png'));}catch(e){skipped++;}return n;}
    if(tag==='video'){n.type='image';n.url=el.poster?source(el.poster):null;if(!n.url)skipped++;return n;}
    if(tag==='iframe'){skipped++;return n;}
    if(tag==='input'||tag==='textarea'){const value=el.type==='password'?'':(el.value||el.placeholder||'');if(value&&['text','search','email','tel','url','number','textarea','password'].includes(el.type)){const lh=num(s.lineHeight)||num(s.fontSize)*1.2;n.children.push({type:'text',name:'Input text',x:b.x+num(s.paddingLeft)+num(s.borderLeftWidth),y:b.y+(b.h-lh)/2,w:Math.max(1,b.w-num(s.paddingLeft)-num(s.paddingRight)-2),h:lh,text:value,style:{font:s.fontFamily,size:num(s.fontSize),weight:num(s.fontWeight)||400,italic:s.fontStyle!=='normal',variation:s.fontVariationSettings,stretch:s.fontStretch,lineHeight:lh,letterSpacing:num(s.letterSpacing),color:s.color,align:s.textAlign}});}return n;}
    const children=el.shadowRoot?el.shadowRoot.childNodes:el.childNodes;
    for(const ch of children){if(count>=maxNodes){truncated=true;break;}let v=ch.nodeType===1?visit(ch):ch.nodeType===3?textNode(ch,s):null;if(v){if(v.type==='transparent')n.children.push(...v.children);else n.children.push(v);}}
    // Approximate local stacking order; no automatic CSS reflow in Figma.
    n.children=n.children.map((v,i)=>({v,i})).sort((a,b)=>(a.v.style?.z||0)-(b.v.style?.z||0)||a.i-b.i).map(o=>o.v);
    return n;
  }
  try{
    if(document.fonts?.ready)await Promise.race([document.fonts.ready,wait(2500)]);
    if(options.lazy){let steps=0;for(let y=0;y<Math.min(root.scrollHeight,maxHeight)&&steps<100;y+=Math.max(500,innerHeight*.85),steps++){window.scrollTo(0,y);await wait(90);}await wait(350);if(steps>=100)warnings.push('Прокрутка ограничена 100 шагами.');}
    window.scrollTo({top:0,left:0,behavior:'instant'});await wait(650);await Promise.race([Promise.allSettled([...document.images].filter(i=>{const r=i.getBoundingClientRect();return r.top<innerHeight&&r.bottom>0&&i.currentSrc;}).map(i=>i.decode())),wait(2500)]);
    for(const a of document.getAnimations()){if(a.playState==='running'){try{a.pause();paused.push(a);}catch(_){}}}
    const body=document.body;if(!body)throw Error('Страница не содержит body');
    // Freeze the page at the top after lazy loading; materialize generated content.
    await loadSprites();document.head.append(pseudoSheet);materializePseudos();
    const h=Math.min(maxHeight,Math.max(root.scrollHeight,body.scrollHeight,innerHeight));const w=Math.max(root.clientWidth,innerWidth,root.scrollWidth,body.scrollWidth);
    const layers=[];for(const el of body.children){const n=visit(el);if(n){if(n.type==='transparent')layers.push(...n.children);else layers.push(n);}}
    // Direct body text is uncommon but must not be dropped.
    for(const t of body.childNodes)if(t.nodeType===3){const n=textNode(t,getComputedStyle(body));if(n)layers.push(n);}
    if(truncated)warnings.push('Достигнут лимит '+maxNodes+' DOM-элементов.');if(root.scrollHeight>maxHeight)warnings.push('Высота ограничена '+maxHeight+' px.');if(skipped)warnings.push('Не удалось перенести '+skipped+' специальных элементов (iframe/video/canvas/SVG).');
    const bg=getComputedStyle(body).backgroundColor,htmlbg=getComputedStyle(root).backgroundColor;const fontFaces=[...(document.fonts||[])].map(f=>({family:f.family,weight:f.weight,style:f.style,stretch:f.stretch,status:f.status}));
    const fontRules=[];const visited=new Set();function readRules(sheet){if(!sheet||visited.has(sheet))return;visited.add(sheet);let rules;try{rules=sheet.cssRules;}catch(e){return;}function walk(list){for(const rule of list){if(rule.type===5){const st=rule.style;const src=st.getPropertyValue('src');fontRules.push({family:st.getPropertyValue('font-family'),weight:st.getPropertyValue('font-weight')||'normal',style:st.getPropertyValue('font-style')||'normal',src,local:[...src.matchAll(/local\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi)].map(m=>m[1]??m[2]??m[3].trim()),urls:cssUrls(src).map(v=>{try{return new URL(v,sheet.href||location.href).href}catch(e){return v}})});}else if(rule.styleSheet)readRules(rule.styleSheet);else if(rule.cssRules)walk(rule.cssRules);}}walk(rules);}for(const sheet of document.styleSheets)readRules(sheet);
    return {format:'webfig-local',version:2,title:document.title,url:location.href,viewport:{width:innerWidth,height:innerHeight},width:w,height:h,background:colorVisible(bg)?bg:colorVisible(htmlbg)?htmlbg:'rgb(255,255,255)',layers,fontFaces,fontRules,urls:[...urls],warnings,stats:{elements:count,clipped}};
  }finally{for(const a of paused){try{a.play();}catch(_){}}for(const [el,span] of pseudoNodes){span.remove();el.removeAttribute(pseudoAttr);}pseudoSheet.remove();window.scrollTo(original.x,original.y);}
}
