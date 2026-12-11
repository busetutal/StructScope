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
    $('chips').innerHTML=keys.map((key,i)=>`<button class="chip" data-example="${i}">${esc(key)}</button>`).join('');
    $('chips').querySelectorAll('button').forEach(b=>b.onclick=()=>load(keys[+b.dataset.example]));
    load(keys[0]);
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
  if(location.protocol==='file:') {setStatus('Baslat.cmd dosyasını çalıştırıp açılan yerel adresi kullanın. Dosyaya doğrudan çift tıklama analiz motorunu yükleyemez.');$('run').disabled=true;}
})();
