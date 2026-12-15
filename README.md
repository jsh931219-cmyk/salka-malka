# 살까 말까 (Salkka Malkka)

> 가격을 내가 아끼는 것(알바 시간, 마라탕, 치킨)으로 바꿔 보여줘서, 결제 전에 한 번 더 저울질하고 그 결정을 기록해 주는 서비스.

## 주요 기능

1. **가격 환산**
   - 물건 가격을 유저가 고른 단위(마라탕 N그릇, 치킨 N마리 등)로 바꿔 보여줍니다.
   - 모든 유저에게 공통 문구를 표시합니다: `"최저시급으로 N시간 일해야 벌 수 있는 돈이에요"`.
2. **저울 밸런스 게임**
   - 물건과 같은 값의 다른 것을 저울에 올려 2~3라운드로 비교합니다.
   - 마지막 선택지는 「살래요」와 「조금 더 생각할래요」를 동일한 무게로 배치합니다.
3. **보관함과 다시 묻기**
   - 결정은 「구매한 목록」과 「참은 목록」으로 나누어 저장합니다.
   - 비로그인 유저는 재방문 시 첫 화면에서 `"그때 그거, 샀어요?"` 다시 묻기를 띄웁니다.
   - 구글 로그인 유저는 1일 / 3일 / 7일 뒤 메일(Resend + Vercel Cron)로 다시 물어볼 수 있습니다.
4. **보조 기능**
   - 캡처 이미지 업로드 시 브라우저 내 배경 자동 제거 (`@imgly/background-removal`)
   - 브라우저 OCR(Tesseract.js, 한국어·영어)로 상품명과 가격 자동 인식. 정가·할인가·쿠폰가·배송비·적립금·할부를 구분하고, 확실하지 않으면 직접 입력

## 유저 플로우

`시작` > `이름` > `단위 고르기` > `물건 등록` > `환산` > `저울` > `결정` > `보관함` > `다시 묻기`

## 기술 스택

- **Frontend**: Next.js (App Router), React, TypeScript, Tailwind CSS (Pretendard, 미니멀 모노톤)
- **Backend (예정/스캐폴드 포함)**: Supabase (Google OAuth, PostgreSQL), Resend + Vercel Cron
- **Client BG Removal**: `@imgly/background-removal`
- **Image Recognition**: Tesseract.js (기기 안에서 처리, 엔진·언어 파일은 `public/tesseract`에서 제공)
- **Analytics**: 단일 이벤트 게이트웨이(`src/lib/analytics/tracker.ts`) 기반 Amplitude 연동 구조

## 시작하기

Node.js 20.11 이상이 필요합니다.

```bash
npm install
cp .env.example .env.local
npm run dev
```

환경 변수가 없어도 비로그인 플로우와 데모 로그인으로 전체 화면을 볼 수 있습니다.
데모 로그인은 메일을 보내지 않고, 자동 인식은 꺼져 직접 입력합니다.

## 폴더 구조

```
src/
  app/            화면: 시작(/), onboarding/name·units, register,
                  scale, decide, archive, revisit
    api/          auth/callback, revisit/cron(메일)
  components/     Screen, SilverScale, Flow, RemindStep, ResultSteps, ItemThumb
  context/        AppContext (프로필·보관함 상태)
  lib/            환산, 저장소, Supabase 동기화, 누끼, 분석
supabase/schema.sql
```

## 실제 서비스로 연결하기

1. Supabase 프로젝트를 만들고 `supabase/schema.sql`을 SQL Editor에서 실행합니다. 이미 만든 DB라면 파일 끝의 `alter table` 문(concern 열 추가)을 꼭 실행합니다.
2. Authentication에서 Google 공급자를 켜고, Redirect URL에 `<사이트>/api/auth/callback`을 등록합니다.
3. `.env.example`의 값을 Vercel 환경 변수에 넣습니다. `CRON_SECRET`이 없으면 메일 발송 API는 401을 반환합니다.
4. Resend에서 발신 도메인을 인증하고 `RESEND_FROM_EMAIL`을 맞춥니다.

## 알아둘 점

- 다시 묻기 메일은 하루 한 번(KST 19시) 보내므로, 신청 시각보다 최대 하루 늦을 수 있습니다.
- 이미지는 서버에 저장하지 않아, 다른 기기에서는 보관함에 이미지가 보이지 않습니다.
- 자동 인식과 누끼는 기기 안에서 처리하며 이미지를 서버로 보내지 않습니다. OCR은 글자를 잘못 읽을 수 있어 확실하지 않으면 직접 입력하게 합니다.
- 최저시급은 `src/lib/constants/units.ts`에서 연도별로 관리합니다.

## 라이선스

본 프로젝트는 `@imgly/background-removal` 사용으로 인해 **AGPL-3.0-or-later** 라이선스로 공개 운영됩니다.
