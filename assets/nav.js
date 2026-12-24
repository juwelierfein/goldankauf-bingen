(function(){
  var b=document.querySelector('.burger'),h=document.querySelector('header.site');
  if(!b||!h)return;
  function set(o){h.classList.toggle('open',o);b.setAttribute('aria-expanded',o);b.setAttribute('aria-label',o?'Menü schließen':'Menü öffnen')}
  b.addEventListener('click',function(){set(!h.classList.contains('open'))});
  h.querySelector('nav').addEventListener('click',function(e){if(e.target.closest('a'))set(false)});
  document.addEventListener('click',function(e){if(!h.contains(e.target))set(false)});
  document.addEventListener('keydown',function(e){if(e.key==='Escape'&&h.classList.contains('open')){set(false);b.focus()}});
})();
