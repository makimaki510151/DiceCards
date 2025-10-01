// gameCore.js (ゲームの中核ロジック)

import { getGameState, saveHighScore } from './deckManager.js';
import { getCardData } from './cards.js';
import { updateDisplay, renderDiceFormula, renderHand, finalizeDieDisplay, showGameEndOverlay, startDiceRollingAnimation } from './uiRenderer.js';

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
    phase: 'CARD_USE',
    currentScore: 0,
    finalFormula: '', // 👈 1. 最終計算式を保持 (NEW)
    // 👈 1. グループ化の範囲を保持 ({ start: DieIndex, end: DieIndex }) (NEW)
    // 例: D[i] O[i] D[i+1] をグループ化する場合、{ start: i, end: i + 1 } を格納
    groupingRanges: [], 
};

// --- ゲーム初期化 ---

/**
 * ゲーム状態をリセットし、ダイスと演算子を初期化する
 */
export function resetGame() {
    // 1. データ構造の初期化
    gameData.dice = [];
    gameData.operators = [];
    gameData.usedCardsLog = [];
    gameData.currentScore = 0;
    gameData.finalFormula = '';
    gameData.groupingRanges = [];

    initDiceAndOperators(); // ダイスと演算子を初期化
    gameData.phase = 'CARD_USE';

    // 🚨 修正2: UIの表示は updateDisplay() / renderDiceFormula() に一任するため、ここでは呼ばない
    // startDiceRollingAnimation(); 👈 削除

    updateDisplay(); // UIの初期描画
}

/**
 * ダイスと演算子の初期配置
 */
function initDiceAndOperators() {
    // ダイスを初期化
    for (let i = 0; i < NUM_DICE; i++) {
        gameData.dice.push({ rolledValue: 0, valueModifiers: [], finalValue: 0 });
    }

    // 演算子を初期化（ダイス数-1）
    for (let i = 0; i < NUM_DICE - 1; i++) {
        gameData.operators.push({ op: '+', opModifiers: [] }); // 初期は全て加算
    }
}


// --- カード使用ロジック ---

/**
 * 指定されたカードを適用する
 * @param {number} handIndex - 手札のインデックス
 * @param {string} cardId - カードID
 * @param {string} targetType - ターゲットタイプ ('Die', 'Operator', 'None')
 * @param {number|null} targetIndex - ターゲットのインデックス
 * @returns {boolean} 成功したかどうか
 */
export function useCard(handIndex, cardId, targetType, targetIndex) {
    if (gameData.phase !== 'CARD_USE') return false;
    const cardData = getCardData(cardId);
    if (!cardData) return false;

    // 1. 効果を適用
    const effect = cardData.effect;
    let success = false;

    if (targetType === 'Die' && targetIndex !== null) {
        success = applyDieEffect(targetIndex, effect);
    } else if (targetType === 'Operator' && targetIndex !== null) {
        success = applyOperatorEffect(targetIndex, effect);
    } else if (targetType === 'None') {
        success = applyGlobalEffect(effect);
    } else if (targetType === 'Die' && cardData.id === 'group_die' && targetIndex !== null) {
        // グループ化カードの特殊処理 (ターゲットはダイススロットだが、効果は式全体)
        success = applyGroupingEffect(targetIndex);
    }

    // 2. 成功した場合、カードを使用済みにし、ログに追加
    if (success) {
        gameData.usedCardsLog.push({ cardId, targetType, targetIndex, handIndex });
        getGameState().currentDeck[handIndex].used = true;
        updateDisplay();
    }

    return success;
}

/**
 * ダイスに効果を適用
 */
function applyDieEffect(index, effect) {
    if (!gameData.dice[index]) return false;

    // Value Modifier を追加
    gameData.dice[index].valueModifiers.push(effect);
    return true;
}

/**
 * 演算子に効果を適用
 */
function applyOperatorEffect(index, effect) {
    if (!gameData.operators[index]) return false;

    if (effect.type === 'set' && effect.value) {
        // 'set' タイプは既存の演算子を上書き
        gameData.operators[index].op = effect.value;
        gameData.operators[index].opModifiers.push(effect); // ログとして追加
        return true;
    }
    return false;
}

