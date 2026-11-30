'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { startAuthentication } from '@simplewebauthn/browser';
import { login, loginPasskey } from './actions';

// 아이디 저장: 이 브라우저에만 저장 (비밀번호는 저장하지 않음)
const SAVED_ID = 'mama_dash_saved_id';
const readSaved = () => { try { return localStorage.getItem(SAVED_ID) || ''; } catch { return ''; } };
const writeSaved = (v) => { try { if (v) localStorage.setItem(SAVED_ID, v); else localStorage.removeItem(SAVED_ID); } catch { /* 저장 불가 브라우저 */ } };

/** 2단계: 등록한 패스키(지문·얼굴·PIN)로 본인 확인 */
function PasskeyStep({ pk, username, onCancel }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async () => {
    setBusy(true);
    setError('');
    try {
      const response = await startAuthentication({ optionsJSON: pk.options });
      const r = await loginPasskey(pk.token, response);
      if (r?.ok) { window.location.href = '/'; return; }
      setError(r?.error || '확인하지 못했습니다.');
    } catch (err) {
      setError(err?.name === 'NotAllowedError' ? '패스키 확인을 취소했거나 시간이 지났습니다. 다시 눌러 주세요.' : `패스키를 사용할 수 없습니다: ${err?.message || err}`);
    }
    setBusy(false);
  };
  return (
    <div className="form">
      {error && <div className="error" role="alert">{error}</div>}
      <div className="notice" style={{ margin: 0 }}>
        <b>{username}</b> 계정은 등록된 장소(IP)가 아닌 곳에서 접속하면 <b>패스키</b>로 한 번 더 확인합니다. 아래 버튼을 누르고 등록한 기기에서 지문·얼굴·PIN으로 확인하세요.
      </div>
      <button className="btn primary" type="button" onClick={run} disabled={busy} style={{ minHeight: 46 }} autoFocus>
        {busy ? '확인 중…' : '패스키로 확인'}
      </button>
      <button className="btn" type="button" onClick={onCancel} disabled={busy}>처음으로</button>
    </div>
  );
}

export default function LoginForm({ notice }) {
  const [state, action, pending] = useActionState(login, null);
  const [cancelled, setCancelled] = useState(null);
  const [remember, setRemember] = useState(false);
  const idRef = useRef(null);
  const pwRef = useRef(null);

  useEffect(() => {
    const saved = readSaved();
    if (saved && idRef.current && !idRef.current.value) {
      idRef.current.value = saved;
      setRemember(true);
      pwRef.current?.focus();
    }
  }, []);

  if (state?.passkey && cancelled !== state.passkey.token) {
    return <PasskeyStep pk={state.passkey} username={state.username} onCancel={() => setCancelled(state.passkey.token)} />;
  }

  return (
    <form action={action} className="form" onSubmit={() => writeSaved(remember ? idRef.current?.value.trim() : '')}>
      {state?.error ? <div className="error" role="alert">{state.error}</div> : notice && <div className="notice" role="status" style={{ margin: 0 }}>{notice}</div>}
      <label>
        아이디
        <input ref={idRef} name="username" autoComplete="username" required defaultValue={state?.username || ''} autoFocus />
      </label>
      <label>
        비밀번호
        <input ref={pwRef} name="password" type="password" autoComplete="current-password" required />
      </label>
      <label className="check">
        <input type="checkbox" checked={remember} onChange={(e) => { setRemember(e.target.checked); if (!e.target.checked) writeSaved(''); }} />
        아이디 저장
      </label>
      <button className="btn primary" type="submit" disabled={pending} style={{ minHeight: 46 }}>
        {pending ? '확인 중…' : '로그인'}
      </button>
    </form>
  );
}
