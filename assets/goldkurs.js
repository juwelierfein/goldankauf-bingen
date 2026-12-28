(function(){
  var UNZE=31.1034768,lokal=/^(localhost|127\.)/.test(location.hostname);
  var URL_KURS=lokal?'/goldkurs/kurs.lokal.json':'https://raw.githubusercontent.com/juwelierfein/goldankauf-bingen/data/kurs.json';
  var $=function(s){return document.querySelector(s)};
  var eur=function(n){return n.toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2})+' €'};
  var daten=null,zeitraum=365;

  function zeigen(d){
    daten=d;
    document.querySelectorAll('[data-metall]').forEach(function(el){
      var u=d.unze[el.dataset.metall];
      var n={unze:1,kilo:1000/UNZE}[el.dataset.einheit]||1/UNZE;
      el.textContent=eur(u*n);
    });
    document.querySelectorAll('[data-fein]').forEach(function(el){el.textContent=eur(d.unze[el.dataset.von||'gold']/UNZE*el.dataset.fein/1000)});
    var alt=Date.now()-new Date(d.abruf)>864e5;
    $('#stand').textContent=(alt?'Letzter verfügbarer Kurs: ':'Stand: ')+new Date(d.stand).toLocaleString('de-DE',{timeZone:'Europe/Berlin',day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'})+' Uhr';
    $('#kurs-fehler').hidden=true;
    document.querySelectorAll('#verlauf,#kurven').forEach(function(el){el.hidden=false});
    zeichnen();
  }

  // Datenreihen: Liste aus [Zeit in ms, Wert]
  var NR={gold:1,silber:2,platin:3},TAG=864e5;
  function ms(t){return +new Date(t.length===7?t+'-15T12:00:00':t.length===10?t+'T12:00:00':t)}
  function jetzt(m){return [+new Date(daten.abruf),daten.unze[m]/UNZE]}
  function mitJetzt(p,m){var j=jetzt(m),t=daten.abruf.slice(0,10);return p.filter(function(x){return x[0]<ms(t)-TAG/2}).concat([j])}
  function reihe(m,z){
    var j=+new Date(daten.abruf);
    if(z==='24h'){var h=daten.heute.map(function(x){return [ms(x[0]),x[NR[m]]]});return h.length>5&&h[h.length-1][0]-h[0][0]>216e5?h:null}
    if(z==='seit')return daten.monat?mitJetzt(daten.monat[m].map(function(x){return [ms(x[0]),x[1]]}),m):null;
    var ab=j-z*TAG,p;
    if(m==='gold')p=daten.verlauf.map(function(x){return [ms(x[0]),x[1]]});
    else{
      p=Object.keys(daten.tage).map(function(t){return [ms(t),daten.tage[t][m]]});
      if(z>31){
        if(!daten.monat)return null;
        var erster=p.length?p[0][0]:j;
        p=daten.monat[m].map(function(x){return [ms(x[0]),x[1]]}).filter(function(x){return x[0]<erster}).concat(p);
        ab-=16*TAG;
      }else if(!p.length||j-p[0][0]<20*TAG)return null; // Aufzeichnung noch zu kurz
    }
    return mitJetzt(p.filter(function(x){return x[0]>=ab}),m);
  }
  function verhaeltnis(){
    if(!daten.monat)return null;
    var s={},ab=Date.now()-5*365*TAG;daten.monat.silber.forEach(function(x){s[x[0]]=x[1]});
    return daten.monat.gold.filter(function(x){return s[x[0]]&&ms(x[0])>=ab}).map(function(x){return [ms(x[0]),x[1]/s[x[0]]]}).concat([[+new Date(daten.abruf),daten.unze.gold/daten.unze.silber]]);
  }

  function diagramm(box,p,o){
    var W=box.clientWidth,H=o.hoehe,R=52,T=14,B=30;
    if(!W||p.length<2)return;
    var w=p.map(function(x){return x[1]}),n=p.length-1,t0=p[0][0],t1=p[n][0];
    var lo=Math.min.apply(0,w),hi=Math.max.apply(0,w),roh=(hi-lo||hi/50)/(H>300?4:3),z=Math.pow(10,Math.floor(Math.log10(roh)));
    var s=[1,2,5,10].map(function(f){return f*z}).filter(function(f){return f>=roh*.999})[0],nk=Math.max(0,-Math.floor(Math.log10(s)+1e-9));
    var i0=Math.floor(lo/s+1e-9),i1=Math.ceil(hi/s-1e-9);if(i1===i0)i1++;
    var y0=i0*s,y1=i1*s;
    var X=function(t){return 4+(t-t0)/(t1-t0)*(W-R-10)},Y=function(v){return T+(y1-v)/(y1-y0)*(H-T-B)};
    var wert=o.wert||eur,aus='',i;
    for(i=i0;i<=i1;i++){var y=Y(i*s);aus+='<line class="grid" x1="0" x2="'+(W-R)+'" y1="'+y+'" y2="'+y+'"/><text x="'+W+'" y="'+(y+5)+'" text-anchor="end">'+(i*s).toLocaleString('de-DE',{minimumFractionDigits:nk,maximumFractionDigits:nk})+(o.wert?'':' €')+'</text>'}
    var m=W<560?3:5,tage=(t1-t0)/TAG,f=tage<2?{hour:'2-digit',minute:'2-digit'}:tage<40?{day:'numeric',month:'short'}:tage<500?{month:'short',year:'2-digit'}:{year:'numeric'};
    for(i=0;i<m;i++){var t=t0+(t1-t0)*i/(m-1);aus+='<text x="'+X(t)+'" y="'+(H-6)+'" text-anchor="'+(i?i===m-1?'end':'middle':'start')+'">'+new Date(t).toLocaleString('de-DE',f)+'</text>'}
    var l=p.map(function(x){return X(x[0]).toFixed(1)+' '+Y(x[1]).toFixed(1)}).join('L');
    aus+='<path class="flaeche" d="M'+l+'L'+X(t1)+' '+Y(y0)+'L'+X(t0)+' '+Y(y0)+'z"/><path class="linie" d="M'+l+'"/>';
    aus+='<g class="zeiger"><line y1="'+T+'" y2="'+(H-B)+'"/></g><circle class="punkt" r="5" cx="'+X(t1)+'" cy="'+Y(w[n])+'"/>';
    var satz=o.name+': aktuell '+wert(w[n])+', tiefster Wert '+wert(lo)+', höchster Wert '+wert(hi);
    box.innerHTML='<svg width="'+W+'" height="'+H+'" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+satz+'">'+aus+'</svg><div class="tip" hidden></div>';
    var svg=box.firstChild,tip=box.lastChild,zg=svg.querySelector('.zeiger'),pk=svg.querySelector('.punkt');
    function weg(){tip.hidden=true;zg.classList.remove('an');pk.setAttribute('cx',X(t1));pk.setAttribute('cy',Y(w[n]))}
    function auf(e){
      var x=e.clientX-svg.getBoundingClientRect().left,k=0,best=1e9;
      p.forEach(function(q,i){var a=Math.abs(X(q[0])-x);if(a<best){best=a;k=i}});
      var cx=X(p[k][0]),monat=o.monate&&k<n&&new Date(p[k][0]).getDate()===15;
      zg.classList.add('an');zg.firstChild.setAttribute('x1',cx);zg.firstChild.setAttribute('x2',cx);
      pk.setAttribute('cx',cx);pk.setAttribute('cy',Y(w[k]));
      var wann=new Date(p[k][0]).toLocaleString('de-DE',tage<2?{weekday:'short',hour:'2-digit',minute:'2-digit'}:monat?{month:'long',year:'numeric'}:{day:'numeric',month:'long',year:'numeric'});
      tip.innerHTML='<b>'+wert(w[k])+'</b>'+(o.wert?'':' je Gramm')+'<small>'+(monat?'Durchschnitt ':'')+wann+'</small>';
      tip.hidden=false;
      tip.style.left=Math.max(0,Math.min(W-tip.offsetWidth,cx-tip.offsetWidth/2))+'px';
    }
    svg.addEventListener('pointermove',auf);svg.addEventListener('pointerdown',auf);svg.addEventListener('pointerleave',weg);
    return {lo:lo,hi:hi,diff:(w[n]/w[0]-1)*100};
  }
  var prozent=function(d){return (d<0?'−':'+')+Math.abs(d).toLocaleString('de-DE',{maximumFractionDigits:1})+' %'};
  var METALL={gold:'Gold',silber:'Silber',platin:'Platin'};

  function zeichnen(){
    if(!daten)return;
    var box=$('#chart'),vb=$('#verhaeltnis'),name={30:'im letzten Monat',365:'im letzten Jahr',1825:'in fünf Jahren'}[zeitraum];
    var e=box&&diagramm(box,reihe('gold',zeitraum),{hoehe:box.clientWidth<560?260:360,name:'Goldkurs '+name});
    if(e)$('#chart-satz').textContent='Goldkurs '+name+': '+prozent(e.diff)+'. Tiefster Wert '+eur(e.lo)+', höchster Wert '+eur(e.hi)+' je Gramm.';
    document.querySelectorAll('[data-reihe]').forEach(function(gruppe){
      var z=gruppe.dataset.reihe,n=+z||z,karten=gruppe.querySelectorAll('[data-kurve]');
      var daten3=Array.prototype.map.call(karten,function(k){return reihe(k.dataset.kurve,n)});
      gruppe.hidden=daten3.some(function(p){return !p||p.length<2});
      if(gruppe.hidden)return;
      karten.forEach(function(k,i){
        var m=k.dataset.kurve,r=diagramm(k.querySelector('.chart'),daten3[i],{hoehe:210,name:METALL[m]+', '+gruppe.querySelector('h3').textContent,monate:z==='seit'||(z==='365'&&m!=='gold')});
        if(r)k.querySelector('.plus').textContent=prozent(r.diff);
      });
    });
    if(!vb)return;
    var v=verhaeltnis();vb.hidden=!v;
    if(v)diagramm($('#verhaeltnis .chart'),v,{hoehe:300,name:'Gold-Silber-Verhältnis',monate:true,wert:function(x){return x.toLocaleString('de-DE',{maximumFractionDigits:1})}});
  }

  document.querySelectorAll('#zeitraum button').forEach(function(b){
    b.addEventListener('click',function(){
      zeitraum=+b.dataset.tage;
      document.querySelectorAll('#zeitraum button').forEach(function(c){c.setAttribute('aria-pressed',c===b)});
      zeichnen();
    });
  });
  var br=0;
  window.addEventListener('resize',function(){var w=document.documentElement.clientWidth;if(w!==br){br=w;zeichnen()}});

  function laden(){
    fetch(URL_KURS,{cache:'no-cache'}).then(function(r){if(!r.ok)throw r.status;return r.json()}).then(zeigen).catch(function(){
      if(!daten){$('#stand').textContent='';$('#kurs-fehler').hidden=false}
    });
  }
  laden();
  setInterval(function(){if(!document.hidden)laden()},3e5);
  document.addEventListener('visibilitychange',function(){if(!document.hidden)laden()});
})();
