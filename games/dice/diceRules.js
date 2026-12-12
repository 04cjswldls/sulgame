// games/dice/diceRules.js: 주사위 게임 상수, 자리·턴 동기화, 주사위 결과 판정, 순위 계산
export const SHOTS_PER_BOTTLE = 7;
export const NORMAL_TURN_MS = 20 * 1000;
export const DRINK_TURN_MS = 35 * 1000;
export const TIMEOUT_GRACE_MS = 1000;
export const OVERLAY_TOTAL_MS = 2500;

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

export function isAuthority(awakePlayers, hostName, myNickname) {
    if (hostName && awakePlayers.includes(hostName)) {
        return hostName === myNickname;
    }
    return awakePlayers[0] === myNickname;
}

export function shuffleArray(list) {
    const arr = [...list];
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

export function normalizeSeats(rawSeats) {
    if (!rawSeats) return [];
    if (Array.isArray(rawSeats)) return rawSeats.filter(Boolean);
    return Object.keys(rawSeats)
        .sort((a, b) => Number(a) - Number(b))
        .map(k => rawSeats[k])
        .filter(Boolean);
}

export function normalizeCups(rawCups) {
    const cups = {};
    for (let i = 1; i <= 5; i++) {
        cups[i] = Boolean(rawCups?.[i]);
    }
    return cups;
}

export function countFilledCups(cups) {
    let count = 0;
    for (let i = 1; i <= 5; i++) {
        if (cups[i]) count++;
    }
    return count;
}

export function formatBottleText(remainingShots, totalShots) {
    const bottles = Math.floor(remainingShots / SHOTS_PER_BOTTLE);
    const shots = remainingShots % SHOTS_PER_BOTTLE;
    const parts = [];
    if (bottles > 0) parts.push(`${bottles}병`);
    if (shots > 0) parts.push(`${shots}잔`);
    return `🍾 남은 술: ${parts.join(' ')} (${remainingShots}/${totalShots}잔)`;
}

export function getOverlayVerdict(rollInfo) {
    switch (rollInfo.outcome) {
        case 'drink':
            return { text: '원샷! 한 번 더!', cls: 'is-drink' };
        case 'finish':
            return { text: '마지막 원샷! 게임 종료!', cls: 'is-drink' };
        case 'reverse':
            return { text: '🔄 방향 전환!', cls: 'is-reverse' };
        case 'fill_empty':
            return { text: '잔 채움 · 🍾 병 소진!', cls: '' };
        case 'fill':
            return { text: '잔 채움! 다음 차례', cls: '' };
        case 'pass':
            return { text: '빈 잔 통과! 다음 차례', cls: '' };
        default:
            return { text: '', cls: '' };
    }
}

export function findNextAvailablePlayer(oldSeats, newSeats, departedPlayer, direction) {
    if (newSeats.length === 0) return null;
    const oldIdx = oldSeats.indexOf(departedPlayer);
    if (oldIdx === -1) return newSeats[0];

    const stepDir = direction === -1 ? -1 : 1;
    const len = oldSeats.length;

    for (let step = 1; step <= len; step++) {
        const idx = ((oldIdx + stepDir * step) % len + len) % len;
        const candidate = oldSeats[idx];
        if (newSeats.includes(candidate)) {
            return candidate;
        }
    }
    return newSeats[0];
}

export function createInitialDiceState(defaultBottles = 2) {
    const totalShots = defaultBottles * SHOTS_PER_BOTTLE;
    return {
        phase: 'setup',
        endedEarly: false,
        gameId: Date.now(),
        bottles: defaultBottles,
        totalShots,
        remainingBottleShots: totalShots,
        cups: { 1: false, 2: false, 3: false, 4: false, 5: false },
        seats: [],
        direction: 1,
        currentPlayer: null,
        isDrinkReroll: false,
        turnNumber: 0,
        turnEndsAt: 0,
        lastRoll: null,
        drinkCounts: {}
    };
}

export function createPlayingDiceState(bottles, awakePlayers) {
    const seats = shuffleArray(awakePlayers);
    const totalShots = bottles * SHOTS_PER_BOTTLE;
    const drinkCounts = {};
    seats.forEach(name => { drinkCounts[name] = 0; });

    return {
        phase: 'playing',
        endedEarly: false,
        gameId: Date.now(),
        bottles,
        totalShots,
        remainingBottleShots: totalShots,
        cups: { 1: false, 2: false, 3: false, 4: false, 5: false },
        seats,
        direction: 1,
        currentPlayer: seats[0],
        isDrinkReroll: false,
        turnNumber: 1,
        turnEndsAt: Date.now() + NORMAL_TURN_MS,
        lastRoll: null,
        drinkCounts
    };
}

// 수면방 이동·퇴장 시 제외, 기상·중간 난입 시 랜덤 위치 삽입
export function computeSeatSyncUpdates(gameData, awakePlayers) {
    const oldSeats = normalizeSeats(gameData.seats);
    const awakeSet = new Set(awakePlayers);

    const newSeats = oldSeats.filter(name => awakeSet.has(name));
    const newcomers = shuffleArray(awakePlayers.filter(name => !oldSeats.includes(name)));
    newcomers.forEach(name => {
        const insertIdx = Math.floor(Math.random() * (newSeats.length + 1));
        newSeats.splice(insertIdx, 0, name);
    });

    const seatsChanged =
        newSeats.length !== oldSeats.length ||
        newSeats.some((name, idx) => name !== oldSeats[idx]);

    const currentPlayer = gameData.currentPlayer || null;
    const currentStillSeated = currentPlayer !== null && newSeats.includes(currentPlayer);
    const turnNeedsFix =
        (newSeats.length > 0 && !currentStillSeated) ||
        (newSeats.length === 0 && currentPlayer !== null);

    if (!seatsChanged && !turnNeedsFix) return null;

    const updates = { seats: newSeats };

    const drinkCounts = { ...(gameData.drinkCounts || {}) };
    let drinksUpdated = false;
    newcomers.forEach(name => {
        if (drinkCounts[name] === undefined) {
            drinkCounts[name] = 0;
            drinksUpdated = true;
        }
    });
    if (drinksUpdated) {
        updates.drinkCounts = drinkCounts;
    }

    if (turnNeedsFix) {
        if (newSeats.length === 0) {
            updates.currentPlayer = null;
            updates.isDrinkReroll = false;
            updates.turnEndsAt = 0;
        } else {
            const nextPlayer = currentPlayer
                ? findNextAvailablePlayer(oldSeats, newSeats, currentPlayer, gameData.direction)
                : newSeats[0];
            updates.currentPlayer = nextPlayer;
            updates.isDrinkReroll = false;
            updates.turnNumber = (gameData.turnNumber || 0) + 1;
            updates.turnEndsAt = Date.now() + NORMAL_TURN_MS;
        }
    }

    return updates;
}

// 주사위 1~6 결과에 따른 DB 업데이트 객체 계산
export function computeRollUpdates(gameData, myNickname, rolled) {
    const seats = normalizeSeats(gameData.seats);
    const myIdx = seats.indexOf(myNickname);
    if (myIdx === -1) return null;

    const cups = normalizeCups(gameData.cups);
    const drinkCounts = { ...(gameData.drinkCounts || {}) };
    const direction = gameData.direction === -1 ? -1 : 1;
    let remaining = Number(gameData.remainingBottleShots || 0);
    const now = Date.now();

    const getNextInDir = (dir) => {
        const nextIdx = (myIdx + dir + seats.length) % seats.length;
        return seats[nextIdx];
    };

    const nextTurnNumber = (gameData.turnNumber || 0) + 1;

    if (rolled === 6) {
        const newDir = direction * -1;
        return {
            turnNumber: nextTurnNumber,
            direction: newDir,
            currentPlayer: getNextInDir(newDir),
            isDrinkReroll: false,
            turnEndsAt: now + NORMAL_TURN_MS + OVERLAY_TOTAL_MS,
            lastRoll: { id: now, player: myNickname, value: rolled, outcome: 'reverse' }
        };
    }

    if (cups[rolled]) {
        cups[rolled] = false;
        drinkCounts[myNickname] = (drinkCounts[myNickname] || 0) + 1;
        const leftFilled = countFilledCups(cups);

        if (remaining === 0 && leftFilled === 0) {
            return {
                turnNumber: nextTurnNumber,
                phase: 'finished',
                cups,
                drinkCounts,
                currentPlayer: null,
                isDrinkReroll: false,
                turnEndsAt: 0,
                lastRoll: { id: now, player: myNickname, value: rolled, outcome: 'finish' }
            };
        }

        return {
            turnNumber: nextTurnNumber,
            cups,
            drinkCounts,
            currentPlayer: myNickname,
            isDrinkReroll: true,
            turnEndsAt: now + DRINK_TURN_MS + OVERLAY_TOTAL_MS,
            lastRoll: { id: now, player: myNickname, value: rolled, outcome: 'drink' }
        };
    }

    let outcome = 'pass';
    if (remaining > 0) {
        cups[rolled] = true;
        remaining -= 1;
        outcome = remaining === 0 ? 'fill_empty' : 'fill';
    }

    return {
        turnNumber: nextTurnNumber,
        cups,
        remainingBottleShots: remaining,
        currentPlayer: getNextInDir(direction),
        isDrinkReroll: false,
        turnEndsAt: now + NORMAL_TURN_MS + OVERLAY_TOTAL_MS,
        lastRoll: { id: now, player: myNickname, value: rolled, outcome }
    };
}

// 게임 종료 시 개인별 마신 잔 순위표 계산
export function computeRanking(drinkCounts, currentPlayers) {
    const counts = drinkCounts || {};
    const allNames = new Set([
        ...Object.keys(counts),
        ...Object.keys(currentPlayers || {})
    ]);

    const sorted = Array.from(allNames)
        .map(name => ({ name, count: Number(counts[name] || 0) }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

    const maxCount = sorted.length > 0 ? sorted[0].count : 0;
    let currentRank = 1;

    return sorted.map((entry, idx) => {
        if (idx > 0 && entry.count < sorted[idx - 1].count) {
            currentRank = idx + 1;
        }
        return {
            ...entry,
            rank: currentRank,
            isTop: maxCount > 0 && entry.count === maxCount
        };
    });
}