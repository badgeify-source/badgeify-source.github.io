/* BADGEIFY finance search + expense reports — isolated module */
(function(){
  "use strict";
  const U=window;
  const safeText=v=>String(v==null?"":v);
  const escHtml=v=>typeof U.esc==="function"?U.esc(safeText(v)):safeText(v).replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[m]));
  const moneyFmt=v=>typeof U.money==="function"?U.money(Number(v||0)):Number(v||0).toFixed(2);
  const currency=()=>safeText(appState().settings?.currency||"EGP");
  const accountName=id=>(appState().financeAccounts||[]).find(a=>String(a.id)===String(id))?.account_name||"-";
  const norm=v=>safeText(v).trim().toLocaleLowerCase("ar");
  const appState=()=>{try{return state||{};}catch(_){return {};}};

  function attachPeopleSearch(){
    const modal=document.getElementById("modal");
    if(!modal)return;
    const lists=Array.from(modal.querySelectorAll(".list")).filter(list=>list.querySelector(".saleh-person-card"));
    lists.forEach(list=>{
      if(list.dataset.salehSearchReady==="1")return;
      const rows=()=>Array.from(list.querySelectorAll(".saleh-person-card"));
      if(!rows().length)return;
      list.dataset.salehSearchReady="1";
      const input=document.createElement("input");
      input.type="search";
      input.className="saleh-people-live-search";
      input.placeholder="ابحث عن الشخص بالاسم أو رقم الهاتف...";
      input.setAttribute("aria-label","ابحث عن الشخص بالاسم أو رقم الهاتف");
      input.style.cssText="width:100%;margin:10px 0 14px;padding:12px 14px;border:1px solid var(--border,#394150);border-radius:10px;background:var(--panel2,#171c23);color:var(--text,#fff);font:inherit;outline:none";
      input.addEventListener("input",()=>{
        const q=norm(input.value);
        rows().forEach(row=>{row.style.display=(!q||norm(row.textContent).includes(q))?"":"none";});
      });
      list.parentNode.insertBefore(input,list);
    });
  }

  const modalForSearch=document.getElementById("modal");
  if(modalForSearch){
    new MutationObserver(()=>attachPeopleSearch()).observe(modalForSearch,{childList:true,subtree:true});
    requestAnimationFrame(attachPeopleSearch);
  }
  ["openSalehPeople","openSalehPeopleManagement"].forEach(name=>{
    const original=U[name];
    if(typeof original!=="function"||original.__salehSearchWrapped)return;
    const wrapped=function(){
      const result=original.apply(this,arguments);
      attachPeopleSearch();
      requestAnimationFrame(attachPeopleSearch);
      return result;
    };
    wrapped.__salehSearchWrapped=true;
    U[name]=wrapped;
  });

  U.openSalehExpenseReports=function(){
    const body='<div class="finance-modal-shell">'+
      '<div class="finance-form-intro"><div class="finance-form-icon"><i class="fa-solid fa-chart-column"></i></div><div><h4>تقارير المصاريف</h4><p>ابحث باسم المصروف واعرض كل العمليات بالتاريخ، مع الإجمالي.</p></div></div>'+
      '<div class="form-grid">'+
      '<div class="field full"><label>اسم المصروف أو البيان</label><input id="salehExpenseReportSearch" type="search" placeholder="اكتب اسم المصروف..." autocomplete="off"></div>'+
      '<div class="field"><label>من تاريخ</label><input id="salehExpenseReportFrom" type="date"></div>'+
      '<div class="field"><label>إلى تاريخ</label><input id="salehExpenseReportTo" type="date"></div></div>'+
      '<div class="finance-kpis" style="margin:14px 0"><div class="finance-kpi expense"><span>إجمالي المصروفات</span><b id="salehExpenseReportTotal">0 '+escHtml(currency())+'</b></div><div class="finance-kpi"><span>عدد العمليات</span><b id="salehExpenseReportCount">0</b></div></div>'+
      '<div class="table-wrap"><table class="table"><thead><tr><th>التاريخ</th><th>اسم المصروف / البيان</th><th>البند</th><th>الحساب</th><th>المبلغ</th></tr></thead><tbody id="salehExpenseReportRows"></tbody></table></div></div>';
    U.openModal("تقارير المصاريف",body,'<button type="button" class="ghost-btn" onclick="closeModal()">إغلاق</button>');
    const modal=document.getElementById("modal");
    modal?.querySelector(".modal-box")?.classList.add("finance-modal");
    const run=()=>U.filterSalehExpenseReport();
    ["salehExpenseReportSearch","salehExpenseReportFrom","salehExpenseReportTo"].forEach(id=>{
      const el=document.getElementById(id);
      el?.addEventListener(id==="salehExpenseReportSearch"?"input":"change",run);
    });
    run();
  };

  U.filterSalehExpenseReport=function(){
    const q=norm(document.getElementById("salehExpenseReportSearch")?.value||"");
    const from=document.getElementById("salehExpenseReportFrom")?.value||"";
    const to=document.getElementById("salehExpenseReportTo")?.value||"";
    const all=Array.isArray(appState().financeTransactions)?appState().financeTransactions:[];
    const rows=all.filter(x=>{
      if(String(x.transaction_type||"").toLowerCase()!=="expense")return false;
      const date=safeText(x.transaction_date).slice(0,10);
      const searchText=[x.description,x.category,x.notes,accountName(x.account_id)].join(" ");
      return (!q||norm(searchText).includes(q))&&(!from||date>=from)&&(!to||date<=to);
    }).sort((a,b)=>safeText(b.transaction_date).localeCompare(safeText(a.transaction_date))||safeText(b.created_at).localeCompare(safeText(a.created_at)));
    const total=rows.reduce((sum,x)=>sum+Math.abs(Number(x.amount||0)),0);
    const tbody=document.getElementById("salehExpenseReportRows");
    if(tbody)tbody.innerHTML=rows.map(x=>{
      const d=safeText(x.transaction_date).slice(0,10);
      const date=typeof U.formatDate==="function"?U.formatDate(d):d;
      return '<tr><td>'+escHtml(date||"-")+'</td><td><b>'+escHtml(x.description||x.category||"مصروف")+'</b></td><td>'+escHtml(x.category||"-")+'</td><td>'+escHtml(accountName(x.account_id))+'</td><td style="color:#ef6262;font-weight:800">-'+moneyFmt(Math.abs(Number(x.amount||0)))+' '+escHtml(currency())+'</td></tr>';
    }).join("")||'<tr><td colspan="5"><div class="empty">لا توجد مصروفات مطابقة. تأكد من تسجيل المصروفات في الحركات المالية.</div></td></tr>';
    const totalEl=document.getElementById("salehExpenseReportTotal");
    const countEl=document.getElementById("salehExpenseReportCount");
    if(totalEl)totalEl.textContent=moneyFmt(total)+" "+currency();
    if(countEl)countEl.textContent=String(rows.length);
  };
})();
