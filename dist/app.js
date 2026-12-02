const app = document.querySelector('#app');
const examSize = Math.min(36, questions.length);
const optionLetters = 'АБВГД';
const bank = new Map(questions.map((question) => [question.id, question]));
const topicNames = new Map(topics.map((topic) => [topic.id, topic.title]));
const modeNames = {
  mix: 'Тренировка вперемешку',
  order: 'Тренировка по порядку',
  mistakes: 'Повтор ошибок',
  exam: 'Пробный тест',
};

function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem('ovp.fire-prep.v2.' + key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem('ovp.fire-prep.v2.' + key, JSON.stringify(value));
  } catch {
    // Training still works when browser storage is unavailable.
  }
}

const savedMistakes = read('mistakes', []);
const mistakes = new Set(Array.isArray(savedMistakes) ? savedMistakes.filter((id) => bank.has(id)) : []);
let examDraft = read('exam', null);
let attempt = null;
let view = 'menu';

function validDraftItem(item) {
  const count = bank.get(item?.id)?.options.length;
  const isOption = (value) => Number.isInteger(value) && value >= 0 && value < count;
  return count &&
    Array.isArray(item.order) && item.order.length === count &&
    item.order.every(isOption) && new Set(item.order).size === count &&
    (item.answer === null || isOption(item.answer));
}

function restoreDraft(draft) {
  if (
    draft?.mode !== 'exam' ||
    !Array.isArray(draft.items) ||
    !draft.items.length || draft.items.length > examSize ||
    !draft.items.every(validDraftItem) ||
    new Set(draft.items.map(({ id }) => id)).size !== draft.items.length ||
    !Number.isInteger(draft.index) || draft.index < 0 || draft.index >= draft.items.length
  ) {
    return null;
  }
  return draft;
}

examDraft = restoreDraft(examDraft);

function shuffle(values) {
  const shuffled = [...values];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled;
}

function pluralQuestions(count) {
  const plural = new Intl.PluralRules('ru').select(count);
  return count + ' ' + ({ one: 'вопрос', few: 'вопроса', many: 'вопросов' }[plural] ?? 'вопроса');
}

