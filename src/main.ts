import { isSupabaseConfigured, supabase } from './lib/supabase';
import { getGameState } from './lib/gameApi';
import './style.css';

const root = document.querySelector<HTMLDivElement>('#app')!;
function render(message: string) { root.innerHTML = `<section class="panel"><div class="dragon">🐉</div><h1>Dragon Focus</h1><p>${message}</p><p class="muted">1 phút Focus hợp lệ = 1 Coin · Đảo mở tại 0 / 120 / 300 / 600 / 1.200 phút</p><a href="/prototype.html">Mở bản giao diện prototype</a></section>`; }
async function boot() {
  try {
    if (!isSupabaseConfigured || !supabase) {
      render('Website đã được build thành công nhưng chưa cấu hình Supabase. Hãy thêm VITE_SUPABASE_URL và VITE_SUPABASE_ANON_KEY trong Netlify → Site configuration → Environment variables.');
      return;
    }
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) { render('Bạn chưa đăng nhập. Hãy cấu hình Supabase Auth và tích hợp màn hình đăng nhập trước khi chơi.'); return; }
    const state = await getGameState();
    render(`Đã kết nối Supabase. Tổng Focus hợp lệ: ${state.profile.total_focus_minutes} phút · Coin: ${state.wallet.coins}.`);
  } catch (e) { render(`Chưa thể kết nối backend: ${e instanceof Error ? e.message : String(e)}`); }
}
boot();
