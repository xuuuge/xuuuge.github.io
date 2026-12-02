'use strict';

const meals = [...document.querySelectorAll('.meal')];
const dayButtons = [...document.querySelectorAll('[data-select]')];
const checkboxes = [...document.querySelectorAll('[data-check]')];
const prefix = 'baby-feeding:v1:day:';
const completed = new Set();
const byId = id => document.getElementById(id);
let selected = 1;
let sharedDays = [];

function readSaved() {
  try {
    for (let day = 1; day <= meals.length; day++) {
      if (localStorage.getItem(prefix + day) === '1') completed.add(day);
      else completed.delete(day);
    }
  } catch {
    byId('save-hint').textContent = '浏览器限制了保存。请分享进度链接留存这次记录。';
  }
}

function setComplete(day, checked) {
  if (checked) completed.add(day);
  else completed.delete(day);
  try {
    if (checked) localStorage.setItem(prefix + day, '1');
    else localStorage.removeItem(prefix + day);
  } catch {
    byId('save-hint').textContent = '本次勾选暂未保存。可分享进度链接留存。';
  }
}

function render() {
  meals.forEach((meal, i) => {
    const day = i + 1;
    const checked = completed.has(day);
    meal.hidden = day !== selected;
    checkboxes[i].checked = checked;
    const button = dayButtons[i];
    button.classList.toggle('complete', checked);
    button.setAttribute('aria-current', String(day === selected));
    button.setAttribute('aria-label', '第 ' + day + ' 天，' + (checked ? '已完成' : '未完成'));
  });
  document.querySelector('progress').value = completed.size;
  byId('counter').textContent = completed.size + ' / ' + meals.length + ' 天';
  byId('prev').disabled = selected === 1;
  byId('next').disabled = selected === meals.length;
}

function selectDay(day) {
  selected = day;
  render();
}

function shareUrl() {
  const url = new URL(location.href);
  const days = [...completed].sort((a, b) => a - b);
  url.hash = 'done=' + days.join(',');
  return url.href;
}

function readSharedProgress() {
  const raw = location.hash.slice(1);
  byId('import-box').hidden = true;
  if (!/^done=(?:[0-9]{1,2}(?:,[0-9]{1,2}){0,29})?$/.test(raw)) return;
  const days = raw.slice(5) ? raw.slice(5).split(',').map(Number) : [];
  if (days.some(day => day < 1 || day > meals.length)) return;
  sharedDays = [...new Set(days)];
  byId('import-label').textContent = '家人分享了 ' + sharedDays.length + ' 天的完成记录。合并会保留你已勾选的天数。';
  byId('import-box').hidden = false;
}

function hideSharedProgress() {
  byId('import-box').hidden = true;
  const url = new URL(location.href);
  url.hash = '';
  history.replaceState(null, '', url);
}

readSaved();
selected = meals.findIndex((meal, i) => !completed.has(i + 1)) + 1 || meals.length;
dayButtons.forEach(button => button.addEventListener('click', () => selectDay(Number(button.dataset.select))));
checkboxes.forEach(box => box.addEventListener('change', () => {
  setComplete(Number(box.dataset.check), box.checked);
  byId('share-box').hidden = true;
  byId('notice').textContent = '';
  render();
}));
byId('prev').addEventListener('click', () => selectDay(selected - 1));
byId('next').addEventListener('click', () => selectDay(selected + 1));
byId('share').addEventListener('click', async () => {
  const url = shareUrl();
  try {
    await navigator.clipboard.writeText(url);
    byId('notice').textContent = '已复制进度链接，可发给家人。';
  } catch {
    byId('share-url').value = url;
    byId('share-box').hidden = false;
    byId('share-url').select();
  }
});
byId('import').addEventListener('click', () => {
  sharedDays.forEach(day => setComplete(day, true));
  hideSharedProgress();
  render();
  byId('notice').textContent = '已合并家人的完成记录。';
});
byId('dismiss').addEventListener('click', hideSharedProgress);
window.addEventListener('storage', e => {
  if (e.key === null || e.key.startsWith(prefix)) {
    readSaved();
    render();
  }
});
window.addEventListener('hashchange', readSharedProgress);
readSharedProgress();
render();
document.querySelectorAll('#navigator, .done-control, .paging').forEach(el => { el.hidden = false; });
