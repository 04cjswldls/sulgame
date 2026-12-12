// js/ui/chatUI.js: 롤 스타일 위쪽 오버레이 채팅창 UI 렌더링 및 펼침/접힘 제어
import { getPlayerColor } from '../core/playerColor.js';

export const CHAT_MAX_LENGTH = 120;

export function createChatUI({ myNickname, onSendMessage }) {
    let widget = document.getElementById('room-chat-widget');
    if (widget) widget.remove();

    widget = document.createElement('div');
    widget.id = 'room-chat-widget';

    const header = document.createElement('div');
    header.className = 'chat-header';

    const titleSpan = document.createElement('span');
    titleSpan.className = 'chat-header-title';
    titleSpan.textContent = '채팅';

    const collapseBtn = document.createElement('button');
    collapseBtn.type = 'button';
    collapseBtn.className = 'chat-collapse-btn';
    collapseBtn.textContent = '▾ 접기';

    header.appendChild(titleSpan);
    header.appendChild(collapseBtn);

    const messagesEl = document.createElement('div');
    messagesEl.id = 'room-chat-messages';

    const noticeEl = document.createElement('div');
    noticeEl.id = 'room-chat-notice';

    const inputRow = document.createElement('div');
    inputRow.className = 'chat-input-row';

    const inputEl = document.createElement('input');
    inputEl.type = 'text';
    inputEl.id = 'room-chat-input';
    inputEl.maxLength = CHAT_MAX_LENGTH;
    inputEl.placeholder = '메시지 입력...';
    inputEl.autocomplete = 'off';

    const sendBtn = document.createElement('button');
    sendBtn.type = 'button';
    sendBtn.id = 'room-chat-send-btn';
    sendBtn.textContent = '전송';

    inputRow.appendChild(inputEl);
    inputRow.appendChild(sendBtn);

    widget.appendChild(header);
    widget.appendChild(messagesEl);
    widget.appendChild(noticeEl);
    widget.appendChild(inputRow);

    let isExpanded = false;
    let noticeTimer = null;

    function scrollToBottom() {
        messagesEl.scrollTop = messagesEl.scrollHeight;
    }

    function expand() {
        if (isExpanded) return;
        isExpanded = true;
        widget.classList.add('is-expanded');
        requestAnimationFrame(scrollToBottom);
    }

    function collapse() {
        if (!isExpanded) return;
        isExpanded = false;
        widget.classList.remove('is-expanded');
        inputEl.blur();
        scrollToBottom();
        requestAnimationFrame(scrollToBottom);
        setTimeout(scrollToBottom, 220);
    }

    const resizeObserver = new ResizeObserver(() => {
        if (!isExpanded) {
            scrollToBottom();
        }
    });
    resizeObserver.observe(messagesEl);

    function showNotice(text) {
        if (noticeTimer) clearTimeout(noticeTimer);
        noticeEl.textContent = text;
        noticeEl.classList.add('is-visible');
        noticeTimer = setTimeout(() => {
            noticeEl.classList.remove('is-visible');
            noticeTimer = null;
        }, 1200);
    }

    function handleSubmit() {
        const result = onSendMessage(inputEl.value);
        if (!result) return;

        if (result.ok) {
            inputEl.value = '';
            inputEl.focus();
            scrollToBottom();
        } else if (result.reason === 'same_cooldown') {
            showNotice('같은 메시지는 1초 뒤에 다시 보낼 수 있어요.');
        } else if (result.reason === 'cooldown') {
            showNotice('너무 빠르게 보낼 수 없어요.');
        }
    }

    // 입력창 포커스 또는 메시지 영역 클릭 시 위쪽으로 펼치기
    inputEl.addEventListener('focus', expand);
    messagesEl.addEventListener('click', () => {
        if (!isExpanded) {
            expand();
            inputEl.focus();
        }
    });

    collapseBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        collapse();
    });

    sendBtn.addEventListener('click', handleSubmit);

    // 한글 조합 중 Enter 중복 전송 방지
    inputEl.addEventListener('keydown', (e) => {
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key === 'Enter') {
            e.preventDefault();
            handleSubmit();
        }
    });

    // 채팅창 바깥 클릭 또는 ESC 시 접기
    const handleOutsidePointerDown = (e) => {
        if (isExpanded && !widget.contains(e.target)) {
            collapse();
        }
    };

    const handleKeyDown = (e) => {
        if (e.key === 'Escape' && isExpanded) {
            collapse();
        }
    };

    document.addEventListener('pointerdown', handleOutsidePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    function renderMessages(messages, resolveColorIndex) {
        const wasNearBottom =
            (messagesEl.scrollHeight - messagesEl.scrollTop - messagesEl.clientHeight) < 40;

        messagesEl.innerHTML = '';

        if (messages.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'chat-empty-hint';
            empty.textContent = '채팅을 입력해 친구들과 대화해보세요.';
            messagesEl.appendChild(empty);
            return;
        }

        let lastMsgIsMine = false;

        messages.forEach(msg => {
            const row = document.createElement('div');

            if (msg.type === 'system') {
                row.className = 'chat-line is-system';
                row.textContent = msg.text || '';
            } else {
                const isMe = msg.sender === myNickname;
                lastMsgIsMine = isMe;

                row.className = `chat-line${isMe ? ' is-me' : ''}`;

                const nameSpan = document.createElement('span');
                nameSpan.className = 'chat-sender';
                nameSpan.style.color = getPlayerColor(resolveColorIndex(msg));
                nameSpan.textContent = msg.sender || '';

                const textSpan = document.createElement('span');
                textSpan.className = 'chat-text';
                textSpan.textContent = msg.text || '';

                row.appendChild(nameSpan);
                row.appendChild(textSpan);
            }

            messagesEl.appendChild(row);
        });

        // 접혀 있거나, 맨 아래를 보고 있었거나, 내가 방금 보낸 경우에만 최신 줄로 스크롤
        if (!isExpanded || wasNearBottom || lastMsgIsMine) {
            scrollToBottom();
        }
    }

    function mountTo(slotId) {
        const slot = document.getElementById(slotId);
        if (!slot) return;
        slot.appendChild(widget);
        requestAnimationFrame(scrollToBottom);
    }

    function destroy() {
        if (noticeTimer) clearTimeout(noticeTimer);
        resizeObserver.disconnect();
        document.removeEventListener('pointerdown', handleOutsidePointerDown);
        document.removeEventListener('keydown', handleKeyDown);
        widget.remove();
    }

    return {
        renderMessages,
        mountTo,
        destroy
    };
}