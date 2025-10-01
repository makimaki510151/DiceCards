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


// --- ダイス目の描画ヘルパー関数 (NEW) ---

/**
 * ダイス目を点（pips）で描画するHTMLコンテンツを生成
 * @param {number} value - ダイスの値 (0-9)
 * @param {boolean} finalized - 最終値か否か。0の場合は'?'、1-9はpips表示。
 * @returns {string} - ダイス目のHTML
 */
function renderDiePips(value, finalized) {
    if (!finalized && gameData.phase === 'ROLLING') {
        // ローリング中は単に '?' やランダムな目でも良いが、今回はCSSアニメーションに頼るため空にしておく
        return '';
    }
    
    // 0-9のダイス目の点（pips）を描画。9は特殊なレイアウト
    if (value === 0 && finalized) return '<span>0</span>';
    if (value === 0 && !finalized) return '<span>?</span>';
    
    let pips = [];
    const pipCount = value;

    // ダイスの点配置ロジック
    // ダイスの値に基づいて、pips配列に配置用のクラス名を追加していく
    if (pipCount === 1) pips.push('center');
    if (pipCount >= 2) pips.push('top-left', 'bottom-right');
    if (pipCount >= 3) pips.push('bottom-left', 'top-right');
    if (pipCount === 4) { /* 2と3で4つ揃っているので特に変更なし */ }
    if (pipCount === 5) pips.push('center');
    if (pipCount === 6 || pipCount === 8) pips.push('middle-left', 'middle-right');
    if (pipCount === 7) pips.push('middle-left', 'middle-right', 'center'); 
    
    // 9は特殊な配置、例として3x3で描画
    if (pipCount === 9) {
        pips = ['top-left', 'top-center', 'top-right', 
                'middle-left', 'middle-center', 'middle-right', 
                'bottom-left', 'bottom-center', 'bottom-right'];
    }

    // 6, 7, 8のダイスの目をより正確に表現するロジック
    // 今回はシンプルな配置に留め、より正確な表現はCSSとマークアップに任せる
    
    let html = `<div class="die-pips die-value-${pipCount}">`;
    // 1-9のダイス目のクラスを付けてCSSで制御
    // クラス名で何個の点が必要かをCSSに伝える
    for (let i = 0; i < pipCount; i++) {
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
            // finalizedがtrueの場合は、確定値をダイス目で表示
            $diceSlot.innerHTML = renderDiePips(data.dice[i].finalValue, true);
            $diceSlot.classList.remove('rolling');
        } else {
            // カード使用フェーズ/ロール準備中
            $diceSlot.innerHTML = renderDiePips(0, false); // 初期は '?'
            $diceSlot.classList.remove('rolling');
            $diceSlot.addEventListener('click', handleTargetSelection);
        }
        
        // ロール中
        if (data.phase === 'ROLLING') {
            $diceSlot.classList.add('rolling');
            // ロール中はrenderDiePipsは空を返すので、代わりにアニメーション用のダミーテキストを設定
            $diceSlot.textContent = '?'; 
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

    // finalized=false、かつROLLINGフェーズの場合に、ダイス目をランダムに更新するアニメーションを開始
    if (data.phase === 'ROLLING' && !finalized) {
        diceAnimationInterval = setInterval(() => {
            document.querySelectorAll('.dice-slot.rolling').forEach(el => {
                // 0から9のランダムな数字に更新
                // アラビア数字を仮で表示する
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
        // アラビア数字表示をダイス目表示に切り替え
        $diceSlot.innerHTML = renderDiePips(finalValue, true); 
    }
}

// --- カード/ターゲット選択ロジック ---
// (以下の関数は変更なし)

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
function handleTargetSelection(e) {
// (変更なし)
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
    
    // (NEW) 最終スコア画面で、確定したダイス式を再表示するために renderDiceFormula を呼び出す
    // NOTE: gameCore.jsでphaseがRESULTになっていることを利用
    renderDiceFormula(gameData, true);

    showScreen($gameoverScreen);
}

// 他の画面切り替えヘルパー関数
export function showTitleScreen() {
    showScreen(document.getElementById('title-screen'));
}
export function showDeckSelectionScreen() {
    showScreen(document.getElementById('deck-selection-screen'));
}