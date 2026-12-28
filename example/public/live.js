const host=new URL(import.meta.url).searchParams.get('host')
if(!host||!/^plnv-live\.[a-z0-9-]+\.workers\.dev$/.test(host))throw Error('Missing endpoint')
const lake=location.pathname.includes('plnv-canvas'),page=lake?'lake':'portfolio'
const admin=location.hash==='#inbox'
function count(type){
 if(!admin&&navigator.doNotTrack!=='1'&&!navigator.globalPrivacyControl)fetch('https://'+host+'/event',{method:'POST',body:page+'.'+type,keepalive:true,referrerPolicy:'origin',credentials:'omit'}).catch(()=>{})
}
function source(){
 const tags=['hh','habr','setka','github','telegram','linkedin','youtube','getmatch','medium','instagram','tiktok','email']
 const tag=new URLSearchParams(location.search).get('utm_source')?.toLowerCase()
 if(tags.includes(tag))return tag
 if(!document.referrer)return 'direct'
 try{
  const h=new URL(document.referrer).hostname
  if(h===location.hostname)return 'internal'
  const domains={'hh.ru':'hh','habr.com':'habr','setka.ru':'setka','github.com':'github','t.me':'telegram','telegram.org':'telegram','linkedin.com':'linkedin','lnkd.in':'linkedin','youtube.com':'youtube','youtu.be':'youtube','getmatch.ru':'getmatch','medium.com':'medium','instagram.com':'instagram','tiktok.com':'tiktok','google.com':'search','ya.ru':'search','yandex.ru':'search','bing.com':'search'}
  for(const [domain,id] of Object.entries(domains))if(h===domain||h.endsWith('.'+domain))return id
 }catch{}
 return 'other'
}
count('view.'+source())
let elapsed=0
const timer=setInterval(()=>{
 if(document.hidden)return
 if(++elapsed===30)count('engaged')
 if(elapsed===60){clearInterval(timer);count('minute')}
},1000)
document.addEventListener('click',e=>{
 const a=e.composedPath().find(n=>n instanceof HTMLAnchorElement)
 if(a?.href.includes('/plnv-canvas/'))count('demo')
 if(a?.hostname==='github.com')count('github')
 if(a&&/^(mailto:|tel:|https:\/\/t\.me\/)/.test(a.href)){
  count('contact')
  count(a.protocol==='tel:'?'phone':a.protocol==='mailto:'?'email':'telegram')
 }
 if(lake&&e.target.closest('.transport,.modes'))count('demo')
 if(lake&&e.target.closest('.camera'))count('camera')
 if(lake&&e.target.closest('.mic'))count('wind')
})
if(lake){
 let held=false
 document.addEventListener('lakepalm',e=>{
  const active=e.detail?.state==='held'
  if(active&&!held)count('grip')
  held=active
 },true)
}
if(!lake){
 const ru=document.documentElement.lang!=='en'
 const root=document.createElement('aside')
 document.body.append(root)
 const ui=root.attachShadow({mode:'open'})
 ui.innerHTML=`<style>
 :host{position:fixed;bottom:18px;right:18px;z-index:500;font:15px/1.45 system-ui;color:#172135}
 button,a{cursor:pointer;color:#2634ed}button,input,textarea{font:inherit;border:0;border-radius:20px;padding:10px 16px}
 button{background:#2634ed;color:white}button:disabled{opacity:.45}
 section{background:white;border:1px solid #ddd;border-radius:24px;padding:20px;width:min(310px,calc(100vw - 80px));box-shadow:0 12px 60px #10205026}
 header,form{display:flex;gap:8px;align-items:center;justify-content:space-between}
 #feed{overflow:auto;max-height:36dvh;overflow-wrap:anywhere;white-space:pre-wrap}
 input,textarea{background:#f2f4fa;min-width:0;flex:1;resize:none}p{margin:12px 0}
 </style><button id="open">${admin?'Inbox':ru?'Написать Евгению ↗':'Chat with Evgeny ↗'}</button>
 <section hidden><header><strong>${admin?'Inbox':ru?'Евгений Пальянов':'Evgeny Palyanov'}</strong><button aria-label="Close">×</button></header>
 <p role="status"></p><div id="feed" aria-live="polite"></div><form><textarea maxlength="700" required rows="2" aria-label="Message"></textarea><button disabled aria-label="Send">↑</button></form>
 <p><a href="https://t.me/plnv1" target="_blank" rel="noopener">Telegram · @plnv1 ↗</a></p></section>`
 const get=s=>ui.querySelector(s),open=get('#open'),box=get('section'),status=get('p'),feed=get('#feed'),input=get('textarea'),send=get('form button')
 let ws,to,pending
 function line(text){const p=document.createElement('p');p.textContent=text;feed.append(p);feed.scrollTop=feed.scrollHeight;return p}
 function offline(){send.disabled=true;status.textContent=ru?'Сейчас вне чата. Напишите в Telegram.':'Offline. Reach me on Telegram.'}
 get('header button').onclick=()=>{ws?.close();ws=null;open.hidden=false;box.hidden=true}
 open.onclick=()=>{
  const key=admin?prompt('Admin key'):null
  if(admin&&!key)return
  count('chat');open.hidden=true;box.hidden=false;send.disabled=true
  status.textContent='…';pending=null;to=null
  const s=ws=new WebSocket('wss://'+host+'/chat')
  s.onopen=()=>s.send(JSON.stringify(admin?{key}:{hello:true}))
  s.onclose=()=>{if(s===ws){send.disabled=true;status.textContent=ru?'Нет связи с чатом. Напишите в Telegram.':'Connection lost. Reach me on Telegram.'}}
  s.onmessage=e=>{
   if(s!==ws)return
   const m=JSON.parse(e.data)
   if(m.stats){
    status.textContent='На связи · статистика за 7 дней'
    const labels={view:'Просмотры',engaged:'Активны 30 с',demo:'Демо',contact:'Контакты',chat:'Чат'}
    const week=new Date(Date.now()-6*86400000).toISOString().slice(0,10)
    for(const [id,title] of [['portfolio','Портфолио'],['lake','Озеро']]){
     const total=type=>m.stats.filter(r=>r.day>=week&&r.event===id+'.'+type).reduce((n,r)=>n+r.n,0)
     line(title+' · '+total('view')+' просмотров')
     line(['engaged','demo',...(id==='portfolio'?['contact','chat']:[])].map(k=>labels[k]+'  '+total(k)).join('  ·  '))
    }
    line('UTC · обновить статистику можно при повторном входе')
    return
   }
   if('online' in m){if(!m.online)return offline();send.disabled=false;status.textContent=ru?'В сети · диалог до закрытия окна':'Online · session only'}
   if(m.text){
    const p=line(m.from.slice(0,8)+' · '+m.text)
    if(admin){const btn=document.createElement('button');btn.textContent='Ответить';btn.onclick=()=>{to=m.from;status.textContent='→ '+to.slice(0,8);send.disabled=false;input.focus()};p.append(btn)}
   }
   if(m.sent||m.failed){line(m.sent?'✓ '+(to?to.slice(0,8)+' · ':'')+pending:'Не доставлено / Not delivered');if(m.sent)input.value='';pending=null;send.disabled=false}
  }
 }
 get('form').onsubmit=e=>{
  e.preventDefault()
  if(!input.value.trim()||pending||send.disabled||ws.readyState!==1)return
  pending=input.value.trim();send.disabled=true;ws.send(JSON.stringify({text:pending,to}))
 }
 if(admin)open.click()
}
