const $=id=>document.getElementById(id);const status=$('status');
const set=s=>status.textContent=s;
async function decode(blob){
  try{return await createImageBitmap(blob);}catch(e){const u=URL.createObjectURL(blob);try{const img=new Image();img.src=u;await img.decode();return img;}finally{URL.revokeObjectURL(u);}}
}
async function normalize(blob){
  if(blob.size>30*1024*1024)throw Error('image too large');
  const bitmap=await decode(blob);try{const w=bitmap.naturalWidth||bitmap.width,h=bitmap.naturalHeight||bitmap.height;const scale=Math.min(1,4096/Math.max(w,h));const c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*scale));c.height=Math.max(1,Math.round(h*scale));c.getContext('2d').drawImage(bitmap,0,0,c.width,c.height);return c.toDataURL('image/png');}finally{bitmap.close?.();}
}
async function getImage(url){
  const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),12000);try{const r=await fetch(url,{signal:ac.signal,credentials:'omit'});if(!r.ok)throw Error('HTTP '+r.status);let blob=await r.blob();if(!blob.type.includes('svg')&&/\.svg(?:[?#]|$)/i.test(url))blob=new Blob([blob],{type:'image/svg+xml'});return await normalize(blob);}finally{clearTimeout(timer);}
}
async function maskAsset(data,n){const s=n.style||{};if(!s.maskUrl||!data.assets[s.maskUrl])return;const im=new Image();im.src=data.assets[s.maskUrl];await im.decode();const scale=Math.min(2,4096/Math.max(n.w,n.h));const c=document.createElement('canvas');c.width=Math.max(1,Math.round(n.w*scale));c.height=Math.max(1,Math.round(n.h*scale));const ctx=c.getContext('2d');const w=c.width,h=c.height,iw=im.naturalWidth,ih=im.naturalHeight;let dw=w,dh=h;const size=s.maskSize||'auto';if(size==='contain'||size==='cover'){const f=(size==='contain'?Math.min:Math.max)(w/iw,h/ih);dw=iw*f;dh=ih*f;}else{const parts=size.split(/\s+/);const dim=(v,base)=>v?.endsWith('%')?parseFloat(v)*base/100:v?.endsWith('px')?parseFloat(v)*scale:null;const x=dim(parts[0],w),y=dim(parts[1],h);dw=x??(y!=null?y*iw/ih:iw*scale);dh=y??(x!=null?x*ih/iw:ih*scale);}const pos=(s.maskPosition||'0% 0%').split(/\s+/);const position=(v,remain)=>v?.endsWith('%')?parseFloat(v)*remain/100:v?.endsWith('px')?parseFloat(v)*scale:v==='center'?remain/2:v==='right'||v==='bottom'?remain:0;ctx.drawImage(im,position(pos[0],w-dw),position(pos[1],h-dh),dw,dh);ctx.globalCompositeOperation='source-in';ctx.fillStyle=s.maskColor||'#000';ctx.fillRect(0,0,w,h);const id='webfig-mask-'+Object.keys(data.assets).length;data.assets[id]=c.toDataURL('image/png');s.maskAsset=id;}
// Render only the CSS background (never text or child elements) in Chromium.
// This preserves multiple images, CSS sizing/position, gradients and blend modes.
async function renderBackground(data,n){
  const s=n.style||{};if(!s.backgroundImage||s.backgroundImage==='none'||s.maskAsset)return;
  const sources=s.bgSources||[];if(sources.some(v=>!data.assets[v.url])){data.warnings.push('Не все слои фона доступны: '+n.name);return;}
  const w=n.w,h=n.h;if(!(w>0&&h>0))return;
  const cache=data._bgCache||(data._bgCache=new Map());const cacheKey=JSON.stringify([w,h,s.background,s.backgroundImage,s.bgSize,s.bgPosition,s.bgRepeat,s.bgOrigin,s.bgClip,s.bgBlend,s.filter,s.padding,s.borders?.map(v=>v.width)]);if(cache.has(cacheKey)){s.renderedBg=cache.get(cacheKey);return;}if((data._bgBytes||0)>60*1024*1024){data.warnings.push('Лимит объема сложных фонов: '+n.name);return;}
  if(w*h>25000000||Math.max(w,h)>20000){data.warnings.push('Слишком большой сложный фон: '+n.name);return;}
  const lookup=new Map(sources.map(v=>[v.raw,data.assets[v.url]]));
  const background=s.backgroundImage.replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi,(m,a,b,c)=>{const v=lookup.get(a??b??c.trim());return v?'url("'+v+'")':m;});
  const div=document.createElementNS('http://www.w3.org/1999/xhtml','div');const st=div.style;
  Object.assign(st,{boxSizing:'border-box',width:w+'px',height:h+'px',backgroundColor:s.background||'transparent',backgroundImage:background,backgroundSize:s.bgSize||'auto',backgroundPosition:s.bgPosition||'0% 0%',backgroundRepeat:s.bgRepeat||'repeat',backgroundOrigin:s.bgOrigin||'padding-box',backgroundClip:s.bgClip||'border-box',backgroundBlendMode:s.bgBlend||'normal',padding:(s.padding||[0,0,0,0]).map(v=>v+'px').join(' '),borderStyle:'solid',borderColor:'transparent',borderWidth:(s.borders||[]).map(v=>v.width+'px').join(' '),filter:!n.children?.length&&s.filter?s.filter:'none'});
  if(!st.backgroundImage)throw Error('CSS background rejected');
  const scale=Math.min(2,4096/Math.max(w,h),Math.sqrt(6000000/(w*h)));const cw=Math.max(1,Math.round(w*scale)),ch=Math.max(1,Math.round(h*scale));
  const xml='<svg xmlns="http://www.w3.org/2000/svg" width="'+cw+'" height="'+ch+'" viewBox="0 0 '+w+' '+h+'"><foreignObject width="'+w+'" height="'+h+'">'+new XMLSerializer().serializeToString(div)+'</foreignObject></svg>';
  const im=new Image();im.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(xml);await im.decode();const c=document.createElement('canvas');c.width=cw;c.height=ch;const ctx=c.getContext('2d');ctx.drawImage(im,0,0,cw,ch);
  const image=c.toDataURL('image/png');const key='webfig-bg-'+Object.keys(data.assets).length;data.assets[key]=image;s.renderedBg=key;cache.set(cacheKey,key);data._bgBytes=(data._bgBytes||0)+image.length;
}
async function svgFallback(data,n){if(n.type!=='svg'||!n.svg)return;const cache=data._svgCache||(data._svgCache=new Map());if(cache.has(n.svg)){Object.assign(n,cache.get(n.svg));return;}if((data._svgBytes||0)>35*1024*1024)return;
  try{const im=new Image();im.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(n.svg);await im.decode();const scale=Math.min(3,2048/Math.max(n.w,n.h),Math.sqrt(1000000/(n.w*n.h)));const c=document.createElement('canvas');c.width=Math.max(1,Math.ceil(n.w*scale));c.height=Math.max(1,Math.ceil(n.h*scale));const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0,c.width,c.height);const pixels=ctx.getImageData(0,0,c.width,c.height).data;let visible=false;for(let i=3;i<pixels.length;i+=4)if(pixels[i]>0){visible=true;break;}if(!visible){data.warnings.push('SVG не содержит видимых пикселей: '+n.name);return;}const asset=c.toDataURL('image/png'),key='webfig-svg-'+Object.keys(data.assets).length;data.assets[key]=asset;data._svgBytes=(data._svgBytes||0)+asset.length;n.svgFallback=key;cache.set(n.svg,{svgFallback:key});}catch(e){data.warnings.push('Не удалось создать резервный SVG: '+n.name+' '+e.message);}}
// A wide top carousel may be a canvas, a video, an animated picture or a remote image.
// Capture just that region from the actual browser pixels, before lazy scrolling changes slides.
async function prepareHero(selector){
  const previous={x:scrollX,y:scrollY};window.scrollTo({top:0,left:0,behavior:'instant'});
  await new Promise(r=>setTimeout(r,450));
  const vw=document.documentElement.clientWidth,vh=innerHeight;
  const candidates=[];
  const consider=(el,manual=false)=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);
    if(s.display==='none'||s.visibility==='hidden'||+s.opacity===0||r.width<1||r.height<1)return;
    if(!manual&&(r.width<vw*.65||r.height<110||r.height>vh*.88||r.top>vh*.48))return;
    if(r.left<-.5||r.top<-.5||r.right>vw+.5||r.bottom>vh+.5)return;
    const area=r.width*r.height;const tag=el.tagName.toLowerCase();const label=String(el.className||'');
    const bonus=/swiper|carousel|slider|slick|splide|banner|hero/i.test(label)?2:1;
    const score=area*bonus*(/slide(?:\s|$|[-_])/i.test(label)&&!/slider/i.test(label)?.75:1);
    candidates.push({el,r,score});
  };
  if(selector){try{for(const el of document.querySelectorAll(selector))consider(el,true);}catch(e){return {previous,error:'Некорректный CSS-селектор баннера'};}}
  else{for(const el of document.querySelectorAll('[class],[id],[aria-roledescription],img,video,canvas')){const label=[el.className?.baseVal||el.className,el.id,el.getAttribute('aria-roledescription')].join(' ');if(/swiper|carousel|slider|slick|splide|banner|hero|карусел/i.test(label)||/^(IMG|VIDEO|CANVAS)$/.test(el.tagName))consider(el);}}
  candidates.sort((a,b)=>b.score-a.score);const best=candidates[0];if(!best)return {previous,error:'В первом экране не найден полностью видимый широкий баннер. Можно указать CSS-селектор вручную.'};
  best.el.setAttribute('data-webfig-hero','');const r=best.r;return {previous,rect:{x:r.left,y:r.top,w:r.width,h:r.height},viewport:{w:innerWidth,h:innerHeight},name:String(best.el.className||best.el.tagName).slice(0,100)};
}
async function cropHero(screenshot,hero){const im=new Image();im.src=screenshot;await im.decode();const sx=im.naturalWidth/hero.viewport.w,sy=im.naturalHeight/hero.viewport.h;const r=hero.rect;const c=document.createElement('canvas');const scale=Math.min(1,4096/Math.max(r.w*sx,r.h*sy));c.width=Math.max(1,Math.round(r.w*sx*scale));c.height=Math.max(1,Math.round(r.h*sy*scale));c.getContext('2d').drawImage(im,r.x*sx,r.y*sy,r.w*sx,r.h*sy,0,0,c.width,c.height);return c.toDataURL('image/png');}
function applyHero(data,hero){if(!hero?.image)return;let found=false;function walk(nodes){for(const n of nodes){if(n.heroCapture&&!found){const r=hero.rect;if(Math.abs(n.x-r.x)>8||Math.abs(n.y-r.y)>8||Math.abs(n.w-r.w)>8||Math.abs(n.h-r.h)>8){data.warnings.push('Баннер изменил геометрию при захвате; резервное изображение не наложено.');continue;}found=true;const key='webfig-hero-snapshot';data.assets[key]=hero.image;
    // Keep original DOM layers editable but hidden; the visible banner is one separate graphic.
    const native={...n,heroCapture:false,hidden:true,name:'Исходные слои баннера (DOM)',style:{...n.style,position:'static'}};
    n.type='box';n.name='Баннер — видимый слайд';n.style={opacity:1,clip:true,position:n.style.position,z:n.style.z};delete n.url;delete n.svg;n.children=[native,{type:'image',name:'Баннер (из браузера)',x:n.x,y:n.y,w:n.w,h:n.h,url:key,style:{fit:'contain',opacity:1}}];return;}
    if(n.children)walk(n.children);}}walk(data.layers);data.warnings.push(found?'Баннер сохранен отдельным изображением; исходные DOM-слои скрыты внутри фрейма.':'Не удалось сопоставить снимок баннера с DOM.');}
