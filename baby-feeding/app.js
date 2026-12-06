'use strict';

const $ = id => document.getElementById(id);
const meals = [...document.querySelectorAll('.meal')];
const nav = [...document.querySelectorAll('[data-select]')];
const boxes = [...document.querySelectorAll('[data-check]')];
const apiOrigin = window.FEEDING_SYNC_ORIGIN;
const prefix = 'feeding:plan-egg-day4:';
const memberKey = prefix + 'member';
const keyOf = (day, food, field) => [day, food, field].join('|');
const records = new Map();
const reactionChoices = ['未见异常','疑似有反应','不确定'];
const likes = [];
const selects = [];
let selected = 1;
let token = '';
let nickname = '';
let invite = new URLSearchParams(location.hash.slice(1)).get('invite');
let epoch = 0;
let saving = false;
let connected = false;
let fetchingEpoch = null;
let localWarning = '';
const validKey = key => /^[a-f0-9]{64}$/.test(key || '');

function getStored(k) {
  try { return localStorage.getItem(k); } catch { return null; }
}
function remember(k, v) {
  try {
    if (v) localStorage.setItem(k,v);
    else localStorage.removeItem(k);
    return true;
  } catch { return false; }
}
function loadLocal() {
  records.clear();
  try {
    for (let i=0;i<localStorage.length;i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(prefix+'entry:')) records.set(k.slice((prefix+'entry:').length), getStored(k));
    }
  } catch {localWarning = '当前浏览器限制了本机保存。';}
}
function foodKey(food) {return food.replace('顺滑花生酱','花生酱');}
function buildMenus() {
  meals.forEach((meal,i) => {
    const slot = meal.querySelector('.food-records');
    for (const head of meal.querySelectorAll('tbody th')) {
      const food = head.textContent;
      const key = keyOf(i+1,foodKey(food),'liking');
      const like = document.createElement('button');
      like.type = 'button';
      like.className = 'like';
      like.setAttribute('aria-label', '喜欢' + food);
      like.onclick = () => writeEntry(i+1,foodKey(food),'liking',records.get(key)==='喜欢'?'':'喜欢');
      const previous = document.createElement('small');
      previous.className = 'old-liking';
      likes.push({like,previous,key});
      head.append(like,previous);
      const line = document.createElement('div');
      line.className='food-line';
      const title=document.createElement('strong');
      title.textContent=food;
      line.append(title);
      const select=document.createElement('select');
      select.setAttribute('aria-label',food+' 餐后反应');
      select.add(new Option('未记录',''));
      reactionChoices.forEach(v=>select.add(new Option(v,v)));
      selects.push({select,key:keyOf(i+1,foodKey(food),'reaction')});
      select.onchange=()=>writeEntry(i+1,foodKey(food),'reaction',select.value);
      line.append(select);
      slot.append(line);
    }
    const note=document.createElement('small');
    note.textContent='同餐吃了多种食物时，疑似反应只记录观察情况。若出现症状，按下方喂养指南处理。';
    slot.append(note);
  });
}
function render() {
  let count=0;
  meals.forEach((meal,i)=>{
    const day=i+1, checked=records.get(keyOf(day,'','done'))==='yes';
    meal.hidden=day!==selected;
    boxes[i].checked=checked;
    boxes[i].disabled=saving || Boolean(token && !connected);
    if(day<=30 && checked)count++;
    nav[i].classList.toggle('complete',checked);
    nav[i].setAttribute('aria-current',String(day===selected));
    nav[i].setAttribute('aria-label','第 '+day+' 天，'+(checked?'已完成':'未完成'));
  });
  for(const {like,previous,key} of likes){
    const value = records.get(key) || '';
    const liked = value === '喜欢';
    like.setAttribute('aria-pressed',String(liked));
    like.textContent = liked ? '♥' : '♡';
    like.disabled = saving || Boolean(token && !connected);
    previous.textContent = value && !liked ? '上次记录：' + value : '';
    previous.hidden = !previous.textContent;
  }
  for(const {select,key} of selects){
    select.value=records.get(key)||'';
    select.disabled=saving || Boolean(token && !connected);
  }
  $('counter').textContent=count+' / 30 天';
  document.querySelector('progress').value=count;
  $('prev').disabled=selected<=1;
  $('next').disabled=selected>=meals.length;
  $('member').textContent=token ? (nickname || '家庭成员')+' · 家庭记录' : '本机记录';
  $('signed-out').hidden=Boolean(token);
  $('signed-in').hidden=!token;
  $('create').hidden=Boolean(invite);
  $('join').hidden=!invite;
}
async function api(path, body, auth=token) {
  if(!apiOrigin) throw Error('家庭同步尚未启用，当前可使用本机记录。');
  const headers={};
  if(auth)headers.Authorization='Bearer '+auth;
  if(body)headers['Content-Type']='application/json';
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),12000);
  let response, data;
  try {
    response=await fetch(apiOrigin+path,{method:body?'POST':'GET',headers,
      body:body?JSON.stringify(body):undefined,cache:'no-store',credentials:'omit',
      signal:controller.signal});
    data=await response.json();
  } catch {throw Error('连接失败，请检查网络后重试。');}
  finally {clearTimeout(timeout);}
  if(!response.ok)throw Error(data.error || '请求未完成，请重试。');
  return data;
}
function nextOpen() {
  const m=meals.find((_,i)=>records.get(keyOf(i+1,'','done'))!=='yes');
  selected=m?Number(m.dataset.day):1;
}
async function refresh(move=false) {
  if(!token || saving || fetchingEpoch===epoch)return;
  const version=epoch;
  fetchingEpoch=version;
  try {
    const data=await api('/state');
    if(version!==epoch)return;
    records.clear();
    data.entries.forEach(row=>records.set(keyOf(row.day,row.food,row.field),row.value));
    nickname=data.name;connected=true;
    $('sync-status').textContent='家庭进度已同步';
    if(move)nextOpen();
  } catch(e) {
    if(version!==epoch)return;
    connected=false;
    $('sync-status').textContent=e.message+' 将自动重试。';
  } finally {
    if(fetchingEpoch===version)fetchingEpoch=null;
  }
  render();
}
async function writeEntry(day,food,field,value){
  if(saving)return;
  const key=keyOf(day,food,field);
  if(!token){
    if(!remember(prefix+'entry:'+key,value)) localWarning='浏览器限制了保存，本次记录仅在此页有效。';
    records.set(key,value);
    $('sync-status').textContent=localWarning || '仅保存在本机。要共享进度，请加入同一个家庭。';
    render();return;
  }
  const version=++epoch;
  saving=true;render();
  $('sync-status').textContent='正在同步…';
  try {
    await api('/entry',{day,food,field,value});
    if(version!==epoch)return;
    records.set(key,value);
    $('sync-status').textContent='已保存到家庭记录';
  } catch(e){
    if(version===epoch)$('sync-status').textContent='保存未确认，请核对后再试。'+e.message;
  } finally {
    if(version===epoch){saving=false;render();}
  }
}
function cleanInvite(){
  invite=null;
  if(location.hash.startsWith('#invite=')) history.replaceState(null,'',location.pathname+location.search);
}
function showCopy(label,value){
  $('copy-label').textContent=label;
  $('copy-value').value=value;
  $('copy-panel').hidden=false;
}
function authenticate(key,name) {
  ++epoch;token=key;nickname=name;connected=false;records.clear();saving=false;
  const persisted=remember(memberKey,key);
  $('login-key').value='';
  $('copy-panel').hidden=true;
  $('account-status').textContent=persisted?'已登录。请把个人登录码保存在安全的地方。':'请保存个人登录码，当前浏览器无法记住登录。';
  cleanInvite();render();return refresh(true);
}
let accountBusy=false;
async function accountAction(action) {
  if(accountBusy || saving)return;
  accountBusy=true;
  try {await action();}catch(e){$('account-status').textContent=e.message;}
  finally{accountBusy=false;}
}
for(const action of ['create','join']){
  $(action).onclick=()=>accountAction(async()=>{
    const name=$('nickname').value.trim();
    if(!name)throw Error('请先填写家人称呼。');
    const data=await api('/'+action,{name,invite},'');
    await authenticate(data.key,data.name);
    showCopy('你的个人登录码，请私下保存以便再次登录。',data.key);
  });
}
$('login').onclick=()=>accountAction(async()=>{
  const key=$('login-key').value.trim();
  if(!validKey(key))throw Error('请输入完整的个人登录码。');
  const data=await api('/state',null,key);
  await authenticate(key,data.name);
});
$('invite').onclick=()=>accountAction(async()=>{
  const data=await api('/invite',{});
  const link=new URL(location.href);
  link.hash='invite='+data.invite;
  showCopy('仅发给要加入的家人。链接 24 小时内可使用一次。',link.href);
});
$('backup').onclick=()=>showCopy('个人登录码，相当于密码，请私下保存。',token);
$('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText($('copy-value').value);$('account-status').textContent='已复制。';}
  catch{$('copy-value').select();$('account-status').textContent='请复制选中的内容。';}
};
$('logout').onclick=()=>accountAction(async()=>{
  if(!confirm('确认退出？请先保存个人登录码，便于下次登录。'))return;
  ++epoch;remember(memberKey,'');token='';nickname='';connected=false;
  $('copy-value').value='';$('copy-panel').hidden=true;
  $('account-status').textContent='已退出家庭记录。';
  $('sync-status').textContent='当前显示本机记录。';loadLocal();nextOpen();render();
});
boxes.forEach((box,i)=>box.onchange=()=>writeEntry(i+1,'','done',box.checked?'yes':'no'));
nav.forEach((button,i)=>button.onclick=()=>{selected=i+1;render();});
$('prev').onclick=()=>{selected--;render();};
$('next').onclick=()=>{selected++;render();};
document.querySelectorAll('#navigator,.done-control,.paging').forEach(el=>{el.hidden=false;});
buildMenus();loadLocal();nextOpen();
const saved=getStored(memberKey);
if(validKey(saved)){token=saved;records.clear();$('sync-status').textContent='正在读取家庭进度…';}
if(invite){
  $('login-panel').open=true;
  $('account-status').textContent=token?'已登录。若要接受另一家庭的邀请，请先退出。':'输入称呼，接受邀请后即可与家人共用记录。';
}
const oldDays=Array.from({length:30},(_,i)=>i+1).filter(day=>getStored('baby-feeding:v1:day:'+day)==='1');
if(oldDays.length){
  $('legacy').hidden=false;
  $('legacy').textContent='旧菜单曾完成第 '+oldDays.join('、')+' 天。新版食材日期有调整，请按实际情况重新勾选。';
}
if(!apiOrigin){
  $('login-panel').hidden=true;
  $('sync-status').textContent='当前使用本机记录，家庭同步待连接。';
}
render();refresh(true);
setInterval(()=>{if(!document.hidden)refresh();},5000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
window.addEventListener('storage',e=>{
  if(e.key===memberKey){location.reload();return;}
  if(!token && (!e.key || e.key.startsWith(prefix+'entry:'))){loadLocal();render();}
});
