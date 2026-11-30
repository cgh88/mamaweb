'use server';

import { revalidatePath } from 'next/cache';
import { q, q1 } from '@/lib/db';
import { audit, clientIp, requireSuper, verifyPassword } from '@/lib/auth';
import { RESTRICT_KEY, ipAllowed, normalizeCidr, restrictionOn } from '@/lib/access';
import { registrationOptions, verifyRegistration } from '@/lib/passkey';

const LOCKOUT = '이렇게 하면 지금 이 화면에서 바로 차단됩니다.';

async function checkPassword(user, pw) {
  const me = await q1('SELECT salt, hash FROM dash_users WHERE id = $1', [user.id]);
  return !!me && verifyPassword(pw, me.salt, me.hash);
}

const cleanLabel = (v, fallback) => String(v || '').trim().slice(0, 40) || fallback;

/** 접근 제한 켜기·끄기, 허용 IP 추가·삭제, 패스키 삭제 (op로 구분) — 모두 현재 비밀번호 확인 */
export async function accessAction(_prev, fd) {
  const user = await requireSuper();
  const at = Date.now();
  if (!(await checkPassword(user, fd.get('password')))) return { error: '현재 비밀번호가 올바르지 않습니다.', at };
  const op = fd.get('op');
  const ip = await clientIp();
  const on = await restrictionOn();

  if (op === 'restrict') {
    const want = fd.get('on') === '1';
    if (want === on) return { ok: '바뀐 내용이 없습니다.', at };
    if (want && !user.passkey_id && !(await ipAllowed(ip))) {
      return { error: `지금 접속한 IP(${ip})가 허용 목록에 없고 패스키 로그인도 아닙니다. ${LOCKOUT} 먼저 이 IP를 추가하거나, 패스키를 등록한 뒤 패스키로 다시 로그인하세요.`, at };
    }
    if (want) {
      await q(`INSERT INTO dash_setting (key, value, secret, hint, updated_by, updated_at) VALUES ($1, 'on', false, null, $2, now())
               ON CONFLICT (key) DO UPDATE SET value = 'on', secret = false, hint = null, updated_by = EXCLUDED.updated_by, updated_at = now()`, [RESTRICT_KEY, user.id]);
    } else {
      await q('DELETE FROM dash_setting WHERE key = $1', [RESTRICT_KEY]);
    }
    await audit(user.id, 'access_restrict', { on: want });
    revalidatePath('/settings');
    return { ok: want ? '접근 제한을 켰습니다. 이제 슈퍼관리자는 허용 IP 또는 패스키로만 사용할 수 있습니다.' : '접근 제한을 껐습니다.', at };
  }

  if (op === 'add_ip') {
    const n = await normalizeCidr(fd.get('cidr'));
    if (!n) return { error: 'IP 형식이 올바르지 않습니다. 예: 211.234.10.5 또는 211.234.10.0/24', at };
    if (n.error) return { error: n.error, at };
    const label = cleanLabel(fd.get('label'), '이름 없음');
    const row = await q1('INSERT INTO dash_access_ip (cidr, label, created_by) VALUES ($1::cidr, $2, $3) ON CONFLICT (cidr) DO NOTHING RETURNING id', [n.cidr, label, user.id]);
    if (!row) return { error: `${n.cidr}는 이미 등록되어 있습니다.`, at };
    await audit(user.id, 'access_ip_added', { cidr: n.cidr, label });
    revalidatePath('/settings');
    return { ok: `허용 IP를 추가했습니다: ${n.cidr} (${label})`, at };
  }

  if (op === 'del_ip') {
    const id = Number(fd.get('id'));
    const row = await q1('SELECT cidr::text AS cidr, label FROM dash_access_ip WHERE id = $1', [id]);
    if (!row) return { error: '이미 삭제된 항목입니다.', at };
    if (on && !user.passkey_id && (await ipAllowed(ip)) && !(await ipAllowed(ip, id))) {
      return { error: `${row.cidr}는 지금 접속한 IP를 허용하는 항목입니다. ${LOCKOUT} 패스키로 로그인한 상태에서 지우거나 접근 제한을 먼저 끄세요.`, at };
    }
    await q('DELETE FROM dash_access_ip WHERE id = $1', [id]);
    await audit(user.id, 'access_ip_deleted', { cidr: row.cidr, label: row.label });
    revalidatePath('/settings');
    return { ok: `허용 IP를 삭제했습니다: ${row.cidr}`, at };
  }

  if (op === 'del_passkey') {
    const id = Number(fd.get('id'));
    const row = await q1('SELECT label FROM dash_passkey WHERE id = $1 AND user_id = $2', [id, user.id]);
    if (!row) return { error: '이미 삭제된 패스키입니다.', at };
    if (on && user.passkey_id === id && !(await ipAllowed(ip))) {
      return { error: `지금 이 패스키로 로그인해 있고 허용 IP도 아닙니다. ${LOCKOUT} 다른 패스키나 허용된 장소에서 지우세요.`, at };
    }
    await q('DELETE FROM dash_passkey WHERE id = $1', [id]);
    await audit(user.id, 'passkey_deleted', { label: row.label });
    revalidatePath('/settings');
    return { ok: `패스키를 삭제했습니다: ${row.label}. 이 패스키로 로그인한 다른 기기의 세션도 허용 IP가 아니면 중지됩니다.`, at };
  }

  return { error: '알 수 없는 작업입니다.', at };
}

/** 패스키 등록 1단계: 비밀번호 확인 → 브라우저에 넘길 옵션 */
export async function passkeyBegin(password, label) {
  const user = await requireSuper();
  if (!(await checkPassword(user, password))) return { error: '현재 비밀번호가 올바르지 않습니다.' };
  const count = await q1('SELECT count(*)::int AS n FROM dash_passkey WHERE user_id = $1', [user.id]);
  if (count.n >= 10) return { error: '패스키는 계정당 10개까지 등록할 수 있습니다. 쓰지 않는 패스키를 지우세요.' };
  return registrationOptions(user, cleanLabel(label, '패스키'));
}

/** 패스키 등록 2단계: 기기에서 만든 패스키 확인·저장 */
export async function passkeyFinish(token, response) {
  const user = await requireSuper();
  const r = await verifyRegistration(user, token, response);
  if (r.error) return r;
  await audit(user.id, 'passkey_added', { label: r.label });
  revalidatePath('/settings');
  return { ok: `패스키를 등록했습니다: ${r.label}` };
}
