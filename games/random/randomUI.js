// games/random/randomUI.js: 랜덤 뽑기 화면 렌더링 및 야바위 카드 애니메이션 전담
import { canUserShuffle } from './randomRules.js';

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

export function createRandomUI({ myNickname, isPrankMode, onCardClick }) {
    const prankBanner = document.getElementById('random-prank-banner');
    const statusBar = document.getElementById('random-status-bar');
    const cardGrid = document.getElementById('yabawi-card-grid');
    const excludeCheckbox = document.getElementById('exclude-last-winner-checkbox');
    const shuffleBtn = document.getElementById('random-shuffle-btn');
    const historyBox = document.getElementById('random-history-box');
    const historyList = document.getElementById('random-history-list');

    let isAnimating = false;
    let animationToken = 0;

    if (historyBox) historyBox.style.display = 'block';

    function createCardSlot(name, index, { faceDown = false, isWinner = false } = {}) {
        const slot = document.createElement('div');
        slot.className = 'yabawi-card-slot';
        if (isWinner) slot.classList.add('is-winner');
        slot.dataset.index = String(index);
        slot.dataset.name = name;

        const inner = document.createElement('div');
        inner.className = `yabawi-card-inner${faceDown ? ' is-face-down' : ''}`;

        const front = document.createElement('div');
        front.className = 'card-face card-front';
        front.textContent = name;

        const back = document.createElement('div');
        back.className = 'card-face card-back';

        const iconSpan = document.createElement('span');
        iconSpan.className = 'card-back-icon';
        iconSpan.textContent = '🍻';

        const xrayLabel = document.createElement('div');
        xrayLabel.className = 'xray-label';
        const xrayTitle = document.createElement('span');
        xrayTitle.textContent = '👑 방장';
        const xrayName = document.createElement('span');
        xrayName.textContent = name;
        xrayLabel.appendChild(xrayTitle);
        xrayLabel.appendChild(xrayName);

        back.appendChild(iconSpan);
        back.appendChild(xrayLabel);

        inner.appendChild(front);
        inner.appendChild(back);
        slot.appendChild(inner);

        slot.addEventListener('click', () => onCardClick(index));
        return slot;
    }

    function cancelAnimations() {
        animationToken++;
        isAnimating = false;
    }

    function resetSlotTransforms() {
        cardGrid.querySelectorAll('.yabawi-card-slot').forEach(slot => {
            slot.style.transition = '';
            slot.style.transform = '';
            slot.style.zIndex = '';
        });
    }

    function hasMatchingRenderedDeck(deck) {
        const slots = Array.from(cardGrid.querySelectorAll('.yabawi-card-slot'));
        if (slots.length !== deck.length) return false;
        return deck.every((name, idx) => slots[idx].dataset.name === name);
    }

    // 애니메이션 없이 최종 상태로 깔끔하게 카드 배치
    function renderStaticDeck(deck, { faceDown = false, winnerIndex = null } = {}) {
        cardGrid.innerHTML = '';
        deck.forEach((name, idx) => {
            const slot = createCardSlot(name, idx, {
                faceDown,
                isWinner: winnerIndex === idx
            });
            cardGrid.appendChild(slot);
        });
    }

    function renderHistoryList(history) {
        if (!historyList) return;
        historyList.innerHTML = '';

        if (!Array.isArray(history) || history.length === 0) {
            const li = document.createElement('li');
            li.className = 'random-history-empty';
            li.textContent = '아직 기록이 없습니다.';
            historyList.appendChild(li);
            return;
        }

        history.forEach(name => {
            const li = document.createElement('li');
            li.textContent = name;
            historyList.appendChild(li);
        });
    }

    function updateControlsAndOverlay({ gameData, hostName, amIHost, amISleeping, effectivePicker }) {
        if (!gameData) return;
        const phase = gameData.phase;

        // 몰카 안내 배너: 몰카 모드 && 일반 참가자에게만 표시
        if (prankBanner) {
            prankBanner.style.display = (isPrankMode && !amIHost) ? 'block' : 'none';
        }

        // 직전 당첨자 제외 체크박스 (방장 전용 유지)
        if (excludeCheckbox) {
            excludeCheckbox.checked = Boolean(gameData.excludeLastWinner);
            excludeCheckbox.disabled = !amIHost || phase === 'picking' || isAnimating;
        }

        // 카드 클릭 가능 표시 및 방장 카드 투시(xray-peek)
        const slots = cardGrid.querySelectorAll('.yabawi-card-slot');
        const canPickNow = !isAnimating && phase === 'picking' && effectivePicker === myNickname && !amISleeping;

        slots.forEach(slot => {
            slot.classList.toggle('is-clickable', canPickNow);

            const back = slot.querySelector('.card-back');
            if (back) {
                const shouldPeek =
                    isPrankMode &&
                    !amIHost &&
                    !isAnimating &&
                    phase === 'picking' &&
                    slot.dataset.name === hostName;
                back.classList.toggle('xray-peek', shouldPeek);
            }
        });

        // 상단 상태 문구
        statusBar.classList.remove('is-my-penalty');
        if (isAnimating && phase === 'picking') {
            statusBar.textContent = '🃏 카드를 열심히 섞는 중...';
        } else if (phase === 'idle') {
            statusBar.textContent = amIHost
                ? '아래 [카드 섞기] 버튼을 눌러 시작하세요!'
                : '카드를 섞기를 기다리는 중...';
        } else if (phase === 'picking') {
            statusBar.textContent = effectivePicker === myNickname
                ? '👆 내 차례! 카드를 한 장 골라주세요!'
                : `👀 ${effectivePicker}님이 카드를 고르는 중...`;
        } else if (phase === 'revealed') {
            const winner = gameData.winner;
            if (winner === myNickname) {
                statusBar.classList.add('is-my-penalty');
                statusBar.textContent = `🍻 ${winner}님 당첨! 너 마셔!`;
            } else {
                statusBar.textContent = `🍻 ${winner}님 당첨!`;
            }
        }

        // 카드 섞기 버튼 권한 (idle: 방장 / revealed: 직전 당첨자, 수면·퇴장 시 방장)
        const canShuffle = canUserShuffle({
            phase,
            amIHost,
            amISleeping,
            effectivePicker,
            myNickname,
            isAnimating
        });

        shuffleBtn.textContent = phase === 'idle' ? '카드 섞기' : '다시 섞기';
        shuffleBtn.disabled = !canShuffle;
        shuffleBtn.style.display = phase === 'picking' ? 'none' : 'inline-block';
    }

    // 뒤집기 -> 중앙 덱 모이기 -> 흔들어 섞기 -> 새 순서로 뒷면 펼치기
    async function playShuffleAnimation(newDeck, onControlRefresh) {
        const myToken = ++animationToken;

        // 백그라운드 탭에서는 연출을 생략하고 뒷면 펼침 상태로 즉시 렌더링
        if (document.hidden) {
            isAnimating = false;
            renderStaticDeck(newDeck, { faceDown: true });
            onControlRefresh();
            return;
        }

        isAnimating = true;
        onControlRefresh();

        const existingSlots = Array.from(cardGrid.querySelectorAll('.yabawi-card-slot'));
        resetSlotTransforms();

        if (existingSlots.length > 0) {
            // 1단계: 뒷면으로 뒤집기
            existingSlots.forEach(slot => {
                slot.classList.remove('is-winner', 'is-clickable');
                slot.querySelector('.yabawi-card-inner')?.classList.add('is-face-down');
                slot.querySelector('.card-back')?.classList.remove('xray-peek');
            });
            await sleep(450);
            if (myToken !== animationToken) return;

            // 2단계: 화면 중앙 한 점으로 모으기
            const gridRect = cardGrid.getBoundingClientRect();
            const centerX = gridRect.left + gridRect.width / 2;
            const centerY = gridRect.top + gridRect.height / 2;

            const offsets = existingSlots.map((slot, idx) => {
                const rect = slot.getBoundingClientRect();
                const dx = centerX - (rect.left + rect.width / 2);
                const dy = centerY - (rect.top + rect.height / 2);
                slot.style.zIndex = String(idx + 1);
                slot.style.transform = `translate(${dx}px, ${dy}px)`;
                return { slot, dx, dy };
            });
            await sleep(480);
            if (myToken !== animationToken) return;

            // 3단계: 좌우로 흔들어 섞기
            for (let step = 0; step < 2; step++) {
                offsets.forEach(({ slot, dx, dy }, idx) => {
                    const shift = idx % 2 === 0 ? -34 : 34;
                    slot.style.transition = 'transform 0.14s ease';
                    slot.style.transform = `translate(${dx + shift}px, ${dy}px) rotate(${idx % 2 === 0 ? -6 : 6}deg)`;
                });
                await sleep(160);
                if (myToken !== animationToken) return;

                offsets.forEach(({ slot, dx, dy }) => {
                    slot.style.transform = `translate(${dx}px, ${dy}px) rotate(0deg)`;
                });
                await sleep(160);
                if (myToken !== animationToken) return;
            }
        }

        // 4단계: 새 순서의 카드들을 중앙에 쌓아둔 뒤 펼치기
        renderStaticDeck(newDeck, { faceDown: true });
        const newSlots = Array.from(cardGrid.querySelectorAll('.yabawi-card-slot'));

        const newGridRect = cardGrid.getBoundingClientRect();
        const newCenterX = newGridRect.left + newGridRect.width / 2;
        const newCenterY = newGridRect.top + newGridRect.height / 2;

        newSlots.forEach((slot, idx) => {
            const rect = slot.getBoundingClientRect();
            const dx = newCenterX - (rect.left + rect.width / 2);
            const dy = newCenterY - (rect.top + rect.height / 2);
            slot.style.transition = 'none';
            slot.style.zIndex = String(idx + 1);
            slot.style.transform = `translate(${dx}px, ${dy}px)`;
        });

        void cardGrid.offsetWidth;

        newSlots.forEach(slot => {
            slot.style.transition = '';
            slot.style.transform = 'translate(0, 0)';
        });

        await sleep(500);
        if (myToken !== animationToken) return;

        resetSlotTransforms();
        isAnimating = false;
        onControlRefresh();
    }

    // 고른 카드 먼저 공개 -> 1초 뒤 나머지 카드 공개
    async function playRevealAnimation(deck, pickedIndex, onControlRefresh) {
        const myToken = ++animationToken;

        // 백그라운드 탭이면 즉시 전체 앞면 공개
        if (document.hidden) {
            isAnimating = false;
            renderStaticDeck(deck, { faceDown: false, winnerIndex: pickedIndex });
            onControlRefresh();
            return;
        }

        // 직전 섞기 연출이 도중에 끊겼거나 덱이 다르면 깔끔한 뒷면 상태로 먼저 재정렬
        if (!hasMatchingRenderedDeck(deck)) {
            renderStaticDeck(deck, { faceDown: true });
        } else {
            resetSlotTransforms();
        }

        isAnimating = true;
        onControlRefresh();

        const slots = Array.from(cardGrid.querySelectorAll('.yabawi-card-slot'));
        const pickedSlot = slots[pickedIndex];

        if (pickedSlot) {
            pickedSlot.classList.add('is-winner');
            pickedSlot.querySelector('.card-back')?.classList.remove('xray-peek');
            pickedSlot.querySelector('.yabawi-card-inner')?.classList.remove('is-face-down');
        }

        await sleep(1000);
        if (myToken !== animationToken) return;

        slots.forEach((slot, idx) => {
            if (idx !== pickedIndex) {
                slot.querySelector('.card-back')?.classList.remove('xray-peek');
                slot.querySelector('.yabawi-card-inner')?.classList.remove('is-face-down');
            }
        });

        await sleep(450);
        if (myToken !== animationToken) return;

        isAnimating = false;
        onControlRefresh();
    }

    function hideHistoryBox() {
        if (historyBox) historyBox.style.display = 'none';
    }

    return {
        elements: { excludeCheckbox, shuffleBtn },
        isAnimating: () => isAnimating,
        cancelAnimations,
        renderStaticDeck,
        renderHistoryList,
        updateControlsAndOverlay,
        playShuffleAnimation,
        playRevealAnimation,
        hideHistoryBox
    };
}