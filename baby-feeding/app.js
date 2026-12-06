'use strict';

const $ = id => document.getElementById(id);
const meals = [...document.querySelectorAll('.meal')];
const nav = [...document.querySelectorAll('[data-select]')];
const boxes = [...document.querySelectorAll('[data-check]')];
const apiOrigin = window.FEEDING_SYNC_ORIGIN;
const keyOf = (day, food, field) => [field === 'liking' ? 0 : day, food, field].join('|');
const records = new Map();
const reactionChoices = ['未见异常','疑似有反应','不确定'];
const likes = [];
const selects = [];
let selected = 1;
let epoch = 0;
let saving = false;
let connected = false;
let fetchingEpoch = null;
let firstLoad = true;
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
    boxes[i].disabled=saving || !connected;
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
    like.disabled = saving || !connected;
    previous.textContent = value && !liked ? '上次记录：' + value : '';
    previous.hidden = !previous.textContent;
  }
  for(const {select,key} of selects){
    select.value=records.get(key)||'';
    select.disabled=saving || !connected;
  }
  $('counter').textContent=firstLoad?'':count+' / 30 天';
  document.querySelector('progress').value=count;
  $('prev').disabled=selected<=1;
  $('next').disabled=selected>=meals.length;
}
async function api(path, body) {
  const headers={};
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
  if(!response.ok)throw Object.assign(Error(data.error || '请求未完成，请重试。'),{status:response.status});
  return data;
}
function nextOpen() {
  const m=meals.find((_,i)=>records.get(keyOf(i+1,'','done'))!=='yes');
  selected=m?Number(m.dataset.day):1;
}
async function refresh() {
  if(saving || fetchingEpoch===epoch)return;
  const version=epoch;
  fetchingEpoch=version;
  try {
    const data=await api('/v2/state');
    if(version!==epoch)return;
    records.clear();
    data.entries.forEach(row=>records.set(keyOf(row.day,row.food,row.field),row.value));
    connected=true;
    $('sync-status').textContent='';
    if(firstLoad){nextOpen();firstLoad=false;}
  } catch(e) {
    if(version!==epoch)return;
    connected=false;
    const status=firstLoad ? $('load-error') : $('sync-status');
    status.textContent=e.message+' 将自动重试。';
    status.hidden=false;
  } finally {
    if(fetchingEpoch===version)fetchingEpoch=null;
  }
  render();
  if(!firstLoad){
    $('load-error').hidden=true;
    document.documentElement.classList.remove('loading-plan');
  }
}
async function writeEntry(day,food,field,value){
  if(saving || !connected)return;
  const key=keyOf(day,food,field);
  const version=++epoch;
  saving=true;render();
  $('sync-status').textContent='正在同步…';
  try {
    await api('/v2/entry',{day,food,field,value});
    if(version!==epoch)return;
    records.set(key,value);
    $('sync-status').textContent='';
  } catch(e){
    if(version===epoch)$('sync-status').textContent='保存未确认，请核对后再试。'+e.message;
  } finally {
    if(version===epoch){saving=false;render();}
  }
}
boxes.forEach((box,i)=>box.onchange=()=>writeEntry(i+1,'','done',box.checked?'yes':'no'));
nav.forEach((button,i)=>button.onclick=()=>{selected=i+1;render();});
$('prev').onclick=()=>{selected--;render();};
$('next').onclick=()=>{selected++;render();};
document.querySelectorAll('#navigator,.done-control,.paging').forEach(el=>{el.hidden=false;});
buildMenus();
render();refresh();
setInterval(()=>{if(!document.hidden)refresh();},5000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
window.addEventListener('online',()=>refresh());
