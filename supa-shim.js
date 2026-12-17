/* Agenda técnica EcoEnergy — conexión con Supabase.
   Expone window.claude.use("db" | "user" | "assets") con la misma interfaz que usa la app. */
(function(){
"use strict";
const CFG=window.APP_CONFIG||{};
const BUCKET=CFG.STORAGE_BUCKET||"fotos";
if(!CFG.SUPABASE_URL||!CFG.SUPABASE_ANON_KEY||/TU-PROYECTO|TU_CLAVE/.test(CFG.SUPABASE_URL+CFG.SUPABASE_ANON_KEY)){
  document.addEventListener("DOMContentLoaded",()=>{document.body.innerHTML='<div style="font:16px system-ui;max-width:560px;margin:60px auto;padding:20px"><h2>Falta configurar Supabase</h2><p>Editá <b>config.js</b> con la URL y la clave pública (anon key) de tu proyecto de Supabase. Los pasos están en el README.</p></div>'});
  window.claude={use:async()=>null};return;
}
const sb=window.supabase.createClient(CFG.SUPABASE_URL,CFG.SUPABASE_ANON_KEY,{auth:{persistSession:true,autoRefreshToken:true}});
window.__sb=sb;

/* ---------- utilidades ---------- */
const colOf=p=>p.split("/").slice(0,-1).join("/");
const clone=o=>o==null?o:JSON.parse(JSON.stringify(o));
const isObj=x=>x&&typeof x==="object"&&!Array.isArray(x);
function merge(a,b){const o={...(a||{})};for(const k in b)o[k]=isObj(b[k])&&isObj(a?.[k])?merge(a[k],b[k]):b[k];return o}
const rid=()=>{const c="abcdefghijklmnopqrstuvwxyz0123456789";let s="";const r=crypto.getRandomValues(new Uint8Array(16));for(const x of r)s+=c[x%36];return s};
const err=e=>{const m=String(e?.message||e||"");return{code:/row-level security|permission|42501|violates/i.test(m+(e?.code||""))?"invalid_argument":/quota|limit/i.test(m)?"quota_exceeded":"unavailable",message:m}};
const cache=new Map();           // path -> data
const colL=new Map();            // col -> Set(listener)
const docL=new Map();            // path -> Set(listener)
const snapDoc=p=>({id:p.split("/").pop(),exists:cache.has(p),data:()=>clone(cache.get(p)),metadata:{fromCache:false,hasPendingWrites:false}});
function qs(col){const docs=[...cache.keys()].filter(k=>colOf(k)===col).sort().map(snapDoc);return{docs,size:docs.length,empty:!docs.length,metadata:{fromCache:false,hasPendingWrites:false},docChanges:()=>[]}}
let tmr=null;const dirty=new Set();
function notify(path){dirty.add(path);clearTimeout(tmr);tmr=setTimeout(()=>{const ps=[...dirty];dirty.clear();const cols=new Set(ps.map(colOf));
  cols.forEach(c=>colL.get(c)?.forEach(f=>{try{f(qs(c))}catch(e){console.error(e)}}));ps.forEach(p=>docL.get(p)?.forEach(f=>{try{f(snapDoc(p))}catch(e){console.error(e)}}))},30)}
function put(p,d){if(d===undefined)cache.delete(p);else cache.set(p,d);notify(p)}

/* ---------- tiempo real ---------- */
let rt=null;
function startRealtime(){
  if(rt)return;
  rt=sb.channel("docs-rt").on("postgres_changes",{event:"*",schema:"public",table:"docs"},pl=>{
    if(pl.eventType==="DELETE"){const p=pl.old?.path;if(p)put(p,undefined)}
    else if(pl.new?.path)put(pl.new.path,pl.new.data);
  }).subscribe();
  // si la pestaña vuelve a primer plano, refresca lo suscripto (por si se perdieron eventos con el celular bloqueado)
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)[...colL.keys()].forEach(c=>loadCol(c))});
}
async function loadCol(c){let data=[];for(let i=0;;i+=1000){const r=await sb.from("docs").select("path,data").eq("col",c).order("path").range(i,i+999);if(r.error)throw err(r.error);data=data.concat(r.data);if(r.data.length<1000)break}
  const seen=new Set(data.map(r=>r.path));[...cache.keys()].filter(k=>colOf(k)===c&&!seen.has(k)).forEach(k=>cache.delete(k));data.forEach(r=>cache.set(r.path,r.data));notify(c+"/__x")}
