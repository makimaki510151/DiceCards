// gameCore.js (ゲームの中核ロジック)

import { getGameState, saveHighScore } from './deckManager.js';
import { getCardData } from './cards.js';
// 👈 showGameOverScreen を削除し、UI操作関数を調整
import { updateDisplay, renderDiceFormula, renderHand, finalizeDieDisplay, showGameEndOverlay } from './uiRenderer.js';

// --- ゲーム状態の定義 ---
const NUM_DICE = 5;
const MAX_DIE_VALUE = 9;

export let gameData = {
    // dice: { rolledValue: 0-9, valueModifiers: [], finalValue: 0 }
    dice: [],
    // operators: { op: '+', opModifiers: [] }
    operators: [],
    // usedCardsLog: { cardId: 'id', targetType: 'Die'/'Operator'/'None', targetIndex: 0-4, handIndex: 0-4 }
    usedCardsLog: [],
    phase: 'CARD_USE', // 'CARD_USE', 'ROLLING', 'RESULT'
    currentScore: 0,
};

// --- ゲーム初期化 ---

/**
 * ゲーム状態をリセットし、ダイスと演算子を初期化する
 */
export function resetGame() {
    gameData.dice = [];
    gameData.operators = [];
    gameData.usedCardsLog = [];
    gameData.phase = 'CARD_USE'; // 👈 'CARD_USE' フェーズで開始
    gameData.currentScore = 0;

    // ダイスの初期化
    for (let i = 0; i < NUM_DICE; i++) {
        gameData.dice.push({
            rolledValue: 0,
            valueModifiers: [],
            finalValue: 0
        });

        // オペレーターの初期化
        if (i < NUM_DICE - 1) {
            gameData.operators.push({
                op: '+',
                opModifiers: [],
            });
        }
    }

    // デッキマネージャーから手札を再描画するため、usedフラグをリセット
    const gameState = getGameState();
    gameState.currentDeck.forEach(c => c.used = false);

    // 👈 CARD_USEフェーズでもダイス表示を更新。これによりローリングアニメーションが開始される (uiRenderer側で修正)
    renderDiceFormula(gameData);
    updateDisplay();
    renderHand(gameState.currentDeck);

    // ゲームオーバーオーバーレイを非表示に
    document.getElementById('game-end-overlay').classList.add('hidden');
}


// --- カード使用ロジック ---

/**
 * カードを使用し、効果をログに記録
 * @param {string} cardId - 使用するカードのID
 * @param {number|null} targetIndex - ターゲットスロットのインデックス (Die: 0-4, Op: 0-3)
 * @param {number} handIndex - deckManager.currentDeck内のインデックス
 */
export function useCard(cardId, targetIndex, handIndex) {
    if (gameData.phase !== 'CARD_USE') return false;

    const card = getCardData(cardId);
    if (!card) return false;

    // カードをログに追加し、UI上で「使用済み」としてマーク
    const usedCard = {
        cardId: cardId,
        targetType: card.target,
        targetIndex: targetIndex
    };
    gameData.usedCardsLog.push(usedCard);

    // deckManagerの状態も更新
    const gameState = getGameState();
    gameState.currentDeck[handIndex].used = true;

    applyLoggedCardEffects(usedCard);
    renderDiceFormula(gameData); // 効果適用後の計算式を反映

    // 👇 カード使用後、手札を再描画 (これにより使用済みのカードが手札から非表示になる)
    renderHand(gameState.currentDeck);

    // 全てのカードが使用されたかチェック
    const allUsed = gameState.currentDeck.every(c => c.used);
    document.getElementById('roll-dice-button').disabled = !allUsed;
    document.getElementById('reset-turn-button').disabled = false;

    return true;
}

/**
 * ログに記録されたカード効果をデータ構造に適用
 */
function applyLoggedCardEffects(usedCard) {
    const card = getCardData(usedCard.cardId);

    if (card.type === 'Value') {
        if (card.target === 'Die') {
            gameData.dice[usedCard.targetIndex].valueModifiers.push(card.effect);
        } else if (card.target === 'None') {
            gameData.dice.forEach(die => die.valueModifiers.push(card.effect));
        }
    } else if (card.type === 'Operator' && card.target === 'Operator') {
        gameData.operators[usedCard.targetIndex].op = card.effect.value; // '+' -> 'x'
    } else if (card.type === 'Formula') { // 👈 Formulaカードの処理を追加/修正
        if (card.target === 'Operator') {
            gameData.operators[usedCard.targetIndex].opModifiers.push(card.effect); // group_op効果
        } else if (card.target === 'Die') {
            gameData.dice[usedCard.targetIndex].valueModifiers.push(card.effect); // group_die効果をダイスに記録
        }
    }
}


