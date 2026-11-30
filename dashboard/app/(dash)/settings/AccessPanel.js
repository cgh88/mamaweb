'use client';

import { useActionState, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { startRegistration } from '@simplewebauthn/browser';
import { accessAction, passkeyBegin, passkeyFinish } from './access-actions';

const fmt = (ts) => (ts ? new Date(ts).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', year: '2-digit', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-');

function Msg({ state }) {
  if (state?.error) return <div className="error" role="alert">{state.error}</div>;
  if (state?.ok) return <div className="ok" role="status">{state.ok}</div>;
  return null;
}

/** 슈퍼관리자 접근 제한: 허용 IP + 패스키 */
export default function AccessPanel({ access, passkeys }) {
  const router = useRouter();
  const [state, action, pending] = useActionState(accessAction, null);
  const [pw, setPw] = useState('');
  const [cidr, setCidr] = useState('');
  const [pkLabel, setPkLabel] = useState('');
  const [pkState, setPkState] = useState(null);
  const [pkBusy, setPkBusy] = useState(false);
  const [supported, setSupported] = useState(true);

  useEffect(() => { setSupported(typeof window !== 'undefined' && !!window.PublicKeyCredential); }, []);
  useEffect(() => { if (state?.ok) setCidr(''); }, [state]);

  const Pw = () => <input type="hidden" name="password" value={pw} />;
  const busy = pending || pkBusy;

  const registerPasskey = async () => {
    setPkBusy(true);
    setPkState(null);
    try {
      const begin = await passkeyBegin(pw, pkLabel);
      if (begin?.error) { setPkState(begin); return; }
      const response = await startRegistration({ optionsJSON: begin.options });
      const r = await passkeyFinish(begin.token, response);
      setPkState(r);
      if (r?.ok) { setPkLabel(''); router.refresh(); }
    } catch (err) {
      setPkState({ error: err?.name === 'InvalidStateError' ? '이 기기는 이미 패스키가 등록되어 있습니다.' : err?.name === 'NotAllowedError' ? '등록을 취소했거나 시간이 지났습니다.' : `등록 실패: ${err?.message || err}` });
    } finally {
      setPkBusy(false);
    }
  };

  return (
    <div className="form">
      <div className="access-status">
        <span>상태 {access.on ? <span className="tag on">제한 켜짐</span> : <span className="tag off">제한 꺼짐</span>}</span>
        <span>지금 접속 IP <code>{access.ip}</code> {access.ipOk ? <span className="tag on">허용됨</span> : <span className="tag off">목록에 없음</span>}</span>
        <span>이 로그인 {access.passkeySession ? <span className="tag on">패스키</span> : <span className="tag off">비밀번호</span>}</span>
      </div>

      <label style={{ maxWidth: 360 }}>현재 비밀번호 <span className="small muted" style={{ fontWeight: 400 }}>아래 작업을 할 때마다 확인</span>
        <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" />
      </label>

      <Msg state={state} />

      <form action={action} className="access-row">
        <Pw /><input type="hidden" name="op" value="restrict" /><input type="hidden" name="on" value={access.on ? '0' : '1'} />
        <div className="small muted" style={{ flex: '1 1 260px' }}>
          {access.on
            ? '켜져 있음: 허용 IP가 아닌 곳에서는 비밀번호 + 패스키로만 로그인됩니다. 일반 관리자 계정은 제한하지 않습니다.'
            : '켜면 슈퍼관리자는 허용 IP에서 접속하거나 등록한 패스키로 확인했을 때만 사용할 수 있습니다. 지금 접속한 IP를 추가했거나 패스키로 로그인한 상태에서만 켤 수 있습니다.'}
        </div>
        <button className={access.on ? 'btn' : 'btn primary'} type="submit" disabled={busy}>{access.on ? '접근 제한 끄기' : '접근 제한 켜기'}</button>
      </form>

      <h3 className="access-h">허용 IP <span className="small muted">매장·사무실·집처럼 고정된 장소 (휴대폰 데이터는 IP가 계속 바뀌어 패스키를 쓰세요)</span></h3>
      {access.ips.length === 0 ? <div className="empty">등록된 IP가 없습니다.</div> : (
        <div className="scroll">
          <table>
            <thead><tr><th className="l">IP·범위</th><th className="l">이름</th><th className="l">등록</th><th /></tr></thead>
            <tbody>
              {access.ips.map((a) => (
                <tr key={a.id}>
                  <td className="l"><code>{a.cidr.replace(/\/(32|128)$/, '')}</code></td>
                  <td className="l">{a.label}</td>
                  <td className="l small muted">{fmt(a.created_at)} {a.created_by || ''}</td>
                  <td>
                    <form action={action}><Pw /><input type="hidden" name="op" value="del_ip" /><input type="hidden" name="id" value={a.id} />
                      <button className="btn small" type="submit" disabled={busy}>삭제</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <form action={action} className="access-row">
        <Pw /><input type="hidden" name="op" value="add_ip" />
        <label style={{ flex: '1 1 200px' }}>IP 또는 범위
          <input name="cidr" value={cidr} onChange={(e) => setCidr(e.target.value)} placeholder="예: 211.234.10.5" spellCheck={false} />
        </label>
        <label style={{ flex: '1 1 160px' }}>이름
          <input name="label" placeholder="예: 독립문점 PC" maxLength={40} />
        </label>
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
          <button className="btn" type="button" onClick={() => setCidr(access.ip)} disabled={busy}>지금 내 IP</button>
          <button className="btn primary" type="submit" disabled={busy}>추가</button>
        </div>
      </form>

      <h3 className="access-h">내 패스키 <span className="small muted">등록한 휴대폰·PC에서 지문·얼굴·PIN으로 확인 (어디서든 접속 가능)</span></h3>
      {passkeys.length === 0 ? <div className="empty">등록된 패스키가 없습니다.</div> : (
        <div className="scroll">
          <table>
            <thead><tr><th className="l">이름</th><th className="l">종류</th><th className="l">등록</th><th className="l">마지막 사용</th><th /></tr></thead>
            <tbody>
              {passkeys.map((p) => (
                <tr key={p.id}>
                  <td className="l"><b>{p.label}</b>{access.passkeyId === p.id && <span className="tag on" style={{ marginLeft: 6 }}>지금 사용 중</span>}</td>
                  <td className="l small">{p.device_type === 'multiDevice' ? '계정 동기화 (iCloud·Google 등)' : '이 기기에만 저장'}</td>
                  <td className="l small muted">{fmt(p.created_at)}</td>
                  <td className="l small muted">{fmt(p.last_used_at)}</td>
                  <td>
                    <form action={action}><Pw /><input type="hidden" name="op" value="del_passkey" /><input type="hidden" name="id" value={p.id} />
                      <button className="btn small" type="submit" disabled={busy}>삭제</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Msg state={pkState} />
      {supported ? (
        <div className="access-row">
          <label style={{ flex: '1 1 200px' }}>패스키 이름
            <input value={pkLabel} onChange={(e) => setPkLabel(e.target.value)} placeholder="예: 사장님 아이폰" maxLength={40} />
          </label>
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button className="btn primary" type="button" onClick={registerPasskey} disabled={busy}>{pkBusy ? '등록 중…' : '이 기기를 패스키로 등록'}</button>
          </div>
        </div>
      ) : <div className="notice">이 브라우저는 패스키를 지원하지 않습니다. 휴대폰의 Safari·Chrome 최신 버전에서 등록하세요.</div>}
      <div className="small muted">
        휴대폰을 등록하려면 그 휴대폰으로 이 화면에 들어와(허용된 장소의 와이파이 등) 「이 기기를 패스키로 등록」을 누르세요.
        모든 IP와 패스키를 잃어 들어올 수 없게 되면 서버에서 <code>npm run access -- --off</code>로 제한을 풀 수 있습니다.
      </div>
    </div>
  );
}
