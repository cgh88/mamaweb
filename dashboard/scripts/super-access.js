/* 슈퍼관리자 접근 제한 복구·점검 (서버에서 실행 — 화면에 들어올 수 없을 때)
 *   npm run access -- --status                 # 제한 상태·허용 IP·패스키 목록
 *   npm run access -- --off                    # 접근 제한 끄기
 *   npm run access -- --add-ip 1.2.3.4 [이름]  # 허용 IP 추가 (범위는 1.2.3.0/24)
 */
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

const envFile = path.join(__dirname, '..', '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const args = process.argv.slice(2);
(async () => {
  const c = new Client({ connectionTimeoutMillis: 10000 });
  await c.connect();
  const audit = (action, detail) => c.query('INSERT INTO dash_audit (user_id, action, detail, ip) VALUES (NULL, $1, $2, $3)', [action, JSON.stringify({ ...detail, by: 'server-script' }), 'server']);
  try {
    if (args.includes('--off')) {
      await c.query("DELETE FROM dash_setting WHERE key = 'SUPER_ACCESS_RESTRICT'");
      await audit('access_restrict', { on: false });
      console.log('접근 제한을 껐습니다.');
    } else if (args.includes('--add-ip')) {
      const i = args.indexOf('--add-ip');
      const ip = args[i + 1];
      const label = (args[i + 2] && !args[i + 2].startsWith('--') ? args[i + 2] : '서버에서 추가').slice(0, 40);
      const { rows } = await c.query('INSERT INTO dash_access_ip (cidr, label) VALUES (network($1::inet), $2) ON CONFLICT (cidr) DO NOTHING RETURNING cidr::text', [ip, label]);
      if (rows[0]) await audit('access_ip_added', { cidr: rows[0].cidr, label });
      console.log(rows[0] ? `허용 IP 추가: ${rows[0].cidr} (${label})` : '이미 등록된 IP입니다.');
    }
    const on = (await c.query("SELECT value FROM dash_setting WHERE key = 'SUPER_ACCESS_RESTRICT'")).rows[0]?.value === 'on';
    const ips = (await c.query('SELECT cidr::text, label FROM dash_access_ip ORDER BY id')).rows;
    const pks = (await c.query('SELECT u.username, p.label, p.last_used_at FROM dash_passkey p JOIN dash_users u ON u.id = p.user_id ORDER BY p.id')).rows;
    console.log(`접근 제한: ${on ? '켜짐' : '꺼짐'}`);
    console.log(`허용 IP ${ips.length}개:${ips.map((r) => `\n  ${r.cidr} ${r.label || ''}`).join('')}`);
    console.log(`패스키 ${pks.length}개:${pks.map((r) => `\n  ${r.username} · ${r.label} · 마지막 사용 ${r.last_used_at ? r.last_used_at.toISOString() : '-'}`).join('')}`);
  } finally {
    await c.end();
  }
})().catch((e) => { console.error('실패:', e.message); process.exit(1); });
