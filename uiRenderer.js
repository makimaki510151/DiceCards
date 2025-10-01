// uiRenderer.js (画面描画とUIイベント処理)

import { gameData, useCard } from './gameCore.js';
import { getCardData, renderCardHTML } from './cards.js';
import { getGameState } from './deckManager.js';
import { showScreen } from './main.js';

// --- DOM要素の取得 ---
const $scoreInfo = document.getElementById('current-score');
const $highScore = document.getElementById('high-score');
const $handArea = document.getElementById('hand-area');
const $diceFormulaArea = document.getElementById('dice-formula-area');
// 👈 ゲーム終了オーバーレイの要素を取得
const $gameEndOverlay = document.getElementById('game-end-overlay');
const $finalScore = document.getElementById('overlay-final-score');
const $finalHighScore = document.getElementById('overlay-final-high-score');
const $finalFormula = document.getElementById('overlay-final-formula');

let currentSelectedCardData = null; // { handIndex: number, cardId: string, targetType: string, cardElement: Element }
let diceAnimationInterval = null;


// --- ダイス目の描画ヘルパー関数 ---

/**
 * ダイス目を点（pips）で描画するHTMLコンテンツを生成
 * @param {number} value - ダイスの値 (0-9)
 * @param {boolean} finalized - 最終値か否か。0の場合は'?'、1-9はpips表示。
 * @returns {string} - ダイス目のHTML
 */
function renderDiePips(value, finalized) {
    // 👈 ローリング中は renderRandomDiePips が処理するため、ここでは確定値/初期値のみ処理
    if (!finalized && gameData.phase !== 'RESULT') return '<span>?</span>';
    if (value === 0 && finalized) return '<span>0</span>';

    // 1-9のダイス目の点（pips）を描画。
    const pipCount = value;

    let html = `<div class="die-pips die-value-${pipCount}">`;
    // 1-9のダイス目のクラスを付けてCSSで制御
    // クラス名で何個の点が必要かをCSSに伝える
    for (let i = 0; i < pipCount; i++) {
        html += `<span class="pip"></span>`;
    }
    html += `</div>`;

    return html;
}

/**
 * (NEW) ローリング中にランダムなダイス目（点）のHTMLを生成
 * @returns {string} - ランダムなダイス目のHTML
 */
function renderRandomDiePips() {
    const randomValue = Math.floor(Math.random() * 9) + 1; // 1-9のランダムな値

    let html = `<div class="die-pips die-value-${randomValue}">`;
    for (let i = 0; i < randomValue; i++) {
        html += `<span class="pip"></span>`;
    }
    html += `</div>`;

    return html;
}


// --- 描画関数 ---

/** 全体の表示を更新 */
export function updateDisplay() {
    const gameState = getGameState();
    $scoreInfo.textContent = gameData.currentScore;
    $highScore.textContent = gameState.highScore;
}

/**
 * 手札（使用可能カード）を描画
 * @param {Array<object>} deck - 現在のデッキ (idとusedフラグを持つ)
 */
export function renderHand(deck) {
    // (変更なし)
    $handArea.innerHTML = '';

    deck.forEach((cardEntry, index) => {
        if (cardEntry.used) {
            return;
        }

        const card = getCardData(cardEntry.id);
        const cardElement = document.createElement('div');
        cardElement.innerHTML = renderCardHTML(card, index, 'hand');

        const $cardItem = cardElement.firstElementChild;

        $cardItem.addEventListener('click', () => selectCardToUse(index, cardEntry.id, card, $cardItem));


        $handArea.appendChild($cardItem);
    });
}

/**
 * ダイスと計算式をレンダリング
 * @param {object} data - gameData
 * @param {boolean} [isStopping=false] - 停止プロセス中かどうか (finalizeRollAndCalculateから呼ばれる)
 */
