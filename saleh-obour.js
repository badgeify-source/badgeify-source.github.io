/* SALEH OBOUR DAILY WAGE TRACKER
   Adds an isolated Market of Obour section inside Personal Finance.
   Requires saleh_obour_daily.sql to be run once in Supabase.
*/
(function(){
  "use strict";
  const W=window;
  const esc0=v=>typeof W.esc==="function"?W.esc(v==null?"":String(v)):String(v==null?"":v).replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[m]));
  const today=()=>typeof W.isoDate==="function"?W.isoDate(new Date()):new Date().toISOString().slice(0,10);
  const money0=v=>typeof W.money==="function"?W.money(Number(v||0)):Number(v||0).toFixed(2);
  const fmtDate=d=>typeof W.formatDate==="function"?W.formatDate(d):d;
  W.salehObourEntries=W.salehObourEntries||[];
  let busy=false;

  async function ensureSavingsAccount(){
    let a=(state.financeAccounts||[]).find(x=>String(x.account_name||"").trim()==="رصيد سوق العبور");
    if(a){
      // Set the already-agreed saved amount inside the real Obour savings account,
      // only when the account is still completely empty. Never overwrite existing activity.
      if(Number(a.opening_balance||0)===0){
        const movements=await db.from("personal_finance_transactions")
          .select("id,amount")
          .eq("user_id",currentUser.id)
          .eq("account_id",a.id);
        if(movements.error)throw movements.error;
        if(!(movements.data||[]).length){
          const upd=await db.from("personal_finance_accounts")
            .update({opening_balance:800})
            .eq("id",a.id).eq("user_id",currentUser.id)
            .select("*").single();
          if(upd.error)throw upd.error;
          a=upd.data;
          state.financeAccounts=(state.financeAccounts||[]).map(x=>String(x.id)===String(a.id)?a:x);
        }
      }
      return a;
    }
    const r=await db.from("personal_finance_accounts").insert({
      user_id:currentUser.id,account_name:"رصيد سوق العبور",account_type:"other",opening_balance:0
    }).select("*").single();
    if(r.error)throw r.error;
    state.financeAccounts=[...(state.financeAccounts||[]),r.data];
    return r.data;
  }
  function cashAccount(){
    return (state.financeAccounts||[]).find(x=>String(x.account_type||x.type||"").toLowerCase()==="cash")
      ||(state.financeAccounts||[]).find(x=>String(x.account_name||"").includes("الجيب"));
  }
  async function loadEntries(){
    if(!currentUser?.id)return;
    const r=await db.from("saleh_obour_daily_entries").select("*").order("work_date",{ascending:false}).order("created_at",{ascending:false});
    if(r.error)throw r.error;
    W.salehObourEntries=r.data||[];
  }
  async function reload(){
    if(typeof W.loadFinanceData==="function")await W.loadFinanceData();
    await loadEntries();
    if(typeof W.renderPersonalFinance==="function"&&state.page==="personalFinance")W.renderPersonalFinance();
  }
  function openDayModal(received){
    const title=received?"تسجيل يومية تم قبضها":"تسجيل يومية لم يتم قبضها";
    const body='<div class="finance-modal-shell"><div class="finance-form-intro"><div class="finance-form-icon"><i class="fa-solid fa-shop"></i></div><div><h4>سوق العبور</h4><p>'+(received?"سيتم تسجيل يوم العمل ثم تقسيم اليومية 50% للادخار و50% للجيب.":"سيتم إضافة اليومية إلى المستحقات فقط دون تغيير أي رصيد.")+'</p></div></div><div class="form-grid"><div class="field finance-field finance-required"><label>تاريخ يوم العمل</label><input id="obourWorkDate" type="date" value="'+today()+'"></div><div class="field finance-field finance-required"><label>قيمة اليومية بالجنيه</label><input id="obourDailyAmount" type="number" min="1" step="0.01" value="200"></div></div></div>';
    W.openModal(title,body,'<button class="ghost-btn" onclick="closeModal()">إلغاء</button><button class="gold-btn" onclick="saveSalehObourDay('+(received?"true":"false")+')">حفظ اليومية</button>');
  }
  W.openSalehObourDay=openDayModal;
  W.saveSalehObourDay=async function(received){
    if(busy)return;
    const workDate=document.getElementById("obourWorkDate")?.value;
    const amount=Number(document.getElementById("obourDailyAmount")?.value||0);
    if(!workDate||!Number.isFinite(amount)||amount<=0)return W.showToast("راجع تاريخ العمل وقيمة اليومية.",true);
    if((W.salehObourEntries||[]).some(x=>x.work_date===workDate))return W.showToast("تم تسجيل هذا اليوم من قبل. لا يمكن تكراره.",true);
    busy=true;
    try{
      const ins=await db.from("saleh_obour_daily_entries").insert({
        user_id:currentUser.id,work_date:workDate,daily_amount:amount,status:"pending"
      }).select("*").single();
      if(ins.error)throw ins.error;
      if(received){
        await settleEntries([ins.data.id]);
      }else{
        await reload();
        W.closeModal();
        W.showToast("تم تسجيل اليوم ضمن اليوميات المستحقة دون قبض.");
      }
    }catch(e){
      console.error("Obour daily entry:",e);
      W.showToast(e.message||"تعذر تسجيل اليومية.",true);
      try{await reload();}catch(_){}
    }finally{busy=false;}
  };

  async function settleEntries(ids){
    if(!ids.length)throw new Error("لا توجد يوميات مستحقة للتجميع.");
    const savings=await ensureSavingsAccount();
    const pocket=cashAccount();
    if(!pocket)throw new Error("لم يتم العثور على حساب الجيب / الكاش في لوحة تحكم صالح.");
    const r=await db.rpc("settle_saleh_obour_daily_entries",{
      p_entry_ids:ids,
      p_savings_account_id:savings.id,
      p_pocket_account_id:pocket.id
    });
    if(r.error)throw r.error;
    const result=Array.isArray(r.data)?r.data[0]:r.data;
    await reload();
    W.closeModal();
    const days=Number(result?.settled_days||ids.length);
    const total=Number(result?.total_amount||0);
    W.showToast("تم قبض "+days+" يوم/أيام بإجمالي "+money0(total)+" جنيه وتقسيمها بالتساوي بين رصيد سوق العبور والجيب.");
  }
  W.openSalehObourCollection=function(){
    const rows=W.salehObourEntries.filter(x=>x.status==="pending").slice().sort((a,b)=>String(a.work_date).localeCompare(String(b.work_date)));
    if(!rows.length)return W.showToast("لا توجد يوميات غير مقبوضة حاليًا.");
    const total=rows.reduce((s,x)=>s+Number(x.daily_amount||0),0);
    const list=rows.map(x=>'<label class="obour-pending-row"><input type="checkbox" class="obour-entry-check" value="'+esc0(x.id)+'" checked><span>'+esc0(fmtDate(x.work_date))+'</span><b>'+money0(x.daily_amount)+' ج</b></label>').join("");
    const body='<div class="finance-modal-shell"><div class="finance-form-intro"><div class="finance-form-icon"><i class="fa-solid fa-layer-group"></i></div><div><h4>تجميع اليوميات غير المقبوضة</h4><p>حدد الأيام التي قبضتها الآن. سيتم توزيع نصف إجمالي المبلغ على رصيد سوق العبور والنصف الآخر على الجيب.</p></div></div><div class="obour-select-actions"><button type="button" class="mini-btn" onclick="salehObourSelectAll(true)">تحديد الكل</button><button type="button" class="mini-btn" onclick="salehObourSelectAll(false)">إلغاء التحديد</button></div><div class="obour-pending-list">'+list+'</div><div class="obour-total-line"><span>إجمالي الأيام المحددة</span><b id="obourSelectedTotal">'+money0(total)+' جنيه</b></div></div>';
    W.openModal("تجميع اليوميات",body,'<button class="ghost-btn" onclick="closeModal()">إلغاء</button><button class="gold-btn" onclick="settleSelectedSalehObour()">تأكيد القبض والتقسيم</button>');
    document.querySelectorAll(".obour-entry-check").forEach(el=>el.addEventListener("change",updateSelectedTotal));
  };
  function selectedIds(){return [...document.querySelectorAll(".obour-entry-check:checked")].map(x=>Number(x.value));}
  function updateSelectedTotal(){
    const ids=selectedIds(),sum=W.salehObourEntries.filter(x=>x.status==="pending"&&ids.includes(Number(x.id))).reduce((s,x)=>s+Number(x.daily_amount||0),0);
    const el=document.getElementById("obourSelectedTotal");if(el)el.textContent=money0(sum)+" جنيه";
  }
  W.salehObourSelectAll=function(value){document.querySelectorAll(".obour-entry-check").forEach(x=>x.checked=!!value);updateSelectedTotal();};
  W.settleSelectedSalehObour=async function(){
    if(busy)return;
    const ids=selectedIds();if(!ids.length)return W.showToast("حدد يومية واحدة على الأقل.",true);
    if(!confirm("تأكيد قبض اليوميات المحددة وتقسيم المبلغ 50% للادخار و50% للجيب؟"))return;
    busy=true;
    try{await settleEntries(ids);}
    catch(e){console.error("Obour settlement:",e);W.showToast(e.message||"تعذر تجميع اليوميات.",true);}
    finally{busy=false;}
  };

  function renderCard(){
    const entries=W.salehObourEntries||[];
    const waiting=entries.filter(x=>x.status==="pending");
    const received=entries.filter(x=>x.status==="paid");
    const pendingTotal=waiting.reduce((s,x)=>s+Number(x.daily_amount||0),0);
    const savings=(state.financeAccounts||[]).find(x=>String(x.account_name||"").trim()==="رصيد سوق العبور");
    const pocket=cashAccount();
    const savingsBalance=savings&&typeof W.financeBalance==="function"?W.financeBalance(savings.id):0;
    const pocketBalance=pocket&&typeof W.financeBalance==="function"?W.financeBalance(pocket.id):0;
    const rows=entries.slice(0,30).map(x=>'<tr><td>'+esc0(fmtDate(x.work_date))+'</td><td>'+money0(x.daily_amount)+' جنيه</td><td><span class="badge '+(x.status==="paid"?"paid":"due")+'">'+(x.status==="paid"?"تم القبض":"مستحقة")+'</span></td><td>'+(x.status==="paid"?(x.paid_at?esc0(fmtDate(String(x.paid_at).slice(0,10))):"—"):"—")+'</td></tr>').join("")||'<tr><td colspan="4"><div class="empty">لم يتم تسجيل يوميات حتى الآن.</div></td></tr>';
    return '<section id="salehObourDaily" class="card obour-card"><div class="card-head"><div><h3><i class="fa-solid fa-shop"></i> سوق العبور</h3><span class="muted">متابعة أيام العمل والقبض وتقسيم اليومية</span></div><span class="badge upcoming">200 جنيه يوميًا افتراضيًا</span></div><div class="card-body"><div class="obour-kpis"><div><span>اليوميات غير المقبوضة</span><b>'+money0(pendingTotal)+' جنيه</b><small>'+waiting.length+' يوم عمل</small></div><div><span>رصيد سوق العبور</span><b>'+money0(savingsBalance)+' جنيه</b><small>الجزء المتحوش</small></div><div><span>الجيب</span><b>'+money0(pocketBalance)+' جنيه</b><small>الرصيد الحالي بعد إضافة نصيب اليوميات</small></div><div><span>أيام تم قبضها</span><b>'+received.length+'</b><small>يوم عمل</small></div></div><div class="obour-actions"><button class="ghost-btn" onclick="openSalehObourDay(false)"><i class="fa-solid fa-clock"></i> مخدتش اليومية</button><button class="gold-btn" onclick="openSalehObourDay(true)"><i class="fa-solid fa-check"></i> خدت اليومية</button><button class="gold-btn" '+(waiting.length?'':'disabled')+' onclick="openSalehObourCollection()"><i class="fa-solid fa-layer-group"></i> تجميع اليوميات غير المقبوضة ('+waiting.length+')</button></div><div class="table-wrap"><table class="table obour-table"><thead><tr><th>تاريخ العمل</th><th>قيمة اليومية</th><th>حالة القبض</th><th>تاريخ القبض</th></tr></thead><tbody>'+rows+'</tbody></table></div></div></section>';
  }
  function injectStyles(){
    if(document.getElementById("salehObourStyles"))return;
    const st=document.createElement("style");st.id="salehObourStyles";st.textContent=".saleh-obour-launcher{display:flex;justify-content:flex-start;margin-top:16px}.saleh-obour-launcher button{min-width:180px}.obour-card{margin-top:16px;scroll-margin-top:20px}.obour-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:16px}.obour-kpis>div{padding:13px;border:1px solid var(--border);border-radius:13px;background:var(--panel2);min-width:0}.obour-kpis span,.obour-kpis small{display:block;color:var(--muted);font-size:10px}.obour-kpis b{display:block;font-size:19px;margin:5px 0;overflow-wrap:anywhere}.obour-actions{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 18px}.obour-actions button{flex:1;min-width:150px}.obour-actions button:disabled{opacity:.45;cursor:not-allowed}.obour-pending-list{max-height:310px;overflow:auto;border:1px solid var(--border);border-radius:12px}.obour-pending-row{display:flex;align-items:center;gap:10px;padding:11px;border-bottom:1px solid var(--border);font-size:12px}.obour-pending-row:last-child{border-bottom:0}.obour-pending-row input{width:17px;height:17px}.obour-pending-row span{flex:1}.obour-select-actions{display:flex;gap:8px;margin-bottom:9px}.obour-total-line{display:flex;justify-content:space-between;gap:12px;margin-top:13px;padding:13px;border-radius:12px;background:var(--panel2)}.obour-total-line b{color:var(--green)}@media(max-width:750px){.obour-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.obour-kpis b{font-size:16px}.obour-actions{flex-direction:column}.obour-actions button{width:100%}}";document.head.appendChild(st);
  }
  let obourSectionVisible=false;
  W.toggleSalehObourSection=function(){
    obourSectionVisible=!obourSectionVisible;
    const section=document.getElementById("salehObourDaily");
    const button=document.getElementById("salehObourToggleButton");
    if(section)section.style.display=obourSectionVisible?"":"none";
    if(button){
      button.innerHTML='<i class="fa-solid fa-shop"></i> سوق العبور '+(obourSectionVisible?'— إخفاء':'— فتح');
      button.setAttribute("aria-expanded",obourSectionVisible?"true":"false");
    }
    if(obourSectionVisible)section?.scrollIntoView({behavior:"smooth",block:"start"});
  };
  const oldRender=W.renderPersonalFinance;
  if(typeof oldRender==="function"){
    W.renderPersonalFinance=function(){
      oldRender.apply(this,arguments);
      const host=document.getElementById("content");
      if(!host||state.page!=="personalFinance")return;
      injectStyles();
      const financeRoot=host.querySelector("#salehFinanceRedesign")||host;
      const donations=financeRoot.querySelector(".saleh-donations-card");
      let launcher=document.getElementById("salehObourLauncher");
      if(!launcher){
        launcher=document.createElement("div");
        launcher.id="salehObourLauncher";
        launcher.className="saleh-obour-launcher";
        launcher.innerHTML='<button id="salehObourToggleButton" type="button" class="gold-btn" onclick="toggleSalehObourSection()" aria-expanded="false"><i class="fa-solid fa-shop"></i> سوق العبور — فتح</button>';
      }
      let box=document.getElementById("salehObourDaily");
      if(!box){
        box=document.createElement("div");
        box.id="salehObourDaily";
      }
      box.innerHTML=renderCard().replace('id="salehObourDaily" class="card obour-card"','class="card obour-card"');
      box.style.display=obourSectionVisible?"":"none";
      const toggle=document.getElementById("salehObourToggleButton");
      if(toggle){
        toggle.innerHTML='<i class="fa-solid fa-shop"></i> سوق العبور '+(obourSectionVisible?'— إخفاء':'— فتح');
        toggle.setAttribute("aria-expanded",obourSectionVisible?"true":"false");
      }
      // Place the launcher and collapsible section strictly after donations,
      // or at the very end of the finance page when donations are unavailable.
      const anchor=donations||financeRoot.lastElementChild;
      if(anchor&&anchor!==launcher&&anchor!==box&&anchor.nextElementSibling!==launcher)anchor.insertAdjacentElement("afterend",launcher);
      if(launcher.nextElementSibling!==box)launcher.insertAdjacentElement("afterend",box);
    };
  }
  const oldRefresh=W.refresh;
  if(typeof oldRefresh==="function"){
    W.refresh=async function(){
      const r=await oldRefresh.apply(this,arguments);
      try{await ensureSavingsAccount();await loadEntries();}catch(e){console.warn("Obour daily load:",e.message);}
      if(state.page==="personalFinance"&&typeof W.renderPersonalFinance==="function")W.renderPersonalFinance();
      return r;
    };
  }
  async function init(){
    if(!currentUser?.id)return;
    try{await ensureSavingsAccount();await loadEntries();if(state.page==="personalFinance")W.renderPersonalFinance();}
    catch(e){console.warn("Obour daily feature is not ready:",e.message);}
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",()=>setTimeout(init,900),{once:true});
  else setTimeout(init,900);
})();