// --- ダイスロールとスコア計算ロジック ---

/**
 * 最終ダイスロールを実行し、スコアを計算
 */
export async function finalizeRollAndCalculate() {
    // 1. ロール準備とボタン無効化
    gameData.phase = 'ROLLING';
    document.getElementById('game-phase').textContent = 'ダイスロール中...';
    document.getElementById('roll-dice-button').disabled = true;
    document.getElementById('reset-turn-button').disabled = true;

    // 2. ダイスロール (0-9)
    gameData.dice.forEach(die => {
        die.rolledValue = Math.floor(Math.random() * 10); // 0から9
    });

    // 3. UIのローリングアニメーション表示を開始 (renderDiceFormulaでROLLINGフェーズのアニメーションを開始)
    // 👈 この時点ではまだアニメーション中
    renderDiceFormula(gameData, false);

    // 4. ダイス値の最終確定 (Valueカードの効果適用)
    finalizeDiceValues();

    // 5. (NEW) ダイスを左から順番に停止させる
    const stopDuration = 500; // ダイス1つあたりの停止時間
    for (let i = 0; i < gameData.dice.length; i++) {
        await new Promise(resolve => setTimeout(resolve, stopDuration));

        // 停止アニメーションの表示（`uiRenderer.js`の新しい関数を呼び出し）
        // 👈 この時点で、各ダイスが確定値で表示される
        finalizeDieDisplay(i, gameData.dice[i].finalValue);
    }

    // 👈 全てのダイスが停止したので、アニメーションを完全に停止
    // uiRenderer.js の diceAnimationInterval は finalizeDieDisplay の呼び出しで停止しないため、
    // renderDiceFormula を再度呼び出してクリアする。
    // finalizeDieDisplay は一つ一つのダイスを更新するが、全体アニメーションを止めるのはここ
    renderDiceFormula(gameData, true);


    // 6. スワップ効果の適用 (Formulaカードの効果適用) - 最終値が確定した後に適用
    // applyFormulaModifiers();

    // 7. スコアの計算
    calculateScore();

    // 8. ゲーム終了処理とUI更新
    gameData.phase = 'RESULT';
    document.getElementById('game-phase').textContent = '結果確定！';
    updateDisplay();

    const gameState = getGameState();
    saveHighScore(gameData.currentScore);

    // 9. ゲーム終了画面表示 (ゲーム画面上にオーバーレイ表示する関数を呼び出す)
    // 👈 画面遷移せず、スコアをはっきり見える状態で表示
    showGameEndOverlay(gameData.currentScore, gameState.highScore);
}

/**
 * Valueカードの効果を適用してダイスの最終値を確定
 */
function finalizeDiceValues() {
    gameData.dice.forEach(die => {
        let value = die.rolledValue;

        // 👈 invert効果を最初に適用
        const invertMod = die.valueModifiers.find(mod => mod.type === 'invert');
        if (invertMod) {
            value = MAX_DIE_VALUE - value; // 9 - value で反転 (0->9, 1->8, ...)
        }


        die.valueModifiers.forEach(mod => {
            if (mod.type === 'set') {
                value = mod.value; // 9固定 -> 4固定
            } else if (mod.type === 'add') {
                value += mod.value; // +3, +1 -> +2, +1
            }
        });

        // 最大値9、最小値0を超えないように制限
        die.finalValue = Math.min(Math.max(0, value), MAX_DIE_VALUE);

        // 👈 Formulaカード（group_die）のデータは最終値確定後も残しておく
    });
}

/**
 * Formulaカードの効果（スワップ）を適用
 */
function applyFormulaModifiers() {
    // スワップはオペレーターに付随するため、オペレーターのインデックスを基に行う
    gameData.operators.forEach((opEntry, opIndex) => {
        if (opEntry.opModifiers.some(mod => mod.type === 'swap')) {
            const die1Index = opIndex;
            const die2Index = opIndex + 1;

            // 最終値を入れ替える
            const tempValue = gameData.dice[die1Index].finalValue;
            gameData.dice[die1Index].finalValue = gameData.dice[die2Index].finalValue;
            gameData.dice[die2Index].finalValue = tempValue;
        }
    });
}


