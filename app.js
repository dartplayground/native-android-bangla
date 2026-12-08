import { marked } from 'https://cdn.jsdelivr.net/npm/marked@12.0.2/+esm';
import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs';

// [id, শিরোনাম, অংশ]
const LESSONS = [
  ['00-intro', 'শুরু করার আগে: রোডম্যাপ', 'ভূমিকা'],
  ['01-setup', 'Android development-এর মানচিত্র ও setup', 'Part 1 — Kotlin foundation'],
  ['02-kotlin-basics', 'Kotlin syntax ও function', 'Part 1 — Kotlin foundation'],
  ['03-oop', 'OOP ও object design', 'Part 1 — Kotlin foundation'],
  ['04-null-generics', 'Null safety, generics ও collections', 'Part 1 — Kotlin foundation'],
  ['05-coroutines', 'Coroutine-এর মানসিক মডেল', 'Part 1 — Kotlin foundation'],
  ['06-first-compose', 'প্রথম Compose screen', 'Part 2 — Android ও Compose'],
  ['07-layout', 'Layout, Modifier ও Material Design', 'Part 2 — Android ও Compose'],
  ['07.1-layouts', 'Layout গভীরে: Row, Column, Box থেকে custom Layout', 'Part 2 — Android ও Compose'],
  ['07.2-modifiers', 'Modifier সম্পূর্ণ গাইড', 'Part 2 — Android ও Compose'],
  ['07.3-basic-components', 'Component: Text, Image, Button ও input', 'Part 2 — Android ও Compose'],
  ['07.4-container-components', 'Component: Card, dialog, sheet, navigation ও feedback', 'Part 2 — Android ও Compose'],
  ['08-state', 'State management: state, recomposition ও কোথায় রাখবে', 'Part 2 — Android ও Compose'],
  ['09-hoisting', 'State hoisting ও UDF', 'Part 2 — Android ও Compose'],
  ['10-side-effects', 'Compose lifecycle ও side effects', 'Part 2 — Android ও Compose'],
  ['11-animation', 'Animation, gesture ও adaptive UI', 'Part 2 — Android ও Compose'],
  ['12-flow', 'Flow, StateFlow ও SharedFlow', 'Part 2 — Android ও Compose'],
  ['13-navigation', 'Compose Navigation', 'Part 3 — Navigation ও architecture'],
  ['14-components', 'Activity, Intent ও app components', 'Part 3 — Navigation ও architecture'],
  ['14.1-views-fragments', 'XML View, RecyclerView, Fragment ও interop', 'Part 3 — Navigation ও architecture'],
  ['15-architecture', 'ViewModel, repository ও Hilt', 'Part 3 — Navigation ও architecture'],
  ['16-retrofit', 'Retrofit ও API error model', 'Part 4 — Data ও offline-first'],
  ['17-room', 'Room ও schema migration', 'Part 4 — Data ও offline-first'],
  ['18-offline-first', 'Offline-first ও synchronization', 'Part 4 — Data ও offline-first'],
  ['19-datastore-files', 'DataStore, SharedPreferences ও filesystem', 'Part 4 — Data ও offline-first'],
  ['20-threading', 'Threading, dispatcher ও cancellation', 'Part 5 — Background ও hardware'],
  ['21-workmanager', 'WorkManager ও durable background work', 'Part 5 — Background ও hardware'],
  ['22-hardware', 'Camera, NFC, Bluetooth, Wi‑Fi, print ও share', 'Part 5 — Background ও hardware'],
  ['23-quality-release', 'Testing, accessibility, performance ও release', 'Part 6 — Quality ও capstone'],
  ['24-capstone-kmp', 'Capstone এবং Compose Multiplatform', 'Part 6 — Quality ও capstone'],
];

function applyTheme() {
  const dark = document.documentElement.dataset.theme === 'dark';
  document.getElementById('hl-light').disabled = dark;
  document.getElementById('hl-dark').disabled = !dark;
  mermaid.initialize({ startOnLoad: false, theme: dark ? 'dark' : 'neutral', fontFamily: 'Hind Siliguri, sans-serif' });
}
applyTheme();
document.getElementById('theme').onclick = () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  localStorage.setItem('nabn-theme', next);
  applyTheme();
  render(); // mermaid ডায়াগ্রাম নতুন থিমে আঁকতে
};

const nav = document.getElementById('nav');
const content = document.getElementById('content');
const visited = new Set(JSON.parse(localStorage.getItem('nabn-visited') ?? '[]'));

