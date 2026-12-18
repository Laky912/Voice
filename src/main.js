import { createClient } from '@supabase/supabase-js';
import { Room, RoomEvent, Track } from 'livekit-client';
import './style.css';

const env = import.meta.env;
const $ = (s, root = document) => root.querySelector(s);
const app = $('#app');
const state = { supabase: null, user: null, profile: null, friends: [], requests: [], selected: null, messages: [], channel: null, call: null, callRoomId: null, mic: true, camera: false, screen: false, page: 'home', callInvites: [], callInviteIds: new Set(), friendTab: 'online', globalMessages: [], onlineIds: new Set(), presenceChannel: null };
const validNick = n => /^[A-Za-z0-9_]{3,16}$/.test(n);
const authEmail = n => `${n.toLowerCase()}@voice.invalid`;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const initials = n => (n || '?').slice(0, 1).toUpperCase();
const dateTime = d => new Date(d).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
const toast = (message, type='') => { const el=document.createElement('div'); el.className='toast '+type; el.textContent=message; $('#toasts').append(el); setTimeout(()=>el.remove(),3600); };
const clientReady = () => { if (!state.supabase) { toast('Configura Supabase en el archivo .env para activar esta función.','warn'); return false; } return true; };

function authView(mode='login') {
  app.innerHTML = `<main class="auth-screen"><div class="auth-glow"></div><section class="auth-card">
    <div class="brand"><span class="brand-mark">V</span><span>VOICE</span></div>
    <div class="auth-copy"><div class="eyebrow">YOUR PEOPLE. YOUR SPACE.</div><h1>${mode==='login'?'Qué bueno verte.':'Empieza a conectar.'}</h1><p>${mode==='login'?'Vuelve a tus conversaciones y a tu gente.':'Crea tu cuenta con tu nick de Minecraft.'}</p></div>
    <form id="auth-form" class="auth-form">
      <label>Nombre de Minecraft<input name="nickname" autocomplete="username" maxlength="16" placeholder="TuNick" required pattern="[A-Za-z0-9_]{3,16}"></label>
      <label>Contraseña<input name="password" type="password" autocomplete="${mode==='login'?'current-password':'new-password'}" minlength="8" placeholder="Mínimo 8 caracteres" required></label>
      ${mode==='register'?'<label>Repite la contraseña<input name="confirm" type="password" autocomplete="new-password" minlength="8" placeholder="Confirma tu contraseña" required></label>':''}
      <button class="btn primary full" type="submit">${mode==='login'?'Iniciar sesión':'Crear cuenta'} <span>→</span></button>
    </form>
    <p class="auth-switch">${mode==='login'?'¿Todavía no tienes cuenta?':'¿Ya tienes cuenta?'} <button class="text-btn" id="auth-switch">${mode==='login'?'Regístrate':'Inicia sesión'}</button></p>
    <p class="auth-foot">Una forma más sencilla de estar cerca. <span>✦</span></p>
  </section><div class="auth-note">VOICE <span>·</span> CONNECT NATURALLY</div></main>`;
  $('#auth-switch').onclick=()=>authView(mode==='login'?'register':'login');
  $('#auth-form').onsubmit=async e=>{
    e.preventDefault(); if(!clientReady())return;
    const fd=new FormData(e.currentTarget), nickname=String(fd.get('nickname')).trim(), password=String(fd.get('password'));
    if(!validNick(nickname))return toast('El nick debe tener entre 3 y 16 caracteres.','error');
    if(password.length<8)return toast('Usa una contraseña de al menos 8 caracteres.','error');
    const button=$('button[type=submit]',e.currentTarget); button.disabled=true; button.textContent='Un momento…';
    try {
      if(mode==='register'){
        if(password!==fd.get('confirm'))throw new Error('Las contraseñas no coinciden.');
        const {data,error}=await state.supabase.auth.signUp({email:authEmail(nickname),password,options:{data:{nickname},emailRedirectTo:location.origin}});
        if(error)throw error;
        if(!data.session)throw new Error('La cuenta se creó. Desactiva la confirmación por correo en Supabase para el acceso solo con nick y contraseña, o configura un correo real de recuperación.');
        await enterApp(data.user);
        toast('Cuenta creada. ¡Bienvenido a VOICE!');
      } else {
        const {data,error}=await state.supabase.auth.signInWithPassword({email:authEmail(nickname),password});
        if(error)throw error;
        await enterApp(data.user);
      }
    } catch(err){toast(err.message||'No se pudo iniciar sesión.','error');button.disabled=false;button.textContent=mode==='login'?'Iniciar sesión':'Crear cuenta';}
  };
}