/**
 * 全体効果を適用
 */
function applyGlobalEffect(effect) {
    if (effect.type === 'add' && effect.value) {
        // 全ダイスに +value を追加
        gameData.dice.forEach(die => {
            die.valueModifiers.push(effect);
        });
        return true;
    }
    return false;
}


/**
 * (NEW) グループ化効果を適用
 * @param {number} targetIndex - 括弧の対象となるダイスのインデックス (D[i])
 */
function applyGroupingEffect(targetIndex) {
    // グループ化の対象は、D[i] O[i] D[i+1] の形式
    // ダイスが5つの場合、インデックスは 0-4。
    // i=0: D[0] O[0] D[1] -> {start: 0, end: 1}
    // i=1: D[1] O[1] D[2] -> {start: 1, end: 2}
    // i=2: D[2] O[2] D[3] -> {start: 2, end: 3}
    // i=3: D[3] O[3] D[4] -> {start: 3, end: 4}

    const nextDieIndex = targetIndex + 1;
    const opIndex = targetIndex;

    // 境界チェック: D[i] と D[i+1] が存在し、O[i] が存在すること
    if (nextDieIndex >= NUM_DICE || opIndex >= NUM_DICE - 1) {
        // 最後のダイスや演算子の無い場所は対象外
        return false;
    }

    // すでに同じ範囲がグループ化されていないかチェック
    const existingGroup = gameData.groupingRanges.find(range => 
        range.start === targetIndex && range.end === nextDieIndex
    );
    if (existingGroup) {
        return false; // 既にグループ化されている
    }

    // グループ化範囲を追加
    gameData.groupingRanges.push({ start: targetIndex, end: nextDieIndex });
    return true;
}


// --- ロールと計算ロジック ---

/**
 * ダイスをロールし、最終値を確定させる
 */
function calculateFinalValues() {
    gameData.dice.forEach(die => {
        // 1. 0-9のランダム値でロール
        die.rolledValue = Math.floor(Math.random() * (MAX_DIE_VALUE + 1)); // 0-9

        // 2. モディファイアを適用して最終値を計算
        let finalValue = die.rolledValue;

        die.valueModifiers.forEach(mod => {
            if (mod.type === 'set') {
                finalValue = mod.value;
            } else if (mod.type === 'add') {
                finalValue += mod.value;
            } else if (mod.type === 'invert') {
                // 値反転: 0 <-> 9, 1 <-> 8, ...
                finalValue = MAX_DIE_VALUE - finalValue;
            }
            // その他の効果をここに追加
        });

        // 3. 境界処理 (0-9に収める)
        die.finalValue = Math.min(MAX_DIE_VALUE, Math.max(0, finalValue));
    });

    gameData.phase = 'FINAL_ROLL'; // ロールが完了
}


/**
 * (NEW) 最終計算式を生成し、gameData.finalFormulaに設定する
 */
function setFinalFormulaExpression() {
    let formula = '';
    let dieIndex = 0;
    let opIndex = 0;

    // ダイスと演算子を交互に配置
    while (dieIndex < gameData.dice.length) {
        const dieValue = gameData.dice[dieIndex].finalValue;
        
        // 括弧の開始をチェック
        const startGrouping = gameData.groupingRanges.find(range => range.start === dieIndex);
        if (startGrouping) {
            formula += '(';
        }

        // ダイス値を追加
        formula += dieValue;
        dieIndex++;

        // 演算子を追加
        if (opIndex < gameData.operators.length) {
            const operator = gameData.operators[opIndex];
            formula += ` ${operator.op} `;

            // 括弧の終了をチェック (演算子の後に配置)
            const endGrouping = gameData.groupingRanges.find(range => range.end === dieIndex - 1); 
            if (endGrouping && endGrouping.end === dieIndex - 1) {
                formula += ')';
            }

            opIndex++;
        }
    }
    
    // 最後のダイスの後に括弧の終了をチェック (演算子がもうない場合)
    if (dieIndex === gameData.dice.length && dieIndex > 0) {
        const endGrouping = gameData.groupingRanges.find(range => range.end === dieIndex - 1); 
        if (endGrouping) {
            // 既に演算子後のチェックで追加されている可能性があるので、最後のダイス後に追加されるロジックは注意深くチェック。
            // D[i] O[i] D[i+1] のグループ化は、D[i+1] の後に括弧が来るべき。
            // ループの外側でのチェックは、現行ロジックでは不要と判断 (オペレーターの後で既に処理済み)
        }
    }


    gameData.finalFormula = formula;
}


