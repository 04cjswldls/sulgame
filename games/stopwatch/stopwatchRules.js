// games/stopwatch/stopwatchRules.js: 목표 시간, 자동 마감(5~20초), 잭팟/오버버스트/순위 계산
export const MIN_TARGET_SEC = 3;
export const MAX_CUSTOM_SEC = 60;
export const MAX_RANDOM_SEC = 20;

export const COUNTDOWN_MS = 3000;
export const DEADLINE_NETWORK_GRACE_MS = 1500;
export const AUTO_CLOSE_RATIO = 0.4;
export const AUTO_CLOSE_MIN_EXTRA_SEC = 5;
export const AUTO_CLOSE_MAX_EXTRA_SEC = 20;

export const DEFAULT_SW_SETTINGS = {
    mode: '10',           // '5' | '10' | '15' | 'custom' | 'random'
    customSec: 7,
    blindMode: 'partial', // 'partial' (초반 30% 공개) | 'full' (완전 블라인드)
    overburst: false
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

export function sanitizeCustomSec(raw) {
    const num = Number(raw);
    if (!Number.isFinite(num)) return 7;
    const clamped = Math.min(MAX_CUSTOM_SEC, Math.max(MIN_TARGET_SEC, num));
    return Math.round(clamped * 100) / 100;
}

export function sanitizeSettings(raw = {}) {
    const validModes = ['5', '10', '15', 'custom', 'random'];
    const mode = validModes.includes(raw.mode) ? raw.mode : DEFAULT_SW_SETTINGS.mode;
    const blindMode = raw.blindMode === 'full' ? 'full' : 'partial';
    return {
        mode,
        customSec: sanitizeCustomSec(raw.customSec ?? DEFAULT_SW_SETTINGS.customSec),
        blindMode,
        overburst: Boolean(raw.overburst)
    };
}

// 이번 라운드 실제 목표 초 결정 (랜덤: 3.00 ~ 20.00초 소수점 둘째 자리까지)
export function resolveRoundTargetSec(settings) {
    const safe = sanitizeSettings(settings);
    if (safe.mode === '5') return 5;
    if (safe.mode === '10') return 10;
    if (safe.mode === '15') return 15;
    if (safe.mode === 'custom') return safe.customSec;

    const minCs = MIN_TARGET_SEC * 100;
    const maxCs = MAX_RANDOM_SEC * 100;
    const randCs = Math.floor(Math.random() * (maxCs - minCs + 1)) + minCs;
    return randCs / 100;
}

// 블라인드 가림 시점 (초반 30% 공개 vs 완전 블라인드 0초)
export function computeBlindHideSec(targetSec, blindMode) {
    if (blindMode === 'full') return 0;
    return Math.round(targetSec * 0.3 * 100) / 100;
}

// 잠수 자동 마감 시간: 목표 + clamp(목표 × 40%, 5초, 20초)
export function computeAutoCloseSec(targetSec) {
    const extra = Math.min(
        AUTO_CLOSE_MAX_EXTRA_SEC,
        Math.max(AUTO_CLOSE_MIN_EXTRA_SEC, targetSec * AUTO_CLOSE_RATIO)
    );
    return Math.round((targetSec + extra) * 100) / 100;
}

export function formatSeconds(sec) {
    return Number(sec || 0).toFixed(2);
}

export function formatSignedDiff(diffCs) {
    const num = Number(diffCs || 0);
    if (num === 0) return '±0.00초';
    const sign = num > 0 ? '+' : '-';
    return `${sign}${(Math.abs(num) / 100).toFixed(2)}초`;
}

export function describeSettingsTarget(settings) {
    const safe = sanitizeSettings(settings);
    if (safe.mode === 'random') {
        return `🎲 랜덤 (${MIN_TARGET_SEC}.00 ~ ${MAX_RANDOM_SEC}.00초)`;
    }
    if (safe.mode === 'custom') {
        return `🎯 목표: ${formatSeconds(safe.customSec)}초 (직접 입력)`;
    }
    return `🎯 목표: ${formatSeconds(Number(safe.mode))}초`;
}

export function createInitialStopwatchState() {
    return {
        phase: 'setup',
        roundNumber: 0,
        settings: { ...DEFAULT_SW_SETTINGS },
        activeConfig: null,
        participants: [],
        submissions: {},
        countdownStartedAt: 0,
        runStartsAt: 0,
        runStartedAt: 0,
        deadlineAt: 0,
        finishedAt: 0,
        result: null,
        hitCounts: {}
    };
}

export function createCountdownRoundUpdates(gameData, awakePlayers) {
    const settings = sanitizeSettings(gameData.settings);
    const targetSec = resolveRoundTargetSec(settings);
    const blindHideSec = computeBlindHideSec(targetSec, settings.blindMode);
    const autoCloseSec = computeAutoCloseSec(targetSec);
    const now = Date.now();

    return {
        phase: 'countdown',
        roundNumber: Number(gameData.roundNumber || 0) + 1,
        settings,
        activeConfig: {
            targetSec,
            mode: settings.mode,
            blindMode: settings.blindMode,
            blindHideSec,
            overburst: settings.overburst,
            autoCloseSec
        },
        participants: [...awakePlayers],
        submissions: {},
        countdownStartedAt: now,
        runStartsAt: now + COUNTDOWN_MS,
        runStartedAt: 0,
        deadlineAt: 0,
        finishedAt: 0,
        result: null
    };
}

// 잭팟(0.00초) > 오버버스트(초과 전원) > 일반 오차 꼴찌 순으로 판정 및 표시 순서 생성
export function evaluateStopwatchRound({ targetSec, overburst, participants, submissions, timedOutPlayers = [] }) {
    const targetCs = Math.round(Number(targetSec) * 100);
    const timedOutSet = new Set(timedOutPlayers);
    const submitted = [];
    const missed = [];

    participants.forEach(name => {
        const rawVal = submissions?.[name];
        const numVal = rawVal !== undefined && rawVal !== null ? Number(rawVal) : NaN;

        if (Number.isFinite(numVal)) {
            const recordCs = Math.round(numVal * 100);
            const diffCs = recordCs - targetCs;
            const absDiffCs = Math.abs(diffCs);
            submitted.push({
                name,
                recordSec: recordCs / 100,
                recordCs,
                diffCs,
                absDiffCs,
                isJackpot: diffCs === 0,
                isBurst: Boolean(overburst) && diffCs > 0
            });
        } else {
            missed.push({
                name,
                reason: timedOutSet.has(name) ? 'timeout' : 'away'
            });
        }
    });

    if (submitted.length === 0) {
        return {
            outcomeType: 'none',
            jackpotWinners: [],
            losers: [],
            orderedRows: [],
            missedRows: missed
        };
    }

    // 1순위: 잭팟 (±0.00초 완벽 일치) -> 잭팟 인원 최상단 대문짝 강조 + 나머지 전원 당첨
    const jackpotWinners = submitted
        .filter(e => e.isJackpot)
        .sort((a, b) => a.name.localeCompare(b.name));

    if (jackpotWinners.length > 0) {
        const others = submitted
            .filter(e => !e.isJackpot)
            .sort((a, b) => a.absDiffCs - b.absDiffCs || a.name.localeCompare(b.name));

        const orderedRows = [];
        jackpotWinners.forEach(entry => {
            orderedRows.push({
                ...entry,
                rankLabel: '👑 잭팟',
                role: 'jackpot'
            });
        });

        let curRank = jackpotWinners.length + 1;
        others.forEach((entry, idx) => {
            if (idx > 0 && entry.absDiffCs > others[idx - 1].absDiffCs) {
                curRank = jackpotWinners.length + idx + 1;
            }
            orderedRows.push({
                ...entry,
                rankLabel: `${curRank}위`,
                role: 'jackpot_victim'
            });
        });

        return {
            outcomeType: 'jackpot',
            jackpotWinners: jackpotWinners.map(e => e.name),
            losers: others.map(e => e.name),
            orderedRows,
            missedRows: missed
        };
    }

    // 2순위: 오버버스트 ON & 초과 인원 존재 -> 안전 인원 좋은 순 + 버스트 인원 전원 당첨(마지막 강조)
    const bursted = submitted
        .filter(e => e.isBurst)
        .sort((a, b) => a.diffCs - b.diffCs || a.name.localeCompare(b.name));

    if (overburst && bursted.length > 0) {
        const safe = submitted
            .filter(e => !e.isBurst)
            .sort((a, b) => a.absDiffCs - b.absDiffCs || a.name.localeCompare(b.name));

        const orderedRows = [];
        let curRank = 1;
        safe.forEach((entry, idx) => {
            if (idx > 0 && entry.absDiffCs > safe[idx - 1].absDiffCs) {
                curRank = idx + 1;
            }
            orderedRows.push({
                ...entry,
                rankLabel: `${curRank}위`,
                role: 'safe'
            });
        });

        bursted.forEach(entry => {
            orderedRows.push({
                ...entry,
                rankLabel: '🔥 버스트',
                role: 'loser'
            });
        });

        return {
            outcomeType: 'overburst',
            jackpotWinners: [],
            losers: bursted.map(e => e.name),
            orderedRows,
            missedRows: missed
        };
    }

    // 3순위: 일반 오차 비교 (오버버스트 ON인데 초과자가 없을 때도 동일 적용)
    const sorted = [...submitted].sort((a, b) => a.absDiffCs - b.absDiffCs || a.name.localeCompare(b.name));
    const maxAbsDiffCs = sorted[sorted.length - 1].absDiffCs;

    const orderedRows = [];
    let curRank = 1;
    sorted.forEach((entry, idx) => {
        if (idx > 0 && entry.absDiffCs > sorted[idx - 1].absDiffCs) {
            curRank = idx + 1;
        }
        const isLoser = entry.absDiffCs === maxAbsDiffCs;
        orderedRows.push({
            ...entry,
            rankLabel: isLoser ? `💀 ${curRank}위` : `${curRank}위`,
            role: isLoser ? 'loser' : 'safe'
        });
    });

    const losers = sorted
        .filter(e => e.absDiffCs === maxAbsDiffCs)
        .map(e => e.name);

    return {
        outcomeType: 'normal',
        jackpotWinners: [],
        losers,
        orderedRows,
        missedRows: missed
    };
}