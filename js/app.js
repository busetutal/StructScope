(function(){
  let lang=readyLanguages()[0];
  const examples=()=>lang.examples();
  const load=key=>{const e=examples()[key];$('code').value=e.src;$('input').value=JSON.stringify(e.input);};
  const applyLanguage=()=>{
    Engine.use(lang.runtime);
    $('codeLabel').textContent=`${lang.label} kodu`;
    $('code').setAttribute('aria-label',`${lang.label} kodu`);
    $('inputHint').innerHTML=lang.inputHint;
    $('langtag').textContent=readyLanguages().length>1?'Çok dilli':`Şu an: ${lang.label}`;
    const keys=Object.keys(examples());
    // Example gallery: cards grouped by category; the selected card is highlighted.
    const ex=examples();
    $('chips').innerHTML=keys.map((key,i)=>{const e=ex[key];return `<button class="chip gallery-card" data-example="${i}" aria-pressed="false"><span class="gc-top"><span class="gc-cat">${esc(e.cat||'')}</span><span class="gc-tag">${esc(e.tag||'')}</span></span><b>${esc(key)}</b><span class="gc-desc">${esc(e.desc||'')}</span></button>`;}).join('');
    const pick=i=>{load(keys[i]);$('chips').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.example===i)));};
    $('chips').querySelectorAll('button').forEach(b=>b.onclick=()=>pick(+b.dataset.example));
    pick(0);
  };
  // The language selector only appears once a second language is ready.
  if(readyLanguages().length>1) {
    $('langrow').hidden=false;
    $('lang').innerHTML=readyLanguages().map(l=>`<option value="${l.id}">${esc(l.label)}</option>`).join('');
    $('lang').onchange=()=>{lang=LANGUAGES[$('lang').value];applyLanguage();};
  }
  $('run').onclick=run;$('cancel').onclick=()=>{stopAnimation();Engine.cancel();};
  const mode=()=>{const custom=$('queries').value==='custom';$('scenario').disabled=custom;$('maxn').disabled=custom;};
  $('queries').onchange=mode;
  applyLanguage();
  if(location.hash.startsWith('#r=')) openShared(location.hash.slice(3)).catch(e=>{$('out').innerHTML=errorHTML(new Error('Paylaşılan rapor açılamadı: '+(e.message||e)));});
  if(location.protocol==='file:') {setStatus('Baslat.cmd dosyasını çalıştırıp açılan yerel adresi kullanın. Dosyaya doğrudan çift tıklama analiz motorunu yükleyemez.');$('run').disabled=true;}
})();
