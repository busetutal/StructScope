let animationController=null;
function stopAnimation() { if(animationController)animationController.stop();animationController=null; }
function playAnim(f) {
  stopAnimation();
  const traces=S.res[f.id].trace,root=document.getElementById('anim-'+f.id);
  root.innerHTML=`<h3>Gerçek satır izi · özel girdinle</h3><p class="mut">Vurgulanan satır çalışmadan önceki değişkenler gösterilir. Dönüş olayında son durum gösterilir. Satır sayısı CPU işlemi sayısı değildir. Paneller aynı sıra numarasındaki olayları gösterir; anlamsal olarak eşzamanlı değildir.</p><div class="row2"><button class="ghost" data-control="play">Oynat</button><button class="ghost" data-control="prev">← Önceki</button><button class="ghost" data-control="next">Sonraki →</button><button class="ghost" data-control="reset">Başa dön</button><label>Hız <select data-control="speed"><option value="900">Yavaş</option><option value="450" selected>Normal</option><option value="120">Hızlı</option></select></label><span class="mut" data-control="position"></span></div><input type="range" min="0" value="0" data-control="seek" aria-label="Animasyon adımı"><div class="cols trace-panels"><div data-panel="original"></div><div data-panel="alternative"></div></div>`;
  const q=k=>root.querySelector('[data-control="'+k+'"]');
  const max=Math.max(traces.original.events.length,traces.alternative.events.length);
  let index=0,timer=null;
  q('seek').max=Math.max(0,max-1);
  const pause=()=>{clearInterval(timer);timer=null;q('play').textContent='Oynat';};
  const draw=()=>{
    q('position').textContent=`Olay ${max?index+1:0} / ${max}`;q('seek').value=index;
    for(const key of ['original','alternative']) {
      const t=traces[key],e=t.events[Math.min(index,t.events.length-1)];
      const panel=root.querySelector('[data-panel="'+key+'"]');
      const src=key==='original'?S.src:f.altSrc;
      panel.innerHTML=`<p class="ctitle ${key==='original'?'o':'a'}">${key==='original'?'Orijinal':'Alternatif'} · ${e?`satır ${e.line} / ${esc(e.event)}`:'Olay yok'}</p>${codeBlock(src)}<div class="state-grid">${e?Object.entries(e.state).map(([name,v])=>`<div class="variable"><b>${esc(name)}</b> <span class="mut">${esc(v.type)}${v.size!=null?' · '+v.size+' eleman':''}</span>${v.values?'<div class="cells">'+v.values.map(x=>'<span class="value-cell">'+esc(x)+'</span>').join('')+(v.size>16?'<span>…</span>':'')+'</div>':'<p>'+esc(v.text)+'</p>'}</div>`).join(''):''}</div>${e?.event==='return'?'<p class="msg">Dönüş: '+esc(e.value)+'</p>':''}${t.truncated?'<p class="mut">İz 160 olayda sınırlandı.</p>':''}${t.error?'<p class="msg err">'+esc(t.error)+'</p>':''}`;
      panel.querySelector(`[data-line="${e?.line}"]`)?.classList.add('current-line');
    }
  };
  const next=()=>{if(index>=max-1){pause();return;}index++;draw();};
  const play=()=>{if(timer){pause();return;}if(index>=max-1)index=0;draw();q('play').textContent='Duraklat';timer=setInterval(next,+q('speed').value);};
  q('play').onclick=play;q('next').onclick=()=>{pause();next();};q('prev').onclick=()=>{pause();index=Math.max(0,index-1);draw();};
  q('reset').onclick=()=>{pause();index=0;draw();};q('seek').oninput=()=>{pause();index=+q('seek').value;draw();};
  q('speed').onchange=()=>{if(timer){pause();play();}};
  animationController={stop:pause};draw();root.scrollIntoView({behavior:'smooth',block:'nearest'});
}
