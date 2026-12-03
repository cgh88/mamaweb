import 'server-only';
import nodemailer from 'nodemailer';
import { settingValue } from './settings';

const MAIL_KEYS = ['MAIL_HOST', 'MAIL_PORT', 'MAIL_USER', 'MAIL_PASS', 'MAIL_TO'];

/** 저장된 메일 설정 */
export async function mailConfig() {
  const vals = await Promise.all(MAIL_KEYS.map(settingValue));
  return Object.fromEntries(MAIL_KEYS.map((k, i) => [k, vals[i]]));
}

/** 빠진 설정 이름 (모두 있으면 빈 배열) */
export const missingMail = (c) => [['MAIL_HOST', '메일 서버'], ['MAIL_USER', '보내는 계정'], ['MAIL_PASS', '비밀번호'], ['MAIL_TO', '받는 주소']].filter(([k]) => !c[k]).map(([, l]) => l);

/** 본문은 일반 텍스트로만 보냄 (사용자 입력이 HTML로 해석되지 않게) */
export async function sendMail(c, { subject, text }) {
  const port = Number(c.MAIL_PORT) || 465;
  const t = nodemailer.createTransport({
    host: c.MAIL_HOST, port, secure: port === 465, requireTLS: true, // 암호화되지 않은 연결로는 보내지 않음
    auth: { user: c.MAIL_USER, pass: c.MAIL_PASS },
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000,
    disableFileAccess: true, disableUrlAccess: true,
  });
  return t.sendMail({ from: { name: '마마치킨 대시보드', address: c.MAIL_USER }, to: c.MAIL_TO.split(',').map((a) => a.trim()), subject, text });
}
