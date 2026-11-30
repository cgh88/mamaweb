-- 대시보드 전용 테이블 (mamapos DB, 소유자 mamapos 계정으로 실행 — scripts/init-db.js)
-- 반복 실행해도 안전 (IF NOT EXISTS)

-- 로그인 계정: 비밀번호는 scrypt 해시만 저장
CREATE TABLE IF NOT EXISTS dash_users (
  id            SERIAL PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE,
  salt          TEXT NOT NULL,
  hash          TEXT NOT NULL,
  must_change   BOOLEAN NOT NULL DEFAULT true,   -- 첫 로그인 시 비밀번호 변경 강제
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_login_at TIMESTAMPTZ
);

-- 슈퍼관리자: 설정(API 키 등) 화면 접근 가능 — scripts/create-user.js --super
ALTER TABLE dash_users ADD COLUMN IF NOT EXISTS is_super BOOLEAN NOT NULL DEFAULT false;

-- 로그인 세션: 토큰 원문 대신 SHA-256 해시 저장
CREATE TABLE IF NOT EXISTS dash_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES dash_users (id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 변경 이력: 로그인, 비밀번호 변경, 메뉴 매핑·매장 정보 수정
CREATE TABLE IF NOT EXISTS dash_audit (
  id      BIGSERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES dash_users (id) ON DELETE SET NULL,
  action  TEXT NOT NULL,
  detail  JSONB,
  ip      TEXT,
  at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 메뉴 매핑 '최근 추가' 목록용
ALTER TABLE pos_menu_map ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- ---------------------------------------------------------------- 식자재·재고
-- 식자재 (unit: 레시피·재고 기본 단위, pack_*: 발주 단위 환산용 예) 박스 = 10000 g)
CREATE TABLE IF NOT EXISTS inv_ingredient (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE,
  unit       TEXT NOT NULL,
  pack_name  TEXT,
  pack_size  NUMERIC(14,3) CHECK (pack_size IS NULL OR pack_size > 0),
  active     BOOLEAN NOT NULL DEFAULT true,
  note       TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 레시피: 표준 메뉴(분류 + 표준명, v_pos_sales_item 기준) 1개에 들어가는 식자재 양 (옵션 행도 등록 가능)
CREATE TABLE IF NOT EXISTS inv_recipe (
  category      TEXT NOT NULL,
  std_name      TEXT NOT NULL,
  ingredient_id INTEGER NOT NULL REFERENCES inv_ingredient (id) ON DELETE CASCADE,
  qty           NUMERIC(14,3) NOT NULL CHECK (qty > 0),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (category, std_name, ingredient_id)
);

-- 재고 실사: count_date 영업 마감 후(다음 날 오픈 전) 실제 수량
CREATE TABLE IF NOT EXISTS inv_stock_count (
  id            SERIAL PRIMARY KEY,
  store_name    TEXT NOT NULL,
  ingredient_id INTEGER NOT NULL REFERENCES inv_ingredient (id) ON DELETE CASCADE,
  count_date    DATE NOT NULL,
  qty           NUMERIC(14,3) NOT NULL CHECK (qty >= 0),
  created_by    INTEGER REFERENCES dash_users (id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS inv_stock_count_idx ON inv_stock_count (store_name, ingredient_id, count_date DESC, id DESC);

-- 입고 (receipt_date 영업 중 입고 → 실사일보다 뒤인 입고만 추정 재고에 더함)
CREATE TABLE IF NOT EXISTS inv_receipt (
  id            SERIAL PRIMARY KEY,
  store_name    TEXT NOT NULL,
  ingredient_id INTEGER NOT NULL REFERENCES inv_ingredient (id) ON DELETE CASCADE,
  receipt_date  DATE NOT NULL,
  qty           NUMERIC(14,3) NOT NULL CHECK (qty > 0),
  note          TEXT,
  created_by    INTEGER REFERENCES dash_users (id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS inv_receipt_idx ON inv_receipt (store_name, ingredient_id, receipt_date);

-- 매장별 안전재고
CREATE TABLE IF NOT EXISTS inv_safety (
  store_name    TEXT NOT NULL,
  ingredient_id INTEGER NOT NULL REFERENCES inv_ingredient (id) ON DELETE CASCADE,
  safety_qty    NUMERIC(14,3) NOT NULL CHECK (safety_qty >= 0),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (store_name, ingredient_id)
);

-- 외부 인사이트: 매장이 직접 입력하는 이벤트 (학사일정·스포츠 경기·우리 프로모션·지역 행사 등)
--   공휴일·날씨·예보·경쟁 브랜드 소식(ext_holiday·ext_weather·ext_forecast·ext_brand_news)은 pos-sync/external.py가 만듦
CREATE TABLE IF NOT EXISTS ext_event (
  id         SERIAL PRIMARY KEY,
  date_from  DATE NOT NULL,
  date_to    DATE NOT NULL,
  store_name TEXT,                         -- NULL = 전 매장
  category   TEXT NOT NULL,
  title      TEXT NOT NULL,
  note       TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (date_to >= date_from)
);
CREATE INDEX IF NOT EXISTS ext_event_dates ON ext_event (date_from, date_to);

-- 운영 설정 (API 키 등): 비밀값은 AES-256-GCM 암호문만 저장 (키는 서버 .env SETTINGS_KEY)
--   pos-sync가 실행할 때 읽어 .env보다 우선 적용 (pos-sync/settings_store.py)
CREATE TABLE IF NOT EXISTS dash_setting (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,                -- 비밀값은 'v1:…' 암호문
  secret     BOOLEAN NOT NULL DEFAULT false,
  hint       TEXT,                         -- 비밀값 끝 4자리 (화면 표시용)
  updated_by INTEGER REFERENCES dash_users (id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 개선 요청: 모든 계정이 보내고, 슈퍼관리자가 상태·답변 관리 (/help, /feedback)
CREATE TABLE IF NOT EXISTS dash_feedback (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER REFERENCES dash_users (id) ON DELETE SET NULL,
  category   TEXT NOT NULL,
  page       TEXT,                          -- 관련 화면
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT '접수' CHECK (status IN ('접수', '검토 중', '진행 중', '완료', '보류')),
  reply      TEXT,                          -- 슈퍼관리자 답변
  replied_by INTEGER REFERENCES dash_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS dash_feedback_status ON dash_feedback (status, created_at DESC);

-- ---------------------------------------------------------------- 슈퍼관리자 접근 제한 (설정 화면)
--   SUPER_ACCESS_RESTRICT = 'on'(dash_setting)이면 슈퍼관리자는 허용 IP에서 접속하거나 등록한 패스키로 로그인했을 때만 사용 가능
CREATE TABLE IF NOT EXISTS dash_access_ip (
  id         SERIAL PRIMARY KEY,
  cidr       CIDR NOT NULL UNIQUE,              -- 단일 IP는 /32 (IPv6 /128)
  label      TEXT,
  created_by INTEGER REFERENCES dash_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- 패스키(WebAuthn) — 공개키만 저장 (지문·얼굴 정보는 기기 밖으로 나오지 않음)
CREATE TABLE IF NOT EXISTS dash_passkey (
  id            SERIAL PRIMARY KEY,
  user_id       INTEGER NOT NULL REFERENCES dash_users (id) ON DELETE CASCADE,
  credential_id TEXT NOT NULL UNIQUE,           -- base64url
  public_key    BYTEA NOT NULL,
  counter       BIGINT NOT NULL DEFAULT 0,
  transports    TEXT[],
  device_type   TEXT,
  backed_up     BOOLEAN,
  label         TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at  TIMESTAMPTZ
);
-- 패스키 등록·로그인용 일회용 challenge (5분)
CREATE TABLE IF NOT EXISTS dash_webauthn_challenge (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES dash_users (id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('register', 'login')),
  challenge  TEXT NOT NULL,
  label      TEXT,
  expires_at TIMESTAMPTZ NOT NULL
);
-- 패스키로 로그인한 세션 (패스키를 지우면 그 세션의 패스키 인증도 사라짐)
ALTER TABLE dash_sessions ADD COLUMN IF NOT EXISTS passkey_id INTEGER REFERENCES dash_passkey (id) ON DELETE SET NULL;

-- 대시보드 접속 계정(mamadash) 권한: 매출 데이터는 조회만, 매핑·매장 정보와 대시보드 테이블만 수정
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mamadash') THEN
    EXECUTE 'GRANT USAGE ON SCHEMA public TO mamadash';
    EXECUTE 'GRANT SELECT ON ALL TABLES IN SCHEMA public TO mamadash';
    EXECUTE 'GRANT INSERT, UPDATE ON pos_menu_map, store_info TO mamadash';
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON dash_users, dash_sessions, dash_audit, dash_setting, dash_feedback, dash_access_ip, dash_passkey, dash_webauthn_challenge TO mamadash';
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON inv_ingredient, inv_recipe, inv_stock_count, inv_receipt, inv_safety, ext_event TO mamadash';
    EXECUTE 'GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO mamadash';
    -- 이후 새로 만드는 테이블·뷰도 조회 가능하도록
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO mamadash';
  END IF;
END $$;