export function renderDiceFormula(data, isStopping = false) {

    // 👈 アニメーションのクリアは最初に
    if (isStopping && diceAnimationInterval) {
        clearInterval(diceAnimationInterval);
        diceAnimationInterval = null;
    }

    $diceFormulaArea.innerHTML = '';


    // ターゲットのハイライトを解除
    document.querySelectorAll('.dice-slot, .operator-slot').forEach(el => {
        el.classList.remove('selected-target');
        // 👈 グループ化のクラスも解除
        el.classList.remove('group-start', 'group-end');
    });

    // 👈 CARD_USE フェーズでもローリングを開始したいので、フラグを調整
    const isRollingOrCardUse = data.phase === 'ROLLING' || data.phase === 'CARD_USE';

    for (let i = 0; i < data.dice.length; i++) {
        // 1. ダイススロット (D1, D2, ...)
        const $diceSlot = document.createElement('div');
        $diceSlot.classList.add('dice-slot');
        $diceSlot.dataset.slotType = 'die';
        $diceSlot.dataset.index = i;
        
        // 🌟 グループ化のクラスを追加 (変更点)
        // D[i] O[i] D[i+1] の形式で括弧を付けるため、グループのstartはD[i]、endはD[i+1]
        const isStart = data.groupingRanges.some(g => g.start === i);
        const isEnd = data.groupingRanges.some(g => g.end === i);
        
        if (isStart) $diceSlot.classList.add('group-start');
        if (isEnd) $diceSlot.classList.add('group-end');
        // -------------------------

        if (data.phase === 'RESULT') {
            // 確定値（点）を表示
            $diceSlot.innerHTML = renderDiePips(data.dice[i].finalValue, true);
            $diceSlot.classList.remove('rolling');
            $diceSlot.removeEventListener('click', handleTargetSelection);
        } else {
            // カード使用フェーズ/ロール準備中/ローリング中

            if (isRollingOrCardUse) {
                // 👈 CARD_USE フェーズでもローリングアニメーション用のクラスを追加
                $diceSlot.classList.add('rolling');
                // 初期は空にして、setIntervalでランダムな目を設定
                $diceSlot.innerHTML = '';
            } else {
                // 初期化時など、未確定の'?'を表示 (resetGame時に走る)
                $diceSlot.innerHTML = renderDiePips(0, false);
            }

            // クリックハンドラはカード使用フェーズでのみ有効
            if (data.phase === 'CARD_USE') {
                $diceSlot.addEventListener('click', handleTargetSelection);
            }
        }

        $diceFormulaArea.appendChild($diceSlot);

        // 2. オペレータースロット (O1, O2, ...)
        if (i < data.operators.length) {
            const $operatorSlot = document.createElement('div');
            $operatorSlot.classList.add('operator-slot');
            $operatorSlot.dataset.slotType = 'operator';
            $operatorSlot.dataset.index = i;
            $operatorSlot.textContent = data.operators[i].op;

            if (data.phase === 'CARD_USE') {
                $operatorSlot.addEventListener('click', handleTargetSelection);
            } else {
                $operatorSlot.removeEventListener('click', handleTargetSelection);
            }

            $diceFormulaArea.appendChild($operatorSlot);
        }
    }

    // 👈 CARD_USE または ROLLING フェーズで、ランダムなダイス目（点）のアニメーションを開始
    if (isRollingOrCardUse && !isStopping && diceAnimationInterval === null) {
        diceAnimationInterval = setInterval(() => {
            document.querySelectorAll('.dice-slot.rolling').forEach(el => {
                // ランダムな目（点）に更新
                el.innerHTML = renderRandomDiePips();
            });
        }, 100); // 100msごとに更新
    }

    // 確定ロール後に、最終的な計算式と結果を表示
    if (data.phase === 'RESULT') {
        const resultSpan = document.createElement('span');
        resultSpan.style.fontSize = '2em';
        resultSpan.style.fontWeight = 'bold';
        resultSpan.style.marginLeft = '20px';
        resultSpan.textContent = `= ${gameData.currentScore}`;
        $diceFormulaArea.appendChild(resultSpan);
    }
}

/**
 * (NEW) ダイスのローリングアニメーションを停止し、最終値を表示する
 * gameCore.jsから呼ばれることを想定。
 * @param {number} index - 確定させるダイスのインデックス
 * @param {number} finalValue - 確定値
 */
