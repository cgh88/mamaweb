import { redirect } from 'next/navigation';
import { getUser } from '@/lib/auth';
import LoginForm from './LoginForm';

export const metadata = { title: '로그인 · 마마치킨 매출 대시보드' };
export const dynamic = 'force-dynamic';

export default async function LoginPage({ searchParams }) {
  if (await getUser()) redirect('/');
  const sp = await searchParams;
  const notice = sp?.blocked ? '접속 장소(IP)가 바뀌어 슈퍼관리자 세션이 중지되었습니다. 다시 로그인하면 패스키로 확인합니다.' : null;
  return (
    <div className="login-wrap">
      <main className="login">
        <div className="brand"><b>MAMA CHICKEN</b><span>매출 관리 · admin</span></div>
        <h1>로그인</h1>
        <LoginForm notice={notice} />
        <p className="small muted" style={{ margin: 0 }}>
          비밀번호를 잊었다면 관리자에게 초기화를 요청하세요. 로그인 5회 실패 시 10분간 잠깁니다.
        </p>
      </main>
    </div>
  );
}