function shell() {
  app.innerHTML = `<div class="layout">
    <aside class="sidebar">
      <div class="brand side-brand"><span class="brand-mark">V</span><span>VOICE</span></div>
      <div class="side-label">WORKSPACE</div>
      <nav class="nav-list">
        <button class="nav-item active" data-page="home"><span class="nav-icon">⌂</span>Inicio</button>
        <button class="nav-item" data-page="messages"><span class="nav-icon">▤</span>Mensajes</button>
        <button class="nav-item" data-page="friends"><span class="nav-icon">♧</span>Amigos <span class="nav-count" id="request-count"></span></button>
        <button class="nav-item" data-page="global"><span class="nav-icon">🌐</span>Global</button><button class="nav-item" data-page="calls"><span class="nav-icon">◉</span>Llamadas</button>
      </nav>
      <div class="side-label friends-label">CONTACTOS <button class="mini-add" data-action="go-friends">＋</button></div>
      <div class="contact-list" id="contact-list"></div>
      <div class="sidebar-bottom"><div class="profile-mini"><div class="avatar" id="my-avatar">L</div><div class="profile-mini-text"><strong id="my-nick">Nick</strong><small>En línea</small></div><button class="icon-btn" data-action="logout" title="Cerrar sesión">↪</button></div></div>
    </aside>
    <main class="main-panel"><header class="topbar"><div><div class="eyebrow" id="top-eyebrow">YOUR SPACE</div><h2 id="page-title">Inicio</h2></div><div class="top-actions"><span class="connection"><i></i> <span id="connection-label">Conectado</span></span><button class="icon-btn" data-action="notifications" title="Notificaciones">♧</button></div></header><section id="page-content" class="page-content"></section></main>
    <aside class="details-panel"><div class="details-head">AHORA MISMO</div><div id="activity-panel" class="activity-panel"><div class="activity-orb">✦</div><strong>Tu espacio está listo</strong><p>Cuando tus amigos estén aquí, podrás hablar, compartir y pasar el rato.</p></div><div class="details-bottom"><div class="tip-card"><span>✧ CONSEJO</span><p>Las llamadas funcionan mejor con auriculares y una conexión estable.</p></div><div class="version">VOICE <span>v1.0</span></div></div></aside>
  </div><div id="modal-root"></div><section id="call-dock" class="call-dock hidden"></section>`;
  $('#my-nick').textContent=state.profile.nickname; $('#my-avatar').textContent=initials(state.profile.nickname);
  document.querySelectorAll('[data-page]').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.page)));
  refreshFriends(); refreshRequests(); subscribeRealtime(); navigate('home');
}
function navigate(page){state.page=page;document.querySelectorAll('[data-page]').forEach(b=>b.classList.toggle('active',b.dataset.page===page));const titles={home:['Inicio','YOUR SPACE'],messages:['Mensajes','PRIVATE CONVERSATIONS'],friends:['Amigos','YOUR PEOPLE'],calls:['Llamadas','VOICE & SCREEN'],global:['Global','COMMUNITY SERVER']};$('#page-title').textContent=titles[page][0];$('#top-eyebrow').textContent=titles[page][1];if(page==='home')renderHome();if(page==='friends')renderFriends();if(page==='messages')renderMessages();if(page==='calls')renderCalls();if(page==='global')renderGlobal();}
function renderHome(){ $('#page-content').innerHTML=`<div class="hero"><div class="hero-copy"><div class="eyebrow">A LITTLE CLOSER, EVERY DAY</div><h1>Todo se siente<br><em>mejor juntos.</em></h1><p>Tu lugar para hablar, compartir pantalla y pasar tiempo con tus amigos.</p><div class="hero-actions"><button class="btn primary" data-action="go-friends">＋ Añadir amigos</button><button class="btn subtle" data-action="go-messages">Ver mensajes <span>→</span></button></div></div><div class="hero-art"><div class="orbit orbit-one"></div><div class="orbit orbit-two"></div><div class="hero-v">V</div><div class="float-chip chip-a">✦ <span>together</span></div><div class="float-chip chip-b">◉ <span>connected</span></div></div></div>
 <div class="section-head"><div><div class="eyebrow">YOUR ACTIVITY</div><h3>Tu espacio</h3></div></div><div class="feature-grid"><button class="feature-card" data-action="go-messages"><span class="feature-icon">▤</span><strong>Mensajes privados</strong><p>Conversaciones rápidas y en tiempo real.</p><span class="feature-arrow">↗</span></button><button class="feature-card" data-action="go-friends"><span class="feature-icon">♧</span><strong>Tu círculo</strong><p>Encuentra amigos por su nombre de Minecraft.</p><span class="feature-arrow">↗</span></button><button class="feature-card" data-action="go-calls"><span class="feature-icon">◉</span><strong>Voz grupal</strong><p>Entra a una llamada y comparte tu pantalla.</p><span class="feature-arrow">↗</span></button></div>
 <div class="bottom-banner"><div><span class="eyebrow">MADE TO FEEL CLOSE</span><strong>Tu gente, sin complicaciones.</strong></div><span class="banner-star">✳</span></div>`; }