export function finalizeDieDisplay(index, finalValue) {
    const $diceSlot = document.querySelector(`.dice-slot[data-index="${index}"]`);
    if ($diceSlot) {
        $diceSlot.classList.remove('rolling');
        // 最終値（点）に切り替え
        $diceSlot.innerHTML = renderDiePips(finalValue, true);
    }
}

// --- カード/ターゲット選択ロジック ---

/**
 * 手札からカードを選択
 */
function selectCardToUse(handIndex, cardId, cardData, $cardElement) {
    // (変更なし)
    // 既に選択中のカードがあれば解除
    document.querySelectorAll('.card-item:not(.used)').forEach(el => {
        el.classList.remove('selected');
    });

    // 新しいカードを選択状態にする
    $cardElement.classList.add('selected');

    currentSelectedCardData = { handIndex, cardId, targetType: cardData.target, cardElement: $cardElement };

    // ターゲットが 'None' (全体効果) の場合は即時適用
    if (cardData.target === 'None') {
        if (useCard(cardId, null, handIndex)) {
            $cardElement.classList.remove('selected');
            currentSelectedCardData = null; // 適用後は選択状態を解除
        }
    } else {
        // ターゲットが必要な場合は、ダイス/オペレーターをハイライト
        highlightTargets(cardData.target);
    }
}

/**
 * ターゲット選択のためのハイライト表示
 */
function highlightTargets(targetType) {
    // (変更なし)
    // 全てのターゲット要素から既存のハイライトを解除
    document.querySelectorAll('.dice-slot, .operator-slot').forEach(el => {
        el.classList.remove('selected-target');
    });

    // 新しいターゲットタイプに基づいてハイライト
    document.querySelectorAll(`[data-slot-type="${targetType.toLowerCase()}"]`).forEach(el => {
        el.classList.add('selected-target');
    });
}

/**
 * ダイス/オペレーターのクリックハンドラ
 */
function handleTargetSelection(e) { // 👈 関数名を合わせる
    if (gameData.phase !== 'CARD_USE') return;
    if (!currentSelectedCardData) return; // カードが選択されていない

    const $target = e.currentTarget;
    const slotType = $target.dataset.slotType; // 'die' または 'operator'
    const index = parseInt($target.dataset.index);

    // カードデータに格納されているターゲットタイプは 'Die' や 'Operator' のように大文字始まり（cards.js参照）
    const requiredTarget = currentSelectedCardData.targetType;
    if (requiredTarget && requiredTarget.toLowerCase() === slotType) {

        const { cardId, handIndex, cardElement } = currentSelectedCardData;

        // カード使用ロジックを実行 (useCard は gameCore.js からインポートされているはず)
        if (useCard(cardId, index, handIndex)) {
            // 成功した場合、カードとターゲットの選択状態を解除
            currentSelectedCardData = null;
            updateDisplay(); // 👈 必要に応じて追加
        }
    }
}


/**
 * (NEW) ゲーム終了オーバーレイの表示
 */
export function showGameEndOverlay(finalScore, highScore) {
    // ... (既存のスコア表示ロジック)
    if ($finalScore) $finalScore.textContent = finalScore;
    if ($finalHighScore) $finalHighScore.textContent = highScore;

    // 👈 最終計算式を表示
    // gameCore.js から gameData をインポートしていることを前提
    if ($finalFormula && gameData && gameData.finalFormula) {
        $finalFormula.textContent = gameData.finalFormula;
    }

    // オーバーレイを表示
    if ($gameEndOverlay) $gameEndOverlay.classList.remove('hidden');
}

// 他の画面切り替えヘルパー関数
export function showTitleScreen() {
    // 👈 ゲームオーバーオーバーレイを非表示に
    if ($gameEndOverlay) $gameEndOverlay.classList.add('hidden');
    showScreen(document.getElementById('title-screen'));
}
export function showDeckSelectionScreen() {
    // 👈 ゲームオーバーオーバーレイを非表示に
    if ($gameEndOverlay) $gameEndOverlay.classList.add('hidden');
    showScreen(document.getElementById('deck-selection-screen'));
}