function buildNav(current) {
  let html = '';
  let group = '';
  LESSONS.forEach(([id, title, part], i) => {
    if (part !== group) { group = part; html += `<div class="nav-group">${part}</div>`; }
    html += `<a href="#${id}" class="${id === current ? 'active' : ''} ${visited.has(id) ? 'seen' : ''}">
      <span class="num">${id.split('-')[0]}</span>${title}</a>`;
  });
  nav.innerHTML = html;
  const pct = Math.round((visited.size / LESSONS.length) * 100);
  document.getElementById('progress').innerHTML = `<div style="width:${pct}%"></div><span>অগ্রগতি ${pct}%</span>`;
}

function buildQuiz(text) {
  const lines = text.trim().split('\n');
  const box = document.createElement('div');
  box.className = 'quiz';
  const explain = lines.filter((l) => l.startsWith('>')).map((l) => l.slice(1).trim()).join(' ');
  box.innerHTML = `<div class="quiz-q">🧠 ${marked.parseInline(lines[0])}</div>`;
  lines.filter((l) => /^[+-] /.test(l)).forEach((l) => {
    const b = document.createElement('button');
    b.innerHTML = marked.parseInline(l.slice(2));
    b.onclick = () => {
      if (l[0] === '+') {
        b.classList.add('right');
        box.querySelectorAll('button').forEach((x) => { x.disabled = true; });
        if (explain) box.insertAdjacentHTML('beforeend', `<div class="quiz-ex">✅ ${marked.parseInline(explain)}</div>`);
      } else {
        b.classList.add('wrong');
        b.disabled = true;
      }
    };
    box.appendChild(b);
  });
  return box;
}

async function render() {
  const id = location.hash.slice(1) || LESSONS[0][0];
  const idx = LESSONS.findIndex((l) => l[0] === id);
  if (idx < 0) { location.hash = LESSONS[0][0]; return; }
  content.innerHTML = '<p class="loading">লোড হচ্ছে...</p>';
  const md = await fetch(`lessons/${id}.md`).then((r) => r.text());
  content.innerHTML = marked.parse(md);
  content.querySelector('h1')?.insertAdjacentHTML('afterend',
    `<div class="meta"><span>${LESSONS[idx][2]}</span><span>অধ্যায় ${id.split('-')[0]}</span></div>`);

  const mermaids = [];
  content.querySelectorAll('pre > code').forEach((code) => {
    const pre = code.parentElement;
    const lang = (code.className.match(/language-(\S+)/) ?? [])[1];
    if (lang === 'quiz') {
      pre.replaceWith(buildQuiz(code.textContent));
    } else if (lang === 'mermaid') {
      const div = document.createElement('div');
      div.className = 'mermaid';
      div.textContent = code.textContent;
      pre.replaceWith(div);
      mermaids.push(div);
    } else {
      if (lang) window.hljs?.highlightElement(code);
      const btn = document.createElement('button');
      btn.className = 'copy';
      btn.textContent = 'কপি';
      btn.onclick = () => navigator.clipboard.writeText(code.textContent).then(() => { btn.textContent = '✓ কপি হয়েছে'; });
      pre.appendChild(btn);
    }
  });
  content.querySelectorAll('table').forEach((t) => t.outerHTML = `<div class="table-wrap">${t.outerHTML}</div>`);
  content.querySelectorAll('a[href^="http"]').forEach((a) => { a.target = '_blank'; a.rel = 'noopener'; });
  if (mermaids.length) mermaid.run({ nodes: mermaids });

  const prev = LESSONS[idx - 1];
  const next = LESSONS[idx + 1];
  content.insertAdjacentHTML('beforeend', `<nav class="pager">
    ${prev ? `<a href="#${prev[0]}">← ${prev[1]}</a>` : '<span></span>'}
    ${next ? `<a href="#${next[0]}" class="next">${next[1]} →</a>` : '<span></span>'}</nav>`);

  visited.add(id);
  localStorage.setItem('nabn-visited', JSON.stringify([...visited]));
  buildNav(id);
  document.title = `${LESSONS[idx][1]} — Native Android বাংলায়`;
  document.body.classList.remove('nav-open');
  window.scrollTo(0, 0);
}

document.getElementById('menu').onclick = () => document.body.classList.toggle('nav-open');
addEventListener('hashchange', render);
render();
