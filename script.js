
    // ---- Collapsing header ----
(function(){
  const hdr=document.getElementById('hdr'),bg=document.getElementById('hdrBg'),logo=document.getElementById('logo'),title=document.getElementById('title'),stage=document.getElementById('stage');
  const L=72, lerp=(a,b,t)=>a+(b-a)*t; let tw=0, ticking=false;
  function render(){
    ticking=false;
    const p=Math.min(1,Math.max(0,window.scrollY/90)), W=stage.clientWidth;
    const inset=parseFloat(getComputedStyle(hdr).paddingTop)||0;
    hdr.style.height=(lerp(168,64,p)+inset)+'px';
    bg.style.opacity=p;
    const ts=lerp(1,.85,p), ls=lerp(1,.5,p);
    const tx1=(W-tw)/2, lx1=(W-L)/2;
    const total=L*.5+10+tw*.85, sx=(W-total)/2;
    logo.style.transform=`translate(${lerp(lx1,sx,p)}px,${lerp(24,(64-L*.5)/2,p)}px) scale(${ls})`;
    title.style.transform=`translate(${lerp(tx1,sx+L*.5+10,p)}px,${lerp(104,(64-28*.85)/2,p)}px) scale(${ts})`;
  }
  const req=()=>{ if(!ticking){ticking=true;requestAnimationFrame(render);} };
  addEventListener('scroll',req,{passive:true});
  addEventListener('resize',()=>{tw=title.offsetWidth;req();});
  tw=title.offsetWidth; render();
})();

// ---- Bottom nav ----
document.querySelectorAll('.nav-item').forEach(b=>b.addEventListener('click',()=>{
  document.querySelectorAll('.nav-item').forEach(x=>x.classList.toggle('on',x===b));
  document.querySelectorAll('.view').forEach(v=>v.classList.toggle('on',v.id===b.dataset.v));
}));

// ---- Central progress popover ----
const pgPop=document.getElementById('pgPop'),bar=document.getElementById('pgBar'),glow=document.getElementById('pgGlow');
function fitBar(){ const s=Math.max(24,Math.min(48,Math.floor((bar.clientWidth-8)/6))); glow.style.setProperty('--ldr-size',s+'px'); }
function setProgress(done,total){ const f=total>0?Math.min(1,Math.max(0,done/total)):0; glow.style.setProperty('--p',f.toFixed(4)); bar.setAttribute('aria-valuenow',String(Math.round(f*100))); document.getElementById('pgPct').textContent=Math.round(f*100)+'%'; }
function resetProgress(){ glow.classList.remove('done'); fitBar(); glow.style.transition='none'; setProgress(0,1); void glow.offsetWidth; glow.style.transition=''; }
function finishProgress(){ glow.classList.add('done'); }
function pgOpen(t,d){ document.getElementById('pgTitle').textContent=t; document.getElementById('pgDetail').textContent=d||''; pgPop.classList.add('show'); resetProgress(); }
function pgSet(done,total,d){ setProgress(done,total); if(d) document.getElementById('pgDetail').textContent=d; }
function pgDone(d){ setProgress(1,1); if(d) document.getElementById('pgDetail').textContent=d; finishProgress(); setTimeout(pgClose,650); }
function pgClose(){ pgPop.classList.remove('show'); }
  