async function refreshFriends(){if(!state.user)return;const {data,error}=await state.supabase.from('friend_requests').select('id,from_user,to_user').eq('status','accepted').or(`from_user.eq.${state.user.id},to_user.eq.${state.user.id}`);if(error)return;const ids=[...new Set((data||[]).map(r=>r.from_user===state.user.id?r.to_user:r.from_user))];if(!ids.length){state.friends=[];$('#contact-list').innerHTML='<div class="side-empty">Aún no tienes amigos</div>';return;}const p=await state.supabase.from('profiles').select('id,nickname').in('id',ids);state.friends=p.data||[];$('#contact-list').innerHTML=state.friends.map(f=>`<button class="contact" data-action="open-chat" data-id="${f.id}"><span class="avatar tiny">${initials(f.nickname)}</span><span>${esc(f.nickname)}</span><i class="online-dot ${state.onlineIds.has(f.id)?'':'offline'}"></i></button>`).join('');}
async function refreshRequests(){const {data}=await state.supabase.from('friend_requests').select('id,from_user,created_at').eq('to_user',state.user.id).eq('status','pending');state.requests=data||[];const count=$('#request-count');if(count)count.textContent=state.requests.length||'';}
async function renderFriends(){
 const {data:incoming,error:incomingError}=await state.supabase.from('friend_requests').select('id,from_user,created_at').eq('to_user',state.user.id).eq('status','pending').order('created_at',{ascending:false});
 if(incomingError)return toast(incomingError.message,'error');
 const {data:outgoing}=await state.supabase.from('friend_requests').select('id,to_user,created_at').eq('from_user',state.user.id).eq('status','pending').order('created_at',{ascending:false});
 const incomingIds=(incoming||[]).map(r=>r.from_user), outgoingIds=(outgoing||[]).map(r=>r.to_user);
 const allIds=[...new Set([...incomingIds,...outgoingIds])];
 let pendingProfiles=[];
 if(allIds.length){const q=await state.supabase.from('profiles').select('id,nickname').in('id',allIds);pendingProfiles=q.data||[];}
 const incomingPeople=incomingIds.map(id=>pendingProfiles.find(p=>p.id===id)).filter(Boolean);
 const outgoingPeople=outgoingIds.map(id=>pendingProfiles.find(p=>p.id===id)).filter(Boolean);
 const visibleFriends=state.friendTab==='online'?state.friends.filter(f=>state.onlineIds.has(f.id)):state.friends;
 const friendRows=(state.friendTab==='pending'?'':visibleFriends.map(f=>`<div class="discord-friend-row"><div class="avatar">${initials(f.nickname)}<i class="friend-status-dot ${state.onlineIds.has(f.id)?'online':'offline'}"></i></div><div class="discord-friend-info"><strong>${esc(f.nickname)}</strong><small>${state.onlineIds.has(f.id)?'En línea':'Desconectado'}</small></div><button class="friend-row-action" data-action="open-chat" data-id="${f.id}" title="Enviar mensaje">▤</button><button class="friend-row-action" data-action="start-friend-call" data-id="${f.id}" title="Llamar">◉</button></div>`).join(''));
 const pendingRows=state.friendTab==='pending'?incomingPeople.map(p=>{const req=incoming.find(r=>r.from_user===p.id);return `<div class="discord-friend-row"><div class="avatar">${initials(p.nickname)}</div><div class="discord-friend-info"><strong>${esc(p.nickname)}</strong><small>Solicitud recibida</small></div><button class="btn primary small-btn" data-action="accept-request" data-id="${req.id}">Aceptar</button><button class="friend-row-action danger" data-action="reject-request" data-id="${req.id}" title="Rechazar">×</button></div>`;}).join('')+(outgoingPeople.length?outgoingPeople.map(p=>`<div class="discord-friend-row"><div class="avatar">${initials(p.nickname)}</div><div class="discord-friend-info"><strong>${esc(p.nickname)}</strong><small>Solicitud enviada · pendiente</small></div><span class="pending-pill">Pendiente</span></div>`).join(''):''):'';
 let body='';
 if(state.friendTab==='add')body=`<div class="add-friend-box discord-add-box"><div class="add-symbol">＋</div><div class="add-copy"><strong>Añadir amigo</strong><p>Puedes agregar a alguien usando su nick de Minecraft.</p></div><form id="friend-form"><input name="nickname" maxlength="16" placeholder="Escribe un nick..." required><button class="btn primary" type="submit">Enviar solicitud</button></form></div>`;
 else if(state.friendTab==='pending')body=`<div class="discord-friend-list">${pendingRows||'<div class="empty-state compact">No tienes solicitudes pendientes.</div>'}</div>`;
 else body=`<div class="discord-friend-list">${friendRows||'<div class="empty-state compact">No hay amigos en esta lista todavía.</div>'}</div>`;
 $('#page-content').innerHTML=`<div class="friends-discord"><div class="friends-page-head"><div><div class="eyebrow">TU COMUNIDAD</div><h1>Amigos</h1></div><span class="friends-total">${state.friends.length} amigos</span></div><div class="friends-tabs"><button class="friends-tab ${state.friendTab==='online'?'active':''}" data-action="friends-tab" data-tab="online">En línea</button><button class="friends-tab ${state.friendTab==='all'?'active':''}" data-action="friends-tab" data-tab="all">Todos</button><button class="friends-tab ${state.friendTab==='pending'?'active':''}" data-action="friends-tab" data-tab="pending">Pendientes <span>${incomingPeople.length+outgoingPeople.length||''}</span></button><button class="friends-tab add-tab ${state.friendTab==='add'?'active':''}" data-action="friends-tab" data-tab="add">＋ Añadir amigo</button></div><div class="friends-list-head">${state.friendTab==='pending'?'SOLICITUDES DE AMISTAD':state.friendTab==='add'?'CONECTA CON ALGUIEN':state.friendTab==='online'?'AMIGOS CONECTADOS':'TODOS TUS AMIGOS'}</div>${body}</div>`;
 const form=$('#friend-form');if(form)form.onsubmit=async e=>{e.preventDefault();const n=String(new FormData(e.currentTarget).get('nickname')).trim();if(!validNick(n))return toast('Nick no válido.','error');if(n.toLowerCase()===state.profile.nickname.toLowerCase())return toast('No puedes agregarte a ti mismo.','error');const {data:p,error:q}=await state.supabase.from('profiles').select('id,nickname').ilike('nickname',n).maybeSingle();if(q||!p)return toast('No encontramos ese usuario.','error');if(state.friends.some(f=>f.id===p.id))return toast('Ya son amigos.','warn');const {error}=await state.supabase.from('friend_requests').insert({from_user:state.user.id,to_user:p.id});if(error)return toast(error.code==='23505'?'Ya existe una solicitud entre ustedes.':error.message,'error');toast('Solicitud enviada a '+p.nickname);e.currentTarget.reset();await renderFriends();};
}
async function renderGlobal(){
 $('#page-content').innerHTML=`<div class="global-server">
  <div class="global-server-head"><div><div class="eyebrow">VOICE COMMUNITY</div><h1>🌐 Global</h1><p>Un solo lugar para todos los usuarios de VOICE.</p></div><span class="global-live-pill"><i></i> Servidor público</span></div>
  <div class="global-grid">
   <section class="global-chat-panel"><header class="global-panel-head"><div><strong># chat-global</strong><small>Todos pueden escribir aquí</small></div><span>✦</span></header><div id="global-messages" class="global-messages"><div class="empty-state compact">Cargando conversación global…</div></div><form id="global-message-form" class="message-form"><input name="body" maxlength="4000" placeholder="Mensaje para toda la comunidad…" autocomplete="off" required><button class="send-btn" type="submit">↑</button></form></section>
   <aside class="global-voice-panel"><div class="global-voice-icon">◉</div><div class="eyebrow">VOICE CHANNEL</div><h2>Voz global</h2><p>Entra a la misma sala de voz que el resto de la comunidad. Activa tu micrófono cuando estés listo.</p><button class="btn primary full" id="join-global-call" data-action="join-global-call">Entrar a la llamada</button><small>Una sala compartida para todos.</small></aside>
  </div>
 </div>`;
 const {data,error}=await state.supabase.from('global_messages').select('id,author_id,body,created_at').order('created_at',{ascending:false}).limit(100);
 if(error){$('#global-messages').innerHTML='<div class="empty-state compact">No se pudo cargar el chat global. Ejecuta el SQL de Global en Supabase.</div>';console.error(error);return;}
 state.globalMessages=(data||[]).reverse();
 await renderGlobalMessages();
 $('#global-message-form').onsubmit=async e=>{e.preventDefault();const input=$('input[name="body"]',e.currentTarget),body=input.value.trim();if(!body)return;const send=$('button[type="submit"]',e.currentTarget);send.disabled=true;const {error}=await state.supabase.from('global_messages').insert({author_id:state.user.id,body});send.disabled=false;if(error)return toast(error.message,'error');input.value='';input.focus();};
}
async function renderGlobalMessages(){
 const root=$('#global-messages');if(!root)return;
 const ids=[...new Set(state.globalMessages.map(m=>m.author_id))];let people=[];
 if(ids.length){const {data}=await state.supabase.from('profiles').select('id,nickname').in('id',ids);people=data||[];}
 root.innerHTML=state.globalMessages.map(m=>{const person=people.find(p=>p.id===m.author_id);const mine=m.author_id===state.user.id;return `<div class="global-message ${mine?'mine':''}"><div class="avatar tiny">${initials(person?.nickname||'?')}</div><div class="global-message-body"><div><strong>${esc(person?.nickname||'Usuario')}</strong><small>${dateTime(m.created_at)}</small></div><p>${esc(m.body)}</p></div></div>`;}).join('')||'<div class="empty-state compact">Aún no hay mensajes. ¡Sé el primero en saludar! ✨</div>';
 root.scrollTop=root.scrollHeight;
}
async function joinGlobalCall(){
 if(state.call)return toast('Ya estás en una llamada.','warn');
 const {data:room,error}=await state.supabase.from('call_rooms').select('id').eq('room_key','voice-global-community').maybeSingle();
 if(error)return toast(error.message,'error');
 if(!room)return toast('No existe la sala global. Ejecuta el SQL de Global en Supabase.','error');
 await joinCall(room.id);
}
async function renderMessages(){if(!state.friends.length)await refreshFriends();$('#page-content').innerHTML=`<div class="chat-empty"><div class="chat-empty-mark">V</div><div class="eyebrow">PRIVATE MESSAGES</div><h2>Una conversación<br><em>lo cambia todo.</em></h2><p>Selecciona un amigo en la barra lateral para empezar a hablar.</p><button class="btn primary" data-action="go-friends">Ver amigos</button></div>`;}
async function openChat(id){const friend=state.friends.find(f=>f.id===id);if(!friend)return;state.selected=friend;const {data}=await state.supabase.from('messages').select('*').or(`and(sender_id.eq.${state.user.id},recipient_id.eq.${id}),and(sender_id.eq.${id},recipient_id.eq.${state.user.id})`).order('created_at',{ascending:true}).limit(100);state.messages=data||[];$('#page-content').innerHTML=`<div class="chat-view"><header class="chat-header"><div class="avatar">${initials(friend.nickname)}</div><div><strong>${esc(friend.nickname)}</strong><small><i class="online-dot"></i> Amigo</small></div><div class="chat-head-actions"><button class="icon-btn" data-action="start-call" title="Llamar">◉</button></div></header><div id="chat-messages" class="chat-messages">${state.messages.map(messageHtml).join('')||'<div class="chat-first">Saluda a '+esc(friend.nickname)+' ✨</div>'}</div><form id="message-form" class="message-form"><input name="body" maxlength="4000" placeholder="Escribe un mensaje..." autocomplete="off" required><button class="send-btn" type="submit">↑</button></form></div>`;const list=$('#chat-messages');list.scrollTop=list.scrollHeight;$('#message-form').onsubmit=async e=>{e.preventDefault();const body=new FormData(e.currentTarget).get('body').trim();if(!body)return;const {error}=await state.supabase.from('messages').insert({sender_id:state.user.id,recipient_id:id,body});if(error)return toast(error.message,'error');e.currentTarget.reset();};}
function messageHtml(m){const mine=m.sender_id===state.user.id;return `<div class="message ${mine?'mine':''}"><div class="message-avatar">${mine?initials(state.profile.nickname):initials(state.selected?.nickname)}</div><div class="message-content"><div class="message-meta"><strong>${mine?'Tú':esc(state.selected?.nickname||'Amigo')}</strong><small>${dateTime(m.created_at)}</small></div><div class="bubble">${esc(m.body)}</div></div></div>`;}
function renderCalls(){ $('#page-content').innerHTML=`<div class="page-intro"><div><div class="eyebrow">VOICE & SCREEN</div><h1>Llamadas</h1><p>Habla con tus amigos, comparte tu pantalla y disfruta el momento.</p></div></div><div class="call-start-card"><div class="call-visual"><div class="call-ring"></div><div class="call-ring second"></div><div class="call-center">◉</div></div><div class="call-start-copy"><span class="eyebrow">GROUP CALLS</span><h2>Reúne a tu gente.</h2><p>Inicia una sala privada e invita a tus amigos. Puedes activar el micrófono, la cámara o compartir tu pantalla.</p><button class="btn primary" data-action="create-call">＋ Crear llamada</button></div></div><div class="section-head"><div><div class="eyebrow">INVITATIONS</div><h3>Invitaciones pendientes</h3></div></div><div id="call-invites" class="request-list"><div class="empty-state compact">No tienes invitaciones pendientes.</div></div>`;refreshCallInvites();}
async function refreshCallInvites(){
 const root=$('#call-invites');if(!root)return;
 const {data:members,error}=await state.supabase.from('call_members').select('room_id,invited_at').eq('user_id',state.user.id).eq('status','invited').order('invited_at',{ascending:false});
 if(error){root.innerHTML='<div class="empty-state compact">No se pudieron cargar las invitaciones. Revisa las políticas de call_rooms y call_members.</div>';console.error('VOICE call invitations:',error);return;}
 if(!members?.length){root.innerHTML='<div class="empty-state compact">Tu bandeja está despejada. No tienes llamadas pendientes.</div>';return;}
 const ids=members.map(x=>x.room_id);
 const {data:rooms,error:roomError}=await state.supabase.from('call_rooms').select('id,title,created_by').in('id',ids);
 if(roomError){root.innerHTML='<div class="empty-state compact">No se pudo leer la información de las llamadas. Ejecuta la corrección de permisos de call_rooms.</div>';console.error('VOICE call_rooms:',roomError);return;}
 const byId=new Map((rooms||[]).map(r=>[r.id,r]));
 const creatorIds=[...new Set((rooms||[]).map(r=>r.created_by).filter(Boolean))];
 let creators=[];if(creatorIds.length){const p=await state.supabase.from('profiles').select('id,nickname').in('id',creatorIds);creators=p.data||[];}
 root.innerHTML=members.map(c=>{const room=byId.get(c.room_id)||{},creator=creators.find(p=>p.id===room.created_by);return `<div class="call-invite-row"><div class="call-invite-icon">◉</div><div class="request-name"><strong>${esc(room.title||'Llamada grupal')}</strong><small>${creator?'Invitación de '+esc(creator.nickname):'Invitación recibida'} · ${dateTime(c.invited_at)}</small></div><button class="btn primary small-btn" data-action="join-call" data-id="${c.room_id}">Unirme</button><button class="friend-row-action danger" data-action="dismiss-call" data-id="${c.room_id}" title="Eliminar invitación">×</button></div>`;}).join('');
}
async function dismissCallInvite(roomId){const {error}=await state.supabase.from('call_members').update({status:'declined'}).eq('room_id',roomId).eq('user_id',state.user.id).eq('status','invited');if(error)return toast(error.message,'error');state.callInviteIds.delete(roomId);toast('Invitación eliminada.');await refreshCallInvites();}
function subscribeRealtime(){if(state.channel)state.supabase.removeChannel(state.channel);state.channel=state.supabase.channel('voice-user-'+state.user.id)
 .on('postgres_changes',{event:'*',schema:'public',table:'friend_requests',filter:'to_user=eq.'+state.user.id},async()=>{await refreshRequests();await refreshFriends();if(state.page==='friends')renderFriends();})
 .on('postgres_changes',{event:'*',schema:'public',table:'friend_requests',filter:'from_user=eq.'+state.user.id},async()=>{await refreshFriends();})
 .on('postgres_changes',{event:'INSERT',schema:'public',table:'messages',filter:'recipient_id=eq.'+state.user.id},async payload=>{const m=payload.new;if(state.selected&&(m.sender_id===state.selected.id)){state.messages.push(m);const box=$('#chat-messages');if(box){box.insertAdjacentHTML('beforeend',messageHtml(m));box.scrollTop=box.scrollHeight;}}else{const p=state.supabase.from('profiles').select('nickname').eq('id',m.sender_id).maybeSingle();const {data}=await p;if('Notification'in window&&Notification.permission==='granted')new Notification('Nuevo mensaje de '+(data?.nickname||'VOICE'),{body:m.body});toast('Nuevo mensaje de '+(data?.nickname||'un amigo'));}})
 .on('postgres_changes',{event:'INSERT',schema:'public',table:'messages',filter:'sender_id=eq.'+state.user.id},payload=>{if(state.selected&&payload.new.recipient_id===state.selected.id){state.messages.push(payload.new);const box=$('#chat-messages');if(box){box.insertAdjacentHTML('beforeend',messageHtml(payload.new));box.scrollTop=box.scrollHeight;}}})
 .on('postgres_changes',{event:'INSERT',schema:'public',table:'global_messages'},async payload=>{if(state.page==='global'){state.globalMessages.push(payload.new);if(state.globalMessages.length>100)state.globalMessages.shift();await renderGlobalMessages();}})
 .on('postgres_changes',{event:'INSERT',schema:'public',table:'call_members',filter:'user_id=eq.'+state.user.id},payload=>{const invite=payload.new;if(invite?.status==='invited'&&!state.callInviteIds.has(invite.room_id)){state.callInviteIds.add(invite.room_id);refreshCallInvites();toast('¡Te están llamando! Abre Llamadas para unirte.');if('Notification'in window&&Notification.permission==='granted')new Notification('VOICE · Llamada entrante',{body:'Un amigo te ha invitado a una llamada.'});}})
 .on('postgres_changes',{event:'UPDATE',schema:'public',table:'call_members',filter:'user_id=eq.'+state.user.id},()=>refreshCallInvites())
 .subscribe(status=>{if(status==='SUBSCRIBED'){$('#connection-label').textContent='En línea';}else if(status==='CHANNEL_ERROR'){$('#connection-label').textContent='Reconectando';}});
 if(state.presenceChannel)state.supabase.removeChannel(state.presenceChannel);
 state.presenceChannel=state.supabase.channel('voice-presence',{config:{presence:{key:state.user.id}}})
  .on('presence',{event:'sync'},()=>{state.onlineIds=new Set(Object.keys(state.presenceChannel.presenceState()));refreshFriends();})
  .subscribe(status=>{if(status==='SUBSCRIBED')state.presenceChannel.track({nickname:state.profile.nickname,online_at:new Date().toISOString()});});
}
async function createCall(targetId=null){if(!state.friends.length){await refreshFriends();}if(!state.friends.length)return toast('Añade amigos antes de iniciar una llamada.','warn');const options=state.friends.map(f=>`<label class="invite-option"><input type="checkbox" value="${f.id}" ${f.id===targetId?'checked':''}><span class="avatar tiny">${initials(f.nickname)}</span><span>${esc(f.nickname)}</span></label>`).join('');$('#modal-root').innerHTML=`<div class="modal-backdrop"><div class="modal"><button class="modal-close" data-action="close-modal">×</button><div class="eyebrow">START A ROOM</div><h2>¿A quién invitamos?</h2><p>Selecciona uno o varios amigos para tu llamada.</p><div class="invite-list">${options}</div><button class="btn primary full" data-action="confirm-create-call">Crear sala e invitar</button></div></div>`;}
async function confirmCreateCall(){const selected=[...document.querySelectorAll('.invite-option input:checked')].map(i=>i.value);if(!selected.length)return toast('Selecciona al menos un amigo.','warn');const roomKey='voice-'+crypto.randomUUID();const {data:room,error}=await state.supabase.from('call_rooms').insert({room_key:roomKey,title:'Llamada grupal',created_by:state.user.id}).select().single();if(error)return toast(error.message,'error');const members=[state.user.id,...selected].map(user_id=>({room_id:room.id,user_id,status:user_id===state.user.id?'joined':'invited',...(user_id===state.user.id?{joined_at:new Date().toISOString()}:{})}));const {error:memberError}=await state.supabase.from('call_members').insert(members);if(memberError)return toast(memberError.message,'error');$('#modal-root').innerHTML='';await joinCall(room.id);}
async function joinCall(roomId){if(!clientReady())return;try{const {error}=await state.supabase.from('call_members').update({status:'joined',joined_at:new Date().toISOString()}).eq('room_id',roomId).eq('user_id',state.user.id);if(error)throw error;const {data:tokenData,error:tokenError}=await state.supabase.functions.invoke('livekit-token',{body:{roomId}});if(tokenError)throw tokenError;if(tokenData?.error)throw new Error(tokenData.error);const room=new Room({adaptiveStream:true,dynacast:true,audioCaptureDefaults:{echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1}});state.call=room;state.callRoomId=roomId;room.on(RoomEvent.TrackSubscribed,(track,publication,participant)=>attachTrack(track,publication,participant.identity));room.on(RoomEvent.TrackUnsubscribed,(track,publication,participant)=>detachTrack(track,publication,participant.identity));room.on(RoomEvent.ParticipantConnected,()=>updateCallPeople());room.on(RoomEvent.ParticipantDisconnected,()=>updateCallPeople());room.on(RoomEvent.Disconnected,()=>endCallUI());await room.connect(tokenData.url,tokenData.token,{autoSubscribe:true});try{await room.startAudio();}catch{}await room.localParticipant.setMicrophoneEnabled(true,{echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1});state.mic=true;showCallDock();updateCallPeople();toast('Te has unido a la llamada.');}catch(err){toast(err.message||'No se pudo entrar a la llamada.','error');}}
function showCallDock(){const dock=$('#call-dock');dock.classList.remove('hidden');dock.innerHTML=`<div class="call-dock-top"><div><span class="live-dot"></span><strong>Llamada activa</strong><small id="call-people">Conectando…</small></div><button class="icon-btn" data-action="end-call" title="Salir">×</button></div><div id="remote-media" class="remote-media"></div><div class="call-controls"><button class="call-control active" data-action="toggle-mic">🎙<small>Silenciar</small></button><button class="call-control" data-action="toggle-camera">▣<small>Cámara</small></button><button class="call-control" data-action="toggle-screen">▧<small>Compartir</small></button><button class="call-control hangup" data-action="end-call">☎<small>Salir</small></button></div>`;}
function attachTrack(track,publication,identity){const root=$('#remote-media');if(!root)return;const node=track.attach();node.dataset.identity=identity;node.dataset.trackSid=publication.trackSid||track.sid||'';node.autoplay=true;node.playsInline=true;if(track.kind===Track.Kind.Audio){node.className='remote-audio';root.append(node);return;}const isScreen=publication.source===Track.Source.ScreenShare;const tile=document.createElement('div');tile.className='remote-media-tile '+(isScreen?'remote-screen-tile':'remote-camera-tile');tile.dataset.trackSid=node.dataset.trackSid;const label=document.createElement('span');label.className='remote-media-label';label.textContent=(isScreen?'Compartiendo pantalla · ':'Cámara · ')+identity;tile.append(label,node);root.append(tile);node.play?.().catch(()=>{});}
function detachTrack(track,publication,identity){track.detach().forEach(node=>{const tile=node.closest?.('.remote-media-tile');if(tile)tile.remove();else node.remove();});}
function updateCallPeople(){if(!state.call)return;const count=state.call.remoteParticipants.size+1;const el=$('#call-people');if(el)el.textContent=count+' participante'+(count===1?'':'s');}
async function toggleMic(){if(!state.call)return;const next=!state.mic;try{await state.call.localParticipant.setMicrophoneEnabled(next,{echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1});state.mic=next;const b=$('[data-action="toggle-mic"]');b.classList.toggle('active',state.mic);$('small',b).textContent=state.mic?'Silenciar':'Activar micrófono';}catch(e){toast('No se pudo activar el micrófono: '+(e.message||'revisa los permisos'),'error');}}
async function toggleCamera(){if(!state.call)return;const next=!state.camera;try{await state.call.localParticipant.setCameraEnabled(next,{resolution:{width:1280,height:720},frameRate:24});state.camera=next;const b=$('[data-action="toggle-camera"]');b.classList.toggle('active',state.camera);}catch(e){toast('No se pudo activar la cámara: '+(e.message||'revisa los permisos'),'error');}}
async function toggleScreen(){if(!state.call)return;const next=!state.screen;try{await state.call.localParticipant.setScreenShareEnabled(next,{resolution:{width:1920,height:1080},video:{displaySurface:'monitor'}});state.screen=next;const b=$('[data-action="toggle-screen"]');b.classList.toggle('active',state.screen);if(next)toast('Pantalla compartida. Los demás ya pueden verla.');}catch(e){state.screen=false;const b=$('[data-action="toggle-screen"]');b?.classList.remove('active');toast('No se pudo compartir la pantalla: '+(e.message||'permiso cancelado'),'error');}}
async function endCall(){if(state.call){await state.call.disconnect();state.call=null;}if(state.callRoomId){await state.supabase.from('call_members').update({status:'declined'}).eq('room_id',state.callRoomId).eq('user_id',state.user.id);state.callRoomId=null;}endCallUI();}
function endCallUI(){state.call=null;state.callRoomId=null;$('#call-dock')?.classList.add('hidden');}
async function respondRequest(id,status){const {error}=await state.supabase.from('friend_requests').update({status}).eq('id',id);if(error)return toast(error.message,'error');toast(status==='accepted'?'Ahora son amigos.':'Solicitud rechazada.');await refreshFriends();await refreshRequests();renderFriends();}
async function logout(){if(state.call)await endCall();if(state.channel)await state.supabase.removeChannel(state.channel);if(state.presenceChannel)await state.supabase.removeChannel(state.presenceChannel);await state.supabase.auth.signOut();state.user=null;state.profile=null;state.friends=[];state.selected=null;authView();}
document.addEventListener('click',async e=>{const b=e.target.closest('[data-action]');if(!b)return;const a=b.dataset.action;try{if(a==='logout')await logout();else if(a==='go-friends')navigate('friends');else if(a==='go-messages')navigate('messages');else if(a==='go-calls')navigate('calls');else if(a==='open-chat'){await openChat(b.dataset.id);}else if(a==='friends-tab'){state.friendTab=b.dataset.tab;await renderFriends();}else if(a==='start-friend-call'){const friend=state.friends.find(f=>f.id===b.dataset.id);if(friend){await createCall(friend.id);}}else if(a==='dismiss-call'){await dismissCallInvite(b.dataset.id);}else if(a==='accept-request')await respondRequest(b.dataset.id,'accepted');else if(a==='reject-request')await respondRequest(b.dataset.id,'rejected');else if(a==='join-global-call')await joinGlobalCall();else if(a==='create-call')await createCall();else if(a==='confirm-create-call')await confirmCreateCall();else if(a==='close-modal')$('#modal-root').innerHTML='';else if(a==='join-call')await joinCall(b.dataset.id);else if(a==='start-call')await createCall();else if(a==='end-call')await endCall();else if(a==='toggle-mic')await toggleMic();else if(a==='toggle-camera')await toggleCamera();else if(a==='toggle-screen')await toggleScreen();else if(a==='notifications'){if('Notification'in window){const p=await Notification.requestPermission();toast(p==='granted'?'Notificaciones activadas.':'Notificaciones no autorizadas.');}}}catch(err){toast(err.message||'Algo salió mal.','error');}});
async function enterApp(user){state.user=user;const {data:profile,error}=await state.supabase.from('profiles').select('*').eq('id',user.id).single();if(error||!profile){toast('No encontramos tu perfil. Ejecuta el SQL de configuración.','error');await state.supabase.auth.signOut();return;}state.profile=profile;shell();if('Notification'in window&&Notification.permission==='default')Notification.requestPermission().catch(()=>{});}
async function boot(){
  // Render the sign-in screen immediately so a network/auth issue never leaves
  // the GitHub Pages site as a blank page.
  authView();
  try {
    const url=env.VITE_SUPABASE_URL||'https://yhzkkayzorcedmvpoens.supabase.co';
    const key=env.VITE_SUPABASE_PUBLISHABLE_KEY||'sb_publishable_tiieFjuMvnOw7ANfKLWVBg_l61k0Uhc';
    if(url&&key&&!url.includes('YOUR_PROJECT'))state.supabase=createClient(url,key);
    if(!state.supabase){toast('Conecta Supabase para activar cuentas, chat y llamadas.','warn');return;}
    const {data,error}=await state.supabase.auth.getSession();
    if(error)throw error;
    state.supabase.auth.onAuthStateChange((event,s)=>{
      if(event==='SIGNED_OUT'||!s){state.user=null;state.profile=null;authView();}
    });
    if(data?.session)await enterApp(data.session.user);
  } catch(err) {
    console.error('VOICE boot error:',err);
    authView();
    toast('VOICE cargó, pero no pudo conectar con Supabase: '+(err.message||'error de conexión'),'error');
  }
}
boot();
