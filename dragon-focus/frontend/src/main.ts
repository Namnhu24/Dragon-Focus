import './style.css';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import * as api from './lib/gameApi';

declare global { interface Window { DF?: unknown } }

const app = document.querySelector<HTMLDivElement>('#app')!;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { class?: string } = {}, ...kids: Array<Node | string>) => {
  const n = document.createElement(tag);
  const { class: cls, ...rest } = props as Record<string, unknown>;
  if (cls) n.className = String(cls);
  Object.assign(n, rest);
  n.append(...kids);
  return n;
};

/** Bridge used by /prototype.html when it runs inside this page (same origin). Every call is an RPC; the server is the authority. */
function exposeBridge() {
  window.DF = {
    world: api.getWorld,
    state: api.getGameState,
    buyEgg: api.buyEgg, incubate: api.incubateEgg, hatch: api.hatchEgg,
    place: api.placeBuilding, move: api.moveBuilding, upgrade: api.upgradeBuilding, recall: api.recallBuilding,
    focus: { start: api.startFocus, heartbeat: api.heartbeatFocus, pause: api.pauseFocus, resume: api.resumeFocus, cancel: api.cancelFocus, complete: api.completeFocus },
    farm: api.getFarm, plant: api.plantCrop, harvest: api.harvestCrop, sell: api.sellFood, gemFood: api.gemFood,
    feed: api.feedDragon, pet: api.petDragon, evolve: api.evolveDragon, claim: api.claimIncome,
    tasks: { list: api.listTasks, insert: api.insertTask, update: api.updateTask, remove: api.removeTask, claim: api.claimTaskReward, status: api.taskRewardStatus }, tz: api.setTimezone, ach: api.claimAchievements,
    explain: api.explainError,
  };
}

function showMessage(title: string, text: string) {
  app.replaceChildren(el('main', { class: 'panel' }, el('div', { class: 'dragon', textContent: '🐉' }), el('h1', { textContent: title }), el('p', { class: 'muted', textContent: text }), el('a', { href: '/prototype.html', textContent: 'Chơi offline (dữ liệu chỉ lưu trên máy này)' })));
}

function showLogin(note = '') {
  const email = el('input', { type: 'email', placeholder: 'Email', autocomplete: 'email', required: true });
  const pass = el('input', { type: 'password', placeholder: 'Mật khẩu (ít nhất 8 ký tự)', autocomplete: 'current-password', minLength: 8, required: true });
  const msg = el('p', { class: 'muted', role: 'status', textContent: note });
  const run = async (mode: 'in' | 'up') => {
    if (!supabase) return;
    msg.textContent = 'Đang xử lý...';
    const creds = { email: email.value.trim(), password: pass.value };
    const { data, error } = mode === 'in' ? await supabase.auth.signInWithPassword(creds) : await supabase.auth.signUp(creds);
    if (error) msg.textContent = error.message;
    else if (mode === 'up' && !data.session) msg.textContent = 'Đã tạo tài khoản. Hãy mở email để xác nhận rồi đăng nhập.';
  };
  const form = el('form', { class: 'login' }, email, pass,
    el('button', { type: 'submit', textContent: 'Đăng nhập' }),
    el('button', { type: 'button', class: 'alt', textContent: 'Tạo tài khoản', onclick: () => void run('up') }), msg);
  form.addEventListener('submit', (e) => { e.preventDefault(); void run('in'); });
  app.replaceChildren(el('main', { class: 'panel' }, el('div', { class: 'dragon', textContent: '🐉' }), el('h1', { textContent: 'Dragon Focus' }), el('p', { class: 'muted', textContent: 'Đăng nhập để lưu tiến trình trên máy chủ. Coins, trứng, rồng và công trình đều được máy chủ kiểm tra.' }), form, el('a', { class: 'ghost', href: '/prototype.html', textContent: 'Chơi offline' })));
}

function showGame(userEmail: string) {
  exposeBridge();
  const bar = el('div', { class: 'bar' }, el('span', { textContent: userEmail }), el('button', { type: 'button', textContent: 'Đăng xuất', onclick: () => void supabase?.auth.signOut() }));
  const frame = el('iframe', { class: 'game', src: '/prototype.html?online=1', title: 'Dragon Focus' });
  app.replaceChildren(el('div', { class: 'host' }, bar, frame));
}

async function boot() {
  if (!isSupabaseConfigured || !supabase) {
    showMessage('Chưa cấu hình Supabase', 'Thêm VITE_SUPABASE_URL và VITE_SUPABASE_ANON_KEY trong Netlify Environment variables, rồi deploy lại.');
    return;
  }
  const { data } = await supabase.auth.getSession();
  if (data.session) showGame(data.session.user.email ?? 'Đã đăng nhập'); else showLogin();
}

void boot();
supabase?.auth.onAuthStateChange((event) => { if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') void boot(); });
