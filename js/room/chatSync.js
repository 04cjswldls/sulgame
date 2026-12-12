// js/room/chatSync.js: 방 단위 실시간 채팅(최근 100개) 동기화 및 시스템 알림 전송
import { db } from '../core/firebase.js';
import { ref, push, query, limitToLast, onValue } from "https://www.gstatic.com/firebasejs/13.3.0/firebase-database.js";
import { getFallbackColorIndex } from '../core/playerColor.js';
import { createChatUI, CHAT_MAX_LENGTH } from '../ui/chatUI.js';

const CHAT_HISTORY_LIMIT = 100;
const CHAT_COOLDOWN_MS = 300;
const SAME_TEXT_COOLDOWN_MS = 1000;

let unsubChat = null;
let chatUI = null;
let latestPlayers = {};
let latestMessages = [];
let lastSentAt = 0;
let lastSentText = '';

function resolveMessageColorIndex(msg) {
    const liveIdx = latestPlayers?.[msg.sender]?.colorIndex;
    if (Number.isInteger(liveIdx)) return liveIdx;
    if (Number.isInteger(msg.colorIndex)) return msg.colorIndex;
    return getFallbackColorIndex(msg.sender);
}

// playerSync에서 참가자 변동 시 호출해 채팅 색상 매핑 최신화
export function syncChatPlayers(players) {
    latestPlayers = players || {};
    if (chatUI && latestMessages.length > 0) {
        chatUI.renderMessages(latestMessages, resolveMessageColorIndex);
    }
}

// 시스템 알림 전송 (입장 · 퇴장 · 게임 입장 · 대기방 입장 · 게임 종료)
export function sendSystemMessage(roomCode, text) {
    if (!roomCode || !text) return Promise.resolve();
    return push(ref(db, `rooms/${roomCode}/chat`), {
        type: 'system',
        text: String(text),
        createdAt: Date.now()
    });
}

// 대기방('waiting') ↔ 게임 화면('game') 전환 시 같은 채팅창을 그대로 이동
export function attachChatTo(target) {
    if (!chatUI) return;
    const slotId = target === 'game' ? 'game-chat-slot' : 'waiting-chat-slot';
    chatUI.mountTo(slotId);
}

export function startChatSync(roomCode, myNickname) {
    if (unsubChat) {
        unsubChat();
        unsubChat = null;
    }
    if (chatUI) {
        chatUI.destroy();
        chatUI = null;
    }

    latestMessages = [];
    lastSentAt = 0;
    lastSentText = '';

    const chatRef = ref(db, `rooms/${roomCode}/chat`);
    const recentChatQuery = query(chatRef, limitToLast(CHAT_HISTORY_LIMIT));

    chatUI = createChatUI({
        myNickname,
        onSendMessage: (rawText) => {
            const trimmed = String(rawText || '').trim().slice(0, CHAT_MAX_LENGTH);
            if (!trimmed) return { ok: false, reason: 'empty' };

            const now = Date.now();
            const elapsed = now - lastSentAt;

            if (trimmed === lastSentText && elapsed < SAME_TEXT_COOLDOWN_MS) {
                return { ok: false, reason: 'same_cooldown' };
            }
            if (elapsed < CHAT_COOLDOWN_MS) {
                return { ok: false, reason: 'cooldown' };
            }

            lastSentAt = now;
            lastSentText = trimmed;

            const myColorIndex = Number.isInteger(latestPlayers?.[myNickname]?.colorIndex)
                ? latestPlayers[myNickname].colorIndex
                : getFallbackColorIndex(myNickname);

            push(chatRef, {
                type: 'user',
                sender: myNickname,
                colorIndex: myColorIndex,
                text: trimmed,
                createdAt: now
            }).catch((err) => {
                console.error('채팅 전송 실패:', err);
            });

            return { ok: true };
        }
    });

    unsubChat = onValue(recentChatQuery, (snapshot) => {
        const messages = [];
        snapshot.forEach((childSnap) => {
            const val = childSnap.val();
            if (val) messages.push({ id: childSnap.key, ...val });
        });
        latestMessages = messages;
        if (chatUI) {
            chatUI.renderMessages(latestMessages, resolveMessageColorIndex);
        }
    });
}