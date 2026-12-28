import type { Env } from "./env";
import { SCOREBOARD_HTML } from "./scoreboard";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The page sets one inline script and one inline style, so the policy allows them by a per-response nonce. */
export function pageResponse(env: Env, headOnly: boolean): Response {
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
  const html = renderPage(env, nonce);
  return new Response(headOnly ? null : html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      "content-security-policy": [
        "default-src 'none'",
        `script-src 'nonce-${nonce}' https://challenges.cloudflare.com`,
        `style-src 'nonce-${nonce}'`,
        "img-src 'self' blob: data:",
        "font-src 'self'",
        "connect-src 'self'",
        "frame-src https://challenges.cloudflare.com",
        "base-uri 'none'",
        "form-action 'none'",
      ].join("; "),
    },
  });
}

export function renderPage(env: Env, nonce: string): string {
  const link = (url: string | undefined, text: string) => (url ? `<a href="${esc(url)}" rel="noopener">${text}</a>` : "");
  const config = JSON.stringify({ sitekey: env.TURNSTILE_SITEKEY ?? "", limit: 500 }).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Menu photo to price list</title>
<meta name="description" content="Turn a photo of a warung menu into Cheap Eats price-list lines. A second read checks every price.">
<style nonce="${nonce}">${STYLE}</style>
</head>
<body>
<header class="head"><div class="in">
<p class="kicker">Cheap Eats Bali · free reader</p>
<h1>Menu photo to price list</h1>
<p class="lede">Take or choose a photo of a menu board. A free vision model reads it, and a second, different model lists only the prices it sees. A price is ticked only when both reads agree; the rest are marked <em>check this</em>.</p>
</div></header>
<main class="in">
<section aria-labelledby="try">
<h2 id="try">Try it</h2>
<p class="note">Photos are shrunk in your browser to 1024 px and sent for one read. Nothing is stored: not the photo, not the text.</p>
<div class="row">
<input id="file" type="file" accept="image/*">
<label class="btn" for="file">Take or choose a photo</label>
<button id="turn" type="button" class="btn ghost" disabled>Turn 90°</button>
<button id="read" type="button" class="btn primary" disabled>Read this photo</button>
</div>
<div id="ts" aria-label="Human check"></div>
<p id="status" role="status" aria-live="polite"></p>
<div id="preview" hidden><canvas id="canvas" aria-label="Your photo, as it will be read"></canvas></div>
<div id="result" hidden>
<h3>Price list lines</h3>
<p id="meta" class="note"></p>
<p id="trunc" class="warn" hidden>The read hit its length limit, so the list ends early: the lines shown are real, the ones after them are missing.</p>
<ul id="lines" class="lines"></ul>
<p id="band" class="note"></p>
<p id="count" class="count"></p>
<button id="copy" type="button" class="btn primary">Copy as Cheap Eats price list</button>
<p id="copied" role="status" aria-live="polite"></p>
</div>
</section>
<section aria-labelledby="board">
<h2 id="board">Scoreboard</h2>
<div class="board">${SCOREBOARD_HTML}</div>
</section>
<section aria-labelledby="how">
<h2 id="how">How it works, methods and limits</h2>
<ul>
<li>The first model returns each item with its price exactly as written. Sideways text comes back as a turn hint; the page turns the photo once and reads again.</li>
<li>The second model lists only the prices it sees. A line is ticked only when its rupiah value is in that list. Prices a single read saw are shown unticked, marked check this.</li>
<li>The price list is capped at 500 characters, Cheap Eats' limit. The suggested band comes from the median food price.</li>
<li>Free daily limits apply: 5 photos for each visitor, and a shared daily limit for the public page. When the free allowance is used up the reader rests until 8:00 AM Bali time.</li>
<li>The test set is 20 Wikimedia Commons photos with hand-read labels: 9 menu photos (7 menus, 2 of them also turned a quarter) and 11 that are not menus. They come from Java and Sumatra, not Bali. The scores are this set's measurements, not a benchmark.</li>
</ul>
</section>
</main>
<footer class="foot"><div class="in">
<p>${[link(env.CHEAP_EATS_URL, "Cheap Eats Bali"), link(env.REPO_URL, "Source code on GitHub"), '<a href="#credits">Photo credits</a>'].filter(Boolean).join(" · ")}</p>
</div></footer>
<script type="application/json" id="config">${config}</script>
<script nonce="${nonce}" src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" async defer></script>
<script nonce="${nonce}">${SCRIPT}</script>
</body>
</html>`;
}

const STYLE = `
@font-face{font-family:"Familjen Grotesk";src:url(/fonts/FamiljenGrotesk.woff2) format("woff2");font-weight:400 700;font-display:swap}
@font-face{font-family:"Fragment Mono";src:url(/fonts/FragmentMono.woff2) format("woff2");font-weight:400;font-display:swap}
:root{--bg:oklch(.985 .004 95);--ink:oklch(.19 .012 50);--mute:oklch(.45 .012 50);--line:oklch(.86 .008 70);--hi:oklch(.62 .2 36);--ok:oklch(.42 .12 150);--warn:oklch(.45 .11 70);--bad:oklch(.45 .17 28);--mono:"Fragment Mono",ui-monospace,monospace;color-scheme:light}
*,*::before,*::after{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font-family:"Familjen Grotesk",system-ui,sans-serif;font-size:17px;line-height:1.5;overflow-wrap:anywhere}
a{color:inherit}:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
.in{max-width:1000px;margin:0 auto;padding:0 40px}
.head{background:var(--hi);color:oklch(.16 .02 40);padding:56px 0 40px}
h1{font-weight:700;letter-spacing:-.02em;line-height:1;font-size:64px;margin:0;text-wrap:balance}
h2{font-size:28px;font-weight:700;letter-spacing:-.01em;margin:0 0 14px;padding-top:44px}
h3{font-size:16px;font-weight:650;margin:22px 0 6px}
p{margin:0 0 .6rem}.kicker{font:12.5px/1.4 var(--mono);text-transform:uppercase;margin-bottom:14px}.lede{font-size:19px;max-width:36em;margin:18px 0 0}.note{color:var(--mute);font-size:15px}
.row{display:flex;flex-wrap:wrap;gap:10px;margin:14px 0}
input[type=file]{position:absolute;opacity:0;width:1px;height:1px}
.btn{display:inline-block;font:inherit;font-size:15px;padding:10px 16px;border:1px solid var(--ink);border-radius:6px;background:var(--bg);color:var(--ink);cursor:pointer}
.btn.primary{background:var(--ink);color:var(--bg);font-weight:650}.btn.ghost{border-color:var(--line)}
.btn:disabled,.btn.off{opacity:.45;cursor:not-allowed}#file:focus-visible+label{outline:2px solid var(--ink);outline-offset:2px}
#status,#copied{min-height:1.5rem;margin:.4rem 0}#status.error,#copied.error{color:var(--bad)}
#preview canvas{max-width:100%;height:auto;border:1px solid var(--ink);border-radius:6px;margin:.6rem 0}
.lines{list-style:none;padding:0;margin:.6rem 0}.lines li{display:flex;gap:10px;align-items:flex-start;padding:10px 0;border-bottom:1px solid var(--line)}
.lines input{margin-top:.35rem;width:1.1rem;height:1.1rem;flex:none;accent-color:var(--ink)}.lines label{flex:1;min-width:0}
.price{font-weight:700;margin-left:.5rem}.tag{display:block;font:12px/1.4 var(--mono);margin-top:2px}
.tag.ok{color:var(--ok)}.tag.check{color:var(--warn)}.tag.none{color:var(--mute)}
.warn{color:var(--warn)}.count{font:13px/1.4 var(--mono)}.count.over{color:var(--bad);font-weight:700}
.scroll{overflow-x:auto;margin:.5rem 0;border:1px solid var(--ink);border-radius:6px}
table{border-collapse:collapse;font-size:14px;min-width:100%}th,td{padding:8px 12px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top;overflow-wrap:normal}
thead th{font:12px/1.2 var(--mono);font-weight:400;color:var(--mute);white-space:nowrap;border-bottom:1px solid var(--ink)}tbody th{font-weight:500}
code{font-family:var(--mono);font-size:.9em}
.foot{margin-top:56px;padding:32px 0;background:var(--ink);color:oklch(.97 .005 90);font-size:15px}.foot p{margin:0}
@media (max-width:600px){.in{padding:0 18px}.head{padding:36px 0 26px}h1{font-size:38px}.lede{font-size:16px}h2{font-size:24px}.btn{flex:1 1 100%;text-align:center}}
`;

// Plain JavaScript in a string: no template literals, so the TypeScript string stays free of escapes.
const SCRIPT = `
(function(){
var cfg=JSON.parse(document.getElementById('config').textContent);
var $=function(id){return document.getElementById(id)};
var file=null,bitmap=null,turn=0,pending=null,busy=false;
var BANDS=['under Rp 20.000','Rp 20.000 to 49.999','Rp 50.000 to 99.999','Rp 100.000 and over'];
function lock(on){busy=on;$('file').disabled=on;$('turn').disabled=on||!bitmap;$('read').disabled=on||!bitmap;document.querySelector('label[for=file]').classList.toggle('off',on)}
function say(t,err,id){var s=$(id||'status');s.textContent=t;s.className=err?'error':''}
function token(){
  return new Promise(function(res,rej){
    if(!window.turnstile||!cfg.sitekey){rej(new Error('The human check did not load. Reload the page.'));return}
    pending={res:res,rej:rej};
    try{ if(token.id===undefined){token.id=turnstile.render('#ts',{sitekey:cfg.sitekey,appearance:'interaction-only',callback:function(t){var p=pending;pending=null;if(p)p.res(t)},'error-callback':function(){var p=pending;pending=null;if(p)p.rej(new Error('The human check failed. Reload the page.'))}})}else{turnstile.reset(token.id)} }catch(e){pending=null;rej(e)}
  });
}
function draw(){
  var long=1024,w=bitmap.width,h=bitmap.height,k=Math.min(1,long/Math.max(w,h));
  var cw=Math.round(w*k),ch=Math.round(h*k),q=(turn/90)%2===1;
  var c=$('canvas');c.width=q?ch:cw;c.height=q?cw:ch;
  var x=c.getContext('2d');x.save();x.translate(c.width/2,c.height/2);x.rotate(turn*Math.PI/180);x.drawImage(bitmap,-cw/2,-ch/2,cw,ch);x.restore();
  $('preview').hidden=false;
}
function jpeg(){
  var c=$('canvas');
  return new Promise(function(res,rej){
    (function attempt(q){c.toBlob(function(b){
      if(!b){rej(new Error('This browser could not make a JPEG.'));return}
      if(b.size>1400000&&q>0.4){attempt(q-0.15);return}
      res(b);
    },'image/jpeg',q)})(0.85);
  });
}
$('file').addEventListener('change',function(){
  file=this.files&&this.files[0];if(!file)return;
  $('result').hidden=true;turn=0;say('Loading the photo...');
  var done=function(b){bitmap=b;draw();$('turn').disabled=false;$('read').disabled=false;say('Turn the photo until the text is upright, then read it.')};
  var fail=function(){say('This file could not be opened as a photo.',true)};
  if(window.createImageBitmap){createImageBitmap(file,{imageOrientation:'from-image'}).then(done,fail)}
  else{var im=new Image();im.onload=function(){done(im)};im.onerror=fail;im.src=URL.createObjectURL(file)}
});
$('turn').addEventListener('click',function(){turn=(turn+90)%360;draw()});
function call(blob,retry){
  return token().then(function(t){
    var h={'content-type':'image/jpeg','x-turnstile-token':t};if(retry)h['x-retry']='1';
    return fetch('/api/read',{method:'POST',headers:h,body:blob});
  }).then(function(r){return r.json().catch(function(){return {}}).then(function(b){return {ok:r.ok,status:r.status,body:b}})});
}
function problem(r){
  var b=r.body||{};
  if(b.message)return b.message;
  if(r.status===401)return 'The human check did not pass. Reload the page and try again.';
  if(r.status===413)return 'That photo is too large to send.';
  return 'The reader could not read this photo. Try again.';
}
$('read').addEventListener('click',function(){
  if(busy||!bitmap)return;lock(true);$('result').hidden=true;say('Reading... this takes about 15 seconds.');
  jpeg().then(function(b){return call(b,false)}).then(function(r){
    if(r.ok&&r.body.is_menu&&r.body.turn){
      turn=(turn+r.body.turn)%360;draw();say('The text looked sideways. Turning the photo and reading again...');
      return jpeg().then(function(b){return call(b,true)});
    }
    return r;
  }).then(function(r){
    if(!r.ok){say(problem(r),true);return}
    if(!r.body.is_menu){say('This does not look like a menu. Try a photo of the whole menu board.',true);return}
    if(r.body.turn){say('The text still looks sideways. Use Turn 90° until it is upright, then read again.',true);return}
    show(r.body);say('');
  }).catch(function(e){say(e&&e.message?e.message:'Something went wrong. Try again.',true)})
  .then(function(){lock(false)});
});
function show(b){
  var ul=$('lines');ul.textContent='';
  b.lines.forEach(function(l,i){
    var li=document.createElement('li'),cb=document.createElement('input'),lab=document.createElement('label'),tag=document.createElement('span');
    cb.type='checkbox';cb.id='l'+i;cb.checked=!!l.ticked;cb.dataset.text=l.text;cb.addEventListener('change',count);
    lab.htmlFor=cb.id;lab.appendChild(document.createTextNode(l.item));
    if(l.price){var p=document.createElement('span');p.className='price';p.textContent=l.price;lab.appendChild(p)}
    tag.className='tag '+(l.status==='confirmed'?'ok':l.status==='unconfirmed'?'check':'none');
    tag.textContent=l.status==='confirmed'?'both reads agree':l.status==='unconfirmed'?'check this: only one read saw it':'no price written';
    lab.appendChild(tag);li.appendChild(cb);li.appendChild(lab);ul.appendChild(li);
  });
  $('meta').textContent=b.lines.length+' lines · '+b.seconds+' s · '+b.units+' free units';
  $('trunc').hidden=!b.truncated;
  $('band').textContent=b.band?'Suggested price band: '+b.band+' of 4 ('+BANDS[b.band-1]+'), from the median food price.':'No suggested band: no food prices were read.';
  $('result').hidden=false;count();
}
function chosen(){return Array.prototype.filter.call($('lines').querySelectorAll('input'),function(c){return c.checked}).map(function(c){return c.dataset.text}).join('\\n')}
function count(){
  var n=chosen().length,el=$('count'),over=n>cfg.limit;
  el.textContent=n+' of '+cfg.limit+' characters'+(over?': too long for Cheap Eats. Untick some lines.':'');
  say('',false,'copied');el.className='count'+(over?' over':'');$('copy').disabled=over||n===0;
}
$('copy').addEventListener('click',function(){
  var t=chosen();
  var ok=function(){say('Copied. Paste it into the price list in Cheap Eats.',false,'copied')};
  if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(t).then(ok,function(){say('Copy failed. Select the lines and copy them yourself.',true,'copied')})}
  else say('Copy is not available in this browser.',true,'copied');
});
})();
`;
