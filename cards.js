// cards.js

/**
 * カードの基本データと効果の定義
 * type: 'Value' (ダイス値の変更), 'Operator' (演算子の変更), 'Formula' (計算式の変更)
 * target: 'Die' (ダイススロット), 'Operator' (オペレータースロット), 'None' (ターゲットなし/全体)
 */
export const ALL_CARDS = [
    {
        id: 'set_nine',
        name: 'ダイス固定 (9)',
        type: 'Value',
        target: 'Die',
        description: '選択したダイスの値を確定ロール時に**9**にする。',
        effect: { type: 'set', value: 9 }
    },
    {
        id: 'mult_op',
        name: '乗算',
        type: 'Operator',
        target: 'Operator',
        description: '選択した演算子を「+」から「**x**」に変更する。',
        effect: { type: 'set', value: 'x' }
    },
    {
        id: 'plus_three',
        name: 'ダイス増強 (+3)',
        type: 'Value',
        target: 'Die',
        description: '選択したダイスの最終値に**+3**する（最大9）。',
        effect: { type: 'add', value: 3 }
    },
    {
        id: 'swap_adjacent',
        name: '隣接スワップ',
        type: 'Formula',
        target: 'Operator',
        description: '選択した演算子を挟む2つのダイスの値を、ロール後に**入れ替える**。',
        effect: { type: 'swap' }
    },
    {
        id: 'all_plus_one',
        name: '全体ブースト (+1)',
        type: 'Value',
        target: 'None',
        description: '全ダイスの最終値に**+1**する（最大9）。',
        effect: { type: 'add', value: 1 }
    }
];

/**
 * 指定されたIDのカードの基本データを取得
 */
export function getCardData(cardId) {
    return ALL_CARDS.find(card => card.id === cardId);
}

/**
 * カードデータを基にHTMLを生成
 */
export function renderCardHTML(card, index, listType = 'hand') {
    const isHand = listType === 'hand';
    return `
        <div class="card-item ${isHand ? '' : 'card-item-selectable'}" 
             data-card-id="${card.id}" 
             data-hand-index="${isHand ? index : ''}"
             data-target-type="${card.target}">
            <h4>${card.name}</h4>
            <p>${card.description}</p>
            <p class="card-type">[${card.type} / 対象: ${card.target === 'Die' ? 'ダイス' : card.target === 'Operator' ? '演算子' : '全体'}]</p>
        </div>
    `;
}