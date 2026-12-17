import {createClient} from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import {SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,VAPID_PUBLIC_KEY} from './config.js';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const enc=new TextEncoder(),dec=new TextDecoder();
let sb=null,user=null,room=null,key=null,events=[],channel=null,allCategory=null,editingReflectionId=null;
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const isMiss=()=>room?.role?.trim().toLowerCase()==='miss';
const isSkuggan=()=>room?.role?.trim().toLowerCase()==='skuggan';
function toast(s){const e=$('#toast');e.textContent=s;e.style.display='block';setTimeout(()=>e.style.display='none',4000)}
function screen(id){for(const x of ['login','unlock','main'])$('#'+x).classList.toggle('hidden',x!==id)}
function page(id){document.body.classList.remove('mobile-nav-open');const menu=$('#mobileNavToggle');if(menu){menu.setAttribute('aria-expanded','false');menu.textContent='☰ Meny';}$$('.panel').forEach(x=>x.classList.toggle('hidden',x.id!==id));$$('nav button').forEach(x=>x.classList.toggle('selected',x.dataset.tab===id))}
const b64=a=>btoa(String.fromCharCode(...a)),un64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
// Existing room format: PBKDF2 SHA-256 / 600000, AES-GCM and AAD roomId+eventId.
async function derive(pass,salt){const raw=await crypto.subtle.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt:un64(salt),iterations:600000,hash:'SHA-256'},raw,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
async function seal(obj,id){const iv=crypto.getRandomValues(new Uint8Array(12));const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(room.id+id)},key,enc.encode(JSON.stringify(obj)));return {iv:b64(iv),data:b64(new Uint8Array(data)),v:1}}
async function unseal(row){try{const d=await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(row.ciphertext.iv),additionalData:enc.encode(room.id+row.id)},key,un64(row.ciphertext.data));return {...JSON.parse(dec.decode(d)),id:row.id,created_at:row.created_at}}catch{return null}}
const ROOM_KEY_DB='miss-skuggan-local-key-v1', ROOM_KEY_TTL=7*24*60*60*1000;
function roomKeyId(){return user?.id&&room?.id?user.id+':'+room.id:null}
function roomKeyDb(){return new Promise((resolve,reject)=>{const r=indexedDB.open(ROOM_KEY_DB,1);r.onupgradeneeded=()=>r.result.createObjectStore('keys');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
async function roomKeyOp(mode,value){const id=roomKeyId();if(!id||!('indexedDB'in window))return null;const db=await roomKeyDb();try{return await new Promise((resolve,reject)=>{const tx=db.transaction('keys',mode==='get'?'readonly':'readwrite');const store=tx.objectStore('keys');const req=mode==='get'?store.get(id):mode==='put'?store.put(value,id):store.delete(id);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}finally{db.close()}}
async function forgetRoomKey(){try{await roomKeyOp('delete')}catch{}$('#rememberRoom').checked=false}
async function rememberRoomKey(){try{if(!('indexedDB'in window))throw Error('IndexedDB saknas');await roomKeyOp('put',{key,expires:Date.now()+ROOM_KEY_TTL});toast('Upplåsningen sparas på denna enhet i 7 dagar.')}catch{toast('Den här webbläsaren kunde inte spara upplåsningen.')}}
async function restoreRoomKey(){try{const saved=await roomKeyOp('get');if(!saved)return false;if(!saved.key||saved.expires<Date.now()){await forgetRoomKey();return false}key=saved.key;await pull();$('#rememberRoom').checked=true;screen('main');page('home');await subscribe();return true}catch{key=null;await forgetRoomKey();return false}}
$('#forgetDevice').onclick=async()=>{await forgetRoomKey();toast('Sparad upplåsning borttagen')};
function cleanState(){if($('#rememberRoom'))$('#rememberRoom').checked=false;key=null;events=[];room=null;allCategory=null;editingReflectionId=null;delete document.body.dataset.role;page('home')}
async function showSession(session){user=session?.user||null;cleanState();if(channel){await sb.removeChannel(channel);channel=null}if(!user){screen('login');$('#status').textContent='Låst';return}const {data,error}=await sb.from('room_members').select('role,rooms(id,name,kdf_salt)').eq('user_id',user.id).limit(1).maybeSingle();if(error||!data?.rooms){screen('unlock');$('#unlockMsg').textContent='Ditt konto saknar medlemskap i rummet.';return}room={...data.rooms,role:data.role};document.body.dataset.role=isMiss()?'miss':isSkuggan()?'skuggan':'unknown';$('#status').textContent=room.role;$('#welcomeRole').textContent=isMiss()?'Miss ♡':isSkuggan()?'Skuggan ♡':'Välkommen ♡';$('#roleBanner').textContent=isMiss()?'Miss rum · Du leder, väljer och ger återkoppling.':isSkuggan()?'Skuggans rum · Dina erbjudanden, uppdrag och reflektioner.':'Okänd roll · kontrollera medlemskapet.';$('#reflectionHistoryTitle').textContent=isMiss()?'Skuggans reflektioner':'Mina reflektioner';$$('.role-miss').forEach(e=>e.classList.toggle('hidden',!isMiss()));$$('.role-skuggan').forEach(e=>e.classList.toggle('hidden',!isSkuggan()));$('#unlockMsg').textContent='';screen('unlock');await restoreRoomKey()}
if(SUPABASE_URL?.startsWith('https://')&&SUPABASE_PUBLISHABLE_KEY){sb=createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY);const {data:{session}}=await sb.auth.getSession();await showSession(session);sb.auth.onAuthStateChange((ev,s)=>{if(ev==='SIGNED_IN'||ev==='SIGNED_OUT')setTimeout(()=>showSession(s),0)})}else{$('#loginMsg').textContent='Kontrollera config.js.'}
$('#loginForm').onsubmit=async e=>{e.preventDefault();if(!sb)return;const email=$('#email').value.trim(),password=$('#personalPassword').value;$('#signIn').disabled=true;try{const {error}=await sb.auth.signInWithPassword({email,password});$('#loginMsg').textContent=error?'Inloggningen misslyckades. Kontrollera uppgifterna.':'';if(!error)$('#personalPassword').value=''}catch{$('#loginMsg').textContent='Kunde inte logga in.'}finally{$('#signIn').disabled=false}};
$('#signOut').onclick=async()=>{await forgetRoomKey();await sb?.auth.signOut()};$('#lock').onclick=async()=>{await forgetRoomKey();key=null;events=[];screen('unlock');$('#status').textContent='Låst'};
async function pull(){const {data,error}=await sb.from('encrypted_events').select('id,room_id,ciphertext,created_at').eq('room_id',room.id).order('created_at');if(error)throw Error(error.message);const out=[];for(const row of data){const v=await unseal(row);if(!v)throw Error('Fel fras eller en post som inte kan dekrypteras.');out.push(v)}events=out;render()}
$('#unlockForm').onsubmit=async e=>{e.preventDefault();if(!room)return;const pass=$('#passphrase').value;if(pass.length<16){$('#unlockMsg').textContent='Ange er gemensamma långa fras.';return}$('#unlockBtn').disabled=true;try{key=await derive(pass,room.kdf_salt);await pull();if($('#rememberRoom').checked)await rememberRoomKey();else await forgetRoomKey();$('#passphrase').value='';screen('main');page('home');await subscribe()}catch(err){key=null;$('#unlockMsg').textContent=err.message}finally{$('#unlockBtn').disabled=false}};
async function subscribe(){if(channel)await sb.removeChannel(channel);channel=sb.channel('events-'+room.id).on('postgres_changes',{event:'INSERT',schema:'public',table:'encrypted_events',filter:'room_id=eq.'+room.id},async p=>{if(events.some(e=>e.id===p.new.id))return;const ev=await unseal(p.new);if(ev){events.push(ev);render();toast('Ny aktivitet i rummet')}}).subscribe()}
const allowed={task:'miss',task_deleted:'miss',wish:'miss',quiz:'skuggan',offer:'skuggan',offer_deleted:'skuggan',offer_requested:'miss',offer_unrequested:'miss',offer_completed:'skuggan',task_done:'skuggan',reward:'miss',reflection:'skuggan',reflection_edit:'skuggan',reflection_review:'miss',guidance:'miss',guidance_ack:'skuggan',appreciation:'both',quiz_response:'miss',wish_done:'skuggan',penalty:'miss',penalty_activate:'miss',penalty_deactivate:'miss'};
async function publish(kind,payload){const who=allowed[kind];if(!key||!who||(who!=='both'&&who!==(isMiss()?'miss':'skuggan'))){toast('Den här åtgärden tillhör den andra rollen.');return false}const id=crypto.randomUUID(),body={kind,payload,author:room.role},ciphertext=await seal(body,id);const {error}=await sb.from('encrypted_events').insert({id,room_id:room.id,author_id:user.id,ciphertext});if(error){toast('Kunde inte spara: '+error.message);return false}events.push({...body,id,created_at:new Date().toISOString()});render();toast('Sparat');
 if(kind==='task'||kind==='offer_requested'){
  try{const {error:noticeError}=await sb.from('notification_events').insert({event_id:id,room_id:room.id,author_id:user.id,kind});if(noticeError)console.warn('Notis kunde inte köas:',noticeError.message)}catch(e){console.warn('Notis kunde inte köas:',e.message)}
 }
 return true}
const latest=(kind)=>events.filter(e=>e.kind===kind);
const ids=kind=>new Set(latest(kind).map(e=>e.payload?.target).filter(Boolean));
function taskStatus(e){if(ids('reward').has(e.id))return 'Bedömt av Miss';if(ids('task_done').has(e.id))return 'Väntar på Miss bedömning';return 'Pågående'}
function offerActive(e){
  const relevant=events.filter(x=>['offer_requested','offer_unrequested','offer_completed'].includes(x.kind)&&x.payload?.target===e.id);
  return relevant.length>0 && relevant.at(-1).kind==='offer_requested';
}
function penaltyActive(e){const latestState=events.filter(x=>['penalty_activate','penalty_deactivate'].includes(x.kind)&&x.payload?.target===e.id).at(-1);return latestState?.kind==='penalty_activate'}
function renderPenalties(){const root=$('#penaltyList');root.replaceChildren();const list=latest('penalty').slice().reverse();if(!list.length){root.append(text('p','Inga påföljder ännu.','muted'));return}for(const e of list){const active=penaltyActive(e),d=text('article','', 'item');if(active)d.classList.add('penalty-active');d.append(text('h3',e.payload.title),text('p',e.payload.text||''),text('span',active?'Aktiverad av Miss':'Vilande','item-status'));if(isMiss())d.append(button(active?'Avaktivera påföljden':'Aktivera påföljden',()=>publish(active?'penalty_deactivate':'penalty_activate',{target:e.id}),active));root.append(d)}}
$('#penaltyForm').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget;const ok=await publish('penalty',{title:f.elements.title.value.trim(),text:f.elements.text.value.trim()});if(ok)f.reset()};
function offers(){const removed=ids('offer_deleted');return latest('offer').filter(e=>!removed.has(e.id)).reverse()}
function tasks(){const removed=ids('task_deleted');return latest('task').filter(e=>!removed.has(e.id)).slice().reverse()}
function wishes(){return latest('wish').slice().reverse()}
function text(tag,content,cls){const e=document.createElement(tag);if(cls)e.className=cls;e.textContent=content;return e}
function button(label,action,secondary=false){const b=document.createElement('button');b.type='button';b.textContent=label;if(secondary)b.className='secondary';b.onclick=action;return b}
function card(e,type,readOnly=false){const d=document.createElement('article');d.className='item';const p=e.payload||{};d.append(text('h3',p.title||'Utan titel'),text('p',p.text||''));const actions=text('div','', 'item-actions');if(type==='offer'){
 const active=offerActive(e);if(active){d.classList.add('offer-requested');d.append(text('span','Efterfrågat av Miss','item-status'))}else d.append(text('span','Tillgängligt','item-status'));
 if(!readOnly){if(isMiss())actions.append(active?button('Avaktivera erbjudandet',()=>publish('offer_unrequested',{target:e.id}),true):button('Efterfråga erbjudandet',()=>publish('offer_requested',{target:e.id})));if(isSkuggan()&&active)actions.append(button('Markera som utfört',()=>publish('offer_completed',{target:e.id})));if(isSkuggan()&&!active)actions.append(button('Ta bort erbjudandet',()=>{if(confirm('Ta bort erbjudandet från listan?'))publish('offer_deleted',{target:e.id})},true))}
 }else if(type==='task'){
 const state=taskStatus(e);d.append(text('span',state,'item-status'));
 const reward=latest('reward').find(x=>x.payload?.target===e.id);if(reward)d.append(text('p','Miss bedömning: '+reward.payload.symbol));
 if(!readOnly){if(isMiss())actions.append(button('Ta bort uppdrag',()=>{if(confirm('Vill du ta bort detta uppdrag från bådas aktiva listor?'))publish('task_deleted',{target:e.id})},true));if(isSkuggan()&&state==='Pågående')actions.append(button('Markera som klart',()=>publish('task_done',{target:e.id})));
 if(isMiss()&&state==='Väntar på Miss bedömning')for(const [symbol,label] of [['Inte tillräckligt väl genomfört','Inte tillräckligt väl genomfört'],['Bra, utan belöning','Bra, utan belöning'],['Silverring','Ge silverring'],['Guldring','Ge guldring'],['Pärla','Ge pärla']])actions.append(button(label,()=>publish('reward',{target:e.id,symbol}))) }
 }else if(type==='wish'){
 const done=ids('wish_done').has(e.id);if(done)d.append(text('span','Uppfylld','item-status'));if(!readOnly&&isSkuggan()&&!done)actions.append(button('Markera uppfylld',()=>publish('wish_done',{target:e.id})));
 }
 if(actions.childElementCount)d.append(actions);return d}
function populate(id,arr,type,readOnly=false){const root=$('#'+id);root.replaceChildren();if(!arr.length){root.append(text('p','Inget här ännu.','muted'));return}for(const e of arr)root.append(card(e,type,readOnly))}
function render(){queueMicrotask(()=>refreshPendingBadge());populate('taskList',tasks(),'task');populate('wishList',wishes(),'wish');populate('offerList',offers(),'offer');populate('taskSummary',tasks().slice(0,3),'task',true);populate('wishSummary',wishes().slice(0,3),'wish',true);populate('offerSummary',offers().slice(0,3),'offer',true);
 const recent=$('#recent');recent.replaceChildren();
 const feed={task:e=>'Miss har skapat ett nytt uppdrag',wish:e=>'Miss har lagt till en önskan',offer:e=>'Skuggan har lämnat ett erbjudande',offer_requested:e=>'Miss har efterfrågat ett erbjudande',offer_unrequested:e=>'Miss har avaktiverat ett erbjudande',offer_completed:e=>'Skuggan har utfört ett erbjudande',penalty_activate:e=>'Miss har aktiverat en påföljd',penalty_deactivate:e=>'Miss har avaktiverat en påföljd',task_done:e=>'Skuggan har fullföljt ett uppdrag',task_deleted:e=>'Miss har tagit bort ett uppdrag',reward:e=>'Miss har bedömt ett uppdrag',reflection:e=>'Skuggan har lämnat en reflektion',reflection_review:e=>'Miss har lämnat sina ord till Skuggan',guidance:e=>'Miss har gett ny vägledning',appreciation:e=>e.author+' har lämnat några uppskattande ord'};
 const meaningful=events.filter(e=>feed[e.kind]).slice(-3).reverse();
 if(!meaningful.length)recent.append(text('p','Här visas det som betyder något mellan er.','muted'));
 for(const e of meaningful){const d=text('div','', 'feed-row');d.append(text('strong',feed[e.kind](e)),text('small',formatDate(e.created_at)));recent.append(d)}
 const archive=$('#archiveList');archive.replaceChildren();for(const e of events.filter(x=>['task_deleted','task_done','reward','offer_requested','offer_unrequested','offer_completed','offer_deleted','reflection','quiz_response','wish_done'].includes(x.kind)).reverse()){const d=text('div','', 'item');d.append(text('strong',e.author+' · '+e.kind),text('pre',JSON.stringify(e.payload,null,2)));archive.append(d)}
 const qroot=$('#quizList');qroot.replaceChildren();for(const e of latest('quiz').reverse())qroot.append(quizCard(e));renderReflections();renderGuidance();renderAppreciation();renderPenalties();if(allCategory)renderAll(allCategory)}
function renderAll(type){allCategory=type;const labels={tasks:'Alla uppdrag',wishes:'Alla önskningar',offers:'Alla erbjudanden'};$('#allTitle').textContent=labels[type]||'Alla';const arr=type==='tasks'?tasks():type==='wishes'?wishes():offers();populate('allList',arr,type==='tasks'?'task':type==='wishes'?'wish':'offer',true)}
$$('nav button').forEach(b=>b.onclick=()=>{allCategory=null;page(b.dataset.tab)});$$('[data-list]').forEach(b=>b.onclick=()=>{renderAll(b.dataset.list);page('allView')});$('#backHome').onclick=()=>{allCategory=null;page('home')};
for(const [id,kind] of [['taskForm','task'],['wishForm','wish'],['offerForm','offer']])$('#'+id).onsubmit=async e=>{e.preventDefault();const f=e.currentTarget;const ok=await publish(kind,{title:f.elements.title.value.trim(),text:f.elements.text.value.trim()});if(ok)f.reset()};
const questions=[
'Vad har du lärt dig om dig själv under veckan?',
'Vad har du lärt dig om mig?',
'Vad har du lärt dig om vår dynamik?',
'Vilka tankar har du om nästa vecka och att tjäna mig då?'];
function formatDate(iso){try{return new Intl.DateTimeFormat('sv-SE',{dateStyle:'long',timeZone:'Europe/Stockholm'}).format(new Date(iso))}catch{return 'Okänt datum'}}
function setupReflectionFields(){const root=$('#reflectionFields');root.replaceChildren();questions.forEach((q,i)=>{const label=text('label',q);const a=document.createElement('textarea');a.dataset.ref=i;a.required=true;label.append(a);root.append(label)})}
setupReflectionFields();
function reflectionAnswers(e){const edit=events.filter(x=>x.kind==='reflection_edit'&&x.payload?.target===e.id).at(-1);return edit?.payload?.answers||e.payload?.answers||[]}
function reflectionReview(e){return events.filter(x=>x.kind==='reflection_review'&&x.payload?.target===e.id).at(-1)}
function resetReflectionForm(){editingReflectionId=null;$('#reflectionForm').reset();$('#saveReflection').textContent='Spara reflektion';$('#cancelReflectionEdit').classList.add('hidden')}
$('#cancelReflectionEdit').onclick=resetReflectionForm;
$('#reflectionForm').onsubmit=async e=>{e.preventDefault();if(!isSkuggan())return;const answers=$$('[data-ref]').map((x,i)=>({question:questions[i],answer:x.value.trim()}));if(answers.some(a=>!a.answer))return toast('Svara på samtliga frågor.');if(editingReflectionId&&reflectionReview(events.find(x=>x.id===editingReflectionId))){toast('Miss har redan bedömt reflektionen.');return}
 const ok=await publish(editingReflectionId?'reflection_edit':'reflection',editingReflectionId?{target:editingReflectionId,answers}:{answers});if(ok)resetReflectionForm()};
function renderReflections(){const root=$('#reflectionList');root.replaceChildren();const list=latest('reflection').slice().reverse();if(!list.length){root.append(text('p','Inga reflektioner ännu.','muted'));return}
 for(const e of list){const review=reflectionReview(e);const details=document.createElement('details');details.className='reflection-entry';details.append(text('summary',formatDate(e.created_at)+(review?' · Bedömd av Miss':' · Väntar på Miss')));
 for(const a of reflectionAnswers(e)){const d=text('div','', 'reflection-answer');d.append(text('strong',a.question),text('p',a.answer));details.append(d)}
 if(review){const d=text('div','', 'reflection-review');d.append(text('h4','Miss ord till Skuggan'),text('strong',review.payload.verdict),text('p',review.payload.comment||'Inga ytterligare ord.'));details.append(d)}
 else if(isSkuggan()){details.append(button('Öppna för redigering',()=>{editingReflectionId=e.id;const answers=reflectionAnswers(e);$$('[data-ref]').forEach((field,i)=>field.value=answers[i]?.answer||'');$('#saveReflection').textContent='Spara ändringar';$('#cancelReflectionEdit').classList.remove('hidden');page('reflection');$('#reflectionForm').scrollIntoView({behavior:'smooth',block:'start'})}))}
 else if(isMiss()){const wrap=text('div','', 'review-actions');const label=text('label','Miss bedömning');const select=document.createElement('select');for(const v of ['Bra, Skuggan','Djupare, Skuggan','Jag vill tala med dig om detta']){const opt=document.createElement('option');opt.value=v;opt.textContent=v;select.append(opt)}label.append(select);const commentLabel=text('label','Miss personliga kommentar');const area=document.createElement('textarea');area.maxLength=1500;commentLabel.append(area);wrap.append(label,commentLabel,button('Spara Miss bedömning',()=>publish('reflection_review',{target:e.id,verdict:select.value,comment:area.value.trim()})));details.append(wrap)}
 root.append(details)}}
$('#guidanceForm').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget;const ok=await publish('guidance',{text:f.elements.text.value.trim()});if(ok)f.reset()};
function renderGuidance(){const root=$('#guidanceList');root.replaceChildren();const acknowledged=new Set(latest('guidance_ack').map(e=>e.payload.target));for(const e of latest('guidance').slice().reverse()){const d=text('div','', 'item');d.append(text('small',formatDate(e.created_at),'date-label'),text('p',e.payload.text));if(acknowledged.has(e.id))d.append(text('span','Mottagen av Skuggan','item-status'));else if(isSkuggan())d.append(button('Jag har tagit emot Miss vägledning',()=>publish('guidance_ack',{target:e.id})));root.append(d)}if(!root.childElementCount)root.append(text('p','Ingen vägledning ännu.','muted'))}
$('#appreciationForm').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget;const ok=await publish('appreciation',{text:f.elements.text.value.trim()});if(ok)f.reset()};
function renderAppreciation(){const root=$('#appreciationList');root.replaceChildren();for(const e of latest('appreciation').slice().reverse()){const d=text('div','', 'item');d.append(text('small',formatDate(e.created_at)+' · '+e.author,'date-label'),text('p',e.payload.text));root.append(d)}if(!root.childElementCount)root.append(text('p','Här börjar era ord till varandra.','muted'))}
function addQuestion(){const box=text('div','', 'qbox');box.innerHTML='<label>Fråga<input class="question" required maxlength="300"></label><label>Svarstyp<select class="qtype"><option value="single">Välj ett</option><option value="multi">Välj flera</option><option value="text">Fritext</option></select></label><label class="options">Svarsalternativ (ett per rad)<textarea class="answers"></textarea></label>';const type=box.querySelector('.qtype');type.onchange=()=>box.querySelector('.options').classList.toggle('hidden',type.value==='text');box.append(button('Ta bort',()=>box.remove(),true));$('#questionBuilder').append(box)}$('#addQuestion').onclick=addQuestion;addQuestion();
$('#quizForm').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget,qs=$$('#questionBuilder .qbox').map(x=>({id:crypto.randomUUID(),text:x.querySelector('.question').value.trim(),type:x.querySelector('.qtype').value,options:x.querySelector('.answers').value.split('\n').map(s=>s.trim()).filter(Boolean)}));if(qs.some(q=>q.type!=='text'&&q.options.length<2))return toast('Ange minst två alternativ per flervalsfråga.');const ok=await publish('quiz',{title:f.elements.title.value.trim(),intro:f.elements.intro.value.trim(),questions:qs});if(ok){f.reset();$('#questionBuilder').replaceChildren();addQuestion()}};
function quizCard(e){
 const d=card(e,'quiz');
 const qs=Array.isArray(e.payload?.questions)?e.payload.questions:[];
 const responses=latest('quiz_response').filter(r=>r.payload?.target===e.id || (!r.payload?.target&&r.payload?.quiz===e.payload?.title));
 const history=text('div','', 'quiz-history');
 if(responses.length){history.append(text('h4','Miss svar'));
 for(const response of responses){const details=document.createElement('details');details.className='reflection-entry';details.append(text('summary','Besvarat '+formatDate(response.created_at)));
 for(const a of response.payload.answers||[]){const row=text('div','', 'reflection-answer');row.append(text('strong',a.question||'Fråga'),text('p',Array.isArray(a.value)?a.value.join(', '):String(a.value??'')));details.append(row)}history.append(details)}
 d.append(history)}else if(isSkuggan())d.append(text('p','Väntar på Miss svar.','muted'));
 if(!isMiss()||responses.length)return d;
 const areas=[];
 for(const q of qs){const box=text('div','', 'qbox');box.append(text('strong',q.text));const area=text('div','');
 if(q.type==='text'){const textarea=document.createElement('textarea');textarea.setAttribute('aria-label',q.text);area.append(textarea)}
 else for(const o of q.options||[]){const label=text('label','', 'choice'),inp=document.createElement('input');inp.type=q.type==='single'?'radio':'checkbox';inp.name=q.id;inp.value=o;label.append(inp,document.createTextNode(o));area.append(label)}
 box.append(area);d.append(box);areas.push(area)}
 d.append(button('Skicka svar till Skuggan',async()=>{
  const answers=qs.map((q,i)=>({question:q.text,value:q.type==='text'?areas[i].querySelector('textarea')?.value||'':[...areas[i].querySelectorAll('input:checked')].map(x=>x.value)}));
  if(answers.some(a=>!a.value || Array.isArray(a.value)&&a.value.length===0)){toast('Besvara alla frågor innan du skickar.');return}
  await publish('quiz_response',{target:e.id,quiz:e.payload.title,answers});
 }));return d;
}
if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
function vapidBytes(s){const p='='.repeat((4-s.length%4)%4);return Uint8Array.from(atob((s+p).replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))}
$('#enablePush').onclick=async()=>{try{if(!('PushManager'in window)||!('Notification'in window))throw Error('Push stöds inte här.');if(!VAPID_PUBLIC_KEY||VAPID_PUBLIC_KEY.startsWith('FYLL'))throw Error('VAPID är inte konfigurerat.');if(await Notification.requestPermission()!=='granted')throw Error('Notiser nekades.');const reg=await navigator.serviceWorker.ready,sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:vapidBytes(VAPID_PUBLIC_KEY)}),j=sub.toJSON();const {error}=await sb.from('v8_push_subscriptions').upsert({room_id:room.id,user_id:user.id,endpoint:j.endpoint,p256dh:j.keys.p256dh,auth:j.keys.auth},{onConflict:'endpoint'});if(error)throw error;toast('Notiser aktiverade');await refreshPendingBadge()}catch(e){toast(e.message)}};

$('#mobileNavToggle').onclick=()=>{const opened=document.body.classList.toggle('mobile-nav-open');$('#mobileNavToggle').setAttribute('aria-expanded',String(opened));$('#mobileNavToggle').textContent=opened?'Stäng menyn ×':'☰ Meny';};

function pendingForSkuggan(){
 const pendingTasks=tasks().filter(e=>!ids('task_done').has(e.id)).length;
 const pendingOffers=offers().filter(e=>offerActive(e)).length;
 return pendingTasks+pendingOffers;
}
async function refreshPendingBadge(){
 if(!key||!room||!isSkuggan())return;
 const count=pendingForSkuggan();
 const label=$('#pendingCount');if(label)label.textContent=count?`${count} saker väntar på Skuggan`:'Inget väntar på Skuggan just nu';
 try{if(count>0&&navigator.setAppBadge)await navigator.setAppBadge(count);else if(count===0&&navigator.clearAppBadge)await navigator.clearAppBadge()}catch(e){console.warn('Siffermärke kunde inte uppdateras',e)}
 try{const reg=await navigator.serviceWorker?.ready;reg?.active?.postMessage({type:'BADGE_SYNC',count})}catch{}
}
