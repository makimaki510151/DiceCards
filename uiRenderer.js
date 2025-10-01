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
 * ダイス目（pips）のHTMLを生成
 * @param {number} value - ダイスの値 (1-9)
 * @returns {string} - ダイス目pipsのHTML
 */
function renderDiePipsHTML(value) {
    // 0以下の値はpipsを生成しない
    if (value <= 0 || value > 9) return '';

    let html = `<div class="die-pips die-value-${value}">`;
    // 1-9のダイス目のクラスを付けてCSSで制御
    for (let i = 0; i < value; i++) {
        // NOTE: CSSで制御するために、spanタグの数は値に合わせる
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
 * カードをクリックした時の処理（選択状態にする）
 */
function selectCardToUse(handIndex, cardId, card, cardElement) {
    if (gameData.phase !== 'CARD_USE') return;

    // 既存の選択状態を解除
    if (currentSelectedCardData) {
        currentSelectedCardData.cardElement.classList.remove('selected');
    }

    // ターゲットのハイライト解除は、常に実行
    document.querySelectorAll('.dice-slot, .operator-slot, .group-paren').forEach(el => {
        el.classList.remove('selected-target');
    });

    // 既に選択中のカードを再度クリックした場合 (トグル処理)
    if (currentSelectedCardData && currentSelectedCardData.handIndex === handIndex) {
        currentSelectedCardData = null;
        return;
    }

    // 新しいカードの選択状態を設定
    currentSelectedCardData = { handIndex, cardId, targetType: card.target, cardElement };
    cardElement.classList.add('selected');

    // ターゲットタイプに応じてスロットをハイライト
    const targetType = card.target.toLowerCase(); // 'Die' -> 'die', 'Operator' -> 'operator'

    if (targetType === 'die') {
        document.querySelectorAll('.dice-slot').forEach(el => {
            el.classList.add('selected-target');
        });
    } else if (targetType === 'operator') {
        document.querySelectorAll('.operator-slot').forEach(el => {
            el.classList.add('selected-target');
        });
    }

    // ターゲットが必要ないカードの場合は、カードを選択した時点で効果を適用
    if (targetType === 'none') {
        if (useCard(cardId, null, handIndex)) {
            currentSelectedCardData = null; // 成功したら選択解除
            cardElement.classList.remove('selected');
        }
    }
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
        const die = data.dice[i];
        const isRolling = data.phase === 'ROLLING';
        
        // CARD_USEフェーズではrolledValue (カード効果適用済み)、RESULTではfinalValue
        let dieValue = (data.phase === 'RESULT') ? die.finalValue : die.rolledValue; 
        dieValue = Math.max(0, Math.min(9, dieValue)); // 0-9にクリップ

        const $diceSlot = document.createElement('div');
        $diceSlot.classList.add('dice-slot');
        $diceSlot.dataset.slotType = 'die';
        $diceSlot.dataset.index = i;

        if (isRolling) {
            $diceSlot.classList.add('rolling');
        } 
        
        // pips と value-text を両方挿入し、CSSで表示を制御する
        const textDisplay = dieValue > 0 ? dieValue : (data.phase === 'RESULT' ? die.finalValue : '?');
        $diceSlot.innerHTML = renderDiePipsHTML(dieValue) + `<span class="value-text">${textDisplay}</span>`;


        // 4. クリックイベントリスナーの設定
        // ターゲットスロットとして機能する場合にのみクリック可能
        if (isRollingOrCardUse) {
            $diceSlot.addEventListener('click', () => handleSlotClick($diceSlot));
        } else {
            // ロールボタン押下後の結果表示フェーズではクリック不可
            $diceSlot.style.cursor = 'default';
        }
        $diceFormulaArea.appendChild($diceSlot);

        // 5. グループ終了括弧の挿入: Die[i] の直後
        if (isGroupEnd(i)) {
            $diceFormulaArea.innerHTML += `<div class="group-paren right-paren" data-index="${i}">)</div>`;
        }


        // 6. オペレータースロットの描画 (最後のダイス以外)
        if (i < NUM_DICE - 1) {
            const op = data.operators[i];
            const opText = op.op || '+';

            const $opSlot = document.createElement('div');
            $opSlot.classList.add('operator-slot');
            $opSlot.dataset.slotType = 'operator';
            $opSlot.dataset.index = i;
            $opSlot.textContent = opText;

            // 4. クリックイベントリスナーの設定
            if (isRollingOrCardUse) {
                $opSlot.addEventListener('click', () => handleSlotClick($opSlot));
            } else {
                $opSlot.style.cursor = 'default';
            }
            $diceFormulaArea.appendChild($opSlot);
        }
    }


    // 7. ロールアニメーションの開始/継続
    if (data.phase === 'ROLLING' && !diceAnimationInterval) {
        diceAnimationInterval = setInterval(() => {
            // ロール中のダイススロットをランダムなpipsで更新
            document.querySelectorAll('.dice-slot.rolling').forEach(slot => {
                const randomValue = Math.floor(Math.random() * 9) + 1; // 1-9
                // pipsのみを更新し、テキストはそのまま
                // innerHTMLを更新する際に、既存の value-text を再利用する
                const existingText = slot.querySelector('.value-text').outerHTML;
                slot.innerHTML = renderDiePipsHTML(randomValue) + existingText; 
            });
        }, 100);
    }
}

/**
 * ダイス/オペレーターのスロットがクリックされた時の処理
 */
function handleSlotClick(slot) {
    // ターゲットカードが選択されていない場合は何もしない
    if (!currentSelectedCardData) return;

    // CARD_USEフェーズのみでカード効果を適用可能
    if (gameData.phase !== 'CARD_USE') return; 

    // クリックされたスロットが、選択中のカードのターゲットタイプと一致するか確認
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
            cardElement.classList.remove('selected'); // 選択中のカードのハイライト解除

            // ターゲットのハイライト解除 (成功時にハイライトを解除)
            document.querySelectorAll('.dice-slot, .operator-slot, .group-paren').forEach(el => {
                el.classList.remove('selected-target');
            });
            
            updateDisplay(); // 👈 必要に応じて追加
        }
    }
}


/**
 * ダイスを確定値で表示し、ロールアニメーションを停止する
 * @param {number} dieIndex - 確定させるダイスのインデックス
 * @param {number} finalValue - 確定値
 */
export function finalizeDieDisplay(dieIndex, finalValue) {
    const dieSlot = document.querySelector(`.dice-slot[data-index="${dieIndex}"]`);
    if (dieSlot) {
        dieSlot.classList.remove('rolling');
        // 修正: 新しい renderDiePipsHTML を使用し、テキストを付与
        dieSlot.innerHTML = renderDiePipsHTML(finalValue) + `<span class="value-text">${finalValue}</span>`;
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