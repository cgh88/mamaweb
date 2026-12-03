import { requireSuper } from '@/lib/auth';
import { hasMasterKey, opsStatus, settingHistory, settingRows } from '@/lib/settings';
import { SETTING_GROUPS } from '@/lib/settings-def';
import SettingsForm from './SettingsForm';
import AccessPanel from './AccessPanel';
import { accessState } from '@/lib/access';
import { userPasskeys } from '@/lib/passkey';

export const metadata = { title: '설정 · 마마치킨' };
export const dynamic = 'force-dynamic';

const fmt = (ts) => (ts ? new Date(ts).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', year: '2-digit', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-');
const ACTIONS = {
  setting_updated: '설정 저장', setting_tested: '연결 테스트', setting_imported: '서버 .env에서 가져오기',
  access_restrict: '접근 제한', access_ip_added: '허용 IP 추가', access_ip_deleted: '허용 IP 삭제',
  passkey_added: '패스키 등록', passkey_deleted: '패스키 삭제', super_access_blocked: '접근 차단',
};
const historyText = (h) => {
  const d = h.detail || {};
  switch (h.action) {
    case 'setting_imported': return (d.keys || []).join(', ');
    case 'setting_updated': return (d.changes || []).map((c) => `${c.key} ${c.change}`).join(', ');
    case 'setting_tested': return `${d.group || ''} ${d.ok ? '성공' : '실패'}`;
    case 'access_restrict': return d.on ? '켬' : '끔';
    case 'access_ip_added': case 'access_ip_deleted': return `${d.cidr || ''} ${d.label || ''}`;
    case 'passkey_added': case 'passkey_deleted': return d.label || '';
    case 'super_access_blocked': return `${h.ip || ''} ${d.reason === 'no_passkey' ? '허용 IP 아님 · 패스키 없음' : d.reason || ''}`;
    default: return '';
  }
};
// 클라이언트로 보낼 수 있는 값만 (정규식·함수 제외)
const plain = (it) => ({ key: it.key, label: it.label, secret: !!it.secret, help: it.help || '', multiline: !!it.multiline, placeholder: it.placeholder || '' });

export default async function SettingsPage() {
  const user = await requireSuper();
  const [current, history, ops, access, passkeys] = await Promise.all([
    settingRows(), settingHistory(), opsStatus(), accessState(user), userPasskeys(user.id).catch(() => []),
  ]);
  const keyOk = hasMasterKey();
  const { pos, ext, mail } = ops;
  const mailReady = ['MAIL_HOST', 'MAIL_USER', 'MAIL_PASS', 'MAIL_TO'].every((k) => current[k]?.set);

  const status = [
    ['POS 매출 수집', pos.last_day ? `최근 데이터 ${pos.last_day} · 마지막 수집 ${fmt(pos.fetched_at)}` : '데이터 없음', '매일 06:00 (systemd mamapos-sync.timer)'],
    ['공휴일', ext.holiday_last ? `${ext.holiday_last}까지 등록` : '수집 전', 'Nager.Date · 키 불필요'],
    ['날씨 관측', ext.weather_last ? `${ext.weather_last}까지` : '키 필요 (공공데이터포털)', '기상청 ASOS 일자료 · 서울'],
    ['단기예보', ext.forecast_at ? `발표 ${fmt(ext.forecast_at)}` : '키 필요 (공공데이터포털)', '기상청 단기예보 · 매장 동네'],
    ['경쟁 브랜드 소식', ext.news_at ? `마지막 수집 ${fmt(ext.news_at)} · ${ext.news_provider === 'naver' ? '네이버' : 'Google 뉴스'}` : '수집 전', '네이버 검색 API (없으면 Google 뉴스)'],
    ['개선 요청 메일', !mailReady ? '설정 필요 (아래 「개선 요청 메일 알림」)' : !mail.at ? '설정됨 · 아직 보낸 메일 없음' : `마지막 발송 ${fmt(mail.at)} · ${mail.detail?.ok ? '성공' : `실패 (${mail.detail?.error || ''})`}`, '개선 요청이 들어올 때마다'],
    ['DB 백업', '매일 04:30 · 14일 보관', '서버 /var/backups/postgresql (pg_dump)'],
  ];

  return (
    <>
      <div className="head">
        <div>
          <h1>설정</h1>
          <div className="muted">외부 API 키와 수집 설정 · 저장한 값은 다음 수집(매일 06:00)부터 서버 .env보다 우선 적용됩니다</div>
        </div>
      </div>

      {!keyOk && (
        <div className="notice" role="alert">
          서버에 암호화 키(SETTINGS_KEY)가 설정되지 않아 API 키를 저장할 수 없습니다. 관리자에게 서버 .env 설정을 요청하세요.
        </div>
      )}

      <section className="panel">
        <div className="ph"><h2>운영 상태</h2><span className="small muted">수집·백업 일정</span></div>
        <div className="scroll">
          <table>
            <thead><tr><th className="l">항목</th><th className="l">상태</th><th className="l">일정·출처</th></tr></thead>
            <tbody>
              {status.map(([a, b, c]) => <tr key={a}><td className="l"><b>{a}</b></td><td className="l">{b}</td><td className="l muted">{c}</td></tr>)}
            </tbody>
          </table>
        </div>
      </section>

      {SETTING_GROUPS.map((g) => (
        <section key={g.id} className="panel">
          <div className="ph"><h2>{g.title}</h2></div>
          <div className="small muted">{g.desc}</div>
          <SettingsForm group={{ id: g.id, test: !!g.test, live: !!g.live }} items={g.items.map(plain)} current={current} />
        </section>
      ))}

      <section className="panel" id="access">
        <div className="ph"><h2>슈퍼관리자 접근 제한</h2><span className="small muted">허용 IP · 패스키</span></div>
        <AccessPanel access={JSON.parse(JSON.stringify(access))} passkeys={JSON.parse(JSON.stringify(passkeys))} />
      </section>

      <section className="panel">
        <div className="ph"><h2>변경 이력</h2><span className="small muted">최근 20건 · 비밀값은 기록하지 않음</span></div>
        {history.length === 0 ? <div className="empty">아직 변경 이력이 없습니다.</div> : (
          <div className="scroll">
            <table>
              <thead><tr><th className="l">시각</th><th className="l">사용자</th><th className="l">작업</th><th className="l">내용</th></tr></thead>
              <tbody>
                {history.map((h, i) => (
                  <tr key={i}>
                    <td className="l" style={{ whiteSpace: 'nowrap' }}>{fmt(h.at)}</td>
                    <td className="l">{h.username || '-'}</td>
                    <td className="l">{ACTIONS[h.action] || h.action}</td>
                    <td className="l small">{historyText(h)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="small muted">
        보안: API 키는 AES-256-GCM으로 암호화해 DB에 저장하며, 화면에는 끝 4자리만 표시합니다. 저장·삭제할 때 현재 비밀번호를 확인하고, 변경 이력에는 키 이름만 남깁니다.
        DB 접속 정보·암호화 키 같은 서버 기본 설정은 보안상 화면에서 바꿀 수 없고 서버 .env에서만 관리합니다.
      </div>
    </>
  );
}
