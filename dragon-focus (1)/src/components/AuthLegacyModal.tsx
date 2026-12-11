import React, { useState } from 'react';
import { GameState } from '../types/game';
import { AuthUserSummary } from '../services/gameApi';
import { readLegacySnapshot } from '../utils/storage';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  Database,
  History,
  LogOut,
  X,
} from 'lucide-react';

interface AuthLegacyModalProps {
  state: GameState;
  cloudUser: AuthUserSummary | null;
  cloudReady: boolean;
  onClose: () => void;
  onSignIn: (
    email: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onSignUp: (
    email: string,
    password: string,
    username: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onSignOut: () => Promise<void>;
  onImportLegacy: (minutes: number, coins: number) => Promise<void>;
  onUpdateUsername: (username: string) => void;
}

export const AuthLegacyModal: React.FC<AuthLegacyModalProps> = ({
  state,
  cloudUser,
  cloudReady,
  onClose,
  onSignIn,
  onSignUp,
  onSignOut,
  onImportLegacy,
  onUpdateUsername,
}) => {
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState(state.profile.username);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const detectedSnapshot = readLegacySnapshot();
  const [legacyMinutes, setLegacyMinutes] = useState<number>(
    detectedSnapshot?.focusMinutes ?? 0
  );
  const [legacyCoins, setLegacyCoins] = useState<number>(
    detectedSnapshot?.coins ?? 0
  );
  const [importing, setImporting] = useState(false);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    const res =
      authTab === 'login'
        ? await onSignIn(email, password)
        : await onSignUp(email, password, username);
    setAuthBusy(false);
    if (!res.ok) {
      setAuthError(res.error || 'Không thể đăng nhập Supabase.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-5 backdrop-blur-xs">
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-[#1A251F] border-2 border-[#4B6855] rounded-xl shadow-2xl overflow-hidden text-[#F4F2E8]">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-[#131C17] border-b-2 border-[#395041]">
          <div className="flex items-center gap-2.5">
            <Cloud className="w-5 h-5 text-[#74C0FC]" />
            <div>
              <h2 className="font-pixel text-base text-[#F4F2E8]">
                Tài Khoản Supabase & Nhập Dữ Liệu Cũ
              </h2>
              <p className="text-xs text-[#9EB7A6]">
                Đồng bộ đa thiết bị qua Supabase & bảo toàn lịch sử Focus cũ
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg bg-[#25342C] hover:bg-[#31453A] border border-[#435E4D]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Local Profile Username */}
          <div className="p-3.5 rounded-xl bg-[#202E27] border border-[#3B5444] flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-[#FFE8A3]">
                Tên Nhà Thám Hiểm
              </div>
              <div className="text-[11px] text-[#9EB7A6]">
                Hiển thị trên thanh nhân vật góc trên trái
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                maxLength={24}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="px-3 py-1.5 rounded-lg bg-[#131C17] border border-[#3E5848] text-xs text-white"
              />
              <button
                type="button"
                onClick={() => {
                  if (username.trim()) onUpdateUsername(username.trim());
                }}
                className="px-3 py-1.5 rounded-lg bg-[#355540] hover:bg-[#446D52] text-xs font-bold text-[#FFE8A3]"
              >
                Lưu tên
              </button>
            </div>
          </div>

          {/* Supabase Auth Section */}
          <div className="p-4 rounded-xl bg-[#202E27] border-2 border-[#3E5848] space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-[#D0EBFF]">
                <Database className="w-4 h-4" />
                Trạng thái Supabase Cloud
              </div>
              <span
                className={`text-[11px] px-2 py-0.5 rounded font-semibold ${
                  cloudReady
                    ? 'bg-[#254632] text-[#8CE99A]'
                    : 'bg-[#3C2F1E] text-[#FFD8A8]'
                }`}
              >
                {cloudReady ? 'Đã cấu hình URL/Key' : 'Chế độ Local Preview'}
              </span>
            </div>

            {!cloudReady ? (
              <div className="p-3 rounded-lg bg-[#16201B] border border-[#344A3C] text-xs text-[#C6D9CC] space-y-1.5">
                <p>
                  Ứng dụng đã tích hợp sẵn Supabase Auth + 10 bảng PostgreSQL + RLS + RPC nguyên tử trong thư mục{' '}
                  <code className="text-[#FFE8A3]">supabase/migrations/</code>.
                </p>
                <p className="text-[#9EB7A6]">
                  Để bật đồng bộ đám mây thật, hãy điền{' '}
                  <code className="text-[#FFE8A3]">VITE_SUPABASE_URL</code> và{' '}
                  <code className="text-[#FFE8A3]">VITE_SUPABASE_ANON_KEY</code>{' '}
                  vào <code className="text-[#FFE8A3]">.env</code>. Hiện tại dữ liệu được bảo vệ an toàn qua engine cục bộ.
                </p>
              </div>
            ) : cloudUser ? (
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-[#16201B] border border-[#344A3C]">
                <div className="text-xs">
                  <div className="text-[#8CE99A] font-semibold">
                    Đã kết nối Supabase:
                  </div>
                  <div className="font-mono text-[#F4F2E8]">{cloudUser.email}</div>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#422323] hover:bg-[#592F2F] text-xs font-semibold text-[#FFC9C9]"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Đăng xuất
                </button>
              </div>
            ) : (
              <form onSubmit={handleAuthSubmit} className="space-y-3">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setAuthTab('login')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                      authTab === 'login'
                        ? 'bg-[#355540] text-[#FFE8A3]'
                        : 'bg-[#16201B] text-[#9EB7A6]'
                    }`}
                  >
                    Đăng nhập
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuthTab('register')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                      authTab === 'register'
                        ? 'bg-[#355540] text-[#FFE8A3]'
                        : 'bg-[#16201B] text-[#9EB7A6]'
                    }`}
                  >
                    Đăng ký mới
                  </button>
                </div>

                {authError && (
                  <div className="p-2.5 rounded-lg bg-[#3B1E22] border border-[#7A3B42] text-xs text-[#FFC9C9] flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    {authError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email..."
                    className="px-3 py-2 rounded-lg bg-[#131C17] border border-[#3E5848] text-xs text-white"
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mật khẩu (>= 6 ký tự)..."
                    className="px-3 py-2 rounded-lg bg-[#131C17] border border-[#3E5848] text-xs text-white"
                  />
                </div>

                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-2 rounded-lg bg-[#74C0FC] hover:bg-[#A5D8FF] text-[#131C17] font-bold text-xs"
                >
                  {authBusy
                    ? 'Đang kết nối...'
                    : authTab === 'login'
                    ? 'Đăng nhập & Đồng bộ dữ liệu'
                    : 'Tạo tài khoản Supabase'}
                </button>
              </form>
            )}
          </div>

          {/* One-Time Legacy Focus Importer */}
          <div className="p-4 rounded-xl bg-[#202E27] border-2 border-[#4C5C3D] space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-[#FFE8A3]">
                <History className="w-4 h-4" />
                Nhập Dữ Liệu Focus Cũ (Legacy Import — Chỉ 1 Lần)
              </div>
              {state.profile.legacyImported && (
                <span className="flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-[#254632] text-[#8CE99A] font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Đã nhập 1 lần
                </span>
              )}
            </div>

            {state.profile.legacyImported ? (
              <p className="text-xs text-[#9CE38D]">
                Dữ liệu Focus cũ đã được ghi nhận vào lịch sử (<code className="font-mono">source = &quot;legacy&quot;</code>). Hệ thống khóa chức năng nhập lại để đảm bảo công bằng.
              </p>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-[#C6D9CC]">
                  Nếu bạn từng tập trung ở phiên bản trước, hãy nhập số phút Focus và số Coin cũ để cộng dồn hợp lệ 1 lần duy nhất (hệ thống tự động phát hiện dữ liệu <code className="text-[#FFE8A3]">dragon_focus_state_v1</code> nếu có).
                </p>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-[#9EB7A6] mb-1">
                      Tổng phút Focus cũ
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100000}
                      value={legacyMinutes}
                      onChange={(e) =>
                        setLegacyMinutes(Math.max(0, Number(e.target.value)))
                      }
                      className="w-full px-3 py-2 rounded-lg bg-[#131C17] border border-[#3E5848] font-mono text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#9EB7A6] mb-1">
                      Số Coin cũ tương ứng
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100000}
                      value={legacyCoins}
                      onChange={(e) =>
                        setLegacyCoins(Math.max(0, Number(e.target.value)))
                      }
                      className="w-full px-3 py-2 rounded-lg bg-[#131C17] border border-[#3E5848] font-mono text-xs text-white"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  disabled={importing || (legacyMinutes <= 0 && legacyCoins <= 0)}
                  onClick={async () => {
                    setImporting(true);
                    await onImportLegacy(legacyMinutes, legacyCoins);
                    setImporting(false);
                  }}
                  className="w-full py-2.5 rounded-lg bg-[#E7C77A] hover:bg-[#F5D98E] disabled:opacity-40 text-[#1A251F] text-xs font-bold"
                >
                  {importing
                    ? 'Đang nhập dữ liệu...'
                    : 'Xác nhận nhập dữ liệu Focus cũ (1 lần duy nhất)'}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
