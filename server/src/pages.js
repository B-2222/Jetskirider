// The two small pages the backend serves itself: a test page ("is this
// address blocked here?") and the pages the links in our emails open.
const shell = (title, body) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>${title}</title><link rel="icon" href="data:,">
<style>
:root{color-scheme:dark}*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px;background:#04121a;color:#e8f4f8;font:17px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{width:100%;max-width:430px;background:#0b2230;border:1px solid #1d4257;border-radius:14px;padding:26px}
h1{margin:0 0 6px;font-size:25px;letter-spacing:.01em}p{margin:0 0 14px;color:#a9c4cf}
ul{list-style:none;margin:0 0 16px;padding:0}li{display:flex;justify-content:space-between;gap:14px;padding:11px 0;border-top:1px solid #1d4257}
li b{font-weight:600;text-align:right}.ok b{color:#5fe0a0}.bad b{color:#ff8a73}
#sum{font-size:19px;font-weight:700;color:#e8f4f8;margin:0}#sum.ok{color:#5fe0a0}#sum.bad{color:#ff8a73}
label{display:block;margin:0 0 14px;color:#a9c4cf;font-size:15px}
input{display:block;width:100%;margin-top:5px;padding:12px;border-radius:9px;border:1px solid #2c5b74;background:#04121a;color:#e8f4f8;font:inherit}
button{width:100%;padding:13px;border:0;border-radius:9px;background:#ffc531;color:#04121a;font:inherit;font-weight:700;cursor:pointer}
button:disabled{opacity:.5}input:focus-visible,button:focus-visible{outline:3px solid #8fd8ff;outline-offset:2px}
</style></head><body><main>${body}</main></body></html>`;

export const testPage = () => shell('Jetski Rider connection test', `
<h1>Jetski Rider connection test</h1>
<p>Checks that this network lets the game's server through. It takes about 10 seconds.</p>
<ul>
<li class="ok"><span>This page opened</span><b>Yes</b></li>
<li id="a"><span>Accounts and saves</span><b>Checking…</b></li>
<li id="b"><span>Online lobbies</span><b>Checking…</b></li>
<li id="c"><span>Lobbies stay connected</span><b>Waiting…</b></li>
</ul>
<p id="sum" role="status">Testing…</p>
<script>
const set=(id,ok,t)=>{const e=document.getElementById(id);e.className=ok?'ok':'bad';e.querySelector('b').textContent=t};
const done=(ok,t)=>{const s=document.getElementById('sum');s.className=ok?'ok':'bad';s.textContent=t};
(async()=>{
  let api=false;
  try{const t=performance.now();const r=await fetch('/ping',{cache:'no-store'});const j=await r.json();api=j.ok===true;set('a',api,api?'Works · '+Math.round(performance.now()-t)+' ms':'Blocked')}catch(e){set('a',false,'Blocked')}
  const k=Array.from(crypto.getRandomValues(new Uint8Array(24)),b=>'abcdefghijklmnopqrstuvwxyz012345'[b%32]).join('');
  let got=0,sum=0,hello=false,over=false;
  const end=(ok)=>{if(over)return;over=true;
    set('c',ok,ok?'Works · '+Math.round(sum/got)+' ms':'Blocked');
    done(ok&&api,ok&&api?'All good. The game will work on this network.':api?'Lobbies are blocked here. Solo riding and saving would still work.':'This network is blocking the game server.');
    try{ws.close()}catch(e){}};
  let ws;
  try{ws=new WebSocket(location.origin.replace(/^http/,'ws')+'/room/test?k='+k)}catch(e){set('b',false,'Blocked');return end(false)}
  ws.onmessage=(e)=>{
    if(e.data[0]==='H'){hello=true;set('b',true,'Works');document.querySelector('#c b').textContent='Checking…';
      let n=0;const iv=setInterval(()=>{if(over||n++>=32)return clearInterval(iv);ws.send('T'+performance.now().toFixed(1))},250);
      setTimeout(()=>end(got>=24),10000)}
    if(e.data[0]==='T'){got++;sum+=performance.now()-parseFloat(e.data.slice(1))}};
  ws.onclose=()=>{if(!hello)set('b',false,'Blocked');end(false)};
  setTimeout(()=>{if(!hello){set('b',false,'Blocked');end(false)}},9000);
})();
</script>`);

export const resetPage = () => shell('Set a new password · Jetski Rider', `
<h1>Set a new password</h1>
<p id="sum">Type a new password for your Jetski Rider account.</p>
<form id="f"><label>New password<input id="p" type="password" autocomplete="new-password" minlength="6" maxlength="100" required placeholder="At least 6 characters"></label>
<button id="b">SAVE PASSWORD</button></form>
<script>
const tok=location.hash.slice(1);history.replaceState(null,'',location.pathname);
const s=document.getElementById('sum'),f=document.getElementById('f'),b=document.getElementById('b');
const say=(t,c)=>{s.textContent=t;s.className=c||''};
if(!tok){f.hidden=true;say('This link is not complete. Open it from the email again.','bad')}
f.addEventListener('submit',async(e)=>{e.preventDefault();const p=document.getElementById('p').value;
  if(p.length<6)return say('Use at least 6 characters.','bad');
  b.disabled=true;say('Saving…');
  try{const r=await fetch('/auth/reset',{method:'POST',body:JSON.stringify({token:tok,pass:p})});const j=await r.json();
    if(j.ok){f.hidden=true;say('Done. Go back to the game and log in with your new password.','ok')}
    else{say(j.e==='used'?'This link has expired or was already used. Ask for a new one in the game.':j.e==='auth/too-many-requests'?'Too many tries. Wait a few minutes and try again.':'That did not work. Try again.','bad');b.disabled=j.e==='used'}
  }catch(e){say('Could not reach the server. Check your connection.','bad');b.disabled=false}});
</script>`);

export const backupPage = () => shell('Backup email · Jetski Rider', `
<h1>Backup email</h1>
<p id="sum" style="margin-bottom:16px">Use this email as the backup for your Jetski Rider account? If you forget your password, the link to set a new one comes here too.</p>
<button id="b">YES, USE THIS EMAIL</button>
<script>
const tok=location.hash.slice(1);history.replaceState(null,'',location.pathname);
const s=document.getElementById('sum'),b=document.getElementById('b');
const say=(t,c)=>{s.textContent=t;s.className=c||''};
if(!tok){b.hidden=true;say('This link is not complete. Open it from the email again.','bad')}
b.addEventListener('click',async()=>{b.disabled=true;say('Saving…');
  try{const r=await fetch('/auth/backup-ok',{method:'POST',body:JSON.stringify({token:tok})});const j=await r.json();
    if(j.ok){b.hidden=true;say('Done. This is now your backup email.','ok')}
    else{say(j.e==='used'?'This link has expired or was already used. You can add the email again in the game.':'That did not work. Try again in a few minutes.','bad');b.disabled=j.e==='used'}
  }catch(e){say('Could not reach the server. Check your connection.','bad');b.disabled=false}});
</script>`);
