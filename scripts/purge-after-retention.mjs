#!/usr/bin/env node
/**
 * 보관 기간(2027-01-22) 이후 개인 식별 가능 원본 데이터를 파기하는 스크립트.
 *
 *   node scripts/purge-after-retention.mjs --round round-1            # 지울 대상만 보여 줌 (기본: 아무것도 지우지 않음)
 *   node scripts/purge-after-retention.mjs --round round-1 --execute  # 실제 삭제
 *
 * - 2027-01-22 이전에는 --execute 를 거부합니다.
 * - 삭제 전에 관리자 화면의 "익명화 발언" CSV와 통계(요약)를 먼저 내려받아 두세요. 파기 후에는 복구할 수 없어요.
 * - 대상: data/{회차}/ 아래 이벤트·상품 이미지·설문 응답 전체. BLOB_READ_WRITE_TOKEN 환경변수가 필요합니다.
 */
import { del, list } from "@vercel/blob";

const args = process.argv.slice(2);
const round = args[args.indexOf("--round") + 1];
const execute = args.includes("--execute");
if (!round || !/^[A-Za-z0-9_.-]{1,64}$/.test(round)) {
  console.error("--round <회차> 가 필요해요.");
  process.exit(1);
}
if (execute && new Date() < new Date("2027-01-22T00:00:00+09:00")) {
  console.error("보관 기간(2027-01-22) 전에는 삭제할 수 없어요.");
  process.exit(1);
}

const urls = [];
let cursor;
do {
  const page = await list({ prefix: `data/${round}/`, cursor, limit: 1000 });
  urls.push(...page.blobs.map((b) => b.url));
  cursor = page.hasMore ? page.cursor : undefined;
} while (cursor);

console.log(`대상 파일 ${urls.length}개 (data/${round}/)`);
if (!execute) {
  console.log("미리보기만 했어요. 실제로 지우려면 --execute 를 붙이세요.");
} else {
  for (let i = 0; i < urls.length; i += 100) await del(urls.slice(i, i + 100));
  console.log("삭제를 마쳤어요.");
}
