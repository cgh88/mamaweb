import 'server-only';
import { q, q1 } from './db';
import { clientIp, ipOrNull } from './auth';

// 슈퍼관리자 접근 제한: 켜져 있으면 슈퍼관리자는 「허용 IP에서 접속」 또는 「패스키로 로그인」일 때만 사용 가능
export const RESTRICT_KEY = 'SUPER_ACCESS_RESTRICT';

export async function restrictionOn() {
  const r = await q1('SELECT value FROM dash_setting WHERE key = $1', [RESTRICT_KEY]).catch(() => null);
  return r?.value === 'on';
}

export const accessIps = () => q(
  `SELECT a.id, a.cidr::text AS cidr, a.label, a.created_at, u.username AS created_by
     FROM dash_access_ip a LEFT JOIN dash_users u ON u.id = a.created_by ORDER BY a.created_at`,
);

/** 지금 접속한 IP가 허용 목록에 있는지 (exceptId: 그 항목을 지웠다고 가정) */
export async function ipAllowed(ip, exceptId = null) {
  const v = ipOrNull(ip);
  if (!v) return false;
  return !!(await q1('SELECT 1 FROM dash_access_ip WHERE $1::inet <<= cidr AND id IS DISTINCT FROM $2 LIMIT 1', [v, exceptId]));
}

/** 'a.b.c.d', 'a.b.c.0/24', IPv6 → 정규화한 CIDR 문자열 (잘못된 형식이면 null) */
export async function normalizeCidr(input) {
  const s = String(input || '').trim();
  if (!s || s.length > 50 || !/^[0-9a-fA-F:./]+$/.test(s)) return null;
  // 단일 IP는 /32(/128), 범위는 호스트 부분을 0으로 맞춤 (예: 1.2.3.9/24 → 1.2.3.0/24)
  const r = await q1('SELECT network($1::inet)::text AS c', [s]).catch(() => null);
  if (!r) return null;
  // 너무 넓은 범위는 제한 의미가 없음 (IPv4 /16, IPv6 /48 보다 넓으면 거부)
  const [, len] = r.c.split('/');
  const v6 = r.c.includes(':');
  if (Number(len) < (v6 ? 48 : 16)) return { error: `범위가 너무 넓습니다 (${r.c}). IPv4는 /16, IPv6는 /48보다 좁게 입력하세요.` };
  return { cidr: r.c };
}

export async function accessState(user) {
  const ip = await clientIp();
  const [on, ips, okIp] = await Promise.all([restrictionOn(), accessIps().catch(() => []), ipAllowed(ip).catch(() => false)]);
  return { on, ips, ip, ipOk: okIp, passkeySession: !!user.passkey_id, passkeyId: user.passkey_id || null };
}
