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
const $gameoverScreen = document.getElementById('gameover-screen');
const $finalScore = document.getElementById('final-score');
const $finalHighScore = document.getElementById('final-high-score');

let currentSelectedCardData = null; // { handIndex: number, cardId: string, targetType: string, cardElement: Element }
let diceAnimationInterval = null;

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
    $handArea.innerHTML = '';

    deck.forEach((cardEntry, index) => {
        const card = getCardData(cardEntry.id);
        const cardElement = document.createElement('div');
        cardElement.innerHTML = renderCardHTML(card, index, 'hand');

        const $cardItem = cardElement.firstElementChild;

        if (cardEntry.used) {
            $cardItem.classList.add('used');
        } else {
            // 未使用のカードにクリックイベントを追加
            $cardItem.addEventListener('click', () => selectCardToUse(index, cardEntry.id, card, $cardItem));
        }

        $handArea.appendChild($cardItem);
    });
}

/**
 * ダイスと計算式をレンダリング
 * @param {object} data - gameData
 * @param {boolean} finalized - 確定ロール後かどうか
 */
export function renderDiceFormula(data, finalized = false) {
    $diceFormulaArea.innerHTML = '';

    if (diceAnimationInterval) {
        clearInterval(diceAnimationInterval);
        diceAnimationInterval = null;
    }

    // ターゲットのハイライトを解除
    document.querySelectorAll('.dice-slot, .operator-slot').forEach(el => {
        el.classList.remove('selected-target');
    });

    for (let i = 0; i < data.dice.length; i++) {
        // 1. ダイススロット (D1, D2, ...)
        const $diceSlot = document.createElement('div');
        $diceSlot.classList.add('dice-slot');
        $diceSlot.dataset.slotType = 'die';
        $diceSlot.dataset.index = i;

        if (finalized) {
            $diceSlot.textContent = data.dice[i].finalValue; // 最終値
            $diceSlot.classList.remove('rolling');
        } else {
            $diceSlot.textContent = Math.floor(Math.random() * 10);
            $diceSlot.classList.add('rolling');
            $diceSlot.addEventListener('click', handleTargetSelection);
        }

        $diceFormulaArea.appendChild($diceSlot);

        // 2. オペレータースロット (O1, O2, ...)
        if (i < data.operators.length) {
            const $operatorSlot = document.createElement('div');
            $operatorSlot.classList.add('operator-slot');
            $operatorSlot.dataset.slotType = 'operator';
            $operatorSlot.dataset.index = i;
            $operatorSlot.textContent = data.operators[i].op;

            if (!finalized) {
                $operatorSlot.addEventListener('click', handleTargetSelection);
            }

            $diceFormulaArea.appendChild($operatorSlot);
        }
    }

    // 🌟 finalized=falseの場合にのみ、ダイス目をランダムに更新するアニメーションを開始
    if (!finalized) {
        diceAnimationInterval = setInterval(() => {
            document.querySelectorAll('.dice-slot.rolling').forEach(el => {
                // 0から9のランダムな数字に更新
                el.textContent = Math.floor(Math.random() * 10);
            });
        }, 100); // 100msごとに更新
    }

    // 確定ロール後に、最終的な計算式と結果を表示
    if (finalized) {
        const resultSpan = document.createElement('span');
        resultSpan.style.fontSize = '2em';
        resultSpan.style.fontWeight = 'bold';
        resultSpan.style.marginLeft = '20px';
        resultSpan.textContent = `= ${gameData.currentScore}`;
        $diceFormulaArea.appendChild(resultSpan);
    }
}

// --- カード/ターゲット選択ロジック ---

/**
 * 手札からカードを選択
 */
function selectCardToUse(handIndex, cardId, cardData, $cardElement) {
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
function handleTargetSelection(e) {
    if (!currentSelectedCardData) return;

    const $target = e.currentTarget;
    const slotType = $target.dataset.slotType;
    const index = parseInt($target.dataset.index);

    // 選択されたカードが要求するターゲットタイプと一致するか確認
    if (currentSelectedCardData.targetType.toLowerCase() === slotType) {
        const { cardId, handIndex, cardElement } = currentSelectedCardData;

        // カード使用ロジックを実行
        if (useCard(cardId, index, handIndex)) {
            // 成功した場合、カードとターゲットの選択状態を解除
            cardElement.classList.remove('selected');
            document.querySelectorAll('.dice-slot, .operator-slot').forEach(el => {
                el.classList.remove('selected-target');
            });
            currentSelectedCardData = null;

            // 使用済みカードの再レンダリングは不要。useCard内の処理でusedクラスが適用される。
        }
    }
}


/**
 * ゲーム終了画面の表示
 */
export function showGameOverScreen(finalScore, highScore) {
    $finalScore.textContent = finalScore;
    $finalHighScore.textContent = highScore;

    showScreen($gameoverScreen);
}

// 他の画面切り替えヘルパー関数
export function showTitleScreen() {
    showScreen(document.getElementById('title-screen'));
}
export function showDeckSelectionScreen() {
    showScreen(document.getElementById('deck-selection-screen'));
}