// games/vote/voteRules.js: 투표 게임 기본 설정, 집계, 출제자 선정 순수 로직
export const DEFAULT_VOTE_SETTINGS = {
    timeLimit: 20,
    selectorRule: 'winner'
};

export function getAwakePlayers(players) {
    return Object.keys(players || {})
        .filter(name => players[name]?.isSleeping !== true)
        .sort();
}

export function getHostName(players) {
    return Object.keys(players || {})
        .sort()
        .find(name => players[name]?.isHost === true) || null;
}

export function isRoundAuthority(awakePlayers, hostName, myNickname) {
    if (hostName && awakePlayers.includes(hostName)) {
        return hostName === myNickname;
    }
    return awakePlayers[0] === myNickname;
}

export function pickRandomItem(arr, excludeValue = null) {
    if (!arr || arr.length === 0) return null;
    const pool = excludeValue !== null && arr.length > 1
        ? arr.filter(item => item !== excludeValue)
        : arr;
    return pool[Math.floor(Math.random() * pool.length)];
}

export function pickNextInOrder(awakePlayers, currentName) {
    if (awakePlayers.length === 0) return null;
    if (!currentName) return awakePlayers[0];
    const idx = awakePlayers.indexOf(currentName);
    if (idx === -1) {
        const after = awakePlayers.find(name => name > currentName);
        return after || awakePlayers[0];
    }
    return awakePlayers[(idx + 1) % awakePlayers.length];
}

export function createInitialVoteState(players) {
    const awakePlayers = getAwakePlayers(players);
    const hostName = getHostName(players);
    const firstQuestioner = (hostName && awakePlayers.includes(hostName))
        ? hostName
        : (awakePlayers[0] || null);

    return {
        roundNumber: 1,
        phase: 'writing',
        questioner: firstQuestioner,
        settings: { ...DEFAULT_VOTE_SETTINGS },
        activeSettings: { ...DEFAULT_VOTE_SETTINGS },
        mode: 'balance',
        question: null,
        candidates: [],
        votingEndsAt: 0,
        votes: {},
        result: null
    };
}

// 출제자 넘기기 또는 수면/퇴장 시 대체 출제자 선정
export function pickReplacementQuestioner(awakePlayers, currentQuestioner, selectorRule, excludeCurrent = false) {
    if (selectorRule === 'order') {
        return pickNextInOrder(awakePlayers, currentQuestioner);
    }
    return pickRandomItem(awakePlayers, excludeCurrent ? currentQuestioner : null);
}

// 투표 결과 집계 및 미투표자·다음 추천 출제자 계산
export function computeVotingResult(gameData, awakePlayers, isTimeout) {
    const votes = gameData.votes || {};
    const mode = gameData.mode;
    const activeRule = gameData.activeSettings?.selectorRule || 'winner';

    const autoSleptPlayers = isTimeout
        ? awakePlayers.filter(name => votes[name] === undefined)
        : [];
    const remainingAwake = awakePlayers.filter(name => !autoSleptPlayers.includes(name));

    let resultPayload = null;
    let drinkers = [];

    if (mode === 'balance') {
        const votersA = [];
        const votersB = [];

        Object.entries(votes).forEach(([voter, choice]) => {
            if (choice === 'A') votersA.push(voter);
            else if (choice === 'B') votersB.push(voter);
        });
        votersA.sort();
        votersB.sort();

        let outcome = 'normal';
        let minorityChoice = null;

        if (votersA.length === 0 && votersB.length === 0) {
            outcome = 'empty';
        } else if (votersA.length === 0 || votersB.length === 0) {
            outcome = 'unanimous';
        } else if (votersA.length === votersB.length) {
            outcome = 'tie';
        } else if (votersA.length < votersB.length) {
            minorityChoice = 'A';
            drinkers = votersA;
        } else {
            minorityChoice = 'B';
            drinkers = votersB;
        }

        resultPayload = {
            mode: 'balance',
            outcome,
            minorityChoice,
            votersA,
            votersB,
            drinkers,
            autoSleptPlayers
        };
    } else {
        const counts = {};
        Object.values(votes).forEach(targetName => {
            counts[targetName] = (counts[targetName] || 0) + 1;
        });

        const entries = Object.entries(counts)
            .map(([name, count]) => ({ name, count }))
            .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

        const maxVotes = entries.length > 0 ? entries[0].count : 0;
        const winners = entries.filter(e => e.count === maxVotes).map(e => e.name);
        const others = entries.filter(e => e.count < maxVotes);
        drinkers = winners;

        resultPayload = {
            mode: 'target',
            maxVotes,
            winners,
            others,
            totalVotes: Object.keys(votes).length,
            drinkers,
            autoSleptPlayers
        };
    }

    const candidatePool = remainingAwake.length > 0 ? remainingAwake : awakePlayers;
    let suggestedNextQuestioner = null;

    if (activeRule === 'winner') {
        const awakeDrinkers = drinkers.filter(name => candidatePool.includes(name));
        suggestedNextQuestioner = awakeDrinkers.length > 0
            ? pickRandomItem(awakeDrinkers)
            : pickRandomItem(candidatePool);
    } else if (activeRule === 'order') {
        suggestedNextQuestioner = pickNextInOrder(candidatePool, gameData.questioner);
    } else {
        suggestedNextQuestioner = candidatePool[0] || null;
    }

    resultPayload.suggestedNextQuestioner = suggestedNextQuestioner;
    return { resultPayload, autoSleptPlayers };
}

// 다음 라운드 시작 시 실제 출제자 확정
export function resolveNextRoundQuestioner(gameData, awakePlayers, selectedFromDropdown) {
    const activeRule = gameData.activeSettings?.selectorRule || 'winner';

    if (activeRule === 'host') {
        return (selectedFromDropdown && awakePlayers.includes(selectedFromDropdown))
            ? selectedFromDropdown
            : awakePlayers[0];
    }

    const suggested = gameData.result?.suggestedNextQuestioner;
    return (suggested && awakePlayers.includes(suggested))
        ? suggested
        : awakePlayers[0];
}