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
    document.querySelectorAll('.dice-slot, .operator-slot, .group-paren').forEach(el => {
        el.classList.remove('selected-target');
        // 👈 グループ化のクラスは疑似要素の時に使用していたため、ここでは不要だが念のため
        el.classList.remove('group-start', 'group-end'); 
    });

    const isRollingOrCardUse = data.phase === 'ROLLING' || data.phase === 'CARD_USE';

    const NUM_DICE = data.dice.length;

    // 🌟 括弧表示のためのヘルパー関数 (NEW)
    function isGroupStart(dieIndex) {
        return data.groupingRanges.some(g => g.start === dieIndex);
    }
    function isGroupEnd(dieIndex) {
        return data.groupingRanges.some(g => g.end === dieIndex);
    }

    for (let i = 0; i < NUM_DICE; i++) {
        
        // 1. (変更点) グループ開始括弧の挿入: Die[i] の直前
        if (isGroupStart(i)) {
            // 独立した要素として括弧を挿入
            $diceFormulaArea.innerHTML += `<div class="group-paren left-paren" data-index="${i}">(</div>`;
        }

        // 2. ダイススロットの描画
        const $diceSlot = document.createElement('div');
        $diceSlot.classList.add('dice-slot');
        $diceSlot.dataset.slotType = 'die';
        $diceSlot.dataset.index = i;
        
        // 以前の疑似要素用のグループ化クラスは、ここでは削除（HTML要素として括弧を挿入するため）
        // $diceSlot.classList.add('group-start');
        // $diceSlot.classList.add('group-end');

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
                // 初期は空にして、setIntervalでランダムな値を設定
                $diceSlot.innerHTML = ''; 
                // ターゲット選択のイベントリスナーを設定
                $diceSlot.addEventListener('click', handleTargetSelection);
            } else {
                 // ロール前でカード使用フェーズではない場合 (Shouldn't happen)
                $diceSlot.innerHTML = renderDiePips(data.dice[i].rolledValue, false);
            }
        }
        $diceFormulaArea.appendChild($diceSlot); // $diceSlotをエリアに追加


        // 3. (変更点) グループ終了括弧の挿入: Die[i] の直後
        if (isGroupEnd(i)) {
            // 独立した要素として括弧を挿入
            $diceFormulaArea.innerHTML += `<div class="group-paren right-paren" data-index="${i}">)</div>`;
        }


        // 4. 演算子スロットの描画 (最後のダイスでなければ)
        if (i < data.dice.length - 1) {
            const op = data.operators[i].op;
            const $opSlot = document.createElement('div');

            $opSlot.classList.add('operator-slot');
            $opSlot.dataset.slotType = 'operator';
            $opSlot.dataset.index = i;
            $opSlot.innerHTML = `<span class="operator">${op}</span>`;

            if (data.phase === 'CARD_USE') {
                $opSlot.addEventListener('click', handleTargetSelection);
            }
            $diceFormulaArea.appendChild($opSlot);
        }
    }

    // 5. アニメーションの開始/継続
    if (data.phase === 'ROLLING' && !isStopping && !diceAnimationInterval) {
        startDiceAnimation();
    }
}


/**
 * ダイスアニメーションを開始
 */
function startDiceAnimation() {
    if (diceAnimationInterval) {
        clearInterval(diceAnimationInterval);
    }
    const $diceSlots = document.querySelectorAll('.dice-slot.rolling');
    
    // 100msごとに全てのローリング中のダイス目をランダムに更新
    diceAnimationInterval = setInterval(() => {
        $diceSlots.forEach($slot => {
            $slot.innerHTML = renderRandomDiePips();
        });
    }, 100);
}

/**
 * 個別のダイスを停止させ、最終値を表示
 * @param {number} index - ダイススロットのインデックス
 * @param {number} finalValue - 確定した値
 */
export function finalizeDieDisplay(index, finalValue) {
    const $slot = document.querySelector(`.dice-slot[data-index="${index}"]`);
    if ($slot) {
        $slot.classList.remove('rolling');
        // 最終値のHTMLをレンダリング
        $slot.innerHTML = renderDiePips(finalValue, true); 
    }
}

/**
 * ターゲット選択時の処理
 */
function selectCardToUse(handIndex, cardId, cardData, cardElement) {
    // 既存の選択状態を解除
    document.querySelectorAll('.card-item.selected').forEach(el => el.classList.remove('selected'));
    document.querySelectorAll('.dice-slot, .operator-slot').forEach(el => el.classList.remove('selectable-target'));
    
    // 現在のカードを選択状態に
    cardElement.classList.add('selected');
    
    currentSelectedCardData = { 
        handIndex, 
        cardId, 
        targetType: cardData.target, 
        cardElement 
    };

    // ターゲットが必要な場合、可能なスロットをハイライト
    if (cardData.target === 'Die') {
        document.querySelectorAll('.dice-slot').forEach(el => {
            el.classList.add('selectable-target');
        });
    } else if (cardData.target === 'Operator') {
        document.querySelectorAll('.operator-slot').forEach(el => {
            el.classList.add('selectable-target');
        });
    } else if (cardData.target === 'None') {
        // ターゲット不要なカードは即時使用を試みる
        if (useCard(cardId, null, handIndex)) {
            currentSelectedCardData = null;
            updateDisplay(); 
        } else {
             // エラーメッセージなどを表示しても良い
        }
    }
}

/**
 * ダイス/演算子スロットクリック時の処理 (ターゲット選択)
 */
function handleTargetSelection(event) {
    if (!currentSelectedCardData) return;

    const slot = event.currentTarget;
    const slotType = slot.dataset.slotType;
    const index = parseInt(slot.dataset.index);

    // cardDataのターゲットタイプは 'Die' や 'Operator' のように大文字始まり（cards.js参照）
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
    // 👈 ゲームオーバー画面を非表示にしてタイトル画面を表示
    $gameEndOverlay.classList.add('hidden'); 
    showScreen(document.getElementById('title-screen'));
}

export function showDeckSelectionScreen() {
    showScreen(document.getElementById('deck-selection-screen'));
}