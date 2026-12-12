// games/random/randomRules.js: 랜덤 뽑기 후보 추출, 권한 판정, 데이터 계산
export function shuffleArray(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}

export function getPlayerContext(players, myNickname) {
    const hostName = Object.keys(players || {})
        .sort()
        .find(name => players[name]?.isHost === true) || null;
    const amIHost = hostName === myNickname;
    const amISleeping = players?.[myNickname]?.isSleeping === true;
    return { hostName, amIHost, amISleeping };
}

// 깨어 있는 참가자 중 이번 판 후보 목록 추출
export function getCandidates(players, lastWinner, excludeLastWinner) {
    const awake = Object.keys(players || {})
        .filter(name => players[name]?.isSleeping !== true)
        .sort();

    if (excludeLastWinner && lastWinner && awake.length > 1) {
        return awake.filter(name => name !== lastWinner);
    }
    return awake;
}

// 현재 섞기/뽑기 권한자 결정 (직전 당첨자가 깨어 있으면 우선 -> 없거나 수면/퇴장 시 방장)
export function getEffectivePicker(players, lastWinner) {
    const awake = Object.keys(players || {})
        .filter(name => players[name]?.isSleeping !== true)
        .sort();

    if (lastWinner && awake.includes(lastWinner)) {
        return lastWinner;
    }

    const hostName = Object.keys(players || {})
        .sort()
        .find(name => players[name]?.isHost === true);
    return hostName || awake[0] || null;
}

// 섞기 버튼 권한: 첫 판(idle)은 방장, 결과 공개(revealed) 후에는 직전 당첨자(수면/퇴장 시 방장)
export function canUserShuffle({ phase, amIHost, amISleeping, effectivePicker, myNickname, isAnimating }) {
    if (isAnimating || amISleeping) return false;
    if (phase === 'idle') return amIHost;
    if (phase === 'revealed') return effectivePicker === myNickname;
    return false;
}

export function createInitialRandomState(mode) {
    return {
        mode,
        phase: 'idle',
        roundId: 0,
        excludeLastWinner: false,
        lastWinner: null,
        pickedIndex: null,
        winner: null,
        history: [],
        winCounts: {}
    };
}

export function computePickUpdates(gameData, pickedIndex) {
    const deck = gameData.deck || [];
    const winner = deck[pickedIndex];
    if (!winner) return null;

    const prevHistory = Array.isArray(gameData.history) ? gameData.history : [];
    const newHistory = [winner, ...prevHistory].slice(0, 3);
    const prevWinCount = gameData.winCounts?.[winner] || 0;

    return {
        phase: 'revealed',
        pickedIndex,
        winner,
        lastWinner: winner,
        history: newHistory,
        [`winCounts/${winner}`]: prevWinCount + 1
    };
}