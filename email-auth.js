'use strict';
// Email capabilities and the pending registration live only in this tab's memory.
let emailRecoveryMode='email',emailRegistrationPending=null,emailVerification=null,emailRecoveryIdentity=null;
function liveEmailChallenge(data){
 if(!/^[a-f0-9]{64}$/.test(data?.challengeId)||!Number.isFinite(data.expiresInSeconds)||data.expiresInSeconds<=0||!Number.isFinite(data.resendAfterSeconds)||data.resendAfterSeconds<0)throw Error('驗證資料不完整，請稍後重新申請。');
 return {...data,expiresAt:Date.now()+data.expiresInSeconds*1000,resendAt:Date.now()+data.resendAfterSeconds*1000};
}
function liveEmailCooldown(challenge){const seconds=Math.ceil(((challenge?.resendAt||0)-Date.now())/1000);if(seconds>0)throw Error('請等待 '+seconds+' 秒後再申請驗證碼。');}
function liveEmailCodeField(){return field('email-code','六位數驗證碼','text','','inputmode="numeric" pattern="[0-9]{6}" minlength="6" maxlength="6" autocomplete="one-time-code"');}
function liveEmailTime(challenge){return challenge?'<p class="small">驗證碼有效至 '+esc(new Date(challenge.expiresAt).toLocaleTimeString('zh-TW',{timeZone:'Asia/Taipei'}))+'（台北時間），請以最新一封驗證信為準。</p>':'';}
function liveEmailRecoveryContent(){
 const challenge=liveState.recovery;
 const fields=recoveryStep===0?field('username','帳號','text','','autocomplete="username"')+field('email','已驗證的電子信箱','email','','maxlength="254" autocomplete="email"'):recoveryStep===1?'<p>若帳號與已驗證信箱相符，系統將寄送驗證碼。請檢查收件匣與垃圾郵件。</p>'+liveEmailCodeField()+liveEmailTime(challenge):field('password','新密碼','password','','minlength="12" maxlength="128" autocomplete="new-password"')+field('confirm-password','確認新密碼','password','','minlength="12" maxlength="128" autocomplete="new-password"');
 return liveAuthErrors(`<h1 id="page-title">找回密碼</h1><form id="recovery-form">${fields}<button class="primary wide" ${recoveryStep===1&&challenge?.verifyUncertain?'disabled':''}>${recoveryStep===0?'寄送驗證碼':recoveryStep===1?'確認驗證碼':'更新密碼'}</button><p id="form-error" class="error-message" role="alert">${esc(liveState.error)}</p></form>${recoveryStep===1?`<div class="actions">${btn('重新申請驗證碼','email-recovery-resend')}${btn('重新填寫帳號與信箱','email-recovery-restart')}</div>`:''}<p>${link('返回登入','login')}</p><div class="actions">${btn('使用原安全問題找回','email-recovery-legacy')}</div>`);
}
function liveEmailRegistrationPending(){return `<h1 id="page-title">確認註冊結果</h1><p>帳號：${esc(emailRegistrationPending.body.username)}</p><p>尚未收到完整結果，請保持此頁開啟。下方按鈕會沿用原資料查詢／重送同一次註冊，不會另建新請求。</p>${btn('確認原註冊請求','email-registration-retry',true)}<p id="form-error" class="error-message" role="alert">${esc(liveState.error)}</p><p>${link('前往登入確認帳號','login')}</p>`;}
async function liveEmailRegister(){
 const pending=emailRegistrationPending;if(!pending)return;
 let data;
 try{data=await liveState.api.call('/auth/register',{method:'POST',auth:false,body:pending.body,headers:{'Idempotency-Key':pending.key}});}catch(e){if(!e.uncertain)emailRegistrationPending=null;throw e;}
 // HTTP success establishes registration even if optional mail metadata is incomplete.
 emailRegistrationPending=null;
 emailVerification=null;
 if(data?.emailVerificationRequired&&data.emailVerification){try{emailVerification={...liveEmailChallenge(data.emailVerification),username:pending.body.username,email:pending.body.email};}catch{}}
 navigate('login');toast(data?.notificationStatus==='QUEUED'?'註冊成功，通知已排程。請登入後完成信箱驗證。':'註冊成功，請登入後查詢信箱驗證狀態。');
}
function liveEmailHome(){
 const info=liveState.emailInfo;
 return `<section class="panel email-settings"><h2>電子信箱</h2><p>${info?esc(info.email||'尚未設定信箱')+' · '+(info.verified?'已驗證':'尚未驗證'):esc(liveState.emailError||'信箱狀態尚未取得')}</p><p>完成信箱驗證後，可使用 Email 驗證碼找回密碼。</p>${btn('管理與驗證信箱','email-manage')}</section>`;
}
function liveEmailManage(){
 const info=liveState.emailInfo,challenge=emailVerification?.username===liveState.profile?.username?emailVerification:null;
 openDialog('管理電子信箱',`<p>${info?esc(info.email||'尚未設定信箱')+' · '+(info.verified?'已驗證':'尚未驗證'):'請先重新查詢信箱狀態。'}</p><p>變更信箱前，原已驗證信箱仍可使用。下方請填網站密碼。</p><form id="email-request-form">${field('email-address','電子信箱','email',info?.email||'','maxlength="254" autocomplete="email"')}${field('email-current-password','目前網站密碼','password','','maxlength="128" autocomplete="current-password"')}<button class="primary">申請／重寄驗證碼</button></form>${challenge?`<form id="email-verify-form">${liveEmailCodeField()}${liveEmailTime(challenge)}<button class="primary">驗證信箱</button></form>`:''}<p class="error-message" id="email-error" role="alert"></p><div class="actions">${btn('重新查詢信箱狀態','email-status')}${btn('關閉','dialog-close')}</div>`,{dark:true});
}
async function liveEmailLoad(){
 const session=liveState.api.session,data=await liveState.api.call('/me/email');
 if(liveState.api.session!==session)return;
 if(typeof data?.verified!=='boolean'||!(data.email===null||typeof data.email==='string'))throw Error('信箱狀態格式不完整。');
 liveState.emailInfo=data;liveState.emailError='';
 if(data.verified&&emailVerification?.username===liveState.profile?.username&&data.email?.toLowerCase()===emailVerification.email?.toLowerCase())emailVerification=null;
}
function liveEmailClear(){emailVerification=null;emailRecoveryIdentity=null;emailRecoveryMode='email';liveState.emailInfo=null;liveState.emailError='';}
function liveEmailHandleError(error,form){
 if(!['EMAIL_NOT_ENABLED','EMAIL_RATE_LIMIT','EMAIL_VERIFICATION_FAILED','REAUTHENTICATION_FAILED','INVALID_EMAIL','REGISTRATION_CONFLICT','ACCOUNT_ALREADY_EXISTS','IDEMPOTENCY_CONFLICT'].includes(error.code))return false;
 if(error.code==='EMAIL_NOT_ENABLED')error.message='Email 功能尚未啟用，請聯絡管理員；找回密碼可先使用原安全問題。';
 if(error.code==='EMAIL_VERIFICATION_FAILED'){
  error.message='驗證碼不正確、已過期或已使用，請確認最新驗證碼，或重新申請。';
  if(form?.id==='recovery-form')liveState.invalidFields=['email-code'];
 }
 if(error.code==='INVALID_EMAIL')liveState.invalidFields=['email'];
 const id=error.code==='REAUTHENTICATION_FAILED'?'email-current-password':error.code==='EMAIL_VERIFICATION_FAILED'?'email-code':error.code==='INVALID_EMAIL'?'email-address':null;
 if(id&&dialog.open){liveState.invalidFields=[id];const input=dialog.querySelector('#'+id);input?.setAttribute('aria-invalid','true');input?.setAttribute('aria-describedby','email-error');input?.focus();}
 return true;
}
async function liveEmailSubmit(form,raw,value){
 const s=liveState;
 if(form.id==='register-form'){
  if(emailRegistrationPending)throw Error('請先確認原註冊結果。');
  if(raw('password')!==raw('confirm-password')){s.invalidFields=['password','confirm-password'];throw Error('兩次密碼不一致');}
  emailRegistrationPending={key:crypto.randomUUID().toLowerCase(),body:{fullName:value('name'),username:value('username'),password:raw('password'),confirmPassword:raw('confirm-password'),nationalId:value('national-id'),securityQuestion:value('question'),securityAnswer:value('answer'),email:value('email')}};
  await liveEmailRegister();form.reset();return true;
 }
 if(form.id==='recovery-form'&&emailRecoveryMode==='email'){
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
   try{const r=await s.api.call('/auth/password/reset',{method:'POST',body:{resetToken:s.recovery.resetToken,newPassword:raw('password'),confirmPassword:raw('confirm-password')},auth:false});if(r?.reset!==true)throw Error('未確認重設結果');liveClearSession('密碼已更新，請重新登入。');}catch(e){if(e.uncertain)liveClearSession('結果尚未確認，請先嘗試用新密碼登入。');else throw e;}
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
 if(action==='email-registration-retry'){await liveEmailRegister();return true;}
 if(action==='email-recovery-mode'||action==='email-recovery-legacy'){emailRecoveryMode=action==='email-recovery-mode'?'email':'legacy';recoveryStep=0;liveState.recovery=null;emailRecoveryIdentity=null;return true;}
 if(action==='email-recovery-restart'){emailRecoveryIdentity=null;recoveryStep=0;return true;}
 if(action==='email-recovery-resend'){
  liveEmailCooldown(liveState.recovery);if(!emailRecoveryIdentity)throw Error('請重新填寫帳號與信箱。');
  liveState.recovery=liveEmailChallenge(await liveState.api.call('/auth/password/email-code',{method:'POST',body:emailRecoveryIdentity,auth:false}));recoveryStep=1;return true;
 }
 if(action==='email-manage'||action==='email-status'){await liveEmailLoad();if(liveState.api.session)liveEmailManage();return true;}
 return false;
}
