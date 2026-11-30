'use server';

import { redirect } from 'next/navigation';
import { q, q1 } from '@/lib/db';
import {
  audit, clientIp, createSession, destroySession, getUser, hashPassword, loginFailed, loginLocked,
  loginSucceeded, validateNewPassword, verifyPassword,
} from '@/lib/auth';
import { ipAllowed, restrictionOn } from '@/lib/access';
import { authenticationOptions, verifyAuthentication } from '@/lib/passkey';

export async function login(_prev, formData) {
  const ip = await clientIp();
  const wait = loginLocked(ip);
  if (wait) return { error: `로그인 시도가 너무 많습니다. ${wait}분 후 다시 시도해주세요.` };

  const username = String(formData.get('username') || '').trim();
  const password = String(formData.get('password') || '');
  const user = username ? await q1('SELECT id, salt, hash, is_super FROM dash_users WHERE username = $1', [username]) : null;
  // 계정이 없어도 같은 시간이 걸리도록 해시 계산은 항상 수행
  const ok = await verifyPassword(password, user?.salt || '00', user?.hash || '00'.repeat(64));
  if (!user || !ok) {
    loginFailed(ip);
    await audit(user?.id || null, 'login_failed', { username });
    return { error: '아이디 또는 비밀번호가 올바르지 않습니다.', username };
  }
  // 슈퍼관리자 접근 제한: 허용 IP가 아니면 패스키로 한 번 더 확인
  if (user.is_super && (await restrictionOn()) && !(await ipAllowed(ip))) {
    const pk = await authenticationOptions(user.id);
    if (!pk) {
      await audit(user.id, 'super_access_blocked', { reason: 'no_passkey' });
      return { error: '등록된 장소(IP)가 아니고 등록된 패스키도 없어 로그인할 수 없습니다. 허용된 장소에서 로그인해 패스키를 등록하세요.', username };
    }
    await audit(user.id, 'login_passkey_required');
    return { passkey: pk, username };
  }
  loginSucceeded(ip);
  await q('UPDATE dash_users SET last_login_at = now() WHERE id = $1', [user.id]);
  await createSession(user.id);
  await audit(user.id, 'login');
  redirect('/');
}

/** 로그인 2단계: 패스키 확인 (비밀번호 확인 때 받은 token + 브라우저 응답) */
export async function loginPasskey(token, response) {
  const ip = await clientIp();
  const wait = loginLocked(ip);
  if (wait) return { error: `로그인 시도가 너무 많습니다. ${wait}분 후 다시 시도해주세요.` };
  const r = await verifyAuthentication(token, response);
  if (r.error) {
    loginFailed(ip);
    await audit(r.userId || null, 'login_failed', { passkey: true, reason: r.error.slice(0, 80) });
    return { error: r.error };
  }
  loginSucceeded(ip);
  await q('UPDATE dash_users SET last_login_at = now() WHERE id = $1', [r.userId]);
  await createSession(r.userId, { passkeyId: r.passkeyId });
  await audit(r.userId, 'login', { passkey: r.label });
  return { ok: true };
}

export async function logout() {
  const user = await getUser();
  if (user) await audit(user.id, 'logout');
  await destroySession();
  redirect('/login');
}

export async function changePassword(_prev, formData) {
  const user = await getUser();
  if (!user) redirect('/login');
  const current = String(formData.get('current') || '');
  const next = String(formData.get('next') || '');
  const confirm = String(formData.get('confirm') || '');
  const row = await q1('SELECT salt, hash FROM dash_users WHERE id = $1', [user.id]);
  if (!(await verifyPassword(current, row.salt, row.hash))) return { error: '현재 비밀번호가 올바르지 않습니다.' };
  if (next !== confirm) return { error: '새 비밀번호 확인이 일치하지 않습니다.' };
  const invalid = validateNewPassword(next);
  if (invalid) return { error: invalid };
  if (await verifyPassword(next, row.salt, row.hash)) return { error: '현재 비밀번호와 다른 비밀번호를 사용해주세요.' };
  const { salt, hash } = await hashPassword(next);
  await q('UPDATE dash_users SET salt = $2, hash = $3, must_change = false WHERE id = $1', [user.id, salt, hash]);
  // 다른 기기의 세션은 모두 종료하고 현재 기기만 새 세션으로
  await q('DELETE FROM dash_sessions WHERE user_id = $1', [user.id]);
  await createSession(user.id);
  await audit(user.id, 'password_changed');
  return { ok: '비밀번호를 변경했습니다.' };
}
