import {createCloudRepositoryHttp} from './cloud-repository-http.mjs';
import {repositoryClient} from './repository-client.mjs';

const style = `
:root{color-scheme:light dark;--bg:#f6f8fb;--ink:#17273d;--paper:#fff;--line:#c9d2de;--accent:#075c52;--focus:#2563eb}
@media(prefers-color-scheme:dark){:root{--bg:#111923;--ink:#e4eefb;--paper:#192535;--line:#536478;--accent:#8ee4ce;--focus:#90bcff}}
*{box-sizing:border-box}
body{background:var(--bg);color:var(--ink);margin:0;font:16px/1.55 system-ui,sans-serif}
header{background:var(--paper);border-bottom:1px solid var(--line)}
nav,main{max-width:1080px;margin:auto;padding:16px 4vw}
nav,.row{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
nav strong{margin-right:auto;letter-spacing:.04em}
a{color:var(--accent);text-underline-offset:4px;overflow-wrap:anywhere}
h1,h2,h3,p,pre{margin:0;overflow-wrap:anywhere}
h1{font-size:clamp(24px,4vw,34px);letter-spacing:-.03em}
h2{font-size:20px}
section,form,fieldset{display:grid;gap:16px;min-width:0;grid-template-columns:minmax(0,1fr)}
fieldset{border:0;padding:0;margin:0}
section,form{background:var(--paper);border:1px solid var(--line);border-radius:12px;padding:clamp(14px,3vw,26px)}
label{display:grid;gap:6px;font-weight:550;min-width:0;overflow-wrap:anywhere}
input,textarea,button,select{font:inherit;color:inherit;background:var(--paper);border:1px solid var(--line);border-radius:7px;padding:9px 12px;max-width:100%;min-width:0}
button{color:var(--accent);border-color:currentColor;font-weight:600;cursor:pointer;width:fit-content}
button.primary{background:var(--accent);color:var(--paper)}
button:disabled{cursor:wait;opacity:.7}
:focus-visible{outline:3px solid var(--focus);outline-offset:3px}
textarea,pre{width:100%;font:15px/1.6 ui-monospace,monospace;tab-size:2}
textarea{min-height:260px;resize:vertical}
pre{background:var(--bg);padding:12px;overflow:auto;max-height:320px}
input[type=checkbox]{width:22px;height:22px;margin:0}
label.check{display:flex;align-items:center}
#status{min-height:32px;color:var(--accent);margin-bottom:8px}
[hidden]{display:none}
`;
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>VEYROST Studio</title><link rel="stylesheet" href="/repository.css">
<script defer src="/repository.js"></script></head>
<body><header><nav><strong>VEYROST Studio</strong><select id="locale" aria-label="Language">
<option value="tg">Тоҷикӣ</option><option value="ru">Русский</option><option value="en">English</option>
</select></nav></header><main><p role="status" id="status"></p><fieldset id="app"></fieldset></main></body></html>`;

// Mount only on the dedicated Studio host with a verified host-only server session.
// The public artifact service must run in a separate process with its own pool.
export function createRepositoryApp(options) {
 if(typeof options?.verifyBrowserSession!=='function')throw Error('Studio browser session required');
 const api=createCloudRepositoryHttp(options);
 const files=new Map([
  ['/repository.css',['text/css',style]],
  ['/repository.js',['text/javascript','('+repositoryClient.toString()+')()']],
  ...['/repositories','/projects/new','/pages'].map(path=>[path,['text/html',html]])
 ]);
 return async request=>{
  const url=new URL(request.url);
  if(url.origin==='https://studio.veyrost.com' && url.pathname==='/api/cloud-repository')return api(request);
  const file=files.get(url.pathname);
  if(options.enabled!==true||url.origin!=='https://studio.veyrost.com'||!file||url.search||request.method!=='GET')
   return new Response(null,{status:404,headers:{'Cache-Control':'no-store'}});
  return new Response(file[1],{headers:{
   'Content-Type':file[0]+'; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex',
   'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
   'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
  }});
 };
}
