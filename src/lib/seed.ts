// 정식 오픈용 공식 공지 글. 최초 1회만 넣는다(관리자 > 커뮤니티에서 고치거나 숨길 수 있다)
import { nowIso } from './text';

const NOTICES: { lang: string; title: string; body: string; pinned: number }[] = [
  { lang: 'ko', pinned: 1, title: '레스텔 커뮤니티 이용 안내',
    body: `레스텔 커뮤니티에 오신 것을 환영합니다. 이곳은 쉬는 방법과 쉬기 좋은 곳을 나누는 공간입니다.

■ 게시판
· 쉼 이야기 — 쉬는 날의 이야기, 가벼운 수다
· 쉼 노하우 — 낮잠, 명상, 차, 잠들기 전 습관 같은 나만의 방법
· 쉼터 추천·제보 — 다녀온 조용한 공간, 레스텔에 들어왔으면 하는 곳
· 질문·답변 — 공간 이용, 예약, 쉼에 대한 질문

■ 지켜 주세요
· 광고·홍보, 같은 글 반복, 타인을 비방하는 글은 숨김 처리됩니다.
· 전화번호·주소 같은 개인정보는 올리지 않습니다.
· 치료 효과를 단정하거나 의료 행위를 권하는 글은 올리지 않습니다.
· 다른 사람의 글·사진을 가져올 때는 출처를 밝혀 주세요.

■ 신고와 조치
문제가 있는 글이나 댓글은 "신고"를 눌러 알려 주세요. 운영팀이 확인한 뒤 숨김 여부를 정하고, 반복되면 이용이 제한될 수 있습니다.

궁금한 점은 고객센터(/help)나 문의(/contact)로 남겨 주세요.` },
  { lang: 'ko', pinned: 0, title: '쉼표·등급·뱃지 안내',
    body: `레스텔에서 활동하면 쉼표가 쌓이고, 쌓인 쉼표에 따라 등급이 올라갑니다.

■ 쉼표 모으는 법
· 가입 100 · 프로필 완성 30
· 출석 5 (7일 연속 +20, 30일 연속 +100)
· 글 10 (하루 3회까지) · 댓글 3 (하루 10회까지) · 받은 좋아요 2
· 공간 후기 30 · 세션 이용 완료 50

■ 등급
씨앗(0) → 새싹(100) → 잎새(300) → 나무(800) → 숲(2,000) → 달문(5,000)

■ 알아 두세요
· 쉼표는 지금 등급·랭킹·뱃지에 반영됩니다. 결제에 쓰거나 현금으로 바꿀 수 없습니다.
· 글이나 댓글을 지우면 그때 받은 쉼표는 회수됩니다.
· 쉼표를 쓸 수 있는 혜택이 생기면 이 게시판에 먼저 알리겠습니다.

내 쉼표와 뱃지는 마이 레스텔(/me), 순위는 랭킹(/ranking)에서 볼 수 있습니다.` },
  { lang: 'ko', pinned: 0, title: '쉬기 좋은 공간을 운영하고 계신가요? 호스트 입점 안내',
    body: `레스텔은 휴식·힐링·명상·리프레시를 위한 공간을 모아 소개합니다. 이런 공간을 운영하고 계시다면 입점을 신청해 주세요.

■ 입점 유형
· 시간 단위 휴식 공간 — 휴식 라운지, 명상·요가 공간의 빈 시간, 차실, 평일 낮이 비는 파티룸·스튜디오
· 레스텔 스테이 — 관련 법에 따라 신고·등록한 시설에서 하룻밤 머무는 쉼

■ 비용
입점비와 월 이용료는 없습니다. 레스텔을 통해 들어와 이용이 끝난 건에만 수수료를 정산합니다.

■ 절차
호스트 계정 만들기 → 공간 정보·사진 등록 → 검토 요청 → 승인·공개

자세한 내용은 호스트 입점 안내(/hosts)에서 확인해 주세요. 좋은 공간을 알고 계신 분은 "쉼터 추천·제보" 게시판에 남겨 주셔도 좋습니다.` },
  { lang: 'en', pinned: 1, title: 'Welcome to the RESTEL community',
    body: `This is a place to share ways of resting and places that are good for it.

Boards
· Rest Stories — stories from a day off
· Rest Tips — your own ways to nap, meditate, drink tea or wind down
· Rest Spots — quiet places you have visited, and places you would like to see on RESTEL
· Q&A — questions about spaces, booking and resting

House rules
· No advertising, repeated posts or attacks on other people.
· Do not post phone numbers, addresses or other personal data.
· Do not claim medical effects or recommend treatment.
· Credit the source when you share someone else's words or photos.

Use "Report" on a post or comment if something is wrong. The team reviews reports and may hide content or limit accounts.

Rest Points: 100 for joining, 5 for a daily check-in, 10 for a post, 3 for a comment, 30 for a space review and 50 for a completed session. Points count toward your grade, ranking and badges; they cannot be used for payment.

More answers are in the Help center (/en/help).` },
];

export async function seedOfficial(d: D1Database) {
  const done = await d.prepare("SELECT value FROM settings WHERE key = 'seed_official_v1'").first<{ value: string }>();
  if (done) return;
  const now = nowIso();
  // 먼저 표시를 남겨 동시에 두 번 들어가지 않게 한다
  await d.prepare("INSERT INTO settings (key, value, updated_at) VALUES ('seed_official_v1', ?, ?) ON CONFLICT(key) DO NOTHING").bind(now, now).run();
  const { officialMember } = await import('./members');
  const m = await officialMember(d);
  const existing = (await d.prepare("SELECT COUNT(*) n FROM posts WHERE board = 'notice' AND member_id = ?").bind(m.id).first<{ n: number }>())?.n || 0;
  if (existing > 0) return; // 이미 운영자가 공지를 쓴 경우에는 넣지 않는다
  for (const n of NOTICES) {
    await d.prepare("INSERT INTO posts (board, member_id, title, body, lang, status, pinned, created_at, updated_at) VALUES ('notice', ?, ?, ?, ?, 'visible', ?, ?, ?)").bind(m.id, n.title, n.body, n.lang, n.pinned, now, now).run();
  }
}
