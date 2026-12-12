// games/nunchi/nunchiRules.js: 눈치 게임 난이도, 인원 비례 제한시간, 서버 시각 기반 충돌·막차·폭탄 판정 로직
export const MIN_PLAY_PLAYERS = 2;
export const RECOMMENDED_PLAYERS = 3;
export const COUNTDOWN_MS = 3000;
export const SETTLE_BUFFER_MS = 160; // 네트워크 지연 보정 버퍼

export const DIFFICULTY_PRESETS = {
    easy: { id: 'easy', label: '쉬움', windowMs: 300 },
    normal: { id: 'normal', label: '보통', windowMs: 500 },
    hard: { id: 'hard', label: '어려움', windowMs: 800 }
};

export const DEFAULT_NUNCHI_SETTINGS = {
    mode: 'normal',       // 'normal' | 'blind_double'
    difficulty: 'normal', // 'easy' | 'normal' | 'hard'
    bombEnabled: false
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

export function isAuthority(awakePlayers, hostName, myNickname) {
    if (hostName && awakePlayers.includes(hostName)) {
        return hostName === myNickname;
    }
    return awakePlayers[0] === myNickname;
}

export function normalizeArray(raw) {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw.filter(Boolean);
    return Object.keys(raw)
        .sort((a, b) => Number(a) - Number(b))
        .map(k => raw[k])
        .filter(Boolean);
}

export function sanitizeSettings(raw = {}) {
    const mode = raw.mode === 'blind_double' ? 'blind_double' : 'normal';
    const difficulty = DIFFICULTY_PRESETS[raw.difficulty] ? raw.difficulty : 'normal';
    return {
        mode,
        difficulty,
        bombEnabled: Boolean(raw.bombEnabled)
    };
}

export function getDifficultyInfo(diffId) {
    return DIFFICULTY_PRESETS[diffId] || DIFFICULTY_PRESETS.normal;
}

export function getRequiredShoutsPerPlayer(mode) {
    return mode === 'blind_double' ? 2 : 1;
}

// 인원 비례 라운드 제한시간 (기본: 6 + 3N초 / 블라인드 더블: 6 + 5N초)
export function computeTimeLimitSec(playerCount, mode) {
    const count = Math.max(2, Number(playerCount || 2));
    const perPlayer = mode === 'blind_double' ? 5 : 3;
    return 6 + count * perPlayer;
}

// 비밀 폭탄 숫자 추첨 (진행 중 실제로 밟을 수 있는 범위 안에서 선택)
export function pickSecretBombNumber(playerCount, mode) {
    const count = Math.max(2, Number(playerCount || 2));
    const maxReachable = mode === 'blind_double'
        ? Math.max(1, count * 2 - 2)
        : Math.max(1, count - 1);
    return Math.floor(Math.random() * maxReachable) + 1;
}

export function createInitialNunchiState() {
    return {
        phase: 'setup',
        roundNumber: 0,
        settings: { ...DEFAULT_NUNCHI_SETTINGS },
        activeConfig: null,
        participants: [],
        shouts: null,
        countdownStartedAt: 0,
        runStartsAt: 0,
        runStartedAt: 0,
        deadlineAt: 0,
        finishedAt: 0,
        result: null,
        hitCounts: {}
    };
}

export function createCountdownRoundUpdates(gameData, awakePlayers, serverNow) {
    const settings = sanitizeSettings(gameData.settings);
    const diffInfo = getDifficultyInfo(settings.difficulty);
    const timeLimitSec = computeTimeLimitSec(awakePlayers.length, settings.mode);
    const bombNumber = settings.bombEnabled
        ? pickSecretBombNumber(awakePlayers.length, settings.mode)
        : null;

    return {
        phase: 'countdown',
        roundNumber: Number(gameData.roundNumber || 0) + 1,
        settings,
        activeConfig: {
            mode: settings.mode,
            difficulty: settings.difficulty,
            difficultyLabel: diffInfo.label,
            windowMs: diffInfo.windowMs,
            requiredShouts: getRequiredShoutsPerPlayer(settings.mode),
            timeLimitSec,
            bombEnabled: settings.bombEnabled,
            bombNumber
        },
        participants: [...awakePlayers],
        shouts: null,
        countdownStartedAt: serverNow,
        runStartsAt: serverNow + COUNTDOWN_MS,
        runStartedAt: 0,
        deadlineAt: 0,
        finishedAt: 0,
        result: null
    };
}

function dedupeList(list) {
    return Array.from(new Set(list.filter(Boolean)));
}

function buildFinalResult({
    outcomeType,
    settledShouts,
    collidedNumber = null,
    collidedPlayers = [],
    lastRemainingPlayers = [],
    timedOutPlayers = [],
    bombEnabled = false,
    bombNumber = null
}) {
    const bombShout = (bombEnabled && bombNumber)
        ? settledShouts.find(s => s.number === bombNumber)
        : null;
    const bombVictim = bombShout ? bombShout.player : null;

    const primaryLosers = outcomeType === 'collision'
        ? collidedPlayers
        : outcomeType === 'last_remaining'
            ? lastRemainingPlayers
            : outcomeType === 'timeout'
                ? timedOutPlayers
                : [];

    const losers = outcomeType === 'cancelled'
        ? []
        : dedupeList([...primaryLosers, ...(bombVictim ? [bombVictim] : [])]);

    return {
        outcomeType,
        collidedNumber,
        collidedPlayers,
        lastRemainingPlayers,
        timedOutPlayers,
        bombNumber: bombEnabled ? bombNumber : null,
        bombVictim,
        shouts: settledShouts,
        losers
    };
}

// 서버 타임스탬프 기반으로 외침 목록을 통과/판정중/충돌/막차/시간초과 상태로 일관되게 판정
export function evaluateNunchiTimeline({
    rawShouts,
    roundNumber,
    participants,
    awakePlayers,
    activeConfig,
    serverNow,
    forceSettle = false
}) {
    const cfg = activeConfig || {};
    const mode = cfg.mode === 'blind_double' ? 'blind_double' : 'normal';
    const windowMs = Number(cfg.windowMs || 500);
    const requiredShouts = Number(cfg.requiredShouts || getRequiredShoutsPerPlayer(mode));
    const bombEnabled = Boolean(cfg.bombEnabled);
    const bombNumber = cfg.bombNumber ? Number(cfg.bombNumber) : null;

    const participantSet = new Set(participants);
    const awakeSet = new Set(awakePlayers);
    const activeParticipants = participants.filter(name => awakeSet.has(name));

    const shouts = Object.entries(rawShouts || {})
        .map(([id, val]) => ({
            id,
            player: val?.player,
            roundNumber: Number(val?.roundNumber),
            ts: Number(val?.ts)
        }))
        .filter(s =>
            s.player &&
            participantSet.has(s.player) &&
            s.roundNumber === Number(roundNumber) &&
            Number.isFinite(s.ts)
        )
        .sort((a, b) => a.ts - b.ts || a.id.localeCompare(b.id));

    const playerCounts = {};
    let lastSettledShouter = null;
    const settledShouts = [];
    let idx = 0;

    while (idx < shouts.length) {
        const first = shouts[idx];
        if ((playerCounts[first.player] || 0) >= requiredShouts) {
            idx++;
            continue;
        }
        if (mode === 'blind_double' && first.player === lastSettledShouter) {
            idx++;
            continue;
        }

        const groupStartTs = first.ts;
        const groupPlayers = new Set();
        const groupEntries = [];
        let j = idx;

        while (j < shouts.length && (shouts[j].ts - groupStartTs) <= windowMs) {
            const candidate = shouts[j];
            const eligibleCount = (playerCounts[candidate.player] || 0) < requiredShouts;
            const notConsecutive = !(mode === 'blind_double' && candidate.player === lastSettledShouter);

            if (eligibleCount && notConsecutive && !groupPlayers.has(candidate.player)) {
                groupPlayers.add(candidate.player);
                groupEntries.push(candidate);
            }
            j++;
        }

        const hasLaterOutsideWindow = j < shouts.length;
        const isWindowClosed =
            forceSettle ||
            hasLaterOutsideWindow ||
            (serverNow >= groupStartTs + windowMs + SETTLE_BUFFER_MS);

        // 1) 동시 충돌 (2명 이상)
        if (groupEntries.length >= 2) {
            const collidedPlayers = groupEntries.map(e => e.player);
            if (!isWindowClosed) {
                return {
                    status: 'collision_pending',
                    settledShouts,
                    playerCounts,
                    lastSettledShouter,
                    pendingPlayers: collidedPlayers,
                    nextNumber: settledShouts.length + 1
                };
            }

            return {
                status: 'finished',
                settledShouts,
                playerCounts,
                lastSettledShouter,
                result: buildFinalResult({
                    outcomeType: 'collision',
                    settledShouts,
                    collidedNumber: settledShouts.length + 1,
                    collidedPlayers,
                    bombEnabled,
                    bombNumber
                })
            };
        }

        // 2) 단독 외침 — 충돌 판정 구간 통과 대기
        if (!isWindowClosed) {
            return {
                status: 'pending',
                settledShouts,
                playerCounts,
                lastSettledShouter,
                pendingPlayers: [groupEntries[0].player],
                nextNumber: settledShouts.length + 1
            };
        }

        // 3) 단독 외침 통과 확정
        const entry = groupEntries[0];
        const num = settledShouts.length + 1;
        settledShouts.push({
            number: num,
            player: entry.player,
            ts: entry.ts
        });
        playerCounts[entry.player] = (playerCounts[entry.player] || 0) + 1;
        lastSettledShouter = entry.player;
        idx = j;

        // 남은 미완료 인원이 1명 이하가 되면 즉시 라운드 종료 (막차 당첨)
        const remainingActive = activeParticipants.filter(
            name => (playerCounts[name] || 0) < requiredShouts
        );
        if (remainingActive.length <= 1) {
            return {
                status: 'finished',
                settledShouts,
                playerCounts,
                lastSettledShouter,
                result: buildFinalResult({
                    outcomeType: remainingActive.length === 1 ? 'last_remaining' : 'none',
                    settledShouts,
                    lastRemainingPlayers: remainingActive,
                    bombEnabled,
                    bombNumber
                })
            };
        }
    }

    const remainingActive = activeParticipants.filter(
        name => (playerCounts[name] || 0) < requiredShouts
    );

    // 진행 중 인원이 다 빠져나가 1명 이하가 된 예외 처리
    if (activeParticipants.length <= 1) {
        if (settledShouts.length === 0) {
            return {
                status: 'finished',
                settledShouts,
                playerCounts,
                lastSettledShouter,
                result: buildFinalResult({
                    outcomeType: 'cancelled',
                    settledShouts,
                    bombEnabled,
                    bombNumber
                })
            };
        }
        return {
            status: 'finished',
            settledShouts,
            playerCounts,
            lastSettledShouter,
            result: buildFinalResult({
                outcomeType: remainingActive.length === 1 ? 'last_remaining' : 'none',
                settledShouts,
                lastRemainingPlayers: remainingActive,
                bombEnabled,
                bombNumber
            })
        };
    }

    if (remainingActive.length <= 1) {
        return {
            status: 'finished',
            settledShouts,
            playerCounts,
            lastSettledShouter,
            result: buildFinalResult({
                outcomeType: remainingActive.length === 1 ? 'last_remaining' : 'none',
                settledShouts,
                lastRemainingPlayers: remainingActive,
                bombEnabled,
                bombNumber
            })
        };
    }

    // 4) 제한시간 초과 -> 미완료 인원 전원 당첨 (수면방 이동 없음)
    if (forceSettle) {
        return {
            status: 'finished',
            settledShouts,
            playerCounts,
            lastSettledShouter,
            result: buildFinalResult({
                outcomeType: 'timeout',
                settledShouts,
                timedOutPlayers: remainingActive,
                bombEnabled,
                bombNumber
            })
        };
    }

    return {
        status: 'ongoing',
        settledShouts,
        playerCounts,
        lastSettledShouter,
        pendingPlayers: [],
        nextNumber: settledShouts.length + 1
    };
}