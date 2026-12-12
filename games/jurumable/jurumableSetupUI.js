// games/jurumable/jurumableSetupUI.js: 1단계 IFboard 좌/우 카드 세팅 + 판 크기 프리셋 UI 전담
import {
    BOARD_PRESETS,
    DEFAULT_PRESET_ID,
    getBoardPreset,
    createDefaultDeck,
    getTotalTiles,
    hasPotAddInDeck,
    getTotalSelectedTileCount
} from './jurumableBoard.js';

export function createJurumableSetupUI({ getAwakeCount, onStartGame }) {
    const setupHost = document.getElementById('juru-setup-host');
    const setupWaiting = document.getElementById('juru-setup-waiting');
    const lapButtons = document.querySelectorAll('.juru-lap-btn');
    const sizeGroup = document.getElementById('juru-size-group');
    const resetBtn = document.getElementById('juru-reset-btn');
    const activeZone = document.getElementById('juru-active-zone');
    const poolZone = document.getElementById('juru-pool-zone');
    const activeCardsEl = document.getElementById('juru-active-cards');
    const poolCardsEl = document.getElementById('juru-pool-cards');
    const openCustomBtn = document.getElementById('juru-open-custom-btn');
    const customForm = document.getElementById('juru-custom-form');
    const customTitleInput = document.getElementById('juru-custom-title');
    const customDescInput = document.getElementById('juru-custom-desc');
    const customCancelBtn = document.getElementById('juru-custom-cancel-btn');
    const customAddBtn = document.getElementById('juru-custom-add-btn');
    const countPill = document.getElementById('juru-count-pill');
    const startBtn = document.getElementById('juru-start-btn');
    const softToast = document.getElementById('juru-soft-toast');

    let selectedPresetId = DEFAULT_PRESET_ID;
    let draftLaps = 2;
    let draftDeck = createDefaultDeck(DEFAULT_PRESET_ID);
    let isDeckCustomized = false;
    let draggingCardId = null;
    let lastSetupGameId = 0;

    function getCurrentPreset() {
        return getBoardPreset(selectedPresetId);
    }

    function getMaxTilesLimit() {
        const preset = getCurrentPreset();
        return getTotalTiles(preset.cols, preset.rows);
    }

    // BOARD_PRESETS 기반으로 크기 프리셋 버튼 동적 생성 (추후 4번째 프리셋 추가 시 자동 반영)
    function renderSizeButtons() {
        if (!sizeGroup) return;
        sizeGroup.innerHTML = '';

        const label = document.createElement('span');
        label.className = 'juru-lap-label';
        label.textContent = '판 크기:';
        sizeGroup.appendChild(label);

        BOARD_PRESETS.forEach(preset => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `juru-size-btn${preset.id === selectedPresetId ? ' is-active' : ''}`;
            btn.dataset.presetId = preset.id;
            btn.textContent = preset.label;

            btn.addEventListener('click', () => {
                if (selectedPresetId === preset.id) return;
                selectedPresetId = preset.id;

                // 기본 상태면 새 크기의 기본 덱 자동 적용, 세팅을 건드렸다면 제한만 변경
                if (!isDeckCustomized) {
                    draftDeck = createDefaultDeck(selectedPresetId);
                }

                renderSizeButtons();
                renderIFBoardSetup();
            });

            sizeGroup.appendChild(btn);
        });
    }

    function moveCardToActive(cardId) {
        const card = draftDeck.find(c => c.id === cardId);
        if (!card || card.count > 0) return;
        card.count = 1;
        isDeckCustomized = true;
        renderIFBoardSetup();
    }

    function moveCardToPool(cardId) {
        const card = draftDeck.find(c => c.id === cardId);
        if (!card || card.count === 0) return;
        card.count = 0;
        isDeckCustomized = true;
        renderIFBoardSetup();
    }

    function adjustCardCount(cardId, delta) {
        const card = draftDeck.find(c => c.id === cardId);
        if (!card) return;
        const nextCount = Math.max(0, Number(card.count || 0) + delta);
        if (nextCount === card.count) return;
        card.count = nextCount;
        isDeckCustomized = true;
        renderIFBoardSetup();
    }

    function deleteCustomCard(cardId) {
        draftDeck = draftDeck.filter(c => c.id !== cardId);
        isDeckCustomized = true;
        renderIFBoardSetup();
    }

    function createFixedCardElement(title, badgeText) {
        const cardEl = document.createElement('div');
        cardEl.className = 'juru-setup-card is-fixed';

        const titleEl = document.createElement('div');
        titleEl.className = 'juru-card-title';
        titleEl.textContent = title;

        const badgeEl = document.createElement('span');
        badgeEl.className = 'juru-card-badge is-corner';
        badgeEl.textContent = badgeText;

        cardEl.appendChild(titleEl);
        cardEl.appendChild(badgeEl);
        return cardEl;
    }

    function createDraggableCardElement(card, inActiveZone) {
        const cardEl = document.createElement('div');
        cardEl.className = 'juru-setup-card';
        cardEl.draggable = true;
        cardEl.title = card.desc || card.title;

        cardEl.addEventListener('dragstart', (e) => {
            draggingCardId = card.id;
            cardEl.classList.add('is-dragging');
            if (e.dataTransfer) {
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', card.id);
            }
        });

        cardEl.addEventListener('dragend', () => {
            draggingCardId = null;
            cardEl.classList.remove('is-dragging');
            activeZone.classList.remove('is-drag-over');
            poolZone.classList.remove('is-drag-over');
        });

        cardEl.addEventListener('click', () => {
            if (inActiveZone) {
                moveCardToPool(card.id);
            } else {
                moveCardToActive(card.id);
            }
        });

        if (card.isCustom) {
            const delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'juru-card-del-btn';
            delBtn.title = '커스텀 카드 삭제';
            delBtn.textContent = '✕';
            delBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                deleteCustomCard(card.id);
            });
            cardEl.appendChild(delBtn);
        }

        const titleEl = document.createElement('div');
        titleEl.className = 'juru-card-title';
        titleEl.textContent = card.title;
        cardEl.appendChild(titleEl);

        if (card.cornerPriority) {
            const badge = document.createElement('span');
            badge.className = 'juru-card-badge is-corner';
            badge.textContent = '모서리 우선';
            cardEl.appendChild(badge);
        } else if (card.type === 'pot_add') {
            const badge = document.createElement('span');
            badge.className = 'juru-card-badge is-corner';
            badge.textContent = '적립원샷 짝꿍';
            cardEl.appendChild(badge);
        } else if (card.isCustom) {
            const badge = document.createElement('span');
            badge.className = 'juru-card-badge is-custom';
            badge.textContent = '직접 추가';
            cardEl.appendChild(badge);
        }

        if (inActiveZone) {
            const qtyRow = document.createElement('div');
            qtyRow.className = 'juru-qty-row';
            qtyRow.addEventListener('click', (e) => e.stopPropagation());

            const minusBtn = document.createElement('button');
            minusBtn.type = 'button';
            minusBtn.className = 'juru-qty-btn';
            minusBtn.textContent = '-';
            minusBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                adjustCardCount(card.id, -1);
            });

            const valSpan = document.createElement('span');
            valSpan.className = 'juru-qty-val';
            valSpan.textContent = `${card.count}칸`;

            const plusBtn = document.createElement('button');
            plusBtn.type = 'button';
            plusBtn.className = 'juru-qty-btn';
            plusBtn.textContent = '+';
            plusBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                adjustCardCount(card.id, 1);
            });

            qtyRow.appendChild(minusBtn);
            qtyRow.appendChild(valSpan);
            qtyRow.appendChild(plusBtn);
            cardEl.appendChild(qtyRow);
        }

        return cardEl;
    }

    function renderIFBoardSetup() {
        const awakeCount = getAwakeCount();
        const maxTilesLimit = getMaxTilesLimit();

        activeCardsEl.innerHTML = '';
        poolCardsEl.innerHTML = '';

        activeCardsEl.appendChild(createFixedCardElement('🚩 출발', '1칸 고정 · 모서리'));

        if (hasPotAddInDeck(draftDeck)) {
            activeCardsEl.appendChild(createFixedCardElement('💣 적립 원샷', '1칸 고정 · 자동'));
        }

        let poolCount = 0;
        draftDeck.forEach(card => {
            if (card.count > 0) {
                activeCardsEl.appendChild(createDraggableCardElement(card, true));
            } else {
                poolCardsEl.appendChild(createDraggableCardElement(card, false));
                poolCount++;
            }
        });

        if (poolCount === 0) {
            const emptyHint = document.createElement('div');
            emptyHint.className = 'juru-empty-hint';
            emptyHint.textContent = '모든 카드가 보드판에 들어갔습니다.\n왼쪽 카드를 여기로 끌어 제외할 수 있습니다.';
            poolCardsEl.appendChild(emptyHint);
        }

        const usedCount = getTotalSelectedTileCount(draftDeck);
        countPill.classList.remove('is-exact', 'is-under', 'is-over');
        if (softToast) softToast.classList.remove('is-over');

        if (usedCount > maxTilesLimit) {
            const overCount = usedCount - maxTilesLimit;
            countPill.classList.add('is-over');
            countPill.textContent = `${usedCount} / ${maxTilesLimit}칸 (초과!)`;
            startBtn.disabled = true;

            if (softToast) {
                softToast.classList.add('is-over');
                softToast.textContent = `⚠️ ${overCount}칸 초과! 카드를 줄여주세요.`;
                softToast.style.display = 'inline-flex';
            }
        } else if (usedCount < maxTilesLimit) {
            const remainCount = maxTilesLimit - usedCount;
            countPill.classList.add('is-under');
            countPill.textContent = `${usedCount} / ${maxTilesLimit}칸`;
            startBtn.disabled = awakeCount === 0;

            if (softToast) {
                softToast.textContent = `💡 부족한 ${remainCount}칸은 시작 시 자동으로 채워집니다.`;
                softToast.style.display = 'inline-flex';
            }
        } else {
            countPill.classList.add('is-exact');
            countPill.textContent = `${usedCount} / ${maxTilesLimit}칸`;
            startBtn.disabled = awakeCount === 0;

            if (softToast) {
                softToast.style.display = 'none';
            }
        }
    }

    function render({ gameData, amIHost, amISleeping }) {
        if (gameData.gameId !== lastSetupGameId) {
            lastSetupGameId = gameData.gameId;
            selectedPresetId = gameData.presetId || DEFAULT_PRESET_ID;
            draftLaps = Number(gameData.targetLaps ?? 2);
            draftDeck = createDefaultDeck(selectedPresetId);
            isDeckCustomized = false;
            if (customForm) customForm.style.display = 'none';
        }

        if (amIHost && !amISleeping) {
            setupHost.style.display = 'flex';
            setupWaiting.style.display = 'none';

            lapButtons.forEach(btn => {
                btn.classList.toggle('is-active', Number(btn.dataset.laps) === draftLaps);
            });

            renderSizeButtons();
            renderIFBoardSetup();
        } else {
            setupHost.style.display = 'none';
            setupWaiting.style.display = 'flex';
        }
    }

    function bindDropZone(zoneEl, onDropCard) {
        zoneEl.addEventListener('dragover', (e) => {
            e.preventDefault();
            zoneEl.classList.add('is-drag-over');
        });
        zoneEl.addEventListener('dragleave', (e) => {
            if (!zoneEl.contains(e.relatedTarget)) {
                zoneEl.classList.remove('is-drag-over');
            }
        });
        zoneEl.addEventListener('drop', (e) => {
            e.preventDefault();
            zoneEl.classList.remove('is-drag-over');
            const cardId = draggingCardId || e.dataTransfer?.getData('text/plain');
            if (cardId) onDropCard(cardId);
        });
    }

    bindDropZone(activeZone, moveCardToActive);
    bindDropZone(poolZone, moveCardToPool);

    lapButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            draftLaps = Number(btn.dataset.laps);
            lapButtons.forEach(b => b.classList.toggle('is-active', Number(b.dataset.laps) === draftLaps));
        });
    });

    if (resetBtn) {
        resetBtn.addEventListener('click', () => {
            draftDeck = createDefaultDeck(selectedPresetId);
            isDeckCustomized = false;
            renderIFBoardSetup();
        });
    }

    if (openCustomBtn) {
        openCustomBtn.addEventListener('click', () => {
            const isOpen = customForm.style.display === 'flex';
            customForm.style.display = isOpen ? 'none' : 'flex';
            if (!isOpen) {
                customTitleInput.value = '';
                customDescInput.value = '';
                customTitleInput.focus();
            }
        });
    }

    if (customCancelBtn) {
        customCancelBtn.addEventListener('click', () => {
            customForm.style.display = 'none';
        });
    }

    if (customAddBtn) {
        customAddBtn.addEventListener('click', () => {
            const title = customTitleInput.value.trim();
            const desc = customDescInput.value.trim();
            if (!title) {
                alert('칸 이름을 입력해주세요!');
                customTitleInput.focus();
                return;
            }
            draftDeck.push({
                id: `custom_${Date.now()}`,
                title,
                desc: desc || title,
                type: 'normal',
                defaultCount: 1,
                count: 0,
                cornerPriority: false,
                isCustom: true
            });
            isDeckCustomized = true;
            customForm.style.display = 'none';
            renderIFBoardSetup();
        });
    }

    if (startBtn) {
        startBtn.addEventListener('click', () => {
            const preset = getCurrentPreset();
            if (getTotalSelectedTileCount(draftDeck) > getMaxTilesLimit()) return;
            onStartGame({
                draftDeck,
                draftLaps,
                cols: preset.cols,
                rows: preset.rows,
                presetId: preset.id
            });
        });
    }

    return { render };
}