async function loadDoc(p){const{data,error}=await sb.from("docs").select("path,data").eq("path",p).maybeSingle();if(error)throw err(error);if(data)cache.set(p,data.data);else cache.delete(p);notify(p)}

/* ---------- API tipo documento ---------- */
function docr(p){return{id:p.split("/").pop(),path:p,
  get:async()=>{await loadDoc(p);return snapDoc(p)},
  set:async d=>{const v=clone(d);const{error}=await sb.from("docs").upsert({path:p,col:colOf(p),data:v,updated_by:UID});if(error)throw err(error);put(p,v)},
  update:async d=>{const{data:cur,error:e1}=await sb.from("docs").select("data").eq("path",p).maybeSingle();if(e1)throw err(e1);if(!cur)throw{code:"invalid_argument",message:"El documento no existe"};
    const v=merge(cur.data,clone(d));const{error}=await sb.from("docs").update({data:v,updated_by:UID}).eq("path",p);if(error)throw err(error);put(p,v)},
  delete:async()=>{const{error}=await sb.from("docs").delete().eq("path",p);if(error)throw err(error);put(p,undefined)},
  onSnapshot(next,onErr){let s=docL.get(p);if(!s)docL.set(p,s=new Set());s.add(next);startRealtime();loadDoc(p).catch(e=>onErr&&onErr(e));return()=>s.delete(next)},
  collection:c=>coll(p+"/"+c),acquire:async()=>({acquired:true})}}
function coll(c){const q={path:c,where(){return q},orderBy(){return q},limit(){return q},
  get:async()=>{await loadCol(c);return qs(c)},
  onSnapshot(next,onErr){let s=colL.get(c);if(!s)colL.set(c,s=new Set());s.add(next);startRealtime();loadCol(c).catch(e=>onErr&&onErr(e));return()=>s.delete(next)},
  doc:id=>docr(c+"/"+(id||rid())),add:async d=>{const r=docr(c+"/"+rid());await r.set(d);return r}};return q}
const db={doc:docr,collection:coll};

/* ---------- usuario ---------- */
let UID=null,EMAIL="",NOMBRE="",ADMIN=false,MEMBER=false;
async function refreshRole(){const{data}=await sb.from("docs").select("data").eq("path","miembros/"+UID).maybeSingle();const m=data?.data;
  MEMBER=!!m&&m.estado!=="inactivo";ADMIN=MEMBER&&m.rol==="admin"}
const user={id:async()=>UID,isOwner:async()=>ADMIN,canEdit:async()=>ADMIN,can:async k=>k==="data.write"?true:null,
  me:async()=>({id:UID,name:NOMBRE||EMAIL}),profiles:async ids=>Object.fromEntries(ids.map(i=>[i,{id:i,name:i===UID?(NOMBRE||EMAIL):""}])),search:async()=>[]};

/* ---------- fotos y firmas ---------- */
const assets={upload:async blob=>{const ext=(blob.type||"").includes("png")?"png":"jpg";const path=`${UID}/${Date.now()}-${rid().slice(0,8)}.${ext}`;
  const{error}=await sb.storage.from(BUCKET).upload(path,blob,{contentType:blob.type||"image/jpeg",upsert:false});if(error)throw err(error);
  const{data}=sb.storage.from(BUCKET).getPublicUrl(path);return{id:data.publicUrl,url:data.publicUrl,sizeBytes:blob.size,contentType:blob.type}}};

