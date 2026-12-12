// js/core/playerColor.js: 방 전체(채팅·주루마블 등)에서 공유하는 플레이어 색상 계산 (테마별 명도 자동 보정)

export function getPlayerColor(colorIndex) {
    const idx = Math.max(0, Number(colorIndex) || 0);
    const hue = Math.round((idx * 137.508 + 18) % 360);
    return `oklch(var(--player-l, 0.78) var(--player-c, 0.14) ${hue})`;
}

export function getNextUnusedColorIndex(collection) {
    const used = new Set(
        Object.values(collection || {})
            .map(item => item?.colorIndex)
            .filter(v => Number.isInteger(v))
    );
    let idx = 0;
    while (used.has(idx)) idx++;
    return idx;
}

export function getFallbackColorIndex(nickname) {
    const str = String(nickname || '');
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
        hash = (hash * 31 + str.charCodeAt(i)) % 97;
    }
    return hash;
}