function focusHeading() {
  const heading = app.querySelector('h1');
  heading.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function showMenu() {
  view = 'menu';
  app.innerHTML = `
    <section class="hero">
      <span class="eyebrow">ОГНЕВАЯ ПОДГОТОВКА</span>
      <h1 tabindex="-1">Тренажёр ОВП</h1>
      <p>${pluralQuestions(questions.length)} по конспекту. Выбери тренировку с мгновенной проверкой или пройди пробный тест из ${examSize} вопросов.</p>
      <div class="actions">
        <button class="btn accent" data-start="mix">Тренировка вперемешку</button>
        <button class="btn light" data-start="exam">Пробный тест · ${pluralQuestions(examSize)}</button>
        ${examDraft ? '<button class="btn light" data-action="resume">Продолжить тест</button>' : ''}
      </div>
    </section>
    <section class="section" aria-labelledby="topics">
      <h2 id="topics">Тренировка по темам</h2>
      <div class="topics">
        ${topics.map(({ id, title }) => `
          <button class="topic" data-start="${id}">
            <span class="topic-label">${title}</span>
            <span class="topic-meta"><span>${pluralQuestions(questions.filter((question) => question.topic === id).length)}</span></span>
          </button>
        `).join('')}
      </div>
    </section>
    <div class="section actions">
      <button class="btn light" data-start="order">Все вопросы по порядку</button>
      ${mistakes.size ? `<button class="btn light" data-start="mistakes">Повторить ошибки (${mistakes.size})</button>` : ''}
    </div>`;
}

function saveExam() {
  if (attempt.mode === 'exam') {
    examDraft = attempt;
    write('exam', examDraft);
  }
}

function start(mode) {
  let selected = questions;
  if (mode === 'exam') {
    if (examDraft && !window.confirm('Начать новый тест? Текущая попытка будет удалена.')) return;
    selected = shuffle(questions).slice(0, examSize);
  } else if (mode === 'mix') {
    selected = shuffle(questions);
  } else if (mode === 'mistakes') {
    selected = questions.filter(({ id }) => mistakes.has(id));
  } else if (topicNames.has(mode)) {
    selected = questions.filter((question) => question.topic === mode);
  }
  if (!selected.length) return;
  attempt = {
    mode,
    index: 0,
    items: selected.map(({ id, options }) => ({
      id,
      order: shuffle(options.map((_, option) => option)),
      answer: null,
    })),
  };
  saveExam();
  showQuestion();
  focusHeading();
}

function sourceReference(question) {
  return `PDF, стр. ${question.page} · № ${question.sourceNumber} в списке.`;
}

function showQuestion() {
  view = 'question';
  const { mode, items, index } = attempt;
  const { id, order, answer } = items[index];
  const question = bank.get(id);
  const testing = mode === 'exam';
  const checked = !testing && answer !== null;
  const answered = items.filter((item) => item.answer !== null).length;
  const last = index === items.length - 1;
  app.innerHTML = `
    <section class="quiz">
      <header class="quiz-header">
        <div class="row">
          <button class="btn light" data-action="menu">← В меню</button>
          <p>${modeNames[mode] ?? topicNames.get(mode)}</p>
          <p>Отвечено ${answered} из ${items.length}</p>
        </div>
        <progress value="${answered}" max="${items.length}" aria-label="Количество отвеченных вопросов"></progress>
      </header>
      <article class="quiz-card">
        <p class="eyebrow">ВОПРОС ${index + 1} ИЗ ${items.length}</p>
        <h1 tabindex="-1">${question.prompt}</h1>
        <div class="options" role="group" aria-label="Варианты ответа">
          ${order.map((option, position) => {
            const style = checked && option === 0 ? 'correct' : checked && option === answer ? 'incorrect' : '';
            return `<button class="option ${style}" data-answer="${option}" aria-pressed="${answer === option}" ${checked ? 'disabled' : ''}>
              <span class="letter" aria-hidden="true">${optionLetters[position]}</span><span>${question.options[option]}</span>
            </button>`;
          }).join('')}
        </div>
        ${testing ? '' : `<div class="feedback" aria-live="polite">
          ${checked ? `<strong>${answer === 0 ? 'Верно.' : 'Неверно.'}</strong> ${answer === 0 ? '' : `Правильный ответ: ${question.options[0]} `}${sourceReference(question)}` : ''}
        </div>`}
        <div class="row nav">
          <button class="btn light" data-action="previous" ${index === 0 ? 'disabled' : ''}>← Назад</button>
          ${testing
            ? `<button class="btn" data-action="next" ${last ? 'disabled' : ''}>Далее →</button>`
            : `<button class="btn" data-action="${last ? 'finish' : 'next'}" ${checked ? '' : 'disabled'}>${last ? 'К результатам' : 'Далее →'}</button>`}
        </div>
      </article>
      ${testing ? `
        <nav class="jump-list" aria-label="Перейти к вопросу">
          ${items.map((item, position) => `<button class="jump ${item.answer !== null ? 'answered' : ''}" data-jump="${position}" aria-label="Вопрос ${position + 1}${item.answer !== null ? ', отвечен' : ''}" ${position === index ? 'aria-current="step"' : ''}>${position + 1}</button>`).join('')}
        </nav>
        <div class="status">
          <button class="btn light" data-action="menu">Сохранить и выйти</button>
          <button class="btn" data-action="finish">Завершить тест</button>
        </div>` : ''}
    </section>`;
}

function markMistake(id, answer) {
  if (answer === 0) mistakes.delete(id);
  else mistakes.add(id);
}

function answerQuestion(answer) {
  const item = attempt.items[attempt.index];
  const testing = attempt.mode === 'exam';
  if (!testing && item.answer !== null) return;
  item.answer = answer;
  if (testing) {
    saveExam();
  } else {
    markMistake(item.id, answer);
    write('mistakes', [...mistakes]);
  }
  showQuestion();
  app.querySelector(testing ? `[data-answer="${answer}"]` : '.nav .btn:last-child').focus();
}

function move(index) {
  if (index < 0 || index >= attempt.items.length) return;
  attempt.index = index;
  saveExam();
  showQuestion();
  focusHeading();
}

function finish() {
  const { mode, items } = attempt;
  const incorrect = items.filter(({ answer }) => answer !== 0);
  const skipped = items.filter(({ answer }) => answer === null).length;
  if (mode === 'exam') {
    if (skipped && !window.confirm(`Без ответа: ${skipped}. Завершить тест?`)) return;
    items.forEach(({ id, answer }) => markMistake(id, answer));
    write('mistakes', [...mistakes]);
    examDraft = null;
    write('exam', null);
  }

  const correct = items.length - incorrect.length;
  const ratio = correct / items.length;
  const grade = ratio >= 0.9 ? 5 : ratio >= 0.8 ? 4 : ratio >= 0.7 ? 3 : 2;
  view = 'summary';
  app.innerHTML = `
    <section class="summary">
      <p class="eyebrow">РЕЗУЛЬТАТ</p>
      <h1 tabindex="-1">${correct} из ${items.length}</h1>
      <p>Правильные ответы · ${Math.round(100 * correct / items.length)}%${skipped ? ` · Пропущено: ${skipped}` : ''}</p>
      ${mode === 'exam' ? `<p class="exam-grade">Итоговая оценка: <strong>${grade}</strong></p>` : ''}
      <div class="actions">
        <button class="btn light" data-action="menu">В меню</button>
        ${incorrect.length ? `<button class="btn" data-action="review">Посмотреть ошибки (${incorrect.length})</button>` : ''}
        ${mode === 'mistakes' ? '' : `<button class="btn light" data-start="${mode}">Пройти ещё раз</button>`}
        ${mistakes.size ? `<button class="btn" data-start="mistakes">Повторить ошибки (${mistakes.size})</button>` : ''}
      </div>
      ${incorrect.length ? `
        <section class="review-section" aria-labelledby="review-heading">
          <h2 id="review-heading" tabindex="-1">Разбор ошибок (${incorrect.length})</h2>
          <ol class="review">
            ${items.map(({ id, answer }, index) => {
              if (answer === 0) return '';
              const question = bank.get(id);
              return `<li><p class="review-number">Вопрос ${index + 1} из ${items.length} · № ${question.sourceNumber} в списке</p>
                <h3>${question.prompt}</h3>
                <p class="review-answer"><strong>Твой ответ:</strong> ${answer === null ? 'Нет ответа' : question.options[answer]}</p>
                <p class="review-correct"><strong>Правильный ответ:</strong> ${question.options[0]}</p>
                <p>${sourceReference(question)}</p></li>`;
            }).join('')}
          </ol>
        </section>` : ''}
    </section>`;
  focusHeading();
}

document.querySelector('#home').addEventListener('click', (event) => {
  event.preventDefault();
  showMenu();
  focusHeading();
});

app.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  const { start: mode, action, jump, answer } = button.dataset;
  if (mode) {
    start(mode);
    return;
  }
  if (action === 'menu') {
    showMenu();
    focusHeading();
    return;
  }
  if (action === 'resume' && examDraft) {
    attempt = examDraft;
    showQuestion();
    focusHeading();
    return;
  }
  if (action === 'review' && view === 'summary') {
    const heading = document.querySelector('#review-heading');
    heading.scrollIntoView({ behavior: 'smooth', block: 'start' });
    heading.focus({ preventScroll: true });
    return;
  }
  if (view !== 'question') return;
  if (answer !== undefined) answerQuestion(Number(answer));
  else if (jump !== undefined) move(Number(jump));
  else if (action === 'previous') move(attempt.index - 1);
  else if (action === 'next') move(attempt.index + 1);
  else if (action === 'finish') finish();
});

showMenu();