/* ---------- notificaciones push (llegan con la app cerrada) ---------- */
const b64u=s=>{s=s.replace(/-/g,"+").replace(/_/g,"/");const p=s+"=".repeat((4-s.length%4)%4),r=atob(p),o=new Uint8Array(r.length);for(let i=0;i<r.length;i++)o[i]=r.charCodeAt(i);return o};
const pushOK=()=>!!CFG.VAPID_PUBLIC_KEY&&"serviceWorker" in navigator&&"PushManager" in window&&"Notification" in window;
async function pushSubscribe(){
  try{if(!pushOK()||Notification.permission!=="granted"||!UID)return false;
    const reg=await navigator.serviceWorker.ready;let s=await reg.pushManager.getSubscription();
    if(!s)s=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64u(CFG.VAPID_PUBLIC_KEY)});
    const j=s.toJSON();const{error}=await sb.from("push_subs").upsert({endpoint:j.endpoint,user_id:UID,sub:j,ua:navigator.userAgent.slice(0,200)});
    if(error){console.warn("push_subs",error.message);return false}
    window.__pushOn=true;return true}catch(e){console.warn("push",e);return false}
}
async function pushUnsubscribe(){try{const reg=await navigator.serviceWorker?.ready;const s=await reg?.pushManager?.getSubscription();if(s){await sb.from("push_subs").delete().eq("endpoint",s.endpoint);await s.unsubscribe()}}catch(e){}}
if(pushOK())window.__pushSubscribe=pushSubscribe;

