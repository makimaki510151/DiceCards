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

    let pipsHTML = '';
    // pipsの数はダイスの値と同じ
    for (let i = 1; i <= value; i++) {
        pipsHTML += `<div class="pip"></div>`;
    }

    // die-value-X のクラスを付与し、CSSで配置を決定
    return `<div class="dice-pips die-value-${value}">${pipsHTML}</div>`;
}


// --- 画面描画とイベントハンドラ ---

/**
 * メイン画面の情報を更新
 */
export function updateDisplay() {
    const gameState = getGameState();

    // 1. スコア情報の更新
    if ($scoreInfo) $scoreInfo.textContent = gameData.currentScore;
    if ($highScore) $highScore.textContent = gameState.highScore;

    // 2. 手札の表示を更新
    renderHand(gameState.currentDeck);

    // 3. ダイスを振る/リセットボタンの活性化状態を更新
    const $rollButton = document.getElementById('roll-dice-button');
    const $resetButton = document.getElementById('reset-turn-button');

    if (gameData.phase === 'CARD_USE') {
        // カードを1枚以上使用したらロール可能、使用したらリセット可能
        const hasUsedCard = gameData.usedCardsLog.length > 0;
        if ($rollButton) $rollButton.disabled = !hasUsedCard;
        if ($resetButton) $resetButton.disabled = !hasUsedCard;

    } else {
        // カード使用フェーズ以外はボタンを無効化
        if ($rollButton) $rollButton.disabled = true;
        if ($resetButton) $resetButton.disabled = true;
    }

    // 4. ゲームフェーズ表示を更新
    document.getElementById('game-phase').textContent = gameData.phase;

    // 5. ダイスと計算式の表示を更新
    renderDiceFormula(gameData);
    
    // 👈 修正1: renderDiceFormulaでDOMが再生成されるため、イベントリスナーを再付与する
    attachTargetEventListeners(); 
}


/**
 * (NEW) ダイスと演算子のエリアを描画
 * @param {object} gameData - ゲームデータ
 * @param {boolean} isFinalized - 最終確定値で表示するかどうか (確定アニメーション時などに使用)
 */
export function renderDiceFormula(gameData, isFinalized = false) {
    $diceFormulaArea.innerHTML = ''; // エリアをクリア

    const formulaElements = [];

    let currentDieIndex = 0;
    let currentOpIndex = 0;

    // ダイスと演算子を交互に配置
    while (currentDieIndex < gameData.dice.length) {
        
        // 括弧の開始をチェック
        const startGrouping = gameData.groupingRanges.find(range => range.start === currentDieIndex);
        if (startGrouping) {
            formulaElements.push(`<span class="group-paren paren-start" data-range-end="${startGrouping.end}">(</span>`);
        }

        // --- ダイススロットの描画 ---
        const die = gameData.dice[currentDieIndex];

        let dieContentHTML;
        let dieClasses = 'dice-slot target-slot';

        // 修正2 & 3: フェーズと確定フラグに基づいて表示を切り替える
        if (gameData.phase === 'CARD_USE' && !isFinalized) {
            // カード使用フェーズ: ローリング状態（？）を維持
            dieClasses += ' rolling';
            dieContentHTML = renderDiePipsHTML(0) + `<span class="value-text">?</span>`;
            
        } else if (gameData.phase === 'RESULT' || isFinalized) {
            // 結果フェーズまたは強制確定表示: 確定値（finalValue）を表示し、ローリングを停止
            dieClasses += ' finalized'; // ローリングCSSを無効化
            const displayValue = die.finalValue;
            
            // 修正3: アラビア数字と点数字の同時表示を維持
            dieClasses += ` die-value-${displayValue}`;
            dieContentHTML = renderDiePipsHTML(displayValue) + `<span class="value-text">${displayValue}</span>`;

        } else { 
            // FINAL_ROLL フェーズなど: ロール値を表示 (rolledValue)
            const displayValue = die.rolledValue;
            dieClasses += ` die-value-${displayValue}`;
            dieContentHTML = renderDiePipsHTML(displayValue) + `<span class="value-text">${displayValue}</span>`;
        }

        formulaElements.push(`<div class="${dieClasses}" data-index="${currentDieIndex}" data-type="Die">${dieContentHTML}</div>`);

        currentDieIndex++;

        // --- 演算子スロットの描画 ---
        if (currentOpIndex < gameData.operators.length) {
            const operator = gameData.operators[currentOpIndex];
            const opClasses = 'operator-slot target-slot';
            // 演算子を表示
            formulaElements.push(`<div class="${opClasses}" data-index="${currentOpIndex}" data-type="Operator">${operator.op}</div>`);

            // 括弧の終了をチェック (演算子の後に配置)
            const endGrouping = gameData.groupingRanges.find(range => range.end === currentDieIndex - 1); // 括弧はD[i] O[i] D[i+1] にかかる
            if (endGrouping && endGrouping.end === currentDieIndex - 1) { // 演算子の後に、対応する右側の括弧を配置
                formulaElements.push(`<span class="group-paren paren-end" data-range-start="${endGrouping.start}">)</span>`);
            }

            currentOpIndex++;
        }
        
        // 括弧の終了をチェック (最後のダイスの後に配置)
        if (currentDieIndex === gameData.dice.length && currentDieIndex > 0) {
            const endGrouping = gameData.groupingRanges.find(range => range.end === currentDieIndex - 1); 
            if (endGrouping) {
                formulaElements.push(`<span class="group-paren paren-end" data-range-start="${endGrouping.start}">)</span>`);
            }
        }
    }

    $diceFormulaArea.innerHTML = formulaElements.join('');

    // 確定後の最終計算式表示
    if (isFinalized && gameData.finalFormula) {
         $diceFormulaArea.innerHTML += `<div class="final-formula-text">最終計算式: ${gameData.finalFormula}</div>`;
    }
}


