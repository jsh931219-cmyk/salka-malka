# 살까 말까 (Salkka Malkka)

> 결제하기 전에, 내가 아끼는 것과 한 번 저울질해 보는 서비스.
> 학생 개인 포트폴리오 프로젝트(MVP)입니다.

고민 중인 물건의 가격을 마라탕, 치킨, 알바 시간 같은 내가 아끼는 것과 저울에 올려 2~3번 비교하고, 구매 욕구를 다시 확인한 뒤 고민의 이유까지 정리해 기록합니다.

## 현재 MVP에서 되는 것

로그인 없이 아래 흐름 전체를 쓸 수 있습니다. 기록은 이 기기의 브라우저(localStorage)에만 저장됩니다.

`시작` → `이름` → `단위 고르기` → `상품 등록` → `저울 비교 3회` → `구매 욕구 재확인` → `고민 원인 선택` → `맞춤 응답` → `고민 카드 저장` → `보관함` → `다시 묻기`

- **상품 등록**: 쇼핑앱 캡처를 올리면 브라우저 안에서 상품명과 가격을 읽어 옵니다(Tesseract.js OCR). 확실하지 않으면 직접 입력하게 하고, 상품 사진은 배경을 지워(누끼) 보여 줍니다. 마음에 안 들면 사진을 꾹 눌러 크롭해 다시 지울 수 있습니다.
- **저울 비교**: 같은 값의 다른 것과 3번 비교합니다. 개수는 0.5 단위로 반올림해 보여 줍니다.
- **고민 원인**: 여러 개를 고르거나 직접 적을 수 있고, 고른 이유에 맞춰 응답이 달라집니다.
- **고민 카드 이미지(PNG) 저장**, **보관함**(고민 중 / 산 것 / 참은 것), **재방문 시 다시 묻기**.
- 이미지는 서버로 보내지 않고 모두 기기 안에서 처리합니다.

## 아직 연결되지 않은 것

- **구글 로그인과 리마인드 메일**: 코드는 들어 있지만(Supabase, Resend, Vercel Cron), 공개 배포에서는 아직 연결하지 않았습니다. 이 서비스 주소에서 구글 로그인 버튼은 비활성 상태입니다.
- **분석(Amplitude)**: 이벤트는 기기에만 쌓이고, `NEXT_PUBLIC_AMPLITUDE_API_KEY`를 넣을 때만 전송합니다.
- 가짜(데모) 구글 로그인은 개발 환경(`npm run dev`)에서만 동작합니다. 배포 환경(production)에서는 만들어지지 않습니다.

## 기술 스택

- **프론트엔드**: Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, Pretendard
- **OCR**: Tesseract.js (한국어·영어, 엔진과 언어 파일은 `public/tesseract`로 복사)
- **누끼**: `@imgly/background-removal`
- **백엔드(선택)**: Supabase(구글 로그인·DB), Resend + Vercel Cron(다시 묻기 메일)

## 실행하기

Node.js 20.11 이상이 필요합니다.

```bash
npm install          # 설치 후 OCR 파일이 public/tesseract로 복사됩니다
cp .env.example .env.local   # 환경변수는 비어 있어도 됩니다
npm run dev          # http://localhost:3000
```

환경변수 없이도 로그인 없는 전체 흐름과 데모 로그인(개발 환경 한정)을 볼 수 있습니다.

## 폴더 구조

```
src/
  app/          화면: 시작(/), onboarding/name·units, register, scale,
                decide, card, archive, revisit
    api/        auth/callback, revisit/cron(메일)
  components/   Screen, Flow, RemindStep, CropSheet, SilverScale 등
  context/      AppContext (프로필·보관함 상태)
  lib/          저울 계산, 저장소, OCR·누끼·크롭, Supabase 동기화, 분석
supabase/schema.sql
```

## 실제 서비스로 연결하기 (나중에)

1. Supabase 프로젝트를 만들고 `supabase/schema.sql`을 SQL Editor에서 실행합니다.
2. Authentication에서 Google 공급자를 켜고, Redirect URL에 `<사이트>/api/auth/callback`을 등록합니다.
3. `.env.example`의 값을 Vercel 환경변수에 넣고 다시 배포합니다. `NEXT_PUBLIC_` 값은 빌드할 때 박히기 때문입니다. `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `CRON_SECRET`은 서버 전용이라 `NEXT_PUBLIC_`를 붙이지 않습니다. `CRON_SECRET`이 없으면 메일 발송 API는 401을 반환합니다.
4. Resend에서 발신 도메인을 인증하고 `RESEND_FROM_EMAIL`을 맞춥니다.

다시 묻기 메일은 하루 한 번(KST 19시) 발송되므로 신청 시각보다 최대 하루 늦을 수 있습니다. 상품 이미지는 서버에 저장하지 않아 다른 기기에서는 보관함에 이미지가 보이지 않습니다.

## 라이선스

이 프로젝트는 **GNU Affero General Public License v3.0 or later (AGPL-3.0-or-later)** 로 공개합니다. 전문은 [`LICENSE`](./LICENSE)를 보세요.

누끼에 쓰는 `@imgly/background-removal`이 AGPL-3.0이라, 이를 사용하는 이 프로젝트도 같은 라이선스로 소스를 공개합니다. 서비스를 웹으로 제공하는 경우에도 이용자가 소스를 받을 수 있어야 하므로, 서비스 첫 화면에 이 저장소 링크를 두었습니다.

Copyright (C) 2026 jsh931219-cmyk

### 사용한 주요 오픈소스

| 이름 | 라이선스 |
|---|---|
| `@imgly/background-removal` | AGPL-3.0 |
| `tesseract.js`, `typescript` | Apache-2.0 |
| `@tesseract.js-data/eng`, `@tesseract.js-data/kor` | MIT |
| `next`, `react`, `react-dom`, `tailwindcss`, `@supabase/*`, `resend`, `onnxruntime-web` | MIT |
| `lucide-react` | ISC |
| Pretendard (글꼴) | SIL Open Font License 1.1 |

설치된 패키지의 전체 목록과 각 라이선스는 `npm ls`와 `node_modules/<패키지>/LICENSE`에서 확인할 수 있습니다. 그 밖에 `sharp-libvips`(LGPL-3.0)가 Next.js의 이미지 처리 의존성으로 함께 설치될 수 있습니다.

## 후속 사용자 설문 (/survey)

- 접속: `/survey` (기존 V1에는 링크·배너 없음). 관리자: `/admin` → "후속 설문" 탭.
- 필요 환경변수: `SURVEY_SECRET`(설문 토큰 암호화, `ADMIN_KEY`와 별도, 16자 이상), 선택 `SURVEY_TEST_ROUND`(미지정 시 현재 회차).
- 저장 위치: `data/{회차}/survey/{env}/…` (비공개 저장소). Production 외(로컬·Preview) 응답은 항상 `env=dev`로 분리 저장됩니다.
- Preview는 `SURVEY_TEST_ROUND`가 `preview-`로 시작할 때만 동작하고, 관리자 API도 그 회차만 읽습니다(`src/middleware.ts`).
- 로컬 검증: `SURVEY_STORE=local`이면 `.survey-dev-data/`(gitignore)에 읽고 씁니다. 실제 저장소를 건드리지 않아요.
- 보관·파기: 2027-01-22까지 보관 후 `scripts/purge-after-retention.mjs`(기본 미리보기)로 파기. 파기 전에 "익명화 발언" CSV와 통계를 내려받아 두세요.
- 새 단계(V2 등) 추가: `src/lib/survey/schema.ts`의 `QUESTIONS`·`SECTIONS`에 추가.
