(() => {
  'use strict';
  const app = document.querySelector('#app');
  const kinds = {scene:'Acontecimento', decision:'Decisão decisiva', alternative:'Caminho não tomado', consequence:'Consequência', locked:'Bloqueado',ending:'Continua'};
  const markerKinds={romance:'Romance',item:'Item',truce:'Trégua',letter:'Carta',bond:'Vínculo'};
  const markerIcons={romance:'heart',item:'gift',truce:'handshake',letter:'letter',bond:'link'};
  const palette = ['#1f6eab','#a67517','#7655a3','#258168','#ad4667','#526f90'];
  const uid = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36)+Math.random().toString(36).slice(2);
  let library = [], campaign = null, screen = 'library', section = 'story';
  let expanded=new Set();
  let sessionId = '', chapterId = '', nodeId = '', characterId = '', relationId = '', selectedPartner = '';
  let viewSession = '', viewChapter = '', viewNode = '', viewTab = 'story', viewCharacter = '';
  let db, saveTimer, pendingItem, noticeTimer, saveChain = Promise.resolve();
  const el = (tag, props={}, ...children) => {
    const n = document.createElement(tag);
    for (const [k,v] of Object.entries(props)) {
      if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2).toLowerCase(),v);
      else if (k === 'class') n.className = v;
      else if (k === 'style') { for(const [key,value] of Object.entries(v)) { if(key.startsWith('--')) n.style.setProperty(key,value); else n.style[key]=value; } }
      else if (k in n) n[k] = v;
      else n.setAttribute(k,v);
    }
    for (const c of children.flat(Infinity)) if (c !== null && c !== undefined) n.append(c instanceof Node ? c : document.createTextNode(String(c)));
    return n;
  };
  const btn = (text, action, cls='') => el('button',{type:'button',class:cls,onClick:action},text);
  const row = (...c) => el('div',{class:'row'},c);
  const stack = (...c) => el('div',{class:'stack'},c);
  const panel = (...c) => el('section',{class:'panel stack'},c);
  const title = (t,sub) => el('div',{class:'hero'},el('span',{class:'eyebrow'},'Progress Viewer'),el('h1',{},t),el('p',{class:'muted'},sub));
  const replace = (...nodes) => app.replaceChildren(...nodes);
  const toast = msg => {
    const n = document.querySelector('#notice'); n.textContent = msg; n.classList.add('show');
    clearTimeout(noticeTimer); noticeTimer = setTimeout(()=>n.classList.remove('show'),4500);
  };
  const field = (label, value, update, opts={}) => {
    const tag = opts.multiline ? 'textarea' : 'input';
    const input = el(tag,{value:value ?? '',...(opts.multiline?{}:{type:opts.type || 'text'}),onInput:e=>{update(e.target.value); changed();}});
    if (opts.placeholder) input.placeholder = opts.placeholder;
    return el('label',{},label,input);
  };
  const select = (label, value, options, update, multiple=false) => {
    const input = el('select',{multiple,onChange:e=>{
      update(multiple ? [...e.target.selectedOptions].map(o=>o.value) : e.target.value); changed();
    }});
    for (const [id,name] of options) input.append(el('option',{value:id,selected:multiple ? (value||[]).includes(id) : id===value},name));
    return el('label',{},label,input);
  };
  const openDB = () => new Promise((resolve,reject)=>{
    const req = indexedDB.open('progress-viewer-workshop',1);
    req.onupgradeneeded = ()=>req.result.createObjectStore('campaigns',{keyPath:'id'});
    req.onsuccess = ()=>{db=req.result;resolve();}; req.onerror = ()=>reject(req.error);
  });
  const dbRead = () => new Promise((resolve,reject)=>{
    const req=db.transaction('campaigns','readonly').objectStore('campaigns').getAll();
    req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error);
  });
  const dbWrite = (item, remove=false) => new Promise((resolve,reject)=>{
    const tx=db.transaction('campaigns','readwrite'), store=tx.objectStore('campaigns');
    if(remove) store.delete(item.id); else store.put(item);
    tx.oncomplete=resolve; tx.onerror=()=>reject(tx.error); tx.onabort=()=>reject(tx.error);
  });
  const persist = item => {
    if (!db || !item) return;
    const snapshot = structuredClone(item);
    saveChain = saveChain.then(()=>dbWrite(snapshot)).catch(()=>toast('Não foi possível salvar localmente. Exporte uma cópia.'));
  };
  function changed() {
    if (screen !== 'editor' || !campaign) return;
    campaign.updated = Date.now();
    clearTimeout(saveTimer); pendingItem=campaign;
    saveTimer=setTimeout(()=>{persist(pendingItem);saveTimer=null;pendingItem=null;},250);
  }
  function flush() {
    if (saveTimer) {clearTimeout(saveTimer);saveTimer=null;persist(pendingItem);pendingItem=null;}
  }
  function makeCampaign() {
    const scene={id:uid(),title:'Início da jornada',description:'O primeiro acontecimento da campanha.',kind:'scene',x:0,y:0,characters:[],next:[]};
    return {version:1,id:uid(),title:'Minha campanha',description:'',accent:'#1f6eab',banner:'',updated:Date.now(),
      sessions:[{id:uid(),title:'Sessão 1',description:'',available:true,chapters:[{id:uid(),title:'Capítulo 1',summary:'',nodes:[scene]}]}],
      characters:[],relationships:[]};
  }
  function create() {
    flush(); campaign=makeCampaign(); library.push(campaign); persist(campaign); openEditor(campaign);
  }
  function openEditor(c) {
    if(c.readOnly){openViewer(c);return;}
    campaign=c;screen='editor';section='story';expanded=new Set();sessionId=c.sessions[0]?.id||'';chapterId='';nodeId='';characterId='';relationId='';render();
  }
  function home() {flush();screen='library';campaign=null;render();}
  function renderAtScroll() {
    const y=window.scrollY;render();requestAnimationFrame(()=>window.scrollTo?.(0,y||0));
  }
  function render() {
    document.documentElement.style.setProperty('--accent',campaign && screen!=='library' ? campaign.accent : '#1f6eab');
    if(screen==='library') renderLibrary();
    else if(screen==='editor') renderEditor();
    else renderViewer();
  }
  function renderLibrary() {
    const tiles=library.slice().sort((a,b)=>b.updated-a.updated).map(c=>
      el('article',{class:'tile'},
        el('div',{class:'swatch',style:{background:c.accent}}),
        el('h2',{},c.title),el('p',{class:'muted'},c.description||'Campanha personalizada'),
        row(btn('Abrir',()=>openViewer(c),'primary'),c.readOnly?el('span',{class:'pill'},'Somente leitura'):btn('Editar',()=>openEditor(c)),
          btn('Excluir',async()=>{
            if(!confirm('Excluir esta campanha deste navegador?')) return;
            await saveChain; if(db) await dbWrite(c,true);
            library=library.filter(x=>x.id!==c.id);render();
          },'quiet danger'))));
    replace(title('Oficina de RPG','Crie mapas de história, acompanhe vínculos e compartilhe campanhas com seus amigos.'),
      stack(row(btn('＋ Criar campanha',create,'primary'),btn('Importar campanha',()=>document.querySelector('#import-file').click())),
        el('h2',{},'Minhas campanhas'),
        tiles.length ? el('div',{class:'tiles'},tiles) : el('div',{class:'empty'},'Nenhuma campanha salva neste navegador. Crie uma ou importe um arquivo.')));
  }
  const currentSession = () => campaign.sessions.find(s=>s.id===sessionId);
  const currentChapter = () => currentSession()?.chapters.find(c=>c.id===chapterId);
  const currentNode = () => currentChapter()?.nodes.find(n=>n.id===nodeId);
  const currentChar = () => campaign.characters.find(c=>c.id===characterId);
  const currentRelation = () => campaign.relationships.find(r=>r.id===relationId);
  const charName = id => campaign.characters.find(c=>c.id===id)?.name || 'Grupo';
  const chapterOptions = () => campaign.sessions.flatMap(s=>s.chapters.flatMap(c=>c.nodes.map(n=>[n.id,s.title+' / '+c.title+' / '+n.title])));
  function renderEditor() {
    const sections={general:'Geral',sessions:'Sessões',characters:'Personagens',story:'História e escolhas',relations:'Relacionamentos'};
    const blocks={};
    const jump=id=>{
      section=id;
      if(id!=='story'){expanded.add(id);blocks[id].open=true;}
      [...nav.children].forEach((b,i)=>b.classList.toggle('active',Object.keys(sections)[i]===id));
      blocks[id]?.scrollIntoView?.({behavior:'smooth',block:'start'});
    };
    const fold=(id,content)=>{
      const d=el('details',{class:'editor-fold',open:expanded.has(id)||section===id},
        el('summary',{},sections[id]),content);
      d.addEventListener('toggle',()=>{
        if(d.isConnected===false)return;
        if(d.open)expanded.add(id);else {expanded.delete(id);if(section===id)section='story';}
      });
      blocks[id]=d;return d;
    };
    const story=el('div',{class:'editor-block'},storyEditor());blocks.story=story;
    const other=[fold('general',generalEditor()),fold('sessions',sessionEditor()),
      fold('characters',characterEditor()),fold('relations',relationEditor())];
    const nav=el('nav',{class:'panel sidebar','aria-label':'Seções do editor'},
      Object.entries(sections).map(([id,name])=>btn(name,()=>jump(id),section===id?'active':'')));
    const actions=row(btn('← Biblioteca',home),btn('Prévia',()=>{flush();openViewer(campaign,true);}),
      btn('Exportar editável',()=>exportCampaign(campaign)),btn('Exportar para jogadores',()=>exportCampaign(campaign,true),'primary'),
      btn('Compartilhar',()=>share(campaign)),btn('Link para jogadores',()=>share(campaign,true)));
    const quick=el('div',{class:'quick-tools'},el('span',{class:'eyebrow'},'Adicionar sem sair'),
      row(...[['Sessão','session'],['Capítulo','chapter'],['Cartão','node'],['Personagem','character'],['Relacionamento','relation']]
        .map(([label,id])=>btn('Criar '+label.toLowerCase()+'…',()=>quickCreate(id)))));
    replace(el('div',{class:'hero editor-hero'},el('span',{class:'eyebrow'},'Editor de campanha'),el('h1',{},campaign.title),actions),
      quick,el('div',{class:'workspace'},nav,el('div',{class:'stack'},story,...other)));
  }
  function quickCreate(type) {
    const s=currentSession(), ch=currentChapter(), n=currentNode();
    if(type==='chapter' && !s){toast('Crie uma sessão primeiro.');return;}
    if(type==='node' && !ch){toast('Crie um capítulo primeiro.');return;}
    if(type==='relation' && !campaign.characters.length){toast('Adicione um personagem primeiro.');return;}
    const labels={session:'Sessão',chapter:'Capítulo',node:'Cartão',character:'Personagem',relation:'Relacionamento'};
    const name=el('input',{type:'text',required:true,placeholder:'Nome de '+labels[type].toLowerCase()});
    const description=el('textarea',{placeholder:'Descrição opcional'});
    const makeSelect=(options,selected)=>{
      const input=el('select',{});
      for(const [id,label] of options)input.append(el('option',{value:id,selected:id===selected},label));
      return input;
    };
    const chars=campaign.characters.map(c=>[c.id,c.name]);
    const first=makeSelect(chars,n?.characters?.[0]||chars[0]?.[0]||'');
    const second=makeSelect([['','Grupo'],...chars],n?.characters?.[1]||chars[1]?.[0]||'');
    const scene=makeSelect([['','Sem cena'],...chapterOptions()],n?.id||'');
    const score=makeSelect([['1','+1 · Aproximação'],['0','= · Estável'],['-1','−1 · Afastamento']],'0');
    const kind=makeSelect(Object.entries(kinds),'scene');
    const dialog=el('dialog',{class:'quick-dialog','aria-label':'Adicionar '+labels[type]});
    const close=()=>{if(dialog.close)dialog.close();else dialog.remove();};
    const submit=e=>{
      e.preventDefault();
      const text=name.value.trim();if(type!=='relation'&&!text)return;
      const desc=description.value.trim();
      if(type==='session'){
        const item={id:uid(),title:text,description:desc,available:true,chapters:[]};
        campaign.sessions.push(item);sessionId=item.id;chapterId='';nodeId='';section='story';
      }else if(type==='chapter'){
        const item={id:uid(),title:text,summary:desc,nodes:[]};
        s.chapters.push(item);chapterId=item.id;nodeId='';section='story';
      }else if(type==='node'){
        const item={id:uid(),title:text,description:desc,kind:kind.value||'scene',
          x:ch.nodes.length?Math.max(...ch.nodes.map(x=>x.x))+1:0,y:0,characters:[],next:[]};
        if(n)n.next.push(item.id);ch.nodes.push(item);nodeId=item.id;section='story';
      }else if(type==='character'){
        const item={id:uid(),name:text,role:desc,portrait:''};
        campaign.characters.push(item);characterId=item.id;
        if(n)n.characters.push(item.id);
        expanded.add('characters');section='story';
      }else{
        if(first.value===second.value){toast('Escolha participantes diferentes.');return;}
        const item={id:uid(),a:first.value,b:second.value,scene:scene.value,score:Number(score.value),description:desc};
        campaign.relationships.push(item);relationId=item.id;expanded.add('relations');section='story';
      }
      changed();close();
      const y=window.scrollY;render();requestAnimationFrame(()=>window.scrollTo?.(0,y||0));
      toast(labels[type]+' adicionado.');
    };
    const form=el('form',{class:'stack',onSubmit:submit},
      el('h2',{},'Adicionar '+labels[type]),
      type==='relation'?null:el('label',{},'Nome',name),
      type==='node'?el('label',{},'Tipo',kind):null,
      type==='relation'?stack(el('label',{},'Personagem',first),el('label',{},'Com',second),
        el('label',{},'Momento',scene),el('label',{},'Variação',score)):null,
      el('label',{},'Descrição',description),
      row(el('button',{type:'submit',class:'primary'},'Adicionar'),btn('Cancelar',close,'quiet')));
    dialog.append(form);document.body.append(dialog);
    dialog.addEventListener('close',()=>dialog.remove());
    if(dialog.showModal)dialog.showModal();else dialog.open=true;
  }
  function generalEditor() {
    const c=campaign;
    return panel(el('h2',{},'Identidade da campanha'),
      field('Nome',c.title,v=>c.title=v),field('Descrição',c.description,v=>c.description=v,{multiline:true}),
      field('Cor de destaque',c.accent,v=>{c.accent=v;document.documentElement.style.setProperty('--accent',v);},{type:'color'}),
      imageField('Banner opcional',c.banner,v=>c.banner=v,()=>render()));
  }
  function imageField(label, value, update, rerender) {
    const input=el('input',{type:'file',accept:'image/*',onChange:async e=>{
      const file=e.target.files[0]; if(!file)return;
      if(file.size>1024*1024){toast('Escolha uma imagem de até 1 MB.');return;}
      const reader=new FileReader(); reader.onload=()=>{update(reader.result);changed();rerender();};
      reader.onerror=()=>toast('Não foi possível ler a imagem.');reader.readAsDataURL(file);
    }});
    return stack(el('label',{},label,input),value?row(el('img',{src:value,class:'portrait',alt:'Imagem atual'}),
      btn('Remover imagem',()=>{update('');changed();rerender();},'quiet')):null);
  }
  function listEditor(items, selected, label, onSelect, add, details, remove) {
    const list=panel(el('h3',{},label),el('div',{class:'list'},items.map(item=>
      btn(item.title||item.name||'Sem nome',()=>{onSelect(item.id);render();},item.id===selected?'active':''))),
      btn(label==='Sessões'?'＋ Sessão':label==='Personagens'?'＋ Personagem':'＋ Relacionamento',()=>{add();changed();render();},'primary'));
    return el('div',{class:'editor-grid'},list,details?panel(details,remove?btn('Excluir',()=>{
      if(confirm('Excluir este elemento?')){remove();changed();render();}
    },'quiet danger'):null):el('div',{class:'empty'},'Adicione um elemento para editar.'));
  }
  function sessionEditor() {
    let s=currentSession(); if(!s && campaign.sessions.length){s=campaign.sessions[0];sessionId=s.id;}
    const details=s?stack(el('h2',{},'Sessão'),field('Nome',s.title,v=>s.title=v),field('Descrição',s.description,v=>s.description=v,{multiline:true}),
      el('label',{},'Disponibilidade',el('input',{type:'checkbox',checked:s.available,style:{width:'auto',justifySelf:'start'},onChange:e=>{s.available=e.target.checked;changed();}})),
      el('p',{class:'muted'},s.chapters.length+' capítulo(s). Edite os capítulos em História e escolhas.'),
      btn('Adicionar capítulo',()=>{const c={id:uid(),title:'Capítulo '+(s.chapters.length+1),summary:'',nodes:[]};s.chapters.push(c);chapterId=c.id;nodeId='';section='story';changed();render();},'primary')):null;
    return listEditor(campaign.sessions,sessionId,'Sessões',id=>{sessionId=id;chapterId='';nodeId='';},
      ()=>{const n={id:uid(),title:'Sessão '+(campaign.sessions.length+1),description:'',available:true,chapters:[]};campaign.sessions.push(n);sessionId=n.id;chapterId='';nodeId='';},
      details,s?()=>{campaign.sessions=campaign.sessions.filter(x=>x!==s);sessionId='';chapterId='';nodeId='';}:null);
  }
  function characterEditor() {
    if(!currentChar() && campaign.characters.length) characterId=campaign.characters[0].id;
    const c=currentChar();
    const details=c?stack(el('h2',{},'Personagem'),field('Nome',c.name,v=>c.name=v),field('Papel e descrição',c.role,v=>c.role=v,{multiline:true}),
      imageField('Retrato',c.portrait,v=>c.portrait=v,render)):null;
    return listEditor(campaign.characters,characterId,'Personagens',id=>characterId=id,
      ()=>{const n={id:uid(),name:'Novo personagem',role:'',portrait:''};campaign.characters.push(n);characterId=n.id;},
      details,c?()=>{campaign.characters=campaign.characters.filter(x=>x!==c);
        for(const s of campaign.sessions)for(const ch of s.chapters)for(const n of ch.nodes)n.characters=n.characters.filter(id=>id!==c.id);
        campaign.relationships=campaign.relationships.filter(r=>r.a!==c.id && r.b!==c.id);characterId='';}:null);
  }
  function storyEditor() {
    if(!currentSession() && campaign.sessions.length) sessionId=campaign.sessions[0].id;
    const s=currentSession();
    if(!s) return panel(el('p',{},'Crie uma sessão primeiro.'),btn('Ir para sessões',()=>{section='sessions';render();}));
    if(!currentChapter() && s.chapters.length) chapterId=s.chapters[0].id;
    const ch=currentChapter();
    if(ch && !currentNode() && ch.nodes.length) nodeId=ch.nodes[0].id;
    const nav=el('div',{class:'fields'},
      select('Sessão',sessionId,campaign.sessions.map(x=>[x.id,x.title]),id=>{sessionId=id;chapterId='';nodeId='';render();}),
      select('Capítulo',chapterId,s.chapters.map(x=>[x.id,x.title]),id=>{chapterId=id;nodeId='';render();}),
      row(btn('＋ Capítulo',()=>{const c={id:uid(),title:'Capítulo '+(s.chapters.length+1),summary:'',nodes:[]};
        s.chapters.push(c);chapterId=c.id;nodeId='';changed();render();}),
        ch?btn('Excluir capítulo',()=>{if(confirm('Excluir o capítulo e seus cartões?')){
          const ids=new Set(ch.nodes.map(n=>n.id));s.chapters=s.chapters.filter(x=>x!==ch);
          campaign.relationships=campaign.relationships.filter(r=>!ids.has(r.scene));chapterId='';nodeId='';changed();render();
        }},'quiet danger'):null));
    if(!ch) return panel(el('h2',{},'História e escolhas'),nav,el('p',{class:'muted'},'Adicione um capítulo para começar.'));
    const n=currentNode();
    const map=makeMap(ch,n?.id||'',true,id=>{nodeId=id;renderAtScroll();});

    let editor=null;
    if(n) editor=panel(el('h3',{},'Editar cartão'),field('Título',n.title,v=>{n.title=v;const card=[...map.querySelectorAll('.node')].find(x=>x.dataset.id===n.id);if(card)card.querySelector('strong').textContent=v||'Sem título';}),
      field('Descrição',n.description,v=>n.description=v,{multiline:true}),
      select('Tipo',n.kind,Object.entries(kinds),v=>{n.kind=v;render();}),
      field('Local da cena',n.location||'',v=>n.location=v),
      field('Cor do local',n.locationColor||'#467da6',v=>n.locationColor=v,{type:'color'}),
      select('Personagens',n.characters,campaign.characters.map(c=>[c.id,c.name]),v=>{n.characters=v;render();},true),
      btn('Criar personagem para esta cena',()=>quickCreate('character'),'quiet'),
      markerEditor(n),
      select('Conectar a outros cartões',n.next,ch.nodes.filter(x=>x!==n).map(x=>[x.id,x.title]),v=>{n.next=v;mapHistory.delete(ch);refreshEdges(map,ch);},true),
      btn('Excluir cartão',()=>{if(confirm('Excluir este cartão?')){
        ch.nodes=ch.nodes.filter(x=>x!==n);for(const x of ch.nodes)x.next=x.next.filter(id=>id!==n.id);
        campaign.relationships=campaign.relationships.filter(r=>r.scene!==n.id);nodeId='';changed();render();
      }},'quiet danger'));
    const settings=el('details',{class:'chapter-settings'},el('summary',{},'Sessão e capítulo · '+ch.title),
      nav,field('Nome do capítulo',ch.title,v=>ch.title=v),
      field('Resumo',ch.summary,v=>ch.summary=v,{multiline:true}));
    return panel(el('h2',{},'Construtor visual'),settings,blockPalette(ch,map),
      el('div',{class:'builder-layout'},map,editor||el('div',{class:'empty'},'Selecione um bloco para editá-lo.')));
  }
  function markerEditor(n) {
    const chars=n.characters.map(id=>[id,charName(id)]);
    if(!chars.length)return null;
    n.markers=n.markers||[];
    let a=chars[0][0],b=chars[1]?.[0]||'',kind='romance';
    const entries=n.markers.map((m,i)=>row(
      el('small',{},(markerKinds[m.kind]||'Marcador')+' · '+charName(m.a)+(m.b?' · '+charName(m.b):'')),
      btn('Remover',()=>{n.markers.splice(i,1);changed();render();},'quiet')));
    return stack(el('h3',{},'Marcadores da cena'),
      select('Personagem',a,chars,v=>a=v),
      select('Com',b,[['','Sem par'],...chars],v=>b=v),
      select('Tipo de marcador',kind,Object.entries(markerKinds),v=>kind=v),
      row(btn('Adicionar marcador',()=>{
        if(a===b && b){toast('Escolha personagens diferentes.');return;}
        n.markers.push({a,b,kind});changed();render();
      },'quiet')),entries);
  }
  function portraitStrip(n) {
    const ids=n.characters||[], markers=n.markers||[];
    const strip=el('div',{class:'portrait-strip',style:{'--location':n.locationColor||'#467da6'}});
    const icon=m=>el('img',{class:'scene-marker '+m.kind,src:'icons/'+markerIcons[m.kind]+'.svg',
      alt:markerKinds[m.kind]||'',title:(markerKinds[m.kind]||'')+' · '+charName(m.a)+(m.b?' / '+charName(m.b):'')});
    const used=new Set();
    ids.forEach((id,i)=>{
      const c=campaign.characters.find(x=>x.id===id);if(!c)return;
      const frame=el('span',{class:'portrait-frame',title:c.name},
        c.portrait?el('img',{src:c.portrait,alt:c.name}):el('span',{},c.name.slice(0,1).toUpperCase()));
      strip.append(frame);
      if(i+1<ids.length)markers.forEach((m,j)=>{
        if((m.a===id && m.b===ids[i+1])||(m.b===id && m.a===ids[i+1])){
          if(markerIcons[m.kind]){strip.append(icon(m));used.add(j);}
        }
      });
    });
    markers.forEach((m,j)=>{if(!used.has(j)&&markerIcons[m.kind]&&ids.includes(m.a))strip.append(icon(m));});
    return strip;
  }
  const NS='http://www.w3.org/2000/svg';
  const svgEl=(tag,attrs={})=>{const n=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n;};
  const px=n=>n.x*280, py=n=>n.y*145;
  const mapViews=new WeakMap(), mapHistory=new WeakMap();
  function rememberMap(ch,undo,redo) {
    const h=mapHistory.get(ch)||{past:[],future:[]};
    h.past.push({undo,redo});if(h.past.length>100)h.past.shift();h.future=[];mapHistory.set(ch,h);
  }
  function stepMap(ch,forward=false) {
    const h=mapHistory.get(ch),from=forward?h?.future:h?.past,to=forward?h?.past:h?.future;
    if(!from?.length){toast(forward?'Nada para refazer.':'Nada para desfazer.');return;}
    const action=from.pop();(forward?action.redo:action.undo)();to.push(action);changed();renderAtScroll();
  }
  function blockPalette(ch,map) {
    const items=Object.entries(kinds).map(([kind,label])=>{
      const b=btn(label,()=>map.addBlock(kind),'block-choice');
      b.dataset.kind=kind;b.draggable=true;
      b.addEventListener('dragstart',e=>{e.dataTransfer.setData('application/x-progress-block',kind);e.dataTransfer.effectAllowed='copy';});
      return b;
    });
    return el('div',{class:'block-palette'},el('span',{class:'eyebrow'},'Blocos'),
      el('div',{class:'block-options'},items),
      row(btn('↶ Desfazer',()=>stepMap(ch)),btn('↷ Refazer',()=>stepMap(ch,true))),
      el('small',{},'Arraste um bloco ao mapa ou clique para adicioná-lo. Ligue os pontos laterais para conectar cenas.'));
  }
  function refreshEdges(frame,ch) {
    const svg=frame.querySelector('.edges');if(!svg)return;
    svg.replaceChildren();
    for(const n of ch.nodes) for(const id of n.next){
      const target=ch.nodes.find(x=>x.id===id);if(!target)continue;
      const x=px(n)+230,y=py(n)+65,tx=px(target),ty=py(target)+65,mid=(x+tx)/2;
      const d='M '+x+' '+y+' C '+mid+' '+y+' '+mid+' '+ty+' '+tx+' '+ty;
      svg.append(svgEl('path',{d,fill:'none',stroke:'#4382ae','stroke-width':2}));
      if(frame.builderMode){
        const hit=svgEl('path',{d,fill:'none',stroke:'transparent','stroke-width':14,class:'edge-hit'});
        const tip=svgEl('title');tip.textContent='Clique para remover a conexão';hit.append(tip);
        hit.addEventListener('click',e=>{
          e.stopPropagation();
          if(!confirm('Remover esta conexão?'))return;
          const before=[...n.next],after=before.filter(x=>x!==id);
          n.next=after;rememberMap(ch,()=>n.next=[...before],()=>n.next=[...after]);
          changed();refreshEdges(frame,ch);toast('Conexão removida.');
        });
        svg.append(hit);
      }
    }
  }
  function makeMap(ch,selected,editable,onSelect) {
    const world=el('div',{class:'mapworld'}), edges=svgEl('svg',{class:'edges',width:1,height:1});
    world.append(edges);
    const frame=el('div',{class:'mapframe'+(editable?' builder-map':''),tabIndex:0,'aria-label':'Mapa interativo da história'},world);
    frame.builderMode=editable;
    const views=mapViews.get(ch)||{};mapViews.set(ch,views);
    const key=editable?'edit':'view',fresh=!views[key];
    const state=views[key]||(views[key]={x:24,y:24,z:1});
    const paint=()=>world.style.transform='translate('+state.x+'px,'+state.y+'px) scale('+state.z+')';
    const fit=()=>{
      const w=Math.max(230,...ch.nodes.map(n=>px(n)+230)),h=Math.max(130,...ch.nodes.map(n=>py(n)+130));
      state.z=Math.min(1,Math.max(.05,Math.min((frame.clientWidth-32)/w,(frame.clientHeight-32)/h)));
      state.x=16;state.y=16;paint();
    };
    const zoom=(factor,x=frame.clientWidth/2,y=frame.clientHeight/2)=>{
      const z=Math.max(.05,Math.min(2.5,state.z*factor)),ratio=z/state.z;
      if(z!==state.z)window.ViewerSound?.zoom(factor>1);
      state.x=x-(x-state.x)*ratio;state.y=y-(y-state.y)*ratio;state.z=z;paint();
    };
    const snap=(v,step)=>Math.max(0,Math.round(v/step)*step);
    const point=(cx,cy)=>{
      const r=frame.getBoundingClientRect();
      return {x:(cx-r.left-state.x)/state.z,y:(cy-r.top-state.y)/state.z};
    };
    const status=editable?el('div',{class:'map-status','aria-live':'polite'},'Arraste blocos e conecte os pontos'):null;
    let armed=null,link=null,ghost=null;
    const clearLink=()=>{
      armed=null;link=null;if(ghost){ghost.remove();ghost=null;}
      if(status)status.textContent='Arraste blocos e conecte os pontos';
    };
    const connect=(a,b)=>{
      if(!a||!b||a===b){clearLink();return;}
      const from=ch.nodes.find(n=>n.id===a),to=ch.nodes.find(n=>n.id===b);
      if(!from||!to||from.next.includes(b)){clearLink();return;}
      const before=[...from.next],after=[...before,b];from.next=after;
      rememberMap(ch,()=>from.next=[...before],()=>from.next=[...after]);
      clearLink();changed();refreshEdges(frame,ch);toast('Blocos conectados.');
    };
    const portAction=(id,side)=>{
      if(armed && armed.side!==side){connect(side==='out'?id:armed.id,side==='in'?id:armed.id);return;}
      armed={id,side};if(status)status.textContent='Escolha o ponto do outro bloco. Esc cancela.';
    };
    for(const n of ch.nodes){
      const cls='node'+(n.id===selected?' selected':'');
      const card=editable?el('div',{class:cls,tabIndex:0,role:'button',onKeydown:e=>{
        if(e.target===e.currentTarget && (e.key==='Enter'||e.key===' ')){e.preventDefault();onSelect(n.id);}
      }}):btn('',e=>{if(e.detail===0)onSelect(n.id);},cls);
      card.dataset.id=n.id;card.dataset.kind=n.kind;card.style.left=px(n)+'px';card.style.top=py(n)+'px';
      card.append(el('small',{},kinds[n.kind]||kinds.scene),el('strong',{},n.title||'Sem título'));
      if(n.location)card.append(el('small',{class:'location-tag'},n.location));
      if(n.kind!=='locked' && n.characters.length)card.append(portraitStrip(n));
      if(editable)for(const side of ['in','out']){
        const port=el('button',{type:'button',class:'block-port '+side,'aria-label':side==='in'?'Entrada do bloco':'Saída do bloco',
          onClick:e=>{e.stopPropagation();if(e.detail===0)portAction(n.id,side);}});
        port.dataset.id=n.id;port.dataset.side=side;card.append(port);
      }
      world.append(card);
    }
    frame.append(el('div',{class:'maptools'},btn('−',()=>zoom(1/1.25)),btn('+',()=>zoom(1.25)),btn('Ajustar',fit)));
    if(status)frame.append(status);
    refreshEdges(frame,ch);
    frame.addEventListener('wheel',e=>{e.preventDefault();const r=frame.getBoundingClientRect();zoom(e.deltaY<0?1.15:1/1.15,e.clientX-r.left,e.clientY-r.top);},{passive:false});
    let drag=null,inertia=0;
    const stopInertia=()=>{if(inertia)cancelAnimationFrame(inertia);inertia=0;window.ViewerSound?.stopMove();};
    if(editable){
      frame.addBlock=(kind,cx,cy)=>{
        if(!Object.hasOwn(kinds,kind))return;
        const p=cx===undefined?{x:(frame.clientWidth/2-state.x)/state.z,y:(frame.clientHeight/2-state.y)/state.z}:point(cx,cy);
        let x=snap(p.x-115,20),y=snap(p.y-65,20);
        const overlaps=()=>ch.nodes.some(n=>Math.abs(px(n)-x)<250 && Math.abs(py(n)-y)<140);
        while(overlaps())y+=160;
        const item={id:uid(),title:kinds[kind],description:'',kind,x:x/280,y:y/145,characters:[],next:[]};
        const add=()=>{if(!ch.nodes.includes(item))ch.nodes.push(item);};
        const remove=()=>{ch.nodes=ch.nodes.filter(n=>n!==item);};
        add();rememberMap(ch,remove,add);nodeId=item.id;changed();onSelect(item.id);
      };
      frame.addEventListener('dragover',e=>{if([...e.dataTransfer.types].includes('application/x-progress-block')){e.preventDefault();e.dataTransfer.dropEffect='copy';}});
      frame.addEventListener('drop',e=>{const kind=e.dataTransfer.getData('application/x-progress-block');
        if(Object.hasOwn(kinds,kind)){e.preventDefault();frame.addBlock(kind,e.clientX,e.clientY);}});
      frame.addEventListener('keydown',e=>{if(e.key==='Escape')clearLink();});
    }
    frame.addEventListener('pointerdown',e=>{
      if(e.button!==0 || e.target.closest('.maptools, .edge-hit'))return;
      const port=editable?e.target.closest('.block-port'):null;
      if(port){
        e.preventDefault();stopInertia();
        if(armed && armed.side!==port.dataset.side){portAction(port.dataset.id,port.dataset.side);return;}
        clearLink();link={id:port.dataset.id,side:port.dataset.side,pointer:e.pointerId};
        ghost=svgEl('path',{fill:'none',stroke:'#d69b24','stroke-width':3,'stroke-dasharray':'6 4'});edges.append(ghost);
        if(status)status.textContent='Arraste até outro bloco para conectar';
        frame.setPointerCapture(e.pointerId);return;
      }
      if(armed){const card=e.target.closest('.node');if(card){connect(armed.side==='out'?armed.id:card.dataset.id,armed.side==='in'?armed.id:card.dataset.id);return;}clearLink();}
      stopInertia();
      const card=e.target.closest('.node'),n=card?ch.nodes.find(x=>x.id===card.dataset.id):null;
      drag={id:e.pointerId,cx:e.clientX,cy:e.clientY,x:state.x,y:state.y,card,n,nx:n?px(n):0,ny:n?py(n):0,
        oldX:n?.x,oldY:n?.y,moved:false,lx:e.clientX,ly:e.clientY,at:performance.now(),vx:0,vy:0};
      frame.setPointerCapture(e.pointerId);
    });
    frame.addEventListener('pointermove',e=>{
      if(link && link.pointer===e.pointerId && ghost){
        const n=ch.nodes.find(n=>n.id===link.id),p=point(e.clientX,e.clientY);
        const x=px(n)+(link.side==='out'?230:0),y=py(n)+65;
        ghost.setAttribute('d','M '+x+' '+y+' L '+p.x+' '+p.y);return;
      }
      if(!drag || drag.id!==e.pointerId)return;
      const dx=e.clientX-drag.cx,dy=e.clientY-drag.cy;
      if(Math.abs(dx)+Math.abs(dy)>4)drag.moved=true;
      if(!drag.moved)return;
      if(editable && drag.n){
        const x=snap(drag.nx+dx/state.z,20),y=snap(drag.ny+dy/state.z,20);
        drag.n.x=x/280;drag.n.y=y/145;drag.card.style.left=x+'px';drag.card.style.top=y+'px';refreshEdges(frame,ch);
      }else{
        const now=performance.now(),dt=Math.max(8,now-drag.at);
        drag.vx=(e.clientX-drag.lx)/dt*1000;drag.vy=(e.clientY-drag.ly)/dt*1000;
        drag.lx=e.clientX;drag.ly=e.clientY;drag.at=now;
        state.x=drag.x+dx;state.y=drag.y+dy;paint();window.ViewerSound?.move(Math.hypot(drag.vx,drag.vy));
      }
    });
    const finish=e=>{
      if(link && link.pointer===e.pointerId){
        const start=link,hit=e.type==='pointercancel'?null:document.elementFromPoint(e.clientX,e.clientY);
        const card=hit?.closest('.node'),port=hit?.closest('.block-port');
        clearLink();
        if(card && card.dataset.id!==start.id)connect(start.side==='out'?start.id:card.dataset.id,start.side==='out'?card.dataset.id:start.id);
        else if(e.type!=='pointercancel' && port)portAction(start.id,start.side);
        return;
      }
      if(!drag || drag.id!==e.pointerId)return;
      const d=drag;drag=null;
      if(editable && d.n && d.moved){
        const x=d.n.x,y=d.n.y;
        rememberMap(ch,()=>{d.n.x=d.oldX;d.n.y=d.oldY;},()=>{d.n.x=x;d.n.y=y;});
        changed();onSelect(d.n.id);
      }else if(d.n && !d.moved && e.type!=='pointercancel'){
        window.ViewerSound?.click();onSelect(d.n.id);
      }else if(!d.n && d.moved && e.type!=='pointercancel' && performance.now()-d.at<70){
        let vx=d.vx,vy=d.vy,last=performance.now();
        const step=now=>{
          if(frame.isConnected===false){stopInertia();return;}
          const dt=Math.min(.04,(now-last)/1000);last=now;
          const speed=Math.hypot(vx,vy);if(speed<8){stopInertia();return;}
          state.x+=vx*dt;state.y+=vy*dt;paint();window.ViewerSound?.move(speed);
          const friction=Math.exp(-7*dt);vx*=friction;vy*=friction;inertia=requestAnimationFrame(step);
        };
        inertia=requestAnimationFrame(step);
      }else window.ViewerSound?.stopMove();
    };
    frame.addEventListener('pointerup',finish);frame.addEventListener('pointercancel',finish);
    if(fresh && !editable)requestAnimationFrame(fit);
    else {
      if(fresh && editable){const n=ch.nodes.find(n=>n.id===selected);if(n){state.x=24-px(n);state.y=24-py(n);}}
      paint();
    }
    return frame;
  }
  function relationEditor() {
    if(!currentRelation() && campaign.relationships.length)relationId=campaign.relationships[0].id;
    const r=currentRelation(),chars=campaign.characters.map(c=>[c.id,c.name]);
    const details=r?stack(el('h2',{},'Evento de relacionamento'),
      select('Personagem',r.a,chars,v=>r.a=v),select('Com',r.b,[['','Grupo'],...chars],v=>r.b=v),
      select('Variação',String(r.score),[['1','+1 · Aproximação'],['0','= · Estável'],['-1','−1 · Afastamento']],v=>r.score=Number(v)),
      ...(r.scores ? [r.a,r.b].filter(Boolean).map(id=>
        select('Variação para '+charName(id),String(r.scores[id] ?? r.score),[['1','+1 · Aproximação'],['0','= · Estável'],['-1','−1 · Afastamento']],v=>r.scores[id]=Number(v))) : []),
      select('Momento da história',r.scene,[['','Sem cena'],...chapterOptions()],v=>r.scene=v),
      field('Descrição do vínculo',r.description,v=>r.description=v,{multiline:true})):null;
    if(!chars.length)return panel(el('h2',{},'Relacionamentos'),el('p',{},'Adicione um personagem primeiro.'),btn('Ir para personagens',()=>{section='characters';render();}));
    const items=campaign.relationships.map(x=>({...x,title:charName(x.a)+' · '+charName(x.b)+' · '+(x.score>0?'+1':x.score<0?'−1':'=')}));
    return listEditor(items,relationId,'Eventos',id=>relationId=id,
      ()=>{const r={id:uid(),a:chars[0][0],b:'',score:0,scene:'',description:''};campaign.relationships.push(r);relationId=r.id;},
      details,r?()=>{campaign.relationships=campaign.relationships.filter(x=>x!==r);relationId='';}:null);
  }
  let previewing=false, shared=false;
  function openViewer(c,preview=false,fromLink=false) {
    campaign=c;screen='viewer';previewing=preview;shared=fromLink;viewTab='story';viewNode='';viewCharacter='';
    viewSession=c.sessions.find(s=>s.available)?.id||'';viewChapter='';render();
  }
  function viewerSession(){return campaign.sessions.find(s=>s.id===viewSession);}
  function viewerChapter(){return viewerSession()?.chapters.find(c=>c.id===viewChapter);}
  function renderViewer() {
    const c=campaign, sessions=c.sessions.filter(s=>s.available);
    if(!sessions.some(s=>s.id===viewSession))viewSession=sessions[0]?.id||'';
    const s=viewerSession();
    if(s && !s.chapters.some(ch=>ch.id===viewChapter))viewChapter=s.chapters[0]?.id||'';
    const ch=viewerChapter();
    const top=el('div',{class:'hero'},
      c.banner?el('img',{src:c.banner,alt:'Banner da campanha',style:{width:'100%',maxHeight:'220px',objectFit:'cover',borderRadius:'12px'}}):null,
      el('span',{class:'eyebrow'},previewing?'Prévia da campanha':c.readOnly?'Somente leitura · Jogadores':'Arquivo de campanha'),
      el('h1',{},c.title),el('p',{class:'muted'},c.description),
      row(btn(previewing?'← Voltar ao editor':'← Biblioteca',()=>{if(previewing){screen='editor';render();}else{home();clearShareHash();}}),
        shared?btn(c.readOnly?'Salvar na biblioteca':'Salvar uma cópia',()=>saveCopy(c),'primary'):null,
        btn('Compartilhar',()=>share(c)),btn(c.readOnly?'Exportar para jogadores':'Exportar',()=>exportCampaign(c))));
    const tabs=el('div',{class:'tabs'},btn('Mapa da história',()=>{viewTab='story';render();},viewTab==='story'?'active':''),
      btn('Relacionamentos',()=>{viewTab='relations';render();},viewTab==='relations'?'active':''));
    if(viewTab==='relations'){
      replace(top,stack(tabs,viewerRelations()));return;
    }
    const sessionButtons=el('div',{class:'tabs'},c.sessions.map((item,i)=>
      btn(String(i+1).padStart(2,'0')+' · '+item.title,()=>{
        if(!item.available){toast(item.description||'Sessão em preparação.');return;}
        viewSession=item.id;viewChapter='';viewNode='';render();
      },item.id===viewSession?'active':'')));
    const chapterTabs=el('div',{class:'tabs'},(s?.chapters||[]).map((item,i)=>
      btn('Cap. '+String(i+1).padStart(2,'0')+' · '+item.title,()=>{viewChapter=item.id;viewNode='';render();},item.id===viewChapter?'active':'')));
    let content;
    if(!ch)content=el('div',{class:'empty'},'Nenhum capítulo disponível nesta sessão.');
    else {
      const detail=panel();
      const showNode=id=>{
        viewNode=id;const n=ch.nodes.find(x=>x.id===id);
        map.querySelectorAll('.node').forEach(x=>x.classList.toggle('selected',x.dataset.id===id));
        detail.replaceChildren(el('span',{class:'eyebrow'},n?kinds[n.kind]:'Detalhes'),
          el('h2',{},n?.title||'Selecione um cartão'),
          el('p',{class:'detail'},n?.description||'Explore os acontecimentos e as escolhas no mapa.'),
          ...(n?.characters?.length && n.kind!=='locked'?[portraitStrip(n),el('p',{class:'muted'},n.characters.map(charName).join(' · '))]:[]));
      };
      const map=makeMap(ch,viewNode,false,id=>{
        const selected=ch.nodes.find(x=>x.id===id);
        if(selected?.markers?.some(m=>m.kind==='romance'))window.ViewerSound?.heartbeat();
        showNode(id);
      });
      content=stack(el('h2',{},ch.title),el('p',{class:'muted'},ch.summary),map,detail);
      showNode(ch.nodes.some(n=>n.id===viewNode)?viewNode:(ch.nodes[0]?.id||''));
    }
    replace(top,stack(tabs,el('span',{class:'eyebrow'},'Sessões'),sessionButtons,
      el('p',{class:'muted'},s?.description||''),chapterTabs,content));
  }
  function viewerRelations(){
    const chars=campaign.characters;
    if(!chars.length)return el('div',{class:'empty'},'Esta campanha ainda não tem personagens.');
    if(!chars.some(c=>c.id===viewCharacter))viewCharacter=chars[0].id;
    const choice=select('Personagem',viewCharacter,chars.map(c=>[c.id,c.name]),id=>{viewCharacter=id;selectedPartner='';render();});
    const events=campaign.relationships.filter(r=>r.a===viewCharacter||r.b===viewCharacter).map(r=>({...r,score:r.scores?.[viewCharacter] ?? r.score,partner:r.a===viewCharacter?r.b:r.a}));
    const order=campaign.sessions.flatMap(s=>s.chapters.flatMap(ch=>ch.nodes.map(n=>n.id)));
    events.sort((a,b)=>(order.indexOf(a.scene)+1)-(order.indexOf(b.scene)+1));
    const partners=[...new Set(events.map(e=>e.partner))];
    if(!partners.includes(selectedPartner))selectedPartner=partners[0]||'';
    const chart=svgEl('svg',{viewBox:'0 0 800 220',class:'chart',role:'img','aria-label':'Gráfico de relacionamentos'});
    const draw=()=>{
      chart.replaceChildren();
      for(let i=0;i<5;i++)chart.append(svgEl('line',{x1:35,x2:780,y1:20+i*42,y2:20+i*42,stroke:'#a9b4ba'}));
      const series=partners.map(partner=>{
        let total=0;const points=[[0,0]];
        events.forEach((e,i)=>{if(e.partner===partner){total+=Number(e.score);points.push([i+1,total]);}});
        points.push([events.length,total]);return {partner,points};
      });
      const peak=Math.max(1,...series.flatMap(s=>s.points.map(p=>Math.abs(p[1]))));
      series.sort((a,b)=>Number(a.partner===selectedPartner)-Number(b.partner===selectedPartner));
      for(const line of series){
        const color=palette[partners.indexOf(line.partner)%palette.length];
        const points=line.points.map(([x,y])=>[35+x/Math.max(1,events.length)*745,104-y/peak*80]);
        chart.append(svgEl('polyline',{points:points.map(p=>p.join(',')).join(' '),fill:'none',stroke:color,
          'stroke-width':line.partner===selectedPartner?4:2,opacity:line.partner===selectedPartner?1:.45}));
      }
    };
    const legend=el('div',{class:'tabs'});
    const updateLegend=()=>{legend.replaceChildren(...partners.map((p,i)=>btn('● '+charName(p),()=>{
      selectedPartner=p;draw();updateLegend();updateEvents();
    },p===selectedPartner?'active':'')));[...legend.children].forEach((b,i)=>b.style.color=partners[i]===selectedPartner ? "#ffffff" : palette[i%palette.length]);};
    const history=el('div',{class:'stack'});
    const updateEvents=()=>history.replaceChildren(...events.filter(e=>e.partner===selectedPartner).map(e=>{
      const scene=chapterOptions().find(([id])=>id===e.scene)?.[1]||'Momento não informado';
      return panel(el('span',{class:'eyebrow'},(e.score>0?'+1 · Aproximação':e.score<0?'−1 · Afastamento':'= · Estável')),
        el('h3',{},charName(e.partner)),el('small',{},scene),el('p',{},e.description));
    }));
    draw();updateLegend();updateEvents();
    return panel(el('h2',{},'Relacionamentos'),choice,chart,legend,history,
      events.length?null:el('p',{class:'muted'},'Sem eventos para este personagem.'));
  }
  function playerSnapshot(c) {
    const copy=structuredClone(c);copy.readOnly=true;
    const visible=new Set();
    for(const s of copy.sessions){
      if(!s.available){s.chapters=[];continue;}
      for(const ch of s.chapters)for(const n of ch.nodes){
        visible.add(n.id);
        if(n.kind==='locked'){n.title='???';n.description='';n.characters=[];n.markers=[];}
      }
    }
    copy.relationships=copy.relationships.filter(r=>r.scene && visible.has(r.scene));
    return copy;
  }
  function exportCampaign(c,player=false){
    const readOnly=player || c.readOnly===true;
    const blob=new Blob([JSON.stringify(readOnly?playerSnapshot(c):{...c,readOnly:false},null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob),a=el('a',{href:url,download:(c.title.replace(/[^\p{L}\p{N} -]/gu,'').trim()||'campanha')+(readOnly?' - jogadores':'')+'.rpg'});
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function normalize(data){
    if(!data || data.version!==1 || !Array.isArray(data.sessions) || !Array.isArray(data.characters) || !Array.isArray(data.relationships))
      throw Error('Formato de campanha não reconhecido.');
    const str=x=>typeof x==='string'?x:'';
    const c={version:1,readOnly:data.readOnly===true,id:str(data.id)||uid(),title:str(data.title)||'Campanha importada',description:str(data.description),
      accent:/^#[0-9a-f]{6}$/i.test(data.accent)?data.accent:'#1f6eab',banner:str(data.banner),updated:Date.now(),
      characters:data.characters.map(x=>({id:str(x.id)||uid(),name:str(x.name),role:str(x.role),portrait:str(x.portrait)})),
      sessions:data.sessions.map(s=>({id:str(s.id)||uid(),title:str(s.title),description:str(s.description),available:s.available!==false,
        chapters:(Array.isArray(s.chapters)?s.chapters:[]).map(ch=>({id:str(ch.id)||uid(),title:str(ch.title),summary:str(ch.summary),
          nodes:(Array.isArray(ch.nodes)?ch.nodes:[]).map(n=>({id:str(n.id)||uid(),title:str(n.title),description:str(n.description),
            location:str(n.location),locationColor:/^#[0-9a-f]{6}$/i.test(n.locationColor)?n.locationColor:'#467da6',
            markers:(Array.isArray(n.markers)?n.markers:[]).filter(m=>Object.hasOwn(markerKinds,m.kind)).map(m=>({a:str(m.a),b:str(m.b),kind:m.kind})),
            kind:Object.hasOwn(kinds,n.kind)?n.kind:'scene',x:Math.max(0,Math.min(1000,Number(n.x)||0)),
            y:Math.max(0,Math.min(1000,Number(n.y)||0)),characters:Array.isArray(n.characters)?n.characters.map(str):[],
            next:Array.isArray(n.next)?n.next.map(str):[]}))}))})),
      relationships:data.relationships.map(r=>({id:str(r.id)||uid(),a:str(r.a),b:str(r.b),scene:str(r.scene),
        score:[-1,0,1].includes(Number(r.score))?Number(r.score):0,
        scores:r.scores && typeof r.scores==='object' ? Object.fromEntries(Object.entries(r.scores).filter(([,v])=>[-1,0,1].includes(Number(v))).map(([k,v])=>[k,Number(v)])) : undefined,
        description:str(r.description)}))};
    return c;
  }
  function saveCopy(c){
    const copy=structuredClone(c);copy.id=uid();copy.updated=Date.now();library.push(copy);persist(copy);
    clearShareHash();toast('Campanha salva neste navegador.');
    if(copy.readOnly)openViewer(copy);else openEditor(copy);
  }
  const bytesTo64=bytes=>{
    let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  };
  const from64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
  async function share(c,player=false){
    try{
      const snapshot=player || c.readOnly===true ? playerSnapshot(c) : {...c,readOnly:false};
      let bytes=new TextEncoder().encode(JSON.stringify(snapshot)),mode='j';
      if('CompressionStream' in window){
        const stream=new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
        bytes=new Uint8Array(await new Response(stream).arrayBuffer());mode='g';
      }
      const hash=mode+'.'+bytesTo64(bytes);
      if(hash.length>8000){toast('Campanha grande para um link. Use Exportar e envie o arquivo pelo Discord.');return;}
      const url=location.href.split('#')[0]+'#campaign='+hash;
      if(navigator.clipboard && window.isSecureContext){
        try{await navigator.clipboard.writeText(url);toast('Link copiado. Ele contém uma cópia desta versão.');}
        catch(e){window.prompt('Copie o link da campanha:',url);}
      }else window.prompt('Copie o link da campanha:',url);
    }catch(e){toast('Não foi possível criar o link. Use Exportar.');}
  }
  function clearShareHash(){
    if(location.hash.startsWith('#campaign='))history.replaceState(null,'',location.pathname+location.search);
  }
  async function readShare(){
    if(!location.hash.startsWith('#campaign='))return false;
    try{
      const encoded=location.hash.slice(10),mode=encoded[0],bytes=from64(encoded.slice(2));
      let json;
      if(mode==='g'){
        const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
        json=await new Response(stream).text();
      }else if(mode==='j')json=new TextDecoder().decode(bytes);
      else throw Error('Link inválido');
      openViewer(normalize(JSON.parse(json)),false,true);return true;
    }catch(e){toast('Não foi possível abrir este link de campanha.');return false;}
  }
  document.querySelector('#import-file').addEventListener('change',async e=>{
    const file=e.target.files[0];e.target.value='';if(!file)return;
    try{saveCopy(normalize(JSON.parse(await file.text())));}catch(err){toast('Falha ao importar: '+err.message);}
  });
  window.addEventListener('beforeunload',flush);
  window.addEventListener('hashchange',async()=>{if(location.hash.startsWith('#campaign=')){flush();await readShare();}});
  render();
  (async()=>{
    try{
      await openDB();const stored=(await dbRead()).map(normalize),local=library.slice();
      library=[...stored.filter(c=>!local.some(x=>x.id===c.id)),...local];
      local.forEach(persist);
    }catch(e){toast('Armazenamento local indisponível. Exporte suas campanhas antes de sair.');}
    if(!await readShare() && screen==='library')render();
  })();
})();