/**
 * 最終計算式を評価し、スコアを計算する
 */
function calculateScore() {
    if (!gameData.finalFormula) {
        gameData.currentScore = 0;
        return;
    }

    // 危険なevalの使用を避けるため、計算式を安全に評価する（ここでは仮の実装）
    // 'x' を '*' に変換
    let safeFormula = gameData.finalFormula.replace(/x/g, '*');

    try {
        // 計算式を評価
        // ⚠️ 実際のゲームでは、セキュリティのため、このevalの使用は避けるべきです。
        // 専用の数式パーサーを使用することを強く推奨します。
        // 今回はシンプルさのため、evalを使用しますが、本番環境では変更が必要です。
        const result = eval(safeFormula);
        gameData.currentScore = Math.floor(result); // 小数点以下は切り捨て
    } catch (e) {
        console.error('計算式の評価エラー:', e);
        gameData.currentScore = 0;
    }
}


/**
 * カード使用を確定し、ダイスロール、スコア計算、ゲーム終了処理を行う
 */
export async function finalizeRollAndCalculate() {
    // 1. ダイスの最終値を計算
    calculateFinalValues();

    // 2. ロールアニメーション開始（uiRendererで実装）
    // ロールアニメーションは startDiceRollingAnimation() で行われるが、
    // calculateFinalValues() の結果を反映させるため、ここでは rollAndStopAnimation を実行

    // 3. ロールアニメーション（仮）
    // 実際はCSSアニメーションでローリングさせているため、ここではランダム値の表示をスキップし、
    // 最終値を確定させるアニメーションのみを行う。

    // 4. ロール後のダイスの値を表示
    // updateDisplay(); // ロール後の値（rolledValue）が表示される (現在は FINAL_ROLL フェーズ)
    
    // 5. ダイスを左から順番に停止させる
    const stopDuration = 500;
    for (let i = 0; i < gameData.dice.length; i++) {
        await new Promise(resolve => setTimeout(resolve, stopDuration));
        finalizeDieDisplay(i, gameData.dice[i].finalValue);
    }

    renderDiceFormula(gameData, true); // 確定した表示に切り替え

    // 6. スワップ効果の適用 (Formulaカードの効果適用) - 最終値が確定した後に適用
    // applyFormulaModifiers(); // 現在、未実装

    // 7. 計算式文字列の生成 (NEW)
    setFinalFormulaExpression();

    // 8. スコアの計算 (既存の calculateScore)
    calculateScore();

    // 9. ゲーム終了処理とUI更新
    gameData.phase = 'RESULT';
    document.getElementById('game-phase').textContent = `結果 (スコア: ${gameData.currentScore})`;
    
    const gameState = getGameState();
    saveHighScore(gameData.currentScore);

    // ハイスコアを更新してUIを再描画
    updateDisplay(); 
    
    // ゲーム終了オーバーレイの表示
    showGameEndOverlay(gameData.currentScore, gameState.highScore);
}


/**
 * カード使用をリセットし、ダイス・オペレーターへの効果を取り消す
 */
export function resetTurn() {
    // 1. 効果をデータ構造からクリア
    gameData.dice.forEach(die => {
        die.valueModifiers = [];
        die.finalValue = 0; // 最終値もリセット
    });
    gameData.operators.forEach(op => {
        op.op = '+';
        op.opModifiers = [];
    });
    gameData.groupingRanges = []; // グループ化もリセット
    gameData.usedCardsLog = [];

    // 2. 使用済みカードの状態をリセット（main.jsで実施）

    // 3. フェーズをリセット
    gameData.phase = 'CARD_USE';

    // 4. UIの更新 (ダイスをローリング状態に戻す)
    updateDisplay(); 
}