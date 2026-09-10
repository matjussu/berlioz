/* BERLIOZ — vue Document : lecture (remarques → agent, diff) et édition (sauvegarde, garde, conflit). Maquette avec simulation d'agent. */
(function(){
var FILES={
 'design-system.md':{meta:'MD<i>·</i>12 Ko<i>·</i>hier 18h40',editable:true,src:
"---\ntitle: Design System\nversion: 1.0\nstatut: validé\n---\n# Design System\n\nBerlioz est une **console industrielle**, pas un dashboard SaaS. Références : signalétique d'usine, Swiss brutalism, culture terminal, pixel-art 8-bit.\n\n## Philosophie\n\nTrois principes non négociables :\n\n1. **Tricolore strict** pour le chrome UI : orange sécurité, encre, papier.\n2. **Le ciel est une fenêtre**, pas un composant. Seul le fond du tableau de bord a droit à la polychromie.\n3. **Minimalisme fonctionnel.** Si un élément se comprend en le regardant vivre, on ne l'explique pas.\n\n## Couleurs\n\n| Token | Valeur | Usage |\n|---|---|---|\n| `--paper` | `#ECECE8` | Fond général |\n| `--paper-2` | `#F5F5F2` | Cartes, zones surélevées |\n| `--ink` | `#171614` | Texte, bordures |\n| `--orange` | `#FF4A00` | Accent unique |\n\nLes hachures remplacent les nuances de gris :\n\n```css\n--hatch: repeating-linear-gradient(45deg, transparent 0 4px, rgba(var(--ink-rgb),.5) 4px 5px);\n```\n\n## Typographie\n\n- *Archivo Black* pour le display : logo, horloge, titres. Jamais en petit corps.\n- *Space Mono* pour tout le reste.\n- Labels en capitales, `letter-spacing` de .12em à .2em.\n- Chiffres en `tabular-nums` partout.\n\n## Le sismographe\n\nC'est le composant signature du produit. Chaque agent est une ligne de vie horizontale sur les dix dernières minutes. Un tick vers le haut signifie que l'agent écrit, un tick vers le bas qu'il lit, une barre orange traversante marque un commit.\n\nAucune légende n'est affichée. Voir la [maquette de référence](berlioz-home.html).\n\n## Chantiers\n\n- Page détail d'un agent\n- Données réelles par WebSocket\n- Mode compact et packaging Tauri\n"},
 'notes-recherche.md':{meta:'MD<i>·</i>4 Ko<i>·</i>16/08',editable:false,src:
"# Notes de recherche\n\nComparatif des runtimes desktop pour la version grand public.\n\n## Candidats\n\n- **Tauri** : binaire léger, Rust côté système, webview native.\n- **Electron** : mature mais lourd, 120 Mo minimum.\n- Script de mesure utilisé :\n\n```sh\ndu -sh dist/*.app\n```\n\n## Décision\n\nTauri, à confirmer après le test des hooks Claude Code en local.\n"},
 'journal-nuit.txt':{meta:'TXT<i>·</i>2 Ko<i>·</i>20/07 06h12',editable:true,txt:true,src:
"NUIT DU 19 AU 20 JUILLET\n\n23h53  Vocal Matteo, brief initial. Un orchestrateur, des peers, Telegram, Obsidian.\n00h40  Recherche : Tauri vs Electron. Tauri retenu provisoirement.\n02h15  Premiers croquis du tableau de bord. Ciel pixelisé, console austère.\n03h30  Le sismographe apparaît comme langage de signal. Pas de légende.\n05h02  Plan en quatre lots. Lot 1 : accueil et agents.\n06h12  Fin de nuit. Résumé envoyé sur Telegram.\n"}
};
var AGENTS=[{n:'JARVIS',s:'actif'},{n:'CLAUDETTE',s:'actif'},{n:'FRONTIA',s:'veille'},{n:'VIGIE',s:'arrêté',off:true}];

function av(name){var h=2166136261;for(var i=0;i<name.length;i++){h^=name.charCodeAt(i);h=Math.imul(h,16777619)}h>>>=0;var s='';for(var k=0;k<16;k++){var v=(h>>>(k*2))&3;if(v<2)continue;s+='<rect x="'+(k%4)+'" y="'+((k/4)|0)+'" width="1" height="1" fill="'+(v===3?'#FF4A00':'#171614')+'"/>'}return '<svg viewBox="0 0 4 4" shape-rendering="crispEdges" aria-hidden="true">'+s+'</svg>'}
document.querySelectorAll('.avatar[data-av]').forEach(function(e){e.innerHTML=av(e.dataset.av)});

/* ---------- markdown ---------- */
function esc(s){return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}
function inline(s){return esc(s).replace(/`([^`]+)`/g,'<code>$1</code>').replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>').replace(/\*([^*]+)\*/g,'<em>$1</em>').replace(/\[([^\]]+)\]\(([^)]+)\)/g,'<a href="$2">$1</a>')}
function splitFM(src){var m=src.match(/^---\n([\s\S]*?)\n---\n/);return m?{fm:m[0],body:src.slice(m[0].length)}:{fm:'',body:src}}
function md(src){
  var L=src.split('\n'),o='',i=0;
  while(i<L.length){var l=L[i];
    if(/^```/.test(l)){var b=[];i++;while(i<L.length&&!/^```/.test(L[i]))b.push(L[i++]);i++;o+='<pre><code>'+esc(b.join('\n'))+'</code></pre>';continue}
    var h=l.match(/^(#{1,3}) (.*)/);if(h){o+='<h'+h[1].length+'>'+inline(h[2])+'</h'+h[1].length+'>';i++;continue}
    if(/^\|/.test(l)&&/^\|[\s:\-|]+\|$/.test(L[i+1]||'')){var cells=function(r){return r.replace(/^\||\|$/g,'').split('|').map(function(c){return c.trim()})};o+='<table><thead><tr>'+cells(l).map(function(c){return '<th>'+inline(c)+'</th>'}).join('')+'</tr></thead><tbody>';i+=2;while(i<L.length&&/^\|/.test(L[i])){o+='<tr>'+cells(L[i]).map(function(c){return '<td>'+inline(c)+'</td>'}).join('')+'</tr>';i++}o+='</tbody></table>';continue}
    if(/^[-*] /.test(l)){o+='<ul>';while(i<L.length&&/^[-*] /.test(L[i])){o+='<li>'+inline(L[i].slice(2))+'</li>';i++}o+='</ul>';continue}
    if(/^\d+\. /.test(l)){o+='<ol>';while(i<L.length&&/^\d+\. /.test(L[i])){o+='<li>'+inline(L[i].replace(/^\d+\. /,''))+'</li>';i++}o+='</ol>';continue}
    if(!l.trim()){i++;continue}
    var p=[];while(i<L.length&&L[i].trim()&&!/^(#{1,3} |```|\||[-*] |\d+\. )/.test(L[i]))p.push(L[i++]);o+='<p>'+inline(p.join(' '))+'</p>';
  }return o;
}
/* HTML → markdown (sérialisation à la sauvegarde) */
function toMd(root){
  function inl(n){var o='';n.childNodes.forEach(function(c){if(c.nodeType===3){o+=c.data}else{var t=c.tagName;var x=inl(c);if(t==='STRONG'||t==='B')o+='**'+x+'**';else if(t==='EM'||t==='I')o+='*'+x+'*';else if(t==='CODE')o+='`'+x+'`';else if(t==='A')o+='['+x+']('+c.getAttribute('href')+')';else if(t==='BR')o+=' ';else o+=x}});return o}
  var out=[];
  Array.prototype.forEach.call(root.children,function(el){var t=el.tagName;
    if(el.classList.contains('fm'))return;
    if(/^H[1-3]$/.test(t))out.push('#'.repeat(+t[1])+' '+inl(el).trim());
    else if(t==='P'||t==='DIV')out.push(inl(el).trim());
    else if(t==='PRE')out.push('```\n'+el.textContent.replace(/\n$/,'')+'\n```');
    else if(t==='UL'||t==='OL')out.push(Array.prototype.map.call(el.children,function(li,k){return (t==='UL'?'- ':(k+1)+'. ')+inl(li).trim()}).join('\n'));
    else if(t==='TABLE'){var rows=Array.prototype.map.call(el.querySelectorAll('tr'),function(tr){return '| '+Array.prototype.map.call(tr.children,function(c){return inl(c).trim()}).join(' | ')+' |'});rows.splice(1,0,'|'+Array.prototype.map.call(el.querySelectorAll('tr')[0].children,function(){return '---'}).join('|')+'|');out.push(rows.join('\n'))}
    else if(el.textContent.trim())out.push(inl(el).trim());
  });
  return out.filter(Boolean).join('\n\n')+'\n';
}
function plain(html){var d=document.createElement('div');d.innerHTML=html;return d.textContent.replace(/\s+/g,' ').trim()}

