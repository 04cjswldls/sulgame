// js/lobby/nicknameGenerator.js: 로비 기본 닉네임 자동 배정 및 희귀 이스터 에그 추첨

// 일반 닉네임 후보 (하나로 통일하고 싶으면 ['홍길동']처럼 1개만 남기면 됩니다)
const NORMAL_NICKNAMES = [
    '홍길동',
    '소주한잔',
    '맥주거품',
    '안주킬러',
    '막차요정',
    '취중진담',
    '건배마스터',
    '새벽감성',
    '술자리요정',
    '물만마심'
];

// 이스터 에그 등장 확률 (0.01 = 1%, 0.005 = 0.5%)
const EASTER_EGG_CHANCE = 0.001;

// 극소 확률로 등장하는 이스터 에그 닉네임 후보 (원하는 닉네임으로 수정하세요)
const EASTER_EGG_NICKNAMES = [
    '나그린',
    '오필코'
];

function pickRandom(list) {
    return list[Math.floor(Math.random() * list.length)];
}

export function generateDefaultNickname() {
    if (EASTER_EGG_NICKNAMES.length > 0 && Math.random() < EASTER_EGG_CHANCE) {
        return pickRandom(EASTER_EGG_NICKNAMES);
    }
    return pickRandom(NORMAL_NICKNAMES);
}

export function initDefaultNickname() {
    const nicknameInput = document.getElementById('nickname-input');
    if (!nicknameInput) return;

    // 페이지 진입 시 입력칸이 비어 있으면 기본 닉네임 자동 채움
    if (!nicknameInput.value.trim()) {
        nicknameInput.value = generateDefaultNickname();
    }

    // (선택) HTML에 랜덤 닉네임 버튼이 있으면 클릭 시 다시 뽑기
    const rerollBtn = document.getElementById('nickname-reroll-btn');
    if (rerollBtn) {
        rerollBtn.addEventListener('click', () => {
            nicknameInput.value = generateDefaultNickname();
            nicknameInput.focus();
        });
    }
}