/**
 * 最終的な計算式でスコアを計算
 * 🌟 演算子優先順位（乗算 > 加算）で計算する
 */
function calculateScore() {
    const finalTerms = [];
    const operators = [];

    // ダイス値とオペレーターを収集
    gameData.dice.forEach(die => finalTerms.push(die.finalValue));
    gameData.operators.forEach(op => operators.push(op.op));

    // 1. グループ化の適用 (括弧を処理)
    // 括弧で囲まれた部分を先に計算して一つの項に置き換える処理が必要だが、
    // シンプル化のため、ここではグループ化フラグを考慮して乗算・加算の順序を変えるだけに留める。
    // 現状のコードベースでは、複雑な計算式のパースは非常に困難なため、
    // ここでは**グループ化された乗算/加算を通常より優先して実行する**というシンプルなルールで実装します。

    // グループ化された計算を保持する配列 (例: [1, '+', 2, 'x', 3] -> (1+2)*3)
    let groupedCalculation = [];
    const isGrouped = new Array(operators.length).fill(false); // i番目の演算子がグループ計算の一部か

    // group_op: 演算子を挟むダイスをグループ化
    gameData.operators.forEach((opEntry, opIndex) => {
        if (opEntry.opModifiers.some(mod => mod.type === 'group_op')) {
            isGrouped[opIndex] = true;
        }
    });

    // group_die: ダイスを挟む演算子をグループ化
    gameData.dice.forEach((dieEntry, dieIndex) => {
        // ダイスが両端にある場合は適用不可
        if (dieIndex === 0 || dieIndex === gameData.dice.length - 1) return;

        if (dieEntry.valueModifiers.some(mod => mod.type === 'group_die')) {
            isGrouped[dieIndex - 1] = true; // 左側の演算子
            isGrouped[dieIndex] = true;     // 右側の演算子
        }
    });


    // 2. グループ化された部分の計算を先に実行
    let tempTerms = [...finalTerms];
    let tempOps = [...operators];
    const originalLength = tempOps.length;

    // 後ろから見ていくことで、配列操作時のインデックスずれを防ぐ
    for (let i = originalLength - 1; i >= 0; i--) {
        if (isGrouped[i]) {
            // グループ化された乗算/加算の実行
            if (tempOps[i] === 'x') {
                const result = tempTerms[i] * tempTerms[i + 1];
                tempTerms.splice(i + 1, 1);
                tempTerms[i] = result;
                tempOps.splice(i, 1);
            } else { // '+' の場合
                const result = tempTerms[i] + tempTerms[i + 1];
                tempTerms.splice(i + 1, 1);
                tempTerms[i] = result;
                tempOps.splice(i, 1);
            }
        }
    }


    // 3. 残りの乗算の実行 (優先順位の高い '*' を先に処理)
    for (let i = tempOps.length - 1; i >= 0; i--) {
        if (tempOps[i] === 'x') {
            const result = tempTerms[i] * tempTerms[i + 1];

            tempTerms.splice(i + 1, 1);
            tempTerms[i] = result;

            tempOps.splice(i, 1);
        }
    }

    // 4. 残りの加算の実行
    let finalScore = tempTerms[0] !== undefined ? tempTerms[0] : 0;

    for (let i = 0; i < tempOps.length; i++) {
        // この時点で残っている演算子は全て '+'
        finalScore += tempTerms[i + 1];
    }

    gameData.currentScore = finalScore;
}

/**
 * カード使用をリセットし、ダイス・オペレーターへの効果を取り消す
 */
export function resetTurn() {
    // 1. 効果をデータ構造からクリア
    gameData.dice.forEach(die => die.valueModifiers = []);
    gameData.operators.forEach(op => {
        op.op = '+'; // 演算子を初期値に戻す
        op.opModifiers = [];
    });

    // 2. ログをクリア
    gameData.usedCardsLog = [];

    // 3. deckManagerの状態もリセット（手札を再利用可能にする）
    const gameState = getGameState();
    gameState.currentDeck.forEach(c => c.used = false);

    // 4. UIの更新
    renderDiceFormula(gameData);
    renderHand(gameState.currentDeck); // usedフラグがリセットされた手札を再描画
}