/**
 * 手札を描画
 */
export function renderHand(currentDeck) {
    $handArea.innerHTML = '';
    currentDeck.forEach((cardEntry, index) => {
        const card = getCardData(cardEntry.id);
        const cardHtml = renderCardHTML(card, index, cardEntry.used ? 'used' : 'hand');
        
        const cardElement = document.createElement('div');
        cardElement.innerHTML = cardHtml;
        const $cardItem = cardElement.firstElementChild;
        
        // カードクリック時の処理を設定
        $cardItem.addEventListener('click', () => handleCardClick(index, card, $cardItem));

        $handArea.appendChild($cardItem);
    });
}


/**
 * 修正1: ダイスや演算子スロットにイベントリスナーを付与する関数 (DOM再構築後に必要)
 */
function attachTargetEventListeners() {
    // 既存のリスナーを削除するロジックは不要（innerHTMLで要素が再作成されるため）

    // ダイススロットのリスナー
    document.querySelectorAll('.dice-slot').forEach(el => {
        el.addEventListener('click', handleTargetClick);
    });

    // オペレータースロットのリスナー
    document.querySelectorAll('.operator-slot').forEach(el => {
        el.addEventListener('click', handleTargetClick);
    });
}


/**
 * ダイスをロール中の状態にする（？を表示し、アニメーションを開始）
 * 修正: renderDiceFormula() で状態を制御するため、resetGame からの呼び出しは削除する
 */
export function startDiceRollingAnimation() {
    // `rolling` クラスはCSSでのアニメーショントリガー。
    for (let i = 0; i < gameData.dice.length; i++) {
        const dieSlot = document.querySelector(`.dice-slot[data-index="${i}"]`);
        if (dieSlot) {
            dieSlot.classList.add('rolling'); 
            // HTMLの更新は renderDiceFormula に任せる
        }
    }
}


/**
 * カードクリック時の処理
 * @param {number} handIndex - 手札のインデックス
 * @param {object} cardData - カードデータ
 * @param {Element} cardElement - クリックされたカードのDOM要素
 */
