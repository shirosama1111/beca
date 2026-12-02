(() => {
 const token=localStorage.getItem('token');let user={};try{user=JSON.parse(localStorage.getItem('authUser')||'{}')}catch(_){}
 if(!token||!['ADMIN','DEVELOPER'].includes(user.role)){location.href='/login.html';return;}
 const headers={'Content-Type':'application/json','Authorization':`Bearer ${token}`}, root=document.getElementById('reports'), status=document.getElementById('status');
 async function load(){root.textContent='Đang tải…';try{const r=await fetch('/api/reports/pending-approval',{headers});if(!r.ok)throw Error(`HTTP ${r.status}`);const data=await r.json();root.innerHTML=data.length?data.map(x=>`<article class="item"><div><b>#${x.id} — ${esc(x.title)}</b><div class="muted">${esc(x.description||'')}</div><div>Trạng thái: PENDING · Ưu tiên: chưa có</div></div><button class="btn btn-primary" data-approve="${x.id}">Duyệt & phân loại</button></article>`).join(''):'Không còn báo cáo chờ duyệt.';}catch(e){root.textContent='Không tải được danh sách: '+e.message;}}
 function esc(s){const d=document.createElement('div');d.textContent=s||'';return d.innerHTML;}
 root.addEventListener('click',async e=>{const b=e.target.closest('[data-approve]');if(!b)return;b.disabled=true;try{const r=await fetch(`/api/reports/${b.dataset.approve}/approve`,{method:'POST',headers,body:JSON.stringify({})});if(!r.ok)throw Error(await r.text());status.textContent='Đã duyệt báo cáo và gửi thông báo cho người tạo.';load();}catch(err){status.textContent='Duyệt thất bại: '+err.message;b.disabled=false;}});
 document.getElementById('refresh').addEventListener('click',load);load();
})();
