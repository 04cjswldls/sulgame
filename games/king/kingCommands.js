// games/king/kingCommands.js: 왕 게임 명령 도감 데이터 (6개 카테고리 · 52개 명령)
// targets: 1 (1명 이상), 2 (2명 조합), 'all' (전원)

export const KING_COMMAND_CATEGORIES = [
    {
        id: 'typing',
        label: '⌨️ 타자·말투',
        commands: [
            { title: '눈 감고 타이핑', text: '{TARGET} 눈 감고 채팅에 "나는 지금 하나도 안 취했다" 치기 (오타 1글자당 한 모금)', targets: 1 },
            { title: '한 손 타자', text: '{TARGET} 안 쓰는 손 한 손으로만 10초 안에 "왕님 만세 충성" 치기 (실패 시 원샷)', targets: 1 },
            { title: '사극 말투 봉인', text: '{TARGET} 다음 라운드 끝날 때까지 모든 채팅을 사극 톤(~하오, ~이옵니다)으로 말하기 (어기면 1잔)', targets: 1 },
            { title: '상담원 말투 봉인', text: '{TARGET} 다음 라운드 끝날 때까지 고객센터 상담원 말투로만 채팅하기 (어기면 1잔)', targets: 1 },
            { title: '금지어 챌린지', text: '{TARGET} 다음 2라운드 동안 채팅에 "ㅋ", "ㅎ" 사용 금지 (쓸 때마다 한 모금)', targets: 1 },
            { title: '영타 번역기', text: '{TARGET} 영타로 아무 한 문장 치기 — 다른 사람이 정확히 해석 못 하면 원샷', targets: 1 },
            { title: '백스페이스 금지', text: '{TARGET} 1분 동안 백스페이스 금지! 오타가 나도 그대로 전송하기', targets: 1 },
            { title: '초성 챗봇', text: '{TARGET} 다음 라운드까지 초성으로만 채팅하기 (아무도 못 알아들으면 반 잔)', targets: 1 },
            { title: '애교 말투 봉인', text: '{TARGET} 다음 라운드 끝날 때까지 모든 채팅 끝에 "뿌잉" 또는 "~용" 붙이기 (어기면 1잔)', targets: 1 }
        ]
    },
    {
        id: 'duo',
        label: '🤝 2인 케미',
        commands: [
            { title: '동시 이심전심', text: '왕이 주제 하나 제시! {A}과(와) {B}은(는) 5초 뒤 동시에 채팅 전송 — 다르면 둘 다 원샷, 같으면 왕 원샷', targets: 2 },
            { title: '강제 프사 교체', text: '{A}이(가) 골라준 웃긴 짤로 {B}의 카톡/디코 프사 변경 (오늘 술자리 끝날 때까지 유지)', targets: 2 },
            { title: '진지한 칭찬 폭격', text: '{A}이(가) {B}의 장점 3가지를 진지하게 채팅으로 써주기 (포기 시 둘 다 반 잔)', targets: 2 },
            { title: '이름 3행시', text: '{A}이(가) {B} 이름으로 3행시 짓기 (노잼 판정 시 {A} 원샷, 꿀잼이면 {B} 원샷)', targets: 2 },
            { title: '채팅 가위바위보', text: '{A}과(와) {B} 3초 카운트 후 채팅으로 가위/바위/보 동시 입력 — 진 사람 원샷!', targets: 2 },
            { title: '첫인상 vs 현인상', text: '{A}이(가) {B}의 첫인상과 지금 인상을 솔직하게 한 줄씩 채팅으로 쓰기', targets: 2 },
            { title: '끝말잇기 5턴 대결', text: '{A}과(와) {B} 채팅으로 초스피드 끝말잇기 5턴 대결 (막히거나 3초 지연 시 원샷)', targets: 2 },
            { title: '사랑 고백 1줄', text: '{A}이(가) {B}에게 영화 대사처럼 진지하게 고백 한 줄 치기 (웃으면 둘 다 반 잔)', targets: 2 },
            { title: '운명 공동체', text: '{A}과(와) {B}은(는) 앞으로 2라운드 동안 한 명이 마실 때 나머지 한 명도 같이 마시기', targets: 2 }
        ]
    },
    {
        id: 'drink',
        label: '🍻 음주·규칙',
        commands: [
            { title: '시원하게 원샷', text: '{TARGET} 묻지도 따지지도 않고 시원하게 1잔 원샷!', targets: 1 },
            { title: '자동 동반주', text: '{TARGET} 다음 라운드 끝날 때까지 방에서 누군가 마실 때마다 무조건 같이 반 잔 짠하기', targets: 1 },
            { title: '흑기사 예약', text: '{TARGET} 다음 라운드에 누가 벌칙에 걸리든 자동으로 대신 1잔 마셔주기', targets: 1 },
            { title: '생명 연장 찬스', text: '{TARGET} 술 대신 물(또는 음료수) 1잔 원샷 + 안주 2입 먹기!', targets: 1 },
            { title: '물귀신 작전', text: '{TARGET} 지금 방에서 제일 덜 취해 보이는 사람 1명 지목해서 같이 동시 원샷!', targets: 1 },
            { title: '빈 잔 리필', text: '{TARGET} 현재 잔에 남은 술 전부 비우고 새 술 가득 채워두기', targets: 1 },
            { title: '다같이 짠!', text: '{TARGET} 지금 즉시 다 같이 화면 보고 1잔 짠!', targets: 'all' },
            { title: '막내 빼고 원샷', text: '{TARGET} 방에서 제일 어린 사람(또는 제일 최근 입장자)만 빼고 다 같이 반 잔!', targets: 'all' },
            { title: '술잔 높이 들기', text: '{TARGET} 지금 마시고 있는 술 종류 채팅에 치고 시원하게 반 잔!', targets: 'all' }
        ]
    },
    {
        id: 'quick',
        label: '⚡ 순발력·TMI',
        commands: [
            { title: '거꾸로 닉네임', text: '{TARGET} 10초 안에 자기 닉네임 거꾸로 5번 연속 채팅하기 (실패 시 원샷)', targets: 1 },
            { title: '간장공장장', text: '{TARGET} 10초 안에 "간장공장공장장" 오타 없이 3번 치기 (실패 시 원샷)', targets: 1 },
            { title: '초성 단어 대기', text: '{TARGET} 왕이 던진 초성으로 10초 안에 단어 3개 채팅하기 (실패 시 원샷)', targets: 1 },
            { title: '돈 날린 썰', text: '{TARGET} 살면서 가장 어이없이 돈 날렸던 소비 1개 털어놓기 (거부 시 원샷)', targets: 1 },
            { title: '무인도 픽', text: '{TARGET} 이 방 사람들 중 무인도에 딱 1명만 데려간다면 누구 + 이유 한 줄 쓰기', targets: 1 },
            { title: '가장 최근 거짓말', text: '{TARGET} 최근 일주일 안에 했던 가장 소소한 거짓말 1개 고백하기 (거부 시 원샷)', targets: 1 },
            { title: '흑역사 1줄 요약', text: '{TARGET} 술자리 흑역사 중 하나를 한 줄로 요약해서 채팅에 올리기 (거부 시 원샷)', targets: 1 },
            { title: '가장 아끼는 소비', text: '{TARGET} 최근 1년간 샀던 것 중 가장 만족스러웠던 물건 추천하기 (못 대면 반 잔)', targets: 1 },
            { title: '선착순 타자 대결', text: '{TARGET} 지금부터 채팅에 "원샷" 가장 늦게 친 1명 원샷!', targets: 'all' }
        ]
    },
    {
        id: 'photo',
        label: '📸 인증·캡처',
        commands: [
            { title: '현재 술·안주 인증', text: '{TARGET} 지금 마시고 있는 술과 안주 사진 단톡/디코에 인증하기 (안주 없으면 원샷)', targets: 1 },
            { title: '유튜브 알고리즘 공개', text: '{TARGET} 유튜브 홈 화면(또는 시청 기록) 맨 위 3개 캡처해서 공유하기 (거부 시 2잔)', targets: 1 },
            { title: '배달 내역 공개', text: '{TARGET} 배달 앱 가장 최근 주문 내역 캡처해서 공유하기 (거부 시 원샷)', targets: 1 },
            { title: '갤러리 10번째 사진', text: '{TARGET} 사진첩에서 정확히 10번째 사진 1장 공개하기 (절대 불가 시 2잔)', targets: 1 },
            { title: '책상 위 유물', text: '{TARGET} 지금 손 닿는 곳에서 가장 뜬금없는 물건 사진 찍어 공유하기', targets: 1 },
            { title: '15초 초상화', text: '{A}이(가) 그림판/메모장으로 {B} 얼굴을 15초 만에 그려서 공유하기 (노잼 시 원샷)', targets: 2 },
            { title: '미슐랭 3줄 리뷰', text: '{TARGET} 지금 먹고 있는 안주(또는 술)를 진지한 미슐랭 평론가 말투로 3줄 리뷰 쓰기', targets: 1 },
            { title: '배터리 잔량 인증', text: '{TARGET} 지금 핸드폰 배터리 잔량 공개! 30% 미만이면 반 잔, 80% 이상이면 물 한 잔', targets: 'all' }
        ]
    },
    {
        id: 'voice',
        label: '🎭 가벼운 미션',
        commands: [
            { title: '노래 한 소절 / 허밍', text: '{TARGET} 좋아하는 노래 1소절 부르기 (마이크 불가 시 가사 2줄 채팅 + 반 잔)', targets: 1 },
            { title: '호칭 바꾸기', text: '{A}과(와) {B} 2라운드 동안 서로 반말/존댓말 반대로 쓰기 (어길 때마다 한 모금)', targets: 2 },
            { title: '웃음 참기 10초', text: '{TARGET} 10초 동안 웃음 참기! 나머지 사람들은 채팅으로 웃기기 공격 (웃으면 원샷)', targets: 1 },
            { title: '왕의 진실 질문', text: '{TARGET} 왕이 던지는 진실 질문 1개에 솔직하게 답하기 (거부 시 원샷)', targets: 1 },
            { title: '3인칭 화법', text: '{TARGET} 다음 라운드까지 자기 자신을 3인칭 이름(예: "철수는~")으로 부르기 (어기면 1잔)', targets: 1 },
            { title: '영어 금지 1분', text: '{TARGET} 지금부터 1분 동안 외래어·영어 사용 금지 (오케이·원샷 포함, 걸리면 한 모금)', targets: 1 },
            { title: '주량 자백', text: '{TARGET} 지금 솔직히 몇 % 취했는지 숫자로 고백하기 (가장 멀쩡한 사람 반 잔)', targets: 'all' },
            { title: '다음 판 건배사', text: '{TARGET} 멋있거나 웃긴 건배사 하나 외치고 다 같이 짠! (노잼 시 본인만 원샷)', targets: 1 }
        ]
    }
];

export function getAllCommands() {
    return KING_COMMAND_CATEGORIES.flatMap(cat => cat.commands);
}