function handleCardClick(handIndex, cardData, cardElement) {
    if (gameData.phase !== 'CARD_USE') return;
    if (gameData.currentDeck[handIndex].used) return; // 使用済みは選択不可

    // 既に選択中のカードがある場合
    if (currentSelectedCardData) {
        // 同じカードをクリックしたら選択解除
        if (currentSelectedCardData.handIndex === handIndex) {
            currentSelectedCardData = null;
            cardElement.classList.remove('selected');
            // ターゲットのハイライト解除
            document.querySelectorAll('.dice-slot, .operator-slot, .group-paren').forEach(el => {
                el.classList.remove('selected-target');
            });
            return;
        } 
        
        // 別のカードをクリックしたら、古いカードの選択を解除
        currentSelectedCardData.cardElement.classList.remove('selected');
        // ターゲットのハイライト解除
        document.querySelectorAll('.dice-slot, .operator-slot, .group-paren').forEach(el => {
            el.classList.remove('selected-target');
        });
    }

    // 新しいカードを選択
    currentSelectedCardData = { handIndex, cardId: cardData.id, targetType: cardData.target, cardElement };
    cardElement.classList.add('selected');

    // ターゲットのハイライト
    // 'Die'/'Operator' のターゲットタイプに基づいてハイライトを適用
    if (cardData.target === 'Die') {
        document.querySelectorAll('.dice-slot').forEach(el => el.classList.add('selected-target'));
    } else if (cardData.target === 'Operator') {
        document.querySelectorAll('.operator-slot').forEach(el => el.classList.add('selected-target'));
    }

    // ターゲットが 'None' の場合は、即座に効果適用を試みる
    if (cardData.target === 'None') {
        // ターゲットなしカードの場合、ターゲット情報なしで効果を適用
        const success = useCard(handIndex, cardData.id, cardData.target, null); 
        if (success) {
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
 * ダイス/オペレータークリック時の処理 (ターゲット選択)
 * @param {Event} e - クリックイベント
 */
function handleTargetClick(e) {
    if (gameData.phase !== 'CARD_USE' || !currentSelectedCardData) return;

    const targetElement = e.currentTarget;
    const targetType = targetElement.dataset.type; // 'Die' or 'Operator'
    const targetIndex = parseInt(targetElement.dataset.index, 10);
    const cardData = getCardData(currentSelectedCardData.cardId);

    // 選択中のカードが求めるターゲットタイプと一致するか確認
    if (cardData.target === targetType) {
        
        // カード使用ロジックを呼び出す
        const success = useCard(
            currentSelectedCardData.handIndex, 
            currentSelectedCardData.cardId, 
            targetType, 
            targetIndex
        );

        if (success) {
            // 成功した場合、カードとターゲットの選択状態を解除
            currentSelectedCardData = null;
            
            // 修正: ここでの currentSelectedCardData.cardElement は null ではないことを確認する必要があるが、
            // currentSelectedCardData が null になってしまうとエラーになるため、ここで解除する。
            const cardElementToRemoveSelection = document.querySelector(`#hand-area .card-item.selected`);
            if (cardElementToRemoveSelection) {
                cardElementToRemoveSelection.classList.remove('selected'); // 選択中のカードのハイライト解除
            }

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
    const dieSlot = document.querySelector(`.dice-slot[data-index=\"${dieIndex}\"]`);
    if (dieSlot) {
        dieSlot.classList.remove('rolling');
        dieSlot.classList.add('finalized'); // アニメーションを確実に停止
        // 修正: 新しい renderDiePipsHTML を使用し、テキストを付与
        dieSlot.innerHTML = renderDiePipsHTML(finalValue) + `<span class=\"value-text\">${finalValue}</span>`;
    }
}


/**
 * (NEW) ゲーム終了オーバーレイの表示
 */
export function showGameEndOverlay(finalScore, highScore) {
    // ... (既存のスコア表示ロジック)
    if ($finalScore) $finalScore.textContent = finalScore;
    if ($finalHighScore) $finalHighScore.textContent = highScore;
    if ($finalFormula) $finalFormula.textContent = gameData.finalFormula; // 最終計算式をオーバーレイに表示

    if ($gameEndOverlay) $gameEndOverlay.classList.remove('hidden');
}

/**
 * (NEW) ゲーム終了オーバーレイを非表示にする
 */
export function hideGameEndOverlay() {
    if ($gameEndOverlay) $gameEndOverlay.classList.add('hidden');
}