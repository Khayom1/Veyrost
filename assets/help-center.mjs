export const words = (value) => String(value).normalize('NFKC').toLowerCase().replace(/[\u0300-\u036f]/g,'').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
export function matchesHelp(text, query) {
  const normalized = words(text).join(' ');
  return words(query).every(word => normalized.includes(word));
}
export function mountHelp(root=document) {
  const search=root.querySelector('#help-search');
  if (!search) return;
  const guides=[...root.querySelectorAll('[data-guide]')];
  const links=[...root.querySelectorAll('#help-topics a')];
  const status=root.querySelector('#help-results');
  const clear=root.querySelector('#help-clear');
  const render=()=>{
    const query=search.value;
    const active=new Set(guides.filter(card=>matchesHelp(card.textContent+' '+card.dataset.keywords,query)).map(card=>card.id));
    for(const card of guides) card.hidden=!active.has(card.id);
    for(const link of links) link.hidden=!active.has(link.hash.slice(1));
    status.textContent=words(query).length?(active.size?status.dataset.count+' '+active.size:status.dataset.empty):'';
  };
  root.querySelector('#help-search-ui').hidden=false;
  search.addEventListener('input',render);
  clear.addEventListener('click',()=>{search.value='';render();search.focus();});
  const copyStatus=root.querySelector('#copy-status');
  for(const button of root.querySelectorAll('[data-copy]')) {
    button.hidden=false;
    button.addEventListener('click',async()=>{
      const source=root.getElementById(button.dataset.copy);
      if(!source) return;
      try {await navigator.clipboard.writeText(source.value);copyStatus.textContent=copyStatus.dataset.done;}
      catch {source.focus();source.select();copyStatus.textContent=copyStatus.dataset.manual;}
    });
  }
}
if (typeof document!=='undefined') mountHelp();
