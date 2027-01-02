const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Gallery delivery | Shubhavele</title><link rel="stylesheet" href="/desk/style.css"></head>
<body class="studio-product studio-gallery"><a class="studio-skip" href="#studio-main">Skip to workspace</a><div class="studio-shell">
<aside class="studio-rail"><a class="studio-brand" href="/desk/home/"><span class="studio-brand-mark"><img src="/brand/brand-symbol.webp" width="36" height="36" alt=""></span><span>Shubhavele<small>Photo Studio</small></span></a><nav aria-label="Studio navigation"><ul><li><a href="/desk/home/">Projects</a></li><li><a href="/desk/" aria-current="page">Galleries</a></li><!--studio-extra-nav--></ul></nav><a class="studio-rail-account" href="/app/">My Shubhavele account</a></aside>
<main class="studio-main" id="studio-main" tabindex="-1"><header class="studio-top"><div><h1>Gallery delivery</h1><p>Import proofs, review selections and export approved file lists.</p></div><button id="reload-access" type="button" class="studio-secondary">Refresh studio access</button></header><p id="status" class="studio-notice" role="status" aria-live="polite">Checking studio access…</p><p id="desk-sign-in" hidden><a class="studio-primary" href="/app/?entry=studio">Sign in and return to Studio</a></p><p id="team-entry" hidden><a href="/activate/team/">Manage studio owner activation</a></p>
<section id="workspace" hidden><div class="studio-workspace-bar"><label>Your studio <select id="studio"></select></label><!--studio-quota--></div><p id="evaluation-notice" class="studio-evaluation" hidden></p>
<div class="studio-work-grid" id="studio-tools" hidden>
<article class="studio-context"><details id="studio-context-details" open><summary><strong>Client &amp; project</strong><span id="studio-context-current">Choose where to work</span></summary><label>Client <select id="client"></select></label><label>New client name <input id="new-client" maxlength="160"></label><button id="add-client" class="studio-secondary">Add client</button><label>Project <select id="project"></select></label><label>New project name <input id="new-project" maxlength="160"></label><button id="add-project" class="studio-secondary">Add project</button></details></article>
<article class="studio-gallery-panel"><div class="studio-section-head"><h2>Private gallery</h2><a id="jump-import" class="studio-primary" href="#proof-import" hidden>Import photos</a></div><label>Gallery <select id="gallery"></select></label><details id="gallery-create" open><summary>Add a gallery</summary><label>New gallery name <input id="new-gallery" maxlength="160"></label><button id="add-gallery" class="studio-secondary">Add gallery</button></details>
<div class="studio-section-head"><h3>Photos in this revision</h3><output id="summary"></output></div>
<div id="proof-grid" class="studio-proof-grid" aria-label="Private proof photographs"></div>
<div id="proof-pages" class="studio-account-actions" hidden><button type="button" class="studio-secondary" id="proof-prev">Previous photos</button><span id="proof-page-status" role="status"></span><button type="button" class="studio-secondary" id="proof-next">Next photos</button></div><div class="studio-import-heading" id="proof-import" tabindex="-1"><h3>Import photos</h3></div><div class="studio-file-tools"><label>Ceremony for new photos (optional) <input id="ceremony" maxlength="120" placeholder="e.g. Mehendi"></label><label>Proof photographs <input type="file" id="files" accept="image/jpeg,image/png" multiple></label><label for="folder">Or choose a folder (up to 25 photographs)</label><input id="folder" type="file" webkitdirectory multiple><button id="upload">Import proofs</button></div>
<section id="import-feedback" aria-labelledby="import-feedback-title" hidden><h3 id="import-feedback-title">Files to check</h3><ul id="import-issues"></ul><p>Keep the originals. Follow the advice for each file. Existing previews are not replaced.</p></section>
<p class="studio-hint">Only resized PNG proofs leave this browser. Original files stay with the studio. Re-select the same files to retry an interrupted upload.</p>
</article>
<article class="studio-review-panel"><h2>Review & approval</h2><p id="review-restriction" hidden>Evaluation review links work only while signed in to this account. Do not send links to clients.</p><label>Pass type <select id="role"><option value="family">Family suggestions</option><option value="couple">Couple final approval</option></select></label><label>Expiry in hours <input id="hours" type="number" min="1" max="168" value="24"></label><button id="issue">Create review pass</button><label hidden id="outlabel">Private link (copy for the intended recipient)<input id="out" readonly></label><a id="open-private-review" class="studio-primary" hidden>Open private evaluation review</a><button id="refresh" class="studio-secondary">Refresh review status</button><div id="grants"></div><div class="studio-account-actions"><button id="export" class="studio-secondary" disabled>Download approved file list</button><button id="csv" class="studio-secondary" disabled>Download approved CSV</button></div></article>
</div></section></main></div><script src="/desk/client.js" defer></script></body></html>`;
const css=`*{box-sizing:border-box}body{font:16px/1.4 system-ui;background:#f4f0e8;color:#25251f;margin:0}main{max-width:1200px;margin:auto;padding:clamp(16px,4vw,48px);overflow-wrap:anywhere}fieldset,section,form,select,input{min-width:0;max-width:100%}fieldset{border:1px solid #c4bdaf;margin:1em 0;padding:.75rem}small{letter-spacing:.13em;font-weight:700}h1,h2{font-family:Georgia,serif;font-weight:500}h1{font-size:clamp(2.4rem,6vw,4.5rem);line-height:1.05;margin:16px 0}h2{margin-top:0}.row{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:14px;margin-top:20px}article{background:#fffdf7;border:1px solid #c4bdaf;border-radius:10px;padding:18px;min-width:0}label{display:block;margin:12px 0 6px;font-weight:600}button,input,select{min-height:42px;font:inherit;padding:8px;border-radius:4px;border:1px solid #bdb4a6;background:white;color:inherit}input,select{display:block;width:100%}button{background:#244b39;color:white;border-color:#244b39;cursor:pointer;margin:4px 4px 4px 0;max-width:100%;overflow-wrap:anywhere}legend{overflow-wrap:anywhere}button:disabled{opacity:.45;cursor:not-allowed}p,output,#import-issues li{overflow-wrap:anywhere}#import-feedback{margin:.65rem 0;padding:.7rem;border-left:3px solid #8d581e;background:#fbf3e5}#import-feedback h3{margin:0;font-size:1rem}#import-issues{padding-left:1.25rem;margin:.35rem 0}#status{font-weight:600;min-height:1.5em}[hidden]{display:none!important}button:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid #336fa4;outline-offset:2px}`;
const productCSS=`
/* Real Studio: approved product rail and contact-sheet workflow, not invitation art. */
:root{--sp-rail:#203e35;--sp-rail-muted:#cbdacf;--sp-rail-active:#385d50;--sp-base:#f7f7f0;--sp-surface:#fff;--sp-ink:#243730;--sp-muted:#526359;--sp-line:#d9ddd4;--sp-control-line:#78897e;--sp-accent:#25483d;--sp-accent-hover:#173c2d;--sp-focus:#b46d20;--sp-warn:#f3e9d5;--sp-sans:system-ui,-apple-system,"Segoe UI",sans-serif}
html:has(.studio-product),.studio-product{overflow-x:clip}
.studio-product{margin:0;color:var(--sp-ink);background:var(--sp-base);font:15px/1.55 var(--sp-sans)}
.studio-product *{box-sizing:border-box;min-width:0}
.studio-product a{color:var(--sp-accent);text-underline-offset:3px}
.studio-product :focus-visible{outline:3px solid var(--sp-focus);outline-offset:3px}
.studio-skip{position:fixed;top:-8rem;left:1rem;z-index:20;background:var(--sp-surface);padding:.75rem}.studio-skip:focus{top:.5rem}
.studio-shell{display:grid;grid-template-columns:236px minmax(0,1fr);max-width:2080px;min-height:100vh;margin:auto}
.studio-rail{position:sticky;top:0;height:100vh;background:var(--sp-rail);color:var(--sp-rail-muted);display:flex;flex-direction:column;padding:26px 18px;gap:24px;overflow-y:auto}
.studio-product .studio-brand{color:var(--sp-surface);text-decoration:none;font-weight:650;font-size:19px;display:flex;gap:10px;align-items:center;line-height:1.25}
.studio-brand small{display:block;font:400 13px var(--sp-sans);letter-spacing:normal;color:var(--sp-rail-muted);margin-top:4px}
.studio-brand-mark{display:grid;place-items:center;background:var(--sp-surface);border-radius:8px;width:45px;height:45px;flex:none}
.studio-brand-mark img{display:block;object-fit:contain}
.studio-rail ul{list-style:none;padding:0;margin:0;display:grid;gap:4px}
.studio-product .studio-rail nav a,.studio-product .studio-rail-account{display:flex;align-items:center;min-height:44px;padding:9px 12px;color:var(--sp-rail-muted);text-decoration:none;border-radius:5px;font-size:14px}
.studio-product .studio-rail a[aria-current="page"],.studio-product .studio-rail nav a:hover{background:var(--sp-rail-active);color:var(--sp-surface)}
.studio-rail-account{margin-top:auto}
.studio-product .studio-main{max-width:1460px;width:100%;margin:0 auto;padding:clamp(18px,3.2vw,48px)}
.studio-product h1,.studio-product h2,.studio-product h3{font-family:var(--sp-sans);line-height:1.25;letter-spacing:-.018em;overflow-wrap:anywhere}
.studio-product h1{font-size:clamp(26px,2.55vw,38px);font-weight:680;margin:0}
.studio-product h2{font-size:20px;font-weight:650;margin:0 0 14px}.studio-product h3{font-size:16px;font-weight:640;margin:0}
.studio-top,.studio-section-head{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}
.studio-top{padding:0 0 22px;border-bottom:1px solid var(--sp-line)}
.studio-top p,.studio-hint,.studio-project-row p,.studio-usage{margin:6px 0;color:var(--sp-muted)}
.studio-notice,.studio-evaluation{border-radius:6px;background:var(--sp-surface);border:1px solid var(--sp-line);padding:12px 16px;margin:18px 0;overflow-wrap:anywhere}
.studio-evaluation{background:var(--sp-warn);border-color:var(--sp-line);font-size:14px}
.studio-product button,.studio-product input,.studio-product select{min-height:44px;border-radius:5px;border:1px solid var(--sp-line);font:inherit;margin:0;padding:9px 11px}
.studio-product button,.studio-product .studio-primary{background:var(--sp-accent);color:var(--sp-surface);border:1px solid var(--sp-accent);font-weight:600;text-decoration:none;min-height:44px;display:inline-flex;align-items:center;justify-content:center;padding:9px 15px;border-radius:5px;max-width:100%;overflow-wrap:anywhere;cursor:pointer}
.studio-product button:hover,.studio-product .studio-primary:hover{background:var(--sp-accent-hover)}
.studio-product .studio-secondary{background:var(--sp-surface);color:var(--sp-accent);border-color:var(--sp-line)}
.studio-product .studio-secondary:hover{background:var(--sp-base)}
.studio-product button:disabled{opacity:.5;cursor:not-allowed}
.studio-product label{display:block;font-weight:600;margin:12px 0 7px;font-size:14px}
.studio-product input,.studio-product select{background:var(--sp-surface);color:var(--sp-ink);margin-top:6px;width:100%;max-width:100%}
.studio-workspace-bar{display:flex;align-items:end;justify-content:space-between;gap:16px;flex-wrap:wrap;background:var(--sp-surface);padding:20px;border:1px solid var(--sp-line);border-radius:7px}
.studio-workspace-bar h2{margin:0 0 4px}.studio-plain-list{padding:0;margin:0;list-style:none;font-size:18px;overflow-wrap:anywhere;font-weight:600}
.studio-workspace-bar label{margin:0;min-width:min(100%,228px)}
.studio-counts{display:flex;flex-wrap:wrap;margin:20px 0 14px;border-block:1px solid var(--sp-line);background:var(--sp-surface);padding:18px 0}
.studio-counts div{flex:1 1 120px;padding:0 22px;border-right:1px solid var(--sp-line)}.studio-counts div:last-child{border:0}
.studio-counts dt{color:var(--sp-muted);font-size:14px}.studio-counts dd{font-size:28px;font-weight:680;margin:3px 0 0;font-variant-numeric:tabular-nums}
.studio-section-head{margin:24px 0 12px}.studio-section-head h2{margin:0}
.studio-text-action{font-weight:650;min-height:44px;display:inline-flex;align-items:center}
.studio-projects{background:var(--sp-surface);border:1px solid var(--sp-line);border-radius:7px}
.studio-project-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(70px,.3fr) auto;align-items:center;gap:18px;padding:19px 22px;border:0;border-bottom:1px solid var(--sp-line);border-radius:0;background:transparent}
.studio-project-row:last-child{border-bottom:0}.studio-project-count{color:var(--sp-muted);white-space:nowrap}
.studio-empty{padding:26px;display:grid;justify-items:start;gap:10px}.studio-empty p{margin:0;color:var(--sp-muted)}
.studio-account-actions{display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin:18px 0}
.studio-signin-panel{max-width:520px;padding:24px;background:var(--sp-surface);border:1px solid var(--sp-line);border-radius:7px;margin:18px 0}
.studio-signin-panel form{display:grid;gap:8px;margin:18px 0}.studio-signin-panel .studio-primary{width:100%}
.studio-work-grid{display:grid;grid-template-columns:minmax(220px,.75fr) minmax(0,1.6fr);grid-template-areas:"context gallery" "context review";gap:16px;margin-top:18px;align-items:start}
.studio-work-grid>article{padding:22px;color:var(--sp-ink);background:var(--sp-surface);border:1px solid var(--sp-line);border-radius:7px}
.studio-context{grid-area:context}.studio-gallery-panel{grid-area:gallery}.studio-review-panel{grid-area:review}
.studio-file-tools{border-top:1px solid var(--sp-line);margin-top:20px;padding-top:6px}
.studio-proof-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;min-width:0}
.studio-proof-tile{margin:0;display:grid;grid-template-rows:auto 1fr;gap:5px;min-width:0}
.studio-proof-frame{aspect-ratio:4/3;background:var(--sp-base);display:grid;place-items:center;border:1px solid var(--sp-line);border-radius:4px;overflow:hidden;color:var(--sp-muted);font-size:12px;text-align:center;padding:4px}
.studio-proof-frame img{width:100%;height:100%;object-fit:contain}
.studio-proof-tile figcaption{font:13px/1.4 var(--sp-sans);overflow-wrap:anywhere}
.studio-proof-tile small{font:12px/1.4 var(--sp-sans);letter-spacing:normal;display:block;color:var(--sp-muted)}
.studio-proof-empty{grid-column:1/-1;color:var(--sp-muted);padding:18px 0;margin:0}
#proof-page-status{color:var(--sp-muted);font-size:13px}
@media(max-width:880px){
 .studio-shell{grid-template-columns:minmax(0,1fr)}.studio-rail{position:static;height:auto;flex-direction:row;align-items:center;flex-wrap:wrap;padding:14px 18px;gap:8px 16px}
 .studio-brand{flex:1 1 180px}.studio-rail nav{order:3;flex-basis:100%;min-width:0}.studio-rail nav ul{display:flex;gap:4px;flex-wrap:wrap}
 .studio-product .studio-rail-account{margin:0;padding:6px;font-size:13px}.studio-rail nav a{padding:7px 10px;min-height:44px}
 .studio-work-grid{grid-template-columns:minmax(0,1fr);grid-template-areas:"context" "gallery" "review"}
}
@media(max-width:480px){.studio-product .studio-main{padding:16px}.studio-top{padding-bottom:16px}.studio-workspace-bar,.studio-work-grid>article,.studio-signin-panel{padding:15px}
 .studio-counts{padding:12px 0}.studio-counts div{flex:1 1 80px;padding:0 11px}.studio-counts dd{font-size:23px}.studio-project-row{grid-template-columns:minmax(0,1fr) auto;gap:5px 10px;padding:14px}
 .studio-project-row a{grid-column:1/-1}.studio-proof-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
 .studio-rail-account{display:none}
}

.studio-notice-ready{background:none!important;border:0!important;padding:0!important;margin:12px 0!important;font-size:14px;color:var(--sp-muted)}
.studio-project-search{max-width:400px;margin-top:12px!important;margin-bottom:12px!important}
#project-search-status{color:var(--sp-muted);font-size:14px}
.studio-import-heading{padding-top:18px;border-top:1px solid var(--sp-line);margin-top:20px}.studio-product .studio-file-tools{border-top:0;padding-top:0;margin-top:12px}.studio-context summary,#gallery-create summary{font-weight:650;cursor:pointer;min-height:44px;padding:8px 0;overflow-wrap:anywhere}.studio-context summary strong{font-size:18px}.studio-context summary span{display:block;padding-left:17px;font-size:13px;font-weight:400;color:var(--sp-muted);margin-top:3px}.studio-gallery-panel .studio-section-head h2{margin-bottom:0}.studio-gallery-panel .studio-section-head{margin-bottom:12px}#gallery-create{margin-bottom:12px}
.studio-product .studio-proof-grid+.studio-account-actions{margin-top:10px}
.studio-product .studio-primary.studio-secondary{background:var(--sp-surface);color:var(--sp-accent);border-color:var(--sp-line)}
.studio-product .studio-primary.studio-secondary:hover{background:var(--sp-base)}
.studio-product input,.studio-product select,.studio-product button.studio-secondary:not(:disabled),.studio-product .studio-primary.studio-secondary{border-color:var(--sp-control-line)}
/* Use an actual in-flow rail in the short viewport; avoid content-hidden skip link in page captures. */
.studio-skip:not(:focus){clip-path:inset(50%);width:1px;height:1px;padding:0;overflow:hidden;top:0}
@media(max-width:700px){
 .studio-rail{padding:12px 16px;gap:5px}
 .studio-rail nav ul{display:flex;gap:5px;flex-wrap:wrap}
 .studio-product .studio-rail nav a{padding:6px 11px}
 .studio-product .studio-rail-account{font-size:12px;padding:0!important}
 .studio-workspace-bar{padding:13px;gap:8px}.studio-workspace-bar h2{font-size:16px}.studio-plain-list{font-size:16px}
 .studio-top{padding-bottom:14px;gap:9px}.studio-top p{margin:4px 0}
 .studio-counts{margin-top:14px;margin-bottom:14px;padding-top:11px;padding-bottom:11px}
 .studio-product .studio-main{padding:14px 16px}
 .studio-section-head{gap:8px}
}
 
.studio-directory .directory-filters{display:grid;grid-template-columns:minmax(150px,1.1fr) minmax(120px,.8fr) minmax(160px,1.15fr) minmax(130px,.8fr) auto;align-items:end;gap:10px}
.studio-directory .directory-filters label{min-width:0;max-width:none;margin:0}.studio-directory .directory-filters button{justify-self:start}
.studio-directory .directory-grid{display:grid;grid-template-columns:minmax(240px,.85fr) minmax(0,1.3fr);gap:15px;align-items:start;margin-top:16px}
.studio-directory .directory-grid[data-profile=true]{grid-template-columns:minmax(0,1fr);max-width:900px}
.studio-directory .directory-results,.studio-directory .directory-editor{background:var(--sp-surface);border:1px solid var(--sp-line);border-radius:7px;padding:18px;min-width:0;overflow-wrap:anywhere}
.studio-directory .directory-record{padding:12px 0;border-bottom:1px solid var(--sp-line)}.studio-directory .directory-record:last-child{border-bottom:0}
.studio-directory .directory-record-button{display:flex;justify-content:flex-start;text-align:left;width:100%;overflow-wrap:anywhere}.studio-directory .directory-record-button[aria-current=true]{border:2px solid var(--sp-accent);background:#e5eee3;color:var(--sp-accent)}
.studio-directory .directory-record-meta{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:7px;font-size:12px;color:var(--sp-muted)}
.studio-directory .directory-stage{display:inline-block;padding:2px 6px;border:1px solid var(--sp-control-line);border-radius:4px;background:#edf1e9;color:var(--sp-accent);font-weight:600}
.studio-directory .directory-stage[data-stage="Awaiting approval"]{background:#f3e9d5;color:#75490d}
.studio-directory .directory-stage[data-stage="Delivered"]{background:#e1ece1;color:#25483d}
.studio-directory .directory-editor textarea{display:block;margin-top:6px;min-height:90px;width:100%;max-width:100%;resize:vertical;font:inherit;border:1px solid var(--sp-control-line);border-radius:5px;padding:10px;color:var(--sp-ink)}
.studio-directory .directory-check{min-height:44px;display:flex;align-items:center;gap:12px}.studio-directory .directory-check input[type=checkbox]{display:inline-block;width:20px;height:20px;min-height:20px;margin:0;flex:none;accent-color:var(--sp-accent);order:-1}
.studio-directory .directory-editor h2{scroll-margin-top:12px}.studio-directory #directory-status:empty{display:none}.studio-directory .directory-record-list>p{overflow-wrap:anywhere}
@media(max-width:1120px){.studio-directory .directory-filters{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:760px){.studio-directory .directory-grid,.studio-directory .directory-grid[data-profile=true]{grid-template-columns:minmax(0,1fr)}.studio-directory .directory-results,.studio-directory .directory-editor{padding:14px}}
 .studio-compact-account .studio-account-short{display:none}
@media(max-width:480px){.studio-directory .directory-filters{grid-template-columns:repeat(2,minmax(0,1fr))}.studio-directory .directory-workspace{grid-column:1/-1}.studio-directory .directory-filters button{width:100%;height:auto}}
@media(max-width:380px){
 .studio-compact-account .studio-account-long{display:none}.studio-compact-account .studio-account-short{display:inline}
 .studio-office .studio-brand,.studio-directory .studio-brand{flex:1 1 auto;min-width:150px}
 .studio-office .studio-rail nav a,.studio-directory .studio-rail nav a{font-size:12px;padding:6px 8px}
}
@media(max-width:340px){.studio-directory .directory-filters{grid-template-columns:minmax(0,1fr)}}
@media(prefers-reduced-motion:reduce){.studio-product *{scroll-behavior:auto!important}}
`;
function browser(){
 const $=id=>document.getElementById(id),say=t=>{$('status').textContent=t};let session,clients=[],projects=[],galleries=[],detail=null,approved=null,busy=false;
 let proofEpoch=0,proofPage=0,proofPageScope=null,proofUrls=[];
 const pageSize=12;
 const releaseProofUrls=()=>{for(const url of proofUrls)URL.revokeObjectURL(url);proofUrls=[];};
 const clearProofs=()=>{proofEpoch++;releaseProofUrls();$('proof-grid').replaceChildren();$('proof-pages').hidden=true;};
 async function previewProofs(){
  clearProofs();if(!detail)return;
  const stamp=proofEpoch,url=gal(),items=detail.latestRevision?.items||[],grid=$('proof-grid');
  if(proofPageScope!==url){proofPageScope=url;proofPage=0;}
  const count=Math.max(1,Math.ceil(items.length/pageSize));proofPage=Math.min(proofPage,count-1);
  if(!items.length){const p=document.createElement('p');p.className='studio-proof-empty';p.textContent='No proof photos yet. Import your first photos above.';grid.append(p);return;}
  $('proof-prev').disabled=proofPage===0;$('proof-next').disabled=proofPage===count-1;$('proof-pages').hidden=count<2;
  $('proof-page-status').textContent='Page '+(proofPage+1)+' of '+count;
  const tasks=items.slice(proofPage*pageSize,(proofPage+1)*pageSize).map(item=>{
    const fig=document.createElement('figure');fig.className='studio-proof-tile';
    const frame=document.createElement('div');frame.className='studio-proof-frame';frame.textContent='Loading proof…';
    const caption=document.createElement('figcaption');caption.textContent=item.fileName;
    if(item.ceremony){const name=document.createElement('small');name.textContent=item.ceremony;caption.append(name);}
    fig.append(frame,caption);grid.append(fig);return {frame,item};
  });
  for(let i=0;i<tasks.length;i+=3){
    if(proofEpoch!==stamp||gal()!==url)return;
    await Promise.all(tasks.slice(i,i+3).map(async({frame,item})=>{
      try{
        const res=await fetch(url+'/proofs/'+encodeURIComponent(item.assetId),{credentials:'same-origin',cache:'no-store',redirect:'error',headers:context()});
        if(!res.ok||res.headers.get('content-type')?.split(';')[0]!=='image/png'){await res.body?.cancel();throw Error('Unavailable');}
        const blob=await res.blob();if(blob.size>4*1024*1024)throw Error('Unavailable');
        if(stamp!==proofEpoch||gal()!==url)return;
        const objectUrl=URL.createObjectURL(blob);proofUrls.push(objectUrl);const img=new Image();
        img.alt='';img.decoding='async';img.src=objectUrl;img.onerror=()=>{if(stamp===proofEpoch)frame.textContent='Proof unavailable';};
        frame.replaceChildren(img);
      }catch{if(stamp===proofEpoch&&gal()===url)frame.textContent='Proof unavailable';}
    }));
  }
 }
 $('proof-prev').onclick=()=>{if(proofPage>0){proofPage--;void previewProofs();}};
 $('proof-next').onclick=()=>{if(detail&&proofPage+1<Math.ceil((detail.latestRevision?.items.length||0)/pageSize)){proofPage++;void previewProofs();}};
 window.addEventListener('pagehide',clearProofs);
 window.addEventListener('pageshow',e=>{if(e.persisted)void act(connect);});
 const path=()=>'/api/studios/'+encodeURIComponent($('studio').value),gal=()=>path()+'/galleries/'+encodeURIComponent($('gallery').value);
 const context=()=>session?.subject?{'x-studio-context':encodeURIComponent(session.subject)}:{};
 const api=async(url,{method='GET',body,raw}={})=>{
  const headers={...(url==='/api/session'?{}:context()),...(raw?{'Content-Type':'image/png'}:body?{'Content-Type':'application/json'}:{})};
  const r=await fetch(url,{method,credentials:'same-origin',cache:'no-store',headers,body:raw??(body?JSON.stringify(body):undefined)});
  let data;try{data=await r.json()}catch{}
  if(!r.ok){const e=Error(data?.error||'Studio unavailable');e.status=r.status;throw e}
  return data;
 };
 const options=(id,items,preferred,requireChoice=false)=>{
  const el=$(id),old=preferred??el.value;el.replaceChildren();
  if(!items.length){el.append(new Option('None yet',''));return}
  for(const o of items)el.append(new Option(o.name,o.id));
  if(items.some(o=>o.id===old))el.value=old;
  else if(requireChoice){const choose=new Option('Choose a '+id,'');choose.disabled=true;el.prepend(choose);el.value='';}
 };
 function hidePass(){$('out').value='';$('outlabel').hidden=true;$('open-private-review').hidden=true;$('open-private-review').removeAttribute('href');}
 function clearImportIssues(){$('import-issues').replaceChildren();$('import-feedback').hidden=true;}
 function clearInputs(){for(const id of ['new-client','new-project','new-gallery','ceremony','files','folder'])$(id).value='';clearImportIssues();}
 function clearReview(){clearProofs();$('jump-import').hidden=true;if($('album-entry')){$('album-entry').hidden=true;$('album-entry').removeAttribute('href');$('album-entry-status').hidden=true;$('album-entry-status').textContent='';}detail=null;approved=null;$('summary').textContent='';$('grants').replaceChildren();$('csv').disabled=$('export').disabled=true;$('upload').disabled=true;}
 function clearStudio(){
  $('studio-context-details').open=true;$('studio-context-current').textContent='Choose where to work';$('gallery-create').open=true;
  if($('proof-usage-status'))$('proof-usage-status').textContent='';
  $('studio-tools').hidden=true;clients=[];projects=[];galleries=[];
  for(const id of ['client','project','gallery'])options(id,[]);
  clearInputs();clearReview();hidePass();
 }
 function clearSession(){session=null;$('desk-sign-in').hidden=true;$('evaluation-notice').hidden=true;$('review-restriction').hidden=true;$('team-entry').hidden=true;$('workspace').hidden=true;options('studio',[]);clearStudio();}
 const preferred=(scope,kind,which,id)=>scope?scope[kind]:which===kind?id:null;
 async function load(which,id,scope=null){
  const sid=$('studio').value;if(!sid)return;
  const base=path();$('studio-tools').hidden=true;
  try{
   const next=await Promise.all(['clients','projects','galleries'].map(async k=>(await api(base+'/'+k))[k]));
   if($('studio').value!==sid)throw Error('Studio selection changed. Refresh studio access.');
   [clients,projects,galleries]=next;
   options('client',clients,preferred(scope,'client',which,id),!!scope);
   await projectsFor(which,id,scope);$('studio-tools').hidden=false;
  }catch(e){clearStudio();throw e;}
 }
 async function projectsFor(which,id,scope=null){
  options('project',projects.filter(p=>p.clientId===$('client').value),preferred(scope,'project',which,id),!!scope);
  await galleriesFor(which,id,scope);
 }
 async function galleriesFor(which,id,scope=null){
  options('gallery',galleries.filter(g=>g.projectId===$('project').value),preferred(scope,'gallery',which,id),!!scope);
  const client=clients.find(c=>c.id===$('client').value),project=projects.find(p=>p.id===$('project').value);
  $('studio-context-current').textContent=[client?.name,project?.name].filter(Boolean).join(' · ')||'Choose where to work';
  if(!project)$('studio-context-details').open=true;
  $('gallery-create').open=!$('gallery').value||!matchMedia('(max-width:700px)').matches;
  await refresh();
 }
 async function refresh(){
  clearReview();if(!$('gallery').value){hidePass();return;}
  const url=gal();
  try{
   const [next,approval,grants]=await Promise.all([api(url),api(url+'/couple-approval'),api(url+'/grants')]);
   if(url!==gal())throw Error('Gallery selection changed. Refresh review status.');
   detail=next;approved=approval.approval;$('upload').disabled=false;$('jump-import').hidden=false;void previewProofs();
   $('summary').textContent=detail.currentVersion?'Revision '+detail.currentVersion+' · '+detail.latestRevision.items.length+' photos':'No photos yet';
   $('csv').disabled=$('export').disabled=!approved;
   const album=$('album-entry');
   if(album?.tagName==='A'){
     const hint=$('album-entry-status');
     if(approved?.version===next.currentVersion&&approved?.assetIds?.length){
       const ready=await api('/desk/album-capabilities').then(x=>x.albumEditor===true).catch(()=>false);
       if(url!==gal()||detail!==next||approved!==approval.approval)return;
       if(ready){
         album.href='/desk/album/#'+new URLSearchParams({studio:$('studio').value,project:next.projectId,gallery:next.id,revision:String(approved.version)});
         album.hidden=false;
       }else{hint.textContent='The album editor is unavailable right now. Refresh review status to check again.';hint.hidden=false;}
     }else{hint.textContent='Approve the current photo selection before opening the album editor.';hint.hidden=false;}
   }
   for(const note of approved?.notes||[]){
     const row=document.createElement('p');
     row.textContent='Retouching · '+note.assetId+' · '+note.text;
     $('grants').append(row);
   }
   for(const g of grants.grants){
    const row=document.createElement('p');
    row.textContent=g.role+' · v'+g.version+' · '+(g.revoked?'revoked':g.expiresAt<Date.now()/1000?'expired':new Date(g.expiresAt*1000).toLocaleString());
    if(!g.revoked){
     const button=document.createElement('button');button.textContent='Revoke';
     button.onclick=()=>act(async()=>{await api(url+'/grants/'+g.id,{method:'DELETE'});hidePass();await refresh();say('Pass revoked.');});
     row.append(' ',button);
    }
    $('grants').append(row);
   }
  }catch(e){clearReview();hidePass();throw e;}
 }
 async function act(f){
  if(busy)return;busy=true;
  const ws=$('workspace'),reload=$('reload-access');ws.inert=true;reload.disabled=true;
  try{return await f();}catch(e){if(e.status===401||e.status===403&&e.message==='Account changed. Refresh access.')clearSession();if(e.status===401){$('desk-sign-in').hidden=false;say('Sign in to your verified Shubhavele account to open Studio.');}else say(e.message);}
  finally{busy=false;ws.inert=false;reload.disabled=false;}
 }
 for(const [label,plural] of [['client','clients'],['project','projects'],['gallery','galleries']])$('add-'+label).onclick=()=>act(async()=>{const input=$('new-'+label),name=input.value.trim();if(!name)throw Error('Enter a '+label+' name.');const body={name};if(label==='project'){body.clientId=$('client').value;if(!body.clientId)throw Error('Create a client first.')}if(label==='gallery'){body.projectId=$('project').value;if(!body.projectId)throw Error('Create a project first.')}const row=await api(path()+'/'+plural,{method:'POST',body});input.value='';hidePass();await load(label,row.id);say('Created '+label+'.')});
 class LocalPhotoProblem extends Error {}
 async function prepare(f){
  if(!['image/jpeg','image/png'].includes(f.type)||f.size>30*1024*1024)throw new LocalPhotoProblem('Use JPEG or PNG files no larger than 30 MiB.');
  const raw=await f.arrayBuffer(),hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),v=>v.toString(16).padStart(2,'0')).join('');
  let im;try{im=await createImageBitmap(f)}catch{throw new LocalPhotoProblem('Choose a readable JPEG or PNG.')}
  try{if(im.width*im.height>50000000)throw new LocalPhotoProblem('This exceeds 50 MP. Resize a copy first.');const scale=Math.min(1,1200/Math.max(im.width,im.height)),cv=document.createElement('canvas');cv.width=Math.max(1,Math.round(im.width*scale));cv.height=Math.max(1,Math.round(im.height*scale));cv.getContext('2d',{alpha:false}).drawImage(im,0,0,cv.width,cv.height);const proof=await new Promise(resolve=>cv.toBlob(resolve,'image/png'));
   if(!proof)throw new LocalPhotoProblem('Could not create a PNG preview. Try importing the same file again.');
   if(proof.size>4*1024*1024)throw new LocalPhotoProblem('The PNG preview exceeds 4 MiB. Resize a copy before importing.');
   return {assetId:'sha256:'+hash,fileName:f.name,proof}}finally{im.close()}}
 async function storedProofReadable(url){
  try{
   const response=await fetch(url,{credentials:'same-origin',cache:'no-store',redirect:'error',headers:context()});
   if(!response.ok||response.headers.get('Content-Type')?.split(';',1)[0].trim().toLowerCase()!=='image/png'){
    await response.body?.cancel();return false;
   }
   const image=await createImageBitmap(await response.blob());image.close();return true;
  }catch{return false}
 }
 if($('proof-usage'))$('proof-usage').onclick=()=>act(async()=>{
  const status=$('proof-usage-status'),studio=$('studio').value;
  status.textContent='';
  if(!studio){status.textContent='Choose a workspace first.';return}
  try{
   const {allowance}=await api(path()+'/galleries?usage');
   if(studio!==$('studio').value)return;
   const knownCount=n=>Number.isSafeInteger(n)&&n>=0;
   const knownExpiry=Number.isSafeInteger(allowance?.expiresAt)&&Number.isFinite(new Date(allowance.expiresAt*1000).getTime());
   status.textContent=allowance&&knownCount(allowance.storedBytes)&&knownCount(allowance.limitBytes)&&knownExpiry
     ? (Math.round(allowance.storedBytes/1000000*10)/10)+' MB used of '+(allowance.limitBytes/1000000)+' MB'
       +(knownCount(allowance.storedPhotos)&&knownCount(allowance.limitPhotos)?'. '+allowance.storedPhotos+' of '+allowance.limitPhotos+' photos.':'')
       +' Ends '+new Date(allowance.expiresAt*1000).toLocaleString()
     : 'Proof storage allowance unavailable.';
  }catch{status.textContent='Proof storage details are available to the active Studio owner.'}
 });
 $('files').onchange=()=>{$('folder').value='';clearImportIssues()};
 $('folder').onchange=()=>{$('files').value='';clearImportIssues()};
 $('upload').onclick=()=>act(async()=>{if(!detail)throw Error('Create or select a gallery first.');const fs=[...$('files').files,...($('folder').files||[])];if(!fs.length||fs.length>25)throw Error('Select between one and 25 photos per batch.');clearImportIssues();const url=gal(),items=[...(detail.latestRevision?.items||[])],seen=new Set(items.map(x=>x.assetId));let added=0,ok=0,kept=0,failed=0;
 for(const [i,file] of fs.entries()){say('Preparing '+(i+1)+' of '+fs.length+' · '+file.name);let p;
  try{p=await prepare(file)}catch(e){
   // Local preparation has not written a gallery revision or proof for this file.
   const issue=document.createElement('li');
   issue.textContent='File '+(i+1)+': '+file.name+' · '+(e instanceof LocalPhotoProblem?e.message:'Could not read or prepare this file. Reselect it.');
   $('import-issues').append(issue);$('import-feedback').hidden=false;failed++;continue;
  }
  if(!seen.has(p.assetId)){if(items.length>=2500)throw Error('This gallery already has 2,500 proofs.');const ceremony=$('ceremony').value.trim();items.push({assetId:p.assetId,fileName:p.fileName,...(file.webkitRelativePath?{sourcePath:file.webkitRelativePath}:{}),...(ceremony?{ceremony}:{})});try{await api(url+'/revisions',{method:'POST',body:{expectedVersion:detail.currentVersion,items}});detail.currentVersion++;detail.latestRevision={items:[...items]};seen.add(p.assetId);added++}catch(e){await refresh();throw e}}
 const proofUrl=url+'/proofs/'+encodeURIComponent(p.assetId);
 try{await api(proofUrl,{method:'PUT',raw:p.proof});ok++}catch(e){
  if(e.status!==409){await refresh();throw e}
  if(!await storedProofReadable(proofUrl)||gal()!==url){await refresh();throw Error('Could not confirm the existing proof. Keep the original and refresh the gallery before retrying.')}
  ok++;kept++;
 }}
 if(!failed)$('folder').value=$('files').value='';hidePass();await refresh();say(ok+(ok===1?' proof ready; ':' proofs ready; ')+added+' added to the gallery.'+
  (failed?' '+failed+(failed===1?' file not imported.':' files not imported.')+' See Files to check.':'')+
  (kept===1?' Existing proof kept; it was not replaced.':kept>1?' '+kept+' existing proofs kept; none were replaced.':'')+
  (added?' Earlier revision passes no longer open.':''))});
 $('issue').onclick=async()=>{
  const out=await act(async()=>{
   if(session?.evaluation&&session.evaluation.privateReview!==true)throw Error('Private evaluation review is unavailable.');
   if(!detail?.currentVersion)throw Error('Import photos first.');
   const g=await api(gal()+'/grants',{method:'POST',body:{version:detail.currentVersion,role:$('role').value,expiresInHours:Number($('hours').value)}});
   await refresh();
   const url=new URL(g.reviewPath,location.origin);
   if(url.origin!==location.origin||url.username||url.password||url.pathname!=='/review/')throw Error('Unexpected review link.');
   if(session?.evaluation?.guestAccess===false){
    url.searchParams.set('evaluation','1');
    const link=$('open-private-review');link.href=url.href;link.hidden=false;
    say('Private evaluation review ready. Open it while signed in.');return link;
   }
   const field=$('out');field.value=url.href;$('outlabel').hidden=false;
   say('Pass created. Send it privately to the intended recipient.');return field;
  });
  // act() makes the desk inert until the status refresh finishes. Focus only
  // after that lock clears, and do not take focus from an unrelated control.
  if(out&&(document.activeElement===document.body||document.activeElement===$('issue'))){out.focus();if(typeof out.select==='function')out.select();}
 };
 $('export').onclick=()=>downloadApproved(false);
 $('csv').onclick=()=>downloadApproved(true);
 function downloadApproved(csv){return act(async()=>{
 const studio=$('studio').value,gallery=$('gallery').value,project=$('project').value,url=gal();
 if(!studio||!gallery||!project)throw Error('Choose a project gallery first.');
 const current=()=>$('studio').value===studio&&$('gallery').value===gallery&&$('project').value===project;
 await refresh();
 if(!current()||detail?.id!==gallery||detail.projectId!==project)throw Error('Gallery changed. Refresh and try again.');
 const final=approved;
 if(!final||!Number.isSafeInteger(final.version)||final.version<1||!Array.isArray(final.assetIds)||!final.assetIds.length)
   throw Error('No couple approval for this revision.');
 const revision=await api(url+'/revisions/'+final.version);
 if(!current()||revision?.version!==final.version||!Array.isArray(revision.items))
   throw Error('Approved gallery revision unavailable. Refresh and try again.');
 const byId=new Map(revision.items.map(x=>[x.assetId,x]));
 if(byId.size!==revision.items.length||new Set(final.assetIds).size!==final.assetIds.length)
   throw Error('Approved gallery revision could not be matched. Refresh and try again.');
 const records=final.assetIds.map(assetId=>{
   const a=byId.get(assetId);
   if(!a)throw Error('Approved gallery revision could not be matched. Refresh and try again.');
   return {assetId,fileName:a.fileName,...(a.sourcePath?{sourcePath:a.sourcePath}:{}),...(a.ceremony?{ceremony:a.ceremony}:{}),...(/^sha256:[a-f0-9]{64}$/.test(assetId)?{sourceSHA256:assetId.slice(7)}:{})};
 });
 const doc={studio,gallery,project,revision:final.version,approvedAt:final.approvedAt,records};
 const cell=value=>{
   let text=String(value??'');
   if(/^[\s\uFEFF]*[=+@-]/u.test(text)||/^[\t\r\n]/.test(text))text="'"+text;
   return '"'+text.replaceAll('"','""')+'"';
 };
 const columns=['revision','approvedAt','assetId','fileName','sourcePath','sourceSHA256','ceremony'];
 const content=csv?[columns,...records.map(r=>[final.version,final.approvedAt,r.assetId,r.fileName,r.sourcePath,r.sourceSHA256,r.ceremony])].map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n':JSON.stringify(doc,null,2);
 const objectUrl=URL.createObjectURL(new Blob([content],{type:csv?'text/csv;charset=utf-8':'application/json'}));
 const link=document.createElement('a');link.href=objectUrl;link.download='approved-gallery-v'+final.version+(csv?'.csv':'.json');link.click();
 setTimeout(()=>URL.revokeObjectURL(objectUrl),2000);say('Downloaded the approved file list (revision '+final.version+').');
 });}
 async function connect(){
  const previous=session?.subject?{subject:session.subject,studio:$('studio').value,client:$('client').value,project:$('project').value,gallery:$('gallery').value}:null;
  clearSession();say('Checking studio access…');session=await api('/api/session');
  $('team-entry').hidden=session?.teamAdmin!==true;
  if(session?.teamAdmin===true&&!session.studios?.length){say('Team access confirmed. Manage owner activation here; no photographer workspace is assigned.');return;}
  if(!session?.studios?.length)throw Error('Your account has no active studio access. Ask the Shubhavele team.');
  // Only restored IDs freshly returned to the same verified subject are eligible.
  // A missing member of the old hierarchy must not imply a different target.
  const initial=new URLSearchParams(location.search);
  const deep=initial.getAll('studio').length===1?{studio:initial.get('studio'),client:initial.get('client')||'',project:initial.get('project')||'',gallery:initial.get('gallery')||''}:null;
  const scope=previous?.subject===session.subject?previous:(previous?null:deep);
  const trial=session.evaluation;
  for(const item of document.querySelectorAll('[data-commercial-module]'))item.hidden=!!trial&&({operations:trial.bookings!==true,directory:trial.directory!==true,events:trial.eventRecords!==true,costing:true}[item.dataset.commercialModule]!==false);
  const privateReview=trial?.guestAccess===false;
  const reviewReady=!trial||privateReview&&trial.privateReview===true;
  $('evaluation-notice').hidden=!trial;
  if(trial)$('evaluation-notice').textContent='Evaluation access: '+trial.maxPhotos+' proof photos, '+(trial.maxBytes/1e9)+' GB; expires '+new Date(trial.expiresAt*1000).toLocaleString()+'. Use sample files only.';
  $('review-restriction').hidden=!trial;
  $('review-restriction').textContent=reviewReady?'Evaluation review links work only while signed in to this account. Do not send links to clients.':'Private evaluation review is not available right now. You can still import and organise proof photos.';
  $('issue').disabled=!reviewReady;$('issue').hidden=!reviewReady;
  $('issue').textContent=privateReview?'Create private evaluation review':'Create review pass';
  options('studio',session.studios,scope?.studio,!!scope);
  $('workspace').hidden=false;
  if(!$('studio').value){say('Choose a studio you can access before continuing.');return;}
  await load(null,null,scope);
  if(scope?.project&&$('project').value===scope.project&&matchMedia('(max-width:700px)').matches)$('studio-context-details').open=false;
  const missing=scope&&['client','project','gallery'].some(id=>scope[id]&&$(id).value!==scope[id]);
  say(missing?'The previous client, project or gallery selection is no longer available. Choose where to work before importing.':'Private studio connected.');
 }
 $('reload-access').onclick=()=>act(connect);
 $('refresh').onclick=()=>act(async()=>{await refresh();say('Review status refreshed.');});
 $('studio').onchange=()=>act(async()=>{clearStudio();say('Loading selected studio…');await load();say('Private studio connected.');});
 const switchScope=fn=>()=>act(async()=>{proofPage=0;clearInputs();clearReview();hidePass();await fn();});
 $('client').onchange=switchScope(projectsFor);
 $('project').onchange=switchScope(galleriesFor);
 $('gallery').onchange=switchScope(async()=>{
  if($('gallery').value&&matchMedia('(max-width:700px)').matches&&!$('new-gallery').value)$('gallery-create').open=false;
  await refresh();
 });
 act(connect).then(()=>{
  const start=new URLSearchParams(location.search);
  if(start.getAll('start').length===1&&start.get('start')==='project'&&!$('studio-tools').hidden){
   $('studio-context-details').open=true;($('client').value?$('new-project'):clients.length?$('client'):$('new-client')).focus();
  }
 });
}
const js='('+browser.toString()+')();';
export function deskPage(request,path,enabled=false,albumEnabled=false,events=false,directory=false,quota=false,costing=false,studioAuth=false,bookingsOnly=false,directoryOnly=false,eventRecords=false,bookingManagers=false){
 const extra = (studioAuth?'<li><a href="/desk/sign-in/">Studio account</a></li>':'')
   +(enabled?'<li data-commercial-module="operations"><a href="/desk/operations/"'+(bookingsOnly?' aria-label="Bookings &amp; calendar"':'')+'>'+(bookingsOnly?'Bookings':'Studio access &amp; calendar')+'</a></li>':'')
   +(directory?'<li data-commercial-module="directory"><a href="/desk/directory/"'+(directoryOnly?' aria-label="Studio directory"':'')+'>'+(directoryOnly?'Directory':'Studio directory')+'</a></li>':'')
   +(events?'<li data-commercial-module="events"><a href="/desk/events/"'+(eventRecords?' aria-label="Event workspace"':'')+'>'+(eventRecords?'Events':'Guest releases')+'</a></li>':'')
   +(costing?'<li data-commercial-module="costing"><a href="/desk/costing/">Event costing</a></li>':'');
 const quotaBox=quota?'<div><button class="studio-secondary" id="proof-usage" type="button">Check proof storage</button><p id="proof-usage-status" role="status"></p></div>':'';
 const shell=html.replace('<!--studio-extra-nav-->',extra).replace('<!--studio-quota-->',quotaBox);
 const page=albumEnabled?shell.replace('Download approved file list</button>','Download approved file list</button><a id="album-entry" class="studio-primary" hidden>Design album from approved originals</a><p id="album-entry-status" role="status" class="studio-hint" hidden></p>'):shell;
 if(request.method!=='GET')return null;const pair={...(enabled?officePages:{}),'/desk/':['text/html',page],'/desk/client.js':['application/javascript',js],'/desk/style.css':['text/css',css+productCSS]}[path];if(!pair)return null;
 const contents=bookingsOnly&&path==='/desk/operations/'?pair[1]
  .replace('Studio access &amp; calendar','Bookings &amp; calendar')
  .replace('class="studio-product studio-office"','class="studio-product studio-office" data-mode="evaluation-bookings"')
  .replace('href="/desk/operations/">Bookings &amp; access','href="/desk/operations/" aria-label="Bookings &amp; calendar">Bookings')
  .replace('Bookings &amp; Studio access','Bookings &amp; calendar')
  .replace('Schedule ceremonies, assign project access and manage bookings.','Schedule ceremonies for your private evaluation workspace. Use sample client and project details; only your account can schedule here.'):bookingManagers&&path==='/desk/operations/'?pair[1].replace('class="studio-product studio-office"','class="studio-product studio-office" data-booking-managers="enabled"'):pair[1];
return new Response(contents,{headers:{'content-type':pair[0]+'; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff','content-security-policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'"}})}

function studioOffice() {
  const $ = (id) => document.getElementById(id),
    root = $("office"),
    status = $("message"),personal=document.body.dataset.mode==="evaluation-bookings",
    bookingManagers=document.body.dataset.bookingManagers==="enabled"&&!personal;
  let studio = "",
    session,
    busy = false,
    epoch = 0,
    bookingDirty=()=>false;
  const mayLeaveBooking=()=>!bookingDirty()||confirm("You have unsaved booking changes. Discard them before leaving this ceremony?");
  const say = (text) => (status.textContent = text);
  const node = (tag, text) => {
    const e = document.createElement(tag);
    e.textContent = text;
    return e;
  };
  function button(parent, label, run) {
    const el = node("button", label);
    el.type = "button";
    el.className="studio-secondary";
    el.onclick = () => act(run);
    parent.append(el);
    return el;
  }
  async function api(url, body, method = body ? "POST" : "GET", allowMissing = false) {
    const generation = epoch;
    const res = await fetch("/api/" + url, {
      method,
      cache: "no-store",
      redirect: "error",
      headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(session && url!=="session"?{"x-studio-context":encodeURIComponent(session.subject)}:{}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = res.status === 204 ? {} : await res.json().catch(()=>({}));
    if (generation !== epoch) throw Error("Access changed");
    if (!res.ok) {
      if (res.status===404&&allowMissing)return null;
      if (res.status===401)$("office-sign-in").hidden=false;
      if (res.status === 401 || res.status === 403 || res.status === 404)
        root.replaceChildren();
      const conflicts = data.conflicts
        ?.map((x) => x.ceremony + " · " + new Date(x.starts).toLocaleString())
        .join(", ");
      throw Error(
        conflicts
          ? "Staff conflict with " + conflicts + ". Change the time or crew."
          : data.error || "Refresh access and retry.",
      );
    }
    return data;
  }
  async function act(fn) {
    if (busy) return;
    busy = true;
    root.inert = true;$("refresh").disabled=true;
    say("Checking…");
    const current = epoch;
    try {
      const msg = await fn();
      if (current === epoch) say(msg || "");
    } catch (e) {
      if (current === epoch)
        say(
          e instanceof TypeError
            ? "Connection lost. Refresh before repeating a change."
            : e.message,
        );
    } finally {
      if (current === epoch) {
        root.inert = false;$("refresh").disabled=false;
        busy = false;
      }
    }
  }
  function form(parent, markup, submit) {
    const f = document.createElement("form");
    f.innerHTML = markup;
    f.onsubmit = (e) => {
      e.preventDefault();
      act(() => submit(Object.fromEntries(new FormData(f))));
    };
    parent.append(f);
    return f;
  }
  const mine = "studio-requests",
    queue = "team/studio-requests";
  async function intake() {
    const list = await api(mine);
    const area = $("requests");
    area.replaceChildren(node("h2", "Studio access"));
    if (list.length) {
      const latest = list[0];
      area.append(node("p", latest.name + " · " + latest.state));
      if (list.length>1) {
        const previous=node("details",""); previous.append(node("summary","Application history"));
        for(const row of list.slice(1)) previous.append(node("p",row.name+" · "+row.state+" · "+new Date(row.submittedAt*1000).toLocaleDateString()));
        area.append(previous);
      }
      if (latest.state === "pending") {
        button(area, "Withdraw request", async () => {
          await api(mine + "/" + latest.id, { state: "withdrawn" });
          await intake();
          return "Request withdrawn.";
        });
        return latest;
      }
      if(latest.state==="declined") area.append(node("p","Check your business name and purchase with the team before submitting a new request."));
      if (latest.state === "approved" && !session.studios.some(x=>x.id===latest.studioId))
        area.append(
          node(
            "p",
            "Use the private link from the team to activate your Studio. If it expired, ask the team for a replacement.",
          ),
        );
    }
    let target=area;
    if(session.studios.length) {
      target=node("details","");target.append(node("summary","Request another Studio"));area.append(target);
    }
    form(
      target,
      '<label>Studio name<input name="name" required maxlength="160"></label><button>Request Studio access</button>',
      async (body) => {
        try {
          await api(mine, body);
        } catch (error) {
          if (!(error instanceof TypeError)) throw error;
          const result = await intake();
          if (result?.state === "pending" && result.name === body.name.trim())
            return "Request confirmed after connection loss. No need to submit again.";
          throw error;
        }
        await intake();
        return "Request received. The team will review your purchase.";
      },
    );
  }
  async function operator(after = 0) {
    const [rows, spaces] = await Promise.all([
      api(queue + "?after=" + after),
      api("team/workspaces"),
    ]);
    const team = $("team");
    team.replaceChildren(node("h2", "Purchase review"));
    const recovery = node("a", "Check or replace an activation link");
    recovery.href = "/activate/team/";
    team.append(recovery);
    if (!rows.length) team.append(node("p", "No requests waiting."));
    for (const row of rows) {
      const block = node("section", "");
      team.append(block);
      block.append(
        node("h3", row.name),
        node("p", "Verified account · " + row.applicant),
      );
      const f = form(
        block,
        '<label>Verified purchase reference<input name="reference" required maxlength="200"></label><button>Approve purchase</button>',
        async ({ reference }) => {
          const prepared = await api("team/studios", {
            purchaseReference: reference,
            name: row.name,
            ownerSubject: row.applicant,
          });
          await api(queue + "/" + row.id, {
            state: "approved",
            studioId: prepared.id,
          });
          await operator();
          const panel = $("issue");
          panel.replaceChildren(node("p", row.name + " · " + row.applicant));
          button(panel, "Issue 24-hour link", async () => {
            const result = await api(
              "team/studios/" + prepared.id + "/activation",
              { expectedGeneration: 0 },
            );
            const input = node("input", "");
            input.readOnly = true;
            input.setAttribute("aria-label", "Private activation link");
            input.value = new URL(result.activationPath, location.origin).href;
            panel.replaceChildren(input);
            button(panel, "Hide link", () => panel.replaceChildren());
            input.focus();
            input.select();
            return "Share privately with the verified owner. No message was sent.";
          });
          return "Purchase verified. Issue the link below.";
        },
      );
      button(f, "Decline request", async () => {
        await api(queue + "/" + row.id, { state: "declined" });
        await operator();
        return "Request declined.";
      });
    }
    if (rows.length === 50)
      button(team, "Next requests", () => operator(rows.at(-1).id));
    if (after) button(team, "First requests", () => operator());
    const controls = $("controls");
    controls.replaceChildren(node("h2", "Workspace access"));
    for (const s of spaces) {
      const paused = s.paused === 1;
      const workspace = node("section", "");
      controls.append(workspace);
      workspace.append(node("p", s.name + " · " + s.owner));
      button(
        workspace,
        paused ? "Restore workspace" : "Suspend workspace",
        async () => {
          if (
            !confirm(
              (paused
                ? "Restore eligible memberships for "
                : "Suspend access and revoke review links and project invitations for ") +
                s.name +
                "?",
            )
          )
            return;
          await api("team/workspaces", {
            studioId: s.id,
            revision: s.revision,
          });
          await operator();
          return "Workspace access updated.";
        },
      );
      const staffPath = "team/studios/" + encodeURIComponent(s.id) + "/members";
      const roster = node("section", "");
      workspace.append(roster);
      async function showStaff(cursor="") {
        const {staff,next}=await api(staffPath+"?after="+encodeURIComponent(cursor));
        roster.replaceChildren(node("h3", "Studio staff"));
        if(!staff.length)roster.append(node("p","No staff records."));
        if(!paused)form(roster,
          '<label>Staff account ID<input name="subject" maxlength="300" required></label><button>Add staff</button>',
          async({subject})=>{
            await api(staffPath,{subject:subject.trim()});
            await showStaff();
            return "Staff access added.";
          });
        for(const member of staff){
          const row=node("div","");
          roster.append(row);
          row.append(node("p",member.subject+" · "+member.state));
          if(member.state!=="revoked")button(row,"Revoke "+member.subject,async()=>{
            if(!confirm("Remove this person's Studio access?"))return;
            await api(staffPath+"/"+encodeURIComponent(member.subject),undefined,"DELETE");
            await showStaff(cursor);
            return "Staff access revoked.";
          });
        }
        if(next)button(roster,"More staff",()=>showStaff(next));
        if(cursor)button(roster,"First staff page",()=>showStaff());
      }
      button(workspace,"Manage staff",()=>showStaff());
    }
  }
  async function start() {
    if(!mayLeaveBooking())return "Unsaved booking kept.";
    bookingDirty=()=>false;
    const previous=session?{subject:session.subject,studio,client:$("client")?.value||"",project:$("project")?.value||""}:null;
    root.replaceChildren();$("office-sign-in").hidden=true;$("office-operator-link").hidden=true;document.getElementById("office-directory-link")?.parentElement.remove();
    session = await api("session");
    if(personal&&(session.evaluation?.bookings!==true||session.teamAdmin!==false||session.studios?.length!==1)){
      root.replaceChildren();throw Error("Evaluation booking access is unavailable. Return to your Studio account or refresh access.");
    }
    if(personal&&session.evaluation.directory===true){
      const nav=document.querySelector(".studio-rail nav ul");if(!document.getElementById("office-directory-link")){const li=node("li",""),link=node("a","Directory");link.setAttribute("aria-label","Studio directory");link.id="office-directory-link";link.href="/desk/directory/";li.append(link);nav.append(li);}
    }
    root.innerHTML =
      '<div id="workspace" hidden></div><div id="issue"></div><div class="row office-access-grid"><article id="team" hidden></article><article id="controls" hidden></article><article id="requests" hidden></article><article id="assigned" hidden></article></div>';
    if(personal){/* Exact active owner scope; do not call operator, access intake or assignments. */}
    else if (session.teamAdmin) {
      $("office-operator-link").hidden=false;
      $("team").hidden = $("controls").hidden = false;
      await operator();
    } else {
      $("requests").hidden = false;
      await intake();
    }
    const assigned = personal?[]:await api("assignments");
    if (assigned.length) {
      const box = $("assigned");
      box.hidden = false;
      box.append(node("h2", "My projects"));
      for (const a of assigned) {
        box.append(node("p", a.studio + " · " + (a.project||"Project invitation")));
        if (!a.accepted)
          button(box, "Accept project", async () => {
            await api("assignments", { id: a.id });
            await start();
            return "Project accepted.";
          });
        else box.append(node("strong", "Assigned · view only"));
      }
    }
    if (!session.studios.length) return;
    const workspace = $("workspace");
    workspace.hidden=false;
    workspace.innerHTML =
      '<div class="studio-workspace-bar"><label>Workspace<select id="choose"></select></label><p class="studio-usage" id="office-scope-summary"></p></div><div id="planning" class="studio-ops-planning"></div>';
    const sameSubject=previous?.subject===session.subject,eligible=sameSubject&&session.studios.some(s=>s.id===previous.studio);
    if(session.studios.length>1||(sameSubject&&!eligible))$("choose").add(new Option("Choose a workspace",""));
    for (const s of session.studios) $("choose").add(new Option(s.name, s.id));
    $("choose").value=eligible?previous.studio:!sameSubject&&session.studios.length===1?session.studios[0].id:"";
    $("choose").onchange = () => {
      if(!mayLeaveBooking()){$("choose").value=studio;say("Unsaved booking kept.");return;}
      bookingDirty=()=>false;act(plan);
    };
    return await plan(eligible?previous:null);
  }
  async function plan(scope=null) {
    studio = $("choose").value;
    const area = $("planning");
    area.replaceChildren();$("office-scope-summary").textContent="";
    if(!studio){area.append(node("p","Choose a workspace to see its bookings."));return;}
    const base = "studios/" + encodeURIComponent(studio) + "/",
      grants = "assignments/" + encodeURIComponent(studio);
    // Restricted booking context precedes any ordinary owner client/project/team reads.
    const bookingContext=bookingManagers?await api(base+"booking-context",undefined,"GET",true):null;
    const manager=bookingContext?.role==="booking-manager";
    if(bookingManagers){
      document.querySelector(".studio-top h1").textContent=manager?"Bookings & calendar":"Bookings & Studio access";
      document.querySelector(".studio-top p").textContent=manager?"Schedule ceremonies, assign photographers and manage bookings.":"Schedule ceremonies, assign project access and manage bookings.";
    }
    let clients=[],projects,staff;
    if(manager){
      if(!Array.isArray(bookingContext.projects)||!Array.isArray(bookingContext.members))throw Error("Refresh booking access.");
      projects=bookingContext.projects;staff={members:bookingContext.members};
    }else{
      const [clientRows,projectRows]=await Promise.all([api(base+"clients"),api(base+"projects")]);
      clients=clientRows.clients;projects=projectRows.projects;
      // Evaluation session is server-verified owner-only and singleton.
      // The existing booking API rechecks its time-aware membership per read/write.
      staff=personal?{members:[{subject:session.subject}]}:await api(grants,undefined,"GET",true);
      if(!staff||staff.access==="staff"){
        area.append(node("p", "Open Gallery delivery for your Studio work."));
        return;
      }
    }
    const contextMarkup=manager?`<div class="office-layout office-context-layout"><article id="office-projects"><h2>Booking workspace</h2><p>Booking manager · Schedule ceremonies and assign photographers. The Studio owner manages project access and other Studio settings.</p><label>Booking project<select id="project"></select></label></article></div>`:`<div class="office-layout office-context-layout"><article id="office-projects"><div class="studio-section-head"><h2>Clients &amp; projects</h2><a id="office-open-gallery" class="studio-text-action" href="/desk/">Open gallery desk</a></div>
    <div class="office-form-grid"><label>Client<select id="client"></select></label><label>Project<select id="project"></select></label></div>
    <div class="office-form-grid"><form id="newclient"><label>New client<input name="name" required maxlength="160"></label><button class="studio-secondary">Add client</button></form>
    <form id="newproject"><label>New project<input name="name" required maxlength="160"></label><button class="studio-secondary">Add project</button></form></div>
    <form id="rename"><label>Client display name<input name="name" required maxlength="160"></label><button class="studio-secondary">Rename client</button></form></article>
    <article id="crew"><h2>Project team</h2><p>Invite an approved, verified account to view the selected project. Invitations expire after 24 hours.</p>
    <form id="invite"><label>Account ID<input name="recipient" required maxlength="300"></label><button>Invite to project</button></form><div id="people"></div></article></div>`;
    area.innerHTML=contextMarkup+`<div class="office-layout office-calendar-layout"><article><div class="studio-section-head"><h2>Calendar</h2><button id="new" type="button">New ceremony</button></div>
    <p class="studio-hint">Select a period in this device’s time zone. Each booking shows its event time zone.</p>
    <div class="office-form-grid"><label>View<select id="range"><option value="month">Monthly</option><option value="week">Week from date</option><option value="day">Daily</option><option value="upcoming">Next 90 days</option></select></label><label id="date-row" hidden>Start date<input id="date" type="date"></label><label id="month-row">Month<input id="month" type="month" required></label></div>
    <form id="calendar-search" class="office-form-grid"><label>${manager?"Search ceremonies or projects":"Search ceremonies, projects or clients"}<input type="search" id="search" maxlength="160"></label>
    <label>Booking status<select id="booking-state"><option value="">All statuses</option><option value="enquiry">Enquiry</option><option value="tentative">Tentative</option><option value="confirmed">Confirmed</option><option value="cancelled">Cancelled</option><option value="delivered">Delivered</option></select></label>
    <button class="studio-secondary">Search bookings</button></form><div id="agenda" aria-label="Bookings"></div>
    <button id="more" class="studio-secondary" hidden type="button">More ceremonies</button></article><article id="editor" aria-label="Booking editor"></article></div>`;
    if(personal)$("crew").remove();
    const select = (id, rows, wanted, forceChoice=false) => {
      const el=$(id);el.replaceChildren(new Option(id==="client"?"Choose a client":"Choose a project",""), ...rows.map(x=>new Option(x.name,x.id)));
      el.value=rows.some(x=>x.id===wanted)?wanted:(!forceChoice&&rows.length===1?rows[0].id:"");
    };
    const client = $("client"),
      project = $("project");
    function contextSummary(){
      const p=projects.find(x=>x.id===project.value);
      if(manager){
        $("office-scope-summary").textContent=p?p.name:"Choose a booking project.";
        area.dataset.hasProjects=String(projects.length>0);$("new").disabled=!projects.length;return;
      }
      const c=clients.find(x=>x.id===client.value);
      $("office-scope-summary").textContent=c?(p?c.name+" · "+p.name:c.name+" · Choose a project."):"Choose a client and project.";
      $("office-open-gallery").href="/desk/?"+new URLSearchParams({studio,...(c?{client:c.id}:{}),...(p?{project:p.id}:{})});
      area.dataset.hasProjects=String(projects.length>0);$("new").disabled=!projects.length;
    }
    function people() {
      contextSummary();if(personal||manager)return;
      $("invite").querySelector("button").disabled=!project.value;
      $("people").replaceChildren();
      const rows=staff.assignments.filter(x=>x.projectId===project.value);
      if(!rows.length)$("people").append(node("p",project.value?"No project invitations yet.":"Choose a project before inviting an account."));
      for (const a of rows) {
        $("people").append(
          node(
            "p",
            a.recipient +
              " · " +
              (a.accepted
                ? "Accepted"
                : a.created * 1000 + 86400000 <= Date.now()
                  ? "Expired"
                  : "Invited"),
          ),
        );
        button($("people"), "Remove access", async () => {
          await api(grants, { remove: a.id });
          staff.assignments = staff.assignments.filter((x) => x.id !== a.id);
          people();
          return "Project access removed.";
        });
      }
    }
    let syncPristineProject=()=>{};
    function pick(wanted,forceChoice=false) {
      if(manager){select("project",projects,wanted,forceChoice);contextSummary();return;}
      select("project",projects.filter(p=>p.clientId===client.value),wanted,forceChoice);
      if(!personal)$("invite").reset();
      people();
      $("rename").hidden = !client.value;
      $("rename").elements.name.value = clients.find(x=>x.id===client.value)?.name||"";
      $("newproject").querySelector("button").disabled = !client.value;
      if(!personal)$("invite").querySelector("button").disabled = !project.value;
      contextSummary();
    }
    function submit(id, fn) {
      $(id).onsubmit = (e) => {
        e.preventDefault();
        act(() => fn(Object.fromEntries(new FormData($(id)))));
      };
    }
    if(!manager){
    submit("newclient", async (body) => {
      const row = await api(base + "clients", body);
      clients.push(row);
      select("client", clients,row.id);
      pick();
      $("newclient").reset();
      return "Client saved.";
    });
    submit("rename", async (body) => {
      const row=clients.find(x=>x.id===client.value);
      const result=await api(base+"clients/"+encodeURIComponent(row.id),{name:body.name,previous:row.name},"PUT");
      row.name=result.name;
      client.selectedOptions[0].textContent=row.name;
      $("rename").elements.name.value=row.name;
      return "Client name updated.";
    });
    submit("newproject", async (body) => {
      const p = await api(base + "projects", {
        ...body,
        clientId: client.value,
      });
      projects.push(p);
      pick(p.id);
      $("newproject").reset();
      if(!bookingDirty())edit();
      return "Project saved.";
    });
    if(!personal)submit("invite", async (body) => {
      await api(grants, { ...body, projectId: project.value });
      staff.assignments = (await api(grants)).assignments;
      people();
      $("invite").reset();
      return "Invitation available in the recipient’s Studio desk.";
    });
    select("client", clients,scope?.client,!!scope);
    client.onchange = () => {pick();syncPristineProject();};
    }
    pick(scope?.project,!!scope);
    const scopeChanged=!!scope&&((!manager&&scope.client&&client.value!==scope.client)||(scope.project&&project.value!==scope.project));
    project.onchange = () => {people();if(!personal&&!manager)$("invite").reset();syncPristineProject();};
    if(bookingContext?.role==="owner"&&!manager&&!personal){
      const panel=node("section","");panel.id="booking-manager-designations";$("crew").append(panel);
      const designationPath=base+"booking-manager-designations";
      async function showDesignations(){
        const result=await api(designationPath);
        if(!Array.isArray(result?.records))throw Error("Refresh booking manager access.");
        if(!panel.isConnected)return;
        panel.replaceChildren(node("h3","Booking managers"),node("p","Approve booking-specific access for an active Studio member. Access loss requires fresh approval. This does not grant project administration or payment access."));
        const actions=new Map();
        const active=staff.members.map(m=>m.subject).filter(subject=>subject!==session.subject);
        const subjects=[...new Set([...active,...result.records.map(r=>r.subject)])];
        if(!subjects.length)panel.append(node("p","No other active Studio members."));
        for(const subject of subjects){
          const record=result.records.find(r=>r.subject===subject),approved=record?.recordedState==="approved";
          const row=node("div","");panel.append(row);
          row.append(node("p",subject+" · "+(approved?"Approved for bookings":record?.recordedState==="invalidated"?"Access lost — fresh approval required":record?.recordedState==="revoked"?"Booking access revoked":"Not approved for bookings")));
          if(!active.includes(subject))continue;
          const state=approved?"revoked":"approved",verb=approved?"Revoke":"Approve";
          const opener=button(row,verb+" booking manager · "+subject,async()=>{
            const focusEpoch=epoch;
            let target=opener;
            try{
              if(!confirm(verb+" booking-specific access for "+subject+"?"))return "Booking manager designation unchanged.";
              const saved=await api(designationPath,{subject,state,expectedRevision:record?.revision||0});
              if(saved?.subject!==subject||saved?.recordedState!==state||saved?.revision!==(record?.revision||0)+1)
                throw Error("Booking manager designation could not be confirmed. Refresh access.");
              const heading=node("h3","Booking manager designation confirmed");heading.tabIndex=-1;target=heading;
              panel.replaceChildren(heading,node("p","Updating designation status…"));
              const message=approved?"Booking manager access revoked.":"Booking manager access approved.";
              try{
                const updated=await showDesignations();
                target=updated?.get(subject)||panel.querySelector("h3");
                if(target?.tagName==="H3")target.tabIndex=-1;
              }catch{return message+" Refresh access before another designation change.";}
              return message;
            }finally{
              // Restore only the explicit designation task after act releases inert; never steal outside focus.
              requestAnimationFrame(()=>{
                if(focusEpoch===epoch&&!root.inert&&panel.isConnected&&target?.isConnected&&panel.contains(target)&&
                  (document.activeElement===document.body||document.activeElement===document.documentElement))target.focus();
              });
            }
          });
          actions.set(subject,opener);
        }
        return actions;
      }
      await showDesignations();
    }
    const month = $("month"),
      agenda = $("agenda"),
      editor = $("editor");
    const local = (ms) =>
      new Date(ms - new Date(ms).getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16);
    month.value = local(Date.now()).slice(0, 7);
    let rows = [], filters = {q:"",state:""};
    function render() {
      agenda.replaceChildren();
      for (const row of rows) {
        const label =
          row.details.ceremony +
          " · " +
          (projects.find((p) => p.id === row.projectId)?.name || "") +
          " · " +
          row.state;
        const day = node("section", "");day.className="office-booking-row";
        agenda.append(day);
        const open=button(day,label,async()=>{
          // An explicit calendar selection replaces the editor. Restore the task focus after act releases inert.
          const focusEpoch=epoch;
          let target=open;
          try {
            const result=await historyFor(row.id);
            if(!result&&editor.isConnected){
              const heading=editor.querySelector("h2");
              if(heading){heading.tabIndex=-1;target=heading;}
            }
            return result;
          } finally {
            requestAnimationFrame(()=>{
              if(focusEpoch===epoch&&!root.inert&&target.isConnected&&
                (target===open||target===editor.querySelector("h2"))&&
                (document.activeElement===document.body||document.activeElement===document.documentElement))target.focus();
            });
          }
        });open.className="studio-secondary office-booking-open";
        const detail=node("div","");detail.className="office-booking-details";
        const time=node("p",wall(row.starts,row.details.timeZone).replace('T',' ')+' – '+wall(row.ends,row.details.timeZone).replace('T',' ')+' '+(row.details.timeZone||'local'));
        const state=node("span",row.state);state.className="office-status";if(["enquiry","tentative","confirmed","cancelled","delivered"].includes(row.state))state.dataset.state=row.state;
        detail.append(time,state);day.append(detail);
      }
      if (!agenda.children.length)
        agenda.append(node("p", "No matching ceremonies in this period."));
    }
    $('date').value=local(Date.now()).slice(0,10);
    async function calendar(more=false) {
      const range=$('range').value;
      $('date-row').hidden=!['week','day'].includes(range);
      $('month-row').hidden=range!=='month';
      const from=range==='upcoming'?new Date():new Date((range==='month'?month.value+'-01':$('date').value)+'T00:00');
      if(!Number.isFinite(from.getTime()))throw Error('Choose a date.');
      const to=new Date(from);
      if(range==='month')to.setMonth(from.getMonth()+1);
      else to.setDate(from.getDate()+({week:7,day:1,upcoming:90})[range]);
      if(!more){rows=[];agenda.replaceChildren(node("p","Loading bookings…"));}
      if(!more)filters={q:$("search").value,state:$("booking-state").value};
      const params=new URLSearchParams({...filters,from:String(from.getTime()),to:String(to.getTime()),offset:String(rows.length)});
      let page;
      try {page=await api(base+'bookings?'+params);}catch(e){if(!more)agenda.replaceChildren(node("p","Could not load bookings. Check the connection and repeat the search."));throw e;}
      rows.push(...page);$('more').hidden=page.length<100;render();
    }
    $('range').onchange=$('date').onchange=()=>act(()=>calendar());
    $('more').onclick=()=>act(()=>calendar(true));
    month.onchange = () => act(calendar);
    $("calendar-search").onsubmit = event => {
      event.preventDefault();
      act(()=>calendar());
    };
    $("booking-state").onchange = () => act(()=>calendar());
    async function historyFor(id,force=false) {
      if(!force&&!mayLeaveBooking())return "Unsaved booking kept.";
      const history = await api(base + "bookings/" + id);
      if(!Array.isArray(history)||!history[0]||typeof history[0]!=="object"||Array.isArray(history[0])||typeof history[0].id!=="string"||!history[0].id.trim()||history[0].id!==id)throw Error("Booking history could not be confirmed. Refresh the calendar and try again.");
      edit(history[0]);
      const list = node("section", "");list.className="office-history";
      editor.append(list);
      const historyHeading=node("h3", "Booking history");
      list.append(historyHeading);
      function append(items) {
        let firstSummary=null;
        for (const r of items) {
          list.append(
            node(
              "p",
              "#" +
                r.revision +
                " · " +
                r.state +
                " · " +
                "Ceremony start: " + wall(r.starts,r.details?.timeZone).replace("T"," ") + " " + (r.details?.timeZone||"(device time)") +
                " · Recorded: " + new Date(r.recorded*1000).toISOString().replace("T"," ").slice(0,19) + " UTC · " + r.actor +
                (r.reason ? " · " + r.reason : ""),
            ),
          );
          const recorded=node("details","");
          const summary=node("summary","Recorded details for revision #"+r.revision);
          if(!firstSummary)firstSummary=summary;
          recorded.append(
            summary,
            node("p","Ceremony end: "+wall(r.ends,r.details?.timeZone).replace("T"," ")+" "+(r.details?.timeZone||"(device time)")),
            node("p","Photographers: "+(Array.isArray(r.crew)&&r.crew.length?r.crew.join(", "):"None recorded")),
          );
          if(r.details?.depositReference)recorded.append(node("p","Deposit reference (external only): "+r.details.depositReference));
          if(r.details?.terms)recorded.append(node("p","Agreed terms: "+r.details.terms));
          list.append(recorded);
        }
        if (items.length === 100) {
          const older = button(list, "Earlier changes", async () => {
            const focusEpoch=epoch;
            let target=older;
            try {
              const next = await api(
                base + "bookings/" + id + "?before=" + items.at(-1).revision,
              );
              older.remove();
              target=append(next)||historyHeading;
              if(target===historyHeading)target.tabIndex=-1;
            } finally {
              // The earlier-page control may be removed. Continue in the same history after act releases inert.
              requestAnimationFrame(()=>{
                if(focusEpoch===epoch&&!root.inert&&editor.isConnected&&editor.contains(list)&&
                  target.isConnected&&list.contains(target)&&
                  (document.activeElement===document.body||document.activeElement===document.documentElement))target.focus();
              });
            }
          });
        }
        return firstSummary;
      }
      append(history);
    }
    function wall(ms,zone){
      let parts;
      try {parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(ms);}
      catch {throw Error('Use a time zone such as Asia/Kolkata.');}
      const t=Object.fromEntries(parts.map(x=>[x.type,x.value]));
      return t.year+'-'+t.month+'-'+t.day+'T'+t.hour+':'+t.minute;
    }
    function instant(value,zone){
      const stamp=Date.parse(value+'Z'),candidates=new Set();
      for(const sample of [stamp-86400000,stamp,stamp+86400000]){
        const ms=stamp+sample-Date.parse(wall(sample,zone)+'Z');
        if(wall(ms,zone)===value)candidates.add(ms);
      }
      if(candidates.size!==1)throw Error('The time is skipped or repeated in this zone. Choose an unambiguous time.');
      return [...candidates][0];
    }
    function edit(row) {
      syncPristineProject=()=>{};
      const key = row?.id || crypto.randomUUID(),
        path = base + "bookings/" + key;
      let attemptedSave=false;
      async function saveBooking(body) {
        const receiptEpoch=epoch,receiptActor=session.subject,receiptStudio=studio;
        const stillCurrent=()=>receiptEpoch===epoch&&session?.subject===receiptActor&&studio===receiptStudio&&editor.isConnected;
        const terminal = ["cancelled", "delivered"].includes(body.state);
        const details = ["ceremony","location","notes","deliverables","terms","timeZone","depositReference"];
        const matches = current => current?.id === key &&
          current.revision === body.expectedRevision + 1 &&
          current.actor === session.subject &&
          current.projectId === (row?.projectId || body.projectId) &&
          current.state === body.state &&
          (current.reason || "") === (body.reason || "").trim() &&
          (terminal || (current.starts === body.starts && current.ends === body.ends &&
            JSON.stringify(current.crew) === JSON.stringify(body.crew) &&
            details.every(k => (current.details?.[k] || "") === (body[k] || "").trim())));
        const unconfirmed=()=>Error("The booking could not be confirmed. Open its history before retrying.");
        try {
          attemptedSave=true;
          const current=await api(path, body);
          if(!matches(current))throw unconfirmed();
          return current;
        } catch (error) {
          if (!(error instanceof TypeError)) throw error;
          // Read back the same booking, without replaying a mutation or allocating a new ID.
          const fresh=!row&&body.expectedRevision===0;
          const receipt=await api(path,undefined,"GET",fresh);
          if(fresh&&receipt===null){
            // The 404 is ambiguous: the fresh local key may be absent, or authority may have been lost.
            // Retain only user-entered data after fresh booking authority and exact project checks. Never infer that no write occurred.
            try {
              if(!stillCurrent())throw unconfirmed();
              const params=new URLSearchParams({from:String(body.starts),to:String(body.ends)});
              const authorizedRows=await api(base+"bookings?"+params);
              if(!Array.isArray(authorizedRows)||!stillCurrent())throw unconfirmed();
              const currentProjects=await api(base+(manager?"booking-context":"projects"));
              if((manager&&currentProjects?.role!=="booking-manager")||!Array.isArray(currentProjects?.projects)||!currentProjects.projects.some(p=>p?.id===body.projectId)||!stillCurrent())throw unconfirmed();
            } catch {
              if(receiptEpoch===epoch){root.replaceChildren();bookingDirty=()=>false;}
              throw Error("Booking access could not be reverified. Refresh access.");
            }
            // Explicit retry uses this same stable key and expected revision zero; the server rechecks authority and revision.
            const retry=editor.querySelector("form button"),retryForm=retry?.form;
            requestAnimationFrame(()=>{
              if(stillCurrent()&&!root.inert&&retry?.isConnected&&retryForm===editor.querySelector("form")&&
                retry.form===retryForm&&retryForm.elements.projectId.value===body.projectId&&
                (document.activeElement===document.body||document.activeElement===document.documentElement))retry.focus();
            });
            throw Error("The booking could not be confirmed. Your entered details are kept. Retry this same booking when ready.");
          }
          const [current] = receipt;
          if (!matches(current)) throw unconfirmed();
          return {...current, recovered:true};
        } finally {
          // Authorization handling may already have removed this private form. Do not let a detached draft block Refresh access.
          if(receiptEpoch===epoch&&!editor.isConnected)bookingDirty=()=>false;
        }
      }
      async function refreshAfterBooking(saved, message, resetPeriod=false) {
        // The authorized write receipt is separate from the subsequent reads. Never leave a stale mutation form active after confirmation.
        bookingDirty=()=>false;
        editor.replaceChildren(node("h2","Booking update confirmed"),node("p","Updating calendar and history…"));
        if(resetPeriod){
          $('range').value='month';
          month.value=local(saved.starts).slice(0,7);
          $("search").value="";$("booking-state").value="";
        }
        try {
          await calendar();
          await historyFor(key,true);
        } catch {
          // Authorization failures already clear the root in api(). Do not restore a private editor into it.
          if(editor.isConnected)editor.replaceChildren(node("h2","Booking update confirmed"),node("p","Refresh access before editing this booking again."));
          return message+" Calendar or history could not be refreshed. Refresh access before another change.";
        } finally {
          // The submitted control may have been removed. Focus the new receipt only after act() releases the inert office.
          const heading=editor.isConnected?editor.querySelector("h2"):null;
          if(heading){
            heading.tabIndex=-1;
            const focusEpoch=epoch;
            requestAnimationFrame(()=>{
              // A later action, authorization change, or intentional focus on another control takes precedence.
              if(focusEpoch===epoch&&!root.inert&&heading.isConnected&&heading===editor.querySelector("h2")&&
                (document.activeElement===document.body||document.activeElement===document.documentElement))heading.focus();
            });
          }
        }
        return message;
      }
      bookingDirty=()=>false;
      editor.replaceChildren(
        node("h2", row ? row.details.ceremony : "New ceremony"),
      );
      if (!projects.length) {
        editor.append(node("p", manager?"Ask the Studio owner to create a booking project.":"Create a client and project first."));
        if(!manager){const setup=node("a","Create a client or project");setup.href="#office-projects";setup.className="studio-text-action";editor.append(setup);}
        return;
      }
      if (row && ["cancelled", "delivered"].includes(row.state)) {
        editor.append(node("p", "Booking " + row.state));
        if(row.details.terms)editor.append(node("p","Agreed terms: "+row.details.terms));
        if(row.details.depositReference)editor.append(node("p","Deposit reference (external only): "+row.details.depositReference));
        return;
      }
      const unavailableCrew=(row?.crew||[]).filter(subject=>!staff.members.some(member=>member.subject===subject));
      const f = form(
        editor,
        `<label>Booking project<select name="projectId" required></select></label>
       <label>Ceremony<input name="ceremony" required maxlength="160"></label>
       <label>Event time zone<input name="timeZone" required></label><p></p><label>Starts<input name="starts" type="datetime-local" required></label>
       <label>Ends<input name="ends" type="datetime-local" required></label>
       <fieldset><legend>Photographers</legend></fieldset>
       <label>Status<select name="state"></select></label>
       <label>Location<input name="location"></label><label>Deliverables<input name="deliverables"></label>
       <label>Agreed terms<input name="terms"></label>
       <label>Deposit reference (external only)<input name="depositReference" maxlength="1000" aria-describedby="deposit-reference-hint"></label>
       <p id="deposit-reference-hint" class="studio-hint">Reference only. No payment is collected or refunded here. Do not enter card or bank details.</p>
       <label>Internal notes<input name="notes"></label>
       <button>Save ceremony</button>`,
        async (data) => {
          const starts=instant(data.starts,data.timeZone),ends=instant(data.ends,data.timeZone);
          if (
            ends <= starts ||
            wall(starts,data.timeZone) !== data.starts ||
            wall(ends,data.timeZone) !== data.ends
          )
            throw Error("Check the local start and end times.");
          const crew = new FormData(f).getAll("crew");
          if (data.state === "confirmed" && !crew.length)
            throw Error("Choose a photographer.");
          if(unavailableCrew.length&&!confirm("Previously recorded photographers are not selectable in the current roster. Saving removes their assignments from this booking: "+unavailableCrew.join(", ")+". Save the selected crew?"))
            return "Unsaved booking kept. Photographer assignments were not changed.";
          const body = {
            ...data,
            starts,
            ends,
            crew,
            expectedRevision: row?.revision || 0,
          };

          const saved = await saveBooking(body);
          return refreshAfterBooking(saved,saved.recovered ? "Ceremony saved. Confirmed from history after connection loss." : "Ceremony saved.",true);
        },
      );
      f.querySelector("p").textContent = "Use the local time at the venue.";
      f.elements.timeZone.value=Intl.DateTimeFormat().resolvedOptions().timeZone;
      const fields = f.elements;
      fields.projectId.add(new Option("Choose a booking project", ""));
      for (const p of projects)
        fields.projectId.add(
          new Option(
            manager?p.name:p.name + " · " + clients.find((c) => c.id === p.clientId)?.name,
            p.id,
          ),
        );
      fields.projectId.value = row?.projectId || project.value;
      fields.projectId.disabled = !!row;
      for (const state of ["enquiry", "tentative", "confirmed"].slice(
        row?.state === "confirmed" ? 2 : row?.state === "tentative" ? 1 : 0,
      ))
        fields.state.add(new Option(state, state));
      for (const m of staff.members) {
        const label = node(
          "label",
          m.subject === session.subject ? "Me" : m.subject,
        );
        const c = node("input", "");
        c.type = "checkbox";
        c.name = "crew";
        c.value = m.subject;
        c.checked = row
          ? row.crew.includes(m.subject)
          : m.subject === session.subject;
        label.prepend(c);
        f.querySelector("fieldset").append(label);
      }
      if(unavailableCrew.length){
        const warning=node("p","Previously recorded photographers not selectable in the current roster: "+unavailableCrew.join(", ")+". Refresh access if the roster changed. Saving the selected crew removes these assignments.");
        warning.className="studio-hint";warning.id="booking-unavailable-crew";
        const group=f.querySelector("fieldset");group.setAttribute("aria-describedby",warning.id);group.append(warning);
      }
      if (row) {
        for (const [k, v] of Object.entries(row.details))
          if (fields.namedItem(k)) fields.namedItem(k).value = v;
        fields.starts.value = wall(row.starts,fields.timeZone.value);
        fields.ends.value = wall(row.ends,fields.timeZone.value);
        form(
          editor,
          '<label>Cancellation reason<input name="reason" required maxlength="500"></label><p id="booking-cancel-saved-revision-hint" class="studio-hint">Cancellation uses the last saved booking. Unsaved ceremony edits will not be saved. Recorded availability is released; saved time, crew, terms and external deposit reference remain in history. No payment is collected or refunded.</p><button aria-describedby="booking-cancel-saved-revision-hint">Cancel booking</button>',
          async (data) => {
            if (!confirm("Cancel the last saved booking and release its recorded availability? Unsaved ceremony edits will not be saved. Saved time, crew, terms and external deposit reference remain in history. No payment is collected or refunded.")) return;
            const saved=await saveBooking({
              ...data,
              state: "cancelled",
              expectedRevision: row.revision,
            });
            return refreshAfterBooking(saved,"Booking cancelled.");
          },
        );
        if (!manager&&row.state === "confirmed")
          button(editor, "Mark delivered", async () => {
            if (!confirm("Record delivery and close this booking?")) return;
            const saved=await saveBooking({
              state: "delivered",
              expectedRevision: row.revision,
            });
            return refreshAfterBooking(saved,"Delivery recorded.");
          });
      }
      const draftState=node("p","No unsaved changes.");draftState.className="studio-hint";
      draftState.setAttribute("aria-live","polite");f.insertBefore(draftState,f.querySelector("button"));
      const signature=()=>JSON.stringify([...editor.querySelectorAll("form")].map(form=>[...new FormData(form)]));
      let initial=signature();
      bookingDirty=()=>signature()!==initial;
      // A workspace project choice may only rebind the same pristine, mounted new form.
      // A recorded or dirty ceremony remains scoped to its exact editor project.
      if(!row)syncPristineProject=()=>{
        if(attemptedSave||!editor.isConnected||!f.isConnected||editor.querySelector("form")!==f||fields.projectId.disabled||bookingDirty())return;
        fields.projectId.value=projects.some(p=>p.id===project.value)?project.value:"";
        initial=signature();
      };
      const noteChange=()=>{draftState.textContent=bookingDirty()?"Unsaved booking changes. Save to keep this ceremony.":"No unsaved changes.";};
      for(const form of editor.querySelectorAll("form")){form.addEventListener("input",noteChange);form.addEventListener("change",noteChange);}
    }
    $("new").onclick = () => {
      if(!mayLeaveBooking()){say("Unsaved booking kept.");return;}
      edit();
      const input=editor.querySelector("input");if(input)input.focus();else editor.scrollIntoView({block:"start"});
    };
    edit();
    await calendar();
    return scopeChanged?"The previous client or project is no longer available. Choose where to work.":undefined;
  }
  function clear() {
    epoch++;
    busy = false;
    root.replaceChildren();
    session = null;bookingDirty=()=>false;
    $("refresh").disabled=false;say("Refresh to verify access.");
  }
  window.addEventListener("beforeunload",event=>{if(bookingDirty()){event.preventDefault();event.returnValue="";}});
  window.addEventListener("pagehide", clear);
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) act(start);
  });
  $("refresh").onclick = () => act(start);
  act(start);
}

const officePages={
 '/desk/operations/':['text/html',`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Studio access &amp; calendar · Shubhavele</title><link rel="stylesheet" href="/desk/style.css"><link rel="stylesheet" href="/desk/operations.css"></head><body class="studio-product studio-office"><a class="studio-skip" href="#studio-main">Skip to schedule</a><div class="studio-shell"><aside class="studio-rail"><a class="studio-brand" href="/desk/home/"><span class="studio-brand-mark"><img src="/brand/brand-symbol.webp" width="36" height="36" alt=""></span><span>Shubhavele<small>Photo Studio</small></span></a><nav aria-label="Studio navigation"><ul><li><a href="/desk/home/">Projects</a></li><li><a href="/desk/">Galleries</a></li><li><a aria-current="page" href="/desk/operations/">Bookings &amp; access</a></li></ul></nav><a class="studio-rail-account studio-compact-account" href="/app/" aria-label="My Shubhavele account"><span class="studio-account-long">My Shubhavele account</span><span class="studio-account-short">Account</span></a></aside><main class="studio-main" id="studio-main" tabindex="-1"><header class="studio-top"><div><h1>Bookings &amp; Studio access</h1><p>Schedule ceremonies, assign project access and manage bookings.</p></div><button id="refresh" class="studio-secondary">Refresh access</button></header><p id="message" role="status" class="studio-notice" aria-live="polite"></p><p id="office-sign-in" hidden><a class="studio-primary" href="/app/?entry=studio">Sign in and return to Studio</a></p><p id="office-operator-link" hidden><a href="/activate/team/">Team activation &amp; recovery</a></p><div id="office"></div></main></div><script src="/desk/operations.js" defer></script></body></html>`],
 '/desk/operations.js':['application/javascript','('+studioOffice.toString()+')();'],
 '/desk/operations.css':['text/css',`
.studio-office .studio-ops-planning{display:flex;flex-direction:column;gap:14px;margin-top:16px}
.studio-office[data-mode="evaluation-bookings"] .office-context-layout{grid-template-columns:minmax(0,1fr)}
.studio-office .office-layout{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,.9fr);align-items:start;gap:14px}
.studio-office .studio-ops-planning[data-has-projects=true] .office-calendar-layout{order:-1}
.studio-office .office-layout>article,.studio-office .office-access-grid>article{background:var(--sp-surface);border:1px solid var(--sp-line);border-radius:7px;padding:18px;min-width:0;align-self:start}
.studio-office #workspace{margin-bottom:17px}.studio-office .office-access-grid{align-items:start;margin-top:12px}.studio-office #message:empty,.studio-office #issue:empty,.studio-office .row:not(:has(article:not([hidden]))){display:none}
.studio-office #issue:not(:empty){background:var(--sp-warn);padding:14px;border:1px solid var(--sp-line);border-radius:6px;margin-top:12px}
.studio-office input,.studio-office select,.studio-office textarea{border-color:var(--sp-control-line)}.studio-office button.studio-secondary:not(:disabled){border-color:var(--sp-control-line)}
.studio-office .office-form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 12px;align-items:end}
.studio-office .office-form-grid form{min-width:0}.studio-office .office-form-grid>button{justify-self:start}
.studio-office #calendar-search{padding-bottom:13px;border-bottom:1px solid var(--sp-line);margin-bottom:8px}
.studio-office #calendar-search button{margin-top:5px}.studio-office #editor form>button,.studio-office #office-projects form>button,.studio-office #invite button{margin-top:6px}
.studio-office #editor form{margin:0 0 14px}.studio-office #editor fieldset{border:1px solid var(--sp-control-line);border-radius:5px;padding:10px}
.studio-office input[type=checkbox]{display:inline-block;width:20px;min-height:20px;margin:0 8px 0 0;vertical-align:middle;accent-color:var(--sp-accent)}
.studio-office #editor fieldset input[name=crew]{flex:0 0 20px}
.studio-office fieldset label{display:flex;align-items:center;min-height:44px;margin:0;overflow-wrap:anywhere}
.studio-office #people p,.studio-office .office-history p{overflow-wrap:anywhere;font-size:14px}
.studio-office .office-booking-row{padding:11px 0;border-bottom:1px solid var(--sp-line);margin:0}
.studio-office .office-booking-open{display:flex;text-align:left;justify-content:flex-start;width:100%;height:auto;min-height:44px;white-space:normal;overflow-wrap:anywhere}
.studio-office .office-booking-details{display:flex;justify-content:space-between;gap:6px;align-items:center;flex-wrap:wrap}.studio-office .office-booking-details p{font-size:12px;color:var(--sp-muted);margin:8px 0}
.studio-office .office-status{display:inline-block;padding:3px 8px;border:1px solid var(--sp-control-line);background:#f1f3ee;border-radius:4px;font-size:12px;font-weight:600;text-transform:capitalize}
.studio-office .office-status[data-state=confirmed],.studio-office .office-status[data-state=delivered]{background:#e1ece1;color:#25483d}.studio-office .office-status[data-state=tentative],.studio-office .office-status[data-state=enquiry]{background:#f3e9d5;color:#75490d}.studio-office .office-status[data-state=cancelled]{background:#f7e4de;color:#813d2c}
.studio-office #more{margin-top:12px}.studio-office .office-history{border-top:1px solid var(--sp-line);padding-top:14px;margin-top:16px}.studio-office .office-history p{border-left:2px solid var(--sp-line);padding-left:10px}
.studio-office details{margin:6px 0}.studio-office summary{min-height:32px;padding:6px 0;cursor:pointer;font-weight:600}
.studio-office #office-projects,.studio-office #editor{scroll-margin-top:12px}
@media(max-width:950px){.studio-office .office-layout{grid-template-columns:minmax(0,1fr)}}
@media(max-width:600px){.studio-office .office-layout>article,.studio-office .office-access-grid>article{padding:13px}.studio-office .office-form-grid{grid-template-columns:minmax(0,1fr)}.studio-office .studio-top{gap:8px}.studio-office .office-layout .studio-section-head h2{margin:0}.studio-office .office-booking-open{width:100%}}
`]
};