/* ---------- pantalla de ingreso ---------- */
let ready;const listo=new Promise(r=>ready=r);
function loginUI(msg){
  const w=document.createElement("div");w.id="login";w.innerHTML=`<style>
  #login{color-scheme:light;position:fixed;inset:0;z-index:100;background:linear-gradient(160deg,#eef7ef,#e5f3fb);display:flex;align-items:center;justify-content:center;padding:16px;font-family:Nunito,system-ui,sans-serif}
  #login .box{background:#fff;color:#2f2f33;border-radius:18px;max-width:400px;width:100%;padding:26px 22px;box-shadow:0 20px 50px rgba(0,0,0,.12)}
  #login img{height:54px;display:block;margin:0 auto 6px}#login h1{text-align:center;font-size:22px;margin:0 0 18px;color:#4d4c50}
  #login label{display:block;font-weight:700;font-size:14px;margin:10px 0 4px}#login input{width:100%;box-sizing:border-box;min-height:46px;border:1px solid #d9d7d0;border-radius:10px;padding:8px 12px;font:16px Nunito,system-ui}
  #login input{background:#fff;color:#2f2f33}#login input:-webkit-autofill{-webkit-text-fill-color:#2f2f33;box-shadow:0 0 0 1000px #fff inset}
  #login button{width:100%;min-height:48px;border-radius:10px;border:0;background:#0080bb;color:#fff;font:700 16px Nunito,system-ui;margin-top:16px;cursor:pointer}
  #login .lnk{background:none;color:#0080bb;margin-top:8px;min-height:40px}#login .m{margin-top:12px;font-size:14px;text-align:center;color:#b3261e}#login .cr{display:flex;align-items:center;justify-content:center;gap:8px;margin-top:18px;padding-top:14px;border-top:1px solid #ecebe6;font-size:12.5px;font-weight:600;color:#77767a}#login .cr span{display:inline-flex;align-items:center}#login .cr img{height:30px;margin:0}#login .cr b{font-weight:800;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#4d4c50;line-height:1.15}#login .cr small{display:block;font-size:9px;letter-spacing:.12em;color:#77767a}#login .ok{color:#137a43}</style>
  <form class="box" id="lf"><img src="logo.png" alt="EcoEnergy"><h1>Agenda técnica</h1>
  <div id="lf-n" hidden><label for="l-nom">Nombre y apellido</label><input id="l-nom" autocomplete="name"></div>
  <label for="l-em">Email</label><input id="l-em" type="email" required autocomplete="email">
  <label for="l-pw">Contraseña</label><input id="l-pw" type="password" required minlength="6" autocomplete="current-password">
  <button type="submit" id="l-go">Ingresar</button><button type="button" class="lnk" id="l-sw">No tengo cuenta: crear una</button><button type="button" class="lnk" id="l-rs">Olvidé mi contraseña</button>
  <div class="m" id="l-m">${msg||""}</div>
  <div class="cr">Desarrollada por <span><img src="symbiosis.png" alt="Symbiosis Consultora" onload="this.nextElementSibling.hidden=true" onerror="this.remove()"><b>Symbiosis<small>Consultora</small></b></span></div></form>`;
  document.body.appendChild(w);let alta=false;const $=s=>w.querySelector(s),M=(t,ok)=>{$("#l-m").textContent=t;$("#l-m").className="m"+(ok?" ok":"")};
  $("#l-sw").onclick=()=>{alta=!alta;$("#lf-n").hidden=!alta;$("#l-go").textContent=alta?"Crear cuenta":"Ingresar";$("#l-sw").textContent=alta?"Ya tengo cuenta: ingresar":"No tengo cuenta: crear una";$("#l-pw").autocomplete=alta?"new-password":"current-password";M("")};
  $("#l-rs").onclick=async()=>{const em=$("#l-em").value.trim();if(!em)return M("Escribí tu email primero");const{error}=await sb.auth.resetPasswordForEmail(em,{redirectTo:location.origin+location.pathname});M(error?error.message:"Te enviamos un email para cambiar la contraseña.",!error)};
  $("#lf").onsubmit=async e=>{e.preventDefault();const em=$("#l-em").value.trim(),pw=$("#l-pw").value;$("#l-go").disabled=true;
    try{if(alta){const{data,error}=await sb.auth.signUp({email:em,password:pw,options:{data:{nombre:$("#l-nom").value.trim()},emailRedirectTo:location.origin+location.pathname}});if(error)throw error;
        if(!data.session){const r2=await sb.auth.signInWithPassword({email:em,password:pw});if(r2.error){M("Cuenta creada. Ingresá con tu email y contraseña.",true);alta=false;$("#lf-n").hidden=true;$("#l-go").textContent="Ingresar";$("#l-sw").textContent="No tengo cuenta: crear una";$("#l-go").disabled=false;return}}}
      else{try{sessionStorage.setItem("acc_login","1")}catch(e){}const{error}=await sb.auth.signInWithPassword({email:em,password:pw});if(error)throw error}
    }catch(x){M(/Invalid login/i.test(x.message)?"Email o contraseña incorrectos":x.message);$("#l-go").disabled=false}};
}
async function arrancar(session){
  UID=session.user.id;EMAIL=session.user.email||"";NOMBRE=session.user.user_metadata?.nombre||"";
  try{await refreshRole()}catch(e){}
  document.getElementById("login")?.remove();
  // botón salir
  const top=document.querySelector("header .top");if(top&&!document.getElementById("logout")){const b=document.createElement("button");b.id="logout";b.textContent="Salir";b.className="sm";b.style.cssText="min-height:36px;padding:4px 12px";b.onclick=async()=>{await registrarAcceso("salida",true);await pushUnsubscribe();await sb.auth.signOut();location.reload()};top.appendChild(b)}
  // al ser aprobado, recargar para traer todos los datos
  if(!MEMBER){const p="miembros/"+UID;let s=docL.get(p);if(!s)docL.set(p,s=new Set());s.add(sn=>{if(sn.exists&&!MEMBER)location.reload()});startRealtime()}
  ready();
  if(pushOK()&&Notification.permission==="granted")pushSubscribe();
  let lg=false;try{lg=sessionStorage.getItem("acc_login")==="1";sessionStorage.removeItem("acc_login")}catch(e){}
  registrarAcceso(lg?"ingreso":"apertura",lg);
}
/* ---------- registro de accesos (solo administración lo ve) ---------- */
function dispositivo(){const u=navigator.userAgent;
  const so=/iPhone/.test(u)?"iPhone":/iPad/.test(u)?"iPad":/Android/.test(u)?"Android":/Windows/.test(u)?"Windows":/Mac OS X/.test(u)?"Mac":/Linux/.test(u)?"Linux":"Otro";
  const nav=/Edg\//.test(u)?"Edge":/OPR\//.test(u)?"Opera":/SamsungBrowser/.test(u)?"Samsung":/CriOS|Chrome\//.test(u)?"Chrome":/FxiOS|Firefox/.test(u)?"Firefox":/Safari/.test(u)?"Safari":"Navegador";
  let app=false;try{app=matchMedia("(display-mode: standalone)").matches||navigator.standalone===true}catch(e){}
  return so+" · "+(app?"app instalada":nav)}
