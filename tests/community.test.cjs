// Dependency-free smoke tests for the editor's DOM and campaign flows.
const test=require('node:test'), assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs');
const source=fs.readFileSync(require('node:path').join(__dirname,'..','community.js'),'utf8');
class Element {
  constructor(tag='') {
    this.tag=tag;this.children=[];this.listeners={};this.style={setProperty(k,v){this[k]=v;}};
    this.dataset={};this.className='';this.value='';this.clientWidth=900;this.clientHeight=500;
    this.classList={add:c=>this.className+=' '+c,remove:c=>this.className=this.className.split(' ').filter(x=>x!==c).join(' '),
      toggle:(c,on)=>{const a=new Set(this.className.split(' ').filter(Boolean));on?a.add(c):a.delete(c);this.className=[...a].join(' ');}};
  }
  append(...nodes){for(const n of nodes){n.parent=this;this.children.push(n);}}
  replaceChildren(...nodes){this.children=[];this.append(...nodes);}
  addEventListener(k,f){(this.listeners[k]??=[]).push(f);}
  setAttribute(k,v){if(k==='class')this.className=v;else this[k]=v;}
  get textContent(){return this.text??this.children.map(x=>x.textContent).join('');}
  set textContent(v){this.text=String(v);this.children=[];}
  querySelector(s){return this.querySelectorAll(s)[0]||null;}
  querySelectorAll(s){const out=[];for(const c of this.children){if(s.startsWith('.')&&c.className.split(' ').includes(s.slice(1)))out.push(c);out.push(...c.querySelectorAll(s));}return out;}
  click(){for(const f of this.listeners.click||[])f({target:this,detail:0,stopPropagation(){},preventDefault(){}});}
  setPointerCapture(){}
  remove(){}
}
function start(hash='', data=new Map()){
  const app=new Element('main'),notice=new Element('div'),file=new Element('input'),root=new Element('html');
  const document={documentElement:root,body:new Element('body'),createElement:t=>new Element(t),
    createElementNS:(_,t)=>new Element(t),createTextNode:t=>{const n=new Element('#text');n.textContent=t;return n;},
    querySelector:s=>({'#app':app,'#notice':notice,'#import-file':file}[s])};
  const indexedDB={open(){const req={};queueMicrotask(()=>{req.result={
    createObjectStore(){},transaction(){const tx={objectStore(){return {
      put(v){data.set(v.id,structuredClone(v));queueMicrotask(()=>tx.oncomplete?.());},
      delete(id){data.delete(id);queueMicrotask(()=>tx.oncomplete?.());},
      getAll(){const r={};queueMicrotask(()=>{r.result=[...data.values()];r.onsuccess?.();});return r;}
    };}};return tx;}
  };req.onupgradeneeded?.();req.onsuccess?.();});return req;}};
  let clipboard='';
  const location={href:'https://example.test/community.html'+hash,hash,pathname:'/community.html',search:''};
  const context={document,indexedDB,Node:Element,crypto:require('node:crypto'),structuredClone,TextEncoder,TextDecoder,
    Blob,Response,CompressionStream,DecompressionStream,Uint8Array,btoa,atob,setTimeout,clearTimeout,queueMicrotask,
    requestAnimationFrame:()=>{},location,history:{replaceState(){location.hash='';}},
    navigator:{clipboard:{writeText:async s=>{clipboard=s;}}},confirm:()=>true,console,
    URL:{createObjectURL:()=>'',revokeObjectURL(){}},addEventListener(){},isSecureContext:true,prompt(){}};
  context.window=context;
  vm.runInNewContext(source,context);
  const find=(label,base=app)=>{
    if(base.tag==='button'&&base.textContent===label)return base;
    for(const c of base.children){const found=find(label,c);if(found)return found;}return null;
  };
  return {app,body:document.body,find,data,clipboard:()=>clipboard};
}
const tick=()=>new Promise(r=>setTimeout(r,20));
test('create, edit, preview, share and restore a campaign',async()=>{
  const ui=start();await tick();
  const click=label=>{const b=ui.find(label);assert.ok(b,'Missing button '+label);b.click();};
  click('＋ Criar campanha');click('Personagens');click('＋ Personagem');
  click('Sessões');click('＋ Sessão');
  click('História e escolhas');click('＋ Capítulo');click('Acontecimento');
  click('Relacionamentos');click('＋ Relacionamento');
  click('Prévia');assert.ok(ui.find('Mapa da história'));
  click('← Voltar ao editor');click('Compartilhar');await tick();
  const link=ui.clipboard();assert.match(link,/#campaign=[gj]\./);
  const other=start(link.slice(link.indexOf('#')));await tick();await tick();
  assert.ok(other.find('Salvar uma cópia'));
  other.find('Salvar uma cópia').click();await tick();assert.equal(other.data.size,1);
  ui.find('← Biblioteca').click();await tick();assert.equal(ui.data.size,1);
  assert.equal([...ui.data.values()][0].characters.length,1);
});

test('player links remain read-only after saving locally',async()=>{
  const author=start();await tick();
  author.find('＋ Criar campanha').click();
  author.find('Link para jogadores').click();await tick();
  const link=author.clipboard();assert.match(link,/#campaign=[gj]\./);
  const player=start(link.slice(link.indexOf('#')));await tick();await tick();
  assert.ok(player.find('Salvar na biblioteca'));
  assert.equal(player.find('Salvar uma cópia'),null);
  assert.equal(player.find('← Voltar ao editor'),null);
  player.find('Salvar na biblioteca').click();await tick();
  assert.equal([...player.data.values()][0].readOnly,true);
  player.find('← Biblioteca').click();
  assert.equal(player.find('Editar'),null);
  assert.ok(player.find('Abrir'));
});

test('quick character creation stays in the workspace',async()=>{
  const ui=start();await tick();
  ui.find('＋ Criar campanha').click();
  ui.find('Criar personagem…').click();
  const dialog=ui.body.children.find(n=>n.tag==='dialog');assert.ok(dialog);
  const form=dialog.children[0];
  const locate=(n,tag)=>n.tag===tag?n:n.children.map(c=>locate(c,tag)).find(Boolean);
  locate(form,'input').value='Personagem novo';
  form.listeners.submit[0]({preventDefault(){}});
  ui.find('← Biblioteca').click();await tick();
  const campaign=[...ui.data.values()][0];
  assert.equal(campaign.characters[0].name,'Personagem novo');
  assert.equal(campaign.sessions[0].chapters[0].nodes[0].characters[0],campaign.characters[0].id);
});

test('blocks can be connected and map changes undone and redone',async()=>{
  const ui=start();await tick();
  ui.find('＋ Criar campanha').click();
  ui.find('Decisão decisiva').click();
  const ports=ui.app.querySelectorAll('.block-port');
  assert.equal(ports.length,4);
  ports.find(p=>p.dataset.side==='out').click();
  ports.filter(p=>p.dataset.side==='in')[1].click();
  ui.find('↶ Desfazer').click();
  ui.find('↷ Refazer').click();
  ui.find('← Biblioteca').click();await tick();
  const nodes=[...ui.data.values()][0].sessions[0].chapters[0].nodes;
  assert.equal(nodes.length,2);
  assert.equal(nodes[0].next[0],nodes[1].id);
  assert.equal(nodes[1].kind,'decision');
});
