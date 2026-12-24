import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { CARDS, TEXTS } from '../js/data.js';
import { Deck, Game } from '../js/game.js';
import { cardsInGame, cleanSettings, markShown, settings, shownCards, text } from '../js/store.js';

const RULES = { roundDuration: 30, targetScore: 3, showsWord: true, skipCostsPoint: false, lastWordIsUntimed: false };

function makeGame(rules = {}) {
  const clock = { time: 0 };
  const events = [];
  const game = new Game({
    teams: [{ animal: 'cat' }, { animal: 'hare' }],
    cards: CARDS.animals,
    rules: { ...RULES, ...rules },
    onEvent: (event) => events.push(event),
    now: () => clock.time,
  });
  const wait = (ms) => { clock.time += ms; game.tick(); };
  const answer = (isGuessed) => { wait(300); return game.answer(isGuessed); };
  return { game, events, wait, answer };
}

test('cards do not repeat until all are shown', () => {
  const deck = new Deck(CARDS.food);
  for (let cycle = 0; cycle < 3; cycle++) {
    assert.equal(new Set(CARDS.food.map(() => deck.draw())).size, 40);
  }
});

test('cards of earlier games come last and never twice in a row', () => {
  for (let i = 0; i < 200; i++) {
    const deck = new Deck(['a', 'b', 'c'], new Set(['a', 'b']));
    const drawn = [1, 2, 3, 4, 5, 6].map(() => deck.draw());
    assert.equal(drawn[0], 'c');
    assert.deepEqual(new Set(drawn.slice(1, 3)), new Set(['a', 'b']));
    drawn.forEach((card, index) => assert.notEqual(card, drawn[index + 1]));
  }
});

test('one card can be played over and over', () => {
  const deck = new Deck(['a'], new Set(['a']));
  assert.deepEqual([deck.draw(), deck.draw()], ['a', 'a']);
});

test('time runs out: the open card is unfinished and costs nothing', () => {
  const { game, events, wait, answer } = makeGame({ skipCostsPoint: true });
  game.startRound();
  answer(true);
  answer(true);
  answer(false);
  wait(30000);
  assert.equal(game.phase, 'timeUp');
  assert.deepEqual([game.guessedCount, game.skippedCount, game.roundPoints], [2, 1, 1]);
  assert.equal(events.at(-1), 'timeUp');
});

test('the last five seconds tick', () => {
  const { game, events, wait } = makeGame();
  game.startRound();
  for (let i = 0; i < 300; i++) wait(100);
  assert.deepEqual(events, ['tick', 'tick', 'tick', 'tick', 'tick', 'timeUp']);
});

test('the untimed last word waits for an answer and counts', () => {
  const { game, wait, answer } = makeGame({ lastWordIsUntimed: true });
  game.startRound();
  wait(30000);
  assert.ok(game.isLastWord);
  wait(60000);
  assert.equal(game.phase, 'playing');
  answer(true);
  assert.equal(game.phase, 'timeUp');
  assert.equal(game.roundPoints, 1);
});

test('double taps and early taps are ignored', () => {
  const { game, wait, answer } = makeGame();
  game.startRound();
  assert.ok(answer(true));
  assert.equal(game.answer(true), false);
  wait(30000);
  game.showRoundResult();
  assert.equal(game.phase, 'timeUp');
  wait(900);
  game.showRoundResult();
  game.confirmRound();
  assert.equal(game.phase, 'roundResult');
});

test('pause keeps the time', () => {
  const { game, wait } = makeGame();
  game.startRound();
  wait(10000);
  game.pause();
  wait(100000);
  game.resume();
  wait(1000);
  assert.equal(game.secondsLeft, 19);
});

test('a corrected answer can win the game', () => {
  const { game, events, wait, answer } = makeGame();
  game.startRound();
  answer(true);
  answer(true);
  answer(false);
  wait(30000);
  wait(900);
  game.showRoundResult();
  assert.equal(game.isWinningRound, false);
  game.toggleEntry(2);
  assert.ok(game.isWinningRound);
  wait(900);
  game.confirmRound();
  assert.equal(game.winner.team.animal, 'cat');
  assert.equal(game.ranking[0].points, 3);
  assert.equal(events.at(-1), 'win');
});

test('the turn passes and a score never goes below zero', () => {
  const { game, wait, answer } = makeGame({ skipCostsPoint: true });
  game.startRound();
  answer(false);
  wait(30000);
  wait(900);
  game.showRoundResult();
  wait(900);
  game.confirmRound();
  assert.equal(game.scores[0].points, 0);
  assert.equal(game.currentTeam.animal, 'hare');
  assert.equal(game.phase, 'ready');
});

test('shown cards start over after a full cycle', () => {
  const cards = cardsInGame();
  cards.forEach(markShown);
  assert.equal(shownCards.size, cards.length);
  markShown(cards[0]);
  assert.deepEqual([...shownCards], [cards[0]]);
});

test('broken saved settings fall back to defaults', () => {
  const clean = cleanSettings({ roundDuration: 7, teams: [{ animal: 'cat' }, { animal: 'cat' }], categories: ['home', 'toys'], isSoundOn: false });
  assert.equal(clean.roundDuration, 60);
  assert.equal(clean.teams.length, 2);
  assert.deepEqual(clean.categories, ['home']);
  assert.equal(clean.isSoundOn, false);
  assert.deepEqual(cleanSettings('x').categories, ['animals', 'food']);
});

test('plurals and numbered places', () => {
  settings.language = 'uk';
  assert.equal(text('count.cards', 1), '1 картка');
  assert.equal(text('count.cards', 3), '3 картки');
  assert.equal(text('count.cards', 40), '40 карток');
  assert.equal(text('cards.inPlayCount', 39, 40), 'У грі 39 з 40');
});

test('every card has pictures and a word in every language', () => {
  const cards = Object.values(CARDS).flat();
  assert.equal(new Set(cards).size, 160);
  for (const card of cards) {
    for (const folder of ['cards', 'cards/small']) {
      assert.ok(existsSync(new URL(`../images/${folder}/${card}.webp`, import.meta.url)), card);
    }
    for (const language of ['uk', 'en', 'ru']) assert.ok(TEXTS[language][`card.${card}`], `${language} ${card}`);
  }
});