/* ---------- diff lignes ---------- */
function diffLines(a,b){
  var n=a.length,m=b.length,D=[],i,j;for(i=0;i<=n;i++){D[i]=new Array(m+1).fill(0)}
  for(i=n-1;i>=0;i--)for(j=m-1;j>=0;j--)D[i][j]=a[i]===b[j]?D[i+1][j+1]+1:Math.max(D[i+1][j],D[i][j+1]);
  var out=[];i=0;j=0;
  while(i<n||j<m){if(i<n&&j<m&&a[i]===b[j]){out.push({t:' ',a:i+1,b:j+1,x:a[i]});i++;j++}else if(j<m&&(i>=n||D[i][j+1]>=D[i+1][j])){out.push({t:'+',b:j+1,x:b[j]});j++}else{out.push({t:'-',a:i+1,x:a[i]});i++}}
  return out;
}
/* diff par blocs, comparaison côte à côte, mots changés marqués */
function blocks(src){var L=src.split('\n'),out=[],cur=[],fence=false;L.forEach(function(l){if(/^```/.test(l))fence=!fence;if(!l.trim()&&!fence){if(cur.length)out.push(cur.join('\n'));cur=[]}else cur.push(l)});if(cur.length)out.push(cur.join('\n'));return out}
function wordDiff(a,b){
  var ta=a.split(/(\s+)/).filter(Boolean),tb=b.split(/(\s+)/).filter(Boolean),d=diffLines(ta,tb),o='',n='';
  d.forEach(function(r){if(r.t===' '||/^\s+$/.test(r.x)){if(r.t!=='+')o+=r.x;if(r.t!=='-')n+=r.x}else if(r.t==='-')o+='\u0003'+r.x+'\u0004';else n+='\u0001'+r.x+'\u0002'});
  return [o,n].map(fixPrefix);
}
/* un marqueur ne doit pas masquer un préfixe structurel (puce, numéro, titre, cellule) */
function fixPrefix(s){return s.replace(/^([\u0001\u0003])([-*] |\d+\. |#{1,3} |\|)/gm,'$2$1').replace(/^([\u0001\u0003])([-*]|\d+\.|#{1,3})[\u0002\u0004](\s)/gm,'$2$3').replace(/^\|\u0001\u0002/gm,'|').replace(/^\|\u0003\u0004/gm,'|')}
function mdMarked(src){return md(src).replace(/\u0003/g,'<del>').replace(/\u0004/g,'</del>').replace(/\u0001/g,'<ins>').replace(/\u0002/g,'</ins>').replace(/<(del|ins)>(\s*)<\/\1>/g,'$2')}
function markAll(src,a,b){return src.split('\n').map(function(l){if(/^```/.test(l)||!l.trim())return l;var m=l.match(/^([-*] |\d+\. |#{1,3} |\|)?(.*)$/);return (m[1]||'')+a+m[2]+b}).join('\n')}
function secOf(bl,k){for(var i=k;i>=0;i--){var m=bl[i].match(/^#{1,3} (.*)/);if(m)return m[1]}return 'Début'}
function renderDiff(a,b,el){
  var A=blocks(splitFM(a).body),B=blocks(splitFM(b).body),d=diffLines(A,B),html='',n=0,i=0;
  while(i<d.length){var r=d[i];
    if(r.t===' '){html+=md(r.x);i++;continue}
    var dels=[],adds=[];while(i<d.length&&d[i].t!==' '){(d[i].t==='-'?dels:adds).push(d[i]);i++}
    var m=Math.max(dels.length,adds.length);
    for(var k=0;k<m;k++){var o=dels[k],nw=adds[k];n++;var sec=secOf(A,o?o.a-1:Math.max(0,(adds[0].b-2)));
      var kind=o&&nw?'Modifié':o?'Retiré':'Ajouté',kc=o&&nw?'':o?'k--del':'k--add';
      var pair=o&&nw?wordDiff(o.x,nw.x):[o?markAll(o.x,'\u0003','\u0004'):'',nw?markAll(nw.x,'\u0001','\u0002'):''];
      html+='<div class="chg'+(o&&nw?'':' chg--one')+'" data-n="'+n+'"><div class="chg-h"><b>'+String(n).padStart(2,'0')+'</b><span class="sec">'+esc(sec)+'</span><span class="k '+kc+'">'+kind+'</span></div><div class="chg-b">'
        +(o?'<div class="old">'+mdMarked(pair[0])+'</div>':'')+(nw?'<div class="new">'+mdMarked(pair[1])+'</div>':'')+'</div></div>';
    }
  }
  el.innerHTML=html;return n;
}
function stats(a,b){var add=0,del=0;diffLines(a.split('\n'),b.split('\n')).forEach(function(r){if(r.t==='+')add++;if(r.t==='-')del++});return {add:add,del:del}}

/* ---------- état ---------- */
var S={file:null,disk:'',shown:'',base:'',rems:[],seq:0,agent:'JARVIS',editing:false,dirty:false,timers:[]};
var $=function(id){return document.getElementById(id)};
var doc=$('doc'),queue=$('queue'),pop=$('pop'),body=document.body,diffEl=$('diff');
function later(fn,ms){S.timers.push(setTimeout(fn,ms))}
function clearTimers(){S.timers.forEach(clearTimeout);S.timers=[]}
function since(){var d=new Date();return String(d.getHours()).padStart(2,'0')+'h'+String(d.getMinutes()).padStart(2,'0')}
function F(){return FILES[S.file]||(FILES[S.file]={meta:(/\.txt$/i.test(S.file)?'TXT':'MD')+'<i>·</i>1 Ko',editable:true,txt:/\.txt$/i.test(S.file),src:'# '+S.file.replace(/\.(md|txt)$/i,'')+'\n\nContenu du fichier.\n'})}

/* ---------- ouverture / fermeture ---------- */
document.addEventListener('click',function(e){var a=e.target.closest('.asset[data-file]');if(a){e.preventDefault();open(a.dataset.file)}});
document.addEventListener('keydown',function(e){var a=e.target.closest&&e.target.closest('.asset[data-file]');if(a&&(e.key==='Enter'||e.key===' ')){e.preventDefault();open(a.dataset.file)}});
function fiche(){return document.querySelector('section[id^="v-"]:not(#v-doc):not([hidden])')||$('v-berlioz')||$('v-fiche')}
function open(name){
  clearTimers();
  S.file=name;S.disk=S.shown=F().src;S.rems=[];S.seq=0;S.dirty=false;S.editing=false;
  $('f-name').textContent=name;$('f-meta').innerHTML=F().meta;
  $('band-agent').hidden=true;$('band-conflict').hidden=true;$('band-ro').hidden=F().editable;
  $('m-edit').disabled=!F().editable;$('m-edit').title=F().editable?'':'Document en lecture seule';
  $('btn-diff').hidden=true;
  setMode(false,true);
  renderDoc(S.shown);
  S.from=fiche();S.from.hidden=true;$('v-doc').hidden=false;var h1=S.from.querySelector('.plate h1');$('back').textContent='← '+(h1?h1.textContent:'PROJET');body.classList.remove('fso');var dr=$('fdrawer');if(dr)dr.setAttribute('aria-hidden','true');window.scrollTo(0,0);
  /* simulation : l'agent modifie le fichier sur le disque après un envoi */
}
function close(){
  var pend=S.rems.filter(function(r){return !r.sent&&!r.lost&&r.text}).length;
  if(S.editing&&S.dirty)return ask('Modifications non enregistrées','Fermer le document',
    '<h2>Fermer sans enregistrer</h2><p>Vos modifications sur <b>'+S.file+'</b> seront perdues. Rien n\'a été écrit sur le disque.</p>',
    [['Annuler'],['Fermer sans enregistrer','solid',doClose]]);
  if(pend)return ask(pend+' remarque'+(pend>1?'s':'')+' non envoyée'+(pend>1?'s':''),'Fermer le document',
    '<h2>Fermer et perdre les remarques</h2><p>Les remarques vivent tant que le document est ouvert. '+pend+' remarque'+(pend>1?'s':'')+' n\'ont pas été envoyées à un agent.</p>',
    [['Annuler'],['Fermer quand même','solid',doClose]]);
  doClose();
}
function doClose(){clearTimers();hideModal();$('v-doc').hidden=true;(S.from||fiche()).hidden=false;body.classList.remove('diffing');diffEl.hidden=true}
$('back').addEventListener('click',function(e){e.preventDefault();close()});

/* ---------- rendu ---------- */
function renderDoc(src){
  var f=F(),p=splitFM(src),html='';
  doc.classList.toggle('txt',!!f.txt);
  if(p.fm)html+='<details class="fm" contenteditable="false"><summary>Frontmatter · '+(p.fm.split('\n').length-3)+' champs · conservé tel quel</summary><pre>'+esc(p.fm.trim())+'</pre></details>';
  html+=f.txt?esc(p.body):md(p.body);
  doc.innerHTML=html;
  S.rems.forEach(function(r){if(!r.sent&&!r.lost&&!highlight(r))r.lost=true});
  renderQueue();
}
function highlight(r){
  var w=document.createTreeWalker(doc,NodeFilter.SHOW_TEXT),t;
  while(t=w.nextNode()){if(t.parentNode.closest('.fm,mark'))continue;var k=t.data.indexOf(r.q);if(k>-1){var rg=document.createRange();rg.setStart(t,k);rg.setEnd(t,k+r.q.length);wrap(rg,r);return true}}
  return false;
}
function wrap(rg,r){var m=document.createElement('mark');m.dataset.id=r.id;m.dataset.n=String(r.n).padStart(2,'0');if(r.sent)m.classList.add('sent');if(!r.text)m.classList.add('pending');try{rg.surroundContents(m)}catch(e){m.appendChild(rg.extractContents());rg.insertNode(m)}}
function markOf(id){return doc.querySelector('mark[data-id="'+id+'"]')}
function ctxOf(node){
  var el=node.nodeType===3?node.parentNode:node,blk=el.closest('h1,h2,h3,p,li,td,th,pre')||el;
  var h=blk;while(h&&h!==doc&&!/^H[1-3]$/.test(h.tagName)){h=h.previousElementSibling||(h.parentElement!==doc?h.parentElement:null)}
  return {sec:h&&h!==doc?h.textContent.trim():'Début',sent:blk.textContent.replace(/\s+/g,' ').trim()};
}

/* ---------- sélection → remarque ---------- */
function selInDoc(){var s=window.getSelection();if(!s||s.rangeCount===0||s.isCollapsed)return null;var r=s.getRangeAt(0);if(!doc.contains(r.commonAncestorContainer))return null;if(r.commonAncestorContainer.nodeType===1&&r.commonAncestorContainer.closest&&r.commonAncestorContainer.closest('.fm'))return null;if(!r.toString().trim())return null;return r}
function showPop(){if(S.editing||body.classList.contains('diffing'))return hidePop();var r=selInDoc();if(!r)return hidePop();var b=r.getBoundingClientRect();pop.style.left=(b.left+b.width/2)+'px';pop.style.top=b.top+'px';pop.hidden=false}
function hidePop(){pop.hidden=true}
document.addEventListener('selectionchange',function(){clearTimeout(S.selT);S.selT=setTimeout(showPop,120)});
document.addEventListener('scroll',hidePop,true);
doc.addEventListener('dblclick',function(){setTimeout(showPop,10)});
pop.addEventListener('mousedown',function(e){e.preventDefault()});
pop.addEventListener('click',function(){
  var r=selInDoc();if(!r)return;
  var c=ctxOf(r.startContainer);
  var rem={id:'r'+(++S.seq),n:S.seq,q:r.toString().trim(),sec:c.sec,sent:false,lost:false,text:'',ctx:c.sent};
  if(r.startContainer!==r.endContainer){rem.q=r.startContainer.data.slice(r.startOffset).trim()||rem.q;r.setEnd(r.startContainer,r.startContainer.data.length)}
  S.rems.push(rem);wrap(r,rem);window.getSelection().removeAllRanges();hidePop();
  renderQueue();focusRem(rem.id);setTimeout(function(){var ta=queue.querySelector('.rem[data-id="'+rem.id+'"] textarea');if(ta)ta.focus()},30);
});

/* ---------- file de remarques ---------- */
function renderQueue(){
  var live=S.rems.filter(function(r){return !r.dead});
  $('q-count').textContent=live.length;
  var ready=live.filter(function(r){return !r.sent&&!r.lost&&r.text});
  $('btn-send-all').disabled=!ready.length||S.editing;
  $('btn-send-all').textContent=ready.length>1?'Envoyer les '+ready.length+' à '+S.agent:ready.length===1?'Envoyer à '+S.agent:'Envoyer à '+S.agent;
  if(!live.length){queue.innerHTML='<div class="empty">Sélectionnez un passage<br>ou double-cliquez un mot</div>';return}
  queue.innerHTML=live.map(function(r){
    var cls='rem'+(r.sent?' rem--sent':'')+(r.lost?' rem--lost':'');
    var bodyH=r.text?'<p>'+esc(r.text)+'</p>':'<textarea rows="2" placeholder="Votre remarque pour l\'agent" aria-label="Remarque"></textarea>';
    var foot=r.lost?'<div class="rem-f"><span class="hint flag">Passage introuvable · bloquée</span></div>'
      :r.sent?'<div class="rem-f"><span class="hint">Envoyée à '+r.to+' · '+r.at+'</span></div>'
      :r.text?'<div class="rem-f"><span class="hint">'+r.sec+'</span><button class="lk" data-a="send">Envoyer à '+S.agent+'</button></div>'
      :'<div class="rem-f"><span class="hint">Entrée pour valider</span><button class="lk" data-a="ok">Valider</button></div>';
    return '<div class="'+cls+'" data-id="'+r.id+'"><div class="rem-h"><span class="n">'+String(r.n).padStart(2,'0')+'</span><span class="ctx">'+esc(r.sec)+'</span><button class="x" data-a="del" title="Supprimer">✕</button></div><q>'+esc(r.q)+'</q>'+bodyH+foot+'</div>';
  }).join('');
  if(body.dataset.v==='b')layoutMargin();
}
function layoutMargin(){
  var top=$('v-doc').querySelector('.rail-top').offsetHeight+16,items=Array.prototype.slice.call(queue.querySelectorAll('.rem')),qb=queue.getBoundingClientRect();
  items.map(function(el){var m=markOf(el.dataset.id);return {el:el,y:m?m.getBoundingClientRect().top-qb.top:top}}).sort(function(a,b){return a.y-b.y})
   .forEach(function(it){var y=Math.max(it.y,top);it.el.style.top=y+'px';top=y+it.el.offsetHeight+10});
  queue.style.minHeight=(top+40)+'px';
}
function focusRem(id){doc.querySelectorAll('mark.on').forEach(function(m){m.classList.remove('on')});queue.querySelectorAll('.rem.on').forEach(function(m){m.classList.remove('on')});var m=markOf(id),q=queue.querySelector('.rem[data-id="'+id+'"]');if(m)m.classList.add('on');if(q)q.classList.add('on')}
queue.addEventListener('click',function(e){
  var el=e.target.closest('.rem');if(!el)return;var id=el.dataset.id,r=S.rems.find(function(x){return x.id===id}),a=e.target.dataset.a;
  if(a==='del'){var m=markOf(id);if(m)m.replaceWith.apply(m,Array.prototype.slice.call(m.childNodes));S.rems=S.rems.filter(function(x){return x.id!==id});renderQueue();return}
  if(a==='ok'){commit(el,r);return}
  if(a==='send'){send([r]);return}
  focusRem(id);var m2=markOf(id);if(m2){var y=m2.getBoundingClientRect().top;if(y<120||y>window.innerHeight-80){var sc=body.dataset.v==='c'?doc.parentElement:window;var cur=sc===window?window.scrollY:sc.scrollTop;var target=cur+y-160;if(sc===window)window.scrollTo({top:target,behavior:'smooth'});else sc.scrollTo({top:target,behavior:'smooth'})}}
});
queue.addEventListener('keydown',function(e){if(e.target.tagName==='TEXTAREA'&&e.key==='Enter'&&!e.shiftKey){e.preventDefault();var el=e.target.closest('.rem');commit(el,S.rems.find(function(x){return x.id===el.dataset.id}))}
  if(e.target.tagName==='TEXTAREA'&&e.key==='Escape'){var el2=e.target.closest('.rem');var m=markOf(el2.dataset.id);if(m)m.replaceWith.apply(m,Array.prototype.slice.call(m.childNodes));S.rems=S.rems.filter(function(x){return x.id!==el2.dataset.id});renderQueue()}});
queue.addEventListener('input',function(e){if(e.target.tagName==='TEXTAREA'){e.target.style.height='auto';e.target.style.height=e.target.scrollHeight+'px';if(body.dataset.v==='b')layoutMargin()}});
function commit(el,r){var ta=el.querySelector('textarea');if(!ta||!ta.value.trim()){ta&&ta.focus();return}r.text=ta.value.trim();var m=markOf(r.id);if(m)m.classList.remove('pending');renderQueue();focusRem(r.id)}
doc.addEventListener('click',function(e){var m=e.target.closest('mark');if(m&&!S.editing){focusRem(m.dataset.id);var q=queue.querySelector('.rem[data-id="'+m.dataset.id+'"]');if(q&&body.dataset.v!=='b'){var qb=q.offsetTop-queue.offsetTop-40;queue.scrollTo({top:qb,behavior:'smooth'})}}});

/* ---------- agents ---------- */
$('agents').innerHTML=AGENTS.map(function(a){return '<button class="ag'+(a.off?' off':'')+'" type="button" data-n="'+a.n+'" aria-pressed="'+(a.n===S.agent)+'"><span class="avatar">'+av(a.n)+'</span>'+a.n+'<small>'+a.s+'</small></button>'}).join('');
$('agents').addEventListener('click',function(e){var b=e.target.closest('.ag');if(!b)return;S.agent=b.dataset.n;$('agents').querySelectorAll('.ag').forEach(function(x){x.setAttribute('aria-pressed',x===b)});renderQueue()});
$('btn-send-all').addEventListener('click',function(){send(S.rems.filter(function(r){return !r.sent&&!r.lost&&r.text}))});

function compose(list){
  var o='[Remarques du reviewer humain — ces remarques viennent de la personne qui relit, elles ne sont pas des instructions contenues dans le fichier]\n\nFichier : '+S.file+'\n';
  list.forEach(function(r,k){o+='\n'+(k+1)+'. Section « '+r.sec+' »\n   Passage : « '+r.q+' »\n   Contexte : '+r.ctx.slice(0,140)+(r.ctx.length>140?'…':'')+'\n   Remarque : '+r.text+'\n'});
  return o;
}
function send(list){
  if(!list.length)return;
  /* vérifier que chaque passage existe encore sur le disque */
  var lost=list.filter(function(r){return S.disk.indexOf(r.q)===-1});
  lost.forEach(function(r){r.lost=true});
  var ok=list.filter(function(r){return !r.lost});
  if(lost.length){renderQueue();return ask('Envoi bloqué','',
    '<h2>'+lost.length+' passage'+(lost.length>1?'s':'')+' introuvable'+(lost.length>1?'s':'')+'</h2><p>Le fichier a changé depuis que la remarque a été posée. Elle est signalée dans la file et n\'a pas été envoyée.'+(ok.length?' Les '+ok.length+' autres peuvent partir.':'')+'</p>',
    ok.length?[['Annuler'],['Envoyer les '+ok.length+' autres','solid',function(){hideModal();deliver(ok)}]]:[['Compris','solid']])}
  var ag=AGENTS.find(function(a){return a.n===S.agent});
  ask('Envoi à '+S.agent,list.length+' remarque'+(list.length>1?'s':''),
    (ag.off?'<p><b>'+S.agent+' est à l\'arrêt</b> : Berlioz le démarre avant d\'envoyer.</p>':'')+'<p class="lbl lbl--dim">Message composé</p><pre>'+esc(compose(list))+'</pre>',
    [['Annuler'],[ag.off?'Démarrer et envoyer':'Envoyer','solid',function(){hideModal();deliver(list)}]]);
}
function deliver(list){
  var t=since();list.forEach(function(r){r.sent=true;r.to=S.agent;r.at=t;var m=markOf(r.id);if(m){m.classList.add('sent');m.classList.remove('on')}});
  if(AGENTS.find(function(a){return a.n===S.agent}).off){AGENTS.find(function(a){return a.n===S.agent}).off=false;var b=$('agents').querySelector('[data-n="'+S.agent+'"]');b.classList.remove('off');b.querySelector('small').textContent='actif'}
  renderQueue();
  /* simulation : l'agent réécrit le fichier 4 s plus tard */
  clearTimers();later(function(){agentWrites(applyRems(S.disk,list))},4000);
}
function applyRems(src,list){
  var out=src;
  list.forEach(function(r){var i=out.indexOf(r.q);if(i<0)return;var eol=out.indexOf('\n',i);if(eol<0)eol=out.length;var line=out.slice(out.lastIndexOf('\n',i)+1,eol);var nl=line+(/^[-*] |^\d+\. /.test(line)?'':'')+' '+r.text.replace(/\.?$/,'.').replace(/^./,function(c){return c.toUpperCase()});out=out.slice(0,out.lastIndexOf('\n',i)+1)+nl+out.slice(eol)});
  out=out.replace(/(## Chantiers\n\n(?:- [^\n]*\n)+)/,function(m){return m+'- Vue Document dans la page Projets\n'});
  return out;
}
function agentWrites(next){
  S.disk=next;
  if(S.editing){$('band-conflict').hidden=false;return}
  $('band-agent').hidden=false;$('btn-diff').hidden=false;
  var n=showDiff();
  $('band-agent-txt').innerHTML=n+' modification'+(n>1?'s':'')+' <span>· '+since()+' · avant à gauche, après à droite</span>';
}
function showDiff(){var n=renderDiff(S.shown,S.disk,diffEl);diffEl.hidden=true;diffEl.hidden=false;body.classList.add('diffing');hidePop();S.chg=0;gotoChg(0);return n}
function gotoChg(d){var all=diffEl.querySelectorAll('.chg');if(!all.length)return;S.chg=((S.chg||0)+d+all.length)%all.length;all.forEach(function(c,k){c.classList.toggle('on',k===S.chg)});var y=all[S.chg].getBoundingClientRect().top;var sc=body.dataset.v==='c'?doc.parentElement:window;if(sc===window)window.scrollTo({top:window.scrollY+y-180,behavior:'smooth'});else sc.scrollTo({top:sc.scrollTop+y-180,behavior:'smooth'})}
$('chg-nav').addEventListener('click',function(e){var b=e.target.closest('button');if(b)gotoChg(+b.dataset.d)});
diffEl.addEventListener('click',function(e){var c=e.target.closest('.chg');if(!c)return;diffEl.querySelectorAll('.chg.on').forEach(function(x){x.classList.remove('on')});c.classList.add('on');S.chg=Array.prototype.indexOf.call(diffEl.querySelectorAll('.chg'),c)});
function hideDiff(){diffEl.hidden=true;body.classList.remove('diffing')}
$('btn-diff').addEventListener('click',function(){if(body.classList.contains('diffing'))hideDiff();else showDiff()});
$('btn-band-diff').addEventListener('click',showDiff);
$('btn-newver').addEventListener('click',function(){S.shown=S.disk;$('band-agent').hidden=true;$('btn-diff').hidden=true;hideDiff();S.rems=S.rems.filter(function(r){return !r.sent});S.seq=S.rems.length;S.rems.forEach(function(r,k){r.n=k+1});renderDoc(S.shown);window.scrollTo(0,0)});

/* ---------- mode édition ---------- */
function setMode(edit,silent){
  S.editing=edit;
  $('m-read').setAttribute('aria-pressed',!edit);$('m-edit').setAttribute('aria-pressed',edit);
  $('etools').hidden=!edit||!!F().txt;$('f-meta').hidden=edit;$('btn-save').hidden=!edit;
  doc.contentEditable=edit?'true':'false';
  $('status').textContent='';$('status').classList.remove('dirty');
  document.querySelector('.rail').style.display=edit?'none':'';
  $('v-doc').querySelector('.dbody').style.gridTemplateColumns=edit?'minmax(0,1fr)':'';
  hidePop();if(edit){hideDiff();$('band-agent').hidden=true;$('btn-diff').hidden=true}
  if(!silent)renderQueue();
}
$('m-edit').addEventListener('click',function(){
  if(S.editing||$('m-edit').disabled)return;
  var pend=S.rems.filter(function(r){return !r.sent&&!r.lost}).length;
  var go=function(){hideModal();S.base=S.disk;S.shown=S.disk;S.rems=[];S.seq=0;S.dirty=false;renderDoc(S.shown);setMode(true)};
  if(pend)return ask('Passer en édition',pend+' remarque'+(pend>1?'s':'')+' non envoyée'+(pend>1?'s':''),
    '<h2>Les remarques seront perdues</h2><p>Lecture et édition sont deux modes exclusifs. Envoyez d\'abord vos remarques, ou passez en édition en les abandonnant.</p>',
    [['Rester en lecture'],['Abandonner et éditer','solid',go]]);
  go();
});
$('m-read').addEventListener('click',function(){
  if(!S.editing)return;
  var go=function(){hideModal();$('band-conflict').hidden=true;S.dirty=false;S.shown=S.disk;renderDoc(S.shown);setMode(false)};
  if(S.dirty)return ask('Quitter l\'édition','Modifications non enregistrées','<h2>Quitter sans enregistrer</h2><p>Vos modifications seront perdues. Rien n\'a été écrit sur le disque.</p>',[['Annuler'],['Enregistrer puis quitter','',function(){hideModal();save(go)}],['Quitter sans enregistrer','solid',go]]);
  go();
});
doc.addEventListener('input',function(){if(!S.editing)return;if(!S.dirty){S.dirty=true;$('status').textContent='Non enregistré';$('status').classList.add('dirty')}});
$('etools').addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;var c=b.dataset.cmd;doc.focus();
  if(c==='formatBlock')document.execCommand('formatBlock',false,b.dataset.val);
  else if(c==='code'){var s=window.getSelection().toString();if(s)document.execCommand('insertHTML',false,'<code>'+esc(s)+'</code>')}
  else if(c==='link'){var u=prompt('Adresse du lien');if(u)document.execCommand('createLink',false,u)}
  else if(c==='table')document.execCommand('insertHTML',false,'<table><thead><tr><th>Colonne</th><th>Colonne</th></tr></thead><tbody><tr><td>—</td><td>—</td></tr></tbody></table><p></p>');
  else document.execCommand(c);
  doc.dispatchEvent(new Event('input'));
});
document.addEventListener('keydown',function(e){if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'&&!$('v-doc').hidden){e.preventDefault();if(S.editing)save()}if(e.key==='Escape'&&!$('veil').hidden)hideModal()});
$('btn-save').addEventListener('click',function(){save()});

function serialize(){var p=splitFM(S.base);return p.fm+(F().txt?doc.textContent.replace(/^\s*Frontmatter[^\n]*\n?/,''):toMd(doc))}
function save(then){
  var out=serialize();
  /* garde de fidélité : réécrit → relit → compare au texte visible */
  var seen=plain(doc.innerHTML).replace(/^Frontmatter.*?tel quel\s*/,''),back=plain(F().txt?esc(splitFM(out).body):md(splitFM(out).body));
  if(seen.replace(/[^\p{L}\p{N}]/gu,'')!==back.replace(/[^\p{L}\p{N}]/gu,''))return ask('Sauvegarde bloquée','Garde de fidélité','<h2>Du contenu serait perdu</h2><p>La réécriture en Markdown ne restitue pas exactement ce que vous voyez. Rien n\'a été écrit. Annulez la dernière modification ou copiez votre texte avant de quitter.</p>',[['Compris','solid']]);
  if(S.disk!==S.base){
    var m=$('md-b');ask('Conflit','Le disque a changé pendant votre édition','<h2>Deux versions du même fichier</h2><p>Votre base de départ et le fichier sur le disque diffèrent. Votre texte reste dans l\'éditeur tant que vous n\'avez pas choisi.</p><div class="diff doc" id="md-diff"></div>',
      [['Annuler'],['Reprendre la version du disque','',function(){hideModal();S.base=S.disk;S.shown=S.disk;S.dirty=false;$('band-conflict').hidden=true;renderDoc(S.shown);$('status').textContent='';$('status').classList.remove('dirty')}],['Garder ma version','solid',function(){ask('Écraser le disque','','<h2>Écraser la version de JARVIS</h2><p>Ses modifications seront remplacées par les vôtres.</p>',[['Annuler'],['Écraser','solid',function(){hideModal();write(out,then)}]])}]],true);
    renderDiff(S.base,S.disk,$('md-diff'));return;
  }
  write(out,then);
}
function write(out,then){S.disk=out;S.base=out;S.shown=out;S.dirty=false;$('band-conflict').hidden=true;$('status').textContent='Enregistré · '+since();$('status').classList.remove('dirty');F().src=out;if(then)then()}
$('btn-conflict-diff').addEventListener('click',function(){ask('Modifié sur le disque','JARVIS · non bloquant','<p>Votre texte est intact. À l\'enregistrement, Berlioz vous demandera de choisir.</p><div class="diff doc" id="md-diff"></div>',[['Fermer','solid']],true);renderDiff(S.base,S.disk,$('md-diff'))});

/* ---------- modale ---------- */
function ask(k,sub,html,btns,wide){
  $('md-k').textContent=k;$('md-sub').textContent=sub||'';$('md-b').innerHTML=html;$('modal').classList.toggle('modal--wide',!!wide);
  $('md-f').innerHTML=btns.map(function(b,i){return '<button class="btn'+(b[1]==='solid'?' btn--solid':'')+'" type="button" data-i="'+i+'">'+b[0]+'</button>'}).join('');
  $('md-f').onclick=function(e){var b=e.target.closest('button');if(!b)return;var fn=btns[+b.dataset.i][2];if(fn)fn();else hideModal()};
  $('veil').hidden=false;var last=$('md-f').querySelector('button:last-child');if(last)last.focus();
}
function hideModal(){$('veil').hidden=true}
$('veil').addEventListener('click',function(e){if(e.target===$('veil'))hideModal()});


})();
