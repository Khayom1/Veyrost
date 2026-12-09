const KEY = 'veyrost.studio.lab.session.v1';
export const MAX_FILES = 30;
export const MAX_SOURCE = 65536;
export function validPath(path) {
  return typeof path === 'string' && path.length <= 100 &&
    /^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(path) &&
    path.split('/').every(part => part !== '.' && part !== '..');
}
export function initialWorkspace() {
  return {name:'My project', active:'index.html', files:[{path:'index.html', source:'<h1>Hello, VEYROST</h1>\n<p>Start building your project.</p>'}]};
}
export function validateWorkspace(value) {
  if (!value || typeof value.name !== 'string' || value.name.length > 60 ||
      !Array.isArray(value.files) || value.files.length > MAX_FILES) return null;
  const seen = new Set();
  const files = [];
  for (const f of value.files) {
    if (!f || !validPath(f.path) || seen.has(f.path) || typeof f.source !== 'string' || f.source.length > MAX_SOURCE) return null;
    seen.add(f.path); files.push({path:f.path,source:f.source});
  }
  return {name:value.name, files, active:seen.has(value.active) ? value.active : files[0]?.path ?? null};
}
export function normalizeWorkspace(value) { return validateWorkspace(value) ?? initialWorkspace(); }
export function parseBackup(text) {
  if (typeof text !== 'string' || text.length > 12582912) return null;
  try { return validateWorkspace(JSON.parse(text)); } catch { return null; }
}
const SAFE = new Set(['H1','H2','H3','H4','H5','H6','P','DIV','SPAN','SECTION','ARTICLE','HEADER','FOOTER','MAIN','UL','OL','LI','STRONG','EM','B','I','PRE','CODE','BLOCKQUOTE','BR','HR','TABLE','THEAD','TBODY','TR','TH','TD','DL','DT','DD','SMALL','MARK']);
export function staticPreview(source, doc) {
  const template = doc.createElement('template');
  template.innerHTML = source.slice(0, MAX_SOURCE);
  const result = doc.createDocumentFragment();
  let remaining = 2000;
  function visit(node,parent,depth) {
    if (remaining-- <= 0 || depth > 32) return;
    if (node.nodeType === 3) {parent.append(doc.createTextNode(node.data));return;}
    if (node.nodeType !== 1 || node.namespaceURI !== 'http://www.w3.org/1999/xhtml' || !SAFE.has(node.tagName)) return;
    const safe = doc.createElement(node.tagName.toLowerCase());
    parent.append(safe);
    for (const child of node.childNodes) visit(child,safe,depth+1);
  }
  for (const child of template.content.childNodes) visit(child,result,0);
  return result;
}
function init() {
  const $ = id => document.getElementById(id);
  let state = initialWorkspace();
  try {const stored = sessionStorage.getItem(KEY); if(stored) state = normalizeWorkspace(JSON.parse(stored));} catch { /* browser storage may be disabled */ }
  const source = $('source'), status = $('status'), files = $('files'), rendered = $('rendered');
  const current = () => state.files.find(f => f.path === state.active);
  const message = value => {status.textContent = value;};
  function persist(text) {
    try {sessionStorage.setItem(KEY, JSON.stringify(state));message(text);}
    catch {message('Session storage unavailable. Export before leaving this page.');}
  }
  function draw() {
    $('project-name').value = state.name;
    files.replaceChildren();
    for (const f of state.files) {
      const li = document.createElement('li'), button = document.createElement('button');
      button.type='button';button.textContent=f.path;
      button.setAttribute('aria-current',String(f.path===state.active));
      button.addEventListener('click',()=>{state.active=f.path;draw();persist('Opened '+f.path);});
      li.append(button);files.append(li);
    }
    const f = current();
    $('active-name').textContent=f?.path ?? 'No file selected';
    source.value=f?.source ?? '';source.disabled=!f;
    $('remove').disabled=!f;$('download-file').disabled=!f;$('preview').disabled=!f || !/\.html?$/i.test(f.path);
    rendered.replaceChildren();
  }
  source.maxLength=MAX_SOURCE;
  source.addEventListener('input',()=>{const f=current();if(!f)return;f.source=source.value.slice(0,MAX_SOURCE);persist('Saved in this tab.');});
  $('project-name').addEventListener('input',event=>{state.name=event.target.value.slice(0,60);persist('Project name saved in this tab.');});
  $('add-file').addEventListener('submit',event=>{
    event.preventDefault();const input=$('file-name'), path=input.value.trim();
    if(!validPath(path)){message('Use a relative file path with letters, numbers, dots, underscores, hyphens or slashes.');return;}
    if(state.files.some(f=>f.path===path)){message('A file with that path already exists.');return;}
    if(state.files.length>=MAX_FILES){message('File limit reached (30).');return;}
    state.files.push({path,source:''});state.active=path;input.value='';draw();persist('File created.');source.focus();
  });
  $('remove').addEventListener('click',()=>{const f=current();if(!f||!window.confirm('Delete '+f.path+' from this tab?'))return;state.files=state.files.filter(item=>item!==f);state.active=state.files[0]?.path??null;draw();persist('File deleted.');});
  $('new-project').addEventListener('click',()=>{if(!window.confirm('Replace this workspace? Export first if needed.'))return;state=initialWorkspace();draw();persist('Workspace reset.');});
  $('preview').addEventListener('click',()=>{const f=current();if(!f||!/\.html?$/i.test(f.path))return;try{rendered.replaceChildren(staticPreview(f.source,document));message('Static preview updated. Scripts and attributes are not rendered.');}catch{rendered.replaceChildren();message('Preview unavailable in this browser.');}});
  function download(data, filename, type) {
    const blob=new Blob([data],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  $('download-file').addEventListener('click',()=>{
    const f=current();if(!f)return;
    download(f.source,f.path.split('/').pop(),'application/octet-stream');message('File export requested.');
  });
  $('import-project').addEventListener('change',async event=>{
    const input=event.target,file=input.files?.[0];input.value='';
    if(!file)return;
    if(file.size>12582912){message('Backup exceeds 12 MiB.');return;}
    try{
      const imported=parseBackup(await file.text());
      if(!imported){message('Invalid Studio backup. Existing workspace unchanged.');return;}
      if(!window.confirm('Replace this workspace with the imported backup?'))return;
      state=imported;draw();persist('Backup restored in this tab.');
    }catch{message('Backup could not be read. Existing workspace unchanged.');}
  });
  window.addEventListener('keydown',event=>{
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s'){event.preventDefault();persist('Saved in this tab.');}
  });
  $('export').addEventListener('click',()=>{
    const blob=new Blob([JSON.stringify(state,null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob), a=document.createElement('a');
    a.href=url;a.download='veyrost-studio-project.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);message('Export requested.');
  });
  draw();
}
if (typeof document !== 'undefined' && document.getElementById('source')) init();
