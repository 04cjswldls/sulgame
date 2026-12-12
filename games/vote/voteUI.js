// games/vote/voteUI.js: 투표 게임 1~3단계 화면 및 결과 그래프 렌더링 전담
import { BALANCE_QUESTIONS, TARGET_QUESTIONS } from './voteQuestions.js';
import { DEFAULT_VOTE_SETTINGS } from './voteRules.js';

export function createVoteUI(myNickname) {
    const hostBar = document.getElementById('vote-host-bar');
    const timeLimitSelect = document.getElementById('vote-time-limit-select');
    const selectorRuleSelect = document.getElementById('vote-selector-rule-select');
    const pendingSettingsNote = document.getElementById('vote-pending-settings-note');

    const statusText = document.getElementById('vote-status-text');
    const timerBadge = document.getElementById('vote-timer-badge');

    const writingBox = document.getElementById('vote-phase-writing');
    const writerForm = document.getElementById('vote-writer-form');
    const waitingWriter = document.getElementById('vote-waiting-writer');
    const tabBalanceBtn = document.getElementById('tab-balance-btn');
    const tabTargetBtn = document.getElementById('tab-target-btn');
    const balanceInputs = document.getElementById('vote-balance-inputs');
    const targetInputs = document.getElementById('vote-target-inputs');
    const optionAInput = document.getElementById('balance-option-a');
    const optionBInput = document.getElementById('balance-option-b');
    const targetQuestionInput = document.getElementById('target-question-input');
    const editorGuide = document.getElementById('vote-editor-guide');
    const randomQuestionBtn = document.getElementById('random-question-btn');
    const passQuestionerBtn = document.getElementById('pass-questioner-btn');
    const startVotingBtn = document.getElementById('start-voting-btn');

    const votingBox = document.getElementById('vote-phase-voting');
    const questionDisplay = document.getElementById('vote-question-display');
    const optionsGrid = document.getElementById('vote-options-grid');
    const myStatus = document.getElementById('vote-my-status');

    const resultBox = document.getElementById('vote-phase-result');
    const resultQuestion = document.getElementById('vote-result-question');
    const resultHeadline = document.getElementById('vote-result-headline');
    const resultBody = document.getElementById('vote-result-body');
    const autoSleepNotice = document.getElementById('vote-autosleep-notice');
    const nextQuestionerArea = document.getElementById('vote-next-questioner-area');
    const nextRoundBtn = document.getElementById('vote-next-round-btn');

    let selectedMode = 'balance';
    let lastBalanceIdx = -1;
    let lastTargetIdx = -1;
    let lastWriterKey = '';
    let lastVotingRenderKey = '';
    let lastResultRenderKey = '';

    function applyModeTab(mode) {
        selectedMode = mode;
        tabBalanceBtn.classList.toggle('is-active', mode === 'balance');
        tabTargetBtn.classList.toggle('is-active', mode === 'target');
        balanceInputs.style.display = mode === 'balance' ? 'flex' : 'none';
        targetInputs.style.display = mode === 'target' ? 'flex' : 'none';
        if (editorGuide) {
            editorGuide.textContent = mode === 'balance'
                ? '선택지 A와 B를 입력하세요'
                : '지목할 질문을 입력하세요';
        }
    }

    function fillRandomQuestion() {
        if (selectedMode === 'balance') {
            let idx = Math.floor(Math.random() * BALANCE_QUESTIONS.length);
            if (BALANCE_QUESTIONS.length > 1 && idx === lastBalanceIdx) {
                idx = (idx + 1) % BALANCE_QUESTIONS.length;
            }
            lastBalanceIdx = idx;
            optionAInput.value = BALANCE_QUESTIONS[idx].a;
            optionBInput.value = BALANCE_QUESTIONS[idx].b;
        } else {
            let idx = Math.floor(Math.random() * TARGET_QUESTIONS.length);
            if (TARGET_QUESTIONS.length > 1 && idx === lastTargetIdx) {
                idx = (idx + 1) % TARGET_QUESTIONS.length;
            }
            lastTargetIdx = idx;
            targetQuestionInput.value = TARGET_QUESTIONS[idx];
        }
    }

    function readQuestionPayload() {
        if (selectedMode === 'balance') {
            const a = optionAInput.value.trim();
            const b = optionBInput.value.trim();
            if (!a || !b) {
                alert('선택지 A와 B를 모두 입력하거나 랜덤 질문을 눌러주세요!');
                return null;
            }
            return { mode: 'balance', question: { a, b } };
        }

        const text = targetQuestionInput.value.trim();
        if (!text) {
            alert('질문을 입력하거나 랜덤 질문을 눌러주세요!');
            return null;
        }
        return { mode: 'target', question: { text } };
    }

    function showPhase(phase) {
        writingBox.style.display = phase === 'writing' ? 'flex' : 'none';
        votingBox.style.display = phase === 'voting' ? 'flex' : 'none';
        resultBox.style.display = phase === 'result' ? 'flex' : 'none';
    }

    function renderHostBar({ gameData, amIHost, amISleeping }) {
        if (!amIHost || amISleeping || !gameData) {
            hostBar.style.display = 'none';
            return;
        }

        hostBar.style.display = 'flex';

        const settings = gameData.settings || DEFAULT_VOTE_SETTINGS;
        const active = gameData.activeSettings || settings;

        if (document.activeElement !== timeLimitSelect) {
            timeLimitSelect.value = String(settings.timeLimit);
        }
        if (document.activeElement !== selectorRuleSelect) {
            selectorRuleSelect.value = settings.selectorRule;
        }

        const isMidRound = gameData.phase !== 'writing';
        const isDifferent =
            Number(settings.timeLimit) !== Number(active.timeLimit) ||
            settings.selectorRule !== active.selectorRule;

        pendingSettingsNote.style.display = (isMidRound && isDifferent) ? 'inline' : 'none';
    }

    function renderWritingPhase({ gameData, awakePlayers, amISleeping }) {
        const questioner = gameData.questioner;
        const amIQuestioner = questioner === myNickname && !amISleeping;

        timerBadge.style.display = 'none';
        statusText.textContent = `📝 라운드 ${gameData.roundNumber} · 질문 출제 중`;

        if (amIQuestioner) {
            writerForm.style.display = 'flex';
            waitingWriter.style.display = 'none';
            passQuestionerBtn.disabled = awakePlayers.length <= 1;

            const writerKey = `${gameData.roundNumber}:${questioner}`;
            if (lastWriterKey !== writerKey) {
                lastWriterKey = writerKey;
                optionAInput.value = '';
                optionBInput.value = '';
                targetQuestionInput.value = '';
                applyModeTab('balance');
            }
        } else {
            writerForm.style.display = 'none';
            waitingWriter.style.display = 'block';
            waitingWriter.textContent = questioner
                ? `👀 ${questioner}님이 질문을 작성하고 있습니다...`
                : '출제자를 배정하는 중...';
        }
    }

    function renderVotingPhase({ gameData, currentPlayers, awakePlayers, votedAwakeCount, amISleeping, onCastVote }) {
        const votes = gameData.votes || {};
        const myVote = votes[myNickname];
        const mode = gameData.mode;
        const q = gameData.question || {};

        statusText.textContent = `🗳️ 라운드 ${gameData.roundNumber} · 투표 완료 ${votedAwakeCount} / ${awakePlayers.length}명`;
        questionDisplay.textContent = mode === 'balance'
            ? `⚖️ ${q.a}  VS  ${q.b}`
            : `🎯 ${q.text}`;

        const targetCandidates = (gameData.candidates || []).filter(name => currentPlayers[name]);
        const renderKey = `${gameData.roundNumber}|${mode}|${myVote || ''}|${amISleeping}|${targetCandidates.join(',')}`;

        if (lastVotingRenderKey !== renderKey) {
            lastVotingRenderKey = renderKey;
            optionsGrid.innerHTML = '';

            if (mode === 'balance') {
                const choices = [
                    { value: 'A', label: `🅰️ ${q.a}`, cls: 'is-balance-a' },
                    { value: 'B', label: `🅱️ ${q.b}`, cls: 'is-balance-b' }
                ];
                choices.forEach(item => {
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.className = `vote-choice-btn ${item.cls}`;
                    btn.textContent = item.label;
                    if (myVote === item.value) btn.classList.add('is-picked');
                    if (myVote !== undefined || amISleeping) btn.disabled = true;

                    btn.addEventListener('click', () => onCastVote(item.value));
                    optionsGrid.appendChild(btn);
                });
            } else {
                targetCandidates.forEach(candidateName => {
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.className = 'vote-choice-btn';
                    btn.textContent = candidateName;
                    if (myVote === candidateName) btn.classList.add('is-picked');
                    if (myVote !== undefined || amISleeping) btn.disabled = true;

                    btn.addEventListener('click', () => onCastVote(candidateName));
                    optionsGrid.appendChild(btn);
                });
            }
        }

        if (amISleeping) {
            myStatus.textContent = '💤 수면 중에는 투표에 참여할 수 없습니다.';
        } else if (myVote !== undefined) {
            myStatus.textContent = '✅ 투표 완료! 다른 참가자들을 기다리는 중...';
        } else {
            myStatus.textContent = '제한시간 내에 하나를 선택하세요! (미투표 시 수면방 이동)';
        }
    }

    function renderBalanceResultBody(res, q) {
        resultQuestion.textContent = `⚖️ ${q.a}  VS  ${q.b}`;
        const votersA = res.votersA || [];
        const votersB = res.votersB || [];
        const total = votersA.length + votersB.length;
        const pctA = total > 0 ? Math.round((votersA.length / total) * 100) : 0;
        const pctB = total > 0 ? Math.round((votersB.length / total) * 100) : 0;

        if (res.outcome === 'empty') {
            resultHeadline.classList.add('is-neutral');
            resultHeadline.textContent = '투표한 인원이 없습니다.';
        } else if (res.outcome === 'unanimous') {
            resultHeadline.classList.add('is-neutral');
            resultHeadline.textContent = '🎉 만장일치! 전원 같은 선택을 했습니다!';
        } else if (res.outcome === 'tie') {
            resultHeadline.classList.add('is-neutral');
            resultHeadline.textContent = `🤝 동점! (${votersA.length}표 vs ${votersB.length}표) — 마실지 말지는 알아서 결정!`;
        } else {
            const loserLabel = res.minorityChoice === 'A' ? q.a : q.b;
            const loserCount = res.minorityChoice === 'A' ? votersA.length : votersB.length;
            resultHeadline.textContent = `🍻 소수파 당첨! [${loserLabel}] (${loserCount}명)`;
        }

        const wrap = document.createElement('div');
        wrap.className = 'result-balance-wrap';

        const sides = [
            { key: 'A', title: `🅰️ ${q.a}`, voters: votersA, pct: pctA },
            { key: 'B', title: `🅱️ ${q.b}`, voters: votersB, pct: pctB }
        ];

        sides.forEach(side => {
            const card = document.createElement('div');
            card.className = 'result-balance-card';
            if (res.minorityChoice === side.key) card.classList.add('is-loser');

            const header = document.createElement('div');
            header.className = 'result-balance-header';

            const titleSpan = document.createElement('span');
            titleSpan.textContent = side.title;
            const countSpan = document.createElement('span');
            countSpan.textContent = `${side.voters.length}명 (${side.pct}%)`;
            header.appendChild(titleSpan);
            header.appendChild(countSpan);

            const track = document.createElement('div');
            track.className = 'result-bar-track';
            const fill = document.createElement('div');
            fill.className = 'result-bar-fill';
            fill.style.width = `${side.pct}%`;
            track.appendChild(fill);

            const chips = document.createElement('div');
            chips.className = 'result-voter-chips';
            if (side.voters.length === 0) {
                const empty = document.createElement('span');
                empty.className = 'result-empty-text';
                empty.textContent = '선택한 사람 없음';
                chips.appendChild(empty);
            } else {
                side.voters.forEach(voterName => {
                    const chip = document.createElement('span');
                    chip.className = 'result-voter-chip';
                    chip.textContent = voterName;
                    chips.appendChild(chip);
                });
            }

            card.appendChild(header);
            card.appendChild(track);
            card.appendChild(chips);
            wrap.appendChild(card);
        });

        resultBody.appendChild(wrap);
    }

    function renderTargetResultBody(res, q) {
        resultQuestion.textContent = `🎯 ${q.text}`;
        const winners = res.winners || [];
        const others = res.others || [];
        const totalVotes = res.totalVotes || 0;

        if (winners.length === 0 || res.maxVotes === 0) {
            resultHeadline.classList.add('is-neutral');
            resultHeadline.textContent = '투표한 인원이 없습니다.';
            return;
        }

        const rankTitle = winners.length > 1 ? '공동 1등 당첨!' : '최다 득표 1등 당첨!';
        resultHeadline.textContent = `🍻 ${rankTitle}`;

        const winnerBox = document.createElement('div');
        winnerBox.className = 'result-target-winner-box';

        const winnerTitle = document.createElement('div');
        winnerTitle.className = 'result-target-winner-title';
        winnerTitle.textContent = `👑 ${winners.join(', ')}`;

        const winnerVotes = document.createElement('div');
        winnerVotes.className = 'result-target-winner-votes';
        winnerVotes.textContent = `${res.maxVotes}표 획득! 시원하게 한 잔!`;

        winnerBox.appendChild(winnerTitle);
        winnerBox.appendChild(winnerVotes);
        resultBody.appendChild(winnerBox);

        const othersBox = document.createElement('div');
        othersBox.className = 'result-target-others';

        const othersTitle = document.createElement('div');
        othersTitle.className = 'result-target-others-title';
        othersTitle.textContent = '📊 다른 득표자 현황';
        othersBox.appendChild(othersTitle);

        if (others.length === 0) {
            const none = document.createElement('div');
            none.className = 'result-empty-text';
            none.textContent = '다른 득표자가 없습니다.';
            othersBox.appendChild(none);
        } else {
            others.forEach(item => {
                const row = document.createElement('div');
                row.className = 'result-target-row';

                const nameSpan = document.createElement('span');
                nameSpan.className = 'result-target-name';
                nameSpan.textContent = item.name;

                const track = document.createElement('div');
                track.className = 'result-bar-track result-target-track';
                const fill = document.createElement('div');
                fill.className = 'result-bar-fill';
                fill.style.width = totalVotes > 0 ? `${Math.round((item.count / totalVotes) * 100)}%` : '0%';
                track.appendChild(fill);

                const countSpan = document.createElement('span');
                countSpan.className = 'result-target-count';
                countSpan.textContent = `${item.count}표`;

                row.appendChild(nameSpan);
                row.appendChild(track);
                row.appendChild(countSpan);
                othersBox.appendChild(row);
            });
        }

        resultBody.appendChild(othersBox);
    }

    function renderResultPhase({ gameData, awakePlayers, amIHost, amISleeping }) {
        const res = gameData.result;
        const q = gameData.question || {};
        const activeRule = gameData.activeSettings?.selectorRule || 'winner';

        timerBadge.style.display = 'none';
        statusText.textContent = `🍻 라운드 ${gameData.roundNumber} · 결과 공개`;

        if (!res) return;

        const resultKey = `${gameData.roundNumber}:${res.mode}`;
        if (lastResultRenderKey !== resultKey) {
            lastResultRenderKey = resultKey;
            resultBody.innerHTML = '';
            resultHeadline.classList.remove('is-neutral');

            if (res.mode === 'balance') {
                renderBalanceResultBody(res, q);
            } else {
                renderTargetResultBody(res, q);
            }

            const slept = res.autoSleptPlayers || [];
            if (slept.length > 0) {
                autoSleepNotice.style.display = 'block';
                autoSleepNotice.textContent = `💤 제한시간 내 미투표로 수면방 이동: ${slept.join(', ')}`;
            } else {
                autoSleepNotice.style.display = 'none';
            }
        }

        const prevSelected = document.getElementById('vote-next-questioner-select')?.value || null;
        nextQuestionerArea.innerHTML = '';

        if (activeRule === 'host') {
            if (amIHost && !amISleeping) {
                const label = document.createElement('span');
                label.textContent = '다음 출제자:';
                const select = document.createElement('select');
                select.id = 'vote-next-questioner-select';

                awakePlayers.forEach(name => {
                    const opt = document.createElement('option');
                    opt.value = name;
                    opt.textContent = name;
                    select.appendChild(opt);
                });

                if (prevSelected && awakePlayers.includes(prevSelected)) {
                    select.value = prevSelected;
                } else if (res.suggestedNextQuestioner && awakePlayers.includes(res.suggestedNextQuestioner)) {
                    select.value = res.suggestedNextQuestioner;
                }

                nextQuestionerArea.appendChild(label);
                nextQuestionerArea.appendChild(select);
            } else {
                const span = document.createElement('span');
                span.textContent = '👀 방장이 다음 출제자를 선택하는 중...';
                nextQuestionerArea.appendChild(span);
            }
        } else {
            const nextName = (res.suggestedNextQuestioner && awakePlayers.includes(res.suggestedNextQuestioner))
                ? res.suggestedNextQuestioner
                : (awakePlayers[0] || '없음');
            const span = document.createElement('span');
            span.appendChild(document.createTextNode('다음 출제자: '));
            const strong = document.createElement('strong');
            strong.textContent = nextName;
            span.appendChild(strong);
            nextQuestionerArea.appendChild(span);
        }

        nextRoundBtn.style.display = (amIHost && !amISleeping) ? 'inline-block' : 'none';
        nextRoundBtn.disabled = awakePlayers.length === 0;
    }

    function hideTimer() {
        timerBadge.style.display = 'none';
    }

    function renderTimer(remainSec) {
        timerBadge.style.display = 'inline-block';
        timerBadge.textContent = `⏳ ${remainSec}초`;
        timerBadge.classList.toggle('is-urgent', remainSec <= 5);
    }

    function getSelectedNextQuestioner() {
        return document.getElementById('vote-next-questioner-select')?.value || null;
    }

    return {
        elements: {
            timeLimitSelect,
            selectorRuleSelect,
            tabBalanceBtn,
            tabTargetBtn,
            randomQuestionBtn,
            passQuestionerBtn,
            startVotingBtn,
            nextRoundBtn
        },
        applyModeTab,
        fillRandomQuestion,
        readQuestionPayload,
        showPhase,
        renderHostBar,
        renderWritingPhase,
        renderVotingPhase,
        renderResultPhase,
        hideTimer,
        renderTimer,
        getSelectedNextQuestioner
    };
}