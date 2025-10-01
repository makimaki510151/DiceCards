// deckManager.js (カード選択とハイスコア管理)

import { ALL_CARDS, getCardData, renderCardHTML } from './cards.js';
import { showScreen } from './main.js';

const MAX_DECK_SIZE = 5;
const STORAGE_KEY_HIGH_SCORE = 'dice_card_high_score';

export const gameState = {
    selectedCards: [], // デッキ構築用: { id: 'card_id' }
    currentDeck: [],   // ゲーム用: { id: 'card_id', used: boolean } の5枚
    highScore: loadHighScore()
};

// --- ハイスコア管理 ---
function loadHighScore() {
    const score = localStorage.getItem(STORAGE_KEY_HIGH_SCORE);
    return score ? parseInt(score) : 0;
}

export function saveHighScore(newScore) {
    if (newScore > gameState.highScore) {
        gameState.highScore = newScore;
        localStorage.setItem(STORAGE_KEY_HIGH_SCORE, newScore.toString());
    }
}

// --- デッキ構築ロジック ---

/**
 * デッキ構築画面のカードプールを描画
 */
export function renderCardPool() {
    const $cardPool = document.getElementById('card-pool');
    $cardPool.innerHTML = '';

    ALL_CARDS.forEach(card => {
        const cardElement = document.createElement('div');
        cardElement.innerHTML = renderCardHTML(card, null, 'pool');
        const $cardItem = cardElement.firstElementChild;
        
        // カードプールでの選択処理
        $cardItem.addEventListener('click', () => {
            if (gameState.selectedCards.length < MAX_DECK_SIZE) {
                gameState.selectedCards.push({ id: card.id });
            } else {
                alert(`デッキは${MAX_DECK_SIZE}枚までです。`);
            }
            renderSelectedDeckList();
        });
        $cardPool.appendChild($cardItem);
    });

    // 初期状態の描画を更新
    renderSelectedDeckList();
}

/**
 * 選択中のデッキリストを描画
 */
export function renderSelectedDeckList() {
    const $list = document.getElementById('selected-deck-list');
    const $count = document.getElementById('selected-count');
    const $confirmButton = document.getElementById('confirm-deck-button');
    
    $list.innerHTML = '';
    
    gameState.selectedCards.forEach((cardEntry, index) => {
        const card = getCardData(cardEntry.id);
        const cardElement = document.createElement('div');
        cardElement.innerHTML = renderCardHTML(card, index, 'hand');
        const $cardItem = cardElement.firstElementChild;
        $cardItem.querySelector('h4').textContent = card.name;
        
        // 選択リストからの削除機能
        $cardItem.addEventListener('click', () => {
            // インデックスを使用して、selectedCardsから該当のカードを削除
            gameState.selectedCards.splice(index, 1);
            renderSelectedDeckList();
        });
        
        $list.appendChild($cardItem);
    });

    const currentCount = gameState.selectedCards.length;
    $count.textContent = currentCount;

    if (currentCount === MAX_DECK_SIZE) {
        $confirmButton.disabled = false;
        $confirmButton.textContent = 'このデッキで確定';
    } else {
        $confirmButton.disabled = true;
        $confirmButton.textContent = `カードが ${MAX_DECK_SIZE} 枚必要です`;
    }
}

/**
 * デッキを確定し、ゲーム開始準備
 */
export function finalizeDeck() {
    if (gameState.selectedCards.length !== MAX_DECK_SIZE) return;
    
    // ゲーム用のデッキをセット (使用状態をリセット)
    gameState.currentDeck = gameState.selectedCards.map(cardEntry => ({
        id: cardEntry.id,
        used: false,
    }));
    
    showScreen(document.getElementById('game-container'));
}

/**
 * 外部から現在のゲーム状態を取得
 */
export function getGameState() {
    return gameState;
}