let ultimoAcc=0;
async function registrarAcceso(tipo,forzar){if(!UID)return;const k="acc_ult_"+UID,now=Date.now();let prev=0;try{prev=+localStorage.getItem(k)||0}catch(e){}
  if(!forzar&&tipo==="apertura"&&now-Math.max(prev,ultimoAcc)<30*60*1000){ultimoAcc=now;try{localStorage.setItem(k,String(now))}catch(e){}return}
  ultimoAcc=now;try{localStorage.setItem(k,String(now))}catch(e){}
  try{await sb.from("accesos").insert({user_id:UID,tipo,dispositivo:dispositivo()})}catch(e){}}
let ocultoDesde=0;
document.addEventListener("visibilitychange",()=>{if(document.hidden){ocultoDesde=Date.now();try{localStorage.setItem("acc_ult_"+UID,String(Date.now()))}catch(e){}}
  else if(UID&&ocultoDesde&&Date.now()-ocultoDesde>30*60*1000){ocultoDesde=0;registrarAcceso("apertura",true)}});
window.__aprobar=async(uid,rol,nombre)=>{const{data,error}=await sb.rpc("aprobar_solicitud",{p_uid:uid,p_rol:rol,p_nombre:nombre||null});if(error)throw new Error(/permiso/i.test(error.message)?"No tenés permiso para aceptar con ese rol":error.message);return data};
window.__accesos={
  resumen:async()=>{const{data,error}=await sb.rpc("accesos_resumen");if(error)throw error;return data||[]},
  historial:async(uid,dias)=>{let q=sb.from("accesos").select("user_id,ts,tipo,dispositivo").order("ts",{ascending:false}).limit(500);
    if(uid)q=q.eq("user_id",uid);if(dias)q=q.gte("ts",new Date(Date.now()-dias*86400000).toISOString());const{data,error}=await q;if(error)throw error;return data||[]}};
let started=false;
sb.auth.onAuthStateChange((ev,session)=>{
  if(ev==="PASSWORD_RECOVERY"){const np=prompt("Nueva contraseña (mínimo 6 caracteres):");if(np)sb.auth.updateUser({password:np}).then(()=>alert("Contraseña actualizada"))}
  if(session&&!started){started=true;arrancar(session)}
  if(ev==="SIGNED_OUT"&&started)location.reload();
});
document.addEventListener("DOMContentLoaded",async()=>{const{data}=await sb.auth.getSession();if(!data.session&&!started)loginUI()});

/* ---------- app instalable (PWA) ---------- */
if("serviceWorker" in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("sw.js").catch(()=>{}));

window.__edge=async(nombre,body)=>{await listo;const{data,error}=await sb.functions.invoke(nombre,{body});
  if(error){let m=error.message;try{const j=await error.context?.json?.();if(j?.error)m=j.error}catch(e){}throw new Error(m)}if(data?.error)throw new Error(data.error);return data};
window.claude={use:async n=>{if(n==="desktop")return null;await listo;if(n==="db")return db;if(n==="user")return user;if(n==="assets")return MEMBER||ADMIN?assets:null;return null}};
})();