$('capture').onclick=async()=>{
  $('capture').disabled=true;let hero=null,tab=null;try{
    let external=false;if($('remote').checked){external=await chrome.permissions.request({origins:['http://*/*','https://*/*']});}
    set('Читаю DOM и вычисленные стили…');[tab]=await chrome.tabs.query({active:true,currentWindow:true});
    if($('hero').checked){try{const [r]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:prepareHero,args:[$('selector').value.trim()]});hero=r.result;if(hero?.rect){const [active]=await chrome.tabs.query({active:true,windowId:tab.windowId});if(active?.id!==tab.id)throw Error('Вкладка переключилась');const shot=await chrome.tabs.captureVisibleTab(tab.windowId,{format:'png'});const [after]=await chrome.tabs.query({active:true,windowId:tab.windowId});if(after?.id!==tab.id)throw Error('Вкладка переключилась');hero.image=await cropHero(shot,hero);}}catch(e){hero={...hero,error:'Не удалось сохранить баннер: '+e.message};}}
    const [result]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:capturePage,args:[{lazy:$('lazy').checked}]});const data=result.result;if(!data)throw Error('Нет данных страницы');
    const urls=data.urls;delete data.urls;data.assets={};if(hero?.error)data.warnings.push(hero.error);let cursor=0,done=0,failed=0,bytes=0;
    async function worker(){while(cursor<urls.length){const url=urls[cursor++];try{if(bytes>100*1024*1024)throw Error('asset budget');if(!external&&!url.startsWith('data:')&&!url.startsWith('blob:')&&new URL(url).origin!==new URL(data.url).origin)throw Error('permission denied');const image=await getImage(url);data.assets[url]=image;bytes+=image.length;}catch(e){failed++;}finally{done++;set('Изображения: '+done+' / '+urls.length+'\nНе загрузились: '+failed);}}}
    await Promise.all(Array.from({length:6},worker));async function masks(nodes){for(const n of nodes){try{await maskAsset(data,n);await renderBackground(data,n);await svgFallback(data,n);}catch(e){data.warnings.push('Не удалось обработать CSS-фон/маску: '+n.name);}if(n.children)await masks(n.children);}}await masks(data.layers);applyHero(data,hero);delete data._bgCache;delete data._bgBytes;delete data._svgCache;delete data._svgBytes;if(failed)data.warnings.push('Не загружено изображений: '+failed+'. Возможны CORS, авторизация, неподдерживаемый формат или лимит объема.');
    // Replace long data URLs by short asset identifiers; avoid duplicating image payloads.
    const map=new Map(),assets={};Object.keys(data.assets).forEach((url,i)=>{const k='asset-'+i;map.set(url,k);assets[k]=data.assets[url];});data.assets=assets;
    function replace(nodes){for(const n of nodes){if(n.url)n.url=map.get(n.url)||null;if(n.svgFallback)n.svgFallback=map.get(n.svgFallback)||null;if(n.style?.bgUrl)n.style.bgUrl=map.get(n.style.bgUrl)||null;if(n.style?.renderedBg)n.style.renderedBg=map.get(n.style.renderedBg)||null;if(n.style?.bgSources)delete n.style.bgSources;if(n.style?.maskAsset)n.style.maskAsset=map.get(n.style.maskAsset)||null;if(n.style?.maskUrl)n.style.maskUrl=map.get(n.style.maskUrl)||null;if(n.children)replace(n.children);}}replace(data.layers);
    const blob=new Blob([JSON.stringify(data)],{type:'application/json'}),url=URL.createObjectURL(blob);const filename=(data.title||'page').replace(/[\\/:*?"<>|\x00-\x1f]/g,'-').slice(0,90)+'.webfig.json';await chrome.downloads.download({url,filename,saveAs:true});set('Файл подготовлен.\nDOM-элементов: '+data.stats.elements+'\nИзображений: '+Object.keys(assets).length+'\n'+data.warnings.join('\n'));setTimeout(()=>URL.revokeObjectURL(url),120000);
  }catch(e){set('Ошибка: '+e.message+'\nОткройте обычную веб-страницу, не chrome:// или Chrome Web Store.');}finally{if(tab&&hero?.previous){try{await chrome.scripting.executeScript({target:{tabId:tab.id},func:(pos)=>{document.querySelectorAll('[data-webfig-hero]').forEach(e=>e.removeAttribute('data-webfig-hero'));window.scrollTo({top:pos.y,left:pos.x,behavior:'instant'});},args:[hero.previous]});}catch(_){}}$('capture').disabled=false;}
};
