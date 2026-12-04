(function(){
  const load=key=>{const e=EXAMPLES[key];$('code').value=e.src;$('input').value=JSON.stringify(e.input);};
  $('chips').innerHTML=Object.keys(EXAMPLES).map((key,i)=>`<button class="chip" data-example="${i}">${esc(key)}</button>`).join('');
  $('chips').querySelectorAll('button').forEach(b=>b.onclick=()=>load(Object.keys(EXAMPLES)[+b.dataset.example]));
  $('run').onclick=run;$('cancel').onclick=()=>{stopAnimation();Engine.cancel();};
  const mode=()=>{const custom=$('queries').value==='custom';$('scenario').disabled=custom;$('maxn').disabled=custom;};
  $('queries').onchange=mode;
  load(Object.keys(EXAMPLES)[0]);
  if(location.protocol==='file:') {setStatus('Baslat.cmd dosyasını çalıştırıp açılan yerel adresi kullanın. Dosyaya doğrudan çift tıklama Python dosyasını yükleyemez.');$('run').disabled=true;}
})();
