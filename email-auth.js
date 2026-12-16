'use strict';
// Email capabilities and the pending registration live only in this tab's memory.
let emailRegistrationPending=null,emailVerification=null,emailRecoveryIdentity=null,emailRegistrationFlow=null,emailCountdownTimer=null,emailCompletion=null;
function liveEmailChallenge(data){
 if(!/^[a-f0-9]{64}$/.test(data?.challengeId)||!Number.isFinite(data.expiresInSeconds)||data.expiresInSeconds<=0||!Number.isFinite(data.resendAfterSeconds)||data.resendAfterSeconds<0)throw Error('驗證資料不完整，請稍後重新申請。');
 return {...data,expiresAt:Date.now()+data.expiresInSeconds*1000,resendAt:Date.now()+data.resendAfterSeconds*1000};
}
function liveEmailCooldown(challenge){const seconds=Math.ceil(((challenge?.resendAt||0)-Date.now())/1000);if(seconds>0)throw Error('請等待 '+seconds+' 秒後再申請驗證碼。');}
function liveEmailCodeField(){return field('email-code','六位數驗證碼','text','','inputmode="numeric" pattern="[0-9]{6}" minlength="6" maxlength="6" autocomplete="one-time-code"');}
function liveEmailMask(address){
 const text=String(address||''),at=text.lastIndexOf('@');if(at<1)return '***';
 const local=text.slice(0,at),domain=text.slice(at+1);return local.slice(0,Math.min(2,Math.max(1,local.length-1)))+'***'+(local.length>3?local.slice(-1):'')+'@'+domain;
}
function liveEmailTime(challenge){return challenge?`<p class="otp-countdown" role="timer" aria-live="off" data-code-expires="${Number(challenge.expiresAt)}"></p>`:'';}
function liveEmailStopCountdown(){clearTimeout(emailCountdownTimer);emailCountdownTimer=null;}
function liveEmailUpdateCountdown(){
 liveEmailStopCountdown();const nodes=[...document.querySelectorAll('[data-code-expires]')];let active=false;
 for(const node of nodes){const left=Math.max(0,Math.ceil((Number(node.getAttribute('data-code-expires'))-Date.now())/1000));node.textContent=left>0?'剩餘時間 '+String(Math.floor(left/60)).padStart(2,'0')+':'+String(left%60).padStart(2,'0'):'驗證碼已過期';
  const area=node.closest('.otp-area');if(left<=0)area?.querySelectorAll('input,button[type="submit"]').forEach(el=>{el.disabled=true;});area?.querySelectorAll('.otp-expired-actions').forEach(el=>{el.hidden=left>0;});if(left>0)active=true;
 }
 if(active)emailCountdownTimer=setTimeout(liveEmailUpdateCountdown,1000);
}
function liveEmailShowCompletion(kind){
 liveEmailStopCountdown();emailCompletion=kind;
 openDialog(kind==='registration'?'註冊成功':'密碼變更成功',`<section class="completion-notice"><span class="completion-check" aria-hidden="true">✓</span><p>${kind==='registration'?'電子信箱已驗證，註冊已完成。':'您的密碼已變更，請使用新密碼登入。'}</p><button class="primary" data-action="email-completion-confirm">確認</button></section>`,{dark:true});dialog.classList.add('completion-dialog');
}
function liveEmailRecoveryContent(){
 const challenge=liveState.recovery,codeStep=recoveryStep===1;
 const fields=recoveryStep===0?field('username','帳號','text','','autocomplete="username"')+field('email','已驗證的電子信箱','email','','maxlength="254" autocomplete="email"'):codeStep?'<p class="otp-recipient">驗證碼寄送信箱：<strong>'+esc(liveEmailMask(emailRecoveryIdentity?.email))+'</strong></p>'+(challenge?.verifyUncertain?liveEmailCodeField().replace('<input ','<input disabled '):liveEmailCodeField())+liveEmailTime(challenge):field('password','新密碼','password','','minlength="12" maxlength="128" autocomplete="new-password"')+field('confirm-password','確認新密碼','password','','minlength="12" maxlength="128" autocomplete="new-password"');
 return liveAuthErrors(`<div class="recovery-flow ${codeStep?'otp-area':''}"><h1 id="page-title">${codeStep?'輸入驗證碼':'找回密碼'}</h1><form id="recovery-form">${fields}${codeStep?'':`<button class="primary wide" type="submit">${recoveryStep===0?'寄送驗證碼':'更新密碼'}</button>`}<p id="form-error" class="error-message" role="alert">${esc(liveState.error)}</p></form>${codeStep?`<div class="actions otp-expired-actions" hidden>${btn('重新申請驗證碼','email-recovery-resend')}${btn('重新填寫信箱','email-recovery-restart')}</div>${challenge?.verifyUncertain?`<div class="actions">${btn('重新申請驗證碼','email-recovery-resend')}</div>`:''}`:''}<p class="auth-return">${link('返回登入','login')}</p></div>`);
}
function liveEmailRegistrationPending(){return `<h1 id="page-title">確認註冊結果</h1><p>帳號：${esc(emailRegistrationPending.body.username)}</p><p>尚未收到完整結果，請保持此頁開啟。下方按鈕會沿用原資料查詢／重送同一次註冊，不會另建新請求。</p>${btn('確認原註冊請求','email-registration-retry',true)}<p id="form-error" class="error-message" role="alert">${esc(liveState.error)}</p><p>${link('前往登入確認帳號','login')}</p>`;}
async function liveEmailRegister(){
 const pending=emailRegistrationPending;if(!pending)return;
 let data;
 try{data=await liveState.api.call('/auth/register',{method:'POST',auth:false,body:pending.body,headers:{'Idempotency-Key':pending.key}});}catch(e){if(!e.uncertain)emailRegistrationPending=null;throw e;}
 // The backend has created the account; the UI remains in registration until verification.
 emailRegistrationPending=null;emailVerification=null;
 emailRegistrationFlow={username:pending.body.username,email:pending.body.email,stage:'verify',api:new LiveClient(liveState.api.base),challenge:null,uncertain:false};
 try{emailRegistrationFlow.challenge=liveEmailChallenge(data?.emailVerification);}catch{}
 const flow=emailRegistrationFlow;
 try{const login=await flow.api.call('/auth/login',{method:'POST',auth:false,body:{username:flow.username,password:pending.body.password}});if(!login?.accessToken||login.user?.username!==flow.username)throw Error('驗證登入資料不完整，請重新輸入網站密碼。');flow.api.session=login;}catch(e){flow.stage='reauth';liveEmailRegistrationDialog();throw e;}
 liveEmailRegistrationDialog();
}
function liveEmailHome(){
 const info=liveState.emailInfo;
 return `<section class="panel email-settings"><h2>電子信箱</h2><p>${info?esc(info.email||'尚未設定信箱')+' · '+(info.verified?'已驗證':'尚未驗證'):esc(liveState.emailError||'信箱狀態尚未取得')}</p><p>完成信箱驗證後，可使用 Email 驗證碼找回密碼。</p>${btn('管理與驗證信箱','email-manage')}</section>`;
}
function liveEmailRegistrationContent(){
 const flow=emailRegistrationFlow;
 if(flow.stage==='success')return `<section class="registration-success" role="status"><span class="registration-success-mark" aria-hidden="true">✓</span><h1 id="page-title">註冊成功</h1><p>${esc(flow.username)}，您的電子信箱已驗證完成。</p><p>現在可以登入使用電子錢包。</p>${btn('前往登入','registration-login',true)}</section>`;
 return `<h1 id="page-title">驗證電子信箱</h1><p>帳號：${esc(flow.username)}</p><p>註冊資料已送出，請輸入寄至 ${esc(liveEmailMask(flow.email))} 的驗證碼，完成註冊流程。</p>${btn('輸入驗證碼','registration-open',true)}<p id="form-error" class="error-message" role="alert">${esc(liveState.error)}</p><p class="small">請保留此分頁。若關閉頁面，可登入後從電子信箱管理繼續驗證。</p>`;
}
function liveEmailRegistrationDialog(resend=false){
 const flow=emailRegistrationFlow;if(!flow||flow.stage==='success')return;
 const passwordForm=flow.stage==='reauth'||resend||!flow.challenge;
 const content=passwordForm?`<p>請確認網站密碼以繼續驗證。</p><form id="${flow.stage==='reauth'?'registration-reauth-form':'registration-resend-form'}">${field('registration-password','網站密碼','password','','maxlength="128" autocomplete="current-password"')}<button class="primary">${flow.stage==='reauth'?'繼續驗證':'重新寄送驗證碼'}</button></form>`:`<div class="otp-area"><p class="otp-recipient">驗證碼寄送信箱：<strong>${esc(liveEmailMask(flow.email))}</strong></p><form id="registration-code-form">${field('registration-code','六位數驗證碼','text','','inputmode="numeric" pattern="[0-9]{6}" minlength="6" maxlength="6" autocomplete="one-time-code"')}${liveEmailTime(flow.challenge)}</form><div class="actions otp-expired-actions" hidden>${btn('重新寄送驗證碼','registration-resend')}</div>${flow.uncertain?`<div class="actions">${btn('查詢驗證結果','registration-status')}${btn('重新寄送驗證碼','registration-resend')}</div>`:''}</div>`;
 openDialog('驗證電子信箱',`${content}<p class="error-message" id="email-error" role="alert"></p><p id="registration-status" role="status"></p>`,{dark:true});dialog.classList.add('verification-dialog');liveEmailUpdateCountdown();
}
async function liveEmailRegistrationDispose(){
 const api=emailRegistrationFlow?.api;if(!api?.session)return;
 // Revoke only the temporary verification login, never an existing user session.
 let request;try{request=api.call('/auth/logout',{method:'POST',body:{}});}finally{api.session=null;}try{await request;}catch{}
}
async function liveEmailRegistrationSuccess(){
 const flow=emailRegistrationFlow;if(!flow)return;
 flow.stage='success';flow.challenge=null;flow.uncertain=false;emailVerification=null;closeDialog();
 void liveEmailRegistrationDispose();liveEmailShowCompletion('registration');
}
async function liveEmailRegistrationStatus(){
 const flow=emailRegistrationFlow;if(!flow?.api.session)throw Error('請重新確認網站密碼以繼續驗證。');
 const info=await flow.api.call('/me/email');
 if(info?.verified===true&&info.email?.toLowerCase()===flow.email.toLowerCase())await liveEmailRegistrationSuccess();
 else throw Error('信箱尚未驗證，請確認最新驗證碼；若原驗證結果中斷，可稍後重新寄送。');
}
async function liveEmailRegistrationReauth(password){
 const flow=emailRegistrationFlow;if(!flow)return;
 const login=await flow.api.call('/auth/login',{method:'POST',auth:false,body:{username:flow.username,password}});
 if(!login?.accessToken||login.user?.username!==flow.username)throw Error('驗證登入資料不完整，請稍後重試。');
 flow.api.session=login;flow.stage='verify';
 if(!flow.challenge){await liveEmailRegistrationResend(password);return;}
 liveEmailRegistrationDialog();
}
async function liveEmailRegistrationResend(password){
 const flow=emailRegistrationFlow;if(!flow)return;liveEmailCooldown(flow.challenge);
 const challenge=await flow.api.call('/auth/email/verification/request',{method:'POST',body:{email:flow.email,currentPassword:password}});
 flow.challenge=liveEmailChallenge(challenge);flow.uncertain=false;flow.stage='verify';liveEmailRegistrationDialog();toast('新的驗證信已排程，請查看信箱。');
}
async function liveEmailVerifyRegistration(code){
 const flow=emailRegistrationFlow;if(!flow||flow.stage!=='verify'||!flow.challenge||flow.uncertain)return;
 if(flow.challenge.expiresAt<=Date.now())throw Error('驗證碼已過期，請重新寄送。');
 if(!/^\d{6}$/.test(code))throw Error('請輸入六位數驗證碼。');
 const input=dialog.querySelector('#registration-code'),button=dialog.querySelector('#registration-code-form button');
 input.disabled=true;if(button)button.disabled=true;dialog.querySelector('#registration-status').textContent='正在驗證…';
 try{
  const result=await flow.api.call('/auth/email/verification/verify',{method:'POST',body:{challengeId:flow.challenge.challengeId,code}});
  if(result?.verified!==true||result.email?.toLowerCase()!==flow.email.toLowerCase()){flow.uncertain=true;throw Error('驗證結果不完整，請查詢驗證結果。');}
  await liveEmailRegistrationSuccess();
 }catch(error){
  if(error.uncertain){flow.uncertain=true;try{await liveEmailRegistrationStatus();return;}catch{error.message='連線中斷，請先查詢驗證結果；系統不會自動重送驗證碼。';}}
  if(error.status===401&&error.code!=='EMAIL_VERIFICATION_FAILED'){flow.api.session=null;flow.stage='reauth';liveEmailRegistrationDialog();}
  else{input.disabled=false;input.value='';input.setAttribute('aria-invalid','true');input.setAttribute('aria-describedby','email-error');liveState.invalidFields=['registration-code'];input.focus();if(button)button.disabled=flow.uncertain;dialog.querySelector('#registration-status').textContent='';if(flow.uncertain)liveEmailRegistrationDialog();}
  throw error;
 }
}
document.addEventListener('input',event=>{
 if(!/^\d{6}$/.test(event.target.value)||liveState.busy)return;
 if(event.target.id==='registration-code'&&!emailRegistrationFlow?.uncertain){const code=event.target.value;liveBusy(()=>liveEmailVerifyRegistration(code));}
 else if(event.target.id==='email-code'){
  const form=event.target.closest('form');
  if(form&&(form.id==='email-verify-form'||(page==='recovery'&&recoveryStep===1&&!liveState.recovery?.verifyUncertain))){const raw=id=>form.querySelector('#'+id)?.value||'';event.target.disabled=true;liveBusy(()=>liveEmailSubmit(form,raw,id=>raw(id).trim()),form);}
 }
},false);
function liveEmailManage(edit=false){
 const info=liveState.emailInfo,challenge=emailVerification?.username===liveState.profile?.username?emailVerification:null;
 if(challenge&&!edit){openDialog('驗證電子信箱',`<div class="otp-area"><p class="otp-recipient">驗證碼寄送信箱：<strong>${esc(liveEmailMask(challenge.email||info?.email))}</strong></p><form id="email-verify-form">${liveEmailCodeField()}${liveEmailTime(challenge)}</form><div class="actions otp-expired-actions" hidden>${btn('重新寄送驗證碼','email-edit')}</div></div><p class="error-message" id="email-error" role="alert"></p>`,{dark:true});dialog.classList.add('verification-dialog');liveEmailUpdateCountdown();return;}

 openDialog('管理電子信箱',`<p>${info?esc(info.email||'尚未設定信箱')+' · '+(info.verified?'已驗證':'尚未驗證'):'請先重新查詢信箱狀態。'}</p><p>變更信箱前，原已驗證信箱仍可使用。下方請填網站密碼。</p><form id="email-request-form">${field('email-address','電子信箱','email',info?.email||'','maxlength="254" autocomplete="email"')}${field('email-current-password','目前網站密碼','password','','maxlength="128" autocomplete="current-password"')}<button class="primary">申請／重寄驗證碼</button></form><p class="error-message" id="email-error" role="alert"></p><div class="actions">${btn('重新查詢信箱狀態','email-status')}${btn('關閉','dialog-close')}</div>`,{dark:true});
}
async function liveEmailLoad(){
 const session=liveState.api.session,data=await liveState.api.call('/me/email');
 if(liveState.api.session!==session)return;
 if(typeof data?.verified!=='boolean'||!(data.email===null||typeof data.email==='string'))throw Error('信箱狀態格式不完整。');
 liveState.emailInfo=data;liveState.emailError='';
 if(data.verified&&emailVerification?.username===liveState.profile?.username&&data.email?.toLowerCase()===emailVerification.email?.toLowerCase())emailVerification=null;
}
function liveEmailClear(){liveEmailStopCountdown();emailVerification=null;emailRecoveryIdentity=null;liveState.emailInfo=null;liveState.emailError='';}
function liveEmailHandleError(error,form){
 if(emailRegistrationFlow&&dialog.open&&error.code==='INVALID_CREDENTIALS'){liveState.invalidFields=['registration-password'];const input=dialog.querySelector('#registration-password');input?.setAttribute('aria-invalid','true');input?.setAttribute('aria-describedby','email-error');return true;}
 if(!['EMAIL_NOT_ENABLED','EMAIL_RATE_LIMIT','EMAIL_VERIFICATION_FAILED','REAUTHENTICATION_FAILED','INVALID_EMAIL','REGISTRATION_CONFLICT','ACCOUNT_ALREADY_EXISTS','IDEMPOTENCY_CONFLICT'].includes(error.code))return false;
 if(error.code==='EMAIL_NOT_ENABLED')error.message='Email 功能尚未啟用，請聯絡管理員，請稍後再試。';
 if(error.code==='EMAIL_VERIFICATION_FAILED'){
  error.message='驗證碼不正確、已過期或已使用，請確認最新驗證碼，或重新申請。';
  if(form?.id==='recovery-form')liveState.invalidFields=['email-code'];
 }
 if(error.code==='INVALID_EMAIL')liveState.invalidFields=['email'];
 const id=error.code==='REAUTHENTICATION_FAILED'?(emailRegistrationFlow?'registration-password':'email-current-password'):error.code==='EMAIL_VERIFICATION_FAILED'?(emailRegistrationFlow?'registration-code':'email-code'):error.code==='INVALID_EMAIL'?'email-address':null;
 if(id&&dialog.open){liveState.invalidFields=[id];const input=dialog.querySelector('#'+id);input?.setAttribute('aria-invalid','true');input?.setAttribute('aria-describedby','email-error');input?.focus();}
 return true;
}
async function liveEmailSubmit(form,raw,value){
 const s=liveState;
 if(form.id==='registration-code-form'){await liveEmailVerifyRegistration(raw('registration-code'));return true;}
 if(form.id==='registration-reauth-form'){await liveEmailRegistrationReauth(raw('registration-password'));form.reset();return true;}
 if(form.id==='registration-resend-form'){await liveEmailRegistrationResend(raw('registration-password'));form.reset();return true;}
 if(form.id==='register-form'){
  if(emailRegistrationPending)throw Error('請先確認原註冊結果。');
  if(raw('password')!==raw('confirm-password')){s.invalidFields=['password','confirm-password'];throw Error('兩次密碼不一致');}
  emailRegistrationPending={key:crypto.randomUUID().toLowerCase(),body:{fullName:value('name'),username:value('username'),password:raw('password'),confirmPassword:raw('confirm-password'),nationalId:value('national-id'),email:value('email')}};
  await liveEmailRegister();form.reset();return true;
 }
 if(form.id==='recovery-form'){
  if(recoveryStep===0){
   liveEmailCooldown(s.recovery);
   const identity={username:value('username'),email:value('email')};
   s.recovery=liveEmailChallenge(await s.api.call('/auth/password/email-code',{method:'POST',body:identity,auth:false}));emailRecoveryIdentity=identity;recoveryStep=1;
  }else if(recoveryStep===1){
   if(s.recovery?.verifyUncertain)throw Error('請重新申請驗證碼，以取得新的重設憑證。');
   let r;try{r=await s.api.call('/auth/password/email-code/verify',{method:'POST',body:{challengeId:s.recovery.challengeId,code:raw('email-code')},auth:false});}catch(e){if(e.uncertain){s.recovery.verifyUncertain=true;e.message='驗證結果未收到，原驗證碼可能已使用。請等待冷卻後重新申請驗證碼。';}throw e;}
   if(!/^[a-f0-9]{64}$/.test(r?.resetToken)||!Number.isFinite(r.expiresInSeconds)||r.expiresInSeconds<=0){s.recovery=null;recoveryStep=0;throw Error('驗證結果未完整取得，請重新申請驗證碼。');}
   s.recovery={resetToken:r.resetToken,expiresAt:Date.now()+r.expiresInSeconds*1000};recoveryStep=2;
  }else{
   if(raw('password')!==raw('confirm-password')){s.invalidFields=['password','confirm-password'];throw Error('兩次密碼不一致');}
   try{const r=await s.api.call('/auth/password/reset',{method:'POST',body:{resetToken:s.recovery.resetToken,newPassword:raw('password'),confirmPassword:raw('confirm-password')},auth:false});if(r?.reset!==true)throw Error('未確認重設結果');liveClearSession();liveEmailShowCompletion('password');}catch(e){if(e.uncertain)liveClearSession('結果尚未確認，請先嘗試用新密碼登入。');else throw e;}
  }
  return true;
 }
 if(form.id==='email-request-form'){
  liveEmailCooldown(emailVerification?.username===s.profile?.username?emailVerification:null);
  const session=s.api.session,body={email:value('email-address'),currentPassword:raw('email-current-password')};form.reset();
  const r=await s.api.call('/auth/email/verification/request',{method:'POST',body});if(s.api.session!==session)return true;
  emailVerification={...liveEmailChallenge(r),username:s.profile.username,email:body.email};liveEmailManage();toast('驗證信已排程，請查看信箱與垃圾郵件。');return true;
 }
 if(form.id==='email-verify-form'){
  if(emailVerification?.username!==s.profile?.username)throw Error('請重新申請驗證碼。');
  const session=s.api.session,r=await s.api.call('/auth/email/verification/verify',{method:'POST',body:{challengeId:emailVerification.challengeId,code:raw('email-code')}});if(s.api.session!==session)return true;
  if(r?.verified!==true||typeof r.email!=='string')throw Error('尚未確認信箱驗證結果，請重新查詢信箱狀態。');
  s.emailInfo={email:r.email,verified:true};emailVerification=null;liveEmailManage();toast('電子信箱已驗證。');return true;
 }
 return false;
}
async function liveEmailClick(action){
 if(action==='email-completion-confirm'){const kind=emailCompletion;emailCompletion=null;closeDialog();if(kind==='registration'){emailRegistrationFlow=null;navigate('login');}return true;}
 if(action==='dialog-close'&&emailCompletion)return true;
 if(action==='registration-open'){liveEmailRegistrationDialog();return true;}
 if(action==='registration-status'){await liveEmailRegistrationStatus();return true;}
 if(action==='registration-resend'){liveEmailCooldown(emailRegistrationFlow?.challenge);liveEmailRegistrationDialog(true);return true;}
 if(action==='registration-login'){emailCompletion=null;await liveEmailRegistrationDispose();emailRegistrationFlow=null;closeDialog();navigate('login');return true;}
 if(action==='dialog-close'&&emailRegistrationFlow&&liveState.busy)return true;
 if(action==='email-registration-retry'){await liveEmailRegister();return true;}
 if(action==='email-recovery-restart'){emailRecoveryIdentity=null;recoveryStep=0;return true;}
 if(action==='email-recovery-resend'){
  liveEmailCooldown(liveState.recovery);if(!emailRecoveryIdentity)throw Error('請重新填寫帳號與信箱。');
  liveState.recovery=liveEmailChallenge(await liveState.api.call('/auth/password/email-code',{method:'POST',body:emailRecoveryIdentity,auth:false}));recoveryStep=1;return true;
 }
 if(action==='email-edit'){liveEmailManage(true);return true;}
 if(action==='email-manage'||action==='email-status'){await liveEmailLoad();if(liveState.api.session)liveEmailManage();return true;}
 return false;
}
