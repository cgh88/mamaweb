import 'server-only';
import crypto from 'crypto';
import { headers } from 'next/headers';
import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { q, q1 } from './db';
import { hashToken } from './auth';

// 패스키(WebAuthn): 슈퍼관리자가 등록한 휴대폰·PC에서 지문/얼굴/PIN으로 로그인
//   서버에는 공개키만 저장 · 패스키는 이 사이트 주소(rpID)에만 묶여 다른 사이트에서는 쓸 수 없음
const RP_NAME = '마마치킨 매출 대시보드';
const CHALLENGE_TTL_MS = 5 * 60 * 1000;

/** rpID·origin — Nginx가 Host를 넘겨줌 (운영 dash.mamachicken.kr, 로컬 localhost) */
async function rp() {
  const h = await headers();
  const host = (h.get('x-forwarded-host') || h.get('host') || 'localhost').split(',')[0].trim();
  const hostname = host.replace(/:\d+$/, '');
  const local = hostname === 'localhost' || hostname === '127.0.0.1';
  const proto = h.get('x-forwarded-proto')?.split(',')[0].trim() || (local ? 'http' : 'https');
  return { rpID: hostname, origin: `${proto}://${host}` };
}

async function saveChallenge(userId, kind, challenge, label = null) {
  const token = crypto.randomBytes(32).toString('hex');
  await q('DELETE FROM dash_webauthn_challenge WHERE expires_at < now() OR (user_id = $1 AND kind = $2)', [userId, kind]);
  await q('INSERT INTO dash_webauthn_challenge (token_hash, user_id, kind, challenge, label, expires_at) VALUES ($1, $2, $3, $4, $5, $6)', [
    hashToken(token), userId, kind, challenge, label, new Date(Date.now() + CHALLENGE_TTL_MS),
  ]);
  return token;
}

/** 일회용: 꺼내면서 바로 지움 */
async function takeChallenge(token, kind) {
  if (!token || typeof token !== 'string') return null;
  return q1('DELETE FROM dash_webauthn_challenge WHERE token_hash = $1 AND kind = $2 AND expires_at > now() RETURNING user_id, challenge, label', [hashToken(token), kind]);
}

export const userPasskeys = (userId) => q(
  'SELECT id, label, device_type, backed_up, created_at, last_used_at FROM dash_passkey WHERE user_id = $1 ORDER BY created_at',
  [userId],
);

export const hasPasskey = async (userId) => !!(await q1('SELECT 1 FROM dash_passkey WHERE user_id = $1 LIMIT 1', [userId]));

// ---------------------------------------------------------------- 등록
export async function registrationOptions(user, label) {
  const { rpID } = await rp();
  const existing = await q('SELECT credential_id, transports FROM dash_passkey WHERE user_id = $1', [user.id]);
  const options = await generateRegistrationOptions({
    rpName: RP_NAME,
    rpID,
    userName: user.username,
    userDisplayName: `${user.username} (마마치킨 대시보드)`,
    userID: new TextEncoder().encode(`mama-dash-${user.id}`),
    attestationType: 'none',
    excludeCredentials: existing.map((c) => ({ id: c.credential_id, transports: c.transports || undefined })),
    authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' },
  });
  const token = await saveChallenge(user.id, 'register', options.challenge, label);
  return { token, options };
}

export async function verifyRegistration(user, token, response) {
  const ch = await takeChallenge(token, 'register');
  if (!ch || ch.user_id !== user.id) return { error: '등록 요청이 만료되었습니다. 다시 시도하세요.' };
  const { rpID, origin } = await rp();
  let v;
  try {
    v = await verifyRegistrationResponse({ response, expectedChallenge: ch.challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true });
  } catch (err) {
    return { error: `패스키 확인 실패: ${String(err.message).slice(0, 120)}` };
  }
  if (!v.verified || !v.registrationInfo) return { error: '패스키를 확인하지 못했습니다.' };
  const { credential, credentialDeviceType, credentialBackedUp } = v.registrationInfo;
  const row = await q1(
    `INSERT INTO dash_passkey (user_id, credential_id, public_key, counter, transports, device_type, backed_up, label)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (credential_id) DO NOTHING RETURNING id`,
    [user.id, credential.id, Buffer.from(credential.publicKey), credential.counter || 0, credential.transports || null, credentialDeviceType, credentialBackedUp, ch.label || '패스키'],
  );
  if (!row) return { error: '이미 등록된 패스키입니다.' };
  return { id: row.id, label: ch.label };
}

// ---------------------------------------------------------------- 로그인 (비밀번호 확인 뒤 2단계)
export async function authenticationOptions(userId) {
  const { rpID } = await rp();
  const creds = await q('SELECT credential_id, transports FROM dash_passkey WHERE user_id = $1', [userId]);
  if (!creds.length) return null;
  const options = await generateAuthenticationOptions({
    rpID,
    allowCredentials: creds.map((c) => ({ id: c.credential_id, transports: c.transports || undefined })),
    userVerification: 'required',
  });
  const token = await saveChallenge(userId, 'login', options.challenge);
  return { token, options };
}

/** 성공하면 { userId, passkeyId, label } */
export async function verifyAuthentication(token, response) {
  const ch = await takeChallenge(token, 'login');
  if (!ch) return { error: '로그인 요청이 만료되었습니다. 처음부터 다시 로그인하세요.' };
  const cred = response?.id ? await q1('SELECT * FROM dash_passkey WHERE credential_id = $1 AND user_id = $2', [String(response.id), ch.user_id]) : null;
  if (!cred) return { error: '이 계정에 등록된 패스키가 아닙니다.', userId: ch.user_id };
  const { rpID, origin } = await rp();
  let v;
  try {
    v = await verifyAuthenticationResponse({
      response, expectedChallenge: ch.challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
      credential: { id: cred.credential_id, publicKey: new Uint8Array(cred.public_key), counter: Number(cred.counter), transports: cred.transports || undefined },
    });
  } catch (err) {
    return { error: `패스키 확인 실패: ${String(err.message).slice(0, 120)}`, userId: ch.user_id };
  }
  if (!v.verified) return { error: '패스키를 확인하지 못했습니다.', userId: ch.user_id };
  await q('UPDATE dash_passkey SET counter = $2, last_used_at = now() WHERE id = $1', [cred.id, v.authenticationInfo.newCounter]);
  return { userId: ch.user_id, passkeyId: cred.id, label: cred.label };
}
