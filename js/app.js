(function(){
  let lang=readyLanguages()[0];
  let set='examples';
  const collections=()=>{const c=[['examples','Kalıp örnekleri',lang.examples()]];const p=lang.problems?.()||{};if(Object.keys(p).length)c.push(['problems','Problem seti',p]);return c;};
  const current=()=>(collections().find(c=>c[0]===set)||collections()[0])[2];
  const load=key=>{const e=current()[key];$('code').value=e.src;$('input').value=JSON.stringify(e.input);
    const pb=$('problem');pb.hidden=!e.statement;
    if(e.statement) pb.innerHTML=`<span class="gc-cat">${esc(e.level||'')}</span> <b>${esc(key)}</b><p>${esc(e.statement)}</p><p class="mut">Aşağıdaki ilk çözüm çalışıyor ama yavaş. "Analiz et ve ölç" ile darboğazı bul, daha hızlı sürümün aynı sonucu verdiğini gör.</p>`;};
  const renderGallery=()=>{
    const cols=collections();
    $('galtabs').hidden=cols.length<2;
    $('galtabs').innerHTML=cols.map(([id,label])=>`<button class="tab" role="tab" data-set="${id}" aria-selected="${id===set}">${esc(label)}</button>`).join('');
    $('galtabs').querySelectorAll('.tab').forEach(b=>b.onclick=()=>{set=b.dataset.set;renderGallery();});
    const ex=current(),keys=Object.keys(ex);
    // Example gallery: cards grouped by category; the selected card is highlighted.
    $('chips').innerHTML=keys.map((key,i)=>{const e=ex[key];return `<button class="chip gallery-card" data-example="${i}" aria-pressed="false"><span class="gc-top"><span class="gc-cat">${esc(e.cat||e.level||'')}</span><span class="gc-tag">${esc(e.tag||'')}</span></span><b>${esc(key)}</b><span class="gc-desc">${esc(e.desc||e.statement||'')}</span></button>`;}).join('');
    const pick=i=>{load(keys[i]);$('chips').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.example===i)));};
    $('chips').querySelectorAll('button').forEach(b=>b.onclick=()=>pick(+b.dataset.example));
    pick(0);
  };
  const applyLanguage=()=>{
    Engine.use(lang.runtime); window.currentRuntime=lang.runtime;
    $('codeLabel').textContent=`${lang.label} kodu`;
    $('code').setAttribute('aria-label',`${lang.label} kodu`);
    $('inputHint').innerHTML=lang.inputHint;
    if(!applyLanguage.defaults) applyLanguage.defaults={hint:$('modeHint').textContent,run:$('run').textContent,note:$('runnote').textContent};
    const d=applyLanguage.defaults;
    $('runopts').hidden=!!lang.staticOnly;
    $('modeHint').textContent=lang.modeHint||d.hint;
    $('run').textContent=lang.staticOnly?'Analiz et →':d.run;
    $('runnote').textContent=lang.staticOnly?'Kod çalıştırılmaz · Acorn ile ayrıştırılır':d.note;
    $('code').placeholder=lang.staticOnly?'JavaScript kodunu buraya yapıştır…':'';
    $('out').innerHTML='';
    $('langtag').textContent=readyLanguages().length>1?'Çok dilli':`Şu an: ${lang.label}`;
    set='examples';
    renderGallery();
  };
  // The language selector only appears once a second language is ready.
  if(readyLanguages().length>1) {
    $('langrow').hidden=false;
    $('lang').innerHTML=readyLanguages().map(l=>`<option value="${l.id}">${esc(l.label)}</option>`).join('');
    $('lang').onchange=()=>{lang=LANGUAGES[$('lang').value];applyLanguage();};
  }
  // Used by shared links to switch to the report's language before showing it.
  window.setLanguage=id=>{if(!LANGUAGES[id]||lang.id===id||$('langrow').hidden)return;lang=LANGUAGES[id];$('lang').value=id;applyLanguage();};
  $('run').onclick=run;$('cancel').onclick=()=>{stopAnimation();Engine.cancel();};
  const mode=()=>{const custom=$('queries').value==='custom';$('scenario').disabled=custom;$('maxn').disabled=custom;};
  $('queries').onchange=mode;
  applyLanguage();
  if(location.hash.startsWith('#r=')) openShared(location.hash.slice(3)).catch(e=>{$('out').innerHTML=errorHTML(new Error('Paylaşılan rapor açılamadı: '+(e.message||e)));});
  if(location.protocol==='file:') {setStatus('Baslat.cmd dosyasını çalıştırıp açılan yerel adresi kullanın. Dosyaya doğrudan çift tıklama analiz motorunu yükleyemez.');$('run').disabled=true;}
})();
